import { voiceRuns, type EmotionVoices } from './emotions.ts';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { digest, exists, ff, hash, join, json, mkdir, root, write } from './io.ts';
import type { Line, Shot } from './audio.ts';
import { cloneName, reference } from './voices.ts';
import { signoffId, signoffParts, signoffSpeech, signoffText } from './signoff.ts';

export const speakers = [
  'Uncle_Fu',
  'Dylan',
  'Serena',
  'Vivian',
  'Eric',
  'Ryan',
  'Aiden',
  'Ono_Anna',
  'Sohee',
] as const;
const runtime = join(root, '.local/qwen');
const python = join(runtime, 'venv/bin/python');
const worker = join(root, 'scripts/qwen-speech.py');
const assets = (clone = false) =>
  [clone ? 'base-weights' : 'tts-weights', 'align-weights'].map((name) => ({
    name,
    ...json(join(root, 'scripts', name + '.json')),
  }));
export const qwenReady = (clone = false) =>
  exists(python) &&
  exists(join(runtime, 'venv/lib/python3.12/site-packages/mlx_audio')) &&
  assets(clone).every((m) =>
    m.siblings.every(
      (f: { rfilename: string; size: number }) =>
        fs.statSync(join(runtime, m.name, f.rfilename), { throwIfNoEntry: false })?.size === f.size,
    ),
  );
export const qwenVoice = (v: string) => v.startsWith('qwen:') || v.startsWith('clone:');
export const cloneVersion = (id: string) => {
  const { sha256, textHash } = reference(id);
  return { id, sha256, textHash };
};
export const direction =
  '用自然清晰的普通话讲解，像在和朋友聊天。按照语义停顿和换气，重点词稍微放慢，数字说清楚，句尾平稳收住。';
const spoken = (l: Line) => l.speak || l.text;
const clean = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]/gu, '')
    .toLowerCase();
const stop = /[。！？!?；;…][”’」』）]*$/u;
export function semanticGroups(lines: Line[]) {
  const groups: Line[][] = [];
  let start = 0;
  while (start < lines.length) {
    let i = start,
      n = 0,
      breakAt = start;
    while (i < lines.length) {
      const size = Array.from(spoken(lines[i])).length;
      if (i > start && n + size > 76) break;
      n += size;
      if (stop.test(spoken(lines[i++]))) {
        breakAt = i;
        if (n >= 48) break;
      }
    }
    const end = i === lines.length ? i : breakAt > start ? breakAt : i;
    groups.push(lines.slice(start, end));
    start = end;
  }
  return groups;
}
type Word = { text: string; startMs: number; endMs: number };
type Result = {
  key: string;
  text: string;
  words: Word[];
  durationMs: number;
  digest: string;
  reuse: boolean;
};
type Options = {
  emotionVoices?: EmotionVoices;
  summaryId?: string;
  voice: string;
  seed?: number;
  instruct?: string;
  fixedSec?: number;
};
export function planSpeech(dir: string, cache: string, lines: Line[], opts: Options) {
  const id = cloneName(opts.voice);
  const ref = id ? cloneVersion(id) : undefined;
  const speaker = id || opts.voice.slice(5);
  if (!qwenVoice(opts.voice) || (!id && !speakers.some((x) => x === speaker)))
    throw Error('不支持的 Qwen 音色 ' + opts.voice);
  const seed = opts.seed ?? 42,
    instruct = id ? undefined : opts.instruct || direction;
  const versions = assets(!!id).map((m) => [m.id, m.sha]);
  const runs =
    id && opts.emotionVoices
      ? voiceRuns(lines, id, opts.emotionVoices, opts.summaryId)
      : [{ id, lines }];
  const groups = runs.flatMap((run) => {
    const reference = run.id && run.id !== id ? cloneVersion(run.id) : ref;
    return semanticGroups(run.lines).map((group) => {
      const text = group.map(spoken).join('');
      const key = hash(
        JSON.stringify([
          1,
          versions,
          run.id ?? speaker,
          instruct,
          seed,
          text,
          ...(reference ? [reference] : []),
        ]),
      );
      return { text, key, ids: group.map((l) => l.id), reference };
    });
  });
  return { dir, cache, versions, speaker, seed, instruct, groups, reference: ref };
}

