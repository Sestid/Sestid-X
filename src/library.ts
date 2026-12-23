import fs from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { catalog, library, soundFile, styles } from './sound.ts';
import { digest, exists, ff, join, json, probe, read, root, write } from './io.ts';

export function libraryPage(dir = library) {
  const list = catalog(dir);
  for (const row of list) soundFile(row, dir);
  const template = read(join(root, 'templates/sound-library.html'));
  const page = join(dir, 'index.html');
  write(
    page,
    template.replace('CATALOG_DATA', () => JSON.stringify(list).replaceAll('<', '\\u003c')),
  );
  return page;
}
const text = z.string().trim().min(1).max(360);
const spec = z
  .object({
    file: text,
    id: z
      .string()
      .regex(/^[a-z0-9][a-z0-9_-]{0,62}$/)
      .refine((x) => !['effects', 'none'].includes(x)),
    title: text,
    kind: z.enum(['music', 'effect', 'brand', 'ambient']),
    group: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/),
    source: text,
    rights: text,
    tags: z.array(text).default([]),
  })
  .strict();

export function addSound(input: unknown, dir = library) {
  const { file, ...row } = spec.parse(input);
  const music = row.kind === 'music';
  if (music && !styles.some((x) => x === row.group))
    throw Error('配乐风格必须是 ' + styles.join(', '));
  if (!fs.statSync(file).isFile()) throw Error('仅接受本地文件');
  const path = join(dir, 'catalog.json');
  const output = join(dir, row.id + (music ? '.mp3' : '.wav'));
  const lock = join(dir, '.import-lock');
  fs.mkdirSync(lock);
  try {
    // Validate the existing shelf before committing a new file and its index.
    for (const existing of catalog(dir)) soundFile(existing, dir);
    const all = json(path);
    if (exists(output) || all.some((x: { id: string }) => x.id === row.id))
      throw Error('素材 ID 重复');
    const pcm = ff([
      '-protocol_whitelist',
      'file',
      '-i',
      resolve(file),
      '-map',
      '0:a:0',
      '-t',
      music ? '181' : '31',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-f',
      's16le',
      '-',
    ]);
    const duration = pcm.length / 192000;
    if (duration < (music ? 3 : 0.03) || duration > (music ? 180 : 30))
      throw Error('配乐限 3 到 180 秒，音效限 0.03 到 30 秒');
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 2) peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    if (peak < 100) throw Error('音频静音或过小');
    const args = ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', '-'];
    const tmp = join(lock, music ? 'track.mp3' : 'effect.wav');
    if (music) {
      // Crossfade the tail into the head before the clip is looped in Studio.
      const n = Math.min(24000, Math.floor(pcm.length / 40));
      const loop = Buffer.from(pcm.subarray(n * 4));
      for (let i = 0; i < n * 4; i += 2) {
        const at = loop.length - n * 4 + i,
          t = i / (n * 4);
        loop.writeInt16LE(Math.round(loop.readInt16LE(at) * (1 - t) + pcm.readInt16LE(i) * t), at);
      }
      ff(
        [
          ...args,
          '-af',
          'highpass=f=38,equalizer=f=2300:width_type=o:width=1.5:g=-2.5,loudnorm=I=-18:TP=-3:LRA=8',
          '-ar',
          '48000',
          '-b:a',
          '192k',
          tmp,
        ],
        loop,
      );
    } else
      ff(
        [
          ...args,
          '-af',
          'volume=' +
            (0.78 * 32767) / peak +
            ',afade=t=in:d=0.002,afade=t=out:st=' +
            Math.max(0, duration - 0.02) +
            ':d=0.02',
          tmp,
        ],
        pcm,
      );
    const record = {
      ...row,
      enabled: true,
      seconds: Number(probe(tmp).format.duration),
      sha256: digest(tmp),
    };
    if (all.some((x: { sha256: string }) => x.sha256 === record.sha256))
      throw Error('同一音频已存在');
    fs.renameSync(tmp, output);
    write(path, [...all, record]);
    libraryPage(dir);
    return record;
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
}
