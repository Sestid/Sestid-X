// The public site has its own inputs. Never import the local dashboard scanner or profile.
import fs from 'node:fs';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';
import { publicContent, publicPath } from './check-public.mjs';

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
    [0, 100, 180, 283],
  ],
  [
    'frames',
    '十五秒有多少帧？',
    'Serena',
    791,
    '#60dfd1',
    '从每秒 30 帧换成 60 帧，动画里的画面数量翻倍，时长会变吗？',
    ['帧率', '动画制作'],
    [0, 121, 257, 425, 586],
  ],
  [
    'bridge',
    '赵州桥的水为什么流早了？',
    '作者配音',
    1793,
    '#ff9848',
    '先看桥肩，再听旁白。画面提前给出答案，怎样让讲解和动画重新对上？',
    ['AI 演示', '赵州桥'],
    [
      [0, '找出穿帮的瞬间'],
      [240, '三维演示的难点'],
      [690, '把讲解拆成动作'],
      [1230, '逐段核对节奏'],
    ],
  ],
  [
    'biosphere',
    '生物圈 2 号的氧气去哪了？',
    '作者配音',
    1516,
    '#73d6b2',
    '封闭环境里种着植物，氧气为什么还会减少？一起追踪这座微型生态系统的氧气去向。',
    ['生物圈2号', '生态实验'],
    [
      [0, '氧气去哪了'],
      [345, '封闭的生态系统'],
      [750, '看不见的消耗'],
      [1185, '实验留下的启示'],
    ],
  ],
  [
    'skills',
    '用 Claude 写周报',
    '作者配音',
    1904,
    '#ffab74',
    '每周都要重复解释写作格式？把步骤和范例整理成一个可以复用的 Skill。',
    ['Claude', '周报'],
    [
      [0, '每周重复的工作'],
      [360, '整理写作步骤'],
      [840, '加入周报范例'],
      [1350, '复用与检查'],
    ],
  ],
  [
    'starship',
    '星舰双回收，能省多少钱？',
    'Dylan',
    1846,
    '#ffaa57',
    '回收两级火箭，发射成本就能按比例下降吗？拆开制造、维护和复飞的账单来看。',
    ['星舰', '航天'],
    [
      [0, '算一笔发射账'],
      [390, '双回收意味着什么'],
      [810, '复飞也有成本'],
      [1320, '看懂成本变化'],
    ],
  ],
];

export async function buildPages(parent) {
  fs.mkdirSync(parent, { recursive: true });
  const out = fs.mkdtempSync(join(parent, 'site-'));
  function media(file) {
    const path = 'docs/readme/' + file;
    const bytes = fs.readFileSync(join(root, path));
    if (!publicPath(path) || !publicContent(path, bytes)) throw Error('未核准的展示素材 ' + file);
    const url = 'media/' + file;
    fs.mkdirSync(join(out, 'media/showcase'), { recursive: true });
    fs.writeFileSync(join(out, url), bytes);
    return url;
  }
  const catalog = [],
    items = [],
    models = [];
  for (const [id, title, voice, frames, accent, caption, tags, segments] of examples) {
    const plan = id === 'orbit' ? 'pilot' : id === 'frames' ? 'frames-plan' : '';
    const lines = plan ? JSON.parse(read('examples/' + plan + '.json')).lines : [];
    const shots = segments.map((cut, i) => {
      const from = lines.length ? cut : cut[0],
        next = segments[i + 1];
      const headline = lines[i]?.headline ?? cut[1];
      return {
        id: 'L' + (i + 1),
        from,
        frames: (next === undefined ? frames : lines.length ? next : next[0]) - from,
        headline,
        text:
          lines[i]?.text ??
          (i === 0 ? caption : '试着改写「' + headline + '」，预览上方的章节标题会同步变化。'),
      };
    });
    const stem = plan ? id : 'showcase/' + id;
    const thumb = media(stem + '-still.webp');
    const ids = id === 'orbit' ? ['Landscape', 'Portrait'] : plan ? ['Landscape'] : ['Portrait'];
    const sizes = {},
      props = {},
      sources = {};
    const videos = ids.map((k) => {
      const wide = k === 'Landscape';
      const [width, height] = wide ? [1920, 1080] : plan ? [1080, 1920] : [720, 1280];
      const url = media(stem + (plan ? (wide ? '-wide' : '-tall') : '') + '.mp4');
      sizes[k] = [width, height];
      sources[k] = url;
      props[k] = {
        accent,
        voiceVolume: 0.85,
        showCaptions: true,
        zoom: 1,
        offsetX: 0,
        offsetY: 0,
        ...Object.fromEntries(shots.map((s) => ['heading_' + s.id, s.headline])),
      };
      return {
        name: wide ? '横屏 16:9' : '竖屏 9:16',
        url,
        width,
        height,
        seconds: frames / 30,
        poster: wide || !plan ? thumb : undefined,
      };
    });
    const posts = [{ name: '示例文案', titles: [title], caption, tags, chapters: '' }];
    const version = {
      key: 'demo',
      title,
      voice,
      posts,
      script: lines.map((s) => s.text).join('\n\n'),
      videos,
      pictures: [{ name: '样片预览', url: thumb }],
      audio: [],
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
    models.push({
      id,
      version: 'demo-v1',
      shots,
      frames,
      body: frames,
      props,
      sizes,
      ids,
      sources,
      captions: [],
      media: [],
      cues: [],
      duck: [],
      effects: {},
      tracks: [],
      trackNames: {},
    });
  }
  const result = await build({
    entryPoints: [join(root, 'src/editor-ui.tsx')],
    bundle: true,
    write: false,
    platform: 'browser',
    minify: true,
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', __SESTID_PAGES__: 'true' },
    plugins: [
      {
        name: 'pages-film',
        setup(b) {
          b.onResolve({ filter: /^\.\/editor-film\.ts$/ }, () => ({
            path: join(root, 'src/pages-film.tsx'),
          }));
        },
      },
    ],
  });
  fs.writeFileSync(join(out, 'editor.js'), result.outputFiles[0].contents);
  const html = read('templates/editor.html')
    .replace('EDITOR_ENTRY', './editor.js')
    .replace('EDITOR_MODEL', () =>
      JSON.stringify({ catalog, items, models }).replaceAll('<', '\\u003c'),
    )
    .replace('正在载入本机工程…', '正在载入公开样片…')
    .replace('Sestid X · 视频编辑器', 'Sestid X · 在线体验')
    .replace('<body>', '<body class="online">');
  fs.writeFileSync(join(out, 'index.html'), html);
  return out;
}

if (import.meta.main) {
  const path = await buildPages(join(root, '.cache', 'pages'));
  console.log(path);
  if (process.env.GITHUB_OUTPUT)
    fs.appendFileSync(process.env.GITHUB_OUTPUT, 'path=' + path + '\n');
}
