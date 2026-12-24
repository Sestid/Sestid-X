import test from 'node:test';
import assert from 'node:assert/strict';
import { editorial, productionPlan, request, validate } from '../src/contracts.ts';
import { extract } from '../src/ingest.ts';
import { profile, parseProfile } from '../src/profile.ts';
import { openingEndMs, signoffId, signoffSpeech, signoffText } from '../src/signoff.ts';
import { alignLines, semanticGroups } from '../src/qwen.ts';
import { designSound } from '../src/sound.ts';
import { join, json, root } from '../src/io.ts';

const req = request.parse(json(join(root, 'examples/request.json')));
const source = { id: 'S1', ...extract(req.text!) };
const input = () => editorial.parse(json(join(root, 'examples/plan.json')));
function story() {
  const p = input();
  p.summaryId = p.lines.at(-1)!.id;
  p.hooks.forEach((h, i) => {
    h.type = ['悬念式', '探索式', '数字对照式'][i];
  });
  p.lines[0].text = p.lines[0].speak = p.hooks[0].text = '撞一下，轨道会变吗？';
  return p;
}
test('新改写稿追加一次品牌口播，保留总结画面并禁用落点音效', () => {
  const input = story();
  const p = productionPlan(req, input);
  validate(req, source, p);
  const last = p.lines.at(-1)!;
  assert.equal(last.id, signoffId);
  assert.equal(last.text, '我是' + profile.host + '，' + profile.motto + profile.goodbye);
  assert.equal(last.speak, '我是' + profile.pronunciation + '，' + profile.motto + profile.goodbye);
  const defaults = parseProfile({});
  assert.equal(
    '我是' + defaults.host + '，' + defaults.motto + defaults.goodbye,
    '我是Sestid，与你一起探索未知，发现未来，我们下期见。',
  );
  assert.equal(
    '我是' + defaults.pronunciation + '，' + defaults.motto + defaults.goodbye,
    '我是赛斯蒂，与你一起探索未知，发现未来，我们下期见。',
  );
  const archived = structuredClone(p);
  archived.lines.at(-1)!.speak = last.speak.replace('赛斯蒂', '赛思迪');
  assert.deepEqual(productionPlan(req, archived), p);
  assert.equal(last.headline, p.lines.at(-2)!.headline);
  assert.equal(last.media, undefined);
  assert.deepEqual(productionPlan(req, JSON.parse(JSON.stringify(p))), p);
  assert.equal(p.lines.length, input.lines.length + 1);
  assert.equal(semanticGroups(p.lines).flat().at(-1)!.speak, signoffSpeech);
  const timeline = p.lines.map((l, i) => ({ ...l, from: i * 90, frames: 90 }));
  const sound = designSound(p, { timeline, captions: [], totalFrames: timeline.length * 90 });
  assert.ok(!sound.cues.some((c) => c.shot === signoffId));
});
test('旧稿和逐字稿不追加，传统寒暄、重复开场类型、缺总结和双署名会被发现', () => {
  const old = input();
  assert.deepEqual(productionPlan(req, old), old);
  const locked = story();
  assert.deepEqual(productionPlan({ mode: 'verbatim' }, locked), locked);
  const intro = story();
  intro.lines[0].text = intro.hooks[0].text = '大家好，我是Sestid。';
  assert.throws(() => productionPlan(req, intro), /问候/);
  const same = story();
  same.hooks[1].type = same.hooks[0].type;
  assert.throws(() => productionPlan(req, same), /三种/);
  assert.throws(() => productionPlan(req, { ...story(), summaryId: 'L01' }), /观点总结/);
  const duplicate = story();
  duplicate.lines.at(-1)!.text = signoffText;
  assert.throws(() => productionPlan(req, duplicate), /署名/);
});
test('一段品牌口播按中文发音对齐三条字幕，开场按完整字幕计时', () => {
  const last = productionPlan(req, story()).lines.at(-1)!;
  const spoken = (s: string) => [...s.replace(/[^\p{L}\p{N}]/gu, '')];
  const words = spoken(signoffSpeech).map((text, i) => ({
    text,
    startMs: 100 + i * 180,
    endMs: 240 + i * 180,
  }));
  const result = alignLines([last], words, Math.ceil(words.length * 6 + 12));
  assert.deepEqual(
    result.captions.map((c) => c.text),
    ['我是' + profile.host + '，', profile.motto, profile.goodbye],
  );
  assert.equal(result.timeline.length, 1);
  assert.equal(
    result.captions[1].startMs,
    words[spoken('我是' + profile.pronunciation).length].startMs - 35,
  );
  const caps = [
    { text: '同一路线，', endMs: 1050 },
    { text: '少走了多少？', endMs: 3150 },
  ];
  assert.equal(openingEndMs('同一路线，少走了多少？', caps), 3150);
  assert.throws(() => openingEndMs('其他开场', caps), /定位/);
});
