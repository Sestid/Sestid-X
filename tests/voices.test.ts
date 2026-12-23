import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { addVoice, archiveVoice, listVoices, reference } from '../src/voices.ts';
import { voicePolicy } from '../src/audio.ts';
import { request } from '../src/contracts.ts';
import { ff, join, json, write } from '../src/io.ts';

test('本地音色选择、路径约束和外部录音优先级', () => {
  const parse = (voice: string) => request.parse({ id: 'test', text: '测试', voice }).voice;
  assert.equal(parse('clone:Me-1'), 'clone:me-1');
  for (const s of [
    'clone:',
    'clone:../a',
    'clone:all',
    'clone:foo/bar',
    'clone:foo bar',
    'clone:__proto__',
  ])
    assert.throws(() => parse(s));
  assert.equal(voicePolicy(false, 'clone:me-1').mode, 'qwen-local');
  assert.match(voicePolicy(false, 'clone:me-1').notice, /Base 克隆 me-1/);
  assert.equal(voicePolicy(true, 'clone:me-1').mode, 'external');
});
test('音色库导入、归档、恢复、重复注册、录音和文稿损坏检查', (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sestid-voice-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lib = join(dir, 'voices'),
    file = join(dir, 'sine.wav');
  const input = { id: 'test', label: '测试', file, text: '测试文案', from: 0.1, to: 3.8 };
  ff(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', file]);
  const r = addVoice(input, lib);
  assert.ok(r.seconds > 3.6 && r.seconds <= 3.71);
  assert.ok(!JSON.stringify(listVoices(lib)).includes('测试文案'));
  assert.throws(() => addVoice(input, lib), /占用/);
  assert.throws(() => addVoice({ ...input, id: '../other' }, lib));
  archiveVoice('clone:test', false, lib);
  assert.deepEqual(listVoices(lib), []);
  assert.throws(() => reference('test', lib), /找不到/);
  assert.throws(() => addVoice(input, lib), /占用/);
  archiveVoice('clone:test', true, lib);
  assert.deepEqual(reference('test', lib), r);
  const meta = join(lib, 'test/profile.json'),
    p = json(meta);
  write(meta, { ...p, text: '改动' });
  assert.throws(() => reference('test', lib), /校验失败/);
  write(meta, p);
  fs.appendFileSync(join(lib, 'test/reference.wav'), 'damage');
  assert.equal(listVoices(lib)[0].ready, false);
  assert.throws(() => reference('test', lib), /校验失败/);
  assert.throws(() => addVoice({ ...input, id: 'other', to: 10 }, lib), /越界/);
  ff(['-f', 'lavfi', '-i', 'anullsrc=d=4', file]);
  assert.throws(() => addVoice({ ...input, id: 'other' }, lib), /静音/);
});
