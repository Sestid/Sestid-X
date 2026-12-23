import { bundle } from '@remotion/bundler';
import { getCompositions, openBrowser, renderMedia, renderStill } from '@remotion/renderer';
import fs from 'node:fs';
import { join, mkdir, root } from './io.ts';
import { targets } from './compose.ts';
export type RenderStep =
  | { stage: 'render'; item: string; index: number; count: number; percent?: number }
  | { stage: 'check' };
export type ReportRender = (step: RenderStep) => void;
export function output(id: string) {
  if (id === 'Portrait' || id === 'Landscape') return id.toLowerCase() + '.mp4';
  if (!targets.includes(id)) throw Error('未知合成 ' + id);
  return 'covers/' + id.slice(6) + '.jpg';
}
export async function render(
  project: string,
  out: string,
  ids: string[],
  preview = false,
  completed?: (id: string) => void,
  report?: ReportRender,
) {
  if (!ids.length) return;
  mkdir(join(out, 'covers'));
  const serveUrl = await bundle({
    entryPoint: join(project, 'src/index.ts'),
    publicDir: join(project, 'public'),
    rootDir: root,
  });
  const browser = await openBrowser('chrome');
  try {
    const opts = { serveUrl, puppeteerInstance: browser };
    const all = await getCompositions(serveUrl, { puppeteerInstance: browser });
    for (const [i, id] of ids.entries()) {
      const composition = all.find((c) => c.id === id);
      if (!composition) throw Error('缺少合成 ' + id);
      const file = join(out, output(id));
      console.log('渲染', id, composition.durationInFrames);
      const step = { stage: 'render' as const, item: id, index: i + 1, count: ids.length };
      report?.(step);
      if (composition.durationInFrames === 1 || preview) {
        await renderStill({
          ...opts,
          composition,
          frame: 0,
          imageFormat: 'jpeg',
          jpegQuality: 95,
          output: preview ? join(out, id + '.jpg') : file,
          overwrite: true,
        });
      } else {
        let last = 0,
          sent = -1;
        await renderMedia({
          ...opts,
          composition,
          outputLocation: file,
          overwrite: true,
          codec: 'h264',
          audioCodec: 'aac',
          crf: 17,
          concurrency: 5,
          licenseKey: process.env.REMOTION_LICENSE_KEY,
          onProgress: ({ progress }) => {
            const percent = Math.floor(progress * 100);
            if (report && percent > sent) {
              sent = percent;
              report({ ...step, percent });
            }
            if (progress - last >= 0.2) {
              last = progress;
              console.log(id, Math.round(progress * 100) + '%');
            }
          },
        });
      }
      completed?.(id);
    }
  } finally {
    await browser.close({ silent: true });
    if (/^remotion-webpack-bundle-/.test(serveUrl.split('/').pop() || ''))
      fs.rmSync(serveUrl, { recursive: true, force: true });
  }
}
