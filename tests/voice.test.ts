import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, mkdir, ff, json, write, files, read, exists } from '../src/io.ts';
import { buildVoice, voicePolicy } from '../src/audio.ts';
import { dub, checkDubbing } from '../src/azure.ts';

function fixture(t: TestContext) {
  const work = fs.mkdtempSync(join(tmpdir(), '测试 sestidx-'));
  t.after(() => fs.rmSync(work, { force: true, recursive: true }));
  const cache = join(work, 'cache');
  const lines = ['语气 & <停顿>', '第二句。'].map((text, i) => ({
    text,
    id: 'L0' + (i + 1),
    visual: '图',
    claimIds: ['C1'],
  }));
  const opts = {
    region: 'eastasia',
    key: 'mock-only',
    rate: 0,
    voice: 'zh-CN-XiaoxiaoNeural',
    limit: 2000,
    approved: true,
  };
  const wav = ff(['-f', 'lavfi', '-i', 'sine=duration=0.5:sample_rate=48000', '-f', 'wav', '-']);
  return { work, cache, lines, opts, wav };
}
test('缺一段录音即停止，不调用系统音色；导入 WAV 后按样本数对齐', (t) => {
  const { work, cache, lines, wav } = fixture(t);
  const recordings = mkdir(join(work, 'recordings'));
  write(join(recordings, 'L01.wav'), wav);
  assert.throws(() => buildVoice(join(work, 'audio'), cache, lines, { recordings }), /L02.wav/);
  write(join(recordings, 'L02.wav'), wav);
  const out = buildVoice(join(work, 'audio'), cache, lines, { recordings });
  assert.deepEqual(
    out.captions.map((c) => [c.startMs, c.endMs]),
    [
      [100, 600],
      [750, 1250],
    ],
  );
  assert.equal(out.totalFrames, 51);
  assert.equal(voicePolicy(false).mode, 'local-preview');
  assert.equal(voicePolicy(true).mode, 'external');
});
test('云语音无许可、缺凭据和超限均零请求，失败后不重复未知扣费', async (t) => {
  const { work, cache, lines, opts } = fixture(t);
  let count = 0;
  const fail = async () => {
    count++;
    throw Error('secret-response');
  };
  const go = (o: typeof opts) => dub(work, cache, lines, o, fail);
  assert.equal((await go({ ...opts, approved: false })).requests, 2);
  await assert.rejects(go({ ...opts, key: '' }), /SPEECH_KEY/);
  await assert.rejects(go({ ...opts, limit: 1 }), /超出/);
  assert.equal(count, 0);
  await assert.rejects(go(opts), /禁止自动重试/);
  await assert.rejects(go(opts), /状态未知/);
  assert.equal(count, 1);
  assert.ok(!exists(join(work, 'recordings')));
  assert.doesNotMatch(read(join(cache, files(cache)[0])), /secret-response|mock-only/);
});
test('模拟语音响应，验 SSML 转义、缓存、落盘和单句失效', async (t) => {
  const { work, cache, lines, opts, wav } = fixture(t);
  const sent: string[] = [];
  const fake: typeof fetch = async (url, init) => {
    assert.match(String(url), /^https:\/\/eastasia\.tts\.speech\.microsoft\.com\//);
    sent.push(String(init?.body));
    return new Response(new Uint8Array(wav));
  };
  const go = () => dub(work, cache, lines, opts, fake);
  await go();
  assert.match(sent[0], /&amp; &lt;停顿&gt;/);
  const dir = join(work, 'recordings');
  checkDubbing(dir, lines);
  assert.equal(json(join(dir, 'azure.json')).actualCost, null);
  assert.equal((await go()).requests, 0);
  lines[1].text = '重新录制。';
  assert.throws(() => checkDubbing(dir, lines), /不匹配/);
  assert.equal((await go()).requests, 1);
  checkDubbing(dir, lines);
  assert.equal(sent.length, 3);
});
