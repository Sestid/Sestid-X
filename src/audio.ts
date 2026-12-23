import fs from 'node:fs';
import { buildQwen, qwenVoice } from './qwen.ts';
import { digest, exists, exec, ff, hash, join, json, mkdir, probe, safe, write } from './io.ts';

export type Line = {
  id: string;
  text: string;
  speak?: string;
  visual: string;
  highlights?: string[];
  kind?: string;
  headline?: string;
  detail?: string;
  claimIds: string[];
  locked?: boolean;
};
export type Shot = Line & { from: number; frames: number };
export function voicePolicy(recorded: boolean, voice = 'Tingting') {
  if (!recorded && qwenVoice(voice))
    return {
      mode: 'qwen-local',
      notice:
        'AI 配音 · 本机 Qwen3-TTS 1.7B / ' +
        (voice.startsWith('clone:') ? 'Base 克隆 ' + voice.slice(6) : voice.slice(5)) +
        '。发布时请使用平台的生成合成内容标识。',
    };
  return recorded
    ? { mode: 'external', notice: '外部配音，发布前核对授权、台词与生成方式。' }
    : {
        mode: 'local-preview',
        notice:
          '仅供本机非商业试听，请勿公开分发系统语音。请用有授权的逐句 WAV 重新生成。参阅 [macOS 15 许可第 2F 条](https://www.apple.com/legal/sla/docs/macOSSequoia.pdf#page=3)。',
      };
}
const stamp = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace('.', ',');
export function buildVoice(
  dir: string,
  cache: string,
  lines: Line[],
  opts: {
    voice?: string;
    rate?: number;
    fixedSec?: number;
    recordings?: string;
    seed?: number;
    instruct?: string;
  } = {},
) {
  const { voice = 'Tingting', rate = 205 } = opts;
  if (!opts.recordings && qwenVoice(voice)) {
    mkdir(dir);
    const q = buildQwen(dir, join(cache, 'qwen'), lines, { ...opts, voice });
    mixAudio(dir, q.pcm, q.totalFrames, q.captions, q.receipts);
    return { timeline: q.timeline, totalFrames: q.totalFrames, captions: q.captions };
  }
  if (opts.recordings) {
    const missing = lines
      .map((l) => safe(l.id) + '.wav')
      .filter((f) => !exists(join(opts.recordings!, f)));
    if (missing.length) throw Error('外部录音不完整，请补齐后 resume，缺少 ' + missing.join('、'));
  }
  mkdir(cache);
  mkdir(join(dir, 'takes'));
  let samples = 0;
  const parts: Buffer[] = [],
    timeline: Shot[] = [],
    receipts = [],
    captions = [];
  const silence = (n: number) => {
    samples += n;
    parts.push(Buffer.alloc(n * 2));
  };
  silence(4800);
  for (const [i, line] of lines.entries()) {
    const id = safe(line.id),
      take = join(dir, 'takes', id + '.wav');
    const spoken = line.speak || line.text;
    const file = opts.recordings ? join(opts.recordings, id + '.wav') : null;
    const key = hash(JSON.stringify([3, file ? digest(file) : [voice, rate], spoken]));
    const cached = join(cache, key + '.wav'),
      meta = cached + '.json';
    const reuse = exists(cached) && exists(meta) && digest(cached) === json(meta).digest;
    if (!reuse) {
      const raw = file || join(dir, 'takes', id + '.aiff');
      if (!file)
        exec(
          '/usr/bin/say',
          ['-v', voice, '-r', String(rate), '-o', raw, '-f', '-'],
          spoken + '\n',
        );
      ff([
        '-f',
        file ? 'wav' : 'aiff',
        '-protocol_whitelist',
        'file',
        '-i',
        raw,
        '-ac',
        '1',
        '-ar',
        '48000',
        '-c:a',
        'pcm_s16le',
        cached,
      ]);
      if (!file) fs.unlinkSync(raw);
      write(meta, { digest: digest(cached) });
    }
    fs.copyFileSync(cached, take);
    const pcm = ff(['-i', take, '-f', 's16le', '-']);
    const count = pcm.length / 2;
    if (count < 2400 || !pcm.some((v) => v)) throw Error('无有效语音 ' + id);
    const start = samples;
    samples += count;
    parts.push(pcm);
    const startMs = Math.round(start / 48),
      endMs = Math.round(samples / 48);
    captions.push({ text: line.text, startMs, endMs, timestampMs: null, confidence: null });
    receipts.push({
      id,
      voice: file ? 'recording' : voice,
      rate: file ? null : rate,
      samples: count,
      sampleRate: 48000,
      key,
      reuse,
      digest: digest(take),
      cost: file ? null : 0,
    });
    const from = i ? Math.round(start / 1600) : 0;
    if (i) timeline[i - 1].frames = from - timeline[i - 1].from;
    timeline.push({ ...line, from, frames: 0 });
    if (i < lines.length - 1) silence(7200);
  }
  const totalFrames = opts.fixedSec
    ? Math.round(opts.fixedSec * 30)
    : Math.ceil((samples + 21600) / 1600);
  if (totalFrames * 1600 < samples)
    throw Error('实测配音过长，需精简稿件或延长时长。实测 ' + (samples / 48000).toFixed(2) + ' 秒');
  silence(totalFrames * 1600 - samples);
  const last = timeline.at(-1)!;
  last.frames = totalFrames - last.from;
  mixAudio(dir, Buffer.concat(parts), totalFrames, captions, receipts);
  return { timeline, totalFrames, captions };
}

function mixAudio(
  dir: string,
  pcm: Buffer,
  totalFrames: number,
  captions: { text: string; startMs: number; endMs: number }[],
  receipts: unknown[],
) {
  const dry = join(dir, 'voice.wav'),
    mix = join(dir, 'mix.wav');
  ff(['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', '-', '-c:a', 'pcm_s16le', dry], pcm);
  ff([
    '-i',
    dry,
    '-af',
    'loudnorm=I=-16:TP=-1.5:LRA=8',
    '-ar',
    '48000',
    '-ac',
    '1',
    '-c:a',
    'pcm_s16le',
    mix,
  ]);
  if (Math.abs(Number(probe(mix).format.duration) - totalFrames / 30) > 0.04)
    throw Error('混音时长发生变化');
  write(join(dir, 'alignment.json'), captions);
  write(join(dir, 'receipts.json'), receipts);
  write(
    join(dir, 'captions.srt'),
    captions
      .map((c, i) => `${i + 1}\n${stamp(c.startMs)} --> ${stamp(c.endMs)}\n${c.text}\n`)
      .join('\n'),
  );
}
