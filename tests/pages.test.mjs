import assert from 'node:assert/strict';
import test from 'node:test';
import { tmpdir } from 'node:os';
import fs from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { buildPages } from '../scripts/build-pages.mjs';
import { publicContent, publicPath } from '../scripts/check-public.mjs';
import { lanesFor } from '../src/editor-tracks.ts';

test('Pages 只发布公开案例，所有媒体在仓库子目录内，时间轴覆盖整条视频', async (t) => {
  const parent = fs.mkdtempSync(join(tmpdir(), 'sestidx-pages-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const site = await buildPages(parent);
  const html = fs.readFileSync(join(site, 'index.html'), 'utf8');
  assert.doesNotMatch(
    html,
    /127\.0\.0\.1|file:\/\/|\.local\/|\/Users\/|projects\/|EDITOR_(ENTRY|MODEL)/,
  );
  const { window: w } = new JSDOM(html, {
    url: 'https://sestid.github.io/Sestid-X/',
    runScripts: 'outside-only',
  });
  t.after(() => w.close());
  const { catalog, items, models } = JSON.parse(w.document.getElementById('data').textContent);
  assert.equal(catalog.length, 6);
  assert.equal(items.length, 6);
  const assets = new Set();
  for (const model of models) {
    const p = catalog.find((p) => p.id === model.id);
    assert.equal(p.versions.length, 1);
    const version = p.versions[0];
    assert.equal(items.find((i) => i.id === p.id).poster, p.thumb);
    assets.add(p.thumb);
    for (const k of model.ids) {
      const url = model.sources[k];
      assets.add(url);
      assert(version.videos.some((v) => v.url === url));
      const lanes = lanesFor(model, model.props[k], k === 'Landscape');
      assert.equal(lanes.at(-1).audio, url);
      assert.equal(lanes.length, 3);
      for (const lane of lanes) {
        let end = 0;
        for (const clip of lane.clips) {
          assert.equal(clip.from, end);
          assert(clip.end > clip.from);
          end = clip.end;
        }
        assert.equal(end, model.frames);
      }
    }
  }
  assert.equal(assets.size, 13);
  for (const url of assets) {
    assert.match(url, /^media\/(showcase\/)?[\w-]+\.(mp4|webp)$/);
    const path = url.replace('media/', 'docs/readme/');
    assert(publicPath(path));
    assert(publicContent(path, fs.readFileSync(join(site, url))));
  }
  const contents = fs
    .readdirSync(site, { recursive: true })
    .filter((p) => fs.statSync(join(site, p)).isFile());
  assert.deepEqual(contents.sort(), ['editor.js', 'index.html', ...assets].sort());
  assert(publicPath('.github/workflows/pages.yml'));
  assert(!publicPath('.github/workflows/other.yml'));
  assert.equal(
    w.document.querySelector('script[src]').src,
    'https://sestid.github.io/Sestid-X/editor.js',
  );
  const requests = [];
  w.fetch = async (url) => {
    requests.push(url);
    throw Error('unexpected request');
  };
  w.structuredClone = structuredClone;
  w.eval(fs.readFileSync(join(site, 'editor.js'), 'utf8'));
  for (let i = 0; i < 150 && !w.document.querySelector('.resultRow'); i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(w.document.querySelectorAll('.resultRow').length, 6);
  assert.match(w.document.querySelector('.resultActions').textContent, /体验剪辑/);
  assert.equal(
    w.document.querySelector('.resultVideo video').src,
    'https://sestid.github.io/Sestid-X/media/orbit-wide.mp4',
  );
  assert(!w.document.querySelector('.trashButton,.exportTrigger'));
  assert.deepEqual(requests, []);
});
