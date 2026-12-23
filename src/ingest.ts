import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';
import { hash } from './io.ts';

export const maxBytes = 8 * 1024 * 1024;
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
        throw Error(
          'SOURCE_INCOMPLETE 微信要求验证。请将可见原网页另存为 HTML 到下载目录，使用 wechat-wait 或 resume 自动匹配',
        );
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
    html:
      !type.startsWith('text/plain') ||
      /^\s*<(?:!doctype html|html\b)/i.test(buf.subarray(0, 256).toString()),
  };
}
export type Candidate = { id: string; kind: 'image' | 'video'; url: string; context: string };

const gate =
  /登录后(才可|继续|查看|可见)|请完成验证|当前环境异常.{0,20}验证|付费后.{0,10}阅读|subscribe to (continue|read)|sign in to (read|continue)|enable javascript|扫码登录|付费解锁|just a moment|验证后继续|剩余内容.{0,8}付费/i;
const challenge =
  /请完成验证|环境异常.{0,20}验证|^验证码$|^安全验证$|just a moment|enable javascript/i;
const contentSelector =
  '[itemprop="articleBody"],.article-content,.article-body,.post-content,.entry-content,.rich_media_content,#js_article_content';
function articleScope(doc: Document, wechat: boolean) {
  return (
    (wechat ? doc.querySelector('#js_content') : null) ??
    doc.querySelector(contentSelector) ??
    doc.querySelector('article') ??
    doc.querySelector('main')
  );
}

export class ArticleFragment extends Error {
  readonly url: string;
  readonly text: string;
  readonly candidates: Candidate[];
  constructor(url: string, text: string, candidates: Candidate[]) {
    super('SOURCE_INCOMPLETE 仅取得可见片段，不能作为全文');
    this.url = url;
    this.text = text;
    this.candidates = candidates;
  }
}

