import React from 'react';
import { Img, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Video } from '@remotion/media';
import { z } from 'zod';
import film from './film.json';

type Asset = { id: string; kind: 'image' | 'video'; width: number; height: number; frames: number };
type Shot = {
  id: string;
  frames: number;
  media?: {
    id: string;
    caption: string;
    fit: 'contain' | 'cover';
    focusX: number;
    focusY: number;
    startSec: number;
  };
};
const assets = (film as unknown as { article?: Asset[] }).article || [];
const shots: Shot[] = film.timeline as unknown as Shot[];
export const articleFields = Object.fromEntries(
  shots
    .filter((s) => s.media)
    .flatMap((s) => [
      ['showMedia_' + s.id, z.boolean()],
      ['mediaCaption_' + s.id, z.string().max(22)],
      ['focusX_' + s.id, z.number().min(0).max(100)],
      ['focusY_' + s.id, z.number().min(0).max(100)],
      ['fillMedia_' + s.id, z.boolean()],
    ]),
);
const smooth = (x: number) => {
  const v = Math.min(1, Math.max(0, x));
  return v * v * (3 - 2 * v);
};
const file = (a: Asset) => staticFile('article/' + a.id + (a.kind === 'image' ? '.jpg' : '.mp4'));

export function ArticleArt({
  n,
  p,
  children,
  art,
}: {
  n: number;
  p: Record<string, unknown>;
  children: React.ReactNode;
  art: (n: number, t: number) => React.ReactNode;
}) {
  const f = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const shot = shots[n],
    media = shot.media;
  const asset = assets.find((a) => a.id === media?.id);
  if (!media || !asset || p['showMedia_' + shot.id] === false) return <>{children}</>;
  const wide = width > height,
    video = asset.kind === 'video';
  const offset = Math.round(media.startSec * fps);
  const length = Math.min(shot.frames, video ? asset.frames - offset : Infinity);
  if (f >= length || length < 2) return <>{children}</>;
  const fade = Math.min(Math.round(fps * 0.4), Math.floor(length / 3));
  const t = f / Math.max(1, length - 1);
  // Adjacent photos dissolve directly. A short clip hands back to the original graphic.
  const photo = (i: number) => {
    const item = shots[i];
    if (!item?.media || p['showMedia_' + item.id] === false) return;
    return assets.find((a) => a.id === item.media?.id && a.kind === 'image');
  };
  const active = (i: number) => Boolean(shots[i]?.media && p['showMedia_' + shots[i].id] !== false);
  const next = length === shot.frames && photo(n + 1);
  const last = shots[n - 1];
  const prevAsset = assets.find((a) => a.id === last?.media?.id);
  const previous =
    !video &&
    active(n - 1) &&
    prevAsset &&
    (prevAsset.kind === 'image' ||
      prevAsset.frames - Math.round(last.media!.startSec * fps) >= last.frames);
  const enter = previous || n === 0 ? 1 : smooth((f + 1) / Math.max(1, fade));
  const exit =
    next || (n === shots.length - 1 && length === shot.frames)
      ? 1
      : smooth((length - 1 - f) / Math.max(1, fade));
  const blend = next ? smooth(1 - (length - 1 - f) / Math.max(1, fade)) : 0;
  const opacity = enter * exit;
  const underlay =
    enter < 1 && n > 0
      ? active(n - 1)
        ? null
        : art(n - 1, 1)
      : exit < 1 && length === shot.frames && shots[n + 1]
        ? active(n + 1)
          ? null
          : art(n + 1, 0)
        : children;
  const accent = String(p.accent);
  const render = (a: Asset, s: Shot, phase: number) => {
    const m = s.media!;
    const fill = p['fillMedia_' + s.id] ?? m.fit === 'cover';
    const fx = Number(p['focusX_' + s.id] ?? m.focusX) / 100,
      fy = Number(p['focusY_' + s.id] ?? m.focusY) / 100;
    const boxW = wide ? 892 : 924,
      boxH = wide ? 608 : 694;
    const ratio = fill ? boxW / boxH : a.width / a.height;
    const w = Math.min(boxW, boxH * ratio),
      h = w / ratio;
    const x = (wide ? 1346 : 540) - w / 2,
      y = (wide ? 486 : 952) - h / 2;
    const scale =
      Math.max(w / a.width, h / a.height) *
      (a.kind === 'image' && fill ? 1.005 + 0.065 * smooth(phase) : 1);
    const sw = a.width * scale,
      sh = a.height * scale;
    const caption = String(p['mediaCaption_' + s.id] ?? m.caption);
    const captionOpacity =
      smooth((opacity - 0.72) / 0.28) * smooth(((s === shot ? 1 - blend : blend) - 0.5) * 2);
    const url = file(a);
    return (
      <div
        style={{
          position: 'absolute',
          left: x,
          top: y,
          width: w,
          height: h,
          transform:
            'translateY(' +
            (1 - enter) * 17 +
            'px) scale(' +
            (0.975 + enter * 0.025 + (a.kind === 'image' && !fill ? 0.016 * smooth(phase) : 0)) +
            ')',
        }}
      >
        {a.kind === 'image' && (
          <Img
            src={url}
            style={{
              position: 'absolute',
              width: w,
              height: h,
              opacity: 0.32,
              filter: 'blur(50px)',
              transform: 'scale(1.08)',
            }}
          />
        )}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            borderRadius: 24,
            boxShadow: '0 18px 56px #0007,0 0 0 2px #d4efff45',
          }}
        >
          <div
            style={{
              position: 'absolute',
              width: sw,
              height: sh,
              left: (w - sw) * fx,
              top: (h - sh) * fy,
            }}
          >
            {a.kind === 'video' ? (
              <Video
                src={url}
                muted
                trimBefore={offset}
                style={{ width: '100%', height: '100%' }}
              />
            ) : (
              <Img src={url} style={{ width: '100%', height: '100%' }} />
            )}
          </div>
        </div>
        <div
          style={{
            position: 'absolute',
            opacity: captionOpacity,
            top: h + 24,
            left: 0,
            right: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 15,
            whiteSpace: 'nowrap',
            justifyContent: 'center',
          }}
        >
          <div style={{ width: 34, height: 5, background: accent }} />
          <div
            style={{
              fontSize: Math.min(33, Math.floor((boxW - 64) / Math.max(1, caption.length))),
              color: '#fce1cc',
              fontWeight: 600,
            }}
          >
            {caption}
          </div>
        </div>
      </div>
    );
  };
  return (
    <>
      {opacity < 1 && (
        <div style={{ position: 'absolute', inset: 0, opacity: 1 - opacity }}>{underlay}</div>
      )}
      <div style={{ position: 'absolute', inset: 0, opacity }}>
        <div style={{ opacity: 1 - blend * blend }}>{render(asset, shot, t)}</div>
        {next && blend > 0 && <div style={{ opacity: blend }}>{render(next, shots[n + 1], 0)}</div>}
      </div>
    </>
  );
}
