import { profiles, type Plan, type Request, type Source } from './contracts.ts';
import { output } from './render.ts';
import { digest, ff, join, mkdir, probe, write } from './io.ts';
import { voicePolicy, type buildVoice } from './audio.ts';
import { dimensions } from './compose.ts';
type Audio = ReturnType<typeof buildVoice>;
export function requestedTargets(req: Request) {
  const ids = new Set<string>();
  for (const platform of req.platforms) {
    const [, video, ratio] = profiles[platform];
    ids.add(video);
    for (const v of ['A', 'B']) ids.add('Cover-' + ratio + '-' + v);
  }
  return [...ids].sort((a, b) => Number(a.startsWith('Cover')) - Number(b.startsWith('Cover')));
}
export function social(
  dir: string,
  req: Request,
  src: Source,
  p: Plan,
  audio: Audio,
  rev: string,
  recorded: boolean,
) {
  const refs = [src, ...p.extraSources]
    .map((s) => s.id + ' ' + (s.url || '用户提供的材料'))
    .join('\n');
  const posts = req.platforms.map((k) => {
    const [name, video, ratio, preferred] = profiles[k];
    const post = p.posts.find((a) => a.platform === k)!;
    const cover = output('Cover-' + ratio + '-' + (post.variant || preferred));
    const chapters =
      k === 'bilibili'
        ? audio.timeline
            .filter((s, i, a) => !i || s.headline !== a[i - 1].headline)
            .map(
              (s) =>
                new Date(Math.floor(s.from / 30) * 1000).toISOString().slice(14, 19) +
                ' ' +
                s.headline,
            )
            .join('\n')
        : '';
    const disclosure =
      voicePolicy(recorded, req.voice).notice +
      '动态图形为示意。发布时按实际使用情况选择平台内容标识并核对来源。';
    const caption =
      post.caption + '\n\n' + post.tags.map((t) => '#' + t.replace(/^#+/, '')).join(' ');
    write(
      join(dir, k + '.md'),
      `# ${name} · ${post.titles[0]}

${caption}

${chapters}

## 备选标题

- ${post.titles[1]}
- ${post.titles[2]}

[成片](../08-export/${output(video)}) · [推荐封面](../08-export/${cover})

## 来源与发布提醒

${refs}

${disclosure}

修订 ${rev}
`,
    );
    return {
      ...post,
      video: output(video),
      cover,
      revision: rev,
      chapters,
      disclosure,
      sources: refs,
    };
  });
  write(join(dir, 'posts.json'), posts);
}
export function inspectMedia(path: string, id: string, audio: Audio) {
  const data = probe(path),
    v = data.streams.find((s: any) => s.codec_type === 'video'),
    a = data.streams.find((s: any) => s.codec_type === 'audio');
  const still = id.startsWith('Cover');
  const [w, h] = still
    ? dimensions[id.split('-')[1] as keyof typeof dimensions]
    : id === 'Portrait'
      ? [1080, 1920]
      : [1920, 1080];
  if (!v || v.width !== w || v.height !== h) throw Error('尺寸不符 ' + id);
  if (
    !still &&
    (v.codec_name !== 'h264' ||
      a?.codec_name !== 'aac' ||
      Number(v.nb_frames) !== audio.totalFrames ||
      Math.abs(Number(a.duration) - Number(v.duration)) > 0.1)
  )
    throw Error('音轨、时长或帧数异常 ' + id);
  if (still && v.codec_name !== 'mjpeg') throw Error('封面编码异常');
  ff(['-xerror', '-i', path, '-f', 'null', '-']);
  return {
    id,
    path: output(id),
    digest: digest(path),
    width: w,
    height: h,
    size: Number(data.format.size),
    codec: v.codec_name,
    frames: Number(v.nb_frames || 1),
    seconds: Number(v.duration || 0),
    audio: a?.codec_name,
    audioSeconds: Number(a?.duration || 0),
  };
}
export function qa(revDir: string, ids: string[], audio: Audio, warnings: string[]) {
  const last = audio.timeline.at(-1)!;
  const bodyFrames = last.from + last.frames;
  const out = join(revDir, '08-export'),
    dir = mkdir(join(revDir, '10-qa')),
    preview = mkdir(join(revDir, '07-preview'));
  const media = ids.map((id) => inspectMedia(join(out, output(id)), id, audio));
  audio.captions.forEach((c, i) => {
    if (
      c.startMs < 0 ||
      c.endMs <= c.startMs ||
      c.endMs > Math.ceil((bodyFrames / 30) * 1000) ||
      c.startMs < (audio.captions[i - 1]?.endMs || 0)
    )
      throw Error('字幕时间异常');
  });
  const notes: string[] = [];
  for (const id of ids.filter((i) => !i.startsWith('Cover'))) {
    const video = join(out, output(id));
    const frames = mkdir(join(dir, 'frames', id));
    const points = new Set([0, audio.totalFrames - 1]);
    if (bodyFrames < audio.totalFrames) {
      points.add(bodyFrames - 1);
      points.add(bodyFrames);
      points.add(Math.floor((bodyFrames + audio.totalFrames) / 2));
    }
    for (const s of audio.timeline) {
      if (s.from > 0) points.add(s.from - 1);
      points.add(s.from);
      points.add(s.from + Math.floor(s.frames * 0.57));
    }
    const ordered = [...points].sort((a, b) => a - b);
    const small = id === 'Portrait' ? 240 : 420;
    const filter = 'select=' + ordered.map((n) => 'eq(n\\,' + n + ')').join('+');
    ff([
      '-i',
      video,
      '-vf',
      filter + ',scale=' + small + ':-2',
      '-fps_mode',
      'vfr',
      '-q:v',
      '3',
      join(frames, '%04d.jpg'),
    ]);
    write(join(frames, 'frames.json'), ordered);
    const cols = id === 'Portrait' ? 5 : 3;
    ff([
      '-framerate',
      '1',
      '-i',
      join(frames, '%04d.jpg'),
      '-vf',
      `tile=${cols}x${Math.ceil(ordered.length / cols)}:padding=4:margin=4`,
      '-frames:v',
      '1',
      '-q:v',
      '3',
      join(dir, id + '-sheet.jpg'),
    ]);
    ff([
      '-ss',
      String(Math.min(0.8, audio.totalFrames / 60)),
      '-i',
      video,
      '-frames:v',
      '1',
      '-q:v',
      '2',
      join(preview, id + '.jpg'),
    ]);
    notes.push('[' + id + ' 抽帧](./' + id + '-sheet.jpg)');
  }
  const covers = ids.filter((i) => i.startsWith('Cover'));
  const inputs = covers.flatMap((id) => ['-i', join(out, output(id))]);
  const filters = covers.map(
    (_, i) =>
      `[${i}:v]scale=360:400:force_original_aspect_ratio=decrease,pad=360:400:(ow-iw)/2:(oh-ih)/2:color=0x101820,setsar=1[c${i}]`,
  );
  const layout = covers.map((_, i) => `${(i % 2) * 364}_${Math.floor(i / 2) * 404}`).join('|');
  ff([
    ...inputs,
    '-filter_complex',
    filters.join(';') +
      ';' +
      covers.map((_, i) => '[c' + i + ']').join('') +
      'xstack=inputs=' +
      covers.length +
      ':layout=' +
      layout +
      ':fill=black',
    '-frames:v',
    '1',
    '-q:v',
    '2',
    join(preview, 'cover-grid.jpg'),
  ]);
  write(join(dir, 'media.json'), media);
  write(
    join(dir, 'review.md'),
    [
      '# 自动复核通过',
      '已检查尺寸、解码、字幕时间、帧数和音视频时差。',
      ...notes,
      ...warnings,
      '## 发布前人工检查',
      '- [ ] 查看封面、转场、文字和平台裁切',
      '- [ ] 试听首句、关键数字与片尾',
      '- [ ] 核对来源、用途、授权及标识',
    ].join('\n\n'),
  );
  return media;
}
