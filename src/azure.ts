import fs from 'node:fs';
import { digest, exists, hash, join, json, mkdir, probe, safe, write } from './io.ts';
import type { Line } from './audio.ts';

const escape = (text: string) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const spoken = (line: Line) => line.speak || line.text;
const scriptKey = (lines: Line[]) => hash(JSON.stringify(lines.map((l) => [l.id, spoken(l)])));
export function checkDubbing(dir: string, lines: Line[]) {
  const file = join(dir, 'azure.json');
  if (!exists(file)) return;
  const m = json(file);
  if (
    m.script !== scriptKey(lines) ||
    lines.some(
      (l) => !exists(join(dir, l.id + '.wav')) || digest(join(dir, l.id + '.wav')) !== m.files[l.id],
    )
  )
    throw Error('云配音与稿件不匹配，请重新运行 dub 或使用完整自备录音');
}
type Options = {
  voice: string;
  region: string;
  key?: string;
  approved?: boolean;
  limit: number;
  rate: number;
};
export async function dub(work: string, cache: string, lines: Line[], opts: Options, send = fetch) {
  const { region, voice, key, rate, approved, limit } = opts;
  if (
    !/^[a-z][a-z0-9]{1,30}$/.test(region) ||
    !/^zh-CN-[a-zA-Z0-9-]+Neural$/.test(voice) ||
    !Number.isInteger(rate) ||
    Math.abs(rate) > 40
  )
    throw Error('请设置 SPEECH_REGION、普通话神经音色，语速增减范围 ±40%');
  const dest = join(work, 'recordings');
  if (exists(dest) && !exists(join(dest, 'azure.json'))) throw Error('已有自备录音，不覆盖');
  const jobs = lines.map((l) => {
    const body = `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="zh-CN"><voice name="${voice}"><prosody rate="${rate >= 0 ? '+' : ''}${rate}%">${escape(spoken(l))}</prosody></voice></speak>`;
    const id = hash(region + '\n' + body),
      path = join(cache, id + '.wav'),
      receipt = join(cache, id + '.json');
    const entry = exists(receipt) ? json(receipt) : null;
    if (entry && (entry.status !== 'done' || !exists(path) || digest(path) !== entry.digest))
      throw Error('语音请求状态未知或文件损坏，请先核对用量与本地回执 ' + id);
    return { line: safe(l.id), body, path, id, receipt, ready: !!entry, bytes: Buffer.byteLength(body) };
  });
  const missing = [...new Map(jobs.filter((j) => !j.ready).map((j) => [j.id, j])).values()];
  const budget = {
    provider: 'Azure Speech',
    region,
    voice,
    rate,
    requests: missing.length,
    bytes: missing.reduce((n, j) => n + j.bytes, 0),
    actualCost: null,
  };
  if (!approved) return { ...budget, mode: 'dry-run' };
  if (!Number.isSafeInteger(limit) || limit < 0 || budget.bytes > limit)
    throw Error('云配音超出授权字节上限，未发起请求');
  if (missing.length && !key) throw Error('缺少 SPEECH_KEY，未发起请求');
  for (const j of missing) {
    const meta = {
      id: j.id,
      voice,
      region,
      bytes: j.bytes,
      rate,
      actualCost: null,
      startedAt: new Date().toISOString(),
    };
    write(j.receipt, { ...meta, status: 'pending' });
    try {
      const r = await send('https://' + region + '.tts.speech.microsoft.com/cognitiveservices/v1', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
        body: j.body,
        headers: {
          'Ocp-Apim-Subscription-Key': key!,
          'Content-Type': 'application/ssml+xml',
          'User-Agent': 'SestidX',
          'X-Microsoft-OutputFormat': 'riff-48khz-16bit-mono-pcm',
        },
      });
      if (!r.ok) throw Error();
      const data = Buffer.from(await r.arrayBuffer());
      if (
        data.length > 16 * 1024 * 1024 ||
        data.toString('ascii', 0, 4) !== 'RIFF' ||
        data.toString('ascii', 8, 12) !== 'WAVE'
      )
        throw Error();
      write(j.path, data);
      const info = probe(j.path);
      if (
        !info.streams.some((s: any) => s.codec_type === 'audio') ||
        !(Number(info.format.duration) > 0.05)
      )
        throw Error();
      write(j.receipt, { ...meta, status: 'done', digest: digest(j.path) });
    } catch {
      throw Error('配音未确认，禁止自动重试，请核对供应商用量和回执 ' + j.id);
    }
  }
  const stage = mkdir(join(work, 'dub-' + Date.now()));
  for (const j of jobs) fs.copyFileSync(j.path, join(stage, j.line + '.wav'));
  write(join(stage, 'azure.json'), {
    ...budget,
    script: scriptKey(lines),
    files: Object.fromEntries(jobs.map((j) => [j.line, digest(j.path)])),
    receipts: jobs.map((j) => json(j.receipt)),
  });
  if (exists(dest)) fs.renameSync(dest, stage + '-previous');
  fs.renameSync(stage, dest);
  return { ...budget, next: 'resume' };
}
