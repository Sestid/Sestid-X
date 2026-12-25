import fs from 'node:fs';
import { join, root, json, hash, digest, ff, write, files, safe, base } from './io.ts';
import { model, regularPath, sourceVersion, type Model } from './editor-state.ts';
import { displayPost, platforms } from './social.ts';
import { targets } from './film-defaults.ts';
import { validEdit } from './editor-fields.ts';

export const registryPath = 'examples/publications.json';
export const publicDir = 'examples/published';
export type Entry = { title: string; hashes: Record<string, string> };
export type Registry = { hidden: string[]; entries: Record<string, Entry> };
export const registry = (cwd = root): Registry => json(join(cwd, registryPath));
// Opaque identifiers keep machine-local project names out of public URLs.
const legacy: Record<string, string> = {
  bbd5852bbc55332e: 'bridge',
  a5e83b08a2ce02ae: 'skills',
  '762a56c9fcf406ee': 'biosphere',
  '3ed88883070e148d': 'starship',
};
export const originals: Record<string, string> = {
  bridge: '赵州桥的水为什么流早了？',
  skills: '用 Claude 写周报',
  biosphere: '生物圈 2 号的氧气去哪了？',
  starship: '星舰双回收，能省多少钱？',
};
export function publicId(job: string) {
  const code = hash(safe(job)).slice(0, 16);
  return legacy[code] ?? 'video-' + code;
}
export const visible = (data: Registry) => ({
  ...Object.fromEntries(Object.entries(originals).filter(([id]) => !data.hidden.includes(id))),
  ...Object.fromEntries(Object.entries(data.entries).map(([id, e]) => [id, e.title])),
});
export function change(data: Registry, id: string, entry?: Entry) {
  if (!Object.hasOwn(originals, id) && !/^video-[a-f0-9]{16}$/.test(id))
    throw Error('无效的公开编号');
  const entries = { ...data.entries },
    hidden = new Set(data.hidden);
  if (entry) {
    entries[id] = entry;
    hidden.delete(id);
  } else {
    if (!Object.hasOwn(visible(data), id)) throw Error('项目未发布');
    delete entries[id];
    if (Object.hasOwn(originals, id)) hidden.add(id);
  }
  return { hidden: [...hidden].sort(), entries };
}

