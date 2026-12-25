import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { buildVoice } from '../src/audio.ts';
import { withOutro } from '../src/brand.ts';
import { loadSignoff, signoffDir, signoffVideos } from '../src/fixed-signoff.ts';
import { signoffId, signoffSpeech, signoffText } from '../src/signoff.ts';
import { digest, ff, join, json, mkdir, write } from '../src/io.ts';

test('固定品牌视频从总结后独占末镜，三段字幕共用人声轴，限时和重导只计算一次', (t) => {
  const tmp = fs.mkdtempSync(join(tmpdir(), 'fixed-host-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = mkdir(join(tmp, 'public/brand'));
  write(join(tmp, 'src/film.json'), { timeline: [] });
  assert.equal(signoffDir(tmp), undefined);
  const hashes: Record<string, string> = {};
  for (const [i, name] of signoffVideos.entries()) {
    ff([
      '-f',
      'lavfi',
      '-i',
      'color=s=' + (i ? '1920x1080' : '1080x1920') + ':r=30:d=2',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=660:sample_rate=48000:duration=2',
      '-c:v',
      'libx264',
      '-preset',
      'ultrafast',
      '-c:a',
      'aac',
      join(dir, name),
    ]);
    hashes[name] = digest(join(dir, name));
  }
  const words = [...signoffSpeech.replace(/[^\p{L}\p{N}]/gu, '')].map((text, i, arr) => ({
    text,
    startMs: Math.floor((i * 1800) / arr.length),
    endMs: Math.floor(((i + 1) * 1800) / arr.length),
  }));
  write(join(dir, 'signoff.json'), { hashes, speech: signoffSpeech, words, frames: 60 });
  assert.equal(signoffDir(tmp), dir);
  const fixedSignoff = loadSignoff(dir);
  const recordings = mkdir(join(tmp, 'takes'));
  ff(['-f', 'lavfi', '-i', 'sine=duration=1', join(recordings, 'A.wav')]);
  const body = { text: '结论。', id: 'A', visual: '总结', claimIds: [] };
  const host = { ...body, id: signoffId, text: signoffText, speak: signoffSpeech };
  const opts = { recordings, fixedSignoff, fixedSec: 4 };
  const ad = join(tmp, 'audio'),
    cache = join(tmp, 'cache');
  const audio = buildVoice(ad, cache, [body, host], opts);
  assert.equal(audio.totalFrames, 120);
  assert.deepEqual(
    audio.timeline.map((s) => [s.from, s.frames]),
    [
      [0, 60],
      [60, 60],
    ],
  );
  assert.equal(audio.timeline[1].fixedSignoff, true);
  assert.equal(audio.captions.length, 4);
  assert.equal(
    audio.captions
      .slice(1)
      .map((c) => c.text)
      .join(''),
    signoffText,
  );
  assert.equal(audio.captions[1].startMs, 2000);
  assert.ok(audio.captions.at(-1)!.endMs <= 4000);
  assert.equal(json(join(ad, 'receipts.json')).length, 2);
  const mix = ff(['-i', join(ad, 'mix.wav'), '-f', 's16le', '-']);
  assert.equal(mix.length, 120 * 3200);
  assert.ok(mix.subarray(60 * 3200).some((x) => x));
  assert.equal(withOutro(withOutro(audio, 152), 152).totalFrames, 272);
  assert.throws(() => buildVoice(ad, cache, [body, host, host], opts), /唯一/);
  assert.throws(() => buildVoice(ad, cache, [body, host], { ...opts, fixedSec: 2 }), /不足/);
  fs.appendFileSync(join(dir, signoffVideos[0]), 'changed');
  assert.throws(() => loadSignoff(dir), /变更/);
});
