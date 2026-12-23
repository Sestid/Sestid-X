import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { JSDOM } from 'jsdom';
import { comparison } from '../src/comparison.ts';
import { join, write, ff, read, probe, json } from '../src/io.ts';

test('离线试听可切换同句、连播和单播，拒绝混用朗读稿', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'sestidx-audio-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const entries = ['Dylan', 'Sohee'].map((name, i) => {
    const folder = join(dir, name);
    const recording = join(folder, 'mix.wav');
    write(join(folder, 'narrator.json'), { speaker: name });
    write(join(folder, 'groups.json'), [{ text: 'A</script>B' }]);
    write(join(folder, 'alignment.json'), [
      { text: 'A</script>', startMs: 0, endMs: 300 },
      { text: 'B', startMs: 400 + i * 200, endMs: 950 },
    ]);
    ff([
      '-f',
      'lavfi',
      '-i',
      'sine=duration=1:sample_rate=48000:frequency=' + (440 + i * 100),
      recording,
    ]);
    return { voice: 'qwen:' + name, recording, seconds: 1 };
  });
  const out = comparison(dir, entries);
  assert.ok(Math.abs(Number(probe(join(out, 'all.mp3')).format.duration) - 2.5) < 0.05);
  assert.equal(json(join(out, 'report.json')).tracks[1].start, 1.5);
  const dom = new JSDOM(read(join(out, 'index.html')), { runScripts: 'outside-only' });
  t.after(() => dom.window.close());
  const doc = dom.window.document;
  const audio = doc.querySelector('audio')!;
  assert.ok(audio.src.startsWith('data:audio/mpeg;base64,'));
  let paused = true;
  Object.defineProperty(audio, 'paused', { get: () => paused });
  audio.play = async () => {
    paused = false;
  };
  audio.pause = () => {
    paused = true;
  };
  dom.window.eval(doc.querySelector('script')!.textContent!);
  const click = (selector: string) => doc.querySelector<HTMLElement>(selector)!.click();
  const tick = (time: number) => {
    audio.currentTime = time;
    audio.dispatchEvent(new dom.window.Event('timeupdate'));
  };
  click('#script button:last-child');
  click('#same');
  click('#next');
  assert.equal(doc.querySelector('#now')!.textContent, 'Sohee');
  assert.ok(Math.abs(audio.currentTime - 2.04) < 0.001);
  assert.equal(doc.querySelector('#script .active')!.textContent, 'B');
  click('#same');
  click('#list button');
  assert.equal(audio.currentTime, 0);
  tick(1.55);
  assert.equal(doc.querySelector('#now')!.textContent, 'Sohee');
  click('#auto');
  click('#prev');
  tick(1.1);
  assert.equal(paused, true);
  write(join(dir, 'Sohee', 'groups.json'), [{ text: '另一份稿' }]);
  assert.throws(() => comparison(dir, entries), /相同文案/);
});
