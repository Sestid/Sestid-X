import fs from 'node:fs';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { digest, hash, join, json, write } from './io.ts';
import { loadArticle, publicURL, sameWechatArticle, maxBytes } from './ingest.ts';
import { keepFragment } from './article-files.ts';

type Input = { url?: string; text?: string };
type Reader = typeof loadArticle;
const downloads = join(homedir(), 'Downloads');
const regularDir = (path: string) => fs.lstatSync(path, { throwIfNoEntry: false })?.isDirectory();
const entries = (path: string) => {
  try {
    return regularDir(path) ? fs.readdirSync(path, { withFileTypes: true }) : [];
  } catch {
    return [];
  }
};

export function wechatRequest(input: Input) {
  if (input.text !== undefined || !input.url) return false;
  const url = publicURL(input.url);
  return url.hostname === 'mp.weixin.qq.com' && sameWechatArticle(url, url);
}

// Index only validated pages. Reuse the existing source and media files, never store
// another copy of the raw browser export or accidentally promote user-supplied text.
function receipt(work: string, url: URL) {
  const key =
    url.pathname === '/s'
      ? ['__biz', 'mid', 'idx'].map((k) => url.searchParams.get(k))
      : [url.pathname];
  return join(work, '.wechat-' + hash(JSON.stringify(key)) + '.json');
}
export function indexWechat(work: string, article: { method: string; url: string | null }) {
  if (
    !article.url ||
    !['wechat', 'wechat-saved-html'].includes(article.method) ||
    !wechatRequest({ url: article.url })
  )
    return;
  write(receipt(work, publicURL(article.url)), {
    source: digest(join(work, 'source.json')),
    media: digest(join(work, 'media-candidates.json')),
  });
}

function cachedWechat(work: string, url: URL) {
  const marker = receipt(work, url);
  const source = join(work, 'source.json'),
    media = join(work, 'media-candidates.json');
  if (
    ![marker, source, media].every((path) =>
      fs.lstatSync(path, { throwIfNoEntry: false })?.isFile(),
    )
  )
    return;
  const checks = json(marker);
  if (checks.source !== digest(source) || checks.media !== digest(media)) return;
  const article = json(source) as Awaited<ReturnType<typeof loadArticle>>;
  if (!article.url || !sameWechatArticle(url, publicURL(article.url))) return;
  return {
    ...article,
    url: url.href,
    candidates: json(media) as typeof article.candidates,
    recoveredFrom: 'cache',
  };
}

// Each scan is scoped to one URL. Never read browser profiles, cookies or history.
export function scanSavedWechat(work: string, url: string, inbox = downloads) {
  const original = publicURL(url);
  if (!wechatRequest({ url })) throw Error('需要有效的微信公众号文章链接');
  const job = dirname(work);
  const since = fs.statSync(join(work, 'request.json')).mtimeMs;
  const seen = new Map<string, string>();

  async function check(file: string, origin: 'project' | 'download' | 'archive') {
    try {
      const info = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!info?.isFile() || !info.size || info.size > maxBytes) return;
      if (origin === 'download' && info.mtimeMs < since) return;
      const stamp = [info.ino, info.mtimeMs, info.size].join('/');
      if (seen.get(file) === stamp) return;
      const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
      try {
        const head = Buffer.alloc(Math.min(info.size, 128 * 1024));
        fs.readSync(fd, head, 0, head.length, 0);
        // Ignore unrelated HTML without parsing the document or retaining filenames in reports.
        if (!head.toString().includes('mp.weixin.qq.com' + original.pathname)) {
          seen.set(file, stamp);
          return;
        }
        const bytes = Buffer.alloc(info.size);
        if (fs.readSync(fd, bytes, 0, bytes.length, 0) !== info.size) return;
        const end = fs.fstatSync(fd);
        if (end.size !== info.size || end.mtimeMs !== info.mtimeMs || end.ino !== info.ino) return;
        const raw = bytes.toString('utf8');
        if (!/<\/(?:body|html)>\s*(?:<\/html>)?\s*$/i.test(raw)) return;
        seen.set(file, stamp);
        const article = await loadArticle({ url }, raw);
        return { ...article, recoveredFrom: origin, savedAt: info.mtime.toISOString() };
      } finally {
        fs.closeSync(fd);
      }
    } catch (err) {
      keepFragment(work, err);
      // A partial, inaccessible, unrelated or verification page cannot supply the job.
      return;
    }
  }

  return async (archive = false) => {
    const local = await check(join(job, 'wechat-article.html'), 'project');
    if (local) return local;
    for (const entry of entries(inbox)) {
      if (!entry.isFile() || entry.name.startsWith('.') || !/\.html?$/i.test(entry.name)) continue;
      const page = await check(join(inbox, entry.name), 'download');
      if (page) return page;
    }
    if (!archive) return;
    for (const item of entries(dirname(job))) {
      if (!item.isDirectory() || item.name.startsWith('.')) continue;
      const other = join(dirname(job), item.name);
      if (other === job) continue;
      try {
        const workDir = join(other, 'work');
        if (!regularDir(workDir)) continue;
        const cached = cachedWechat(workDir, original);
        if (cached) return cached;
        const file = join(other, 'wechat-article.html');
        if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) continue;
        const prior = join(workDir, 'request.json');
        if (!fs.lstatSync(prior)?.isFile()) continue;
        if (!sameWechatArticle(original, publicURL(json(prior).url))) continue;
        const page = await check(file, 'archive');
        if (page) return page;
      } catch {
        continue;
      }
    }
  };
}

export async function projectArticle(
  work: string,
  input: Input,
  html?: string,
  reader: Reader = loadArticle,
  inbox = downloads,
) {
  const scan =
    html === undefined && wechatRequest(input)
      ? scanSavedWechat(work, input.url!, inbox)
      : undefined;
  const local = await scan?.();
  if (local) return local;
  try {
    return await reader(input, html);
  } catch (err) {
    const cached = await scan?.(true);
    if (cached) return cached;
    keepFragment(work, err);
    throw err;
  }
}

export async function waitForWechat(
  work: string,
  input: Input,
  seconds: number,
  inbox = downloads,
) {
  if (!wechatRequest(input)) throw Error('只能等待已有微信原链接的任务');
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 1800)
    throw Error('等待时长须为 1–1800 秒');
  const scan = scanSavedWechat(work, input.url!, inbox);
  const deadline = Date.now() + seconds * 1000;
  let first = true;
  while (true) {
    if (fs.existsSync(join(work, 'source.json'))) return;
    const page = await scan(first);
    if (page) return page;
    first = false;
    const remaining = deadline - Date.now();
    if (remaining <= 0)
      throw Error('未发现完整同页 HTML，未修改任务。保存网页后可用 resume 续接。');
    await sleep(Math.min(1500, remaining));
  }
}
