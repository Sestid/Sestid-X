import { z } from 'zod';
import type { Line } from './audio.ts';
import { isCloneId } from './voices.ts';
import { signoffId } from './signoff.ts';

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

function inferTone(text: string): Emotion {
  if (/[？?][”’」』）]*$/u.test(text)) return 'curious';
  if (/危机|危险|失控|意外发生|倒计时/.test(text)) return 'tense';
  if (/里程碑|人类首次|创造历史/.test(text)) return 'epic';
  if (/[！!]$|没想到|竟然/.test(text)) return 'surprised';
  if (/\d|数据显示|研究发现/.test(text)) return 'professional';
  return 'natural';
}

// Read the whole sentence before classifying a hook split across multiple captions.
export function voiceRuns(lines: Line[], main: string, mapping: EmotionVoices, summaryId?: string) {
  const runs: { id: string; lines: Line[] }[] = [];
  const sentences: Line[][] = [];
  for (const [index, line] of lines.entries()) {
    const previous = lines[index - 1];
    if (
      !previous ||
      line.id === signoffId ||
      line.id === summaryId ||
      /[。！？!?；;…][”’」』）]*$/u.test(previous.speak || previous.text)
    )
      sentences.push([]);
    sentences.at(-1)!.push(line);
  }
  for (const sentence of sentences) {
    const first = sentence[0];
    const tone =
      first.emotion ??
      (first.id === signoffId
        ? 'warm'
        : first.id === summaryId
          ? 'thoughtful'
          : inferTone(sentence.map((l) => l.text).join('')));
    const conflict = sentence.find((line) => line.emotion && line.emotion !== tone);
    if (conflict) throw Error('请在完整句首切换情绪，检查分镜 ' + conflict.id);
    const id = mapping[tone] ?? main;
    if (runs.at(-1)?.id !== id) runs.push({ id, lines: [] });
    runs.at(-1)!.lines.push(...sentence);
  }
  return runs;
}
