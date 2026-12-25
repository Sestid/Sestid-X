import React from 'react';
import {
  AbsoluteFill,
  Img,
  Sequence,
  Interactive,
  interpolate,
  random,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { Audio, Video } from '@remotion/media';
import { zColor } from '@remotion/zod-types';
import { z } from 'zod';
import { Diagram } from './Diagram';
import { Orbit } from './Orbit';
import { Scenes } from './Scenes';
import { ArticleArt, articleFields } from './Article';
import film from './film.json';
import { musicGain } from './soundGain';
type SoundData = { tracks: string[]; duck: number[] };
const sound = (film as { sound?: SoundData | null }).sound;
const gain = () => z.number().min(0).max(1).step(0.01);
const soundFields = sound
  ? {
      voiceVolume: gain(),
      musicEnabled: z.boolean(),
      musicTrack: z.enum(sound.tracks as [string, ...string[]]),
      musicVolume: gain(),
      duckingStrength: gain(),
      sfxEnabled: z.boolean(),
      sfxVolume: gain(),
      outroVolume: gain(),
    }
  : {};
type Mixer = {
  voiceVolume: number;
  musicEnabled: boolean;
  musicTrack: string;
  musicVolume: number;
  duckingStrength: number;
  sfxEnabled: boolean;
  sfxVolume: number;
  outroVolume: number;
};
function Soundtrack({ p }: { p: Style }) {
  const frame = useCurrentFrame();
  if (!sound) return <Audio src={staticFile('mix.wav')} />;
  const mix = p as Style & Mixer;
  const level = musicGain(frame, film.bodyFrames, sound.duck, mix.musicVolume, mix.duckingStrength);
  return (
    <>
      <Audio name="口播" src={staticFile('mix.wav')} volume={mix.voiceVolume} />
      {mix.musicEnabled && (
        <Audio
          name="背景音乐"
          src={staticFile('sound/' + mix.musicTrack + '.mp3')}
          volume={level}
          loop
        />
      )}
      {mix.sfxEnabled && (
        <Audio name="动作音效" src={staticFile('sound/effects.wav')} volume={mix.sfxVolume} />
      )}
    </>
  );
}

export const schema = z.object({
  title: z.string(),
  accent: zColor(),
  offsetX: z.number().min(-220).max(220).step(1),
  offsetY: z.number().min(-220).max(220).step(1),
  zoom: z.number().min(0.6).max(1.35).step(0.01),
  showCaptions: z.boolean(),
  brand: z.string(),
  credit: z.string(),
});
export const movieSchema = schema
  .extend({ highlightColor: zColor() })
  .extend(articleFields)
  .extend(soundFields)
  .extend(
    Object.fromEntries(
      film.timeline.flatMap((s) => [
        ['heading_' + s.id, z.string()],
        ['note_' + s.id, z.string()],
        ['emphasis_' + s.id, z.string()],
      ]),
    ) as Record<`heading_${string}` | `note_${string}` | `emphasis_${string}`, z.ZodString>,
  );
export type Style = z.infer<typeof schema>;
const font = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const fit = (text: string, width: number, size: number) =>
  Math.min(
    size,
    Math.floor(
      width /
        Math.max(
          1,
          ...text
            .split('\n')
            .map((row) => [...row].reduce((n, c) => n + (/[^\x00-\xff]/.test(c) ? 1 : 0.66), 0)),
        ),
    ),
  );
const stars = Array.from({ length: 118 }, (_, i) => (
  <circle
    key={i}
    cx={random('sx' + i) * 1920}
    cy={random('sy' + i) * 1920}
    r={random(i) * 2.2 + 0.55}
    opacity={0.13 + random('o' + i) * 0.45}
    fill={i % 3 ? '#ff9147' : '#ffe1bc'}
  />
));
function Base({ p }: { p: Style }) {
  const { width, height } = useVideoConfig(),
    wide = width > height;
  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(ellipse at 68% 42%,#341d19 0%,#151318 45%,#08090e 88%)',
        fontFamily: font,
        color: 'white',
      }}
    >
      <svg width={width} height={height}>
        <defs>
          <pattern id="circuit-grid" width="96" height="96" patternUnits="userSpaceOnUse">
            <path
              d="M0 96V0H96"
              stroke="#ffd4ad"
              strokeOpacity=".065"
              fill="none"
              strokeWidth="2"
            />
          </pattern>
          <linearGradient id="copper">
            <stop stopColor="#ff6f28" />
            <stop offset=".26" stopColor="#ffe0a0" />
            <stop offset=".67" stopColor="#b14f25" />
            <stop offset="1" stopColor="#fc7d28" />
          </linearGradient>
        </defs>
        <rect width="100%" height="100%" fill="url(#circuit-grid)" />
        {stars}
      </svg>
      <div
        style={{
          position: 'absolute',
          left: '7%',
          right: '7%',
          top: wide ? '8%' : '7%',
          height: 65,
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <Img
          src={staticFile('brand/logo.png')}
          style={{
            width: 106,
            height: 106,
            marginLeft: -12,
            marginRight: -6,
            filter: 'drop-shadow(0 0 10px #ff550035)',
          }}
        />
        <div
          style={{
            fontSize: 36,
            fontFamily: 'Arial',
            fontWeight: 900,
            letterSpacing: 2.5,
            whiteSpace: 'nowrap',
          }}
        >
          {p.brand.endsWith(' X') ? (
            <>
              {p.brand.slice(0, -1)}
              <span style={{ color: '#ff652f' }}>X</span>
            </>
          ) : (
            p.brand
          )}
        </div>
        <svg
          style={{ flex: 1, margin: '0 12px' }}
          width="100%"
          height="24"
          viewBox="0 0 440 24"
          preserveAspectRatio="none"
        >
          <path
            d="M4 6H84L98 18H437"
            stroke="url(#copper)"
            strokeWidth="2"
            fill="none"
            opacity=".68"
          />
          <circle cx="5" cy="6" r="4" fill="#ffb16d" />
        </svg>
        <div
          style={{
            fontSize: fit(film.kicker, wide ? 650 : 414, 28),
            letterSpacing: 1,
            fontWeight: 600,
            color: '#efc4a4',
          }}
        >
          {film.kicker}
        </div>
      </div>
    </AbsoluteFill>
  );
}
function Art({
  p,
  kind,
  t,
  cover = false,
  n = 0,
}: {
  p: Style;
  kind: string;
  t: number;
  cover?: boolean;
  n?: number;
}) {
  const { width, height } = useVideoConfig(),
    wide = width > height;
  const data = film.timeline[n] as {
    labels?: string[];
    values?: number[];
    unit?: string;
    headline?: string;
  };
  const size = wide ? 1040 : 1000;
  return (
    <div
      style={{
        position: 'absolute',
        width: size,
        height: size * 0.8,
        left: wide ? 823 : 40,
        top: wide ? 90 : height * (cover ? 0.35 : 0.29),
        translate: `${p.offsetX}px ${p.offsetY}px`,
        scale: p.zoom * (wide ? 0.88 : height === 1440 ? 0.84 : 1),
      }}
    >
      {['impact', 'orbit', 'light', 'poster'].includes(kind) && film.theme === 'orbit' ? (
        <Orbit kind={kind} color={p.accent} t={t} />
      ) : (
        <Diagram
          t={t}
          color={p.accent}
          kind={kind}
          labels={
            cover
              ? [(film as { focus?: string }).focus || p.brand]
              : data.labels || [data.headline || p.title]
          }
          values={data.values || []}
          unit={data.unit || ''}
        />
      )}
    </div>
  );
}
export function Shot({ p, n }: { p: Style; n: number }) {
  const frame = useCurrentFrame(),
    { width, height } = useVideoConfig(),
    wide = width > height;
  const item = film.timeline[n],
    holding = item.id === 'SestidSignoff',
    t = holding ? 1 : Math.min(1, frame / Math.max(1, item.frames - 1));
  if (holding && (item as {fixedSignoff?: boolean}).fixedSignoff)
    return (
      <Video
        muted
        src={staticFile(width > height ? 'brand/signoff-16x9.mp4' : 'brand/signoff-9x16.mp4')}
        style={{ width: '100%', height: '100%' }}
      />
    );
  const show = holding ? 1 : interpolate(frame, [0, 12], [0, 1], { extrapolateRight: 'clamp' });
  const props = p as Style & Record<string, unknown>;
  const headline = String(props['heading_' + item.id] ?? item.headline ?? p.title);
  const note = String(props['note_' + item.id] ?? item.detail ?? '');
  return (
    <AbsoluteFill>
      <ArticleArt
        n={n}
        p={props}
        art={(i, phase) => <Art p={p} n={i} kind={film.timeline[i].kind} t={phase} />}
      >
        <Art p={p} n={n} kind={item.kind || 'orbit'} t={t} />
      </ArticleArt>
      <div
        style={{
          position: 'absolute',
          top: wide ? 305 : height * 0.157,
          left: '7%',
          width: wide ? 750 : 900,
        }}
      >
        <div
          style={{
            fontSize: fit(p.title, wide ? 710 : 880, wide ? 50 : 48),
            fontWeight: 650,
            letterSpacing: 1,
          }}
        >
          {p.title}
        </div>
        <div
          style={{
            fontSize: fit(headline, wide ? 735 : 882, wide ? 115 : 123),
            lineHeight: 1.28,
            fontWeight: 900,
            letterSpacing: -2,
            color: p.accent,
            translate: `0 ${(1 - show) * 25}px`,
          }}
        >
          {headline}
        </div>
        <div
          style={{
            display: 'flex',
            gap: 18,
            alignItems: 'center',
            color: '#f0d8c6',
            fontSize: fit(note, wide ? 660 : 800, 36),
            fontWeight: 550,
            marginTop: 12,
          }}
        >
          <div style={{ height: 4, width: 50 * show, background: p.accent }} />
          {note}
        </div>
      </div>
    </AbsoluteFill>
  );
}
function Caption({ p }: { p: Style }) {
  const frame = useCurrentFrame(),
    { fps, width, height } = useVideoConfig(),
    wide = width > height;
  const ms = (frame / fps) * 1000;
  const c = film.captions.find((c) => ms >= c.startMs && ms < c.endMs);
  if (!c) return null;
  const mid = ((c.startMs + c.endMs) * fps) / 2000;
  const line = film.timeline.find((s) => s.from <= mid && mid < s.from + s.frames);
  const props = p as Style & Record<string, string>;
  const words = (props['emphasis_' + line?.id] || '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const segments: React.ReactNode[] = [];
  for (let i = 0; i < c.text.length;) {
    const match = words.find((w) => c.text.startsWith(w, i));
    if (!match) {
      segments.push(c.text[i++]);
      continue;
    }
    segments.push(
      <span
        key={i}
        style={{
          fontWeight: 900,
          color: props.highlightColor || '#FFD167',
          textShadow: '0 0 17px #ff6b174a,0 4px 8px #000',
        }}
      >
        {match}
      </span>,
    );
    i += match.length;
  }
  return (
    <div
      style={{
        position: 'absolute',
        left: '8%',
        width: '84%',
        bottom: wide ? '13%' : '20%',
        textAlign: 'center',
        fontWeight: 650,
        fontSize: wide ? 51 : 53,
        color: '#fff7ee',
        lineHeight: 1.45,
        textShadow: '0 4px 12px #000',
        textWrap: 'balance',
      }}
    >
      {segments}
    </div>
  );
}
function Progress({ p }: { p: Style }) {
  const frame = useCurrentFrame(),
    { durationInFrames } = useVideoConfig();
  return (
    <div style={{ position: 'absolute', bottom: '7%', right: '7%', display: 'flex', gap: 9 }}>
      {film.timeline.map((s, i) => (
        <div
          key={i}
          style={{
            background: '#51382c',
            width: Math.min(60, 270 / film.timeline.length),
            height: 6,
          }}
        >
          <div
            style={{
              background: p.accent,
              height: 6,
              width: Math.max(0, Math.min(100, (100 * (frame - s.from + 1)) / s.frames)) + '%',
            }}
          />
        </div>
      ))}
    </div>
  );
}
function Main({ p }: { p: Style }) {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ opacity: Math.min(1, (film.bodyFrames - frame) / 7) }}>
      <Base p={p} />
      <Scenes p={p} />
      {p.showCaptions && <Caption p={p} />}
      <Progress p={p} />
      <Soundtrack p={p} />
    </AbsoluteFill>
  );
}
export const Movie = (p: Style) => {
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ fontFamily: font, color: '#fff6ef', background: '#08090e' }}>
      <Sequence name="正文与口播" durationInFrames={film.bodyFrames}>
        <Main p={p} />
      </Sequence>
      <Sequence name="Sestid X 品牌片尾" from={film.bodyFrames} durationInFrames={film.outroFrames}>
        <Video
          volume={sound ? (p as Style & Mixer).outroVolume : 1}
          src={staticFile(width > height ? 'brand/end-16x9.mp4' : 'brand/end-9x16.mp4')}
          style={{ width: '100%', height: '100%' }}
        />
      </Sequence>
    </AbsoluteFill>
  );
};
export const Cover = (p: Style) => {
  const { width, height, id } = useVideoConfig(),
    wide = width > height,
    b = id.endsWith('B');
  const rows = p.title.split('\n');
  return (
    <AbsoluteFill style={{ fontFamily: font, color: 'white' }}>
      <Base p={p} />
      <Art
        p={p}
        kind={b ? (film.theme === 'orbit' ? 'light' : 'question') : 'poster'}
        t={0.94}
        cover
      />
      <Interactive.Div
        name="封面标题"
        style={{
          position: 'absolute',
          left: '7%',
          top: wide ? '30%' : '15%',
          fontWeight: 900,
          lineHeight: 1.15,
          fontSize: fit(p.title, wide ? 780 : 915, wide ? 145 : height < 1500 ? 125 : 155),
          letterSpacing: -3,
          textShadow: '0 8px 18px #160c08',
        }}
      >
        {rows.map((r, i) => (
          <div key={i} style={{ color: i === rows.length - 1 ? p.accent : 'white' }}>
            {r}
          </div>
        ))}
      </Interactive.Div>
    </AbsoluteFill>
  );
};
