import assert from 'node:assert/strict';
import test from 'node:test';
import { tmpdir } from 'node:os';
import fs from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { buildPages } from '../scripts/build-pages.mjs';
import { publicContent, publicPath } from '../scripts/check-public.mjs';
import { probe, ff } from '../src/io.ts';
import { restoreDraft, saveDraft } from '../src/editor-online.ts';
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
    for (const video of version.videos) assets.add(video.url);
    const names = ['抖音', '快手', '视频号', 'B 站', '小红书'];
    assert.deepEqual(
      version.posts.map((p) => p.name),
      names,
      model.id,
    );
    assert.equal(new Set(version.posts.map((p) => p.caption)).size, 5);
    assert.equal(new Set(version.posts.map((p) => p.titles[0])).size, 5);
    for (const post of version.posts) {
      assert.equal(post.titles.length, 3);
      assert.equal(new Set(post.titles).size, 3);
      assert(post.titles.every((t) => t.trim()) && post.caption.trim() && post.tags.length);
      assert(post.tags.every((t) => t.trim() && !t.startsWith('#')));
      if (post.name === 'B 站') {
        const chapters = post.chapters.split('\n');
        assert.equal(chapters.length, model.shots.length);
        for (const [i, shot] of model.shots.entries()) {
          const time = new Date(Math.floor(shot.from / 30) * 1000).toISOString().slice(14, 19);
          assert.equal(chapters[i], time + ' ' + shot.headline);
        }
      } else assert.equal(post.chapters, '');
    }
    const base = 'studio/' + model.id + '/';
    const docLinks = version.files.filter((f) => f.url.startsWith(base));
    assert.equal(docLinks.length, 6);
    for (const file of docLinks) {
      assets.add(file.url);
      const text = fs.readFileSync(join(site, file.url), 'utf8');
      if (file.url === base + 'publish.json') assert.deepEqual(JSON.parse(text), version.posts);
      else {
        const post = version.posts.find((p) => file.url === base + p.platform + '.md');
        assert(post);
        for (const part of [
          ...post.titles,
          post.caption,
          ...post.tags.map((tag) => '#' + tag),
          post.chapters,
        ])
          assert(text.includes(part));
      }
    }
    assert.equal(model.mediaBase, base);
    assert.equal(model.frames, model.body + 60);
    assert.equal(model.duck.length, model.body);
    assert(model.duck.includes(1));
    assert(
      model.shots.every(
        (shot, i) => shot.from + shot.frames === (model.shots[i + 1]?.from ?? model.body),
      ),
    );
    assert.equal(model.ids.length, 8);
    assert.equal(model.ids.filter((k) => k.startsWith('Cover-')).length, 6);
    assert.equal(
      model.shots.map((s) => s.text).join(''),
      model.captions.map((c) => c.text).join(''),
    );
    assert(model.media.some((m) => m.kind === 'image'));
    assert(model.media.some((m) => m.kind === 'video'));
    for (const item of model.media) {
      const video = item.kind === 'video';
      const url = base + 'article/' + item.id + (video ? '.mp4' : '.jpg');
      const streams = probe(join(site, url)).streams;
      assert.equal(streams.length, 1);
      assert.equal(streams[0].width, item.width);
      assert.equal(streams[0].height, item.height);
      if (video) assert.equal(+streams[0].nb_frames, item.frames);
      if (video) assets.add(base + 'article/' + item.id + '.jpg');
      assets.add(url);
    }
    assets.add(base + 'brand/logo.png');
    for (const item of version.audio) assets.add(item.url);
    for (const k of ['Portrait', 'Landscape']) {
      const props = model.props[k];
      assert(model.tracks.includes(props.musicTrack));
      const lanes = lanesFor(model, props, k === 'Landscape');
      assert.deepEqual(
        lanes.map((l) => l.kind),
        ['shots', 'media', 'captions', 'voice', 'music', 'effects', 'outro'],
      );
      assert(lanes[1].clips.every((c) => c.image && assets.has(c.image)));
      assert.equal(lanes[5].clips.length, model.cues.length);
      assert.equal(lanes[6].clips[0].from, model.body);
      for (const lane of lanes) {
        assert(lane.clips.length);
        for (const c of lane.clips) assert(c.from >= 0 && c.end > c.from && c.end <= model.frames);
        if (lane.audio) {
          assert(lane.audio.startsWith(base));
          assets.add(lane.audio);
        }
      }
      const next = model.tracks.find((t) => t !== props.musicTrack);
      assert.equal(
        lanesFor(model, { ...props, musicTrack: next }, true)[4].audio,
        base + 'sound/' + next + '.mp3',
      );
    }
    for (const stem of ['mix.wav', 'sound/effects.wav']) {
      const file = join(site, base, stem);
      const pcm = ff(['-i', file, '-ar', '12000', '-ac', '1', '-f', 's16le', '-']);
      assert(Math.abs(pcm.length - model.body * 800) < 100);
      assert(pcm.some((x) => x !== 0));
      if (stem.includes('effects'))
        for (const cue of model.cues) {
          assert(pcm.subarray(cue.frame * 800, (cue.frame + 5) * 800).some((x) => x !== 0));
        }
    }
  }
  assert.equal([...assets].filter((u) => u.startsWith('media/')).length, 13);
  for (const url of assets) {
    if (url.startsWith('studio/')) {
      assert.match(
        url,
        /^studio\/[a-z]+\/(?:publish\.json|(?:douyin|kuaishou|channels|bilibili|xiaohongshu)\.md|article\/M\d+\.(jpg|mp4)|mix\.wav|brand\/(?:logo\.png|end-(?:9x16|16x9)\.mp4)|sound\/(?:effects\.wav|[a-z]+-01\.mp3))$/,
      );
      continue;
    }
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
  assert.match(
    w.document.querySelector('script[src]').src,
    /^https:\/\/sestid\.github\.io\/Sestid-X\/editor\.js\?v=[a-f0-9]{12}$/,
  );
  const sample = models[0],
    other = models[1];
  globalThis.localStorage = w.localStorage;
  globalThis.location = w.location;
  try {
    const props = structuredClone(sample.props);
    Object.assign(props.Landscape, {
      voiceVolume: 0,
      sfxEnabled: false,
      showMedia_L1: false,
      musicTrack: sample.tracks[2],
      heading_L1: '编辑过的标题',
    });
    saveDraft(sample, props);
    assert.deepEqual(restoreDraft(sample), props);
    assert.deepEqual(restoreDraft(other), other.props);
    Object.assign(props.Landscape, {
      voiceVolume: 1.5,
      musicTrack: '../x',
      highlightColor: 'invalid',
    });
    saveDraft(sample, props);
    const restored = restoreDraft(sample).Landscape;
    for (const k of ['voiceVolume', 'musicTrack', 'highlightColor'])
      assert.equal(restored[k], sample.props.Landscape[k]);
  } finally {
    delete globalThis.location;
    delete globalThis.localStorage;
  }
  const requests = [];
  w.fetch = async (url) => {
    requests.push(url);
    throw Error('unexpected request');
  };
  Object.assign(w, { structuredClone, TextEncoder, TextDecoder });
  w.HTMLElement.prototype.scrollIntoView = () => {};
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
  let copied = '';
  Object.defineProperty(w.navigator, 'clipboard', {
    value: {
      writeText: async (text) => {
        copied = text;
      },
    },
  });
  const click = async (el) => {
    el.click();
    await new Promise((r) => setImmediate(r));
  };
  await click(w.document.querySelector('.resultRow[title$=" · bridge"]'));
  const panel = w.document.querySelector('.results .projectInfo');
  const bridge = catalog.find((p) => p.id === 'bridge').versions[0];
  assert.equal(
    panel.querySelector('.postTitle').textContent,
    '这座桥哪儿穿帮了？打开声音才看得出来',
  );
  assert.equal(panel.querySelector('.postTags').textContent, '#AI演示 #赵州桥 #三维动画');
  for (const [i, post] of bridge.posts.entries()) {
    const btn = panel.querySelectorAll('.platforms button')[i];
    await click(btn);
    assert.equal(btn.getAttribute('aria-pressed'), 'true');
    assert.equal(panel.querySelector('.postTitle').textContent, post.titles[0]);
    assert.equal(panel.querySelector('summary').textContent, '备选标题 · 2');
    assert.deepEqual(
      [...panel.querySelectorAll('details p')].map((p) => p.textContent),
      post.titles.slice(1),
    );
    await click(panel.querySelector('.copyResult'));
    assert.equal(
      copied,
      [post.titles[0], post.caption, post.tags.map((t) => '#' + t).join(' '), post.chapters]
        .filter(Boolean)
        .join('\n\n'),
    );
  }
});
