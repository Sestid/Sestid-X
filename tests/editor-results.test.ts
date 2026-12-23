import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { JSDOM } from 'jsdom';
import { join, write } from '../src/io.ts';
import { scanProjects } from '../src/dashboard.ts';
import { bundleUI, libraryFiles } from '../src/editor.ts';

test('编辑器项目库复用总面板索引，切换成片、文案、试听和只读历史预览', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sx-results-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = join(dir, 'demo');
  const v = join(project, 'revisions/r002');
  write(join(project, 'manifest.json'), { state: 'done', revision: 'r002' });
  write(join(project, 'work/project/src/Root.tsx'), 'example');
  write(join(project, 'private.txt'), 'ignored');
  write(join(project, 'revisions/r001/07-preview/Landscape.jpg'), 'preview');
  write(join(v, '03-script/plan.json'), { title: '时间轴试片' });
  write(join(v, '03-script/voice.md'), '示例口播稿');
  write(join(v, '00-input/request.json'), { voice: 'qwen:Dylan' });
  write(join(v, '08-export/landscape.mp4'), 'wide');
  write(join(v, '08-export/portrait.mp4'), 'tall');
  write(join(v, '08-export/covers/9x16-A.jpg'), 'cover');
  write(join(v, '07-preview/Landscape.jpg'), 'poster');
  write(join(v, '04-audio/mix.wav'), 'audio');
  write(join(v, '09-social/posts.json'), [
    { platform: 'douyin', titles: ['主标题', '另一个标题'], caption: '正文', tags: ['科普'] },
    {
      platform: 'bilibili',
      titles: ['长视频'],
      caption: '介绍',
      tags: ['视频'],
      chapters: '00:00 开始',
    },
  ]);
  write(join(dir, '对比 试听/listen/all.mp3'), 'comparison');
  fs.symlinkSync(join(project, 'private.txt'), join(project, 'test.mp4'));
  const catalog = scanProjects(dir);
  const safe = libraryFiles(catalog);
  assert(safe.has('demo/revisions/r002/07-preview/Landscape.jpg'));
  assert(safe.has(encodeURIComponent('对比 试听') + '/listen/all.mp3'));
  assert(!safe.has('demo/test.mp4'));
  assert(!safe.has('demo/private.txt'));
  assert(!safe.has('demo/manifest.json'));
  assert(!safe.has('demo/work/project/src/Root.tsx'));
  const { window: w } = new JSDOM(
    '<div id="app"></div><script id="data" type="application/json"></script>',
    { url: 'http://127.0.0.1:3698/?view=results#id=demo', runScripts: 'outside-only' },
  );
  t.after(() => w.close());
  w.document.getElementById('data')!.textContent = JSON.stringify({ catalog, items: [] });
  let copied = '';
  Object.defineProperty(w.navigator, 'clipboard', {
    value: {
      writeText: async (text: string) => {
        copied = text;
      },
    },
  });
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  w.eval(Buffer.from(await bundleUI()).toString());
  const find = (selector: string) => {
    const el = w.document.querySelector<HTMLElement>(selector);
    assert.ok(el, selector);
    return el;
  };
  const click = async (selector: string) => {
    find(selector).click();
    await new Promise((r) => setImmediate(r));
  };
  const deadline = Date.now() + 2500;
  while (!w.document.querySelector('.results') && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 5));
  assert.equal(find('h1').textContent, '时间轴试片');
  assert.match(find('.resultActions a').getAttribute('href')!, /landscape.mp4$/);
  await click('.resultBar button:nth-child(2)');
  assert.match(find('.resultActions a').getAttribute('href')!, /portrait.mp4$/);
  await click('.platforms button:nth-child(2)');
  await click('.copyResult');
  assert.equal(copied, '长视频\n\n介绍\n\n#视频\n\n00:00 开始');
  await click('.projectInfo nav button:nth-child(2)');
  assert.equal(find('.infoScroll p').textContent, '示例口播稿');
  await click('.projectInfo nav button:last-child');
  assert.match(find('.resultAudio audio').getAttribute('src')!, /mix.wav$/);
  await click('.resultGallery button');
  assert.match(find('dialog[open] a').getAttribute('href')!, /9x16-A.jpg$/);
  await click('[aria-label="关闭图片"]');
  const select = find('select') as HTMLSelectElement;
  select.value = 'r001';
  select.dispatchEvent(new w.Event('change', { bubbles: true }));
  await new Promise((r) => setImmediate(r));
  assert.equal(w.document.querySelector('video'), null);
  assert.equal(w.document.querySelector('.resultActions a'), null);
  assert.equal(w.document.querySelectorAll('.resultActions button').length, 1);
  assert.equal(w.document.querySelectorAll('.resultGallery img').length, 1);
  assert.match(w.location.hash, /v=r001/);
  await click('.resultLibrary nav button:nth-child(3)');
  assert.equal(w.document.querySelectorAll('.resultRow').length, 1);
  await click('.resultRow');
  assert.match(find('.resultMedia audio').getAttribute('src')!, /listen\/all.mp3$/);
});
