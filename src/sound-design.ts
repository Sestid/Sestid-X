import { ff, hash } from './io.ts';
import type { Plan } from './contracts.ts';
import type { buildVoice } from './audio.ts';
import type { Entry, Options } from './sound.ts';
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
export function planSound(p: Plan, audio: Audio, options: Options, list: Entry[]) {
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
export type SoundPlan = ReturnType<typeof planSound>;

export function renderEffects(output: string, plan: SoundPlan, source: (id: string) => string) {
  // One stem for the entire sequence keeps Studio responsive even with hundreds of shots.
  const n = plan.bodyFrames * 1600;
  const pcm = Buffer.alloc(n * 4);
  for (const cue of plan.cues) {
    const data = ff(['-i', source(cue.id), '-ac', '2', '-ar', '48000', '-f', 's16le', '-']);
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
  ff(['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', '-', output], pcm);
}
