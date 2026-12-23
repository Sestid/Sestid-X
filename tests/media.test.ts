import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { extract } from '../src/ingest.ts';
import { collect, normalize, selected } from '../src/media.ts';
import { editorial } from '../src/contracts.ts';
import { compose, savedProps } from '../src/compose.ts';
import { ff, join, json, probe, read, root, write } from '../src/io.ts';

test('微信正文发现懒加载图、视频和图注，过滤重复、隐藏、跟踪和非公网地址', () => {
  const url = 'https://mp.weixin.qq.com/s/sample';
  const html = `<meta property="og:url" content="${url}"><h1 id="activity-name">发射</h1><span id="js_name">观察</span>
    <img src="https://site.example/other.jpg">
    <div id="js_content"><p>${'对火箭回收前后的图像进行逐帧比较。'.repeat(6)}</p>
    <section><img src="placeholder.jpg" data-src="//img.example/a.jpg"></section>
    <p>机械臂合拢</p><img src="https://img.example/a.jpg">
    <video><source src="/clip.mp4"><source src="/live.m3u8"></video>
    <img src="/blocked.jpg?token=test"><img hidden src="/hide.jpg"><img width="1" src="/p.gif">
    <img src="file:///bad"><img src="http://127.0.0.1/test"><img alt="二维码" src="/qr.png">
    <iframe src="https://example.org/embedded" data-cover="/poster.jpg"></iframe></div>`;
  const a = extract(html, url, true);
  assert.deepEqual(
    a.candidates.map((x) => [x.id, x.kind, x.url]),
    [
      ['M01', 'image', 'https://img.example/a.jpg'],
      ['M02', 'video', 'https://mp.weixin.qq.com/clip.mp4'],
      ['M03', 'image', 'https://mp.weixin.qq.com/poster.jpg'],
    ],
  );
  assert.equal(a.candidates[0].context, '机械臂合拢');
  assert.equal(extract('普通文案').candidates.length, 0);
});

test('普通文章素材与正文区域匹配，不把导航和相关推荐当成配图', () => {
  const text = '今天我们跟踪这场航天发射，并使用现场的图像来说明过程。'.repeat(12);
  const html = `<nav><img src="/logo.jpg"></nav><article><p>${text}</p><figure><picture><source srcset="/s.jpg 640w, /large.jpg 1200w"><img src="/fallback.jpg"></picture><figcaption>升空</figcaption></figure>
   <video src="./v.webm"></video><div class="related"><img src="/ad.png"></div><p>${text}</p></article>`;
  const a = extract(html, 'https://example.org/news/page', true);
  assert.deepEqual(
    a.candidates.map((c) => c.url),
    ['https://example.org/large.jpg', 'https://example.org/news/v.webm'],
  );
  assert.equal(a.candidates[0].context, '升空');
});

test('截取含声视频、去音、图解与媒体工程切换、编辑值保留及缺失素材拦截', async (t) => {
  const work = fs.mkdtempSync(join(tmpdir(), 'sestidx-media-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const dir = join(work, 'media');
  write(join(work, 'source.json'), { url: 'https://example.org/story' });
  const video = join(work, 'sample.mp4');
  ff([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=360x240:rate=30:duration=2',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=990:duration=2',
    '-c:v',
    'libx264',
    '-c:a',
    'aac',
    video,
  ]);
  const [clip] = await collect(work, 'M91', video, 0.5);
  assert.ok('frames' in clip);
  assert.equal(clip.frames, 45);
  assert.equal(probe(join(dir, 'M91.mp4')).streams.length, 1);
  await assert.rejects(collect(work, 'M91', video), /已存在/);
  assert.throws(() => normalize(dir, 'M92', Buffer.from('<html>验证失败</html>')), /格式/);
  assert.throws(() => normalize(dir, '../xx', Buffer.from('!')));
  const raw = json(join(root, 'examples/plan.json'));
  raw.lines[0].media = { id: 'M91', caption: '本地动态测试', startSec: 0.2 };
  const plan = editorial.parse(raw);
  const assets = selected(work, plan.lines);
  const project = join(work, 'project');
  const track = {
    timeline: [{ ...plan.lines[0], from: 0, frames: 32 }],
    totalFrames: 32,
    captions: [],
  };
  const wav = join(work, 'a.wav');
  write(wav, ff(['-f', 'lavfi', '-i', 'sine=duration=1', '-f', 'wav', '-']));
  const defaults = compose(project, plan, track, wav, undefined, { assets, dir });
  assert.ok(fs.existsSync(join(project, 'public/article/M91.mp4')));
  const key = 'showMedia_' + plan.lines[0].id;
  assert.equal(defaults.Portrait[key], true);
  const path = join(project, 'src/Root.tsx');
  write(path, read(path).replace('"' + key + '": true', '"' + key + '": false'));
  const edited = join(work, 'edited');
  compose(edited, plan, track, wav, { project, defaults }, { assets, dir });
  assert.equal(savedProps(read(join(edited, 'src/Root.tsx'))).Portrait[key], false);
  assert.equal(savedProps(read(join(edited, 'src/Root.tsx'))).Landscape[key], true);
  const plain = join(work, 'plain');
  const noMedia = { ...track, timeline: track.timeline.map((s) => ({ ...s, media: undefined })) };
  compose(plain, plan, noMedia, wav, { project, defaults }, { assets: [], dir });
  assert.ok(!fs.existsSync(join(plain, 'public/article/M91.mp4')));
  write(join(dir, 'M91.mp4'), 'corrupt');
  assert.throws(() => selected(work, plan.lines), /校验失败/);
  plan.lines[0].media!.id = 'M92';
  assert.throws(() => selected(work, plan.lines), /缺少素材/);
});
