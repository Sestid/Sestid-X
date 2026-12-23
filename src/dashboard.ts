import fs from 'node:fs';
import { extname, resolve } from 'node:path';
import { mediaDirs } from './profile.ts';
import { join, projectsRoot, read, root, write } from './io.ts';

type FileLink = { name: string; url: string };
type Clip = FileLink & { poster?: string; width?: number; height?: number; seconds?: number };
type Media = { videos: Clip[]; pictures: FileLink[]; audio: FileLink[]; files: FileLink[] };
const empty = (): Media => ({ videos: [], pictures: [], audio: [], files: [] });
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const list = (dir: string) => {
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && !e.isSymbolicLink())
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
  } catch {
    return [];
  }
};
const encode = (s: string) => s.split('/').map(encodeURIComponent).join('/');
const platforms: Record<string, string> = {
  douyin: '抖音',
  kuaishou: '快手',
  channels: '视频号',
  bilibili: 'B 站',
  xiaohongshu: '小红书',
};
const states: Record<string, string> = {
  done: '已完成',
  running: '制作中',
  review: '待预览',
  needs_agent: '待策划',
  blocked: '待处理',
  stale: '已修改',
};

function scan(dir: string, id: string) {
  const folder = join(dir, id);
  // Only inspect known output locations. Do not follow links into source folders or private files.
  const safePath = (rel: string) => {
    const p = resolve(folder, rel);
    if (p !== folder && !p.startsWith(folder + '/')) return;
    try {
      if (fs.realpathSync.native(p) === p) return p;
    } catch {}
  };
  const entries = (rel: string) => {
    const path = safePath(rel);
    return path ? list(path) : [];
  };
  const file = (rel: string) => {
    const path = safePath(rel);
    return path && fs.statSync(path, { throwIfNoEntry: false })?.isFile() ? path : undefined;
  };
  const text = (rel: string) => {
    const path = file(rel);
    return path && fs.statSync(path).size < 2_000_000 ? read(path) : '';
  };
  const data = (rel: string) => {
    try {
      return JSON.parse(text(rel));
    } catch {
      return null;
    }
  };
  const url = (rel: string) => encode(id + '/' + rel);
  function add(items: FileLink[], name: string, path: string) {
    if (file(path)) items.push({ name, url: url(path) });
  }
  const m = data('manifest.json') || {};
  const modified = (rel: string) =>
    fs.statSync(join(folder, rel), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const updated =
    Date.parse(str(m.updatedAt)) ||
    modified('index.html') ||
    modified('work/plan.json') ||
    modified('');
  const extras = empty();
  for (const item of entries('')) {
    if (!item.isFile()) continue;
    const name = item.name,
      ext = extname(name).toLowerCase();
    if (ext === '.mp4') {
      const poster = name.slice(0, -4) + '-poster.jpg';
      extras.videos.push({
        name: name.slice(0, -4),
        url: url(name),
        poster: file(poster) ? url(poster) : undefined,
      });
    } else if (['.mp3', '.wav', '.m4a'].includes(ext)) add(extras.audio, name, name);
    else if (['.png', '.jpg', '.jpeg', '.webp'].includes(ext) && !name.endsWith('-poster.jpg'))
      add(extras.pictures, name, name);
    else if (['.zip', '.md', '.srt'].includes(ext) || name === 'index.html')
      add(extras.files, name === 'index.html' ? '独立预览页' : name, name);
  }
  add(extras.files, '音色对比页', 'listen/index.html');
  add(extras.audio, '全部音色连播', 'listen/all.mp3');
  for (const x of entries('listen/WAV'))
    if (/\.wav$/i.test(x.name)) add(extras.audio, x.name, 'listen/WAV/' + x.name);
  for (const batch of entries('auditions')
    .filter((e) => e.isDirectory())
    .reverse()) {
    const sub = 'auditions/' + batch.name + '/';
    if (batch.name.startsWith('compare-')) {
      add(extras.files, '对比试听 · ' + batch.name.slice(8, 14), sub + 'index.html');
      add(extras.audio, '音色连播 · ' + batch.name.slice(8, 14), sub + 'all.mp3');
    } else if (!file('listen/all.mp3')) {
      for (const take of entries(sub).filter((e) => e.isDirectory())) {
        add(
          extras.audio,
          take.name + ' · ' + batch.name.slice(0, 6),
          sub + take.name + '/voice.wav',
        );
      }
    }
  }
  for (const proof of entries('proofs').filter((e) => e.isDirectory())) {
    const prefix = 'proofs/' + proof.name + '/';
    for (const sub of ['', 'covers/'])
      for (const f of entries(prefix + sub)) {
        if (/\.(jpg|mp4)$/i.test(f.name))
          add(extras.files, '单项校样 · ' + f.name, prefix + sub + f.name);
      }
  }
  add(extras.files, '原文记录', 'work/article.md');
  if (file('work/source.json')) {
    add(extras.files, '纯文本', 'work/article.txt');
    add(extras.files, '原文图片链接', 'work/image-links.txt');
  } else if (file('work/partial/preview.json')) {
    add(extras.files, '公开片段（非全文）', 'work/partial/article.txt');
    add(extras.files, '片段图片链接', 'work/partial/image-links.txt');
  }
  add(extras.files, '当前分镜', 'work/plan.json');
  const versions = entries('revisions')
    .filter((e) => e.isDirectory() && /^r\d+$/.test(e.name))
    .reverse()
    .map((e) => {
      const key = e.name,
        p = 'revisions/' + key + '/',
        media = empty();
      const plan = data(p + '03-script/plan.json');
      const request = data(p + '00-input/request.json');
      const metadata = arr(data(p + '10-qa/media.json'));
      for (const [composition, format] of [
        ['Landscape', '横屏 16:9'],
        ['Portrait', '竖屏 9:16'],
      ]) {
        const path = p + '08-export/' + composition.toLowerCase() + '.mp4';
        const poster = p + '07-preview/' + composition + '.jpg';
        if (file(path)) {
          const info = metadata.find((v: any) => v?.id === composition) as
            Partial<Clip> | undefined;
          media.videos.push({
            url: url(path),
            name: format,
            poster: file(poster) ? url(poster) : undefined,
            width: Number(info?.width) || undefined,
            height: Number(info?.height) || undefined,
            seconds: Number(info?.seconds) || undefined,
          });
        } else add(media.pictures, format + ' · 预览', poster);
        for (const [stem, label] of [
          ['master', '混音'],
          ['voice', '人声'],
          ['music', '配乐'],
          ['effects', '音效'],
        ]) {
          add(
            media.audio,
            format.slice(0, 2) + ' · ' + label,
            p + '07-preview/stems/' + composition + '/' + stem + '.wav',
          );
        }
      }
      for (const ratio of ['9x16', '3x4', '16x9'])
        for (const option of ['A', 'B']) {
          const name = ratio + '-' + option + '.jpg';
          const full = p + '08-export/covers/' + name;
          const preview = p + '07-preview/Cover-' + name;
          add(
            media.pictures,
            ratio.replace('x', ':') + ' · ' + option,
            file(full) ? full : preview,
          );
        }
      const posts = arr(data(p + '09-social/posts.json')).flatMap((v: any) => {
        if (!v || !Object.hasOwn(platforms, v.platform)) return [];
        const name = platforms[v.platform];
        add(media.files, name + '文案', p + '09-social/' + v.platform + '.md');
        return [
          {
            name,
            titles: arr(v.titles).map(str).filter(Boolean),
            caption: str(v.caption),
            tags: arr(v.tags).map(str),
            chapters: str(v.chapters),
          },
        ];
      });
      for (const [label, path] of [
        ['口播稿', '03-script/voice.md'],
        ['字幕 SRT', '04-audio/captions.srt'],
        ['脚本与分镜', '03-script/plan.json'],
        ['时间轴', '05-plan/timeline.json'],
        ['配乐与音效', '05-plan/music.md'],
        ['媒体来源', '05-plan/assets.json'],
        ['完整文案', '09-social/posts.json'],
        ['画面校样', '07-preview/cover-grid.jpg'],
        ['质量检查', '10-qa/review.md'],
        ['响度报告', '10-qa/levels.json'],
      ])
        add(media.files, label, p + path);
      add(media.audio, '口播干声', p + '04-audio/voice.wav');
      add(media.audio, '口播合轨', p + '04-audio/mix.wav');
      const script = text(p + '03-script/voice.md').trim();
      return { key, title: str(plan?.title), voice: str(request?.voice), script, posts, ...media };
    })
    .filter(
      (v) => v.videos.length || v.pictures.length || v.key === m.revision || v.key === m.pending,
    );
  const current =
    versions.find((v) => v.key === (m.state === 'review' ? m.pending : m.revision)) || versions[0];
  const plan = data('work/plan.json');
  const audioOnly = !current && !extras.videos.length && extras.audio.length > 0;
  const kind =
    current?.videos.length || extras.videos.length ? '视频' : audioOnly ? '试听' : '其他';
  const title = current?.title || str(plan?.title) || id;
  const thumb =
    current?.pictures.find((x) => x.name.startsWith('16:9'))?.url ||
    current?.videos[0]?.poster ||
    current?.pictures[0]?.url ||
    extras.videos[0]?.poster ||
    extras.pictures[0]?.url;
  const status =
    m.state === 'done' && !current?.videos.length
      ? '待检查'
      : Object.hasOwn(states, m.state)
        ? states[m.state]
        : kind === '其他'
          ? thumb
            ? '图稿'
            : '资料'
          : kind === '试听'
            ? '试听'
            : '视频';
  return {
    id,
    title,
    updated,
    status,
    kind,
    thumb,
    folder: url(''),
    versions,
    active: current?.key,
    extras,
    studio:
      /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id) && Boolean(file('work/project/src/Root.tsx')),
  };
}
export type LibraryProject = Omit<ReturnType<typeof scan>, 'active' | 'thumb'> & {
  active?: string;
  thumb?: string;
};
export function scanProjects(dir: string): LibraryProject[] {
  return list(dir)
    .filter((e) => e.isDirectory())
    .map((e) => {
      try {
        return scan(dir, e.name);
      } catch {
        return {
          id: e.name,
          title: e.name,
          status: '待检查',
          kind: '其他',
          updated: 0,
          folder: encode(e.name) + '/',
          extras: empty(),
          versions: [],
          studio: false,
        };
      }
    })
    .sort((a, b) => b.updated - a.updated || a.id.localeCompare(b.id));
}
export function buildDashboard(dir = projectsRoot()) {
  const target = join(dir, 'index.html');
  const existing = fs.lstatSync(target, { throwIfNoEntry: false });
  if (existing && (!existing.isFile() || !read(target).includes('<!-- sestidx:dashboard -->'))) {
    throw Error('projects/index.html 已被其他文件占用，请先将原文件改名');
  }
  const items = scanProjects(dir);
  const logoPath = join(mediaDirs.brand, 'logo.png');
  const logo = fs.existsSync(logoPath)
    ? `<img src="data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}" alt="" />`
    : '';
  const payload = JSON.stringify(items).replaceAll('<', '\\u003c');
  const page = read(join(root, 'templates/dashboard.html'))
    .replace('SESTID_LOGO', () => logo)
    .replace('SESTID_DATA', () => payload);
  write(target, page);
  return { path: target, count: items.length };
}
export function refreshDashboard() {
  try {
    buildDashboard();
  } catch (e) {
    console.warn('项目已保留，总面板未刷新', String(e));
  }
}
