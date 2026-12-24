import { z } from 'zod';
const number = z.number(),
  bool = z.boolean();
const fieldRules = [
  [
    /^title$/,
    z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((s) => s.split('\n').length <= 2),
  ],
  [/^(accent|highlightColor)$/, z.string().regex(/^#[a-f0-9]{6}$/i)],
  [/^offset[XY]$/, number.min(-220).max(220)],
  [/^zoom$/, number.min(0.6).max(1.35)],
  [/^(voiceVolume|musicVolume|sfxVolume|outroVolume|duckingStrength)$/, number.min(0).max(1)],
  [/^(showCaptions|sfxEnabled|musicEnabled|showMedia_.+|fillMedia_.+)$/, bool],
  [/^focus[XY]_.+$/, number.min(0).max(100)],
  [/^mediaCaption_.+$/, z.string().max(22)],
  [/^(heading_|note_|emphasis_).+$/, z.string().max(160)],
] as const;

export function validEdit(key: string, value: unknown, tracks: string[]) {
  if (key === 'musicTrack') return typeof value === 'string' && tracks.includes(value);
  return fieldRules.find(([re]) => re.test(key))?.[1].safeParse(value).success ?? false;
}