function splitDisplay(line: Line) {
  if (clean(line.text) !== clean(spoken(line)) || [...line.text].length <= 15) return [line.text];
  const candidates = [...line.text.matchAll(/[，、；：！？。]/g)]
    .map((m) => m.index + 1)
    .filter((i) => i >= 5 && i <= line.text.length - 5);
  candidates.sort(
    (a, b) => Math.abs(a - line.text.length / 2) - Math.abs(b - line.text.length / 2),
  );
  const cut = candidates[0];
  return cut ? [line.text.slice(0, cut), line.text.slice(cut)] : [line.text];
}

// Match spoken characters, not displayed digits or a fraction of the shot duration.
export function alignLines(lines: Line[], words: Word[], totalFrames: number) {
  let cursor = 0;
  const timeline: Shot[] = [],
    cues: { text: string; startMs: number; endMs: number; timestampMs: null; confidence: null }[] =
      [];
  const end = Math.floor((totalFrames * 1000) / 30);
  for (const [i, w] of words.entries()) {
    if (
      !Number.isFinite(w.startMs + w.endMs) ||
      w.startMs < 0 ||
      w.endMs < w.startMs ||
      w.startMs < (words[i - 1]?.endMs ?? 0) ||
      w.endMs > end
    )
      throw Error('无效的字级时码 ' + w.text);
  }
  for (const line of lines) {
    const parts =
      line.id === signoffId && line.text === signoffText && spoken(line) === signoffSpeech
        ? signoffParts
        : null;
    const pieces = parts ? parts.map((p) => p.text) : splitDisplay(line);
    const prev = timeline.at(-1);
    for (const [i, text] of pieces.entries()) {
      const target = clean(parts?.[i].speak ?? (pieces.length > 1 ? text : spoken(line)));
      const first = words[cursor];
      let matched = '';
      while (cursor < words.length && matched.length < target.length)
        matched += clean(words[cursor++].text);
      const last = words[cursor - 1];
      if (!first || !target || matched !== target || last.endMs <= first.startMs)
        throw Error('字幕无法定位到朗读稿 ' + line.id + ' ' + target);
      if (i === 0) {
        const from = prev ? Math.max(0, Math.floor((first.startMs * 30) / 1000)) : 0;
        if (prev) prev.frames = from - prev.from;
        timeline.push({ ...line, from, frames: totalFrames - from });
      }
      const before = cues.at(-1);
      const startMs = Math.max(0, first.startMs - 35);
      if (before) before.endMs = Math.min(before.endMs, startMs);
      cues.push({
        text,
        startMs,
        endMs: Math.min(end, last.endMs + 115),
        timestampMs: null,
        confidence: null,
      });
    }
  }
  if (
    cursor !== words.length ||
    timeline.some((s) => s.frames < 1) ||
    cues.some((c) => c.endMs <= c.startMs)
  )
    throw Error('字幕或分镜边界错误');
  return { timeline, captions: cues };
}

