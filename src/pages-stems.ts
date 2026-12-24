import { musicGain } from '../templates/remotion/src/soundGain.ts';
import type { Example } from './editor-online.ts';
import type { Props } from './film-defaults.ts';

const rate = 48000;
function wav(frames: number, sample: (frame: number, ch: number) => number) {
  const buffer = new ArrayBuffer(44 + frames * 4);
  const view = new DataView(buffer);
  const word = (offset: number, n: number) => view.setUint16(offset, n, true);
  const size = (offset: number, n: number) => view.setUint32(offset, n, true);
  const label = (offset: number, s: string) =>
    new Uint8Array(buffer, offset, 4).set(new TextEncoder().encode(s));
  label(0, 'RIFF');
  size(4, buffer.byteLength - 8);
  label(8, 'WAVE');
  label(12, 'fmt ');
  size(16, 16);
  word(20, 1);
  word(22, 2);
  size(24, rate);
  size(28, rate * 4);
  word(32, 4);
  word(34, 16);
  label(36, 'data');
  size(40, frames * 4);
  for (let i = 0; i < frames; i++)
    for (let ch = 0; ch < 2; ch++)
      view.setInt16(
        44 + i * 4 + ch * 2,
        Math.max(-32768, Math.min(32767, Math.round(sample(i, ch) * 32768))),
        true,
      );
  return new Blob([buffer], { type: 'audio/wav' });
}
// Generate only the selected mix on demand. No microphone or server-side processing.
export async function stems(m: Example, p: Props) {
  const context = new OfflineAudioContext(2, 1, rate);
  async function decode(name: string) {
    const response = await fetch(m.mediaBase + name);
    if (!response.ok) throw Error('缺少音频素材 ' + name);
    const data = await context.decodeAudioData(await response.arrayBuffer());
    return [data.getChannelData(0), data.getChannelData(data.numberOfChannels - 1)];
  }
  if (!m.tracks.includes(String(p.musicTrack))) throw Error('找不到对应配乐');
  const [voice, music, fx] = await Promise.all([
    decode('mix.wav'),
    decode('sound/' + p.musicTrack + '.mp3'),
    decode('sound/effects.wav'),
  ]);
  const frames = m.body * 1600;
  const mix = [new Float32Array(frames), new Float32Array(frames)];
  const gain = Array.from({ length: m.body }, (_, i) =>
    musicGain(
      i,
      m.body,
      m.duck,
      p.musicEnabled ? Number(p.musicVolume) : 0,
      Number(p.duckingStrength),
    ),
  );
  function stem(channels: Float32Array[], level: number | number[]) {
    return wav(frames, (i, ch) => {
      const value =
        typeof level === 'number'
          ? (channels[ch][i] ?? 0) * level
          : channels[ch][i % channels[ch].length] * level[Math.floor(i / 1600)];
      mix[ch][i] += value;
      return value;
    });
  }
  const speech = stem(voice, Number(p.voiceVolume)),
    bgm = stem(music, gain),
    effects = stem(fx, p.sfxEnabled ? Number(p.sfxVolume) : 0);
  return { master: wav(frames, (i, ch) => mix[ch][i]), voice: speech, music: bgm, effects };
}
