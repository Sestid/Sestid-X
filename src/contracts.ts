import { emotion, emotionVoices } from './emotions.ts';
import { profile } from './profile.ts';
import { z } from 'zod';
import { publicURL } from './ingest.ts';
import { speakers } from './qwen.ts';
import { isCloneId } from './voices.ts';
import { signoffId, signoffSpeech, signoffText } from './signoff.ts';

import { soundOptions } from './sound.ts';
export const profiles = {
  douyin: ['抖音', 'Portrait', '9x16', 'A'],
  kuaishou: ['快手', 'Portrait', '3x4', 'B'],
  channels: ['视频号', 'Portrait', '3x4', 'A'],
  bilibili: ['B站', 'Landscape', '16x9', 'B'],
  xiaohongshu: ['小红书', 'Portrait', '3x4', 'B'],
} as const;
const str = z.string().trim().min(1);
const key = str.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/);
export const request = z
  .object({
    id: key,
    url: str.optional(),
    text: str.optional(),
    mode: z.enum(['rewrite', 'verbatim']).default('rewrite'),
    targetSec: z.number().int().min(5).max(600).default(60),
    sound: soundOptions.optional(),
    fixedSec: z.number().int().min(5).max(600).optional(),
    voice: str
      .default('Tingting')
      .transform((v) => {
        if (/^clone/i.test(v)) return v.toLowerCase();
        const name = speakers.find(
          (x) => x.toLowerCase() === v.replace(/^qwen:/i, '').toLowerCase(),
        );
        return name ? 'qwen:' + name : v;
      })
      .refine(
        (v) => !v.startsWith('clone') || (v.startsWith('clone:') && isCloneId(v.slice(6))),
        '请指定 clone:音色ID',
      )
      .refine(
        (v) => !/^qwen/i.test(v) || speakers.some((s) => v === 'qwen:' + s),
        '不支持此 Qwen 预设',
      ),
    emotionVoices: emotionVoices.optional(),
    qwenSeed: z.number().int().min(0).max(4294967295).optional(),
    qwenInstruction: str.max(300).optional(),
    rate: z.number().int().min(80).max(280).default(145),
    platforms: z
      .array(z.enum(Object.keys(profiles) as (keyof typeof profiles)[]))
      .min(1)
      .default(Object.keys(profiles) as (keyof typeof profiles)[]),
  })
  .strict()
  .refine((x) => !x.emotionVoices || x.voice.startsWith('clone:'), '分段情绪需要指定本人克隆主音色')
  .refine((x) => x.url || x.text, '需提供 url 或 text');
