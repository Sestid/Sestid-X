import React from 'react';
import film from './film.json';
const many = (n: number, f: (i: number) => React.ReactNode) =>
  Array.from({ length: n }, (_, i) => <React.Fragment key={i}>{f(i)}</React.Fragment>);
const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ease = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n));
const gold = '#ffcf80',
  cream = '#fff4db',
  mint = '#a7f1d4',
  ember = '#ff8137';
const text = (x: number, y: number, s: string, z = 35, c = cream) => (
  <text x={x} y={y} textAnchor="middle" fontSize={z} fontWeight={700} fill={c}>
    {s}
  </text>
);
function Defs() {
  return (
    <defs>
      {[
        ['sun', '#ffefa5', '#ff6600'],
        ['dune', '#ab4d25', '#391919'],
        ['soil', '#964021', '#211316'],
        ['leaf', '#c6f7a0', '#23776a'],
        ['mineral', '#fff7d6', '#b37240'],
        ['glass', '#8fd7d1', '#11242e'],
      ].map(([id, a, b]) => (
        <linearGradient key={id} id={id} x2=".2" y2="1">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      ))}
      <radialGradient id="halo">
        <stop stopColor="#ff8d37" stopOpacity=".72" />
        <stop offset="1" stopColor="#f74711" stopOpacity="0" />
      </radialGradient>
      <radialGradient id="lens">
        <stop stopColor="#334447" />
        <stop offset="1" stopColor="#0b151b" />
      </radialGradient>
      <radialGradient id="orb" cx=".32" cy=".26" r=".72">
        <stop stopColor="#fff" />
        <stop offset=".3" stopColor={mint} />
        <stop offset="1" stopColor="#196869" />
      </radialGradient>
      <radialGradient id="carb" cx=".32" cy=".26" r=".72">
        <stop stopColor={cream} />
        <stop offset=".3" stopColor={ember} />
        <stop offset="1" stopColor="#8c2817" />
      </radialGradient>
      <clipPath id="terrain">
        <ellipse cx="500" cy="422" rx="466" ry="337" />
      </clipPath>
      <clipPath id="canopy">
        <path d="M117 551V443L248 311H365L479 202H631L793 367L895 433V551Z" />
      </clipPath>
      <clipPath id="soilcut">
        <path d="M82 335Q305 297 503 333T921 335L851 625L503 711L148 626Z" />
      </clipPath>
    </defs>
  );
}
function Plant({ x, y, h, t }: { x: number; y: number; h: number; t: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${h / 100}) rotate(${2 * Math.sin(t * 4 + x)})`}>
      <path d="M0 0Q-12 -46 0 -86" stroke="#c2aa68" strokeWidth="3" fill="none" />
      {many(7, (i) => (
        <g
          transform={`translate(${-4 + i * 0.5} ${-27 - i * 9}) rotate(${(i % 2 ? -1 : 1) * (72 - 8 * i)}) scale(${1 - i * 0.054})`}
        >
          <path d="M0 0Q-24 -20 0 -48Q18 -18 0 0" fill="url(#leaf)" />
          <path d="M0 0V-38" stroke="#0e5442" opacity=".7" />
        </g>
      ))}
    </g>
  );
}
function molecule(x: number, y: number, scale: number, carbon = false, rot = 0) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${scale})`}>
      {[-1, 1].map((k) => (
        <circle key={k} cx={k * (carbon ? 32 : 14)} r="21" fill="url(#orb)" />
      ))}
      {carbon && <circle r="25" fill="url(#carb)" />}
    </g>
  );
}
function Dome({ n, t, u }: { n: number; t: number; u: number }) {
  const feed = [1, 7].includes(n),
    people = n === 2 || n === 15;
  return (
    <g>
      <ellipse cx="540" cy="404" rx="490" ry="400" fill="url(#halo)" />
      <g clipPath="url(#terrain)">
        <circle cx="631" cy={302 - 20 * t} r="182" fill="url(#sun)" />
        {many(3, (i) => (
          <path
            transform={`translate(${-i * 105 + 16 * t * (i + 1)} ${i * 48})`}
            d="M-80 447L80 320L140 345L263 255L322 314L370 295L485 379L623 362L827 230L898 317L953 299L1235 428V610H-80Z"
            fill={['#b05935', '#703324', '#37191b'][i]}
          />
        ))}
        <path d="M0 527Q201 493 452 528T1000 503L1030 820H0Z" fill="url(#soil)" />
        {many(11, (i) => (
          <path
            d={`M0 ${534 + i * 17}q430 ${i * 2 - 38} 1000 ${i * 3 - 3}`}
            stroke="#ffb463"
            opacity=".24"
            fill="none"
          />
        ))}
        <ellipse cx="520" cy="571" rx="435" ry="35" fill="#140e11" opacity=".7" />
        <g clipPath="url(#canopy)">
          <rect x="90" y="177" width="840" height="383" fill="url(#glass)" />
          {many(23, (i) => (
            <Plant
              x={140 + i * 33}
              y={542 - (i % 4) * 10}
              h={66 + ((i * 127) % 130) + 85 * Math.sin((i / 22) * Math.PI)}
              t={u}
            />
          ))}
          <path d="M61 546Q286 465 450 503T952 488V586H0Z" fill="#153733" />
          {many(22, (i) => (
            <Plant x={120 + i * 37} y={558} h={49 + ((i * 23) % 55)} t={u} />
          ))}
          <path d="M320 152H402L222 575H140ZM601 155H662L482 575H421Z" fill="#fff" opacity=".13" />
          {many(19, (i) => (
            <path
              d={`M${100 + i * 44} 559L${240 + i * 30} 188`}
              stroke="#e9fbf8"
              strokeWidth="2"
              opacity=".55"
            />
          ))}
          {many(9, (i) => (
            <path d={`M93 ${222 + i * 39}H921`} stroke="#e1f5eb" strokeWidth="2" opacity=".56" />
          ))}
          <path
            d="M245 311L179 551M359 311L316 551M479 202L435 551M631 202L709 551M793 367L852 551M117 444H895"
            fill="none"
            stroke="#fff1c8"
            strokeWidth="6"
          />
        </g>
        <path
          d="M117 551V443L248 311H365L479 202H631L793 367L895 433V551ZM117 551H895"
          fill="none"
          stroke="#fff3d7"
          strokeWidth="6"
        />
        <path d="M107 561H907" stroke={gold} strokeWidth="10" />
        <rect
          x="467"
          y="474"
          width="78"
          height="77"
          fill="#122027"
          stroke={cream}
          strokeWidth="5"
        />
        <path d="M505 478V549" stroke={gold} strokeWidth="3" />
      </g>
      {people ? (
        <g>
          {many(8, (i) => (
            <g
              opacity={ease(t * 2.2 - i * 0.15)}
              transform={`translate(${252 + i * 71} ${629 + Math.sin(t * 6 + i) * 4})`}
            >
              <circle r="14" fill={cream} />
              <path d="M-22 46V35Q-22 19 0 19Q22 19 22 35V46Z" fill={gold} />
            </g>
          ))}
        </g>
      ) : feed ? (
        <g>
          <path d="M70 626H382Q413 626 413 594V550" stroke="#12282a" strokeWidth="33" fill="none" />
          <path
            d="M70 626H382Q413 626 413 594V550"
            stroke={mint}
            strokeWidth="8"
            strokeDasharray="19 18"
            strokeDashoffset={-u * 140}
            fill="none"
          />
          {text(591, 641, '外部补氧', 45, mint)}
        </g>
      ) : n >= 16 ? (
        <g>
          {text(320, 641, '植物产氧 ↑', 42, mint)}
          {text(671, 641, '土壤耗氧 ↓', 42, gold)}
        </g>
      ) : (
        <g>
          {text(500, 644, 'B I O S P H E R E   2', 37, gold)}
          {many(7, (i) => {
            const r = (u * 0.24 + i / 7) % 1;
            return (
              <g opacity={Math.sin(r * Math.PI)}>
                {molecule(225 + i * 88 + 22 * Math.sin(r * 6), 470 - r * 240, 0.5, false, r * 100)}
              </g>
            );
          })}
        </g>
      )}
    </g>
  );
}
function Gauge({ n, t }: { n: number; t: number }) {
  const level = n === 4 ? 0 : n === 5 ? 0 : ease(t * 1.55),
    pct = 20.9 - level * 6.4;
  return (
    <g>
      <circle cx="500" cy="362" r="371" fill="url(#halo)" opacity=".42" />
      <circle cx="500" cy="362" r="285" fill="url(#lens)" stroke="#cb905e" strokeWidth="3" />
      {many(81, (i) => (
        <g transform={`rotate(${-128 + i * 3.2} 500 362)`}>
          <path
            d={`M500 100V${i % 8 ? 122 : 141}`}
            stroke={i / 80 > pct / 25 ? '#654139' : level > 0.5 ? ember : mint}
            strokeWidth={i % 8 ? 7 : 11}
          />
        </g>
      ))}
      {text(500, 303, '氧气浓度', 39, gold)}
      {text(500, 434, n === 6 ? '14.5%' : '20.9%', 117, n === 6 ? gold : cream)}
      {text(500, 542, n === 6 ? '约 16 个月后' : '封舱时', 38)}
      <path d="M132 663H868" stroke={gold} opacity=".65" strokeWidth="2" />
      {text(
        500,
        726,
        n === 4 ? '前 16 个月' : n === 5 ? '起点  ·  约 20.9%' : '20.9%   →   14.5%',
        47,
        gold,
      )}
    </g>
  );
}
function Earth({ n, t, u }: { n: number; t: number; u: number }) {
  const micro = n >= 10;
  return (
    <g>
      <ellipse cx="500" cy="360" rx="410" ry="390" fill="url(#halo)" opacity=".6" />
      <g clipPath="url(#soilcut)">
        <rect x="80" y="250" width="840" height="510" fill="url(#soil)" />
        {many(6, (i) => (
          <path
            d={`M53 ${340 + i * 65}q210 -50 399 0t510 0`}
            stroke="#29191a"
            strokeWidth={18 + i * 5}
            fill="none"
            opacity=".44"
          />
        ))}
        {many(140, (i) => (
          <ellipse
            cx={76 + ((i * 73) % 844)}
            cy={300 + ((i * 137) % 415)}
            rx={3 + (i % 10)}
            ry={2 + (i % 7)}
            fill={['#ec9670', '#361713', '#cf8150', '#3b2020'][i % 4]}
            opacity=".67"
          />
        ))}
        {many(9, (i) => (
          <path
            d={`M500 326Q${443 + i * 15} 399 ${142 + i * 90} ${456 + ((i * 43) % 155)}l${i * 15 - 60} 56`}
            fill="none"
            stroke="#fac48b"
            strokeWidth={4 + (i % 4)}
          />
        ))}
      </g>
      <path d="M82 335Q305 297 503 333T921 335" stroke={gold} strokeWidth="7" fill="none" />
      <Plant x={500} y={333} h={197} t={u} />
      {many(11, (i) => (
        <Plant x={132 + i * 72} y={322 + (i > 5 ? 29 : 0)} h={34 + ((i * 47) % 43)} t={u} />
      ))}
      {micro ? (
        <g transform={`translate(500 411) scale(${0.86 + 0.14 * ease(t * 2 + (n - 10))})`}>
          <circle r="307" fill="url(#lens)" stroke={gold} strokeWidth="6" />
          <circle r="290" stroke={mint} strokeWidth="2" strokeDasharray="2 13" fill="none" />
          {many(48, (i) => (
            <circle
              cx={240 * Math.sin(i * 111) * Math.cos(i)}
              cy={240 * Math.cos(i * 111)}
              r={2 + (i % 6)}
              fill={gold}
              opacity=".32"
            />
          ))}
          {many(5, (i) => (
            <g
              transform={`translate(${62 * Math.sin(i * 9 + u * 0.4)} ${(i - 2) * 60 + 14 * Math.sin(i + u * 2)}) rotate(${27 * Math.sin(i * 66 + u)})`}
            >
              <rect
                x="-59"
                y="-23"
                width="118"
                height="46"
                rx="23"
                stroke={mint}
                strokeWidth="4"
                fill="#367a6e"
              />
              <path
                d="M-40 2Q-29 -19 -15 1T7 0T36 0M59 0Q75 20 83 0T112 0"
                stroke={mint}
                fill="none"
                strokeWidth="3"
              />
            </g>
          ))}
          {many(4, (i) => {
            const v = (u * 0.6 + i * 0.25) % 1;
            return (
              <g opacity={Math.sin(v * Math.PI)}>
                {molecule(-237 + 140 * v, 90 - i * 60, 0.84, false, u * 40 + i * 41)}
                {molecule(92 + 130 * v, i * 59 - 100, 0.72, true, -u * 30)}
              </g>
            );
          })}
          {text(-158, -170, '氧气', 34, mint)}
          {text(143, 180, '二氧化碳', 30, gold)}
          {text(0, 253, '微生物', 36)}
        </g>
      ) : (
        <g>
          <circle
            cx="520"
            cy="495"
            r={78 + 18 * Math.sin(4 * t)}
            fill="#090b0c"
            fillOpacity=".33"
            stroke={gold}
            strokeWidth="4"
            strokeDasharray="13 7"
          />
          <path d="M575 545L677 704H936" fill="none" stroke={gold} strokeWidth="4" />
          {text(835, 686, n === 8 ? '土层' : '有机质', 44, gold)}
          {many(4, (i) =>
            molecule(208 + i * 175, 194 + Math.sin(i + u) * 40, 0.66, false, 55 * u + i),
          )}
        </g>
      )}
    </g>
  );
}
function Concrete({ n, t, u }: { n: number; t: number; u: number }) {
  const k = n === 12 ? 0 : n === 13 ? ease(t) : 1;
  return (
    <g>
      <ellipse cx="504" cy="400" rx="441" ry="374" fill="url(#halo)" opacity=".45" />
      <path d="M468 189L585 110L901 186L792 268Z" fill="#d8b39a" />
      <path d="M792 268L901 186V578L792 674Z" fill="#534544" />
      <path d="M468 189L792 268V674L468 590Z" fill="#907c71" stroke="#ebc19c" strokeWidth="3" />
      {many(120, (i) => (
        <ellipse
          cx={482 + ((i * 139) % 292)}
          cy={219 + ((i * 81) % 357) + ((i * 139) % 292) * 0.25}
          rx={2 + (i % 10)}
          ry={3 + (i % 7)}
          fill={i % 2 ? '#604e4c' : '#dcbca2'}
          opacity=".8"
        />
      ))}
      {many(3, (i) => (
        <g>
          <path
            d={`M114 ${320 + i * 104}H477`}
            stroke={gold}
            fill="none"
            strokeDasharray="8 10"
            strokeWidth="3"
          />
          {many(2, (j) => {
            const v = (u * 0.42 + i * 0.37 + j * 0.5) % 1;
            return (
              <g opacity={Math.sin(v * Math.PI)}>
                {molecule(122 + 367 * v, 320 + i * 104, 0.86, true, 15 * Math.sin(v * 8))}
              </g>
            );
          })}
        </g>
      ))}
      {many(29, (i) => {
        const x = 496 + ((i * 61) % 170),
          y = 233 + ((i * 57) % 332) + (x - 496) * 0.23;
        return (
          <g
            transform={`translate(${x} ${y}) scale(${ease(k * 1.6 - (x - 496) / 250)}) rotate(${i * 71})`}
          >
            <path
              d="M-25 -16L16 -27L29 12L-3 31L-31 3Z"
              fill="url(#mineral)"
              stroke="#fff4de"
              strokeWidth="2"
            />
            <path d="M-25 -16L-2 5L29 12M-2 5L-3 31" stroke="#a56444" strokeWidth="2" fill="none" />
          </g>
        );
      })}
      {text(271, 241, '二氧化碳', 45, gold)}
      {text(631, 751, n === 14 ? '碳酸钙' : '混凝土', 45, n === 14 ? gold : cream)}
    </g>
  );
}
function scene(n: number, t: number) {
  const C = n < 4 || n === 7 || n > 14 ? Dome : n < 7 ? Gauge : n < 12 ? Earth : Concrete;
  const u = film.timeline[n].from / 30 + ((film.timeline[n].frames - 1) * t) / 30;
  return <C n={n} t={t} u={u} />;
}
export function Biosphere({ n, t, kind }: { n: number; t: number; kind: string }) {
  const card = kind === 'poster' || kind === 'question';
  const p = card || !n ? 1 : ease((t * (film.timeline[n].frames - 1)) / 8);
  return (
    <svg width="100%" height="100%" viewBox="0 0 1000 800">
      <Defs />
      {p < 1 && <g opacity={1 - p}>{scene(n - 1, 1)}</g>}
      <g
        opacity={p}
        transform={`translate(500 400) scale(${card ? 1.06 : 0.975 + 0.046 * t}) translate(-500 -400)`}
      >
        {scene(kind === 'question' ? 9 : n, t)}
      </g>
    </svg>
  );
}
