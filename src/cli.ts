#!/usr/bin/env node
import { buildDashboard, refreshDashboard } from './dashboard.ts';
import { profile, resolveVoice, startVoice } from './profile.ts';
import { loadSignoff, signoffDir, resolveSignoff } from './fixed-signoff.ts';
import { signoffId } from './signoff.ts';
import { brandAssets } from './brand.ts';
import { parseArgs } from 'node:util';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { base, exec, exists, join, json, read, root, safe, write } from './io.ts';
import { request, productionPlan, validate } from './contracts.ts';
import { dub } from './azure.ts';
import { audition } from './audition.ts';
import { collect } from './media.ts';
import { addSound, libraryPage } from './library.ts';
import { catalog, soundSummary } from './sound.ts';
import { qwenReady, speakers, planSpeech } from './qwen.ts';
import {
  addVoice,
  archiveVoice,
  archivedVoices,
  cloneName,
  listVoices,
  reference,
} from './voices.ts';
import {
  locked,
  resume,
  restore,
  source,
  start,
  status,
  exportOne,
  saveSource,
} from './workflow.ts';

import { waitForWechat } from './wechat.ts';

const {
  positionals: [action],
  values: v,
} = parseArgs({
  allowPositionals: true,
  options: {
    job: { type: 'string' },
    request: { type: 'string' },
    url: { type: 'string' },
    file: { type: 'string' },
    assets: { type: 'string' },
    crop: { type: 'string' },
    from: { type: 'string' },
    stdin: { type: 'boolean' },
    archived: { type: 'boolean' },
    voice: { type: 'string' },
    music: { type: 'string' },
    track: { type: 'string' },
    'no-sfx': { type: 'boolean' },
    seed: { type: 'string' },
    instruct: { type: 'string' },
    as: { type: 'string' },
    seconds: { type: 'string' },
    'max-bytes': { type: 'string' },
    'rate-percent': { type: 'string' },
    'approve-cloud': { type: 'boolean' },
    plan: { type: 'string' },
    revision: { type: 'string' },
    port: { type: 'string' },
    target: { type: 'string' },
    emotions: { type: 'boolean' },
    preview: { type: 'boolean' },
    verbatim: { type: 'boolean' },
  },
});
const log = (x: unknown) => console.log(JSON.stringify(x, null, 2));
const fileText = () => (v.stdin ? readFileSync(0, 'utf8') : v.file ? read(v.file) : undefined);
const isHtml = (text: string) =>
  (!v.stdin && /\.html?$/i.test(v.file || '')) || /^\s*<(?:!doctype html|html\b)/i.test(text);
