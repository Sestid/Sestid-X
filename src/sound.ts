import { planSound, renderEffects, type SoundPlan } from './sound-design.ts';
import { mediaDirs } from './profile.ts';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { z } from 'zod';
import { digest, exists, exec, ff, join, json, mkdir, safe, write } from './io.ts';
import type { Plan } from './contracts.ts';
import type { buildVoice } from './audio.ts';
import { musicGain } from '../templates/remotion/src/soundGain.ts';

export const styles = ['mystery', 'epic', 'future', 'documentary', 'news', 'light'] as const;
const id = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,62}$/);
const gain = z.number().min(0).max(1);
export const soundOptions = z
  .object({
    style: z.enum(['auto', 'off', ...styles]).optional(),
    track: id.optional(),
    musicEnabled: z.boolean().optional(),
    sfxEnabled: z.boolean().optional(),
    voiceVolume: gain.optional(),
    musicVolume: gain.optional(),
    sfxVolume: gain.optional(),
    duckingStrength: gain.optional(),
    outroVolume: gain.optional(),
  })
  .strict();
export type Options = z.infer<typeof soundOptions>;
const entry = z.object({
  id,
  title: z.string().min(1),
  kind: z.enum(['music', 'effect', 'ambient', 'brand']),
  group: id,
  seconds: z.number().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  source: z.string().min(1),
  rights: z.string().min(1),
  tags: z.array(z.string()),
  enabled: z.boolean(),
});
export type Entry = z.infer<typeof entry>;
export const library = mediaDirs.sound;
export function soundFile(row: Entry, dir = library) {
  const path = join(dir, safe(row.id) + (row.kind === 'music' ? '.mp3' : '.wav'));
  if (!exists(path) || fs.lstatSync(path).isSymbolicLink() || digest(path) !== row.sha256)
    throw Error('声音素材缺失或校验失败 ' + row.id);
  return path;
}
export function catalog(dir = library) {
  const items = z.array(entry).parse(json(join(dir, 'catalog.json')));
  if (new Set(items.map((x) => x.id)).size !== items.length) throw Error('声音素材 ID 重复');
  return items.filter((x) => x.enabled);
}
export function soundSummary() {
  const list = catalog();
  for (const row of list) soundFile(row);
  return Object.fromEntries(
    ['music', 'effect', 'ambient', 'brand'].map((k) => [
      k,
      list.filter((r) => r.kind === k).length,
    ]),
  );
}
export { styleFor, type SoundPlan } from './sound-design.ts';
export function designSound(
  p: Plan,
  audio: ReturnType<typeof buildVoice>,
  options: Options = {},
  list = catalog(),
) {
  return planSound(p, audio, options, list);
}
export function prepareSound(project: string, plan: SoundPlan, list: Entry[]) {
  const dir = mkdir(join(project, 'public/sound'));
  for (const t of plan.tracks) fs.copyFileSync(soundFile(t), join(dir, t.id + '.mp3'));
  renderEffects(join(dir, 'effects.wav'), plan, (id) =>
    soundFile(list.find((row) => row.id === id)!),
  );
  const refs = list.filter((row) => row.kind === 'music' || plan.cues.some((c) => c.id === row.id));
  write(join(dir, 'sources.json'), refs);
}
export function validateSettings(row: Record<string, unknown>, tracks: string[]) {
  const {
    musicEnabled,
    sfxEnabled,
    voiceVolume,
    musicVolume,
    sfxVolume,
    duckingStrength,
    outroVolume,
    musicTrack,
  } = row;
  if (typeof musicTrack !== 'string' || !tracks.includes(musicTrack))
    throw Error('工程音轨不可用 ' + musicTrack);
  return z
    .object({
      musicEnabled: z.boolean(),
      sfxEnabled: z.boolean(),
      voiceVolume: gain,
      musicVolume: gain,
      sfxVolume: gain,
      duckingStrength: gain,
      outroVolume: gain,
      musicTrack: id,
    })
    .parse({
      musicEnabled,
      sfxEnabled,
      voiceVolume,
      musicVolume,
      sfxVolume,
      duckingStrength,
      outroVolume,
      musicTrack,
    });
}
export function exportStems(
  project: string,
  dir: string,
  settings: Record<string, unknown>,
  movie: string,
) {
  const film = json(join(project, 'src/film.json'));
  if (!film.sound) return;
  const { duck, tracks } = film.sound;
  const opts = validateSettings(settings, tracks);
  const folder = join(project, 'public/sound');
  const count = film.bodyFrames * 1600;
  mkdir(dir);
  const pcm = Buffer.alloc(count * 4);
  if (opts.musicEnabled) {
    const path = join(folder, opts.musicTrack + '.mp3');
    const music = ff(['-i', path, '-ar', '48000', '-ac', '2', '-f', 's16le', '-']);
    // Remotion loops at the last MP3 packet end, while FFmpeg strips end padding.
    // Music imported by this library is MPEG-1 Layer III, 1152 samples/packet at 48 kHz.
    const {
      streams: [track],
    } = JSON.parse(
      exec('ffprobe', [
        '-v',
        'error',
        '-select_streams',
        'a:0',
        '-count_packets',
        '-show_entries',
        'stream=nb_read_packets,start_time',
        '-of',
        'json',
        path,
      ]).toString(),
    );
    const samples = track.nb_read_packets * 1152 - Math.round(Number(track.start_time) * 48000);
    const period = Number.isFinite(samples) ? Math.max(music.length, samples * 4) : music.length;
    for (let i = 0; i < count; i += 1600) {
      const g = musicGain(i / 1600, film.bodyFrames, duck, opts.musicVolume, opts.duckingStrength);
      for (let j = i * 4; j < (i + 1600) * 4; j += 2) {
        const at = j % period;
        if (at < music.length) pcm.writeInt16LE(Math.round(music.readInt16LE(at) * g), j);
      }
    }
  }
  ff(['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', '-', join(dir, 'music.wav')], pcm);
  for (const [input, name, volume] of [
    [join(project, 'public/mix.wav'), 'voice', opts.voiceVolume],
    [join(folder, 'effects.wav'), 'effects', opts.sfxEnabled ? opts.sfxVolume : 0],
  ] as const)
    ff(['-i', input, '-af', 'volume=' + volume, join(dir, name + '.wav')]);
  ff(['-i', movie, '-vn', '-ar', '48000', join(dir, 'master.wav')]);
  write(join(dir, 'settings.json'), opts);
}

