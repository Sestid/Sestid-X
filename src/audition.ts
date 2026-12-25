import fs from 'node:fs';
import { buildVoice } from './audio.ts';
import { brandAssets, narrationSeconds } from './brand.ts';
import { comparison } from './comparison.ts';
import { productionPlan, request, validate } from './contracts.ts';
import { resolveSignoff } from './fixed-signoff.ts';
import { base, copyTree, exists, fingerprint, hash, join, json, mkdir, root, write } from './io.ts';
import { speakers, direction } from './qwen.ts';
import { locked, resume } from './workflow.ts';
import { cloneName, listVoices } from './voices.ts';

export async function audition(
  id: string,
  opts: { emotions?: boolean; voice?: string; seed?: number; instruct?: string; as?: string },
) {
  const dir = base(id),
    work = join(dir, 'work');
  const req = request.parse(json(join(work, 'request.json')));
  if (req.id !== id) throw Error('任务 ID 不符');
  if (opts.emotions) {
    if (!req.emotionVoices || opts.voice || opts.instruct)
      throw Error('情绪试听需在请求中设定 emotionVoices，不能另选音色或语气');
    opts = { ...opts, voice: req.voice };
  }
  const emotionVoices = opts.emotions ? req.emotionVoices : undefined;
  const source = json(join(work, 'source.json'));
  const project = join(work, 'project');
  // Compare the natural readings. A single production take still fits the video.
  const batch = opts.voice === 'clone:all';
  const custom = !!opts.voice?.startsWith('clone:');
  if (custom && opts.instruct) throw Error('Base 按参考录音克隆，不能指定 instruct');
  const speechSec =
    opts.voice && !batch
      ? narrationSeconds(req.fixedSec, brandAssets(exists(project) ? project : undefined).frames)
      : undefined;
  const p = productionPlan(req, json(join(work, 'plan.json')));
  validate(req, source, p);
  const fixedSignoff = opts.emotions ? resolveSignoff(work, req, p) : undefined;
  const selection = batch
    ? listVoices().map((x) => cloneName(x.voice)!)
    : custom
      ? [cloneName(opts.voice!)!]
      : opts.voice
        ? speakers.filter(
            (x) => x.toLowerCase() === opts.voice?.replace(/^qwen:/i, '').toLowerCase(),
          )
        : speakers;
  if (batch && (opts.as || !selection.length))
    throw Error('批量克隆试听需要已有音色，不能指定 --as');
  if (!selection.length || (opts.as && selection.length !== 1))
    throw Error('请指定一个预设音色 ' + speakers.join(', '));
  const preset =
    id === 'pilot' && opts.voice && !custom ? json(join(root, 'examples/pilot-voices.json')) : {};
  if (opts.as && exists(base(opts.as))) throw Error('保留已有任务，请换用未占用的任务名');
  const entries = [];
  for (const name of selection) {
    const voice = (custom ? 'clone:' : 'qwen:') + name;
    const seed = opts.seed ?? req.qwenSeed ?? preset[name]?.seed ?? 42;
    const instruct = custom
      ? undefined
      : (opts.instruct ?? req.qwenInstruction ?? preset[name]?.instruct ?? direction);
    const key = hash(
      JSON.stringify([
        p.lines,
        speechSec,
        seed,
        instruct,
        ...(emotionVoices ? [emotionVoices, p.summaryId] : []),
        ...(fixedSignoff ? [fixedSignoff.files.map((file) => file.digest)] : []),
      ]),
    ).slice(0, 16);
    const revised = request.parse({
      ...req,
      id: opts.as ?? id,
      voice,
      emotionVoices,
      qwenSeed: seed,
      qwenInstruction: instruct,
    });
    const output = mkdir(join(dir, 'auditions', key, name));
    const timeline = buildVoice(output, join(dir, 'cache/audio'), p.lines, {
      voice,
      seed,
      instruct,
      fixedSec: speechSec,
      emotionVoices,
      summaryId: p.summaryId,
      fixedSignoff,
    });
    write(join(output, 'timeline.json'), timeline);
    write(join(output, 'request.json'), revised);
    const recording = join(output, 'mix.wav');
    entries.push({ voice, recording, seconds: timeline.totalFrames / 30 });
    if (opts.as) {
      const child = base(opts.as),
        dest = join(child, 'work');
      if (exists(child)) throw Error('保留已有任务，请换用未占用的任务名');
      if (exists(join(work, 'recordings')))
        throw Error('当前任务有外部录音，不能直接复制成 Qwen 版');
      return locked(opts.as, async () => {
        const before = fingerprint(work);
        copyTree(work, dest);
        if (before !== fingerprint(dest)) throw Error('工作区变更，请停止编辑后重试');
        write(join(dest, 'request.json'), revised);
        // Only the selected voice's synthesized takes belong in the derived project.
        const cache = mkdir(join(child, 'cache/audio/qwen'));
        for (const group of json(join(output, 'groups.json'))) {
          if (!/^[a-f0-9]{64}$/.test(group.key)) throw Error('音频键无效');
          for (const ext of ['.json', '.wav']) {
            const file = group.key + ext;
            fs.copyFileSync(join(dir, 'cache/audio/qwen', file), join(cache, file));
          }
        }
        return resume(revised.id);
      });
    }
  }
  if (entries.length > 1) {
    const output = comparison(join(dir, 'auditions'), entries);
    console.error('试听对比页 ' + join(output, 'index.html'));
  }
  return entries;
}
