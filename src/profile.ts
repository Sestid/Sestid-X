import { isCloneId } from './voices.ts';
import { emotionVoices, qwenSeed, type EmotionVoices } from './voice-options.ts';
import { z } from 'zod';
import { exists, join, root, json } from './io.ts';

const short = z.string().trim().min(1).max(16);
const schema = z
  .object({
    media: z.enum(['standard', 'personal']).default('standard'),
    fixedSignoff: z.boolean().optional(),
    personalVoice: z.string().refine(isCloneId).optional(),
    defaultVoice: z.literal('personal').optional(),
    emotionVoices: emotionVoices.optional(),
    personalVoiceSeed: qwenSeed.optional(),
    brand: short.default('SESTID X'),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .default('#FF974F'),
    host: short.default('Sestid'),
    pronunciation: short.optional(),
    motto: z.string().trim().min(1).max(24).default('与你一起探索未知，发现未来，'),
    goodbye: short.default('我们下期见。'),
  })
  .strict()
  .refine(
    (p) =>
      !!p.personalVoice ||
      (!p.defaultVoice && !p.emotionVoices && p.personalVoiceSeed === undefined),
    '个人配音偏好需要先配置 personalVoice',
  );
export function parseProfile(data: unknown) {
  const obj = schema.parse(data);
  return {
    ...obj,
    pronunciation: obj.pronunciation ?? (obj.host === 'Sestid' ? '赛斯蒂' : obj.host),
  };
}
const path = join(root, '.local/profile.json');
export const profile = parseProfile(exists(path) ? json(path) : {});

export function mediaPaths(mode: typeof profile.media, base = root) {
  return mode === 'personal'
    ? { brand: join(base, '.local/media/brand'), sound: join(base, '.local/media/sound') }
    : { brand: join(base, 'templates/remotion/public/brand'), sound: join(base, 'assets/sound') };
}
export const mediaDirs = mediaPaths(profile.media);

export function resolveVoice(voice: string, config = profile) {
  if (voice !== 'personal') return voice;
  if (!config.personalVoice)
    throw Error('未配置本人音色，请确认本机音色库和 .local/profile.json 中的 personalVoice');
  return 'clone:' + config.personalVoice;
}

// Resolve once at creation. Saved requests and explicitly selected speakers stay independent.
export function startVoice(
  input: { voice?: string; emotionVoices?: EmotionVoices; qwenSeed?: number },
  options: {
    voice?: string;
    seed?: number;
    demo: boolean;
    presetReady: boolean;
  },
  config = profile,
) {
  const fallback = options.demo
    ? 'Tingting'
    : (config.defaultVoice ?? (options.presetReady ? 'qwen:Uncle_Fu' : 'Tingting'));
  const requested = input.voice ?? fallback;
  const selected = options.voice ?? requested;
  const personal = selected === 'personal';
  const mapping = selected === requested ? input.emotionVoices : undefined;
  return {
    voice: resolveVoice(selected, config),
    emotionVoices: mapping === undefined && personal ? config.emotionVoices : mapping,
    qwenSeed: options.seed ?? input.qwenSeed ?? (personal ? config.personalVoiceSeed : undefined),
  };
}
