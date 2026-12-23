// The same gain curve is used by the Studio player and the WAV stem exporter.
export function musicGain(
  frame: number,
  bodyFrames: number,
  duck: number[],
  volume: number,
  strength: number,
) {
  if (frame < 0 || frame >= bodyFrames) return 0;
  const fade = Math.min(
    1,
    (frame + 1) / 5,
    (bodyFrames - frame - 1) / Math.min(24, bodyFrames / 3),
  );
  return volume * fade * (1 - strength * (duck[frame] ?? 0));
}
