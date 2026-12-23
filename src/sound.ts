import { mediaDirs } from './profile.ts';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { z } from 'zod';
import { digest, exists, exec, ff, hash, join, json, mkdir, safe, write } from './io.ts';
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
type Options = z.infer<typeof soundOptions>;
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
type Entry = z.infer<typeof entry>;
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
export function styleFor(p: Pick<Plan, 'title' | 'theme' | 'lines' | 'kicker'>) {
  const text = [p.title, p.kicker, ...p.lines.map((x) => x.text)].join(' ');
  if (
    p.theme === 'orbit' ||
    /航天|星际|宇宙|星系|月球|火箭|太空|天文|深空|spacecraft|asteroid/iu.test(text)
  )
    return 'epic';
  if (/突发|刚刚|紧急|危机|警报|制裁|breaking news/iu.test(text)) return 'news';
  if (/评测|发布会|手机|数码|软件|新产品|上手|芯片|机器人|gadget|smartphone/iu.test(text))
    return 'future';
  if (/生活|趣味|日常|小技巧|冷知识|厨房|萌宠|fun fact/iu.test(text)) return 'light';
  if (/人物|历史|商业|创业|背后|故事|纪录|经济|财报|business|history/iu.test(text))
    return 'documentary';
  return 'mystery';
}
type Audio = ReturnType<typeof buildVoice>;
export function designSound(p: Plan, audio: Audio, options: Options = {}, list = catalog()) {
  const tracks = list.filter((x) => x.kind === 'music');
  if (!tracks.length) throw Error('请先导入本地配乐');
  const pick = (rows: Entry[], salt: string) => {
    if (!rows.length) throw Error('没有可用声音素材 ' + salt);
    return rows[parseInt(hash(p.title + salt).slice(0, 8), 16) % rows.length];
  };
  const style =
    options.style && options.style !== 'auto' && options.style !== 'off'
      ? options.style
      : styleFor(p);
  const selected = options.track
    ? tracks.find((x) => x.id === options.track)
    : pick(
        tracks.filter((x) => x.group === style),
        style,
      );
  if (!selected) throw Error('曲目不可用 ' + options.track);
  const enabled = options.style !== 'off';
  const controls = {
    musicEnabled: enabled && (options.musicEnabled ?? true),
    musicTrack: selected.id,
    voiceVolume: options.voiceVolume ?? 0.92,
    musicVolume: options.musicVolume ?? 0.7,
    sfxEnabled: enabled && (options.sfxEnabled ?? true),
    sfxVolume: options.sfxVolume ?? 0.48,
    duckingStrength: options.duckingStrength ?? 0.4,
    outroVolume: options.outroVolume ?? 0.95,
  };
  const last = audio.timeline.at(-1)!;
  const bodyFrames = last.from + last.frames;
  const duck = Array<number>(bodyFrames).fill(0);
  for (const c of audio.captions) {
    const a = Math.floor(c.startMs * 0.03),
      b = Math.ceil(c.endMs * 0.03);
    for (let i = Math.max(0, a - 5); i < Math.min(bodyFrames, b + 9); i++)
      duck[i] = Math.max(duck[i], Number(Math.min(1, (i - a + 5) / 5, (b + 9 - i) / 9).toFixed(3)));
  }
  const cues: { frame: number; id: string; shot: string; gain: number; reason: string }[] = [];
  const mood = selected.group;
  const used = new Set<string>();
  for (const [index, s] of audio.timeline.entries()) {
    const override = p.lines[index]?.soundCue;
    if (override === 'none') continue;
    const add = (
      group: string,
      offset: number,
      level: number,
      reason: string,
      explicit?: string,
    ) => {
      const frame = s.from + Math.max(0, Math.min(s.frames - 1, offset));
      if (
        !explicit &&
        (frame + 5 >= bodyFrames ||
          frame - (cues.at(-1)?.frame ?? -100) < (mood === 'documentary' ? 45 : 24))
      )
        return;
      const pool = list.filter(
        (x) =>
          x.group === group &&
          x.kind !== 'music' &&
          (mood !== 'epic' ||
            !['notice', 'hit', 'sweep'].includes(group) ||
            [
              'hit-09',
              'hit-01',
              'sweep-10',
              'sweep-09',
              'notice-05',
              'notice-07',
              'notice-09',
            ].includes(x.id)),
      );
      const fresh = pool.filter((x) => !used.has(x.id));
      const item = explicit
        ? list.find((x) => x.id === explicit && x.kind !== 'music')
        : pick(fresh.length ? fresh : pool, s.id + group);
      if (!item) throw Error('音效不可用 ' + explicit);
      used.add(item.id);
      cues.push({ frame, id: item.id, shot: s.id, gain: level, reason });
    };
    if (override) {
      add('', 0, 0.72, '指定', override);
      continue;
    }
    if (s.kind === 'impact') add('hit', Math.ceil((s.frames - 1) * 0.43), 0.92, '撞击');
    else if (s.kind === 'light') {
      const dot = Math.round(((s.frames - 1) * 0.25) / 1.55);
      add('notice', dot, mood === 'epic' ? 0.24 : 0.34, '光变');
      if (s.frames > 80) add('notice', Math.round(((s.frames - 1) * 1.25) / 1.55), 0.32, '周期');
    } else if (p.lines[index]?.media) add('sweep', 2, 0.5, '媒体入场');
    else if (s.kind === 'orbit' || s.kind === 'compare' || /[0-9]/.test(s.headline ?? ''))
      add(mood === 'epic' ? 'sweep' : 'notice', 3, 0.52, '数字落点');
    else if (s.kind === 'network' || s.kind === 'process')
      add(mood === 'future' ? 'scan' : 'tap', 5, 0.43, '节点');
    else if (index === 0 || index % 2 === 0)
      add(mood === 'light' ? 'pop' : mood === 'news' ? 'hit' : 'sweep', 2, 0.44, '切换');
  }
  const defaultVolumes = (['voiceVolume', 'musicVolume', 'sfxVolume'] as const).filter(
    (key) => options[key] === undefined,
  );
  return { controls, defaultVolumes, bodyFrames, duck, cues, tracks, style: mood };
}
export type SoundPlan = ReturnType<typeof designSound>;
export function prepareSound(project: string, plan: SoundPlan, list: Entry[]) {
  const dir = mkdir(join(project, 'public/sound'));
  for (const t of plan.tracks) fs.copyFileSync(soundFile(t), join(dir, t.id + '.mp3'));
  // One stem for the entire sequence keeps Studio responsive even with hundreds of shots.
  const n = plan.bodyFrames * 1600;
  const pcm = Buffer.alloc(n * 4);
  for (const cue of plan.cues) {
    const entry = list.find((x) => x.id === cue.id)!;
    const data = ff(['-i', soundFile(entry), '-ac', '2', '-ar', '48000', '-f', 's16le', '-']);
    const start = cue.frame * 1600;
    for (let i = 0; i < Math.min(data.length / 4, n - start); i++) {
      const g = cue.gain * Math.min(1, (n - start - i) / 4800);
      for (const channel of [0, 2]) {
        const at = 4 * (start + i) + channel;
        const value = pcm.readInt16LE(at) + g * data.readInt16LE(i * 4 + channel);
        pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(value))), at);
      }
    }
  }
  ff(['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', '-', join(dir, 'effects.wav')], pcm);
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
