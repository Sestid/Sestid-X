import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';
import { hash } from './io.ts';

const maxBytes = 8 * 1024 * 1024;
export function publicURL(raw: string) {
  const url = new URL(raw);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    /(^|\.)(localhost|internal|local|lan)\.?$/i.test(url.hostname) ||
    [...url.searchParams.keys()].some((k) =>
      /token|auth|session|secret|password|signature|api.?key|cookie/i.test(k),
    )
  )
    throw Error('UNSAFE_URL 请提供不含凭据的公网文章地址');
  url.hash = '';
  const name = url.hostname.replace(/^\[|\]$/g, '');
  if (ipaddr.isValid(name)) publicAddress(name);
  return url;
}
export function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  if (ip.range() !== 'unicast' || (ip.kind() === 'ipv6' && (ip.toByteArray()[0] & 0xe0) !== 0x20))
    throw Error('UNSAFE_URL 非公网地址');
  return ip.toString();
}
async function get(url: URL, signal: AbortSignal, media: boolean) {
  const name = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await lookup(name, { all: true });
  for (const a of addresses) publicAddress(a.address);
  const a = addresses.find((x) => x.family === 4) || addresses[0];
  if (!a) throw Error('DNS 查询无结果');
  return await new Promise<http.IncomingMessage>((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(
      url,
      {
        agent: false,
        signal,
        family: a.family,
        lookup: (_host, _opts, cb) => cb(null, a.address, a.family),
        headers: {
          Accept: media ? 'image/*,video/*' : 'text/html,application/xhtml+xml,text/plain',
          'User-Agent': 'SestidX/0.1 (local article reader)',
          'Accept-Encoding': 'identity',
        },
      },
      (res) => {
        if (
          !res.socket.remoteAddress ||
          ipaddr.process(res.socket.remoteAddress).toString() !== publicAddress(a.address)
        ) {
          res.destroy();
          reject(Error('实际连接与解析地址不符'));
          return;
        }
        resolve(res);
      },
    );
    req.on('error', reject);
  });
}
export async function downloadBytes(raw: string, media = false) {
  const signal = AbortSignal.timeout(media ? 45000 : 20000);
  const limit = media ? 64 * 1024 * 1024 : maxBytes;
  let url = publicURL(raw);
  for (let i = 0; i < 4; i++) {
    const res = await get(url, signal, media);
    const status = res.statusCode || 0;
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      res.destroy();
      const next = new URL(res.headers.location, url);
      if (next.hostname === 'mp.weixin.qq.com' && /captcha|verify/i.test(next.pathname))
        throw Error('SOURCE_INCOMPLETE 微信要求验证，请用 supply 补充同页 HTML 或正文');
      url = publicURL(next.href);
      continue;
    }
    const type = res.headers['content-type'] || '';
    const allowed = media
      ? /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime)|application\/octet-stream)(;|$)/i
      : /^text\/(html|plain)|^application\/xhtml\+xml/i;
    if (status !== 200 || !allowed.test(type) || Number(res.headers['content-length']) > limit) {
      res.destroy();
      throw Error('SOURCE_INCOMPLETE HTTP ' + status + '，请补充可见正文');
    }
    const parts: Buffer[] = [];
    let length = 0;
    for await (const chunk of res) {
      length += chunk.length;
      if (length > limit) throw Error('下载内容超过大小限制');
      parts.push(chunk);
    }
    return { buf: Buffer.concat(parts), url, type };
  }
  throw Error('重定向次数过多');
}
export async function download(raw: string) {
  const { buf, url, type } = await downloadBytes(raw);
  const char =
    (type + ' ' + buf.subarray(0, 2048).toString('ascii')).match(
      /charset\s*=\s*["']?([a-z0-9_-]+)/i,
    )?.[1] || 'utf-8';
  return {
    url: url.href,
    raw: new TextDecoder(char).decode(buf),
    html: !type.startsWith('text/plain'),
  };
}
export type Candidate = { id: string; kind: 'image' | 'video'; url: string; context: string };
function discover(doc: Document, url: string) {
  const scope =
    new URL(url).hostname === 'mp.weixin.qq.com'
      ? doc.querySelector('#js_content')
      : doc.querySelector('article') || doc.querySelector('main') || doc.body;
  const found: Candidate[] = [];
  const seen = new Set<string>();
  if (!scope) return found;
  for (const el of scope.querySelectorAll(
    'img,video,video source,iframe[data-cover],mpvideo[data-cover],mp-common-videosnap[data-cover]',
  )) {
    if (found.length >= 40) break;
    if (
      el.closest(
        'header nav,aside,footer,form,[hidden],[aria-hidden=true],.avatar,.advertisement,.recommend,.related,.comments,.qrcode',
      )
    )
      continue;
    if (
      ['width', 'height', 'data-w'].some(
        (k) => Number(el.getAttribute(k)) > 0 && Number(el.getAttribute(k)) < 100,
      )
    )
      continue;
    const posterOnly = !['IMG', 'VIDEO', 'SOURCE'].includes(el.tagName);
    const kind = el.tagName === 'IMG' || posterOnly ? 'image' : 'video';
    const parent = el.closest('figure,p,section,div') || el;
    const context = (
      el.getAttribute('alt') ||
      parent.querySelector('figcaption')?.textContent ||
      parent.nextElementSibling?.textContent ||
      parent.previousElementSibling?.textContent ||
      ''
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100);
    if (/二维码|扫码关注|公众号名片|^头像$/.test(el.getAttribute('alt') || '')) continue;
    const srcset = (
      el.getAttribute('data-srcset') ||
      el.getAttribute('srcset') ||
      el.closest('picture')?.querySelector('source')?.getAttribute('srcset') ||
      ''
    )
      .split(',')
      .at(-1)
      ?.trim()
      .split(/\s/)[0];
    const poster = el.getAttribute('poster') || el.getAttribute('data-cover');
    const choices = posterOnly
      ? [poster]
      : [
          el.getAttribute('data-src'),
          el.getAttribute('data-original'),
          el.getAttribute('data-lazy-src'),
          srcset,
          el.getAttribute('src'),
        ];
    if (el.tagName === 'VIDEO' && poster) choices.push(poster);
    for (const src of choices) {
      if (!src || src.length > 2048 || /^(data:|blob:|#)/i.test(src)) continue;
      try {
        const u = publicURL(new URL(src, url).href);
        if (
          /\.(m3u8|mpd|svg|ico)$/i.test(u.pathname) ||
          /avatar|qrcode|tracking[-_.]?pixel/i.test(u.pathname) ||
          [...u.searchParams.keys()].some((k) =>
            /^(sign|sig|key|ticket|pass|sid|access|jwt|x-amz-.+)$/i.test(k),
          )
        )
          continue;
        if (!seen.has(u.href)) {
          found.push({
            id: 'M' + String(found.length + 1).padStart(2, '0'),
            kind: src === poster ? 'image' : kind,
            url: u.href,
            context: src === poster ? '视频封面 · ' + context : context,
          });
          seen.add(u.href);
        }
        break;
      } catch {
        /* 忽略不可公开读取的资源，不影响正文 */
      }
    }
  }
  return found;
}
function wechatBody(doc: Document, original: URL) {
  const body = doc.querySelector('#js_content');
  const title = doc.querySelector('#activity-name')?.textContent?.trim();
  const publisher = doc.querySelector('#js_name')?.textContent?.trim();
  if (!body || !title || !publisher)
    throw Error('SOURCE_INCOMPLETE 微信页面缺少正文、标题或公众号，请补充完整原文');
  const link = doc.querySelector('meta[property="og:url"]')?.getAttribute('content');
  const canonical = link && URL.canParse(link) ? new URL(link) : null;
  const keys = ['__biz', 'mid', 'idx'];
  const same =
    canonical &&
    canonical.hostname === original.hostname &&
    canonical.pathname === original.pathname &&
    (/^\/s\/[^/]+$/.test(original.pathname) ||
      (original.pathname === '/s' &&
        keys.every(
          (key) =>
            original.searchParams.get(key) &&
            original.searchParams.get(key) === canonical.searchParams.get(key),
        )));
  if (!same) throw Error('SOURCE_INCOMPLETE 无法确认微信网页与原链接一致，请核对来源');
  body.querySelectorAll('noscript,template,svg').forEach((n) => n.remove());
  body.querySelectorAll('section,div,p,blockquote,li,h1,h2,h3,h4,br,tr').forEach((n) => {
    n.before('\n');
    n.after('\n');
  });
  return { title, publisher, text: body.textContent || '' };
}

export function extract(raw: string, url: string | null = null, html = false) {
  let candidates: Candidate[] = [];
  if (Buffer.byteLength(raw) > maxBytes) throw Error('正文过长');
  let text = raw.trim(),
    title = '',
    publisher: string | null = null,
    publishedAt: string | null = null,
    lang = '';
  if (html) {
    const dom = new JSDOM(raw, {
      url: url || 'https://example.org',
      virtualConsole: new VirtualConsole(),
    });
    try {
      const doc = dom.window.document;
      doc
        .querySelectorAll(
          'script,style,nav,aside,form,footer,[hidden],[aria-hidden=true],[style*="display:none"],[style*="display: none"]',
        )
        .forEach((n) => n.remove());
      if (url) candidates = discover(doc, url);
      doc.querySelectorAll('iframe').forEach((n) => n.remove());
      if (url && new URL(url).hostname === 'mp.weixin.qq.com') {
        ({ title, publisher, text } = wechatBody(doc, new URL(url)));
        publishedAt = doc.querySelector('#publish_time')?.textContent?.trim() || null;
      } else {
        const article = new Readability(doc, { charThreshold: 80, maxElemsToParse: 50000 }).parse();
        if (!article) throw Error('SOURCE_INCOMPLETE 无可读正文');
        title = article.title || '';
        publisher = article.siteName || article.byline || null;
        publishedAt = article.publishedTime || null;
        lang = article.lang || '';
        const fragment = JSDOM.fragment(article.content || '');
        const blocks = [...fragment.querySelectorAll('p,h2,h3,li,blockquote')].filter(
          (n) => !n.querySelector('p,li,blockquote'),
        );
        text =
          blocks.length >= 2
            ? blocks.map((n) => n.textContent).join('\n')
            : article.textContent || '';
      }
    } finally {
      dom.window.close();
    }
  }
  const rows = text
    .split(/\r?\n+/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (html) {
    const footer = rows.findIndex(
      (s, i) =>
        i > 0 &&
        /^(Relevant Links and Resources|Keep Exploring|Related Articles|相关阅读|推荐阅读|相关推荐|延伸阅读)$/i.test(
          s,
        ),
    );
    if (footer >= 1) rows.splice(footer);
  }
  const clean = rows.join('\n');
  if (
    !clean ||
    (url &&
      (clean.length < 70 ||
        /登录后(才可|继续|查看)|请完成验证|subscribe to (continue|read)|sign in to (read|continue)|enable javascript|扫码登录|付费解锁|just a moment/i.test(
          clean,
        )))
  )
    throw Error('SOURCE_INCOMPLETE 正文不足或受限，请补充正文');
  return {
    candidates,
    url,
    title: title || rows[0].slice(0, 50),
    publisher,
    publishedAt,
    eventAt: null,
    lang: lang || (/[\u3400-\u9fff]/.test(clean) ? 'zh' : 'und'),
    fetchedAt: new Date().toISOString(),
    digest: hash(clean),
    paragraphs: rows.map((text, i) => ({ id: 'P' + (i + 1), text })),
  };
}
export async function loadArticle(input: { url?: string; text?: string }, savedHtml?: string) {
  if (savedHtml !== undefined) {
    if (!input.url || publicURL(input.url).hostname !== 'mp.weixin.qq.com')
      throw Error('HTML 补充仅支持已有微信原链接的任务');
    return { ...extract(savedHtml, input.url, true), method: 'wechat-saved-html' };
  }
  if (input.text !== undefined) {
    if (input.url) publicURL(input.url);
    return { ...extract(input.text, input.url || null), method: 'provided' };
  }
  if (!input.url) throw Error('请提供 url 或 text');
  const { url, raw, html } = await download(input.url);
  const method = !html
    ? 'plain'
    : new URL(url).hostname === 'mp.weixin.qq.com'
      ? 'wechat'
      : 'readability';
  return { ...extract(raw, url, html), originalUrl: input.url, method };
}