function invoke(dir: string, script: unknown) {
  const task = join(dir, 'task.json');
  write(task, script);
  const result = spawnSync(python, [worker, task], {
    encoding: 'utf8',
    timeout: 3600000,
    // Keep the CLI's JSON result separate from the worker's per-phrase progress.
    stdio: ['ignore', 2, 'pipe'],
  });
  fs.unlinkSync(task);
  if (result.status !== 0)
    throw Error(
      '本机 Qwen 失败 ' + (result.error?.message || result.stderr?.slice(-1350) || result.signal),
    );
}
export function buildQwen(dir: string, cache: string, lines: Line[], opts: Options) {
  if (!qwenReady(!!cloneName(opts.voice)))
    throw Error('Qwen 本机环境未准备好，请运行 npm run setup:qwen');
  const script = planSpeech(dir, cache, lines, opts);
  invoke(dir, script);
  const raw: Result[] = json(join(dir, 'groups.json'));
  if (raw.length !== script.groups.length) throw Error('缺少合成片段');
  const words: Word[] = [],
    parts: Buffer[] = [],
    receipts = [];
  const takes = mkdir(join(dir, 'takes'));
  let samples = 0;
  const pad = (ms: number) => {
    const n = Math.round(ms * 48);
    parts.push(Buffer.alloc(n * 2));
    samples += n;
  };
  pad(140);
  for (const [i, g] of raw.entries()) {
    if (g.key !== script.groups[i].key || !g.words.length) throw Error('配音缓存与稿件不符');
    const file = join(cache, g.key + '.wav');
    if (digest(file) !== g.digest) throw Error('缓存音频损坏');
    const take = join(takes, 'G' + (i + 1) + '.wav');
    fs.copyFileSync(file, take);
    const pcm = ff(['-i', take, '-ar', '48000', '-ac', '1', '-f', 's16le', '-']);
    const start = Math.max(0, g.words[0].startMs - 110);
    const finish = Math.min(pcm.length / 96, g.words.at(-1)!.endMs + 210);
    if (finish <= start || g.words.at(-1)!.endMs > g.durationMs + 100)
      throw Error('语音边界异常，请换种子重做');
    const at = Math.round(samples / 48) - start;
    words.push(
      ...g.words.map((w) => ({
        ...w,
        startMs: w.startMs + at,
        endMs: Math.min(w.endMs, finish) + at,
      })),
    );
    const bytes = pcm.subarray(Math.round(start * 48) * 2, Math.round(finish * 48) * 2);
    parts.push(bytes);
    samples += bytes.length / 2;
    receipts.push({
      ids: script.groups[i].ids,
      voice: script.groups[i].reference ? 'clone:' + script.groups[i].reference!.id : opts.voice,
      key: g.key,
      digest: g.digest,
      reuse: g.reuse,
      cost: 0,
    });
    if (i < raw.length - 1) pad(/[？?]$/.test(g.text) ? 260 : 130);
  }
  const full = Buffer.concat(parts);
  const target = opts.fixedSec ? Math.round(opts.fixedSec * 30) * 1600 : 0;
  const tempo = target ? Math.max(0.86, samples / (target - 14400)) : 1;
  if (tempo > 1.18) throw Error('配音过长，请精简或延长目标时长');
  const pcm =
    Math.abs(tempo - 1) < 0.012
      ? full
      : ff(
          [
            '-f',
            's16le',
            '-ar',
            '48000',
            '-ac',
            '1',
            '-i',
            '-',
            '-af',
            'atempo=' + tempo,
            '-f',
            's16le',
            '-',
          ],
          full,
        );
  const actual = pcm.length / 2;
  const frames = target ? target / 1600 : Math.ceil((actual + 12000) / 1600);
  if (actual > frames * 1600) throw Error('配音超出目标时长');
  const output = Buffer.alloc(frames * 3200);
  pcm.copy(output);
  let timed = words.map((w) => ({
    ...w,
    startMs: Math.round((w.startMs * actual) / samples),
    endMs: Math.round((w.endMs * actual) / samples),
  }));
  // Short, time-constrained promos are aligned again after tempo adjustment.
  // For long films keep the bounded per-group windows used by the aligner.
  const realigned = actual !== samples && frames <= 30 * 28;
  if (realigned) {
    const text = raw.map((g) => g.text).join('');
    const out = join(
      cache,
      hash(JSON.stringify([script.versions, text, hash(output)])) + '.aligned.json',
    );
    if (!exists(out)) {
      const file = join(dir, 'alignment-input.wav');
      ff(['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', '-', '-ar', '16000', file], output);
      try {
        invoke(dir, { realign: file, text, out });
      } finally {
        fs.unlinkSync(file);
      }
    }
    timed = json(out);
  }
  const aligned = alignLines(lines, timed, frames);
  write(join(dir, 'words.json'), timed);
  write(join(dir, 'narrator.json'), {
    speaker: script.speaker,
    ...(opts.emotionVoices && {
      segments: script.groups.map((g) => ({ ids: g.ids, reference: g.reference })),
    }),
    reference: script.reference,
    seed: script.seed,
    instruct: script.instruct,
    models: script.versions,
    tempo: actual === samples ? 1 : tempo,
    seconds: actual / 48000,
    alignment: realigned ? 'final-audio' : 'per-group',
  });
  return { ...aligned, pcm: output, totalFrames: frames, receipts };
}
