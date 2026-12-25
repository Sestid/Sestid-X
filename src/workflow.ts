import fs from 'node:fs';
import { brandAssets, narrationSeconds, withOutro } from './brand.ts';
import { loadSignoff, signoffDir } from './fixed-signoff.ts';
import { openingEndMs, signoffId } from './signoff.ts';

import {
  base,
  copyTree,
  digest,
  exists,
  files,
  fingerprint,
  hash,
  join,
  json,
  mkdir,
  projectsRoot,
  read,
  safe,
  write,
} from './io.ts';
import {
  productionPlan,
  request,
  validate,
  type Request,
  type Plan,
  type Source,
} from './contracts.ts';
import { buildVoice, voicePolicy } from './audio.ts';
import { qwenVoice, direction, cloneVersion, planSpeech } from './qwen.ts';
import { cloneName } from './voices.ts';
import { checkDubbing } from './azure.ts';
import { publicURL } from './ingest.ts';
import { indexWechat, projectArticle } from './wechat.ts';
import { writeArticleFiles } from './article-files.ts';
import { compose, savedProps, targets } from './compose.ts';
import { requestedTargets, social, qa, inspectMedia } from './delivery.ts';
import { designSound, exportStems, validateSettings, audioLevels } from './sound.ts';
import { output, render, type ReportRender } from './render.ts';
import { selected, assetName, type Asset } from './media.ts';

const sum = (v: unknown) => hash(JSON.stringify(v));
const when = () => new Date().toISOString();
const recordingHash = (work: string) =>
  exists(join(work, 'recordings')) ? fingerprint(join(work, 'recordings')) : null;
export function status(id: string) {
  const dir = base(id),
    file = join(dir, 'manifest.json');
  const m = exists(file) ? json(file) : { id };
  const work = join(dir, 'work'),
    project = join(work, 'project');
  if (m.revision) {
    m.dirty =
      !exists(project) ||
      fingerprint(project) !== m.projectDigest ||
      recordingHash(work) !== (m.recordingDigest ?? null) ||
      ['request', 'source', 'plan'].some(
        (k) =>
          !exists(join(work, k + '.json')) || digest(join(work, k + '.json')) !== m.inputs?.[k],
      );
    if (m.dirty && m.state === 'done') m.state = 'stale';
    const revision = join(dir, 'revisions', m.revision);
    const report = join(revision, '10-qa/delivery.json');
    if (!exists(report)) m.missing = ['10-qa/delivery.json'];
    else
      m.missing = json(report)
        .artifacts.filter((a: { path: string; digest: string }) => {
          const path = join(revision, a.path);
          return !exists(path) || digest(path) !== a.digest;
        })
        .map((a: { path: string }) => a.path);
    if (m.missing.length && m.state === 'done') m.state = 'stale';
  }
  return m;
}
// A single cut is a working proof. It never advances the complete delivery.
export async function exportOne(id: string, target: string, report?: ReportRender) {
  if (!targets.includes(target)) throw Error('未知合成，请选择 ' + targets.join(' / '));
  const dir = base(id),
    work = join(dir, 'work'),
    project = join(work, 'project');
  const m = status(id);
  if (
    !m.revision ||
    ['request', 'source', 'plan'].some((k) => digest(join(work, k + '.json')) !== m.inputs?.[k]) ||
    recordingHash(work) !== (m.recordingDigest ?? null)
  )
    throw Error('先用 resume 完成稿件及语音更新');
  const proof = join(dir, 'proofs', String(Date.now())),
    frozen = join(proof, 'project'),
    before = fingerprint(project);
  copyTree(project, frozen);
  if (before !== fingerprint(frozen)) throw Error('编辑中，请保存后重试');
  await render(frozen, proof, [target], false, undefined, report);
  report?.({ stage: 'check' });
  const timeline = json(join(frozen, 'src/film.json'));
  const media = inspectMedia(join(proof, output(target)), target, timeline);
  if (!target.startsWith('Cover') && timeline.sound)
    exportStems(
      frozen,
      join(proof, 'stems', target),
      savedProps(read(join(frozen, 'src/Root.tsx')))[target],
      join(proof, output(target)),
    );
  const record = {
    target,
    baseRevision: m.revision,
    projectDigest: before,
    media,
    voice: m.voice,
    dirty: fingerprint(project) !== before,
    output: join(proof, output(target)),
  };
  write(join(proof, 'proof.json'), record);
  return record;
}
function state(id: string, data: Record<string, unknown>) {
  const file = join(base(id), 'manifest.json');
  const m = {
    ...(exists(file) ? json(file) : {}),
    schemaVersion: 1,
    id,
    error: undefined,
    ...data,
    updatedAt: when(),
  };
  write(file, m);
  return m;
}
export function acquireLock(path: string) {
  if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) throw Error('任务锁异常');
  if (exists(path)) {
    const pid = Number(read(path));
    if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('任务锁异常');
    try {
      process.kill(pid, 0);
      throw Error('已有任务在执行');
    } catch (e: any) {
      if (e.code !== 'ESRCH') throw e;
    }
    fs.unlinkSync(path);
  }
  fs.writeFileSync(path, String(process.pid), { flag: 'wx' });
}