function plain(value: unknown) {
  if (typeof value !== 'string') return '';
  if (
    /(?:file:\/\/|\/(?:Users|home|private|var|tmp|Volumes|opt|root)\/|[A-Za-z]:[\\/]|\.local[\\/]|(?:projects|work|revisions|voices)\/|clone:|\b(?:github_pat_|gh[pousr]_|sk-)[\w-]{12,}|-----BEGIN .*PRIVATE KEY|(?:api[_-]?key|token|password|secret|authorization)\s*[:=]|https?:\/\/\S+\?\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|\0)/i.test(
      value,
    )
  )
    throw Error('公开文案中发现疑似隐私、凭据或本地路径，请先检查标题、字幕和发布文案。');
  return value;
}
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x) => typeof x === 'string').map(plain) : [];
const finite = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
function identifier(x: string) {
  if (
    typeof x !== 'string' ||
    !/^\w[\w-]{0,63}$/.test(x) ||
    ['constructor', 'prototype', '__proto__'].includes(x)
  )
    throw Error('工程中存在不支持的素材编号');
  return x;
}
// Project data is rebuilt field by field. No source code or input request is serialized.
export function sanitize(
  m: Model,
  film: Record<string, unknown>,
  rows: ReturnType<typeof displayPost>[],
) {
  if (!targets.every((k) => m.ids.includes(k)) || m.frames <= m.body)
    throw Error('请使用带品牌片尾的完整工程');
  const shots = m.shots.map((s: any) => ({
    id: identifier(s.id),
    text: plain(s.text),
    headline: plain(s.headline),
    detail: plain(s.detail),
    kind: plain(s.kind),
    labels: strings(s.labels),
    values: Array.isArray(s.values) ? s.values.filter(Number.isFinite) : [],
    unit: plain(s.unit),
    highlights: strings(s.highlights),
    from: finite(s.from),
    frames: finite(s.frames),
    media: s.media
      ? {
          id: identifier(s.media.id),
          caption: plain(s.media.caption),
          fit: plain(s.media.fit),
          focusX: finite(s.media.focusX),
          focusY: finite(s.media.focusY),
          startSec: finite(s.media.startSec),
        }
      : undefined,
  }));
  const media = m.media
    .filter((a) => shots.some((s) => s.media?.id === a.id))
    .map((a: any) => {
      if (typeof a.id !== 'string' || !/^M\d+$/.test(a.id) || !['video', 'image'].includes(a.kind))
        throw Error('无法核准画面素材');
      return {
        id: identifier(a.id),
        kind: plain(a.kind),
        width: finite(a.width),
        height: finite(a.height),
        frames: finite(a.frames),
      };
    });
  const tracks = new Set<string>();
  const props = Object.fromEntries(
    targets.map((k) => {
      const out: (typeof m.props)[string] = {};
      for (const [name, v] of Object.entries(m.props[k])) {
        if (name === 'credit') {
          out.credit = '';
          continue;
        }
        if (name === 'brand' && typeof v !== 'string') throw Error('品牌名称无效');
        if (name === 'musicTrack') {
          if (typeof v !== 'string' || !m.tracks.includes(v) || !/^[a-z]+-\d+$/.test(v))
            throw Error('未登记的背景音乐');
          tracks.add(v);
        } else if (name !== 'brand' && !validEdit(name, v, m.tracks)) continue;
        if (
          name.includes('_') &&
          !shots.some((s) =>
            [
              'heading',
              'note',
              'emphasis',
              'showMedia',
              'mediaCaption',
              'focusX',
              'focusY',
              'fillMedia',
            ].some((key) => name === key + '_' + s.id),
          )
        )
          continue;
        out[name] = typeof v === 'string' ? plain(v) : v;
      }
      if (!out.title) throw Error('缺少可公开的标题');
      return [k, out];
    }),
  );
  const cues = m.cues.map((c: any) => ({
    id: identifier(c.id),
    shot: identifier(c.shot),
    frame: finite(c.frame),
    gain: finite(c.gain),
    reason: plain(c.reason),
  }));
  const posts = rows
    .filter((p) => typeof p.platform === 'string' && Object.hasOwn(platforms, p.platform))
    .map((row) => {
      const p = displayPost(row);
      return {
        platform: p.platform,
        titles: strings(p.titles),
        caption: plain(p.caption),
        tags: strings(p.tags),
      };
    });
  if (!posts.length) throw Error('缺少发布文案，请先导出完整版本');
  if (![m.body, m.frames].every(Number.isSafeInteger)) throw Error('时长无效');
  return {
    theme: plain(film.theme),
    kicker: plain(film.kicker),
    focus: plain(film.focus),
    props,
    shots,
    media,
    posts,
    body: m.body,
    frames: m.frames,
    captions: m.captions.map((c) => ({
      text: plain(c.text),
      startMs: finite(c.startMs),
      endMs: finite(c.endMs),
    })),
    duck: m.duck.map(finite),
    cues,
    effects: Object.fromEntries(
      cues.map((c) => [
        c.id,
        {
          title: plain(m.effects[c.id]?.title) || '动作音效',
          seconds: finite(m.effects[c.id]?.seconds),
        },
      ]),
    ),
    trackNames: Object.fromEntries([...tracks].map((t) => [t, plain(m.trackNames[t]) || t])),
  };
}
export function describe(folder: string, title: string): Entry {
  return {
    title: plain(title),
    hashes: Object.fromEntries(
      files(folder).map((name) => {
        const p = join(folder, name);
        if (fs.statSync(p).size > 95 * 1024 * 1024) throw Error('文件过大，请降低视频码率后重试');
        return [name, digest(p)];
      }),
    ),
  };
}
export function prepare(job: string, folder: string) {
  const m = model(safe(job)),
    id = publicId(job);
  const dir = regularPath(base(job), 'revisions', safe(m.revision));
  const frozen = regularPath(dir, '06-project');
  if (sourceVersion(frozen) !== m.version)
    throw Error('编辑稿已改变，请先导出完整版本，再发布最新成片。');
  const delivery = json(regularPath(dir, '10-qa', 'delivery.json'));
  function input(name: string) {
    const p = regularPath(dir, ...name.split('/'));
    if (
      !fs.statSync(p).isFile() ||
      delivery.artifacts.find((a: { path: string }) => a.path === name)?.digest !== digest(p)
    )
      throw Error('导出文件与交付记录不一致，请重新完整导出');
    return p;
  }
  const film = json(input('06-project/src/film.json'));
  const project = sanitize(m, film, json(input('09-social/posts.json')));
  const pub = (name: string) => input('06-project/public/' + name);
  const output = (name: string) => join(folder, name);
  const convert = (src: string, name: string, options: string[]) =>
    ff([
      '-i',
      src,
      '-map_metadata',
      '-1',
      '-map_metadata:s',
      '-1',
      '-map_chapters',
      '-1',
      ...options,
      output(name),
    ]);
  const picture = (src: string, name: string) =>
    convert(src, name, ['-map', '0:v:0', '-frames:v', '1', '-q:v', '2']);
  const video = (src: string, name: string, silent = false) =>
    convert(src, name, [
      '-map',
      '0:v:0',
      ...(silent ? ['-an'] : ['-map', '0:a:0?']),
      '-c',
      'copy',
      '-movflags',
      '+faststart',
    ]);
  const audio = (src: string, name: string) =>
    convert(src, name, ['-map', '0:a:0', '-c:a', name.endsWith('flac') ? 'flac' : 'copy']);
  audio(pub('mix.wav'), 'voice.flac');
  if (Object.keys(project.trackNames).length) {
    audio(pub('sound/effects.wav'), 'effects.flac');
    for (const t of Object.keys(project.trackNames)) audio(pub('sound/' + t + '.mp3'), t + '.mp3');
  }
  picture(pub('brand/logo.png'), 'logo.png');
  for (const f of ['end-16x9.mp4', 'end-9x16.mp4']) video(pub('brand/' + f), f);
  for (const a of project.media) {
    const f = a.id + (a.kind === 'video' ? '.mp4' : '.jpg');
    if (a.kind === 'video') video(pub('article/' + f), f, true);
    else picture(pub('article/' + f), f);
  }
  const formats = ['portrait', 'landscape'].filter((k) =>
    fs.existsSync(join(dir, '08-export', k + '.mp4')),
  );
  if (!formats.length) throw Error('没有可发布的成片，请先导出视频。');
  for (const k of formats) video(input('08-export/' + k + '.mp4'), k + '.mp4');
  const covers = targets.slice(2).map((k) => k.slice(6) + '.jpg');
  const available = covers.filter((f) => fs.existsSync(join(dir, '08-export/covers', f)));
  if (!available.length) throw Error('请先导出包含封面的版本');
  for (const f of available) picture(input('08-export/covers/' + f), f);
  const title =
    plain(json(input('03-script/plan.json')).title) || String(project.props.Portrait.title);
  const customArt: Record<string, string> = {
    bridge: 'Bridge',
    skills: 'Weekly',
    biosphere: 'Biosphere',
    starship: 'Flight',
  };
  const module = customArt[id];
  const component = module && join(frozen, 'src', module + '.tsx');
  const custom = fs
    .readdirSync(join(frozen, 'src'))
    .some(
      (f) =>
        f.endsWith('.tsx') &&
        !['Article', 'Diagram', 'Orbit', 'Film', 'Root', 'Scenes'].includes(f.slice(0, -4)),
    );
  const illustration =
    component &&
    fs.existsSync(component) &&
    digest(component) === digest(join(root, 'examples/showcase', module + '.tsx'))
      ? id
      : undefined;
  write(output('project.json'), { ...project, illustration, formats, covers: available });
  return {
    entry: describe(folder, title),
    revision: m.revision,
    warning: [
      custom && !illustration
        ? '原片保留定制动画，交互预览将使用通用图解，不上传本地组件源码。'
        : '',
      available.length < 6 ? '原版封面只展示本次导出的比例。' : '',
    ]
      .filter(Boolean)
      .join(' '),
  };
}
