import type { Post } from './social.ts';
import { example } from './editor-online.ts';
import { documents } from './pages-project.ts';
import type { Output } from './pages-library.ts';
import { renderMediaOnWeb, renderStillOnWeb } from '@remotion/web-renderer';
import { downloadZip } from 'client-zip';
import { Movie, Cover } from './editor-film.ts';
import type { Registry } from './compose.ts';
import type { Model } from './editor-state.ts';
import type { ReportRender } from './render.ts';

export async function exportPages(
  model: Model,
  registry: Registry,
  target: string,
  mode: 'one' | 'all',
  posts: Post[],
  report: ReportRender,
  signal: AbortSignal,
) {
  const jobs = mode === 'all' ? model.ids : [target];
  const outputs: Output[] = [];
  for (const [i, id] of jobs.entries()) {
    signal.throwIfAborted();
    const cover = id.startsWith('Cover');
    const [width, height] = model.sizes[id];
    const options = {
      composition: {
        id,
        width,
        height,
        fps: 30,
        durationInFrames: cover ? 1 : model.frames,
        component: cover ? Cover : Movie,
        defaultProps: registry[id],
      },
      inputProps: { ...registry[id], __coverB: id.endsWith('-B') },
      signal,
    };
    let percent = -1;
    function progress(value: number) {
      const next = Math.round(value * 100);
      if (percent === next || signal.aborted) return;
      percent = next;
      report({ stage: 'render', item: id, index: i + 1, count: jobs.length, percent });
    }
    progress(0);
    const blob = cover
      ? await (
          await renderStillOnWeb({ ...options, frame: 0 })
        ).blob({ format: 'jpeg', quality: 0.95 })
      : await (
          await renderMediaOnWeb({
            ...options,
            container: 'mp4',
            videoCodec: 'h264',
            audioCodec: 'aac',
            onProgress: (e: { progress: number }) => progress(e.progress),
          })
        ).getBlob();
    if (!blob.size) throw Error('没有生成有效文件，请重试。');
    outputs.push({ id, name: model.id + '-' + id + (cover ? '.jpg' : '.mp4'), input: blob });
  }
  signal.throwIfAborted();
  report({ stage: 'check' });
  if (mode === 'one') return { ...outputs[0], outputs };
  const files: { name: string; input: Blob }[] = [...outputs];
  for (const { name, text } of documents(example(model.id), registry, posts))
    files.push({ name, input: new Blob([text]) });
  return { outputs, name: model.id + '-studio.zip', input: await downloadZip(files).blob() };
}
