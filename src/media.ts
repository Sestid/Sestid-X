import fs from 'node:fs';
import { z } from 'zod';
import { downloadBytes, type Candidate } from './ingest.ts';
import { digest, exists, ff, join, json, mkdir, probe, write } from './io.ts';
import type { Plan } from './contracts.ts';

const mediaId = z.string().regex(/^M\d{2,4}$/);
const meta = z.object({
  id: mediaId,
  kind: z.enum(['image', 'video']),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  frames: z.number().int().nonnegative(),
  sourceSec: z.number().nonnegative(),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  origin: z.string(),
  host: z.string(),
  context: z.string(),
});
export type Asset = z.infer<typeof meta>;
export const assetName = (a: Asset) => a.id + (a.kind === 'image' ? '.jpg' : '.mp4');

function format(b: Buffer) {
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return 'jpeg_pipe';
  if (b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png_pipe';
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP')
    return 'webp_pipe';
  if (b.subarray(4, 8).toString() === 'ftyp') return 'mov';
  if (b.subarray(0, 4).toString('hex') === '1a45dfa3') return 'matroska';
  if (/^GIF8[79]a/.test(b.subarray(0, 6).toString())) return 'gif';
  throw Error('不支持的媒体格式');
}

class CropError extends Error {}
function screenshotCrop(input: string, spec: string) {
  if (!/^\d{1,6}(,\d{1,6}){3}$/.test(spec))
    throw new CropError('裁剪格式为 x,y,宽,高，使用原图像素');
  const [x, y, width, height] = spec.split(',').map(Number);
  const image = probe(input).streams.find((s: { codec_type: string }) => s.codec_type === 'video');
  if (!image || width < 100 || height < 100 || x + width > image.width || y + height > image.height)
    throw new CropError('裁剪越界或区域小于 100×100 像素');
  return `crop=w=${width}:h=${height}:x=${x}:y=${y}:exact=1,`;
}
// Only decode bounded local inputs of known types. Never pass page URLs to ffmpeg.
export function normalize(dir: string, id: string, buf: Buffer, sourceSec = 0, crop?: string) {
  mediaId.parse(id);
  if (buf.length > 64 * 1024 * 1024 || !Number.isFinite(sourceSec) || sourceSec < 0)
    throw Error('素材大小或起点无效');
  const demux = format(buf);
  const video = !demux.endsWith('_pipe');
  if (crop !== undefined && video) throw new CropError('裁剪仅适用于静态网页截图');
  if (!video && sourceSec) throw Error('图片没有起始时间');
  const tmp = fs.mkdtempSync(join(mkdir(dir), '.decode-'));
  try {
    const input = join(tmp, 'source');
    const dest = join(tmp, video ? 'clip.mp4' : 'image.jpg');
    fs.writeFileSync(input, buf);
    const region = crop === undefined ? '' : screenshotCrop(input, crop);
    const scale =
      "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1";
    ff([
      '-nostdin',
      '-protocol_whitelist',
      'file',
      '-max_alloc',
      '134217728',
      '-threads',
      '2',
      '-max_pixels',
      '32000000',
      '-f',
      demux,
      ...(sourceSec ? ['-ss', String(sourceSec)] : []),
      '-i',
      input,
      '-map',
      '0:v:0',
      '-an',
      '-sn',
      '-dn',
      '-map_metadata',
      '-1',
      '-vf',
      (video ? 'fps=30,' : region) + scale,
      ...(video
        ? [
            '-t',
            '12',
            '-c:v',
            'libx264',
            '-pix_fmt',
            'yuv420p',
            '-crf',
            '17',
            '-preset',
            'veryfast',
            '-movflags',
            '+faststart',
          ]
        : ['-frames:v', '1', '-q:v', '2']),
      dest,
    ]);
    const s = probe(dest).streams.find((v: any) => v.codec_type === 'video');
    const frames = video ? Number(s?.nb_frames) : 0;
    if (
      !s ||
      Math.min(s.width, s.height) < 100 ||
      (video && (!Number.isInteger(frames) || frames < 15))
    )
      throw Error('素材过小或片段过短');
    const kind = video ? ('video' as const) : ('image' as const);
    const result = {
      id,
      kind,
      sourceSec,
      frames,
      width: s.width as number,
      height: s.height as number,
      digest: digest(dest),
    };
    write(join(dir, id + (video ? '.mp4' : '.jpg')), fs.readFileSync(dest));
    return result;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

export async function collect(
  work: string,
  selection?: string,
  local?: string,
  sourceSec = 0,
  as?: string,
  crop?: string,
) {
  if (crop !== undefined && !local) throw Error('裁剪需要 --file 本地截图');
  const complete = exists(join(work, 'source.json'));
  if (!complete && !local) work = join(work, 'partial');
  const source = join(work, complete ? 'source.json' : local ? 'request.json' : 'preview.json');
  if (!exists(source)) throw Error('未获取到正文或可用配图，验证页不能用作素材');
  const src = json(source);
  const list = join(work, 'media-candidates.json');
  const candidates: Candidate[] = exists(list) ? json(list) : [];
  if (!selection && !local)
    return candidates.map(({ id, kind, context }) => ({ id, kind, context }));
  const ids = [...new Set((selection || '').split(',').map((id) => mediaId.parse(id)))];
  if (!complete && local && Number(ids[0].slice(1)) <= 40)
    throw Error('正文未就绪，截图请使用 M41 以上的空闲编号，预留原文素材编号');
  if (as && (local || ids.length !== 1)) throw Error('另存片段只支持单个原文素材');
  if (ids.length > 10 || ((local || sourceSec) && ids.length !== 1))
    throw Error('一次最多选十项，本地导入或指定起点时限一项');
  const dir = join(work, 'media');
  const results = [];
  for (const original of ids) {
    const entry = candidates.find((x) => x.id === original);
    const id = as ? mediaId.parse(as) : original;
    if ((as || local) && candidates.some((c) => c.id === id)) throw Error('请使用空闲素材编号');
    const info = join(dir, id + '.json');
    if (exists(info)) {
      const prior = meta.parse(json(info));
      if (local || as || prior.sourceSec !== sourceSec)
        throw Error(id + ' 已存在，请为新片段使用新的编号');
      if (digest(join(dir, assetName(prior))) !== prior.digest) throw Error(id + ' 缓存已变更');
      results.push(prior);
      continue;
    }
    if (!local && !entry) throw Error('找不到原文素材 ' + id);
    try {
      let buf: Buffer;
      if (local) {
        const st = fs.statSync(local);
        if (!st.isFile() || st.size > 64 * 1024 * 1024) throw Error('文件无效');
        buf = fs.readFileSync(local);
      } else {
        buf = (await downloadBytes(entry!.url, true)).buf;
      }
      const item = meta.parse({
        ...normalize(dir, id, buf, sourceSec, crop),
        origin: local && !crop ? '本地导入' : src.url || '本地导入',
        host: local ? '本地导入' : new URL(entry!.url).hostname,
        context: crop ? '网页截图裁剪 ' + crop : local ? '' : entry!.context,
      });
      write(info, item);
      results.push(item);
    } catch (err: any) {
      if (err instanceof CropError) throw err;
      const code = String(err.code || '').match(
        /^(ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN|EPERM|ECONNREFUSED)$/,
      )?.[0];
      results.push({ id, error: code || '获取或解码失败，请检查访问权限、格式、截取位置及尺寸' });
    }
  }
  return results;
}

export function selected(work: string, lines: Plan['lines']) {
  const assets: Asset[] = [];
  for (const line of lines) {
    const id = line.media?.id;
    if (!id || assets.some((a) => a.id === id)) continue;
    const file = join(work, 'media', id + '.json');
    if (!exists(file)) throw Error('缺少素材 ' + id + '，请先执行 media 或移除该镜头的 media');
    const asset = meta.parse(json(file));
    if (asset.id !== id || digest(join(work, 'media', assetName(asset))) !== asset.digest)
      throw Error('素材校验失败 ' + id);
    assets.push(asset);
  }
  return assets;
}
