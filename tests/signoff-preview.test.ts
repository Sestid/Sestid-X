import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { template } from '../src/brand.ts';
import { editorial, productionPlan } from '../src/contracts.ts';
import { resolveSignoff, signoffVideos } from '../src/fixed-signoff.ts';
import { digest, join, json, mkdir, probe, root, write } from '../src/io.ts';
import { signoffSpeech } from '../src/signoff.ts';

test('情绪试听与成片使用工程自己的固定口播，旧工程、逐字稿和外部录音保持原样', (t) => {
  const work = fs.mkdtempSync(join(tmpdir(), 'signoff-preview-'));
  t.after(() => fs.rmSync(work, { recursive: true, force: true }));
  const project = join(work, 'project');
  write(join(project, 'src/film.json'), { timeline: [] });
  const req = { mode: 'rewrite' } as const;
  const draft = editorial.parse(json(join(root, 'examples/plan.json')));
  draft.summaryId = draft.lines.at(-1)!.id;
  draft.hooks.forEach((hook, i) => (hook.type = String(i)));
  draft.hooks[0].text = draft.lines[0].text;
  const plan = productionPlan(req, draft);
  assert.equal(resolveSignoff(work, req, plan), undefined);

  const dir = mkdir(join(project, 'public/brand'));
  const hashes: Record<string, string> = {};
  for (const name of signoffVideos) {
    const path = join(dir, name);
    fs.copyFileSync(join(template, 'public/brand', name.replace('signoff-', 'end-')), path);
    hashes[name] = digest(path);
  }
  const frames = Number(probe(join(dir, signoffVideos[0])).streams[0].nb_frames);
  const speechMs = (frames * 1000) / 30 - 100;
  const words = [...signoffSpeech.replace(/[^\p{L}\p{N}]/gu, '')].map((text, i, arr) => ({
    text,
    startMs: Math.floor((i * speechMs) / arr.length),
    endMs: Math.floor(((i + 1) * speechMs) / arr.length),
  }));
  write(join(dir, 'signoff.json'), { hashes, speech: signoffSpeech, words, frames });
  const clip = resolveSignoff(work, req, plan);
  assert.equal(clip?.video, join(dir, signoffVideos[0]));
  assert.deepEqual(
    clip?.files.map((file) => file.digest),
    [...Object.values(hashes), digest(join(dir, 'signoff.json'))],
  );
  fs.unlinkSync(join(dir, signoffVideos[1]));
  assert.throws(() => resolveSignoff(work, req, plan), /固定品牌视频缺失/);
  assert.equal(resolveSignoff(work, { mode: 'verbatim' }, plan), undefined);
  assert.equal(resolveSignoff(work, req, { lines: plan.lines }), undefined);
  assert.equal(resolveSignoff(work, req, draft), undefined);
  mkdir(join(work, 'recordings'));
  assert.equal(resolveSignoff(work, req, plan), undefined);
});