function mediaURL(src: string, url: string) {
  if (!src || src.length > 2048 || /^(data:|blob:|#)/i.test(src)) return;
  try {
    const u = publicURL(new URL(src, url).href);
    if (
      /\.(m3u8|mpd|svg|ico)$/i.test(u.pathname) ||
      /avatar|qrcode|tracking[-_.]?pixel|captcha|placeholder|spacer\.gif/i.test(u.pathname) ||
      [...u.searchParams.keys()].some((k) =>
        /^(sign|sig|key|ticket|pass|sid|access|jwt|x-amz-.+)$/i.test(k),
      )
    )
      return;
    return u.href;
  } catch {
    return;
  }
}

function discover(scope: Element, url: string) {
  const found: Candidate[] = [];
  const seen = new Set<string>();
  for (const el of scope.querySelectorAll(
    'img,video,video source,iframe[data-cover],mpvideo[data-cover],mp-common-videosnap[data-cover],[style*="background" i]',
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
    const background = el
      .getAttribute('style')
      ?.match(/background(?:-image)?\s*:[^;]*?url\(\s*['"]?([^'")]+)['"]?\s*\)/i)?.[1];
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
      ? [poster, background]
      : [
          el.getAttribute('data-src'),
          el.getAttribute('data-original'),
          el.getAttribute('data-lazy-src'),
          el.getAttribute('data-original-src'),
          el.getAttribute('data-lazy'),
          el.getAttribute('data-url'),
          srcset,
          el.getAttribute('src'),
        ];
    if (el.tagName === 'VIDEO' && poster) choices.push(poster);
    for (const src of choices) {
      const href = src && mediaURL(src, url);
      if (!href) continue;
      if (!seen.has(href)) {
        found.push({
          id: 'M' + String(found.length + 1).padStart(2, '0'),
          kind: src === poster ? 'image' : kind,
          url: href,
          context: src === poster ? '视频封面 · ' + context : context,
        });
        seen.add(href);
      }
      break;
    }
  }
  return found;
}
export function sameWechatArticle(original: URL, canonical: URL | null) {
  const keys = ['__biz', 'mid', 'idx'];
  return Boolean(
    original.hostname === 'mp.weixin.qq.com' &&
    canonical &&
    ['https:', 'http:'].includes(canonical.protocol) &&
    !canonical.username &&
    !canonical.password &&
    !canonical.port &&
    canonical.hostname === original.hostname &&
    canonical.pathname === original.pathname &&
    (/^\/s\/[^/]+$/.test(original.pathname) ||
      (original.pathname === '/s' &&
        keys.every(
          (key) =>
            original.searchParams.getAll(key).length === 1 &&
            canonical.searchParams.getAll(key).length === 1 &&
            original.searchParams.get(key) &&
            original.searchParams.get(key) === canonical.searchParams.get(key),
        ))),
  );
}
function verifyPage(doc: Document, original: URL) {
  const links = [...doc.querySelectorAll('meta[property="og:url"],link[rel="canonical"]')]
    .map((el) => el.getAttribute('content') || el.getAttribute('href'))
    .filter(Boolean);
  if (
    !links.length ||
    links.some((link) => {
      if (!link || !URL.canParse(link)) return true;
      const target = new URL(link);
      target.hash = '';
      return original.hostname === 'mp.weixin.qq.com'
        ? !sameWechatArticle(original, target)
        : original.href !== target.href;
    })
  )
    throw Error('SOURCE_INCOMPLETE 仅支持能核对原链接的同页 HTML');
}

function blockText(scope: Element) {
  const body = scope.cloneNode(true) as Element;
  body.querySelectorAll('noscript,template,svg').forEach((n) => n.remove());
  body.querySelectorAll('section,div,p,blockquote,li,h1,h2,h3,h4,br,tr').forEach((n) => {
    n.before('\n');
    n.after('\n');
  });
  return (body.textContent || '').trim();
}

// A preview can be useful for research, but cannot become a script source.
// Discard everything at and beyond the access prompt, including media nodes.
function trimAtGate(scope: Element) {
  const doc = scope.ownerDocument;
  const walker = doc.createTreeWalker(scope, 4);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const body = n.textContent || '';
    const at = body.search(gate);
    if (at < 0) continue;
    if (challenge.test(body.slice(at))) throw Error('SOURCE_INCOMPLETE 页面要求验证');
    const range = doc.createRange();
    range.setStart(n, at);
    range.setEnd(scope, scope.childNodes.length);
    range.deleteContents();
    return true;
  }
  return false;
}

export function extract(raw: string, url: string | null = null, html = false, savedPage = false) {
  let candidates: Candidate[] = [];
  if (Buffer.byteLength(raw) > maxBytes) throw Error('正文过长');
  let directText = false;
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
          'script,style,nav,aside,footer,template,noscript,[hidden],[aria-hidden=true],.comments,.advertisement,.related,.recommend,.qrcode',
        )
        .forEach((n) => n.remove());
      for (const el of doc.querySelectorAll<HTMLElement>('[style]')) {
        if (
          el.style.display === 'none' ||
          /display\s*:\s*none\b/i.test(el.getAttribute('style') || '') ||
          (el.id !== 'js_content' && el.style.visibility === 'hidden')
        )
          el.remove();
      }
      const wechat = !!url && new URL(url).hostname === 'mp.weixin.qq.com';
      if (url && (wechat || savedPage)) verifyPage(doc, publicURL(url));
      const scope = articleScope(doc, wechat);
      const area = scope ?? doc.body;
      if (!scope && wechat) throw Error('SOURCE_INCOMPLETE 微信页面没有可核对的文章区');
      if (challenge.test(doc.title)) throw Error('SOURCE_INCOMPLETE 页面要求验证');
      const restricted = trimAtGate(area);
      doc.querySelectorAll('form,button').forEach((n) => n.remove());
      if (url) candidates = discover(area, url);
      doc.querySelectorAll('iframe').forEach((n) => n.remove());
      const direct = scope ? blockText(scope) : '';
      if (url && (restricted || gate.test(direct))) {
        if (scope && !gate.test(direct) && (direct || candidates.length))
          throw new ArticleFragment(url, direct, candidates);
        throw Error('SOURCE_INCOMPLETE 页面要求登录或付费');
      }
      const meta = (selector: string) =>
        doc.querySelector(selector)?.getAttribute('content')?.trim();
      title =
        doc.querySelector('#activity-name')?.textContent?.trim() ||
        meta('meta[property="og:title"]') ||
        doc.querySelector('h1')?.textContent?.trim() ||
        doc.title.trim();
      publisher =
        doc.querySelector('#js_name')?.textContent?.trim() ||
        meta('meta[name="author"]') ||
        doc.querySelector('.rich_media_meta_nickname')?.textContent?.trim() ||
        null;
      publishedAt =
        doc.querySelector('#publish_time')?.textContent?.trim() ||
        meta('meta[property="article:published_time"]') ||
        null;
      if (wechat) {
        if (!title || !publisher) throw new ArticleFragment(url!, direct, candidates);
        text = direct;
        directText =
          !doc.querySelector('#js_content') ||
          !doc.querySelector('#activity-name') ||
          !doc.querySelector('#js_name');
      } else {
        let article;
        try {
          article = new Readability(doc, { charThreshold: 80, maxElemsToParse: 50000 }).parse();
        } catch (err) {
          if (!direct) throw err;
        }
        if (article) {
          title = article.title || title;
          publisher = article.siteName || article.byline || publisher;
          publishedAt = article.publishedTime || publishedAt;
          lang = article.lang || '';
          const fragment = JSDOM.fragment(article.content || '');
          const blocks = [...fragment.querySelectorAll('p,h2,h3,li,blockquote')].filter(
            (n) => !n.querySelector('p,li,blockquote'),
          );
          text =
            blocks.length >= 2
              ? blocks.map((n) => n.textContent).join('\n')
              : article.textContent || '';
        } else text = '';
        if (
          direct &&
          (text.trim().length < 70 || text.length < direct.length * 0.5 || gate.test(text))
        ) {
          text = direct;
          directText = true;
        }
      }
      if (url && scope && text.trim().length < 70 && (direct || candidates.length))
        throw new ArticleFragment(url, direct, candidates);
    } finally {
      dom.window.close();
    }
  }
  if (!html && url) {
    const boundary = text.search(gate);
    if (boundary >= 0) {
      if (challenge.test(text.slice(boundary))) throw Error('SOURCE_INCOMPLETE 页面要求验证');
      text = text.slice(0, boundary);
    }
    // Preserve the order of Markdown images and image URLs on their own lines.
    text = text.replace(
      /!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)|^[ \t]*(https?:\/\/[^\s]+)[ \t]*$/gim,
      (all, alt: string | undefined, link: string | undefined, bare: string | undefined) => {
        const src = link ?? bare!;
        if (
          bare &&
          !/\.(png|jpe?g|gif|webp)([?#]|$)|[?&]wx_fmt=(png|jpe?g|gif|webp)(&|$)/i.test(bare)
        )
          return all;
        const caption = alt?.trim() || '';
        const href = mediaURL(src, url);
        if (
          href &&
          candidates.length < 40 &&
          !candidates.some((c) => c.url === href) &&
          !/二维码|扫码关注|头像/.test(caption)
        ) {
          candidates.push({
            id: 'M' + String(candidates.length + 1).padStart(2, '0'),
            kind: 'image',
            url: href,
            context: caption.slice(0, 100),
          });
        }
        return '';
      },
    );
    if (boundary >= 0) throw new ArticleFragment(url, text.trim(), candidates);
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
  if (!clean || (url && (clean.length < 70 || gate.test(clean)))) {
    if (url && candidates.length && !gate.test(clean))
      throw new ArticleFragment(url, clean, candidates);
    throw Error('SOURCE_INCOMPLETE 正文不足或受限，请补充正文');
  }
  return {
    ...(directText ? { extraction: 'visible-text' } : {}),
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
    if (!input.url) throw Error('HTML 补充仅支持已有原链接的任务');
    const original = publicURL(input.url);
    return {
      ...extract(savedHtml, original.href, true, true),
      method: original.hostname === 'mp.weixin.qq.com' ? 'wechat-saved-html' : 'saved-html',
    };
  }
  if (input.text !== undefined) {
    if (input.url) publicURL(input.url);
    return { ...extract(input.text, input.url || null), method: 'provided' };
  }
  if (!input.url) throw Error('请提供 url 或 text');
  const { url, raw, html } = await download(input.url);
  const original = publicURL(input.url);
  if (original.hostname === 'mp.weixin.qq.com') {
    if (!html || !sameWechatArticle(original, publicURL(url)))
      throw Error('SOURCE_INCOMPLETE 微信跳转目标与原文不符');
    return { ...extract(raw, input.url, true), originalUrl: input.url, method: 'wechat' };
  }
  const method = !html
    ? 'plain'
    : new URL(url).hostname === 'mp.weixin.qq.com'
      ? 'wechat'
      : 'readability';
  return { ...extract(raw, url, html), originalUrl: input.url, method };
}
