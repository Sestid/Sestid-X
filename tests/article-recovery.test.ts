import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, write, read, json, ff, probe } from '../src/io.ts';
import { loadArticle, extract } from '../src/ingest.ts';
import { projectArticle } from '../src/wechat.ts';
import { collect } from '../src/media.ts';

const url = 'https://mp.weixin.qq.com/s/story';
const body = '星际探测器进入轨道后，地面团队利用连续的观测记录核对信号。'.repeat(4);
const page = (inside: string) => `<html><head><link rel="canonical" href="${url}">
<meta property="og:title" content="探测任务"><meta name="author" content="天文台"></head>
<body><img src="https://image.example/nav.jpg"><article class="post-content">${inside}</article></body></html>`;
function setup(t: TestContext) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'sestidx-article-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const work = join(dir, 'job', 'work');
  write(join(work, 'request.json'), { url });
  return { work, dir };
}
test('微信替代版式直接读取正文，提取懒加载及背景图，剔除隐藏、广告及有密钥的素材', async () => {
  const result = await loadArticle(
    { url },
    page(`<p>${body}</p><section style="background-image:url('//image.example/sky.jpg')"></section>
 <img data-lazy="https://image.example/a.jpg"><img src="https://image.example/a.jpg">
 <img src="https://image.example/private.jpg?token=x"><div style="DISPLAY : none"><img src="/hidden.jpg">隐藏文字</div>
 <div class="comments">评论</div><div class="advertisement">广告</div><p>结论。</p>`),
  );
  assert.equal(result.title, '探测任务');
  assert.equal(result.publisher, '天文台');
  assert.deepEqual(
    result.paragraphs.map((p) => p.text),
    [body, '结论。'],
  );
  assert.deepEqual(
    result.candidates.map((c) => c.url),
    ['https://image.example/sky.jpg', 'https://image.example/a.jpg'],
  );
  await assert.rejects(
    loadArticle({ url }, page(body).replace(url, url + 'x')),
    /SOURCE_INCOMPLETE/,
  );
});
test('提取获准文本中的 Markdown 配图，链接不进入口播原文', () => {
  const result = extract(
    body +
      '\n![星系](https://images.example/sky.jpg)\n![test](http://127.0.0.1/a.png)\n![test](https://example.org/a.jpg?token=bad)',
    url,
  );
  assert.equal(result.paragraphs.length, 1);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].context, '星系');
  assert.equal(result.candidates[0].url, 'https://images.example/sky.jpg');
});
test('已有公开片段和图片时独立保存，不把登录后内容或片段当作正式稿', async (t) => {
  const { work, dir } = setup(t);
  write(
    join(dir, 'job/wechat-article.html'),
    page(
      `<p>${body}</p><img src="/public.jpg"><p>登录后继续阅读</p><div>受限部分<img src="/private.jpg"></div>`,
    ),
  );
  await assert.rejects(
    projectArticle(
      work,
      { url },
      undefined,
      async () => {
        throw Error('SOURCE_INCOMPLETE');
      },
      dir,
    ),
    /SOURCE_INCOMPLETE/,
  );
  assert.equal(fs.existsSync(join(work, 'source.json')), false);
  assert.equal(read(join(work, 'partial/article.txt')).trim(), body);
  assert.equal(
    read(join(work, 'partial/image-links.txt')).trim(),
    'https://mp.weixin.qq.com/public.jpg',
  );
  assert.equal(json(join(work, 'partial/media-candidates.json')).length, 1);
  assert.equal((await collect(work)).length, 1);
});
test('纯验证页不收录提示、二维码、推荐阅读或脚本', async (t) => {
  const { work, dir } = setup(t);
  const html = page('<p>请完成验证</p><img src="/verify.png"><p>' + body + '</p>');
  await assert.rejects(projectArticle(work, { url }, html, loadArticle, dir), /SOURCE_INCOMPLETE/);
  assert.ok(!fs.existsSync(join(work, 'partial/article.txt')));
});
test('从用户提供的本地截图按像素截取正文图片，越界失败，保留原始截图', async (t) => {
  const { work } = setup(t);
  write(join(work, 'source.json'), { url });
  const input = join(work, 'screen.png');
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x480', '-frames:v', '1', input]);
  const [image] = await collect(work, 'M90', input, 0, undefined, '40,60,320,240');
  assert.ok('width' in image && image.width === 320 && image.height === 240);
  assert.equal(probe(input).streams[0].width, 640);
  await assert.rejects(collect(work, 'M91', input, 0, undefined, '400,300,320,240'), /越界/);
  assert.equal(fs.existsSync(join(work, 'media/M91.jpg')), false);
  await assert.rejects(collect(work, 'M92', input, 0, undefined, '0,0,320,240;bad'), /裁剪/);
});

test('普通站点同页网页可以恢复内容，错误链接拒收', async () => {
  const original = 'https://example.org/space';
  const html = page('<p>' + body + '</p><img data-src="/scene.jpg">').replace(url, original);
  const result = await loadArticle({ url: original }, html);
  assert.equal(result.method, 'saved-html');
  assert.equal(result.candidates[0].url, 'https://example.org/scene.jpg');
  assert.ok(
    result.paragraphs
      .map((p) => p.text)
      .join('')
      .includes(body),
  );
  await assert.rejects(loadArticle({ url: original + '-another' }, html), /SOURCE_INCOMPLETE/);
});
test('正文未就绪也可以先导入手头的截图，保留原文素材编号', async (t) => {
  const { work } = setup(t);
  const input = join(work, 'screenshot.png');
  ff(['-f', 'lavfi', '-i', 'testsrc2=size=480x360', '-frames:v', '1', input]);
  await assert.rejects(collect(work, 'M01', input, 0, undefined, '0,0,200,200'), /预留/);
  const [image] = await collect(work, 'M90', input, 0, undefined, '10,20,200,200');
  assert.ok('origin' in image && image.origin === url);
  assert.ok(fs.existsSync(join(work, 'media/M90.jpg')));
  assert.ok(!fs.existsSync(join(work, 'source.json')));
});

test('单独成行的原图链接和微信图片只进入素材列表，普通参考网址不丢失', () => {
  const plain =
    body +
    '\nhttps://img.example/a.webp\nhttps://mmbiz.qpic.cn/example/640?wx_fmt=jpeg\nhttps://example.org/news';
  const page = extract(plain, url);
  assert.deepEqual(
    page.candidates.map((x) => x.url),
    ['https://img.example/a.webp', 'https://mmbiz.qpic.cn/example/640?wx_fmt=jpeg'],
  );
  assert.equal(page.paragraphs.at(-1)?.text, 'https://example.org/news');
});
