import React from 'react';
import { random } from 'remotion';

const tau = Math.PI * 2;
const ring = (r: number, a: number) => [Math.cos(a) * r, Math.sin(a) * r];
function Rock({ size, hot = false }: { size: number; hot?: boolean }) {
  const rad = Array.from({ length: 25 }, (_, i) => ring(92 + random(i) * 12, (i * tau) / 25));
  const palette = hot
    ? ['#ffefb6', '#ffb064', '#e45b31', '#842924', '#431b25']
    : ['#fce5cf', '#bf9c86', '#866048', '#4a2f24', '#211614'];
  const id = hot ? 'hot' : 'cool';
  return (
    <g transform={`scale(${size / 100})`}>
      <defs>
        <radialGradient id={id} cx=".18" cy=".14" r=".88">
          {palette.map((c, i) => (
            <stop key={i} offset={i / 4} stopColor={c} />
          ))}
        </radialGradient>
        <clipPath id={'edge' + id}>
          <polygon points={rad.join(' ')} />
        </clipPath>
      </defs>
      <g clipPath={`url(#edge${id})`}>
        <rect x="-102" y="-102" width="204" height="204" fill={`url(#${id})`} />
        {Array.from({ length: 90 }, (_, i) => {
          const x = random('x' + i) * 200 - 100,
            y = random('y' + i) * 200 - 100,
            r = 3 + random('r' + i) * 23;
          return (
            <path
              key={i}
              d={`M${x} ${y}l${r} ${-r * 0.5}l${r * 0.4} ${r * 0.9}Z`}
              fill={i % 3 ? '#180d08' : '#fff'}
              opacity={random('a' + i) * 0.18}
            />
          );
        })}
        {Array.from({ length: 26 }, (_, i) => {
          const x = random('cx' + i) * 170 - 85,
            y = random('cy' + i) * 170 - 85,
            r = 2 + random(i * 12) * 9;
          return (
            <g key={i} transform={`translate(${x} ${y}) rotate(${x * 0.7})`}>
              <ellipse cy="1.6" rx={r} ry={r * 0.8} fill="#ffffff" opacity=".17" />
              <ellipse rx={r} ry={r * 0.8} fill="#100a08" opacity=".48" />
            </g>
          );
        })}
      </g>
    </g>
  );
}
export function Orbit({ kind, t, color }: { kind: string; t: number; color: string }) {
  const light = kind === 'light',
    hit = kind === 'impact',
    cover = kind === 'poster';
  const angle = cover ? -0.82 : hit ? -0.56 : light ? t * tau * 1.55 : t * tau - 0.56;
  const x = light ? 415 * Math.cos(angle) : 395 * Math.cos(angle);
  const y = light ? 0 : 218 * Math.sin(angle);
  const blast = Math.min(1, Math.max(0, (t - 0.43) * 2.6));
  const moon = (
    <g transform={`translate(${x} ${y}) rotate(${t * 75})`}>
      <Rock size={cover ? 88 : 65} hot />
    </g>
  );
  const wave = (v: number) =>
    616 +
    Math.pow(Math.max(0, Math.sin(v * tau * 1.55)), 20) * 95 +
    Math.pow(Math.max(0, -Math.sin(v * tau * 1.55)), 20) * 48;
  return (
    <svg width="100%" height="100%" viewBox="0 0 1000 800">
      <defs>
        <radialGradient id="haze">
          <stop stopColor="#db5c27" stopOpacity=".44" />
          <stop offset="1" stopColor="#c33e15" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g transform={light ? 'translate(500 300)' : 'translate(500 391) rotate(-20)'}>
        <circle r="475" fill="url(#haze)" />
        {[269, 322, 432].map((r) => (
          <circle
            key={r}
            r={r}
            fill="none"
            stroke="#cb8058"
            strokeOpacity=".32"
            strokeWidth="1.5"
            strokeDasharray="4 11"
          />
        ))}
        {Array.from({ length: 96 }, (_, i) => (
          <path
            key={i}
            transform={`rotate(${i * 3.75})`}
            d={i % 4 ? 'M0 -349v8' : 'M0 -355v20'}
            stroke="#efa979"
            strokeWidth="2"
            opacity=".55"
          />
        ))}
        {!light && (
          <ellipse rx="395" ry="218" fill="none" stroke="#f0bc92" strokeOpacity=".67" strokeWidth="2" />
        )}
        {light && Math.sin(angle) < 0 && moon}
        <g transform={`rotate(${t * 8})`}>
          <Rock size={light ? 165 : 193} />
        </g>
        {!light && <path d="M-395 0A395 218 0 0 0 395 0" stroke="#fff2e9" fill="none" strokeWidth="3" />}
        {!light &&
          Array.from({ length: 35 }, (_, i) => (
            <circle
              key={i}
              cx={395 * Math.cos(angle - i * 0.018)}
              cy={218 * Math.sin(angle - i * 0.018)}
              r={(35 - i) * 0.27}
              fill={color}
              opacity={1 - i / 35}
            />
          ))}
        {(!light || Math.sin(angle) >= 0) && moon}
        {hit && (
          <g transform={`translate(${x} ${y})`}>
            {t < 0.43 && (
              <g
                transform={`translate(${-285 * (1 - t / 0.43)} ${-65 - 80 * (1 - t / 0.43)}) rotate(-45)`}
              >
                <path d="M-83 0H83M0 0V54" stroke="white" strokeWidth="4" />
                <path
                  d="M-76 -17h51v34h-51zM25 -17h51v34H25z"
                  fill="#dc5324"
                  stroke="#ffd2a1"
                  strokeWidth="3"
                />
                <rect x="-16" y="-20" width="32" height="40" fill="#ffe6af" />
              </g>
            )}
            {t >= 0.43 && (
              <g opacity={1 - blast}>
                <circle r={70 + blast * 150} stroke={color} strokeWidth={7 - 6 * blast} fill="none" />
                {Array.from({ length: 35 }, (_, i) => (
                  <path
                    key={i}
                    transform={`rotate(${i * 137})`}
                    d={`M0 ${70 + blast * (100 + random(i) * 200)}v${10 + random(i) * 50}`}
                    stroke={color}
                    strokeWidth="4"
                  />
                ))}
              </g>
            )}
          </g>
        )}
      </g>
      {light && (
        <g>
          <path d="M65 616H935" stroke="#985a3b" strokeWidth="2" strokeDasharray="8 8" />
          <polyline
            points={Array.from({ length: Math.floor(t * 400) + 1 }, (_, i) => [
              65 + i * 2.175,
              wave(i / 400),
            ]).join(' ')}
            stroke={color}
            strokeWidth="7"
            fill="none"
          />
          <circle cx={65 + 870 * t} cy={wave(t)} r="10" fill="white" />
          {t > 0.84 && <path d="M205 724v36m0 -18h561m0 -18v36" stroke="white" strokeWidth="3" />}
        </g>
      )}
    </svg>
  );
}
