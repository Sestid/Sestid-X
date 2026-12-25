import React from 'react';
import { useVideoConfig } from 'remotion';
import type { Style } from './Film';
import film from './film.json';
import { Bridge } from './Bridge';
import { Weekly } from './Weekly';
import { Biosphere } from './Biosphere';
import { Flight } from './Flight';

export function Showcase({
  p,
  kind,
  t,
  n = 0,
  cover = false,
  children,
}: {
  p: Style;
  kind: string;
  t: number;
  n?: number;
  cover?: boolean;
  children: React.ReactNode;
}) {
  const { width, height } = useVideoConfig();
  const id = (film as { illustration?: string }).illustration;
  if (!id) return <>{children}</>;
  const wide = width > height,
    size = wide ? 1040 : 1000;
  const weeklyCover = id === 'skills' && cover;
  return (
    <div
      style={{
        position: 'absolute',
        width: size,
        height: size * 0.8,
        left: wide ? (weeklyCover ? 866 : 823) : 40,
        top: wide ? 90 : height * (cover ? 0.35 : 0.29),
        translate: `${p.offsetX}px ${p.offsetY}px`,
        scale:
          p.zoom *
          (wide ? (weeklyCover ? 0.79 : 0.88) : height === 1440 ? 0.84 : 1),
      }}
    >
      {id === 'bridge' && (
        <Bridge
          n={n}
          t={t}
          cover={cover}
          alternate={kind === 'question'}
          color={p.accent}
        />
      )}
      {id === 'skills' && <Weekly n={n} t={t} kind={kind} />}
      {id === 'biosphere' && <Biosphere n={n} t={t} kind={kind} />}
      {id === 'starship' && (
        <Flight n={n} t={t} cover={cover} kind={kind} color={p.accent} />
      )}
    </div>
  );
}
