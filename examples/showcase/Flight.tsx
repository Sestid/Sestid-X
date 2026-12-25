import React from 'react';
const cream = '#FFE0AD',
  ink = '#150d0a',
  gold = 'var(--gold)';
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ease = (x: number) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
const label = (s: string, x: number, y: number, size = 39, fill = 'white') => (
  <text x={x} y={y} textAnchor="middle" fontWeight="800" fontSize={size} fill={fill}>
    {s}
  </text>
);
const defs = (
  <defs>
    <linearGradient id="metal">
      {['#e4ae82', '#fff8ed', '#e3d7ce', '#907667', '#514542', '#ffddc1'].map((c, i) => (
        <stop key={c} offset={[0, 0.16, 0.35, 0.68, 0.93, 1][i]} stopColor={c} />
      ))}
    </linearGradient>
    <linearGradient id="day" x2=".35" y2="1">
      <stop stopColor="#fff9e1" />
      <stop offset=".04" stopColor="#ff9e4c" />
      <stop offset=".18" stopColor="#be4c1a" />
      <stop offset=".52" stopColor="#4c251b" />
      <stop offset="1" stopColor="#171116" />
    </linearGradient>
    <linearGradient id="exhaust" x2="0" y2="1">
      <stop stopColor="white" />
      <stop offset=".28" stopColor="#ffeb9c" />
      <stop offset=".62" stopColor="#ff7821" />
      <stop offset="1" stopColor="#ff4421" stopOpacity="0" />
    </linearGradient>
    <radialGradient id="glow">
      <stop stopColor="#d46323" stopOpacity=".44" />
      <stop offset="1" stopColor="#c04d16" stopOpacity="0" />
    </radialGradient>
    <pattern id="ribs" width="120" height="24" patternUnits="userSpaceOnUse">
      <path d="M0 1H120" stroke="#170b05" opacity=".4" strokeWidth="2" />
      <path d="M0 2H120" stroke="white" opacity=".4" />
    </pattern>
    <pattern id="mesh" width="20" height="34.64" patternUnits="userSpaceOnUse">
      <path
        d="M0 5.77L10 0L20 5.77V17.32L10 23.1L0 17.32ZM10 23.1V34.64"
        fill="none"
        stroke="#8e6653"
        strokeWidth="1"
      />
    </pattern>
  </defs>
);
function Vehicle({
  ship = true,
  flame = 0,
  t = 0,
}: {
  ship?: boolean;
  flame?: number;
  t?: number;
}) {
  const shell = ship ? 'M0 0Q-50 58 -50 157V535H50V157Q50 58 0 0Z' : 'M-50 0H50V535H-50Z';
  return (
    <g>
      {[-1, 1].map((side) => (
        <g key={side} transform={'scale(' + side + ' 1)'}>
          {ship ? (
            <path
              d="M39 85L76 154L77 196L39 181ZM42 321L102 486V547L39 525Z"
              fill="url(#metal)"
              stroke="#bd977d"
              strokeWidth="2"
            />
          ) : (
            <path d="M50 56H99L89 84H50ZM42 396L66 505V534H46Z" fill="url(#metal)" />
          )}
        </g>
      ))}
      <path d={shell} fill="url(#metal)" />
      <path d={shell} fill="url(#ribs)" />
      {ship ? (
        <>
          <path d="M1 1Q50 58 50 157V535H12V124Q12 54 1 1" fill="#30231f" />
          <path d="M1 1Q50 58 50 157V535H12V124Q12 54 1 1" fill="url(#mesh)" />
        </>
      ) : (
        <>
          <rect x="-50" width="100" y="8" height="34" fill={ink} />
          {range(8).map((i) => (
            <path key={i} stroke="#fff5dd" strokeWidth="5" d={'M' + (-47 + i * 13) + ' 8v34'} />
          ))}
          <path d="M-36 115V511M25 112V527" stroke="#ab8d73" strokeWidth="7" />
        </>
      )}
      <path d="M-50 510H50" stroke="#2c1c13" strokeWidth="7" />
      {[-1, 0, 1].map((i) => (
        <g key={i} transform={'translate(' + i * 30 + ' 535)'}>
          <path d="M-8 0H8L15 22H-15Z" fill="url(#metal)" />
          {flame > 0 && (
            <path
              transform={
                'translate(0 22) scale(1 ' + flame * (0.95 + 0.12 * Math.sin(90 * t + i)) + ')'
              }
              d="M-15 0H15L22 44L0 180L-21 37Z"
              fill="url(#exhaust)"
            />
          )}
        </g>
      ))}
    </g>
  );
}
function Dock({ ship, t }: { ship: boolean; t: number }) {
  const a = ease((t - 0.25) * 2),
    h = ship ? 298 : 175;
  return (
    <g>
      <g transform="translate(72 0)">
        {range(8).map((i) => (
          <path
            key={i}
            d={'M0 ' + (60 + i * 83) + 'l112 83H0l112 -83Z'}
            stroke="#9c6542"
            fill="#241b19"
            strokeWidth="7"
          />
        ))}
        <path d="M0 55V734M112 55V734" stroke="#d6ae8a" strokeWidth="14" />
        <path d="M-18 57H136V85H-18ZM-15 708H132V734H-15Z" fill="#e8c29b" />
        <rect
          x="-10"
          width="135"
          height="98"
          y={h - 50}
          fill="#714630"
          stroke="#d99d6d"
          strokeWidth="5"
        />
      </g>
      <g transform={'translate(314 ' + (114 - 62 * (1 - ease(t * 1.35))) + ') scale(.91)'}>
        <Vehicle ship={ship} t={t} flame={0.78 * (1 - a)} />
      </g>
      {[1, -1].map((s, i) => (
        <g key={i} transform={'translate(194 ' + h + ') rotate(' + s * (27 - 23 * a) + ')'}>
          <path
            d="M0 -15H223L235 6L0 18Z"
            fill={i ? gold : '#a96035'}
            stroke="#311b0f"
            strokeWidth="4"
          />
          <path
            d="M34 0H195"
            stroke="#210e0b"
            strokeDasharray="10 9"
            strokeWidth="7"
            opacity=".45"
          />
        </g>
      ))}
      <circle cx="174" cy={h} r="18" fill={ink} stroke={gold} strokeWidth="6" />
    </g>
  );
}
function Cargo() {
  return (
    <g stroke={cream} strokeWidth="4" strokeLinejoin="round">
      <path d="M-145 -85L0 -150L145 -85V95L0 160L-145 95Z" fill="#553727" />
      <path d="M-145 -85L0 -20L145 -85L0 -150Z" fill="#db9366" />
      <path d="M0 -20V160L145 95V-85Z" fill="#281f1e" />
      <path d="M-91 -58L54 -125L87 -111L-58 -44V28L-91 13Z" fill={gold} stroke="none" />
      <g transform="translate(74 41) skewY(-24)" stroke="none">
        {label('1 kg', 0, 0, 52)}
      </g>
    </g>
  );
}
function Grid({ t, n }: { t: number; n: number }) {
  const amount =
    n === 9 || n === 5
      ? Math.floor(99 * ease((t - 0.1) * 1.32))
      : n === 10
        ? 99
        : n === 6
          ? 99 - Math.floor(99 * ease(t * 1.7))
          : 0;
  return (
    <g transform="translate(55 138)">
      {range(100).map((i) => (
        <rect
          key={i}
          x={(i % 10) * 51}
          y={Math.floor(i / 10) * 51}
          rx="7"
          width="43"
          height="43"
          fill={i === 99 ? gold : i < amount ? '#41281c' : cream}
          stroke={i < amount ? '#6f4834' : 'none'}
          strokeWidth="2"
        />
      ))}
      <g transform="translate(719 245)">
        {label(
          n === 5 ? '降本目标' : n === 10 ? '剩下的成本' : n === 9 ? '假设省下' : '历史基准',
          0,
          -92,
          41,
          '#eed5bc',
        )}
        {label(n === 10 ? '1%' : n === 9 || n === 5 ? '99%' : '100%', 0, 42, 116, gold)}
        {label(
          n === 10 ? '185 美元' : n === 5 ? '至少降这么多' : n === 9 ? '还剩一格' : '一百格',
          0,
          126,
          42,
        )}
      </g>
      <path d="M486 487H717V411" stroke={gold} strokeWidth="4" fill="none" opacity={amount / 99} />
    </g>
  );
}
function Inspect({ t, tiles }: { t: number; tiles: boolean }) {
  return (
    <g>
      <g transform="translate(211 111)">
        <Vehicle />
      </g>
      <path
        d={tiles ? 'M244 387L589 197M244 387L589 619' : 'M213 650L554 230M213 650L672 632'}
        fill="none"
        stroke={gold}
        strokeWidth="3"
        strokeDasharray="10 11"
        strokeDashoffset={-t * 110}
      />
      <circle cx="680" cy="400" r="252" fill="#211a1a" stroke="#a17253" strokeWidth="4" />
      <circle
        cx="680"
        cy="400"
        r="269"
        fill="none"
        stroke={gold}
        strokeWidth="9"
        strokeDasharray="190 655"
        strokeDashoffset={-t * 844}
      />
      {tiles ? (
        <g transform="translate(680 400)">
          {range(7).flatMap((i) =>
            range(7).map((j) => {
              let x = (i - 3) * 65 + (j % 2 ? 32 : 0),
                y = (j - 3) * 56;
              return Math.hypot(x, y) < 213 ? (
                <path
                  key={i + '-' + j}
                  transform={'translate(' + x + ' ' + y + ')'}
                  d="M0 -35L30 -17V17L0 35L-30 17V-17Z"
                  stroke="#c49a77"
                  strokeWidth="2"
                  fill={Math.abs(t * 6 - j) < 0.65 ? gold : '#442f27'}
                />
              ) : null;
            }),
          )}
        </g>
      ) : (
        <g transform="translate(680 400)">
          {range(6).map((i) => (
            <g key={i} transform={'rotate(' + 60 * i + ') translate(0 -135)'}>
              <circle r="64" fill="url(#metal)" />
              <circle r="55" fill="#170f0b" />
              {range(5).map((k) => (
                <circle
                  key={k}
                  r={43 - k * 8}
                  stroke={i === Math.floor(t * 6) % 6 ? gold : '#94613f'}
                  strokeWidth="4"
                  fill="none"
                />
              ))}
            </g>
          ))}
          <circle r="44" fill="url(#metal)" />
          <circle r="32" fill={ink} />
        </g>
      )}
    </g>
  );
}
export function Flight({
  n,
  t,
  color,
  cover,
  kind,
}: {
  n: number;
  t: number;
  color: string;
  cover: boolean;
  kind: string;
}) {
  const duo = (!cover && [0, 11, 12].includes(n)) || (cover && kind === 'question');
  const turn = ease(t * 1.2);
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 1000 800"
      style={{ '--gold': color } as React.CSSProperties}
    >
      {defs}
      <ellipse cx="500" cy="398" rx="500" ry="400" fill="url(#glow)" />
      {cover && kind === 'poster' ? (
        <g>
          <circle cx="465" cy="431" r="328" fill="url(#day)" stroke={cream} strokeWidth="5" />
          <ellipse
            cx="473"
            cy="438"
            rx="455"
            ry="117"
            transform="rotate(-28 473 438)"
            stroke={gold}
            strokeWidth="7"
            fill="none"
          />
          <g transform="translate(654 23) rotate(29) scale(1.15)">
            <Vehicle flame={0.68} />
          </g>
          <g transform="translate(729 500) rotate(-10)">
            <circle r="151" fill={gold} stroke={ink} strokeWidth="12" />
            {label('99%', 0, 19, 106, ink)}
            {label('降本目标', 0, 83, 38, ink)}
          </g>
        </g>
      ) : duo ? (
        <g>
          <g transform="translate(22 0)">
            <Dock ship={false} t={cover ? 1 : Math.min(1, t * 1.9)} />
          </g>
          <g transform="translate(494 0)">
            <Dock ship t={cover ? 1 : Math.max(0, (t - 0.34) * 1.55)} />
          </g>
          {label('先接助推器', 268, 788, 44, cream)}
          {label('再接飞船', 733, 788, 44, gold)}
        </g>
      ) : [1, 3].includes(n) ? (
        <g>
          <g transform="translate(63 0)">
            <Dock ship={n === 3} t={t} />
          </g>
          {label(n === 1 ? 'BOOSTER' : 'SHIP', 733, 305, 44, cream)}
          {label(n === 1 ? '助推器' : '飞船', 733, 413, 79)}
          <path d="M527 473H929" stroke="#ffc896" strokeWidth="3" />
          {label(t < 0.67 ? '返回中' : '已接住', 733, 558, 51, gold)}
        </g>
      ) : n === 2 || n === 4 ? (
        <g>
          <circle cx="510" cy="1172" r="793" fill="url(#day)" stroke={cream} strokeWidth="7" />
          <circle
            cx="510"
            cy="1172"
            r="964"
            stroke={cream}
            strokeWidth="4"
            strokeDasharray="26 18"
            fill="none"
            strokeDashoffset={-t * 99}
          />
          {n === 2 ? (
            <g
              transform={
                'translate(510 1172) rotate(' +
                (-20 + 40 * t) +
                ') translate(133 -963) rotate(90) scale(.49)'
              }
            >
              <Vehicle />
            </g>
          ) : (
            <g transform={'translate(503 ' + (257 + 22 * Math.cos(t * 5)) + ')'}>
              <Cargo />
            </g>
          )}
        </g>
      ) : [5, 6, 9, 10].includes(n) ? (
        <Grid n={n} t={t} />
      ) : [7, 8].includes(n) ? (
        <g>
          <g transform={'translate(268 ' + (385 + 18 * Math.sin(5 * t)) + ') scale(1.22)'}>
            <Cargo />
          </g>
          <g transform="translate(719 399)">
            {label('历史平均', 0, -81, 45, cream)}
            {label(n === 7 ? '?' : '18,500', 0, 58, 123, gold)}
            {label('美元 / 公斤', 0, 142, 44)}
          </g>
        </g>
      ) : n === 13 ? (
        <g>
          {range(4).map((i) => (
            <g
              key={i}
              transform={'translate(' + (151 + i * 230) + ' 132) scale(.86)'}
              opacity={i === 0 ? 1 : 0.15 + 0.6 * ease((t - i * 0.18) * 3)}
            >
              <Vehicle />
              {i !== 0 && label('?', 0, 684, 94, gold)}
            </g>
          ))}
        </g>
      ) : [14, 15].includes(n) ? (
        <Inspect tiles={n === 14} t={t} />
      ) : (
        <g>
          {n === 16 ? (
            <g transform={'translate(' + (238 - 50 * (1 - turn)) + ' 387)'}>
              <rect
                x="-169"
                y="-201"
                width="338"
                height="402"
                fill="#372320"
                stroke={cream}
                strokeWidth="4"
                rx="21"
              />
              {label('发射成本', 0, -107, 56, cream)}
              {range(4).map((i) => (
                <rect
                  key={i}
                  x={-115 + 62 * i}
                  y={119 - (170 - i * 44) * turn}
                  height={(170 - i * 44) * turn}
                  width="42"
                  rx="5"
                  fill={cream}
                />
              ))}
            </g>
          ) : (
            <g transform={'translate(236 ' + (394 + 15 * Math.sin(t * 5)) + ')'}>
              <Cargo />
            </g>
          )}
          {label(n === 16 ? '≠' : '→', 499, 418, 95, gold)}
          <g
            transform={
              'translate(756 ' +
              (393 + 44 * (1 - turn)) +
              ') rotate(' +
              (n === 17 ? -6 * turn : 0) +
              ')'
            }
          >
            <path
              d="M-174 -220H174V220L145 198L116 220L87 198L58 220L29 198L0 220L-29 198L-58 220L-87 198L-116 220L-145 198L-174 220Z"
              fill="#fff6e9"
            />
            {label('客户报价', 0, -119, 57, ink)}
            <path d="M-126 -65H126" stroke={ink} strokeWidth="4" strokeDasharray="11 7" />
            {label('$  ?', 0, 80, 108, ink)}
            <rect x="-115" y="124" width="230" height="15" fill="#ab7c56" />
          </g>
        </g>
      )}
    </svg>
  );
}
