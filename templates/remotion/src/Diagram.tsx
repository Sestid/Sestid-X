import React from 'react';
import { interpolate } from 'remotion';

type Props = {
  t: number;
  kind: string;
  color: string;
  labels: string[];
  values: number[];
  unit: string;
};
const mix = (a: number, b: number, t: number) =>
  interpolate(t, [0, 1], [a, b], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
const ink = '#fff4e9';
export function Diagram({ t, kind, color, labels, values, unit }: Props) {
  const nodes = labels.slice(0, 4);
  const poster = kind === 'poster',
    question = kind === 'question';
  const label = (s: string, x: number, y: number, max: number, size = 49, c = ink) => (
    <text
      textAnchor="middle"
      x={x}
      y={y}
      fontWeight={700}
      fontSize={Math.min(size, max / Math.max(1, [...s].length))}
      fill={c}
    >
      {s}
    </text>
  );
  const span = (i: number) => 500 + (i - (nodes.length - 1) / 2) * 225;
  const step = t * (nodes.length - 0.2);
  const line = kind === 'timeline' || kind === 'process';
  return (
    <svg viewBox="0 0 1000 800" width="100%" height="100%">
      <defs>
        <pattern width="38" height="38" id="dots" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r="2.2" fill="#ffbf8e" opacity=".26" />
        </pattern>
        <linearGradient id="bar">
          <stop stopColor={color} stopOpacity=".25" />
          <stop offset="1" stopColor={color} />
        </linearGradient>
        <radialGradient id="glow">
          <stop stopColor={color} stopOpacity=".28" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="45" y="80" width="910" height="630" fill="url(#dots)" />
      <circle cx="500" cy="385" r="380" fill="url(#glow)" />
      {line ? (
        <g>
          <path d="M100 390H900" stroke="#aa8063" strokeWidth={4} />
          <path d={`M100 390H${mix(100, 900, t * 1.3)}`} stroke={color} strokeWidth={7} />
          {nodes.map((s, i) => {
            const x = span(i),
              y = i % 2 ? 538 : 230,
              progress = mix(0, 1, step - i + 0.45);
            return (
              <g key={i}>
                <path
                  d={`M${x} 390V${mix(390, y, progress)}`}
                  stroke={color}
                  strokeWidth={3}
                  strokeDasharray="8 8"
                />
                <circle
                  cx={x}
                  cy="390"
                  r={28 + progress * 22}
                  fill={progress > 0.6 ? color : '#60402c'}
                />
                {label(String(i + 1), x, 404, 70, 39, '#1c0c05')}
                <g opacity={0.38 + progress * 0.62}>{label(s, x, y + (i % 2 ? 48 : -16), 340, 48)}</g>
              </g>
            );
          })}
        </g>
      ) : kind === 'compare' && values.length === nodes.length ? (
        <g>
          {nodes.map((s, i) => {
            const y = 370 + (i - (nodes.length - 1) / 2) * 153;
            const end = (680 * values[i]) / Math.max(1, ...values);
            return (
              <g key={i}>
                <text x="105" y={y - 25} fill={ink} fontWeight="bold" fontSize="38">
                  {s}
                </text>
                <rect x="105" y={y} rx="12" width="678" height="38" fill="#553425" />
                <rect
                  x="105"
                  y={y}
                  rx="12"
                  width={end * mix(0, 1, 2 * t - i * 0.18)}
                  height="38"
                  fill="url(#bar)"
                />
                {label(values[i] + unit, 865, y + 31, 150, 44, color)}
              </g>
            );
          })}
        </g>
      ) : kind === 'evidence' ? (
        <g transform={`translate(0 ${mix(40, 0, t * 4)})`}>
          <path d="M142 120H770L858 208V661H142Z" fill="#fff4e9" />
          <path d="M770 120V208H858" fill="#d8ad86" />
          <path d="M208 210H486" stroke="#6e3a1b" strokeWidth="18" />
          {nodes.map((s, i) => (
            <g key={i}>
              <rect
                x="194"
                y={270 + 90 * i}
                width={610 * mix(0, 1, step - i + 0.2)}
                height={61}
                fill={color}
                opacity=".72"
              />
              {label(s, 500, 316 + 90 * i, 570, 45, '#2c180e')}
            </g>
          ))}
        </g>
      ) : (
        <g>
          {[310, 263, 207].map((r, i) => (
            <circle
              key={r}
              cx="500"
              cy="385"
              r={r}
              fill="none"
              stroke={i === 1 ? color : '#e4a06b'}
              strokeOpacity={0.88 - i * 0.12}
              strokeWidth={i === 1 ? 7 : 2}
              strokeDasharray={i === 1 ? '430 81' : '5 15'}
              strokeDashoffset={t * 360 * (i % 2 ? -1 : 1)}
            />
          ))}
          {Array.from({ length: 10 }, (_, i) => (
            <g transform={`rotate(${36 * i + t * 36} 500 385)`} key={i}>
              <circle cx="500" cy="76" r={i % 2 ? 6 : 12} fill={i % 2 ? ink : color} />
            </g>
          ))}
          {question
            ? label('?', 500, 500, 400, 340, color)
            : label(nodes[0] || 'X', 500, 410, 430, poster ? 160 : 102)}
          {!poster &&
            !question &&
            nodes.slice(1).map((s, i) => (
              <g key={i} opacity={mix(0, 1, t * 5 - i)}>
                <rect
                  x={span(i) + 10}
                  y="578"
                  rx="30"
                  width="202"
                  height="74"
                  fill="#351c18"
                  stroke={color}
                  strokeWidth="2"
                />
                {label(s, span(i) + 111, 626, 182, 35)}
              </g>
            ))}
        </g>
      )}
    </svg>
  );
}
