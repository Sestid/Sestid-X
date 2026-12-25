// The public site has its own inputs. Never import the local dashboard scanner or profile.
import fs from 'node:fs';
import { audioLevels } from '../src/levels.ts';
import { managedPaths, safeText } from './check-public.mjs';
import { probe, hash, json, exec } from '../src/io.ts';
import { documents, studioSource } from '../src/pages-project.ts';
import { studioTemplate, copyCovers } from './pages-studio.mjs';
import { createHash } from 'node:crypto';
import { validateAnimation } from '../src/animation.ts';
import { resolve, join, dirname } from 'node:path';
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

function published(data, folder) {
  const approved = managedPaths(data);
  const result = new Map();
  for (const [id, entry] of Object.entries(data.entries)) {
    const file = (name) => {
      const rel = 'examples/published/' + id + '/' + name;
      const path = join(folder, rel);
      if (!approved.has(rel) || fs.realpathSync(path) !== path || !fs.lstatSync(path).isFile())
        throw Error('未收录的发布文件');
      const bytes = fs.readFileSync(path);
      if (hash(bytes) !== approved.get(rel) || (name.endsWith('.json') && !safeText(bytes)))
        throw Error('发布文件摘要不符 ' + rel);
      return path;
    };
    const project = json(file('project.json'));
    const animation = validateAnimation(json(file('animation.json')));
    const version = 'release-' + hash(JSON.stringify(entry)).slice(0, 16);
    if (
      !project.formats.length ||
      !project.formats.every((k) => ['portrait', 'landscape'].includes(k))
    )
      throw Error('发布画幅无效');
    if (
      !project.covers.length ||
      !project.covers.every((k) => /^(9x16|16x9|3x4)-[AB]\.jpg$/.test(k))
    )
      throw Error('发布封面无效');
    const voice = id === 'starship' ? 'Dylan' : '作者配音';
    result.set(id, {
      file,
      version,
      voice,
      project,
      animation,
      row: [id, entry.title, voice, project.frames, project.props.Portrait.accent],
    });
  }
  return result;
}
export async function buildPages(
  parent,
  { folder = root, data = json(join(folder, 'examples/publications.json')) } = {},
) {
  const releases = published(data, folder);
  const rows = examples.filter(([id]) => !data.hidden.includes(id) && !releases.has(id));
  for (const entry of releases.values()) rows.push(entry.row);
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
    for (const [id, title, voice, frames, accent] of rows) {
      const managed = releases.get(id);
      const plan = id === 'orbit' ? 'pilot' : id === 'frames' ? 'frames-plan' : '';
      const stem = plan ? id : 'showcase/' + id;
      const directory = managed ? 'studio/' + managed.version + '/' + id + '/' : '';
      if (managed) fs.mkdirSync(join(out, directory), { recursive: true });
      const thumb = managed
        ? directory +
          'covers/' +
          (managed.project.covers.find((f) => f.startsWith('16x9')) || managed.project.covers[0])
        : media(stem + '-still.webp');
      const ids = managed
        ? managed.project.formats.map((k) => (k === 'portrait' ? 'Portrait' : 'Landscape'))
        : id === 'orbit'
          ? ['Landscape', 'Portrait']
          : plan
            ? ['Landscape']
            : ['Portrait'];
      const videos = ids.map((k) => {
        const wide = k === 'Landscape';
        const [width, height] = wide ? [1920, 1080] : plan ? [1080, 1920] : [720, 1280];
        const url = managed
          ? directory + k.toLowerCase() + '.mp4'
          : media(stem + (plan ? (wide ? '-wide' : '-tall') : '') + '.mp4');
        if (managed) fs.copyFileSync(managed.file(k.toLowerCase() + '.mp4'), join(out, url));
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
        managed,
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
          .filter(
            (id) =>
              id.startsWith('Cover-') &&
              (!managed || managed.project.covers.includes(id.slice(6) + '.jpg')),
          )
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
    copyCovers(out, models, releases);
    const template = join(tmp, 'src');
    fs.mkdirSync(template);
    for (const [name, content] of Object.entries(source))
      if (name.startsWith('src/')) fs.writeFileSync(join(tmp, name), content);
    // Select one frozen composition at startup. Other projects do not initialize its modules.
    const cases = [];
    for (const model of models.filter((m) => m.animation)) {
      const { animation } = releases.get(model.id);
      const zip = Object.fromEntries(
        Object.entries(source).filter(([key]) => !key.startsWith('src/') || key === 'src/index.ts'),
      );
      for (const [name, code] of Object.entries(animation)) {
        const path = join(template, model.id, name);
        fs.mkdirSync(dirname(path), { recursive: true });
        fs.writeFileSync(path, code);
        zip['src/' + name] = code;
      }
      // Type-check against public data before shipping. A missing custom field or asset
      // must fail the build instead of silently changing the composition.
      const dir = join(template, model.id);
      for (const [file, content] of Object.entries(studioSource(model, model.props)))
        fs.writeFileSync(join(dir, file.slice(4)), content);
      const config = { ...JSON.parse(zip['tsconfig.json']), include: ['**/*.ts', '**/*.tsx'] };
      fs.writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(config));
      try {
        exec(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', dir]);
      } catch (error) {
        const codes = String(error.stdout || '').match(/TS\d+/g) ?? [];
        throw Error('动画与精简工程不兼容 ' + model.id + ' ' + codes.slice(0, 4).join(', '));
      }
      fs.writeFileSync(join(out, model.mediaBase, 'template.json'), JSON.stringify(zip));
      cases.push(
        'case ' +
          JSON.stringify(model.id) +
          ': return require(' +
          JSON.stringify('./' + model.id + '/Film') +
          ');',
      );
    }
    const entry = join(template, 'select.ts');
    fs.writeFileSync(
      entry,
      `
      import {example} from ${JSON.stringify(join(root, 'src/editor-online.ts'))};
      function selected(){
        const project=example();
        if(!project.animation)return require('./Film');
        switch(project.id){${cases.join('\n')}}
        throw Error('缺少对应项目的动画，请刷新页面');
      }
      export const {Movie,Cover}=selected();
    `,
    );
    const result = await bundleEditor(entry, {
      name: 'public-project',
      setup(b) {
        b.onResolve({ filter: /\/film\.json$/ }, () => ({
          path: join(root, 'src/pages-data.ts'),
        }));
        b.onResolve({ filter: /^\.\/Scenes$/ }, (args) =>
          args.importer === join(template, 'Film.tsx')
            ? { path: 'scenes', namespace: 'public' }
            : undefined,
        );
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
    // The header keeps the approved brand even when individual projects are unpublished.
    fs.copyFileSync(publicFile('examples/showcase/brand/logo.png'), join(out, 'brand.png'));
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
