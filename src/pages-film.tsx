import { AbsoluteFill, Html5Video, useCurrentFrame, useVideoConfig } from 'remotion';
import type { Props } from './compose.ts';
import { editorData } from './editor-online.ts';

const { shots, sources } = editorData();
function Chapter({ p }: { p: Props }) {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames } = useVideoConfig();
  const i = shots.findIndex((s) => frame >= s.from && frame < s.from + s.frames);
  if (i < 0 || !p.showCaptions) return null;
  const wide = width > height;
  const title = String(p['heading_' + shots[i].id]);
  const color = String(p.accent);
  const size = Math.min(
    width * (wide ? 0.037 : 0.062),
    (width * 0.74) / Math.max(1, [...title].length),
  );
  return (
    <div
      style={{
        position: 'absolute',
        inset: '0 0 auto',
        height: height * (wide ? 0.2 : 0.13),
        background: 'linear-gradient(110deg,#111114,#251b19)',
        display: 'flex',
        alignItems: 'center',
        paddingInline: '6%',
        gap: width * 0.025,
        transform: 'translate(' + p.offsetX + 'px,' + p.offsetY + 'px) scale(' + p.zoom + ')',
      }}
    >
      <strong style={{ color, fontFamily: 'monospace', fontSize: width * (wide ? 0.035 : 0.053) }}>
        {String(i + 1).padStart(2, '0')}
      </strong>
      <span style={{ height: '32%', width: 3, background: color }} />
      <strong
        style={{
          fontSize: Math.max(22, size),
          fontFamily: 'sans-serif',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
          color: 'white',
        }}
      >
        {title}
      </strong>
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          height: 5,
          background: color,
          width: (100 * (frame + 1)) / durationInFrames + '%',
        }}
      />
    </div>
  );
}

export function Movie(p: Props) {
  const { width, height } = useVideoConfig();
  const src = sources![width > height ? 'Landscape' : 'Portrait'];
  return (
    <AbsoluteFill style={{ background: '#101114' }}>
      <Html5Video
        src={src}
        volume={Number(p.voiceVolume)}
        muted={p.voiceVolume === 0}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
      <Chapter p={p} />
    </AbsoluteFill>
  );
}
// Public examples have only video compositions.
export const Cover = Movie;