export type Request = z.infer<typeof request>;
const claimIds = z.array(key).min(1);
export const editorial = z
  .object({
    focus: str.max(8).optional(),
    title: str.max(40),
    kicker: str.max(24),
    credit: str.max(64),
    theme: z.enum(['orbit', 'diagram']),
    accent: str.regex(/^#[0-9a-f]{6}$/i).optional(),
    coverA: str.max(28),
    coverB: str.max(28),
    brief: str,
    outline: z.array(str).min(1),
    conflicts: z.string(),
    draft: str,
    hooks: z.array(
      z.object({ type: str.optional(), text: str, reason: str, selected: z.boolean() }),
    ),
    summaryId: key.optional(),
    extraSources: z
      .array(
        z.object({
          id: key,
          url: str,
          publisher: str,
          publishedAt: str.nullable(),
          paragraphs: z.array(z.object({ id: key, text: str })).min(1),
        }),
      )
      .default([]),
    claims: z
      .array(
        z.object({
          id: key,
          refs: z.array(str).min(1),
          statement: str,
          status: z.enum(['fact', 'attributed', 'inference']),
          limits: z.string(),
        }),
      )
      .min(1),
    lines: z
      .array(
        z.object({
          id: key,
          text: str.max(32),
          emotion: emotion.optional(),
          speak: str.max(110).optional(),
          visual: str,
          soundCue: key.optional(),
          highlights: z.array(str.max(20)).max(4).optional(),
          media: z
            .object({
              id: z.string().regex(/^M\d{2,4}$/),
              caption: str.max(22),
              fit: z.enum(['contain', 'cover']).default('contain'),
              focusX: z.number().min(0).max(100).default(50),
              focusY: z.number().min(0).max(100).default(50),
              startSec: z.number().min(0).max(12).default(0),
            })
            .strict()
            .optional(),
          claimIds,
          kind: z.enum([
            'impact',
            'orbit',
            'light',
            'process',
            'timeline',
            'compare',
            'network',
            'evidence',
          ]),
          headline: str.max(18),
          detail: str.max(24),
          locked: z.boolean().default(false),
          labels: z.array(str.max(12)).max(4).optional(),
          values: z.array(z.number().nonnegative()).max(4).optional(),
          unit: z.string().max(5).optional(),
        }),
      )
      .min(1)
      .max(140),
    posts: z.array(
      z.object({
        platform: z.enum(Object.keys(profiles) as (keyof typeof profiles)[]),
        titles: z.array(str).length(3),
        caption: str,
        tags: z.array(str).min(1),
        claimIds,
        variant: z.enum(['A', 'B']).optional(),
      }),
    ),
  })
  .strict();
export type Plan = z.infer<typeof editorial>;

// New Sestid scripts end with the author's takeaway. Preserve old and verbatim scripts.
export function productionPlan(req: Pick<Request, 'mode'>, input: unknown): Plan {
  const plan = editorial.parse(input);
  if (req.mode !== 'rewrite' || !plan.summaryId) return plan;
  const types = new Set(plan.hooks.map((hook) => hook.type).filter(Boolean));
  const hook = plan.hooks.find((candidate) => candidate.selected);
  const first = plan.lines[0];
  if (types.size < 3 || !hook?.type || hook.text !== first.text)
    throw Error('至少比较三种开场类型，选中的开头须单独作为第一句');
  if (
    [first.text, first.speak].some((s) =>
      /^[“「\s]*(?:大家好|各位好|朋友们好|我是|欢迎来到)/u.test(s ?? ''),
    )
  )
    throw Error('首句直接进入本期内容，请去掉问候或自我介绍');
  const tail = plan.lines.at(-1);
  if (
    tail?.id === signoffId &&
    tail.text === signoffText &&
    (tail.locked || tail.speak === signoffSpeech)
  )
    plan.lines.pop();
  const summary = plan.lines.at(-1);
  if (plan.lines.length < 3 || summary?.id !== plan.summaryId)
    throw Error('请在核心解读后单独写本期观点总结，summaryId 应指向末句');
  if (
    plan.lines.some(
      (line) =>
        line.id === signoffId ||
        line.text.startsWith('我是' + profile.host) ||
        /我是\s*(?:Sestid|赛[思斯][迪蒂])/iu.test(line.text),
    )
  )
    throw Error('品牌口播会自动生成，请移除手写的重复署名');
  if (plan.lines.length >= 140) throw Error('请为品牌口播预留一个镜头');
  // Hold the final diagram. The references cover the on-screen takeaway, not the sign-off.
  plan.lines.push({
    ...summary,
    emotion: undefined,
    media: undefined,
    soundCue: 'none',
    id: signoffId,
    text: signoffText,
    speak: signoffSpeech,
    highlights: [
      profile.host,
      ...['探索未知', '发现未来'].filter((x) => profile.motto.includes(x)),
    ],
    visual: '延续观点总结画面，品牌口播结束后转入原声片尾',
    locked: true,
  });
  return plan;
}
export type Source = { id: string; paragraphs: { id: string; text: string }[]; url: string | null };
const unique = (keys: string[]) => {
  if (keys.length !== new Set(keys).size) throw Error('存在重复 ID 或标题');
};
export function validate(req: Request, src: Source, p: Plan) {
  const sources = [src, ...p.extraSources];
  unique(sources.map((s) => s.id));
  unique(p.claims.map((c) => c.id));
  unique(p.lines.map((c) => c.id));
  const refs = new Set<string>();
  for (const s of sources) {
    if (s.url) publicURL(s.url);
    unique(s.paragraphs.map((a) => a.id));
    for (const a of s.paragraphs) refs.add(s.id + ':' + a.id);
  }
  for (const c of p.claims) for (const r of c.refs) if (!refs.has(r)) throw Error('无出处 ' + r);
  const warnings: string[] = [];
  for (const row of [...p.lines, ...p.posts]) {
    const evidence = row.claimIds
      .map((id) => {
        const c = p.claims.find((q) => q.id === id);
        if (!c) throw Error('未知主张 ' + id);
        return c.statement;
      })
      .join(' ');
    const display =
      'titles' in row
        ? [...row.titles, row.caption].join(' ')
        : [
            row.text,
            row.headline,
            row.detail,
            row.media?.caption,
            ...(row.labels || []),
            ...(row.values || []),
          ].join(' ');
    const nums = new Set(evidence.match(/\d+(?:\.\d+)?/g));
    for (const n of display.match(/\d+(?:\.\d+)?/g) || [])
      if (!nums.has(n)) throw Error('数字缺少对应主张 ' + n + ' ' + display);
  }
  for (const s of p.lines) {
    if (s.highlights?.some((word) => !s.text.includes(word)))
      throw Error('高亮词需与字幕原文一致 ' + s.id);
    if (
      s.kind === 'compare' &&
      (!s.values || s.values.length < 2 || s.values.length !== s.labels?.length || !s.unit)
    )
      throw Error('比较图需同长度数值、标签与单位');
    if (['timeline', 'process'].includes(s.kind) && (!s.labels || s.labels.length < 2))
      throw Error('流程或时间线需要至少两个标签');
    if (['orbit', 'light', 'impact'].includes(s.kind) && p.theme !== 'orbit')
      throw Error('轨道图需要 orbit 主题');
    if (s.text.length > 29) warnings.push('长字幕需验帧 ' + s.id);
  }
  for (const title of [p.title, p.coverA, p.coverB]) {
    if (title.split('\n').length > 2) throw Error('封面或标题超过两行');
    for (const v of title.match(/\d+(?:\.\d+)?/g) || [])
      if (
        !p.claims.some((c) => (c.statement.match(/\d+(?:\.\d+)?/g) || ([] as string[])).includes(v))
      )
        throw Error('标题数字无依据 ' + v);
  }
  unique(p.posts.map((x) => x.platform));
  for (const platform of req.platforms) {
    const post = p.posts.find((x) => x.platform === platform);
    if (!post) throw Error('缺少平台文案 ' + platform);
    unique(post.titles);
  }
  if (req.mode === 'verbatim') {
    const normalize = (s: string) => s.replace(/\s+/g, '');
    if (
      normalize(p.lines.map((l) => l.text).join('')) !==
      normalize(src.paragraphs.map((x) => x.text).join(''))
    )
      throw Error('锁定定稿被改写');
    p.lines.forEach((l) => (l.locked = true));
  } else {
    const selected = p.hooks.filter((h) => h.selected);
    if (
      p.hooks.length < 3 ||
      selected.length !== 1 ||
      !p.lines
        .map((x) => x.text)
        .join('')
        .startsWith(selected[0].text)
    )
      throw Error('提供三个备选开头并使口播以唯一选中项开头');
    unique(p.hooks.map((h) => h.text));
  }
  return warnings;
}
