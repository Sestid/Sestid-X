import type { Plan } from './contracts.ts';
export const dimensions = { '9x16': [1080, 1920], '3x4': [1080, 1440], '16x9': [1920, 1080] };
export const targets = [
  'Portrait',
  'Landscape',
  ...Object.keys(dimensions).flatMap((s) => ['A', 'B'].map((v) => 'Cover-' + s + '-' + v)),
];
export type Design = {
  focus?: string;
  title: string;
  credit: string;
  kicker: string;
  coverA: string;
  coverB: string;
  theme: string;
  accent?: string;
};
export type Props = Record<string, string | number | boolean>;
export type Registry = Record<string, Props>;

export function filmDefaults(
  identity: { brand: string; color: string },
  d: Design,
  shots: {
    id: string;
    headline?: string;
    detail?: string;
    media?: Plan['lines'][number]['media'];
    text?: string;
    highlights?: string[];
  }[] = [],
  branded = true,
): Registry {
  const fields = Object.fromEntries(
    shots.flatMap((s) => [
      ['heading_' + s.id, s.headline || d.title],
      ['note_' + s.id, s.detail || ''],
      ...(branded
        ? [
            [
              'emphasis_' + s.id,
              (
                s.highlights ??
                s.text?.match(/\d+(?:\.\d+)?(?:%|美元|小时|公斤|秒|次|年|万|亿)?/g) ??
                []
              ).join('|'),
            ],
          ]
        : []),
      ...(s.media
        ? [
            ['showMedia_' + s.id, true],
            ['mediaCaption_' + s.id, s.media.caption],
            ['focusX_' + s.id, s.media.focusX],
            ['focusY_' + s.id, s.media.focusY],
            ['fillMedia_' + s.id, s.media.fit === 'cover'],
          ]
        : []),
    ]),
  );
  return Object.fromEntries(
    targets.map((id) => {
      const b = id.endsWith('-B');
      return [
        id,
        {
          title: id.startsWith('Cover') ? (b ? d.coverB : d.coverA) : d.title,
          accent: branded ? identity.color : d.accent || (b ? '#55e6cf' : '#ffac55'),
          ...(branded && !id.startsWith('Cover') ? { highlightColor: '#FFD167' } : {}),
          offsetX: 0,
          offsetY: 0,
          zoom: 1,
          showCaptions: true,
          brand: identity.brand,
          credit: d.credit,
          ...(id.startsWith('Cover') ? {} : fields),
        },
      ];
    }),
  );
}

export function compositionSizes() {
  const sizes: Record<string, number[]> = { Portrait: [1080, 1920], Landscape: [1920, 1080] };
  for (const [k, v] of Object.entries(dimensions))
    for (const label of ['A', 'B']) sizes['Cover-' + k + '-' + label] = v;
  return sizes;
}
