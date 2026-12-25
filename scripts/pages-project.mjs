// Build only in fresh, isolated directories. Never load the local profile or project scanner.
import { chaptersFor, displayPost, platforms } from '../src/social.ts';
import fs from 'node:fs';
import { join, root, mkdir, json, ff, probe } from '../src/io.ts';
import { filmDefaults, compositionSizes, targets } from '../src/film-defaults.ts';
import { planSound, renderEffects } from '../src/sound-design.ts';
import { publicContent, publicPath } from './check-public.mjs';
import { demoAssets } from './demo-assets.mjs';

const presets = {
  epic: '电影史诗',
  future: '未来电子',
  mystery: '科技悬疑',
  documentary: '纪录片',
  news: '快讯',
  light: '轻快',
};
const effects = {
  hit: '撞击',
  notice: '提示',
  sweep: '转场',
  tap: '轻触',
  pop: '弹出',
  scan: '扫描',
};
export function seedStudio(tmp) {
  demoAssets(tmp, [
    ...Object.keys(presets).map((style) => style + '-01'),
    ...Object.keys(effects).map((group) => group + '-01'),
    'sweep-09',
    'notice-05',
    'notice-07',
    'hit-09',
    'brand-01',
  ]);
  return json(join(tmp, 'sound/catalog.json')).map((row) => ({
    ...row,
    title: presets[row.group] ?? effects[row.group] ?? row.title,
  }));
}

export function publicFile(path) {
  if (!publicPath(path) || !publicContent(path, fs.readFileSync(join(root, path))))
    throw Error('未核准的展示素材 ' + path);
  return join(root, path);
}

function extract(folder, source, ref, shot) {
  const video = ref.kind === 'video',
    id = 'M' + shot.id.slice(1);
  const wide = ['orbit', 'frames'].includes(ref.source);
  const [width, height] = wide ? [892, 608] : [640, 450];
  const crop = wide ? '892:608:900:180' : '640:450:40:398';
  const file = join(folder, 'article', id + (video ? '.mp4' : '.jpg'));
  ff([
    '-ss',
    String(ref.at),
    '-i',
    source,
    '-map',
    '0:v:0',
    '-an',
    '-map_metadata',
    '-1',
    '-vf',
    'crop=' + crop,
    ...(video
      ? [
          '-r',
          '30',
          '-frames:v',
          String(shot.frames),
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
        ]
      : ['-frames:v', '1', '-q:v', '2']),
    file,
  ]);
  const frames = video ? Number(probe(file).streams[0].nb_frames) : 0;
  if (video && !(frames >= 2)) throw Error('缺少视频素材 ' + file);
  if (video)
    ff(['-i', file, '-frames:v', '1', '-vf', 'scale=200:-2', join(folder, 'article', id + '.jpg')]);
  shot.media = { id, caption: ref.caption, focusX: 50, focusY: 50, startSec: 0, fit: 'contain' };
  return { id, kind: ref.kind, width, height, frames, poster: video };
}