// Serialize the start of a job with moving its whole folder. A restored project
// must not carry a deletion lock into the Trash.
export function withProjectGuard<T>(dir: string, id: string, action: () => T) {
  const guard = join(dir, '.' + safe(id) + '.guard');
  acquireLock(guard);
  try {
    return action();
  } finally {
    fs.unlinkSync(guard);
  }
}

export async function locked<T>(id: string, action: () => Promise<T>, recordFailure = true) {
  const path = withProjectGuard(mkdir(projectsRoot()), id, () => {
    const lock = join(mkdir(base(id)), '.lock');
    acquireLock(lock);
    return lock;
  });
  try {
    return await action();
  } catch (err: any) {
    const message = String(err.message).split('\n').slice(0, 7).join('\n').slice(0, 500);
    if (recordFailure) state(id, { state: 'blocked', error: message });
    throw err;
  } finally {
    fs.unlinkSync(path);
  }
}
export async function start(req: Request, savedHtml?: string) {
  const dir = join(base(req.id), 'work');
  if (exists(join(dir, 'request.json'))) throw Error('任务名已存在，请使用 resume 或更换 ID');
  if (req.url) publicURL(req.url);
  write(join(dir, 'request.json'), req);
  return source(req, savedHtml);
}
export async function source(req: Request, savedHtml?: string) {
  const id = req.id,
    dir = join(base(id), 'work');
  state(id, { state: 'running', stage: 'ingest' });
  return saveSource(id, await projectArticle(dir, req, savedHtml));
}
export function saveSource(id: string, page: Awaited<ReturnType<typeof projectArticle>>) {
  const dir = join(base(id), 'work');
  if (exists(join(dir, 'source.json'))) throw Error('已有来源，请新建任务以替换来源');
  const { candidates, ...result } = page;
  const article = { ...result, id: 'S1' };
  writeArticleFiles(dir, article.paragraphs.map((p) => p.text).join('\n'), candidates);
  write(
    join(dir, 'article.md'),
    article.paragraphs.map((p) => '[' + p.id + '] ' + p.text).join('\n\n'),
  );
  write(join(dir, 'source.json'), article);
  indexWechat(dir, article);
  return state(id, {
    state: 'needs_agent',
    stage: 'editorial',
    mediaCandidates: candidates.length,
    read: 'work/source.json',
    write: 'work/plan.json',
    sourceDigest: article.digest,
    next: 'resume',
  });
}
function next(dir: string) {
  const folder = mkdir(join(dir, 'revisions'));
  let n =
    fs
      .readdirSync(folder)
      .filter((s) => /^r\d+$/.test(s))
      .reduce((n, id) => Math.max(n, Number(id.slice(1))), 0) + 1;
  return 'r' + String(n).padStart(3, '0');
}
function archive(d: string, req: Request, s: Source, p: Plan) {
  const put = (name: string, x: unknown) => write(join(d, name), x);
  put('00-input/request.json', req);
  put('00-input/input.txt', req.text || req.url);
  put('01-source/source.json', s);
  put('01-source/sources.json', [s, ...p.extraSources]);
  put('01-source/article.md', s.paragraphs.map((a) => '[' + a.id + '] ' + a.text).join('\n\n'));
  put('01-source/paragraphs.json', s.paragraphs);
  put('02-research/brief.md', p.brief);
  put('02-research/conflicts.md', p.conflicts || '未记录冲突');
  put('02-research/claims.json', p.claims);
  put('03-script/plan.json', p);
  put('03-script/hooks.json', p.hooks);
  put('03-script/draft.md', p.draft);
  put('03-script/outline.md', p.outline.join('\n\n'));
  put('03-script/script.json', p.lines);
  put('03-script/voice.md', p.lines.map((l) => l.text).join('\n\n'));
  put(
    '03-script/lexicon.json',
    p.lines
      .filter((l) => l.speak && l.speak !== l.text)
      .map((l) => ({ id: l.id, text: l.text, speak: l.speak })),
  );
  put(
    '05-plan/storyboard.json',
    p.lines.map(({ id, visual, kind, headline, detail, claimIds, media, highlights }) => ({
      highlights,
      id,
      media,
      visual,
      kind,
      headline,
      detail,
      claimIds,
    })),
  );
  put('05-plan/music.md', '历史模板沿用独立口播音轨。');
}
function shape(src: string) {
  // Only default values may be rewritten by the generator. Keep other hand edits intact.
  return src.replace(/defaultProps\s*=\s*\{\s*\{[\s\S]*?\}\s*\}/g, 'DEFAULTS').replace(/\s+/g, '');
}
function checkGenerated(project: string, b: any) {
  for (const file of ['src/Scenes.tsx', 'src/film.json', 'public/mix.wav']) {
    if (digest(join(project, file)) !== b[file])
      throw Error('EDIT_CONFLICT 时间轴或语音文件已手动变更，请先导出当前修订 ' + file);
  }
  if (hash(shape(read(join(project, 'src/Root.tsx')))) !== b.rootShape)
    throw Error('EDIT_CONFLICT Root.tsx 含自定义逻辑，保留原文件');
}
export function baseline(project: string, defaults: unknown, key: string) {
  return {
    soundDigest: exists(join(project, 'public/sound'))
      ? fingerprint(join(project, 'public/sound'))
      : null,
    articleDigest: exists(join(project, 'public/article'))
      ? fingerprint(join(project, 'public/article'))
      : null,
    defaults,
    key,
    rootShape: hash(shape(read(join(project, 'src/Root.tsx')))),
    ...Object.fromEntries(
      ['src/Scenes.tsx', 'src/film.json', 'public/mix.wav'].map((x) => [
        x,
        digest(join(project, x)),
      ]),
    ),
  };
}
export function exportKeys(project: string, ids: string[]) {
  const code = read(join(project, 'src/Root.tsx'));
  const props = savedProps(code);
  const common = files(project)
    .filter((p) => p !== 'src/Root.tsx')
    .map((p) => [p, digest(join(project, p))]);
  return Object.fromEntries(ids.map((id) => [id, sum([2, common, shape(code), id, props[id]])]));
}
function index(
  dir: string,
  id: string,
  rev: string,
  ids: string[],
  req: Request,
  recorded: boolean,
) {
  const ref = 'revisions/' + rev + '/';
  const link = (label: string, path: string) => '[' + label + '](' + ref + path + ')';
  const links = ids.map((x) => link(x, '08-export/' + output(x)));
  const docs = [
    '00-input/request.json',
    '01-source/article.md',
    '01-source/sources.json',
    '02-research/brief.md',
    '02-research/claims.json',
    '02-research/conflicts.md',
    '03-script/outline.md',
    '03-script/hooks.json',
    ...(exists(join(dir, ref, '03-script/story.json')) ? ['03-script/story.json'] : []),
    '03-script/draft.md',
    '03-script/voice.md',
    '03-script/script.json',
    '03-script/lexicon.json',
    '04-audio/voice.wav',
    '04-audio/mix.wav',
    '04-audio/captions.srt',
    '04-audio/alignment.json',
    '04-audio/receipts.json',
    ...(!recorded && qwenVoice(req.voice)
      ? ['04-audio/narrator.json', '04-audio/groups.json', '04-audio/words.json']
      : []),
    '05-plan/storyboard.json',
    '05-plan/timeline.json',
    '05-plan/music.md',
    ...(exists(join(dir, ref, '05-plan/sound.json'))
      ? [
          '05-plan/sound.json',
          ...ids
            .filter((x) => !x.startsWith('Cover'))
            .flatMap((x) =>
              ['voice', 'music', 'effects', 'master'].map(
                (f) => '07-preview/stems/' + x + '/' + f + '.wav',
              ),
            ),
        ]
      : []),
    '05-plan/assets.json',
    ...(exists(join(dir, ref, '05-plan/article.json')) ? ['05-plan/article.json'] : []),
    '06-project/README.md',
    '07-preview/cover-grid.jpg',
    '09-social/posts.json',
    '10-qa/media.json',
    ...(exists(join(dir, ref, '10-qa/levels.json')) ? ['10-qa/levels.json'] : []),
    '10-qa/review.md',
    '10-qa/delivery.json',
  ];
  write(
    join(dir, 'index.md'),
    `# Sestid X · ${id} · ${rev}

> ${voicePolicy(recorded, req.voice).notice}

${links.join(' · ')}

[逐句录音清单](${ref}03-script/recording-guide.md) · [字幕](${ref}04-audio/captions.srt)

![封面](${ref}07-preview/cover-grid.jpg)

${req.platforms.map((k) => link(k, '09-social/' + k + '.md')).join(' · ')}

[可编辑源码](work/project/src/Root.tsx) · 在项目根目录运行 \`npm run studio -- --job ${id}\`。导出文件对应冻结修订。发布前请核对内容与标注。

## 制作记录

${docs.map((x) => '- ' + link(x, x)).join('\n')}
`,
  );
}
export async function resume(
  id: string,
  options: {
    preview?: boolean;
    exportOnly?: boolean;
    restore?: string;
    report?: ReportRender;
  } = {},
) {
  const dir = base(id),
    work = join(dir, 'work'),
    project = join(work, 'project'),
    manifest = status(id);
  const req = request.parse(json(join(work, 'request.json')));
  if (req.id !== id) throw Error('请求与任务名不符');
  if (!exists(join(work, 'source.json'))) return source(req);
  const src: Source = json(join(work, 'source.json'));
  if (!exists(join(work, 'plan.json')))
    return state(id, { state: 'needs_agent', stage: 'editorial', next: 'resume' });
  state(id, { stage: 'validate', state: 'running' });
  const p = productionPlan(req, json(join(work, 'plan.json')));
  const warnings = validate(req, src, p);
  const assets = selected(work, p.lines);
  const inputs = Object.fromEntries(
    ['request', 'source', 'plan'].map((k) => [k, digest(join(work, k + '.json'))]),
  );
  const snap = exists(project) ? fingerprint(project) : null;
  const brand = brandAssets(snap ? project : undefined);
  // Preserve the exact original asset attribution used by older render cache keys.
  if (snap && manifest.revision && brand.files.length) {
    const record = join(dir, 'revisions', manifest.revision, '05-plan/assets.json');
    if (exists(record)) {
      const saved = json(record);
      for (const file of brand.files) {
        const prior =
          Array.isArray(saved) &&
          saved.find((row) => row.path === file.path && row.digest === file.digest);
        if (prior && typeof prior.origin === 'string') file.origin = prior.origin;
      }
    }
  }
  const speechSec = narrationSeconds(req.fixedSec, brand.frames);
  const recordings = join(work, 'recordings');
  const recordingDigest = recordingHash(work),
    recorded = recordingDigest !== null;
  if (recorded) checkDubbing(recordings, p.lines);
  const lastLine = p.lines.at(-1)!;
  const hostDir =
    !recorded && req.mode === 'rewrite' && p.summaryId && lastLine.id === signoffId
      ? signoffDir(snap ? project : undefined)
      : undefined;
  const fixedSignoff = hostDir ? loadSignoff(hostDir) : undefined;
  if (fixedSignoff) {
    lastLine.headline = '品牌口播';
    lastLine.detail = '横竖屏固定镜头';
    lastLine.visual = '固定品牌口播视频，按画幅切换，口播结束后转入原声片尾';
    brand.files.push(...fixedSignoff.files);
  }
  const voice = voicePolicy(recorded, req.voice);
  const localQwen = !recorded && qwenVoice(req.voice);
  const custom = localQwen ? cloneName(req.voice) : undefined;
  if (custom && req.qwenInstruction)
    warnings.push('Base 克隆按录音语气合成，未使用 qwenInstruction');
  if (voice.mode === 'local-preview') warnings.push(voice.notice);
  const soundDir = join(project, 'public/sound');
  const hasSound = !snap || exists(join(project, 'src/soundGain.ts'));
  if (!hasSound && req.sound && req.sound.style !== 'off')
    throw Error('历史工程不支持混音，请用当前模板派生新任务');
  const mediaKey = sum([
    ...(hasSound ? ['sound-2', req.sound ?? {}] : []),
    ...brand.files,
    req.voice,
    ...(localQwen
      ? [
          'qwen-1',
          req.qwenSeed ?? 42,
          custom ? cloneVersion(custom) : req.qwenInstruction || direction,
          ...(req.emotionVoices
            ? [
                planSpeech('', '', fixedSignoff ? p.lines.slice(0, -1) : p.lines, {
                  voice: req.voice,
                  seed: req.qwenSeed,
                  emotionVoices: req.emotionVoices,
                  summaryId: p.summaryId,
                }).groups.map((g) => g.key),
              ]
            : []),
        ]
      : []),
    req.rate,
    req.fixedSec,
    ...(p.focus ? [p.focus] : []),
    p.title,
    p.credit,
    p.kicker,
    p.coverA,
    p.coverB,
    p.theme,
    p.accent,
    p.lines,
    ...assets,
    recordingDigest,
  ]);
  const old = exists(join(work, 'baseline.json')) ? json(join(work, 'baseline.json')) : null;
  if (snap && !old) throw Error('缺少生成基线，保留已有工程');
  if (snap && hasSound && (!exists(soundDir) || fingerprint(soundDir) !== old.soundDigest))
    throw Error('EDIT_CONFLICT 工程配乐或音效已变更，保留原文件');
  const mediaDir = join(project, 'public/article');
  const managed = Boolean(assets.length || old?.articleDigest);
  if (
    snap &&
    managed &&
    (exists(mediaDir) ? fingerprint(mediaDir) : null) !== (old.articleDigest ?? null)
  )
    throw Error('EDIT_CONFLICT 工程内素材已被手工改动，保留当前文件');
  if (options.exportOnly && old?.key !== mediaKey) throw Error('稿件或音频已变，请使用 resume');
  const rev = next(dir),
    d = mkdir(join(dir, 'revisions', rev));
  const stage = (stage: string) => state(id, { stage, state: 'running', pending: rev });
  archive(d, req, src, p);
  write(
    join(d, '03-script/recording-guide.md'),
    [
      '# 逐句配音',
      '按原速录制完整句子，去掉首尾长停顿，保留自然收音。按下列文件名将全部授权录音放到 projects/' +
        id +
        '/work/recordings/。在项目根目录运行 node src/cli.ts resume --job ' +
        id +
        '，将按实际录音重排字幕与镜头。',
      ...p.lines.map((l) => l.id + '.wav　' + (l.speak || l.text)),
    ].join('\n\n'),
  );
  if (recorded) copyTree(recordings, join(d, '00-input/recordings'));
  stage('audio');
  const ad = join(d, '04-audio');
  let audio: ReturnType<typeof buildVoice>;
  const last = manifest.revision ? join(dir, 'revisions', manifest.revision) : null;
  if (
    last &&
    old?.key === mediaKey &&
    exists(join(last, '04-audio')) &&
    exists(join(last, '05-plan/timeline.json')) &&
    exists(join(last, '06-baseline.json')) &&
    json(join(last, '06-baseline.json')).key === mediaKey &&
    fingerprint(join(last, '04-audio')) === manifest.audioDigest
  ) {
    copyTree(join(last, '04-audio'), ad);
    audio = json(join(last, '05-plan/timeline.json'));
  } else {
    audio = buildVoice(ad, join(dir, 'cache/audio'), p.lines, {
      voice: req.voice,
      seed: req.qwenSeed,
      instruct: req.qwenInstruction,
      emotionVoices: req.emotionVoices,
      summaryId: p.summaryId,
      rate: req.rate,
      fixedSec: speechSec,
      fixedSignoff,
      recordings: recorded ? join(d, '00-input/recordings') : undefined,
    });
  }
  audio = withOutro(audio, brand.frames);
  if (req.mode === 'rewrite' && p.summaryId) {
    const hook = p.hooks.find((h) => h.selected)!;
    const hookEndMs = openingEndMs(hook.text, audio.captions);
    const exceeded = hookEndMs > 3000;
    if (exceeded) warnings.push('开场字幕未在前 3 秒内结束，请精简首句并复听');
    write(join(d, '03-script/story.json'), {
      hook,
      hookEndMs,
      withinThreeSeconds: !exceeded,
      takeaway: p.lines.at(-2)?.text,
      signoff: p.lines.at(-1)?.text,
      outroStartFrame: audio.totalFrames - brand.frames,
    });
  }
  const dur = audio.totalFrames / 30;
  if (Math.abs(dur - (req.fixedSec || req.targetSec)) > Math.max(1, req.targetSec * 0.05))
    warnings.push('实际时长 ' + dur.toFixed(2) + ' 秒，请检查目标');
  write(join(d, '05-plan/timeline.json'), audio);
  if (assets.length) {
    write(join(d, '05-plan/article.json'), assets);
    for (const [i, line] of p.lines.entries()) {
      const m = line.media;
      if (!m) continue;
      const a = assets.find((x) => x.id === m.id)!;
      if (a.kind === 'image' && m.startSec) throw Error(line.id + ' 图片不支持视频起点');
      if (a.kind === 'video') {
        const available = a.frames - Math.round(m.startSec * 30);
        if (available < 15) throw Error(line.id + ' 素材剩余不足半秒，请调整视频起点');
        if (available < audio.timeline[i].frames)
          warnings.push(line.id + ' 视频片段较短，结束后淡回图解');
      }
    }
  }
  write(join(d, '05-plan/assets.json'), [
    ...brand.files,
    {
      path: 'public/mix.wav',
      origin: recorded
        ? exists(join(recordings, 'azure.json'))
          ? 'Azure Speech'
          : '外部录音'
        : localQwen
          ? 'Qwen3-TTS 1.7B / ' + (custom ? 'Base 克隆 ' + custom : req.voice.slice(5))
          : 'macOS say / ' + req.voice,
      digest: digest(join(ad, 'mix.wav')),
      rights: '发布前核实所选声音使用许可',
    },
    { origin: 'Sestid X · SVG 图解', usage: '示意图' },
    ...assets.map((a) => ({
      ...a,
      path: 'public/article/' + assetName(a),
      rights: '发布前确认素材使用许可及署名',
      shots: p.lines.filter((l) => l.media?.id === a.id).map((l) => l.id),
    })),
  ]);
  stage('compose');
  const frozen = join(d, '06-project');
  let b = old;
  const rebuild = !snap || old.key !== mediaKey;
  if (rebuild) {
    if (snap) checkGenerated(project, old);
    const defaults = compose(
      frozen,
      p,
      audio,
      join(ad, 'mix.wav'),
      snap ? { project, defaults: old.defaults } : undefined,
      managed ? { dir: join(work, 'media'), assets } : undefined,
      hasSound ? designSound(p, audio, req.sound) : undefined,
    );
    for (const file of fixedSignoff?.files ?? [])
      if (digest(join(frozen, file.path)) !== file.digest)
        throw Error('生成期间品牌口播素材发生变化');
    for (const a of assets)
      if (digest(join(frozen, 'public/article', assetName(a))) !== a.digest)
        throw Error('生成期间素材发生变化');
    b = baseline(frozen, defaults, mediaKey);
  } else {
    copyTree(project, frozen);
    if (digest(join(frozen, 'public/mix.wav')) !== digest(join(ad, 'mix.wav')))
      throw Error('当前工程音轨与字幕基线不同，请通过 recordings 更新');
  }
  if (hasSound) {
    const film = json(join(frozen, 'src/film.json'));
    const props = savedProps(read(join(frozen, 'src/Root.tsx')));
    const settings = ['Portrait', 'Landscape'].map((id) => ({
      id,
      ...validateSettings(props[id], film.sound.tracks),
    }));
    const rows = json(join(frozen, 'public/sound/sources.json'));
    const selected = new Set([
      ...settings.map((s) => s.musicTrack),
      ...film.sound.cues.map((e: { id: string }) => e.id),
    ]);
    const refs = rows.filter((e: { id: string }) => selected.has(e.id));
    write(join(d, '05-plan/sound.json'), {
      style: film.sound.style,
      settings,
      cues: film.sound.cues,
      sources: refs,
    });
    write(
      join(d, '05-plan/music.md'),
      [
        '# 配乐与音效',
        '',
        ...settings.map(
          (s) =>
            s.id +
            ' · ' +
            (s.musicEnabled ? s.musicTrack : '无配乐') +
            ' · ' +
            (s.sfxEnabled ? '启用音效' : '关闭音效'),
        ),
        '',
        '## 音效落点',
        '',
        ...film.sound.cues.map(
          (e: any) =>
            '- ' + (e.frame / 30).toFixed(2) + ' 秒 · ' + e.shot + ' · ' + e.reason + ' · ' + e.id,
        ),
        '',
        '## 素材记录',
        '',
        ...refs.map((r: any) => '- ' + r.id + ' ' + r.title + ' · ' + r.source + ' · ' + r.rights),
      ].join('\n'),
    );
    const log = join(d, '05-plan/assets.json');
    write(log, [...json(log), ...refs]);
  }
  write(join(d, '06-baseline.json'), b);
  const sameWork = () =>
    recordingDigest === recordingHash(work) &&
    Object.keys(inputs).every((k) => digest(join(work, k + '.json')) === inputs[k]) &&
    (exists(project) ? fingerprint(project) : null) === snap;
  if (!sameWork()) throw Error('编辑现场发生变化，请重试');
  if (rebuild) {
    if (snap) copyTree(project, join(dir, 'backups', rev));
    if (!snap) copyTree(frozen, project);
    else {
      if (hasSound) {
        fs.renameSync(soundDir, join(dir, 'backups', rev + '-sound'));
        copyTree(join(frozen, 'public/sound'), soundDir);
      }
      if (managed) {
        if (exists(mediaDir)) fs.renameSync(mediaDir, join(dir, 'backups', rev + '-article'));
        if (assets.length) {
          copyTree(join(frozen, 'public/article'), mediaDir);
          for (const name of ['src/Film.tsx', 'src/Article.tsx'])
            write(join(project, name), fs.readFileSync(join(frozen, name)));
        }
      }
      for (const name of ['src/Root.tsx', 'src/Scenes.tsx', 'src/film.json', 'public/mix.wav'])
        write(join(project, name), fs.readFileSync(join(frozen, name)));
    }
    write(join(work, 'baseline.json'), b);
  }
  const projectDigest = fingerprint(frozen);
  const sourceRoot = read(join(frozen, 'src/Root.tsx'));
  const props = savedProps(sourceRoot);
  for (const target of requestedTargets(req)) {
    if (!props[target] || typeof props[target].title !== 'string' || !props[target].title)
      throw Error('标题或合成缺失 ' + target);
    if (String(props[target].title).split('\n').length > 2)
      warnings.push(target + ' 标题过长，检查画面');
  }

  const ids = requestedTargets(req);
  if (options.preview) {
    await render(frozen, join(d, '07-preview'), ids, true);
    return state(id, {
      state: 'review',
      stage: 'preview',
      pending: rev,
      preview: join(d, '07-preview'),
    });
  }
  stage('render');
  const out = mkdir(join(d, '08-export')),
    cache = mkdir(join(dir, 'cache/render'));
  const keys = exportKeys(frozen, ids);
  const todo: string[] = [],
    reused: string[] = [];
  for (const name of ids) {
    const cached = join(cache, keys[name]),
      file = join(out, output(name));
    if (
      exists(cached) &&
      exists(cached + '.json') &&
      digest(cached) === json(cached + '.json').digest
    ) {
      mkdir(join(out, 'covers'));
      fs.copyFileSync(cached, file);
      reused.push(name);
    } else todo.push(name);
  }
  await render(
    frozen,
    out,
    todo,
    false,
    (name) => {
      const file = join(out, output(name)),
        cached = join(cache, keys[name]);
      const result = inspectMedia(file, name, audio);
      fs.copyFileSync(file, cached);
      write(cached + '.json', result);
    },
    options.report,
  );
  options.report?.({ stage: 'check' });
  if (hasSound)
    for (const target of ids.filter((x) => !x.startsWith('Cover'))) {
      exportStems(
        frozen,
        join(d, '07-preview/stems', target),
        props[target],
        join(out, output(target)),
      );
    }
  stage('delivery');
  social(join(d, '09-social'), req, src, p, audio, rev, recorded);
  if (hasSound) {
    const levels = ids
      .filter((id) => !id.startsWith('Cover'))
      .map((id) => ({ id, ...audioLevels(join(out, output(id))) }));
    for (const row of levels)
      for (const reason of row.warnings) warnings.push(row.id + ' · ' + reason);
    write(join(d, '10-qa/levels.json'), levels);
  }
  const media = qa(d, ids, audio, warnings);
  const artifacts = files(d).map((path) => ({
    path,
    digest: digest(join(d, path)),
    stage: path.split('/')[0],
  }));
  write(join(d, '10-qa/delivery.json'), {
    id,
    rev,
    inputs,
    projectDigest,
    artifacts,
    media,
    warnings,
    voice,
    recordingDigest,
    rendered: todo,
    reused,
    manualReview: 'pending',
    createdAt: when(),
    restoredFrom: options.restore,
  });
  index(dir, id, rev, ids, req, recorded);
  const dirty =
    recordingDigest !== recordingHash(work) ||
    fingerprint(project) !== projectDigest ||
    Object.keys(inputs).some((k) => digest(join(work, k + '.json')) !== inputs[k]);
  return state(id, {
    state: dirty ? 'stale' : 'done',
    stage: 'delivery',
    read: undefined,
    write: undefined,
    next: undefined,
    revision: rev,
    pending: null,
    preview: null,
    inputs,
    projectDigest,
    voice,
    recordingDigest,
    audioDigest: fingerprint(ad),
    rendered: todo,
    reused,
    warnings,
    output: join(dir, 'index.md'),
    manualReview: 'pending',
  });
}
export async function restore(id: string, rev: string) {
  const dir = base(id),
    work = join(dir, 'work'),
    d = join(dir, 'revisions', safe(rev));
  if (!/^r\d+$/.test(rev) || !exists(join(d, '10-qa/delivery.json'))) throw Error('需要完整修订');
  const report = json(join(d, '10-qa/delivery.json'));
  for (const entry of report.artifacts)
    if (entry.digest !== digest(join(d, entry.path))) throw Error('旧版本已改变，停止恢复');
  if (report.recordingDigest && recordingHash(join(d, '00-input')) !== report.recordingDigest)
    throw Error('配音备份不完整');
  const saved = join(dir, 'backups', 'restore-' + Date.now());
  fs.renameSync(work, savedPath(saved));
  copyTree(join(d, '06-project'), join(work, 'project'));
  if (exists(join(d, '05-plan/article.json'))) {
    for (const a of json(join(d, '05-plan/article.json')) as Asset[]) {
      write(join(work, 'media', safe(a.id) + '.json'), a);
      write(
        join(work, 'media', assetName(a)),
        fs.readFileSync(join(d, '06-project/public/article', assetName(a))),
      );
    }
  }
  if (report.recordingDigest) copyTree(join(d, '00-input/recordings'), join(work, 'recordings'));
  for (const [name, file] of Object.entries({
    request: '00-input/request.json',
    source: '01-source/source.json',
    plan: '03-script/plan.json',
    baseline: '06-baseline.json',
  }))
    write(join(work, name + '.json'), json(join(d, file)));
  write(join(work, 'article.md'), read(join(d, '01-source/article.md')));
  state(id, { revision: rev, audioDigest: fingerprint(join(d, '04-audio')) });
  return resume(id, { restore: rev });
}
function savedPath(p: string) {
  mkdir(join(p, '..'));
  return p;
}
