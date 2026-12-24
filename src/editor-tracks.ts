import type { Model } from './editor-state.ts';
import type { Props } from './compose.ts';

export const fps = 30;
export const labelWidth = 132;
export const timecode = (frame: number, withFrames = false) => {
  const n = Math.max(0, Math.floor(frame));
  const pad = (v: number) => String(v).padStart(2, '0');
  return (
    pad(Math.floor(n / (fps * 60))) +
    ':' +
    pad(Math.floor(n / fps) % 60) +
    (withFrames ? ':' + pad(n % fps) : '')
  );
};
export function frameAt(x: number, width: number, frames: number) {
  return Math.min(frames - 1, Math.max(0, Math.floor((x / Math.max(1, width)) * frames)));
}

export type Clip = {
  from: number;
  end: number;
  label: string;
  hint?: string;
  image?: string;
  muted?: boolean;
  key?: string;
};
export type Lane = {
  kind: 'shots' | 'media' | 'captions' | 'voice' | 'music' | 'effects' | 'outro';
  name: string;
  tab: '画面' | '分镜' | '声音';
  toggle?: string;
  clips: Clip[];
  audio?: string;
  volume?: string;
};
export type Timing = Pick<
  Model,
  'id' | 'shots' | 'captions' | 'media' | 'effects' | 'body' | 'frames' | 'cues' | 'trackNames'
> & { sources?: Record<string, string> };

// All clips use the same half-open frame intervals as Remotion Sequence.
export function lanesFor(m: Timing, p: Props, wide: boolean): Lane[] {
  const { frames, body, shots } = m;
  const pub = '/media/' + encodeURIComponent(m.id) + '/';
  const lanes: Lane[] = [
    {
      kind: 'shots',
      name: '视频',
      tab: '分镜',
      clips: shots.map((s, i) => ({
        from: s.from,
        end: s.from + s.frames,
        label: String(i + 1).padStart(2, '0') + '  ' + (p['heading_' + s.id] || s.headline || s.id),
        hint: s.text,
      })),
    },
  ];
  const demo = m.sources;
  if (demo) {
    lanes.push({
      kind: 'captions',
      name: '章节标题',
      tab: '分镜',
      toggle: 'showCaptions',
      clips: shots.map((s) => ({
        from: s.from,
        end: s.from + s.frames,
        label: String(p['heading_' + s.id] || '空标题'),
      })),
    });
    lanes.push({
      kind: 'voice',
      name: '原片音量',
      tab: '声音',
      volume: 'voiceVolume',
      toggle: 'voiceVolume',
      audio: demo[wide ? 'Landscape' : 'Portrait'],
      clips: [{ from: 0, end: body, label: '原片混音' }],
    });
    return lanes;
  }
  const hasOutro = body < frames;
  if (hasOutro) lanes[0].clips.push({ from: body, end: frames, label: '品牌片尾' });
  const media: Clip[] = [];
  for (const shot of shots) {
    const ref = shot.media;
    if (!ref) continue;
    const asset = m.media.find((a) => a.id === ref.id);
    if (!asset) continue;
    const length =
      asset.kind === 'image'
        ? shot.frames
        : Math.min(shot.frames, asset.frames - Math.round((ref.startSec ?? 0) * fps));
    if (length < 2) continue;
    media.push({
      from: shot.from,
      end: shot.from + length,
      label: (asset.kind === 'video' ? '视频 ' : '图片 ') + asset.id,
      image:
        asset.kind === 'image'
          ? pub + 'article/' + encodeURIComponent(asset.id) + '.jpg'
          : undefined,
      hint: String(p['mediaCaption_' + shot.id] ?? ref.caption ?? ''),
      muted: p['showMedia_' + shot.id] === false,
      key: 'showMedia_' + shot.id,
    });
  }
  if (media.length) lanes.push({ kind: 'media', name: '文章素材', tab: '分镜', clips: media });
  if (m.captions.length)
    lanes.push({
      kind: 'captions',
      name: '字幕',
      tab: '分镜',
      toggle: 'showCaptions',
      clips: m.captions
        .map((c) => ({
          from: Math.ceil((c.startMs * fps) / 1000),
          end: Math.min(body, Math.ceil((c.endMs * fps) / 1000)),
          label: c.text,
        }))
        .filter((c) => c.end > c.from),
    });
  lanes.push({
    kind: 'voice',
    name: '旁白',
    tab: '声音',
    audio: pub + 'mix.wav',
    volume: 'voiceVolume',
    toggle: 'voiceVolume',
    clips: [{ from: 0, end: body, label: '旁白' }],
  });
  if ('musicEnabled' in p) {
    const track = String(p.musicTrack);
    lanes.push({
      kind: 'music',
      name: '配乐',
      tab: '声音',
      toggle: 'musicEnabled',
      audio: pub + 'sound/' + encodeURIComponent(track) + '.mp3',
      volume: 'musicVolume',
      clips: [{ from: 0, end: body, label: m.trackNames[track] || track, hint: track }],
    });
  }
  if ('sfxEnabled' in p)
    lanes.push({
      kind: 'effects',
      name: '音效',
      tab: '声音',
      toggle: 'sfxEnabled',
      audio: pub + 'sound/effects.wav',
      volume: 'sfxVolume',
      clips: m.cues
        .filter((c) => c.frame >= 0 && c.frame < body)
        .map((c) => {
          const source = m.effects[c.id];
          return {
            from: c.frame,
            end: Math.min(body, c.frame + Math.max(1, Math.ceil((source?.seconds || 0) * fps))),
            label: source?.title || c.id,
            hint: c.reason,
          };
        }),
    });
  if (hasOutro)
    lanes.push({
      kind: 'outro',
      name: '品牌片尾',
      tab: '声音',
      toggle: 'outroVolume',
      volume: 'outroVolume',
      audio: pub + 'brand/end-' + (wide ? '16x9' : '9x16') + '.mp4',
      clips: [{ from: body, end: frames, label: '片尾原声' }],
    });
  return lanes;
}
export const binsPerFrame = 4;
export function audioPeaks(
  buffer: Pick<
    AudioBuffer,
    'duration' | 'length' | 'numberOfChannels' | 'getChannelData' | 'sampleRate'
  >,
) {
  const step = buffer.sampleRate / (fps * binsPerFrame);
  const data = new Float32Array(Math.ceil(buffer.length / step));
  let max = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) {
      const stop = Math.min(samples.length, Math.floor((i + 1) * step));
      let level = data[i];
      for (let j = Math.floor(i * step); j < stop; j++)
        level = Math.max(level, Math.abs(samples[j]));
      data[i] = level;
      max = Math.max(max, level);
    }
  }
  return { data, max, duration: buffer.duration };
}
