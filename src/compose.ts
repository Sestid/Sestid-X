import { mediaDirs, profile } from './profile.ts';
import fs from 'node:fs';
import { brandAssets, brandFiles, brandColor, withOutro } from './brand.ts';
import ts from 'typescript';
import { copyTree, join, json, read, root, write, mkdir } from './io.ts';
import type { buildVoice } from './audio.ts';
import type { Plan } from './contracts.ts';
import { catalog, prepareSound, type SoundPlan } from './sound.ts';
import { assetName, type Asset } from './media.ts';
export const dimensions = { '9x16': [1080, 1920], '3x4': [1080, 1440], '16x9': [1920, 1080] };
export const targets = [
  'Portrait',
  'Landscape',
  ...Object.keys(dimensions).flatMap((s) => ['A', 'B'].map((v) => 'Cover-' + s + '-' + v)),
];
export type Design = {
  focus?: string;
  title: string;
  credit: string;
  kicker: string;
  coverA: string;
  coverB: string;
  theme: string;
  accent?: string;
};
export type Props = Record<string, string | number | boolean>;
export type Registry = Record<string, Props>;

// Parse literals without executing an edited project.
export function savedProps(
  src: string,
  locate?: (target: string, key: string, start: number, end: number) => void,
): Registry {
  const result: Registry = {};
  const file = ts.createSourceFile(
    'Root.tsx',
    src,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  function visit(n: ts.Node) {
    if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
      let id = '',
        props: Props = {};
      const ranges = new Map<string, ts.Expression>();
      for (const a of n.attributes.properties) {
        if (!ts.isJsxAttribute(a) || !a.initializer) continue;
        const v = a.initializer;
        if (a.name.getText() === 'id' && ts.isStringLiteral(v)) id = v.text;
        if (
          a.name.getText() !== 'defaultProps' ||
          !ts.isJsxExpression(v) ||
          !v.expression ||
          !ts.isObjectLiteralExpression(v.expression)
        )
          continue;
        for (const pair of v.expression.properties) {
          if (!ts.isPropertyAssignment(pair)) throw Error('请保留 defaultProps 字面量');
          const k = pair.name.getText().replace(/^["']|["']$/g, ''),
            raw = pair.initializer;
          // Studio persists enum controls as a literal with a const assertion.
          const value =
            ts.isAsExpression(raw) && raw.type.getText() === 'const' ? raw.expression : raw;
          if (locate && ranges.has(k)) throw Error('属性重复 ' + k);
          ranges.set(k, value);
          if (ts.isStringLiteralLike(value)) props[k] = value.text;
          else if (/^-?\d+(?:\.\d+)?$/.test(value.getText())) props[k] = Number(value.getText());
          else if (['true', 'false'].includes(value.getText()))
            props[k] = value.getText() === 'true';
          else throw Error('无法安全读取编辑值 ' + k);
        }
      }
      if (id) {
        if (locate && Object.hasOwn(result, id)) throw Error('合成重复 ' + id);
        for (const [key, value] of ranges) locate?.(id, key, value.getStart(file), value.getEnd());
        result[id] = props;
      }
    }
    ts.forEachChild(n, visit);
  }
  visit(file);
  return result;
}
export function merge(
  b: Registry,
  u: Registry,
  g: Registry,
  defaultVolumes: readonly string[] = [],
) {
  const result = structuredClone(g);
  for (const [id, row] of Object.entries(result)) {
    for (const key of Object.keys(row)) {
      const current = u[id]?.[key],
        before = b[id]?.[key];
      if (before === undefined) continue;
      if (current === undefined) throw Error('缺少已保存属性 ' + id + '/' + key);
      if (current === before) continue;
      // A newer mixer preset must not conflict with a saved Studio fader.
      if (row[key] !== before && row[key] !== current && !defaultVolumes.includes(key))
        throw Error('EDIT_CONFLICT ' + id + '/' + key);
      row[key] = current;
    }
  }
  return result;
}
export function defaults(
  d: Design,
  shots: {
    id: string;
    headline?: string;
    detail?: string;
    media?: Plan['lines'][number]['media'];
    text?: string;
    highlights?: string[];
  }[] = [],
  branded = true,
): Registry {
  const fields = Object.fromEntries(
    shots.flatMap((s) => [
      ['heading_' + s.id, s.headline || d.title],
      ['note_' + s.id, s.detail || ''],
      ...(branded
        ? [
            [
              'emphasis_' + s.id,
              (
                s.highlights ??
                s.text?.match(/\d+(?:\.\d+)?(?:%|美元|小时|公斤|秒|次|年|万|亿)?/g) ??
                []
              ).join('|'),
            ],
          ]
        : []),
      ...(s.media
        ? [
            ['showMedia_' + s.id, true],
            ['mediaCaption_' + s.id, s.media.caption],
            ['focusX_' + s.id, s.media.focusX],
            ['focusY_' + s.id, s.media.focusY],
            ['fillMedia_' + s.id, s.media.fit === 'cover'],
          ]
        : []),
    ]),
  );
  return Object.fromEntries(
    targets.map((id) => {
      const b = id.endsWith('-B');
      return [
        id,
        {
          title: id.startsWith('Cover') ? (b ? d.coverB : d.coverA) : d.title,
          accent: branded ? brandColor : d.accent || (b ? '#55e6cf' : '#ffac55'),
          ...(branded && !id.startsWith('Cover') ? { highlightColor: '#FFD167' } : {}),
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
          showCaptions: true,
          brand: profile.brand,
          credit: d.credit,
          ...(id.startsWith('Cover') ? {} : fields),
        },
      ];
    }),
  );
}
export function rootCode(registry: Registry, frames: number, perShot = false) {
  return `import React from 'react';
import { Composition, Still } from 'remotion';
import { Movie, Cover, schema${perShot ? ', movieSchema' : ''} } from './Film';

export const RemotionRoot = () => <>
${targets
  .map((id, i) => {
    const [width, height] =
      i < 2
        ? i
          ? [1920, 1080]
          : [1080, 1920]
        : dimensions[id.split('-')[1] as keyof typeof dimensions];
    return `  <${i < 2 ? 'Composition' : 'Still'} id="${id}" component={${i < 2 ? 'Movie' : 'Cover'}} width={${width}} height={${height}} ${i < 2 ? 'fps={30} durationInFrames={' + frames + '}' : ''}
    schema={${i < 2 && perShot ? 'movieSchema' : 'schema'}}
    defaultProps={${JSON.stringify(registry[id], null, 4)}} />`;
  })
  .join('\n')}
</>;\n`;
}
export function compose(
  project: string,
  design: Design,
  audio: ReturnType<typeof buildVoice>,
  voice: string,
  previous?: { project: string; defaults: Registry },
  media?: { dir: string; assets: Asset[] },
  sound?: SoundPlan,
) {
  mkdir(project);
  copyTree(previous?.project || join(root, 'templates/remotion'), project, [
    ...(!previous ? ['public/brand/'] : []),
    ...(media ? ['public/article/'] : []),
    ...(sound ? ['public/sound/'] : []),
  ]);
  if (media?.assets.length) {
    const filmPath = join(project, 'src/Film.tsx');
    let film = read(filmPath);
    if (!film.includes('import { ArticleArt, articleFields }')) {
      const art = "<Art p={p} n={n} kind={item.kind || 'orbit'} t={t} />";
      if (
        !film.includes(art) ||
        !film.includes('export const movieSchema = schema.extend(') ||
        fs.existsSync(join(project, 'src/Article.tsx'))
      )
        throw Error('EDIT_CONFLICT 此工程有自定义图层，请先合并 ArticleArt');
      film =
        "import { ArticleArt, articleFields } from './Article';\n" +
        film
          .replace(
            art,
            '<ArticleArt n={n} p={props} art={(i,phase)=><Art p={p} n={i} kind={film.timeline[i].kind} t={phase}/> }>' +
              art +
              '</ArticleArt>',
          )
          .replace(
            'export const movieSchema = schema.extend(',
            'export const movieSchema = schema.extend(articleFields).extend(',
          );
      write(filmPath, film);
      fs.copyFileSync(
        join(root, 'templates/remotion/src/Article.tsx'),
        join(project, 'src/Article.tsx'),
      );
    }
    const folder = mkdir(join(project, 'public/article'));
    for (const asset of media.assets)
      fs.copyFileSync(join(media.dir, assetName(asset)), join(folder, assetName(asset)));
  }
  if (!previous) {
    // Only the three approved assets belong in an exported project.
    const target = mkdir(join(project, 'public/brand'));
    for (const file of brandFiles) fs.copyFileSync(join(mediaDirs.brand, file), join(target, file));
    const pkg = json(join(root, 'package.json'));
    pkg.scripts = {
      studio:
        'node --require ./loopback.cjs ./node_modules/@remotion/cli/remotion-cli.js studio --no-open',
      check: 'tsc --noEmit',
      render: 'remotion render',
    };
    write(join(project, 'package.json'), pkg);
    fs.copyFileSync(join(root, 'package-lock.json'), join(project, 'package-lock.json'));
    write(
      join(project, 'README.md'),
      '# Sestid X\n\n在独立目录中用 Node 24 执行 npm ci 和 npm run studio。打开终端地址，选择 Portrait 或 Landscape，在 Props 编辑后点击保存。可用 npm run render -- Portrait out.mp4 导出。中文字体默认使用 macOS 苹方。\n',
    );
  }
  mkdir(join(project, 'public'));
  fs.copyFileSync(voice, join(project, 'public/mix.wav'));
  const perShot = read(join(project, 'src/Film.tsx')).includes('export const movieSchema');
  const timing = withOutro(audio, brandAssets(project).frames);
  const props = defaults(design, perShot ? audio.timeline : [], timing.outroFrames > 0),
    rootFile = join(project, 'src/Root.tsx');
  if (sound) {
    prepareSound(project, sound, catalog());
    for (const target of ['Portrait', 'Landscape']) Object.assign(props[target], sound.controls);
  }
  const merged = previous
    ? merge(previous.defaults, savedProps(read(rootFile)), props, sound?.defaultVolumes)
    : props;
  write(rootFile, rootCode(merged, timing.totalFrames, perShot));
  write(join(project, 'src/film.json'), {
    ...timing,
    sound: sound
      ? {
          tracks: sound.tracks.map((t) => t.id),
          cues: sound.cues,
          duck: sound.duck,
          style: sound.style,
        }
      : null,
    article: media?.assets.map(({ id, kind, width, height, frames }) => ({
      id,
      kind,
      width,
      height,
      frames,
    })),
    focus: design.focus,
    kicker: design.kicker,
    theme: design.theme,
  });
  write(
    join(project, 'src/Scenes.tsx'),
    `import React from 'react';
import { Sequence } from 'remotion';
import { Shot, type Style } from './Film';
export const Scenes=({p}:{p:Style})=><>
${audio.timeline.map((s, i) => `  <Sequence name="${s.id}" from={${s.from}} durationInFrames={${s.frames}}><Shot n={${i}} p={p}/></Sequence>`).join('\n')}
</>;\n`,
  );
  return props;
}
