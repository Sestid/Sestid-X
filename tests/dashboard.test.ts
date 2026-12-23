import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { join, write, json, read, projectsRoot } from '../src/io.ts';
import { buildDashboard, scanProjects } from '../src/dashboard.ts';

function workspace(t: TestContext) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sestidx-panel-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
test('只迁移活动指针，不改历史交付。两目录共存或任务锁定时不覆盖', (t) => {
  const root = workspace(t),
    old = join(root, 'runs'),
    project = join(old, 'alpha');
  const record = {
    output: join(project, 'index.md'),
    preview: join(project, 'revisions/r001/07-preview'),
  };
  write(join(project, 'manifest.json'), record);
  write(join(project, 'revisions/r001/04-audio/task.json'), record);
  write(join(project, 'proofs/test/proof.json'), record);
  write(join(project, '.lock'), '1');
  assert.throws(() => projectsRoot(root), /锁/);
  fs.unlinkSync(join(project, '.lock'));
  const dir = projectsRoot(root);
  assert.equal(dir, join(root, 'projects'));
  assert.equal(json(join(dir, 'alpha/manifest.json')).output, join(dir, 'alpha/index.md'));
  assert.equal(
    json(join(dir, 'alpha/proofs/test/proof.json')).preview,
    join(dir, 'alpha/revisions/r001/07-preview'),
  );
  assert.deepEqual(json(join(dir, 'alpha/revisions/r001/04-audio/task.json')), record);
  assert.equal(projectsRoot(root), dir);
  write(join(old, 'other/manifest.json'), {});
  assert.throws(() => projectsRoot(root), /未合并/);
  assert.ok(
    fs.existsSync(join(dir, 'alpha/manifest.json')) &&
      fs.existsSync(join(old, 'other/manifest.json')),
  );
});
test('刷新面板不覆盖已有的其他网页', (t) => {
  const dir = workspace(t);
  const path = join(dir, 'index.html');
  write(path, '<p>保留</p>');
  assert.throws(() => buildDashboard(dir), /占用/);
  assert.equal(read(path), '<p>保留</p>');
});
test('项目面板按选中修订显示成片、封面和文案，特殊字符与无清单试听可用', (t) => {
  const root = workspace(t),
    dir = join(root, 'projects');
  const open = () => {
    const page = buildDashboard(dir);
    const { window } = new JSDOM(read(page.path), {
      runScripts: 'outside-only',
      url: pathToFileURL(page.path).href,
    });
    t.after(() => window.close());
    const document = window.document;
    window.eval(document.scripts[1].textContent);
    return document;
  };
  assert.match(open().querySelector('#content')!.textContent!, /还没有项目/);
  const job = join(dir, 'story'),
    title = '</script><img src=x onerror=alert(1)>';
  write(join(job, 'manifest.json'), {
    state: 'done',
    revision: 'r002',
    updatedAt: new Date().toISOString(),
  });
  for (const key of ['r001', 'r002']) {
    const v = join(job, 'revisions', key);
    write(join(v, '03-script/plan.json'), { title });
    write(join(v, '03-script/voice.md'), key);
    write(join(v, '08-export/portrait.mp4'), 'clip');
    write(join(v, '08-export/covers/9x16-A.jpg'), 'cover');
    write(join(v, '09-social/posts.json'), [
      { platform: 'douyin', titles: [key], caption: '文案', tags: ['标签'] },
    ]);
  }
  write(join(job, 'revisions/r002/08-export/landscape.mp4'), 'wide');
  write(join(job, 'work/project/src/Root.tsx'), 'project');
  write(join(dir, '测试 & 试听/listen/all.mp3'), 'audio');
  write(join(dir, 'broken/manifest.json'), '{');
  fs.symlinkSync(job, join(dir, 'link'));
  fs.symlinkSync(join(job, 'revisions'), join(dir, 'broken/revisions'));
  assert.equal(scanProjects(dir).length, 3);
  const d = open();
  const click = (q: string) => d.querySelector<HTMLButtonElement>(q)!.click();
  click('[data-project="story"]');
  assert.equal(
    d.querySelector('#editProject')?.getAttribute('href'),
    'http://127.0.0.1:3698/?job=story',
  );
  assert.equal(d.querySelector('h1')?.textContent, title);
  assert.equal(d.querySelector('img[onerror]'), null);
  assert.equal(
    d.querySelector('video')?.getAttribute('src'),
    'story/revisions/r002/08-export/landscape.mp4',
  );
  click('[data-clip="1"]');
  assert.match(d.querySelector('#download')!.getAttribute('href')!, /portrait.mp4$/);
  const rev = d.querySelector<HTMLSelectElement>('#versions')!;
  rev.value = 'r001';
  rev.dispatchEvent(new d.defaultView!.Event('change'));
  assert.equal(d.querySelector('#editProject'), null);
  assert.equal(d.querySelector('.copyTitle')?.textContent, 'r001');
  assert.equal(d.querySelectorAll('.cover').length, 1);
  click('[data-tab="口播稿"]');
  assert.equal(d.querySelector('.copyText')?.textContent, 'r001');
  click('[data-filter="试听"]');
  assert.equal(d.querySelectorAll('.item').length, 1);
  click('.item');
  assert.match(d.querySelector('audio')!.src, /%26.*all\.mp3$/);
  click('[data-filter="全部"]');
  click('[data-project="broken"]');
  assert.equal(d.querySelector('video'), null);
  assert.match(d.querySelector('#content')!.textContent!, /暂无/);
});
