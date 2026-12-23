import { mediaDirs, profile } from './profile.ts';
import { digest, exists, join, probe, read, root } from './io.ts';
import type { buildVoice } from './audio.ts';

export const template = join(root, 'templates/remotion');
export const brandColor = profile.color;

export const brandFiles = ['logo.png', 'end-9x16.mp4', 'end-16x9.mp4'] as const;
export function brandAssets(project = template) {
  const dir = project === template ? mediaDirs.brand : join(project, 'public/brand');
  // Frozen projects created before branding keep their original timing and renderer.
  if (project !== template && !read(join(project, 'src/Film.tsx')).includes('film.outroFrames'))
    return { frames: 0, files: [] };
  const files = brandFiles.map((name) => {
    const path = 'public/brand/' + name,
      local = join(dir, name);
    if (!exists(local)) throw Error('缺少品牌文件 ' + local);
    return {
      path,
      digest: digest(local),
      origin: profile.media === 'personal' ? '本地自定义品牌' : '本地品牌模板',
      usage: name === 'logo.png' ? '片头标识与封面' : '固定片尾 · 保留原声',
    };
  });
  let frames = 0;
  for (let i = 0; i < 2; i++) {
    const streams = probe(join(dir, brandFiles[i + 1])).streams;
    const v = streams.find((x: any) => x.codec_type === 'video');
    const a = streams.find((x: any) => x.codec_type === 'audio');
    const count = Number(v?.nb_frames);
    if (
      !a ||
      !v ||
      v.width !== (i ? 1920 : 1080) ||
      v.height !== (i ? 1080 : 1920) ||
      v.avg_frame_rate !== '30/1' ||
      !Number.isInteger(count) ||
      count < 1 ||
      (i && frames !== count) ||
      Math.abs(Number(a.duration) - count / 30) > 0.1
    )
      throw Error('片尾需要同帧数、带声音的 30 fps 横竖高清视频');
    frames = count;
  }
  return { frames, files };
}

export function narrationSeconds(fixedSec: number | undefined, frames: number) {
  if (fixedSec === undefined) return undefined;
  const remaining = fixedSec * 30 - frames;
  if (remaining < 30) throw Error('总时长不足以容纳片尾和口播，请延长 fixedSec');
  return remaining / 30;
}

type Audio = ReturnType<typeof buildVoice>;
export function withOutro(audio: Audio, outroFrames: number) {
  const last = audio.timeline.at(-1);
  if (!last) throw Error('缺少口播镜头');
  const bodyFrames = last.from + last.frames;
  if (audio.totalFrames !== bodyFrames && audio.totalFrames !== bodyFrames + outroFrames)
    throw Error('口播与片尾帧数不一致');
  return { ...audio, bodyFrames, outroFrames, totalFrames: bodyFrames + outroFrames };
}
