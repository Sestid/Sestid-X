import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync as readBytes } from 'node:fs';
import { tmpdir } from 'node:os';
import { JSDOM } from 'jsdom';
import { join, read, json, root, write, ff, exec } from '../src/io.ts';
import { request, editorial } from '../src/contracts.ts';
import {
  catalog,
  soundFile,
  soundSummary,
  styleFor,
  designSound,
  validateSettings,
  audioLevels,
  library,
  exportStems,
} from '../src/sound.ts';
import { libraryPage, addSound } from '../src/library.ts';
import { merge, rootCode, savedProps, targets } from '../src/compose.ts';
import { musicGain } from '../templates/remotion/src/soundGain.ts';

const pilot = () => editorial.parse(json(join(root, 'examples/pilot.json')));
function fixture() {
  const p = pilot();
  const timeline = p.lines.map((line, i) => ({
    ...line,
    from: [0, 74, 120, 192][i],
    frames: [74, 46, 72, 101][i],
  }));
  const captions = [
    { text: '撞了这一下', startMs: 400, endMs: 2500, timestampMs: null, confidence: null },
  ];
  return { p, audio: { timeline, captions, totalFrames: 445 } };
}
test('本地库素材、主题匹配、撞击落点、压低和片尾淡出', () => {
  const counts = soundSummary();
  assert.ok(counts.music >= 30 && counts.effect >= 60 && counts.ambient >= 10 && counts.brand >= 5);
  const { p, audio } = fixture();
  assert.equal(styleFor(p), 'epic');
  for (const [title, style] of Object.entries({
    突发: 'news',
    机器人: 'future',
    商业: 'documentary',
    趣味: 'light',
    谜团: 'mystery',
  }))
    assert.equal(styleFor({ title, kicker: '', theme: 'diagram', lines: [] }), style);
  const plan = designSound(p, audio);
  assert.equal(plan.bodyFrames, 293);
  assert.equal(plan.cues[0].frame, 32);
  assert.ok(plan.cues[0].id.startsWith('hit-'));
  assert.deepEqual(plan, designSound(p, audio));
  const at = (frame: number) => musicGain(frame, 293, plan.duck, 1, 0.5);
  assert.ok(at(9) < 1 && at(9) > 0.5);
  assert.equal(at(13), 0.5);
  assert.equal(at(87), 1);
  assert.ok(at(279) < 1);
  assert.equal(at(292), 0);
  assert.equal(at(293), 0);
});
test('配乐和音效增强，旁白期间仍避让，手动静音优先', () => {
  const { p, audio } = fixture();
  const { controls: mix, duck, bodyFrames } = designSound(p, audio);
  const at = (frame: number) =>
    musicGain(frame, bodyFrames, duck, mix.musicVolume, mix.duckingStrength);
  assert.equal(mix.voiceVolume, 0.92);
  assert.equal(mix.sfxVolume, 0.48);
  assert.equal(at(87), 0.7);
  assert.equal(at(13), 0.42);
  assert.equal(at(bodyFrames - 1), 0);
  assert.equal(mix.outroVolume, 0.95);
  const sample = request.parse(json(join(root, 'examples/pilot-request.json')));
  const pilotMix = designSound(p, audio, sample.sound).controls;
  assert.equal(pilotMix.musicVolume, mix.musicVolume);
  assert.equal(pilotMix.sfxVolume, mix.sfxVolume);
  const custom = { voiceVolume: 0, musicVolume: 0, sfxVolume: 0, duckingStrength: 0 };
  assert.deepEqual(designSound(p, audio, custom).controls, { ...mix, ...custom });
});
test('重建时保留各画幅在 Studio 调过的音量，显式请求冲突仍提示', () => {
  const { p, audio } = fixture();
  const old = { voiceVolume: 0.98, musicVolume: 0.41, sfxVolume: 0.24 };
  const before = { Portrait: old, Landscape: old };
  const saved = {
    Portrait: { ...old, voiceVolume: 0.89, musicVolume: 0.34 },
    Landscape: { ...old, sfxVolume: 0 },
  };
  const mix = designSound(p, audio);
  const next = { Portrait: { ...mix.controls }, Landscape: { ...mix.controls } };
  const merged = merge(before, saved, next, mix.defaultVolumes);
  assert.deepEqual(merged.Portrait, { ...mix.controls, voiceVolume: 0.89, musicVolume: 0.34 });
  assert.deepEqual(merged.Landscape, { ...mix.controls, sfxVolume: 0 });
  const explicit = designSound(p, audio, { musicVolume: 0.7 });
  assert.throws(
    () => merge(before, saved, next, explicit.defaultVolumes),
    /EDIT_CONFLICT.*musicVolume/,
  );
});
test('指定音效和关闭开关，拒绝错误 ID、音量、无效的 Studio 表达式', () => {
  const { p, audio } = fixture();
  p.lines[0].soundCue = 'brand-01';
  p.lines[1].soundCue = 'none';
  const result = designSound(p, audio, { track: 'epic-03', sfxEnabled: false });
  assert.equal(result.cues[0].id, 'brand-01');
  assert.ok(!result.cues.find((x) => x.shot === p.lines[1].id));
  assert.equal(result.controls.sfxEnabled, false);
  assert.equal(result.controls.musicEnabled, true);
  const off = designSound(p, audio, { style: 'off' }).controls;
  assert.ok(!off.musicEnabled && !off.sfxEnabled && off.outroVolume > 0);
  assert.throws(() => designSound(p, audio, { track: 'bogus' }));
  assert.throws(() => validateSettings(result.controls, ['epic-01']));
  assert.throws(() => request.parse({ id: 'a', text: 'text', sound: { musicVolume: 1.1 } }));
  const registry = Object.fromEntries(
    targets.map((id) => [id, id.startsWith('Cover') ? { title: 'a' } : result.controls]),
  );
  const code = rootCode(registry, 445, true).replace(
    '"musicTrack": "epic-03"',
    "musicTrack: 'epic-01' as const",
  );
  const props = savedProps(code);
  assert.equal(props.Portrait.musicTrack, 'epic-01');
  assert.equal(props.Landscape.musicTrack, 'epic-03');
  assert.throws(
    () => savedProps(code.replace("'epic-01' as const", 'getTrack() as const')),
    /无法安全读取/,
  );
});
test('导入和试听，拒绝缺少授权、静音、重复和文件损坏', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sestidx-sound-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  write(join(dir, 'catalog.json'), []);
  const item = {
    id: 'example',
    kind: 'effect',
    group: 'notice',
    file: join(library, 'notice-07.wav'),
    title: '测试</script>',
    source: 'local',
    rights: 'test',
  };
  assert.throws(() => addSound({ ...item, rights: '' }, dir));
  const silent = join(dir, 'silent.wav');
  ff(['-f', 'lavfi', '-i', 'anullsrc=r=48000', '-t', '1', silent]);
  assert.equal(audioLevels(silent).truePeakDbTP, null);
  assert.throws(() => addSound({ ...item, file: silent }, dir), /静音/);
  const row = addSound(item, dir);
  assert.equal(catalog(dir).length, 1);
  assert.throws(() => addSound(item, dir), /重复/);
  assert.throws(() => addSound({ ...item, id: 'duplicate' }, dir), /已存在/);
  const page = read(libraryPage(dir));
  assert.ok(!page.includes(item.title));
  write(soundFile(row, dir), 'bad');
  assert.throws(() => libraryPage(dir), /校验失败/);
  assert.throws(() => addSound({ ...item, id: 'another' }, dir), /校验失败/);
  assert.equal(catalog(dir).length, 1);
});
test('离线素材页按类型、分类和搜索筛选，连播只用本地文件', (t) => {
  const dom = new JSDOM(read(join(library, 'index.html')), { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const audio = doc.querySelector('audio')!;
  audio.play = async () => {};
  dom.window.eval(doc.querySelector('script')!.textContent!);
  const click = (q: string) => doc.querySelector<HTMLElement>(q)!.click();
  const change = (q: string, value: string, event: string) => {
    const input = doc.querySelector<HTMLInputElement>(q)!;
    input.value = value;
    input.dispatchEvent(new dom.window.Event(event));
  };
  change('#group', 'epic', 'change');
  assert.ok(doc.querySelectorAll('main button').length >= 5);
  click('#auto');
  click('main button:first-child');
  const first = audio.src;
  assert.match(first, /epic-.*\.mp3$/);
  audio.dispatchEvent(new dom.window.Event('ended'));
  assert.notEqual(audio.src, first);
  click('nav [data-kind="effect"]');
  change('#search', 'notice-07', 'input');
  click('main button[data-id="notice-07"]');
  assert.equal(audio.src, 'notice-07.wav');
});
test('多次循环保持 MP3 包时长，关停音效和人声时对应分轨静音', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sestidx-mix-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { p, audio } = fixture();
  const settings = designSound(p, audio, {
    track: 'epic-01',
    sfxEnabled: false,
    voiceVolume: 0,
    musicVolume: 1,
    duckingStrength: 0,
  }).controls;
  const path = join(library, 'epic-01.mp3');
  write(join(dir, 'src/film.json'), { sound: { tracks: ['epic-01'], duck: [] }, bodyFrames: 905 });
  write(join(dir, 'public/sound/epic-01.mp3'), readBytes(path));
  const sample = readBytes(join(library, 'notice-07.wav'));
  write(join(dir, 'public/mix.wav'), sample);
  write(join(dir, 'public/sound/effects.wav'), sample);
  exportStems(dir, join(dir, 'stems'), settings, path);
  const pcm = (name: string) => ff(['-i', join(dir, 'stems', name + '.wav'), '-f', 's16le', '-']);
  assert.ok(!pcm('voice').some(Boolean) && !pcm('effects').some(Boolean));
  const music = pcm('music');
  const span = (n: number) => music.subarray(4 * (n + 24000), 4 * (n + 48000));
  assert.ok(span(0).some(Boolean));
  // Read the actual packet timestamps. AAC/MP3 duration metadata can omit padding.
  const { packets, streams } = JSON.parse(
    exec('ffprobe', [
      '-v',
      'error',
      '-select_streams',
      'a:0',
      '-show_entries',
      'packet=pts_time,duration_time:stream=start_time',
      '-of',
      'json',
      path,
    ]).toString(),
  );
  const last = packets.at(-1);
  const period = Math.round(
    (Number(last.pts_time) + Number(last.duration_time) - Number(streams[0].start_time)) * 48000,
  );
  assert.ok(period > 48000);
  for (const cycle of [1, 2]) assert.ok(span(0).equals(span(period * cycle)), 'MP3 cycle ' + cycle);
});