export function pagesProject({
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
}) {
  const asset = (name) => publicFile('examples/showcase/' + name);
  const local = (name) => (managed ? managed.file(name) : asset(id + '/' + name));
  const original = plan ? null : json(local('project.json'));
  const spec = plan ? json(join(root, 'examples/pages.json'))[id] : null;
  const speaker = managed
    ? managed.voice
    : original
      ? id === 'starship'
        ? 'Dylan'
        : '作者配音'
      : spec.speaker;
  const captions = original?.captions ?? spec.captions;
  const body = original?.body ?? spec.totalFrames;
  const base = original ?? json(join(root, 'examples/' + plan + '.json'));
  const shots =
    original?.shots ??
    spec.timeline.map((s, i) => {
      const { kind, labels, values, unit, detail } = base.lines?.[i] ?? {};
      if (base.lines && base.lines[i]?.text !== s.text) throw Error('请先更新示例配音 ' + id);
      return {
        ...s,
        kind: kind ?? 'process',
        labels: labels ?? [s.highlights[0], s.headline],
        values,
        unit,
        detail: detail ?? '',
      };
    });
  // Keep the editorial plans as the source of truth for existing platform copy.
  const supplement = json(join(root, 'examples/pages-posts.json'))[id];
  const posts = (managed ? base.posts.map((p) => p.platform) : Object.keys(platforms)).map(
    (platform) => {
      const row = base.posts?.find((p) => p.platform === platform) ?? supplement?.[platform];
      if (!row) throw Error('缺少发布文案 ' + id + ' / ' + platform);
      const post = displayPost({ ...row, platform, chapters: chaptersFor(platform, shots) });
      if (
        post.titles.length !== 3 ||
        new Set(post.titles).size !== 3 ||
        !post.caption.trim() ||
        !post.tags.length
      )
        throw Error('发布文案不完整 ' + id + ' / ' + platform);
      return post;
    },
  );
  const design = {
    title,
    kicker: base.kicker ?? 'STUDIO   /   ' + title,
    credit: '',
    theme: base.theme ?? 'diagram',
    coverA: base.coverA ?? shots[0].headline + '\n' + shots[1].headline,
    coverB: base.coverB ?? title,
    focus: base.focus ?? shots[0].highlights[0],
  };
  const version = managed ? managed.version : original ? 'original-v1' : 'studio-v2';
  const mediaBase = 'studio/' + (original ? version + '/' : '') + id + '/',
    dir = mkdir(join(out, mediaBase));
  mkdir(join(dir, 'article'));
  mkdir(join(dir, 'sound'));
  const host =
    managed && shots.at(-1)?.fixedSignoff ? ['signoff-16x9.mp4', 'signoff-9x16.mp4'] : [];
  for (const file of ['logo.png', 'end-16x9.mp4', 'end-9x16.mp4', ...host]) {
    const src = managed
      ? local(file)
      : !original
        ? join(tmp, 'brand', file)
        : id === 'starship' && file === 'end-16x9.mp4'
          ? local(file)
          : asset('brand/' + file);
    fs.copyFileSync(src, join(mkdir(join(dir, 'brand')), file));
  }
  const media = original
    ? original.media.map((item) => {
        const video = item.kind === 'video';
        const name = item.id + (video ? '.mp4' : '.jpg');
        const path = join(dir, 'article', name);
        fs.copyFileSync(local(name), path);
        if (video)
          ff([
            '-i',
            path,
            '-frames:v',
            '1',
            '-vf',
            'scale=200:-2',
            join(dir, 'article', item.id + '.jpg'),
          ]);
        return { ...item, poster: video };
      })
    : spec.media.map((ref) => extract(dir, footage.get(ref.source), ref, shots[ref.index]));

  // Keep optional demo tracks available. Never synthesize over an existing mix.
  const mixed = !!original && Object.keys(original.trackNames).length > 0;
  const sound = mixed
    ? original
    : planSound(
        { ...design, lines: shots },
        { timeline: shots, captions },
        { style: spec?.style ?? 'epic' },
        library,
      );
  const trackNames = {
    ...Object.fromEntries(library.filter((t) => t.kind === 'music').map((t) => [t.id, t.title])),
    ...original?.trackNames,
  };
  const tracks = Object.keys(trackNames);
  const effectList = mixed
    ? original.effects
    : Object.fromEntries(
        library
          .filter((t) => sound.cues.some((c) => c.id === t.id))
          .map((t) => [t.id, { title: t.title, seconds: t.seconds }]),
      );
  for (const track of tracks) {
    const file = track + '.mp3';
    fs.copyFileSync(
      Object.hasOwn(original?.trackNames ?? {}, track)
        ? managed
          ? local(file)
          : asset(file)
        : join(tmp, 'sound', file),
      join(dir, 'sound', file),
    );
  }
  const effects = join(dir, 'sound/effects.wav');
  if (mixed) ff(['-i', local('effects.flac'), '-c:a', 'pcm_s16le', effects]);
  else renderEffects(effects, sound, (key) => join(tmp, 'sound', key + '.wav'));
  const voice = original ? local('voice.flac') : publicFile('examples/' + id + '-voice.mp3');
  ff(['-i', voice, '-c:a', 'pcm_s16le', join(dir, 'mix.wav')]);
  const props =
    original?.props ?? filmDefaults({ brand: 'SESTID X', color: accent }, design, shots);
  if (!mixed) {
    // The Starship original has narration and outro audio only.
    for (const k of ['Portrait', 'Landscape'])
      Object.assign(
        props[k],
        sound.controls,
        original ? { voiceVolume: 1, outroVolume: 1, musicEnabled: false, sfxEnabled: false } : {},
      );
  }
  const audio = [
    { name: (original ? '原工程旁白 · ' : '示例旁白 · ') + speaker, url: mediaBase + 'mix.wav' },
    {
      name: original && !mixed ? '可选动作音效' : '动作音效',
      url: mediaBase + 'sound/effects.wav',
    },
    ...tracks.map((k) => ({
      name: '配乐 · ' + trackNames[k],
      url: mediaBase + 'sound/' + k + '.mp3',
    })),
  ];
  const model = {
    id,
    version,
    animation: managed ? true : undefined,
    illustration: !managed && original ? id : undefined,
    mediaBase,
    speaker,
    sources: original
      ? media.map(({ id, kind }) => ({ id, kind, source: props.Portrait.credit }))
      : spec.media.map((ref, i) => ({ ...ref, id: media[i].id })),
    shots,
    frames: original?.frames ?? body + 60,
    body,
    props,
    sizes: compositionSizes(),
    ids: [...new Set([...ids, ...targets])],
    captions,
    media,
    cues: sound.cues,
    duck: sound.duck,
    effects: effectList,
    tracks,
    trackNames,
    theme: design.theme,
    kicker: design.kicker,
    focus: design.focus,
  };
  return { model, audio, posts, script: shots.map((s) => s.text).join('\n\n') };
}
