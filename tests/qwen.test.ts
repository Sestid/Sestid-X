import { signoffId } from '../src/signoff.ts';
import { voiceRuns } from '../src/emotions.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { planSpeech, semanticGroups, alignLines, speakers } from '../src/qwen.ts';
import { request } from '../src/contracts.ts';
import { voicePolicy, type Line } from '../src/audio.ts';
import { join, json, root } from '../src/io.ts';
const lines: Line[] = json(join(root, 'examples/pilot.json')).lines;
const makeWords = (s: string) =>
  Array.from(s.replace(/[^\p{L}]/gu, '')).map((text, i) => ({
    text,
    startMs: 100 + i * 250,
    endMs: 290 + i * 250,
  }));
const words = makeWords(lines.map((l) => l.speak || l.text).join(''));

test('九种音色均可通过短名与完整名选择，同稿配音分别缓存', () => {
  const parse = (voice: string) => request.parse({ id: 'sample', text: '你好', voice }).voice;
  const groups = speakers.map((name) => {
    const voice = 'qwen:' + name;
    assert.equal(parse(name.toLowerCase()), voice);
    assert.equal(parse(voice), voice);
    return planSpeech('a', 'b', lines, { voice, seed: 42 }).groups[0];
  });
  assert.equal(groups.length, 9);
  assert.equal(new Set(groups.map((g) => g.key)).size, 9);
  assert.equal(new Set(groups.map((g) => g.text)).size, 1);
  assert.throws(() => parse('qwen:unknown'));
});

test('首句跨镜头连读，四个镜头只合成一次', () => {
  const g = semanticGroups(lines);
  assert.equal(g.length, 1);
  assert.equal(
    g
      .flat()
      .map((l) => l.text)
      .join(''),
    lines.map((l) => l.text).join(''),
  );
  const script = planSpeech('a', 'b', lines, { voice: 'qwen:Uncle_Fu' });
  assert.match(script.groups[0].text, /小行星绕一圈，快了半个多小时/);
  assert.equal(semanticGroups([...lines, ...lines]).length, 2);
});
test('音色、指令和种子各自使音频缓存失效，修改画面无需重录', () => {
  const options = { voice: 'qwen:Dylan' };
  const key = (extra: object = {}, input = lines) =>
    planSpeech('a', 'b', input, { ...options, ...extra }).groups[0].key;
  assert.equal(
    key(),
    key(
      {},
      lines.map((l) => ({ ...l, headline: '改标题' })),
    ),
  );
  for (const change of [{ seed: 0 }, { instruct: '低声说' }, { voice: 'qwen:Serena' }])
    assert.notEqual(key(), key(change));
  assert.throws(() => key({ voice: 'qwen:unknown' }));
  assert.equal(voicePolicy(false, options.voice).mode, 'qwen-local');
  assert.equal(voicePolicy(true, options.voice).mode, 'external');
});
test('长句拆成短字幕，跨镜头处按真实发音切换，保留全稿', () => {
  const a = alignLines(lines, words, 450);
  assert.equal(a.timeline.length, 4);
  assert.equal(a.captions.length, 5);
  assert.equal(a.captions.map((c) => c.text).join(''), lines.map((l) => l.text).join(''));
  assert.equal(a.timeline[1].from, Math.floor(words.find((w) => w.text === '快')!.startMs * 0.03));
  assert.equal(
    a.timeline.reduce((acc, c) => acc + c.frames, 0),
    450,
  );
  assert.ok(a.captions.every((c, i) => !i || c.startMs >= a.captions[i - 1].endMs));
  assert.throws(() => alignLines(lines, words.slice(1), 450));
  assert.throws(() => alignLines(lines, words, 15));
});
test('数字读法按中文发音对齐，显示仍保留数字', () => {
  const a = alignLines(
    [{ ...lines[0], text: '33 分 15 秒', speak: '三十三分十五秒。' }],
    makeWords('三十三分十五秒'),
    90,
  );
  assert.equal(a.captions[0].text, '33 分 15 秒');
  assert.equal(a.captions[0].endMs, 1905);
});

test('多情绪只允许克隆任务显式启用，保持单音色和旧版缓存', () => {
  const data = { id: 'voice-test', text: '示例', voice: 'clone:host' };
  const parse = (emotionVoices: unknown, voice = data.voice) =>
    request.parse({ ...data, voice, emotionVoices });
  assert.equal(request.parse(data).emotionVoices, undefined);
  assert.deepEqual(parse({ curious: 'test-q' }).emotionVoices, { curious: 'test-q' });
  for (const bad of [
    {},
    { wrong: 'id' },
    { curious: '../id' },
    { epic: 'all' },
    { epic: 'clone:id' },
  ])
    assert.throws(() => parse(bad));
  assert.throws(() => parse({ curious: 'id' }, 'Dylan'));
  const old = planSpeech('', '', lines, { voice: 'qwen:Uncle_Fu' });
  const marked = planSpeech(
    '',
    '',
    lines.map((l) => ({ ...l, emotion: 'tense' })),
    { voice: 'qwen:Uncle_Fu' },
  );
  assert.deepEqual(marked.groups, old.groups);
});

test('跨两条字幕的疑问句采用同一情绪，未映射时回主音色，结尾单独处理', () => {
  const story: Line[] = [
    '你有没有想过，',
    '为什么会这样？',
    '接着看。',
    '等等。',
    '结论。',
    '我们下期见。',
  ].map((text, i) => ({ id: i === 5 ? signoffId : String(i), text, claimIds: [], visual: '' }));
  story[3].emotion = 'tense';
  const ids = () =>
    voiceRuns(
      story,
      'host',
      { curious: 'question', tense: 'risk', thoughtful: 'summary', warm: 'outro' },
      '4',
    ).map((run) => [run.id, run.lines.map((l) => l.id)]);
  assert.deepEqual(ids(), [
    ['question', ['0', '1']],
    ['host', ['2']],
    ['risk', ['3']],
    ['summary', ['4']],
    ['outro', [signoffId]],
  ]);
  assert.equal(voiceRuns(story, 'host', { warm: 'host' }).length, 1);
  story[1].emotion = 'warm';
  assert.throws(ids, /完整句首/);
});

test('按完整句意自动选用八种表达，显式标注优先于问句', () => {
  const rows = [
    ['curious', '听见了吗？'],
    ['surprised', '没想到，灯亮了。'],
    ['natural', '先看看控制台。'],
    ['professional', '距离还有 50 米。'],
    ['tense', '倒计时开始了。'],
    ['epic', '这是新的里程碑。'],
    ['warm', '谢谢你一直陪在这里！'],
    ['thoughtful', '我们又学到了什么？'],
  ];
  const story: Line[] = rows.map(([id, text]) => ({
    id,
    text,
    claimIds: [],
    visual: '',
  }));
  const ids = rows.map(([id]) => id);
  const map = Object.fromEntries(ids.map((id) => [id, id]));
  const tones = () => voiceRuns(story, 'host', map, 'thoughtful').map((run) => run.id);
  assert.deepEqual(tones(), ids);
  story[0].emotion = 'tense';
  assert.equal(tones()[0], 'tense');
});
