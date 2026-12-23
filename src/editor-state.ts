import fs from 'node:fs';
import type { RenderStep } from './render.ts';
import { z } from 'zod';
import { savedProps, targets, dimensions, type Registry } from './compose.ts';
import { base, join, read, json, write, hash, files, digest, projectsRoot, safe } from './io.ts';

export function regularPath(root: string, ...parts: string[]) {
  let path = root;
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || /[\\/\0]/.test(part)) throw Error('路径无效');
    path = join(path, part);
    if (fs.lstatSync(path).isSymbolicLink()) throw Error('不接受符号链接');
  }
  return path;
}
export function projectPath(id: string) {
  return regularPath(projectsRoot(), safe(id), 'work', 'project');
}
export function sourceVersion(project: string) {
  const dir = regularPath(project, 'src');
  return hash(JSON.stringify(files(dir).map((name) => [name, digest(join(dir, name))])));
}
const number = z.number(),
  bool = z.boolean();
const fieldRules = [
  [
    /^title$/,
    z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((s) => s.split('\n').length <= 2),
  ],
  [/^(accent|highlightColor)$/, z.string().regex(/^#[a-f0-9]{6}$/i)],
  [/^offset[XY]$/, number.min(-220).max(220)],
  [/^zoom$/, number.min(0.6).max(1.35)],
  [/^(voiceVolume|musicVolume|sfxVolume|outroVolume|duckingStrength)$/, number.min(0).max(1)],
  [/^(showCaptions|sfxEnabled|musicEnabled|showMedia_.+|fillMedia_.+)$/, bool],
  [/^focus[XY]_.+$/, number.min(0).max(100)],
  [/^mediaCaption_.+$/, z.string().max(22)],
  [/^(heading_|note_|emphasis_).+$/, z.string().max(160)],
] as const;
export function editCode(code: string, changes: Registry, tracks: string[]) {
  const ranges = new Map<string, [number, number]>();
  const props = savedProps(code, (id, k, a, b) => ranges.set(id + '/' + k, [a, b]));
  const edits: { start: number; end: number; text: string }[] = [];
  for (const [id, patch] of Object.entries(changes)) {
    if (
      !targets.includes(id) ||
      !props[id] ||
      !patch ||
      typeof patch !== 'object' ||
      Array.isArray(patch)
    )
      throw Error('未知合成');
    for (const [key, value] of Object.entries(patch)) {
      const range = ranges.get(id + '/' + key);
      const rule =
        key === 'musicTrack'
          ? z.string().refine((v) => tracks.includes(v))
          : fieldRules.find(([re]) => re.test(key))?.[1];
      if (
        !range ||
        !rule ||
        typeof value !== typeof props[id][key] ||
        !rule.safeParse(value).success
      )
        throw Error('无效属性或超出范围 · ' + key);
      if (value === props[id][key]) continue;
      // Escape braces to keep the generated defaultProps boundary unambiguous for old projects.
      const text = JSON.stringify(value).replaceAll('}', '\\u007d').replaceAll('<', '\\u003c');
      edits.push({ start: range[0], end: range[1], text });
      props[id][key] = value;
    }
  }
  let next = code;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start))
    next = next.slice(0, start) + text + next.slice(end);
  if (JSON.stringify(savedProps(next)) !== JSON.stringify(props)) throw Error('保存校验失败');
  return next;
}
export function checkVersion(project: string, version: string) {
  if (!version || version !== sourceVersion(project))
    throw Error('工程已在别处修改，请刷新后重新编辑。当前更改尚未写入。');
}
export function saveEdits(project: string, version: string, changes: Registry) {
  const path = regularPath(project, 'src', 'Root.tsx');
  const old = read(path),
    film = json(regularPath(project, 'src', 'film.json'));
  const next = editCode(old, changes, film.sound?.tracks ?? []);
  checkVersion(project, version);
  if (old !== next) write(path, next);
  return { version: sourceVersion(project) };
}
export function model(id: string) {
  const project = projectPath(id);
  const film = json(regularPath(project, 'src', 'film.json'));
  const props = savedProps(read(regularPath(project, 'src', 'Root.tsx')));
  const manifest = json(regularPath(base(id), 'manifest.json'));
  const trackNames: Record<string, string> = {};
  const effects: Record<string, { title: string; seconds: number }> = {};
  if (film.sound && fs.existsSync(join(project, 'public/sound/sources.json'))) {
    const sources = json(regularPath(project, 'public', 'sound', 'sources.json'));
    for (const row of sources) {
      if (row.kind === 'music' && typeof row.title === 'string') trackNames[row.id] = row.title;
      if (row.kind === 'effect') effects[row.id] = { title: row.title, seconds: row.seconds };
    }
  }
  const sizes: Record<string, number[]> = { Portrait: [1080, 1920], Landscape: [1920, 1080] };
  for (const [k, v] of Object.entries(dimensions))
    for (const label of ['A', 'B']) sizes['Cover-' + k + '-' + label] = v;
  const ids = targets.filter((k) => props[k]?.title);
  if (!ids.length || !film.timeline?.length || !Number.isInteger(film.totalFrames))
    throw Error('此工程暂不支持，请使用 Studio');
  return {
    id,
    version: sourceVersion(project),
    props,
    ids,
    sizes,
    revision: manifest.revision,
    frames: film.totalFrames,
    body: (film.bodyFrames ?? film.totalFrames) as number,
    captions: (film.captions ?? []) as { startMs: number; endMs: number; text: string }[],
    media: (film.article ?? []) as { id: string; kind: 'image' | 'video'; frames: number }[],
    cues: (film.sound?.cues ?? []) as { id: string; frame: number; reason: string; shot: string }[],
    duck: (film.sound?.duck ?? []) as number[],
    effects,
    shots: film.timeline as {
      id: string;
      from: number;
      frames: number;
      text: string;
      headline?: string;
      media?: { id: string; startSec?: number; caption?: string };
    }[],
    tracks: (film.sound?.tracks || []) as string[],
    trackNames,
  };
}
export type Model = ReturnType<typeof model>;
export type Task = {
  busy: boolean;
  note: string;
  mode?: 'one' | 'all';
  target?: string;
  step?: RenderStep;
  started?: number;
  finished?: number;
  error?: string;
  download?: string;
  revision?: string;
};
