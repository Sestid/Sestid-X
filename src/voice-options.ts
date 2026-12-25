import { z } from 'zod';
import { isCloneId } from './voices.ts';

export const emotion = z.enum([
  'curious',
  'surprised',
  'natural',
  'professional',
  'tense',
  'epic',
  'thoughtful',
  'warm',
]);
export type Emotion = z.infer<typeof emotion>;
export const emotionVoices = z
  .partialRecord(emotion, z.string().refine(isCloneId))
  .refine((map) => Object.keys(map).length > 0, '请至少指定一种情绪');
export type EmotionVoices = z.infer<typeof emotionVoices>;

export const qwenSeed = z.number().int().min(0).max(4294967295);