async function run() {
  if (action === 'dashboard') return log(buildDashboard());
  if (action === 'sound-add' && v.request) return log(addSound(json(v.request)));
  if (action === 'sound-index') return log({ page: libraryPage() });
  if (action === 'sounds') return log({ counts: soundSummary(), items: catalog() });
  if (action === 'voices') return log(v.archived ? archivedVoices() : listVoices());
  if (action === 'voice-add') {
    if (!v.request && !v.stdin) throw Error('需要 --request 本地资料.json 或 --stdin');
    return log(addVoice(v.request ? json(v.request) : JSON.parse(readFileSync(0, 'utf8'))));
  }
  if (action === 'voice-archive' || action === 'voice-restore') {
    return log(archiveVoice(v.voice || '', action === 'voice-restore'));
  }
  if (action === 'doctor') {
    const info = (bin: string, args: string[]) => {
      try {
        return exec(bin, args).toString().split('\n')[0];
      } catch {
        return null;
      }
    };
    const say = spawnSync('/usr/bin/say', ['-v', '?'], { encoding: 'utf8' });
    const infoOut = {
      node: process.version,
      profile: {
        media: profile.media,
        personalVoiceConfigured: Boolean(profile.personalVoice),
        defaultVoice: profile.defaultVoice ?? (qwenReady() ? 'qwen:Uncle_Fu' : 'Tingting'),
        personalEmotions: Object.keys(profile.emotionVoices ?? {}),
        outroFrames: brandAssets().frames,
        fixedSignoffFrames: signoffDir() ? loadSignoff(signoffDir()!).frames : 0,
      },
      ffmpeg: info('ffmpeg', ['-version']),
      ffprobe: info('ffprobe', ['-version']),
      remotion: json(join(root, 'node_modules/remotion/package.json')).version,
      voice: /Tingting\s+zh_CN/.test(say.stdout || ''),
      sound: soundSummary(),
      qwen: { ready: qwenReady(), speakers, baseReady: qwenReady(true), clones: listVoices() },
      browserCache: exists(join(root, 'node_modules/.remotion/chrome-headless-shell')),
      cost: '本地合成，未启用付费服务',
    };
    log(infoOut);
    if (
      !infoOut.ffmpeg ||
      !infoOut.ffprobe ||
      (!infoOut.voice && !infoOut.qwen.ready && !infoOut.qwen.baseReady)
    )
      process.exitCode = 1;
    return;
  }
  if (action === 'start' || action === 'demo') {
    const demo = action === 'demo';
    const input = demo
      ? json(join(root, 'examples/request.json'))
      : v.request
        ? json(v.request)
        : { url: v.url, text: fileText(), mode: v.verbatim ? 'verbatim' : 'rewrite' };
    const savedHtml = typeof input.text === 'string' && isHtml(input.text) ? input.text : undefined;
    if (savedHtml !== undefined && !input.url) throw Error('导入 HTML 时请同时提供原文 url');
    const req = request.parse({
      ...input,
      text: savedHtml === undefined ? input.text : undefined,
      sound:
        v.music || v.track || v['no-sfx']
          ? {
              ...input.sound,
              style: v.music ?? input.sound?.style,
              track: v.track ?? (v.music ? undefined : input.sound?.track),
              sfxEnabled: v['no-sfx'] ? false : input.sound?.sfxEnabled,
            }
          : input.sound,
      id: v.job || input.id || 'video-' + Date.now(),
      ...startVoice(input, {
        demo,
        presetReady: !demo && qwenReady(),
        voice: v.voice,
        seed: v.seed === undefined ? undefined : Number(v.seed),
      }),
      qwenInstruction: v.instruct ?? input.qwenInstruction,
    });
    const custom = cloneName(req.voice);
    if (custom) reference(custom);
    for (const id of Object.values(req.emotionVoices ?? {})) reference(id);
    if (exists(join(base(req.id), 'work/request.json'))) {
      if (demo && !v.job) {
        log(await locked(req.id, () => resume(req.id, { preview: v.preview })));
        return;
      }
      throw Error('任务已存在，使用 resume --job ' + req.id);
    }
    log(
      await locked(req.id, async () => {
        const m = await start(req, savedHtml);
        if (!demo && !v.plan) return m;
        write(
          join(base(req.id), 'work/plan.json'),
          json(v.plan || join(root, 'examples/plan.json')),
        );
        return resume(req.id, { preview: v.preview });
      }),
    );
    return;
  }
  if (!action || action === 'help') {
    console.log(
      'sestidx sounds | sound-index | sound-add --request FILE | start --job ID --file FILE [--voice personal|clone:ID|NAME] [--music auto|off|epic|future|news|documentary|mystery|light] [--track ID] [--no-sfx]',
    );
    console.log(
      'sestidx voices [--archived] | voice-add --request FILE | voice-archive --voice clone:ID | voice-restore --voice clone:ID',
    );
    console.log(
      'sestidx media --job ID [--assets M01,M02 | --assets M90 --file LOCAL [--crop X,Y,W,H]] [--from SECONDS] [--as M91]',
    );
    console.log(
      'sestidx validate --job ID | audition --job ID [--emotions | --voice ' +
        speakers.join('|') +
        '|clone:ID|clone:all] [--seed N] [--instruct TEXT] [--as NEW_ID]',
    );
    console.log(
      'sestidx dub --job ID [--voice zh-CN-XiaoxiaoNeural] [--rate-percent 0] [--approve-cloud --max-bytes N]',
    );
    console.log(
      'sestidx dashboard | wechat-wait --job ID [--seconds 180] | doctor | demo | start --job ID [--request FILE | --url URL | --file FILE | --stdin] [--plan FILE] [--preview] | supply --job ID --file FILE | resume --job ID [--preview] | studio --job ID | export --job ID | inspect --job ID | restore --job ID --revision r001',
    );
    return;
  }
  const id = safe(v.job || (action === 'studio' ? 'pilot' : ''));
  const work = join(base(id), 'work');
  if (!exists(work)) throw Error('找不到任务');
  if (action === 'wechat-wait') {
    const req = request.parse(json(join(work, 'request.json')));
    if (req.id !== id) throw Error('请求与任务名不符');
    const page = await waitForWechat(work, req, Number(v.seconds ?? 180));
    if (!page || exists(join(work, 'source.json'))) return log(status(id));
    return log(
      await locked(id, async () =>
        exists(join(work, 'source.json')) ? status(id) : saveSource(id, page),
      ),
    );
  }
  if (action === 'media') {
    const result = await locked(id, () =>
      collect(work, v.assets, v.file, Number(v.from || 0), v.as, v.crop),
    );
    log(result);
    if (result.some((x) => 'error' in x)) process.exitCode = 1;
    return;
  }
  if (action === 'validate') {
    const req = request.parse(json(join(work, 'request.json')));
    if (req.id !== id) throw Error('请求与任务名不符');
    const plan = productionPlan(req, json(join(work, 'plan.json')));
    const warnings = validate(req, json(join(work, 'source.json')), plan);
    let segments;
    if (req.emotionVoices && !exists(join(work, 'recordings'))) {
      const fixed = resolveSignoff(work, req, plan);
      segments = planSpeech('', '', fixed ? plan.lines.slice(0, -1) : plan.lines, {
        voice: req.voice,
        emotionVoices: req.emotionVoices,
        summaryId: plan.summaryId,
      }).groups.map((g) => ({ ids: g.ids, voice: 'clone:' + g.reference?.id }));
      if (fixed) segments.push({ ids: [signoffId], voice: 'fixed-signoff' });
    }
    return log({
      id,
      stage: 'editorial',
      valid: true,
      lines: plan.lines.length,
      warnings,
      segments,
      next: 'resume',
    });
  }
  if (action === 'audition') {
    log(
      await audition(id, {
        voice: v.voice ? resolveVoice(v.voice) : undefined,
        seed: v.seed === undefined ? undefined : Number(v.seed),
        instruct: v.instruct,
        as: v.as,
        emotions: v.emotions,
      }),
    );
    return;
  }
  if (action === 'inspect') {
    log(status(id));
    return;
  }
  if (action === 'studio') {
    const cwd = join(work, 'project');
    const port = Number(v.port || (id === 'pilot' ? 3681 : 3682));
    if (
      !Number.isInteger(port) ||
      port < 1024 ||
      port > 65535 ||
      !exists(join(cwd, 'src/Root.tsx'))
    )
      throw Error('检查工程或端口');
    const r = spawnSync(
      process.execPath,
      [
        '--require',
        join(cwd, 'loopback.cjs'),
        join(root, 'node_modules/@remotion/cli/remotion-cli.js'),
        'studio',
        '--no-open',
        '--port=' + port,
      ],
      { cwd, stdio: 'inherit' },
    );
    process.exitCode = r.status ?? 1;
    return;
  }
  if (!['resume', 'export', 'restore', 'supply', 'dub'].includes(action)) throw Error('未知命令');
  log(
    await locked(id, async () => {
      if (action === 'dub') {
        const req = request.parse(json(join(work, 'request.json')));
        const plan = productionPlan(req, json(join(work, 'plan.json')));
        if (req.id !== id) throw Error('请求与任务名不符');
        validate(req, json(join(work, 'source.json')), plan);
        return dub(work, join(base(id), 'cache/azure'), plan.lines, {
          region: process.env.SPEECH_REGION || '',
          key: process.env.SPEECH_KEY,
          voice: v.voice || 'zh-CN-XiaoxiaoNeural',
          approved: v['approve-cloud'],
          limit: Number(v['max-bytes']),
          rate: Number(v['rate-percent'] || 0),
        });
      }
      if (action === 'supply') {
        if (exists(join(work, 'source.json'))) throw Error('已有来源，请新建任务以替换来源');
        const text = fileText();
        if (!text) throw Error('需补充正文');
        const original = request.parse(json(join(work, 'request.json')));
        if (isHtml(text)) return source(original, text);
        const req = request.parse({ ...original, text });
        const state = await source(req);
        write(join(work, 'request.json'), req);
        return state;
      }
      if (action === 'restore') return restore(id, v.revision || '');
      if (action === 'resume' && !exists(join(work, 'source.json')))
        return source(request.parse(json(join(work, 'request.json'))));
      if (v.plan && action === 'resume') write(join(work, 'plan.json'), json(v.plan));
      if (v.target && v.target !== 'changed') {
        if (action !== 'export') throw Error('指定单个合成请用 export');
        return exportOne(id, v.target);
      }
      return resume(id, { preview: v.preview, exportOnly: action === 'export' });
    }),
  );
}
run()
  .catch((e) => {
    console.error(String(e.message).slice(0, 2400));
    process.exitCode = 1;
  })
  .finally(() => {
    if (
      [
        'start',
        'demo',
        'resume',
        'export',
        'restore',
        'supply',
        'wechat-wait',
        'audition',
        'dub',
        'media',
      ].includes(action)
    )
      refreshDashboard();
  });
