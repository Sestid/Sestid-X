import { mediaDirs } from './profile.ts';
import fs from 'node:fs';
import { dirname } from 'node:path';
import { digest, ff, hash, join, json, mkdir, probe, read, root, safe, write } from './io.ts';

type Recording = { voice: string; recording: string; seconds: number };
type Cue = { text: string; startMs: number; endMs: number };
export function comparison(dir: string, entries: Recording[]) {
  if (entries.length < 2) throw Error('至少需要两份试听录音');
  const ids = entries.map((e) => safe(e.voice.replace(/^(qwen|clone):/, '')));
  if (new Set(ids).size !== ids.length) throw Error('音色重复');
  const sources = entries.map((e) => digest(e.recording));
  const key = hash(JSON.stringify([ids, sources])).slice(0, 12);
  const out = mkdir(join(dir, 'compare-' + key));
  const gap = 0.5;
  let next = 0;
  const inputs: string[] = [],
    filters: string[] = [];
  const tracks = entries.map(({ recording, seconds: expected }, i) => {
    const name = ids[i];
    const path = dirname(recording);
    const captions: Cue[] = json(join(path, 'alignment.json'));
    const narrator = json(join(path, 'narrator.json'));
    const spoken = json(join(path, 'groups.json'))
      .map((g: { text: string }) => g.text)
      .join('');
    const seconds = Number(probe(recording).format.duration);
    if (
      narrator.speaker !== name ||
      !captions.length ||
      !(seconds > 0) ||
      Math.abs(seconds - expected) > 1 / 30 ||
      !spoken ||
      captions.some(
        (c, k) =>
          c.startMs < 0 ||
          c.endMs <= c.startMs ||
          c.endMs > seconds * 1000 + 1 ||
          (k && c.startMs < captions[k - 1].endMs),
      )
    )
      throw Error('试听文件或时间轴异常 ' + name);
    const start = next;
    next += seconds + gap;
    inputs.push('-i', recording);
    filters.push(
      '[' + i + ':a]apad=pad_dur=' + (i === entries.length - 1 ? 0 : gap) + '[a' + i + ']',
    );
    const audio = ff(['-i', recording, '-ac', '1', '-ar', '4000', '-f', 's16le', '-']);
    const wave = Array.from({ length: 116 }, (_, k) => {
      let peak = 0;
      const first = Math.floor((k * audio.length) / 232),
        last = Math.floor(((k + 1) * audio.length) / 232);
      for (let j = first; j < last; j++) peak = Math.max(peak, Math.abs(audio.readInt16LE(j * 2)));
      return Math.round(100 * Math.sqrt(peak / 32768));
    });
    return {
      name,
      spoken,
      seconds,
      start: Number(start.toFixed(3)),
      sha256: sources[i],
      seed: narrator.seed,
      instruct: narrator.instruct,
      tempo: narrator.tempo,
      captions,
      wave,
    };
  });
  const text = (t: (typeof tracks)[number]) => t.captions.map((c) => c.text).join('');
  if (tracks.some((t) => t.spoken !== tracks[0].spoken || text(t) !== text(tracks[0])))
    throw Error('对照试听需要相同文案');
  const mix = join(out, 'all.mp3');
  const chain =
    filters.join(';') +
    ';' +
    ids.map((_, i) => '[a' + i + ']').join('') +
    'concat=n=' +
    ids.length +
    ':v=0:a=1[all]';
  ff([...inputs, '-filter_complex', chain, '-map', '[all]', '-b:a', '160k', mix]);
  const bytes = fs.readFileSync(mix);
  const audio =
    bytes.length < 12 * 1024 * 1024
      ? 'data:audio/mpeg;base64,' + bytes.toString('base64')
      : 'all.mp3';
  const logo = ff([
    '-i',
    join(mediaDirs.brand, 'logo.png'),
    '-vf',
    'scale=144:-2',
    '-frames:v',
    '1',
    '-c:v',
    'png',
    '-f',
    'image2pipe',
    '-',
  ]);
  const page = read(join(root, 'templates/voices.html'))
    .replace('BRAND_DATA', () => logo.toString('base64'))
    .replace('AUDIO_PATH', () => audio)
    .replace('TRACK_DATA', () =>
      JSON.stringify(
        tracks.map(({ name, seconds, start, captions, wave }) => ({
          name,
          seconds,
          start,
          captions,
          wave,
        })),
      ).replaceAll('<', '\\u003c'),
    );
  write(join(out, 'index.html'), page);
  write(join(out, 'report.json'), {
    text: tracks[0].spoken,
    gap,
    seconds: Number((next - gap).toFixed(3)),
    tracks: tracks.map(({ wave, spoken, ...t }) => t),
  });
  return out;
}
