import { digest, exists, join, json, probe } from './io.ts';
import { mediaDirs, profile } from './profile.ts';
import { signoffId, signoffSpeech, signoffText } from './signoff.ts';
import { alignLines } from './qwen.ts';
import type { Line } from './audio.ts';
import type { Plan, Request } from './contracts.ts';

export const signoffVideos = ['signoff-9x16.mp4', 'signoff-16x9.mp4'] as const;
export const signoffFiles = [...signoffVideos, 'signoff.json'];

// A project owns its copy. Enabling a new host clip must never migrate old projects.
export function signoffDir(project?: string) {
  if (!project)
    return profile.media === 'personal' && profile.fixedSignoff ? mediaDirs.brand : undefined;
  const dir = join(project, 'public/brand');
  return exists(join(dir, 'signoff.json')) ||
    json(join(project, 'src/film.json')).timeline.at(-1)?.fixedSignoff
    ? dir
    : undefined;
}

export function resolveSignoff(
  work: string,
  req: Pick<Request, 'mode'>,
  plan: Pick<Plan, 'lines' | 'summaryId'>,
): FixedSignoff | undefined {
  if (
    req.mode !== 'rewrite' ||
    !plan.summaryId ||
    plan.lines.at(-1)?.id !== signoffId ||
    exists(join(work, 'recordings'))
  )
    return undefined;
  const project = join(work, 'project');
  const dir = signoffDir(exists(project) ? project : undefined);
  return dir ? loadSignoff(dir) : undefined;
}

export function loadSignoff(dir: string) {
  const meta = json(join(dir, 'signoff.json'));
  const frames = meta.frames;
  if (
    meta.speech !== signoffSpeech ||
    !Number.isInteger(frames) ||
    frames < 1 ||
    !Array.isArray(meta.words)
  )
    throw Error('固定品牌视频的话术或时码不匹配，请检查 signoff.json');
  for (const [i, file] of signoffVideos.entries()) {
    const path = join(dir, file);
    if (!exists(path) || digest(path) !== meta.hashes?.[file])
      throw Error('固定品牌视频缺失或已变更 ' + file);
    const streams = probe(path).streams;
    const v = streams.find((s: any) => s.codec_type === 'video');
    const a = streams.find((s: any) => s.codec_type === 'audio');
    if (
      v?.width !== (i ? 1920 : 1080) ||
      v.height !== (i ? 1080 : 1920) ||
      v.avg_frame_rate !== '30/1' ||
      Number(v.nb_frames) !== frames ||
      !(Math.abs(Number(a?.duration) - frames / 30) < 0.04)
    )
      throw Error('固定品牌视频须为同帧数的 30 fps 横竖屏配音版');
  }
  const words: Parameters<typeof alignLines>[1] = meta.words;
  const line: Line = {
    id: signoffId,
    text: signoffText,
    speak: signoffSpeech,
    visual: '品牌口播',
    claimIds: [],
  };
  const { captions } = alignLines([line], words, frames);
  const files = signoffFiles.map((name) => ({
    path: 'public/brand/' + name,
    digest: digest(join(dir, name)),
    origin: '本地自定义品牌',
    usage: '固定品牌口播与时码',
  }));
  return { frames, words, captions, files, video: join(dir, signoffVideos[0]) };
}
export type FixedSignoff = ReturnType<typeof loadSignoff>;
