import { rootCode, scenesCode, type Registry } from './film-defaults.ts';
import type { Example } from './editor-online.ts';
import { subtitles } from './subtitles.ts';
import { postFiles, type Post } from './social.ts';

export function filmData(m: Example) {
  return {
    illustration: m.illustration,
    timeline: m.shots,
    bodyFrames: m.body,
    totalFrames: m.frames,
    outroFrames: m.frames - m.body,
    captions: m.captions,
    article: m.media,
    sound: { tracks: m.tracks, cues: m.cues, duck: m.duck },
    theme: m.theme,
    kicker: m.kicker,
    focus: m.focus,
  };
}

const serialize = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
export function studioSource(m: Example, props: Registry) {
  return {
    'src/Root.tsx': rootCode(props, m.frames, true),
    ...(m.animation ? {} : { 'src/Scenes.tsx': scenesCode(m.shots) }),
    'src/film.json': serialize(filmData(m)),
  };
}
export function studioMedia(m: Example) {
  return [
    'brand/logo.png',
    'brand/end-16x9.mp4',
    'brand/end-9x16.mp4',
    ...(m.shots.at(-1)?.fixedSignoff ? ['brand/signoff-16x9.mp4', 'brand/signoff-9x16.mp4'] : []),
    'mix.wav',
    'sound/effects.wav',
    ...m.tracks.map((t) => 'sound/' + t + '.mp3'),
    ...m.media.flatMap((a) => [
      ...(a.kind === 'video' ? ['article/' + a.id + '.mp4'] : []),
      'article/' + a.id + '.jpg',
    ]),
  ];
}
export function documents(m: Example, props: Registry, posts: Post[]) {
  const tracks = Object.entries(m.trackNames).map(([id, title]) => id + ' · ' + title);
  const cues = m.cues.map(
    (c) => (c.frame / 30).toFixed(2) + 's · ' + c.shot + ' · ' + c.id + ' · ' + c.reason,
  );
  return [
    ...postFiles(posts),
    { name: 'voice.md', label: '口播稿', text: m.shots.map((s) => s.text).join('\n\n') },
    { name: 'captions.srt', label: '字幕 SRT', text: subtitles(m.captions) },
    { name: 'plan.json', label: '脚本与分镜', text: serialize({ lines: m.shots, props }) },
    { name: 'timeline.json', label: '时间轴', text: serialize(filmData(m)) },
    {
      name: 'music.md',
      label: '配乐与音效',
      text: [
        '# 配乐',
        ...tracks,
        '## 横屏',
        String(props.Landscape.musicTrack),
        '## 竖屏',
        String(props.Portrait.musicTrack),
        '## 动作音效',
        ...cues,
      ].join('\n\n'),
    },
    { name: 'assets.json', label: '媒体来源', text: serialize(m.sources) },
  ];
}
