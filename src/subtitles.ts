const stamp = (ms: number) => new Date(ms).toISOString().slice(11, 23).replace('.', ',');
export function subtitles(captions: { startMs: number; endMs: number; text: string }[]) {
  return captions
    .map((c, i) => `${i + 1}\n${stamp(c.startMs)} --> ${stamp(c.endMs)}\n${c.text}\n`)
    .join('\n');
}
