import test from 'node:test';
import assert from 'node:assert/strict';
import { brandAssets, brandColor, narrationSeconds, withOutro } from '../src/brand.ts';
import { defaults, merge, rootCode, savedProps } from '../src/compose.ts';
import { request, editorial, validate } from '../src/contracts.ts';
import { extract } from '../src/ingest.ts';
import { join, json, root } from '../src/io.ts';

test('品牌片尾两种画幅均带音轨且时长一致，缓存重导不重复追加', () => {
  const b = brandAssets();
  assert.equal(b.files.length, 3);
  assert.ok(b.frames > 0);
  const voice = {
    totalFrames: 330,
    captions: [],
    timeline: [{ id: 'L01', from: 0, frames: 330, claimIds: [], text: '测试', visual: '星舰' }],
  };
  const result = withOutro(voice, b.frames);
  assert.equal(result.bodyFrames, 330);
  assert.equal(result.totalFrames, 330 + b.frames);
  assert.deepEqual(withOutro(result, b.frames), result);
  assert.equal(result.timeline[0].frames, 330);
  assert.equal(voice.totalFrames, 330);
  assert.throws(() => withOutro({ ...voice, totalFrames: 400 }, 152), /帧数不一致/);
});
test('严格限时为含片尾的成片时长，自动时长保留自然节奏', () => {
  assert.equal(narrationSeconds(undefined, 152), undefined);
  assert.equal(Math.round(narrationSeconds(15, 152)! * 30) + 152, 450);
  assert.equal(narrationSeconds(15, 0), 15);
  assert.throws(() => narrationSeconds(5, 152), /时长不足/);
});
test('字幕高亮词须来自原句，分画幅编辑后重新生成仍保留，封面没有高亮字段', () => {
  const req = request.parse(json(join(root, 'examples/request.json')));
  const p = editorial.parse(json(join(root, 'examples/plan.json')));
  const src = { id: 'S1', ...extract(req.text!) };
  const s = p.lines[0];
  s.highlights = [s.text.slice(0, 2), s.text.slice(-3, -1)];
  validate(req, src, p);
  const values = defaults(p, p.lines);
  const key = 'emphasis_' + s.id;
  assert.equal(values.Portrait[key], s.highlights.join('|'));
  assert.equal(values['Cover-9x16-A'][key], undefined);
  assert.equal(values['Cover-9x16-B'].accent, brandColor);
  const saved = savedProps(rootCode(values, 300, true));
  saved.Portrait[key] = '';
  saved.Landscape.highlightColor = '#FF8800';
  const reopened = merge(values, saved, defaults(p, p.lines));
  assert.equal(reopened.Portrait[key], '');
  assert.equal(reopened.Landscape.highlightColor, '#FF8800');
  assert.equal(reopened.Landscape[key], s.highlights.join('|'));
  s.highlights = ['未出现的词'];
  assert.throws(() => validate(req, src, p), /高亮词/);
});
