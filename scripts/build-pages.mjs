// The public site has its own inputs. Never import the local dashboard scanner or profile.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { bundleEditor } from '../src/editor-bundle.ts';
import { publicFile, pagesProject, seedStudio } from './pages-project.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (path) => fs.readFileSync(join(root, path), 'utf8');
const examples = [
  [
    'orbit',
    '给小行星掐表',
    'Uncle_Fu',
    450,
    '#ff994f',
    '15 秒看懂天文学家如何用亮度变化，给远处的小行星计时。',
    ['小行星', '太空科普'],
  ],
  [
    'frames',
    '十五秒有多少帧？',
    'Serena',
    791,
    '#60dfd1',
    '从每秒 30 帧换成 60 帧，动画里的画面数量翻倍，时长会变吗？',
    ['帧率', '动画制作'],
  ],
  [
    'bridge',
    '赵州桥的水为什么流早了？',
    '作者配音',
    1793,
    '#ff9848',
    '先看桥肩，再听旁白。画面提前给出答案，怎样让讲解和动画重新对上？',
    ['AI 演示', '赵州桥'],
  ],
  [
    'biosphere',
    '生物圈 2 号的氧气去哪了？',
    '作者配音',
    1516,
    '#73d6b2',
    '封闭环境里种着植物，氧气为什么还会减少？一起追踪这座微型生态系统的氧气去向。',
    ['生物圈2号', '生态实验'],
  ],
  [
    'skills',
    '用 Claude 写周报',
    '作者配音',
    1904,
    '#ffab74',
    '每周都要重复解释写作格式？把步骤和范例整理成一个可以复用的 Skill。',
    ['Claude', '周报'],
  ],
  [
    'starship',
    '星舰双回收，能省多少钱？',
    'Dylan',
    1846,
    '#ffaa57',
    '回收两级火箭，发射成本就能按比例下降吗？拆开制造、维护和复飞的账单来看。',
    ['星舰', '航天'],
  ],
];

export async function buildPages(parent) {
  fs.mkdirSync(parent, { recursive: true });
  const out = fs.mkdtempSync(join(parent, 'site-'));
  function media(file) {
    const path = 'docs/readme/' + file;
    const url = 'media/' + file;
    fs.mkdirSync(join(out, 'media/showcase'), { recursive: true });
    fs.copyFileSync(publicFile(path), join(out, url));
    return url;
  }
  const tmp = fs.mkdtempSync(join(parent, 'seed-'));
  try {
    const library = seedStudio(tmp),
      footage = new Map();
    const catalog = [],
      items = [],
      models = [];
    for (const [id, title, voice, frames, accent, caption, tags] of examples) {
      const plan = id === 'orbit' ? 'pilot' : id === 'frames' ? 'frames-plan' : '';
      const stem = plan ? id : 'showcase/' + id;
      const thumb = media(stem + '-still.webp');
      const ids = id === 'orbit' ? ['Landscape', 'Portrait'] : plan ? ['Landscape'] : ['Portrait'];
      const videos = ids.map((k) => {
        const wide = k === 'Landscape';
        const [width, height] = wide ? [1920, 1080] : plan ? [1080, 1920] : [720, 1280];
        const url = media(stem + (plan ? (wide ? '-wide' : '-tall') : '') + '.mp4');
        if (!footage.has(id)) footage.set(id, join(out, url));
        return {
          name: wide ? '横屏 16:9' : '竖屏 9:16',
          url,
          width,
          height,
          seconds: frames / 30,
          poster: wide || !plan ? thumb : undefined,
        };
      });
      const { model, audio, script } = pagesProject({
        id,
        title,
        accent,
        plan,
        ids,
        out,
        library,
        tmp,
        footage,
      });
      const posts = [{ name: '示例文案', titles: [title], caption, tags, chapters: '' }];
      const version = {
        key: 'demo',
        title,
        voice,
        posts,
        script,
        videos,
        pictures: [{ name: '样片预览', url: thumb }],
        audio,
        files: videos,
      };
      catalog.push({
        id,
        title,
        kind: plan ? '入门样片' : '定制案例',
        status: plan ? '入门样片' : '定制案例',
        thumb,
        studio: true,
        active: 'demo',
        versions: [version],
        extras: { videos: [], pictures: [], audio: [], files: [] },
      });
      items.push({ id, title, poster: thumb });
      models.push(model);
    }
    const template = join(root, 'templates/remotion/src');
    const result = await bundleEditor(join(template, 'Film.tsx'), {
      name: 'public-project',
      setup(b) {
        b.onResolve({ filter: /^\.\/film\.json$/ }, () => ({
          path: join(root, 'src/pages-data.ts'),
        }));
        b.onResolve({ filter: /^\.\/Scenes$/ }, () => ({ path: 'scenes', namespace: 'public' }));
        b.onLoad({ filter: /.*/, namespace: 'public' }, () => ({
          resolveDir: template,
          loader: 'tsx',
          contents: `
            import {Sequence} from 'remotion';
            import {Shot} from './Film';
            import film from './film.json';
            export const Scenes=({p})=>film.timeline.map((s,i)=>
             <Sequence key={s.id} name={s.id} from={s.from} durationInFrames={s.frames}><Shot n={i} p={p}/></Sequence>);
          `,
        }));
      },
    });
    fs.writeFileSync(join(out, 'editor.js'), result);
    const version = createHash('sha256').update(result).digest('hex').slice(0, 12);
    const html = read('templates/editor.html')
      .replace('EDITOR_ENTRY', './editor.js?v=' + version)
      .replace('EDITOR_MODEL', () =>
        JSON.stringify({ catalog, items, models }).replaceAll('<', '\\u003c'),
      )
      .replace('正在载入本机工程…', '正在载入公开样片…')
      .replace('Sestid X · 视频编辑器', 'Sestid X · 在线体验')
      .replace('<body>', '<body class="online">');
    fs.writeFileSync(join(out, 'index.html'), html);
    return out;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const path = await buildPages(join(root, '.cache', 'pages'));
  console.log(path);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'path=' + path + '\n');
}