export function audioLevels(file: string) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-i',
      file,
      '-vn',
      '-af',
      'ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', timeout: 180000 },
  );
  if (result.status !== 0)
    throw Error(
      '无法测量响度 ' + file + ' ' + (result.error?.message ?? result.stderr?.slice(-340)),
    );
  const summary = result.stderr.split('Summary:').at(-1) ?? '';
  const integratedLUFS = Number(summary.match(/I:\s*(-?[\d.]+) LUFS/)?.[1]);
  const peak = summary.match(/Peak:\s*(-?[\d.]+|-inf) dBFS/)?.[1];
  if (!Number.isFinite(integratedLUFS) || !peak) throw Error('缺少响度报告 ' + file);
  const truePeakDbTP = peak === '-inf' ? null : Number(peak);
  const warnings: string[] = [];
  if (truePeakDbTP === null) warnings.push('成片静音，请检查混音开关');
  else {
    if (integratedLUFS < -16 || integratedLUFS > -14)
      warnings.push('综合响度 ' + integratedLUFS + ' LUFS 超出项目参考区间 −16 至 −14，请试听');
    if (truePeakDbTP > -1) warnings.push('真峰值 ' + truePeakDbTP + ' dBTP 高于 −1，请检查峰值');
  }
  return { integratedLUFS, truePeakDbTP, warnings };
}
