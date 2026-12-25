import assert from 'node:assert/strict';
import test from 'node:test';
import { tmpdir } from 'node:os';
import fs from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { buildPages } from '../scripts/build-pages.mjs';
import { publicContent, publicPath } from '../scripts/check-public.mjs';
import { probe, ff } from '../src/io.ts';
import { example, restoreDraft, saveDraft } from '../src/editor-online.ts';
import { studioMedia, studioSource } from '../src/pages-project.ts';
import { withHistory } from '../src/pages-library.ts';
import { savedProps } from '../src/compose.ts';
import { lanesFor } from '../src/editor-tracks.ts';

test('Pages 只发布公开案例，所有媒体在仓库子目录内，时间轴覆盖整条视频', async (t) => {
  const parent = fs.mkdtempSync(join(tmpdir(), 'sestidx-pages-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const site = await buildPages(parent, { data: { entries: {}, hidden: [] } });
  const html = fs.readFileSync(join(site, 'index.html'), 'utf8');
  assert.doesNotMatch(
    html,
    /127\.0\.0\.1|file:\/\/|\.local\/|\/Users\/|projects\/|EDITOR_(ENTRY|MODEL)/,
  );
  const { window: w } = new JSDOM(html, {
    url: 'https://sestid.github.io/Sestid-X/?view=results&job=orbit',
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
        const sections = model.shots.filter(
          (shot, i, a) => !i || a[i - 1].headline !== shot.headline,
        );
        assert.equal(chapters.length, sections.length);
        for (const [i, shot] of sections.entries()) {
          const time = new Date(Math.floor(shot.from / 30) * 1000).toISOString().slice(14, 19);
          assert.equal(chapters[i], time + ' ' + shot.headline);
        }
      } else assert.equal(post.chapters, '');
    }
    const base = 'studio/' + (p.kind === '定制案例' ? 'original-v1/' : '') + model.id + '/';
    assert.equal(version.pictures.length, 6);
    for (const [i, picture] of version.pictures.entries()) {
      const target = model.ids.filter((k) => k.startsWith('Cover-'))[i];
      const meta = probe(join(site, picture.url)).streams[0];
      assert.deepEqual([meta.width, meta.height], model.sizes[target]);
      assert.equal(picture.name, target.slice(6).replace('x', ':').replace('-', ' · '));
      assets.add(picture.url);
    }
    const read = (name) => fs.readFileSync(join(site, base, name), 'utf8');
    const docLinks = version.files.filter(
      (f) =>
        f.url.startsWith(base) && ['完整文案', ...names.map((n) => n + '文案')].includes(f.name),
    );
    for (const f of [...version.files, ...p.extras.files]) assets.add(f.url);
    assert.equal(read('voice.md'), version.script);
    assert.equal(read('captions.srt').match(/ --> /g).length, model.captions.length);
    assert.deepEqual(JSON.parse(read('timeline.json')).timeline, model.shots);
    assert.deepEqual(JSON.parse(read('plan.json')).props, model.props);
    assert.deepEqual(
      JSON.parse(read('assets.json')).map((a) => a.id),
      model.media.map((m) => m.id),
    );
    assert.equal(JSON.parse(read('levels.json')).length, version.videos.length);
    assert(read('review.md').includes('LUFS'));
    assert(read('music.md').includes(model.props.Portrait.musicTrack));
    assert.equal(p.extras.files.length, model.media.length);
    const source = studioSource(model, model.props);
    assert.deepEqual(savedProps(source['src/Root.tsx']), model.props);
    assert.deepEqual(JSON.parse(source['src/film.json']), JSON.parse(read('timeline.json')));
    for (const media of studioMedia(model)) assert(fs.statSync(join(site, base, media)).size > 0);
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
    assert(model.shots.every((s) => typeof s.detail === 'string'));
    const original = {
      bridge: [1793, 17, 3, 'mystery-04'],
      skills: [1904, 21, 0, 'future-03'],
      biosphere: [1516, 18, 0, 'mystery-04'],
      starship: [1846, 18, 4, null],
    }[model.id];
    assert.equal(model.frames, model.body + (original ? 152 : 60));
    if (original) {
      const [frames, shots, mediaCount, track] = original;
      assert.equal(model.frames, frames);
      assert.equal(model.shots.length, shots);
      assert.equal(model.media.length, mediaCount);
      assert.equal(model.illustration, model.id);
      assert.notEqual(model.version, 'studio-v2');
      assert.doesNotMatch(JSON.stringify(model), /clone:|me-\d|claimIds|"speak"|"visual"/);
      for (const target of ['Portrait', 'Landscape']) {
        const mix = model.props[target];
        assert.equal(mix.musicEnabled, !!track);
        assert.equal(mix.sfxEnabled, !!track);
        if (track) assert.equal(mix.musicTrack, track);
      }
      const decode = (path) => ff(['-i', path, '-f', 's16le', '-']);
      for (const [flac, wav] of [
        ['voice', 'mix.wav'],
        ...(track ? [['effects', 'sound/effects.wav']] : []),
      ])
        assert(
          decode(join(site, base, wav)).equals(
            decode(join('examples/showcase', model.id, flac + '.flac')),
          ),
        );
    }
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
    if (!original) {
      assert(model.media.some((m) => m.kind === 'image'));
      assert(model.media.some((m) => m.kind === 'video'));
    }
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
        [
          'shots',
          ...(model.media.length ? ['media'] : []),
          'captions',
          'voice',
          'music',
          'effects',
          'outro',
        ],
      );
      if (model.media.length) assert(lanes[1].clips.every((c) => c.image && assets.has(c.image)));
      assert.equal(lanes.at(-2).clips.length, model.cues.length);
      assert.equal(lanes.at(-1).clips[0].from, model.body);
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
        lanesFor(model, { ...props, musicTrack: next }, true).at(-3).audio,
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
        /^studio\/(?:original-v1\/)?[a-z]+\/(?:covers\/(?:grid|(?:9x16|16x9|3x4)-[AB])\.jpg|captions\.srt|(?:levels|assets|plan|timeline|publish)\.json|(?:voice|music|review)\.md|(?:douyin|kuaishou|channels|bilibili|xiaohongshu)\.md|article\/M\d+\.(jpg|mp4)|mix\.wav|brand\/(?:logo\.png|end-(?:9x16|16x9)\.mp4)|sound\/(?:effects\.wav|[a-z]+-\d{2}\.mp3))$/,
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
  const source = fs.readFileSync(join(site, 'studio/template.json'), 'utf8');
  assert.doesNotMatch(source, /file:\/\/|\.local\/|\/Users\//);
  const template = JSON.parse(source);
  assert.deepEqual(
    Object.keys(template).sort(),
    [
      'package.json',
      'package-lock.json',
      'README.md',
      'loopback.cjs',
      'tsconfig.json',
      'src/Film.tsx',
      'src/index.ts',
      'src/soundGain.ts',
      'src/Article.tsx',
      'src/Diagram.tsx',
      'src/Orbit.tsx',
      ...['Showcase', 'Bridge', 'Weekly', 'Flight', 'Biosphere'].map(
        (name) => 'src/' + name + '.tsx',
      ),
    ].sort(),
  );
  assert.deepEqual(
    contents.sort(),
    ['brand.png', 'editor.js', 'index.html', 'studio/template.json', ...assets].sort(),
  );
  assert(
    publicContent('examples/showcase/brand/logo.png', fs.readFileSync(join(site, 'brand.png'))),
  );
  assert(publicPath('.github/workflows/pages.yml'));
  assert(!publicPath('.github/workflows/other.yml'));
  assert.match(
    w.document.querySelector('script[src]').src,
    /^https:\/\/sestid\.github\.io\/Sestid-X\/editor\.js\?v=[a-f0-9]{12}$/,
  );
  const sample = models[0],
    other = models[1];
  const saved = structuredClone(sample.props);
  saved.Landscape.title = '历史版本';
  const snapshot = {
    project: sample.version + ':' + sample.id,
    key: 'one',
    created: 1,
    props: saved,
    outputs: [{ id: 'Landscape', input: new Blob(['movie']), name: 'test.mp4' }],
  };
  const history = withHistory(
    { catalog, items },
    models,
    [
      snapshot,
      {
        ...snapshot,
        key: 'two',
        created: 2,
        outputs: [{ id: 'Cover-3x4-B', input: new Blob(['cover']), name: 'test.jpg' }],
      },
      { ...snapshot, project: 'old:' + sample.id },
    ],
    () => 'blob:test',
  );
  const first = history.catalog[0];
  assert.equal(first.active, 'two');
  assert.deepEqual(
    first.versions.map((v) => v.key),
    ['two', 'one', 'demo'],
  );
  assert.equal(first.versions[0].pictures[0].name, '3:4 · B');
  assert.equal(first.versions[0].videos.length, 0);
  assert.equal(first.versions[1].videos[0].filename, 'test.mp4');
  assert.equal(first.versions[1].title, '历史版本');
  assert.equal(first.versions[1].files.length, 13);
  assert.equal(catalog[0].versions.length, 1);
  assert.equal(history.catalog[1].versions.length, 1);
  globalThis.localStorage = w.localStorage;
  globalThis.location = w.location;
  try {
    globalThis.document = w.document;
    globalThis.location = new URL('https://sestid.github.io/Sestid-X/');
    assert.equal(example().id, 'bridge');
    globalThis.location.hash = '#id=skills';
    assert.equal(example().id, 'skills');
    globalThis.location.search = '?job=starship';
    assert.equal(example().id, 'starship');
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
    delete globalThis.document;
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
  assert.equal(
    w.document.querySelector('header .logo img')?.src,
    'https://sestid.github.io/Sestid-X/brand.png',
  );
  assert(!w.document.querySelector('.modeSwitch'));
  assert.match(w.document.querySelector('.resultActions').textContent, /体验剪辑/);
  assert.equal(
    w.document.querySelector('.resultVideo video').src,
    'https://sestid.github.io/Sestid-X/media/orbit-wide.mp4',
  );
  assert(!w.document.querySelector('.trashButton,.exportTrigger'));
  assert.equal(w.document.querySelectorAll('.resultGallery button').length, 6);
  assert(w.document.querySelector('.resultActions .studioDownload'));
  assert(w.document.querySelector('[aria-label="刷新项目库"]'));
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

test('Pages 按托管清单更新原链接、撤下项目并校验素材摘要', async (t) => {
  const parent = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sx-managed-')));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const { describe, change } = await import('../src/publication.ts');
  const { managedPaths } = await import('../scripts/check-public.mjs');
  const dir = join(parent, 'examples/published/bridge');
  fs.mkdirSync(dir, { recursive: true });
  const source = 'examples/showcase';
  for (const file of ['voice.flac', 'effects.flac', 'M90.jpg', 'M91.jpg', 'M92.mp4'])
    fs.copyFileSync(join(source, 'bridge', file), join(dir, file));
  for (const file of ['end-9x16.mp4', 'end-16x9.mp4', 'logo.png'])
    fs.copyFileSync(join(source, 'brand', file), join(dir, file));
  fs.copyFileSync(join(source, 'mystery-04.mp3'), join(dir, 'mystery-04.mp3'));
  fs.copyFileSync(join(source, 'bridge/covers/9x16-A.jpg'), join(dir, '9x16-A.jpg'));
  fs.copyFileSync('docs/readme/showcase/bridge.mp4', join(dir, 'portrait.mp4'));
  const data = JSON.parse(fs.readFileSync(join(source, 'bridge/project.json'), 'utf8'));
  Object.assign(data, {
    formats: ['portrait'],
    covers: ['9x16-A.jpg'],
    illustration: 'bridge',
    posts: [
      { platform: 'douyin', titles: ['一', '二', '三'], tags: ['科普'], caption: '新版文案' },
    ],
  });
  fs.writeFileSync(join(dir, 'project.json'), JSON.stringify(data));
  const { studioTemplate } = await import('../scripts/pages-studio.mjs');
  const { scenesCode } = await import('../src/film-defaults.ts');
  const { collectAnimation } = await import('../src/animation.ts');
  const template = studioTemplate();
  template['src/Scenes.tsx'] = scenesCode(data.shots);
  const animation = collectAnimation((name) => template['src/' + name]);
  fs.writeFileSync(join(dir, 'animation.json'), JSON.stringify(animation));
  const first = change({ entries: {}, hidden: [] }, 'bridge', describe(dir, '新版桥'));
  const options = { folder: parent, data: change(first, 'skills') };
  fs.writeFileSync(join(dir, 'private.txt'), 'must not be copied');
  const site = await buildPages(parent, options);
  const html = fs.readFileSync(join(site, 'index.html'), 'utf8');
  const parsed = new JSDOM(html);
  const { catalog, models } = JSON.parse(parsed.window.document.getElementById('data').textContent);
  parsed.window.close();
  assert.equal(catalog.filter((p) => p.id === 'bridge').length, 1);
  assert(!catalog.some((p) => p.id === 'skills'));
  assert(!fs.existsSync(join(site, 'media/showcase/skills.mp4')));
  const bridge = catalog.find((p) => p.id === 'bridge');
  assert.equal(bridge.title, '新版桥');
  const model = models.find((m) => m.id === 'bridge');
  assert.match(model.version, /^release-/);
  assert.equal(model.animation, true);
  const custom = JSON.parse(fs.readFileSync(join(site, model.mediaBase, 'template.json'), 'utf8'));
  const studio = { ...custom, ...studioSource(model, model.props) };
  for (const [file, code] of Object.entries(animation)) assert.equal(studio['src/' + file], code);
  assert.equal(studio['src/Scenes.tsx'], scenesCode(data.shots));
  assert.equal(bridge.versions[0].posts[0].caption, '新版文案');
  assert.equal(bridge.versions[0].pictures.length, 1);
  for (const media of studioMedia(model)) assert(fs.existsSync(join(site, model.mediaBase, media)));
  assert(!fs.readdirSync(site, { recursive: true }).some((path) => path.endsWith('private.txt')));
  assert.throws(() => managedPaths({ entries: { bridge: describe(dir, '违规') } }), /清单无效/);
  fs.appendFileSync(join(dir, 'animation.json'), ' ');
  await assert.rejects(buildPages(parent, options), /摘要不符/);
  fs.writeFileSync(join(dir, 'animation.json'), JSON.stringify(animation));
  fs.appendFileSync(join(dir, 'project.json'), ' ');
  await assert.rejects(buildPages(parent, options), /摘要不符/);
});
