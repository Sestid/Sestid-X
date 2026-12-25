// The public site has its own inputs. Never import the local dashboard scanner or profile.
import fs from 'node:fs';
import { audioLevels } from '../src/levels.ts';
import { probe } from '../src/io.ts';
import { documents } from '../src/pages-project.ts';
import { studioTemplate, copyCovers } from './pages-studio.mjs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
import { bundleEditor } from '../src/editor-bundle.ts';
import { publicFile, pagesProject, seedStudio } from './pages-project.mjs';

const root = resolve(import.meta.dirname, '..');
const read = (path) => fs.readFileSync(join(root, path), 'utf8');
const examples = [
  ['orbit', '给小行星掐表', 'Uncle_Fu', 450, '#ff994f'],
  ['frames', '十五秒有多少帧？', 'Serena', 791, '#60dfd1'],
  ['bridge', '赵州桥的水为什么流早了？', '作者配音', 1793, '#ff9848'],
  ['biosphere', '生物圈 2 号的氧气去哪了？', '作者配音', 1516, '#73d6b2'],
  ['skills', '用 Claude 写周报', '作者配音', 1904, '#ffab74'],
  ['starship', '星舰双回收，能省多少钱？', 'Dylan', 1846, '#ffaa57'],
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
  const cache = join(root, '.cache');
  fs.mkdirSync(cache, { recursive: true });
  const tmp = fs.mkdtempSync(join(cache, 'seed-'));
  try {
    const library = seedStudio(tmp),
      footage = new Map();
    const catalog = [],
      items = [],
      models = [];
    for (const [id, title, voice, frames, accent] of examples) {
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
      const { model, audio, script, posts } = pagesProject({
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
      const docs = documents(model, model.props, posts).map(({ name, text, label }) => {
        const url = model.mediaBase + name;
        fs.writeFileSync(join(out, url), text);
        return { name: label, url };
      });
      const levels = videos.map((v) => {
        const path = join(out, v.url);
        const meta = probe(path);
        const stream = meta.streams.find((s) => s.codec_type === 'video');
        if (!stream || !meta.streams.some((s) => s.codec_type === 'audio'))
          throw Error('样片音视频不完整 ' + id);
        if (!plan && Number(stream.nb_frames) !== model.frames)
          throw Error('原片与工程帧数不一致 ' + id);
        Object.assign(v, {
          width: stream.width,
          height: stream.height,
          seconds: Number(meta.format.duration),
        });
        return { name: v.name, ...audioLevels(path) };
      });
      const review = videos.map((v, i) =>
        [
          v.name,
          v.width + ' × ' + v.height,
          v.seconds.toFixed(2) + ' 秒',
          levels[i].integratedLUFS + ' LUFS',
          levels[i].truePeakDbTP + ' dBTP',
          ...levels[i].warnings,
        ].join(' · '),
      );
      for (const [filename, name, text] of [
        ['levels.json', '原片响度报告', JSON.stringify(levels, null, 2)],
        ['review.md', '原片质量检查', ['# 公开原片 · 音视频检查', ...review].join('\n\n')],
      ]) {
        const url = model.mediaBase + filename;
        fs.writeFileSync(join(out, url), text);
        docs.push({ name, url });
      }
      const version = {
        key: 'demo',
        title,
        voice,
        posts,
        script,
        videos,
        pictures: model.ids
          .filter((id) => id.startsWith('Cover-'))
          .map((id) => ({
            name: id.slice(6).replace('x', ':').replace('-', ' · '),
            url: model.mediaBase + 'covers/' + id.slice(6) + '.jpg',
          })),
        audio,
        files: [...videos, ...docs, { name: '画面校样', url: model.mediaBase + 'covers/grid.jpg' }],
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
        extras: {
          videos: [],
          pictures: [],
          audio: [],
          files: model.media.map((a) => ({
            name: (a.kind === 'video' ? '视频' : '图片') + ' · ' + a.id,
            url: model.mediaBase + 'article/' + a.id + (a.kind === 'video' ? '.mp4' : '.jpg'),
          })),
        },
      });
      items.push({ id, title, poster: thumb });
      models.push(model);
    }
    const source = studioTemplate();
    fs.writeFileSync(join(out, 'studio/template.json'), JSON.stringify(source));
    copyCovers(out, models);
    const template = join(tmp, 'src');
    fs.mkdirSync(template);
    for (const [name, content] of Object.entries(source))
      if (name.startsWith('src/')) fs.writeFileSync(join(tmp, name), content);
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
