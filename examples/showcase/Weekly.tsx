import React from 'react';
import film from './film.json';
const ivory = '#fff5e4',
  gold = '#ffce81',
  peach = '#ff9857',
  aqua = '#94ebd3',
  ink = '#251823';
const cl = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => cl(x) ** 2 * (3 - 2 * cl(x));
const lift = (x: number) => 1 - (1 - cl(x)) ** 3;
function word(
  x: number,
  y: number,
  s: string,
  size = 40,
  c = ivory,
  align: 'middle' | 'start' | 'end' = 'middle',
) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={750}
      textAnchor={align}
      fill={c}
      letterSpacing={1}
    >
      {s}
    </text>
  );
}
function defs() {
  return (
    <defs>
      {[
        ['metal', '#725645', '#342423', '#16151e'],
        ['paper', '#fffcee', '#ffebce', '#eeb998'],
        ['copper', '#ffbc75', '#fb7d37', '#ae371c'],
        ['edge', '#fff7d5', '#ffae55', '#ff6a26'],
        ['teal', '#d7fff0', '#68c4b4', '#2a7875'],
      ].map(([id, a, b, c]) => (
        <linearGradient key={id} id={id} x1="0" y1="0" x2=".34" y2="1">
          <stop stopColor={a} />
          <stop offset=".48" stopColor={b} />
          <stop offset="1" stopColor={c} />
        </linearGradient>
      ))}
      <radialGradient id="warm">
        <stop stopColor="#fb7032" stopOpacity=".45" />
        <stop offset="1" stopColor="#fb7032" stopOpacity="0" />
      </radialGradient>
      <pattern width="38" height="38" id="stipple" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="2" fill="#e29866" opacity=".49" />
      </pattern>
    </defs>
  );
}
function pad(
  x: number,
  y: number,
  w: number,
  h: number,
  r = 30,
  bg = 'url(#metal)',
  border = '#bd8466',
) {
  return (
    <g>
      <rect x={x} y={y + 14} rx={r} width={w} height={h} fill="#0b090c" opacity=".65" />
      <rect x={x} y={y} rx={r} width={w} height={h} fill={bg} stroke={border} strokeWidth="3" />
    </g>
  );
}
function check(x: number, y: number, f: number, scale = 1) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <circle
        r="27"
        fill={f > 0.8 ? '#27514a' : '#422c2b'}
        stroke={f > 0.8 ? aqua : peach}
        strokeWidth="3"
      />
      <path
        d="M-13 0L-3 10L15 -11"
        stroke={aqua}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength="1"
        strokeDasharray="1"
        strokeDashoffset={1 - cl(f)}
        strokeWidth="7"
      />
    </g>
  );
}
function doc(x: number, y: number, k: number, angle: number, title: string, typed = 1) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${k})`}>
      <path
        d="M-139 -181H76L152 -105V170Q152 198 122 198H-123Q-152 198 -152 170V-152Q-152 -181 -139 -181"
        fill="#240d08"
        opacity=".5"
        transform="translate(0 10)"
      />
      <path
        d="M-129 -190H76L152 -114V164Q152 190 126 190H-126Q-152 190 -152 164V-164Q-152 -190 -129 -190Z"
        fill="url(#paper)"
        stroke="#fff6da"
        strokeWidth="4"
      />
      <path d="M76 -190V-139Q76 -114 100 -114H152Z" fill="#d98a59" />
      {word(-115, -99, title, 36, ink, 'start')}
      {[212, 158, 195].map((w, i) => (
        <rect
          key={i}
          x="-114"
          y={-57 + i * 34}
          width={w * cl(typed * 3 - i)}
          height="13"
          rx="6"
          fill="#a6664d"
        />
      ))}
      {[38, 62, 50, 78, 105].map((h, i) => (
        <rect
          key={i}
          x={-112 + i * 46}
          y={146 - h * cl(typed * 2)}
          rx="6"
          width="31"
          height={h * cl(typed * 2)}
          fill={i === 4 ? '#176e68' : '#e8773e'}
        />
      ))}
    </g>
  );
}
function Folder({ t, mode }: { t: number; mode: string }) {
  const stack = lift(t * 1.8);
  const label = mode === 'project' ? '项目知识库' : mode === 'cover' ? 'SKILLS' : '周报技能';
  return (
    <g transform={`translate(500 ${435 + 9 * Math.sin(t * 3)}) rotate(-4)`}>
      <path
        d="M-339 198V-216Q-339 -250 -304 -250H-137L-68 -196H293Q337 -196 337 -154V188Z"
        fill="url(#copper)"
        stroke={gold}
        strokeWidth="5"
      />
      {doc(
        -130 - 55 * stack,
        -115 - 38 * stack,
        1.02,
        -13 * stack,
        mode === 'project' ? '产品资料' : '写作步骤',
      )}
      {doc(
        100 + 44 * stack,
        -93 - 66 * stack,
        1.05,
        13 * stack,
        mode === 'project' ? '项目计划' : '周报范例',
      )}
      <path
        d="M-347 -74Q-350 -99 -320 -99H-93L-37 -135H326Q355 -135 353 -104L326 198Q323 231 286 231H-282Q-319 231 -323 196Z"
        fill="url(#copper)"
        stroke="url(#edge)"
        strokeWidth="7"
      />
      <path d="M-315 -65H-80L-22 -102H307" fill="none" stroke="#ffdf9d" strokeWidth="3" />
      <path d="M-285 178H286" stroke="#7a230f" strokeWidth="4" opacity=".5" />
      {word(0, 78, label, mode === 'cover' ? 102 : 80, '#351817')}
      {word(
        0,
        139,
        mode === 'project' ? 'P R O J E C T S' : 'W E E K L Y    /    R E P O R T',
        23,
        '#491d14',
      )}
      {check(294, -101, stack * 2, 2.13)}
    </g>
  );
}
function repeat(t: number) {
  return (
    <g>
      {[0, 1, 2].map((i) => (
        <g
          key={i}
          transform={`translate(${438 + i * 60} ${252 + i * 114 + 32 * (1 - lift(t * 3 - i * 0.24))}) rotate(${-9 + i * 5})`}
        >
          {pad(
            -322,
            -137,
            644,
            261,
            35,
            i === 2 ? 'url(#paper)' : 'url(#metal)',
            i === 2 ? '#fff5cc' : '#b97754',
          )}
          <circle cx="-260" cy="-76" r="21" fill={i === 2 ? '#dd6833' : peach} />
          {word(-215, -61, ['上上周', '上周', '这周'][i], 43, i === 2 ? ink : ivory, 'start')}
          {word(265, -61, '⌘ V', 39, i === 2 ? '#ad4a23' : gold, 'end')}
          {word(-273, 46, '进度、风险、负责人…', 50, ink, 'start')}
        </g>
      ))}
      <g transform={`translate(${730 - 42 * ease(t * 2)} ${645 - 45 * ease(t * 2)}) rotate(-14)`}>
        <path
          d="M0 -65L92 44L38 45L66 119L23 131L-1 57L-47 94Z"
          fill="url(#copper)"
          stroke="#ffe1ad"
          strokeWidth="7"
        />
      </g>
    </g>
  );
}
function prompt(n: number, t: number) {
  const p = n === 2 ? 0 : n === 3 ? lift(t * 1.35) : 1;
  return (
    <g>
      {doc(504, 305, 1.15, -7 + 4 * t, '本周周报', n === 2 ? t : 1)}
      {pad(74, 425, 852, 212, 36, 'url(#metal)', '#ffa768')}
      {word(120, 491, '本周重点', 33, gold, 'start')}
      {word(120, 571, '讲清楚产品延期的原因'.slice(0, Math.round(p * 10)), 51, ivory, 'start')}
      <path
        d={`M${127 + 52 * Math.round(p * 10)} 523v62`}
        stroke={peach}
        strokeWidth="5"
        opacity={0.7 + 0.3 * Math.sin(t * 22)}
      />
      <circle cx="832" cy="535" r="51" fill="url(#edge)" />
      <path
        d="M810 531L832 509L854 531M832 509V560"
        fill="none"
        stroke={ink}
        strokeWidth="8"
        strokeLinecap="round"
      />
      {n === 4 && <g opacity={lift(3 * t)}>{word(500, 727, 'PROMPT  /  提示词', 42, gold)}</g>}
    </g>
  );
}
function list(n: number, t: number) {
  return (
    <g transform="rotate(-3 500 410)">
      {pad(193, 125, 614, 570, 40)}
      <rect x="350" y="89" width="300" height="78" rx="30" fill="url(#edge)" />
      {word(500, 142, '每周流程', 39, ink)}
      {['列出项目进度', '标出潜在风险', '写清谁来负责'].map((s, i) => {
        const v = n === 5 ? ease(t * 2.8 - i * 1.02) : i < 2 ? 1 : ease(t * 2.2);
        return (
          <g key={i}>
            {check(298, 280 + 146 * i, v, 1.38)}
            <g opacity={0.3 + 0.7 * v}>{word(380, 298 + i * 146, s, 49, ivory, 'start')}</g>
            {i < 2 && <path d={`M258 ${355 + i * 146}H742`} stroke="#9f725e" strokeWidth="2" />}
          </g>
        );
      })}
    </g>
  );
}
function search(n: number, t: number) {
  return (
    <g>
      {['翻译文章', '整理周报', '生成图表'].map((label, i) => {
        const a = i === 1,
          active = n === 10 || t > 0.38,
          x = 202 + 298 * i;
        return (
          <g
            key={i}
            opacity={a ? 1 : 1 - 0.6 * ease((n - 9 + t) * 1.5)}
            transform={`translate(${x} ${246 - 20 * (a && active ? 1 : 0)})`}
          >
            {pad(-128, -102, 256, 201, 28, a && active ? 'url(#edge)' : 'url(#metal)')}
            {word(0, -27, 'SKILL', 27, a && active ? ink : gold)}
            {word(0, 41, label, 42, a && active ? ink : ivory)}
          </g>
        );
      })}
      <path
        d="M500 342V448"
        stroke={gold}
        strokeWidth="5"
        strokeDasharray="10 9"
        strokeDashoffset={-t * 90}
      />
      {pad(122, 440, 756, 205, 34, 'url(#paper)', '#ffdeaa')}
      {word(500, 518, n === 9 ? '描述匹配' : '加载详细步骤', 36, '#a04b27')}
      {word(500, 594, n === 9 ? '每周汇报项目进展' : '列进度 → 标风险 → 定负责人', 46, ink)}
      {n === 9 ? (
        <g
          opacity={1 - ease((t - 0.46) * 3.5)}
          transform={`translate(${207 + 315 * ease(t * 1.65)} 334)`}
        >
          <circle r="81" fill="#ffe4ba" fillOpacity=".11" stroke={aqua} strokeWidth="14" />
          <path d="M58 58L121 121" stroke={aqua} strokeWidth="27" strokeLinecap="round" />
        </g>
      ) : (
        check(837, 456, lift(t * 2), 1.55)
      )}
    </g>
  );
}
function link(n: number, t: number) {
  const open = n === 14,
    f = open ? lift(t * 1.75) : 0;
  return (
    <g>
      <path d="M143 432H859" stroke="#905741" strokeWidth="7" strokeDasharray="10 17" />
      <path
        d="M143 432H859"
        pathLength="1"
        stroke={aqua}
        strokeWidth="8"
        strokeDasharray="1"
        strokeDashoffset={1 - f}
      />
      <g transform="translate(172 430)">
        {pad(-126, -107, 252, 203, 30)}
        <path
          d="M-84 -67H84V48H-84ZM0 47V73M-46 73H46"
          stroke="#ffd8a8"
          strokeWidth="9"
          fill="#2f2220"
          strokeLinejoin="round"
        />
        {word(0, 5, '应用', 42)}
      </g>
      <g transform="translate(818 428)">
        <path
          d="M-74 57C-158 54 -164 -55 -80 -61C-58 -154 74 -135 84 -55C157 -44 151 54 80 57Z"
          fill="url(#paper)"
          stroke={gold}
          strokeWidth="5"
        />
        {word(0, 8, '网盘', 42, ink)}
      </g>
      {open &&
        [0, 1, 2].map((i) => (
          <circle
            key={i}
            r="10"
            fill={ivory}
            cy="432"
            cx={305 + ((t * 740 + i * 125) % 375)}
            opacity={0.95}
          />
        ))}
      <g transform={`translate(500 431) scale(${0.9 + f * 0.1})`}>
        <circle r="145" stroke={f > 0.55 ? aqua : gold} strokeWidth="4" fill="#281b1e" />
        <circle
          r="121"
          stroke="#f7944a"
          strokeDasharray="6 10"
          strokeDashoffset={t * 106}
          strokeWidth="5"
          fill="none"
        />
        {word(0, 21, open ? 'MCP' : '?', open ? 66 : 100, gold)}
      </g>
      {word(500, 159, open ? '通过标准协议连接' : '怎么读取最新文档？', 49)}
      {open ? (
        <g opacity={f}>
          {check(405, 666, ease(t * 3), 0.94)}
          {word(548, 680, '已授权', 42, aqua)}
        </g>
      ) : (
        word(500, 682, '外部数据源', 40, gold)
      )}
    </g>
  );
}
function agents(n: number, t: number) {
  const v = n === 15 ? ease(t * 1.8) : 1,
    done = n === 16 ? ease(t * 2.2) : 0;
  const bus = 'M210 450V353Q210 315 248 315H750Q790 315 790 353V450';
  return (
    <g>
      <path d={bus} stroke={peach} strokeWidth="6" fill="none" />
      <path d="M500 245V317" stroke={peach} strokeWidth="6" fill="none" />
      <path
        d={bus}
        stroke={aqua}
        strokeWidth="9"
        strokeDasharray="28 52"
        strokeDashoffset={-t * 440}
        fill="none"
      />
      {pad(299, 92, 402, 173, 42, 'url(#edge)')}
      {word(500, 162, 'Claude Code', 34, ink)}
      {word(500, 227, '主智能体', 53, ink)}
      {[0, 1].map((i) => (
        <g key={i} opacity={v} transform={`translate(${210 + 580 * i} ${500 + 29 * (1 - v)})`}>
          {pad(-165, -95, 330, 211)}
          {word(0, -21, '子智能体', 37, gold)}
          {word(0, 58, i === 0 ? '核进度' : '查风险', 55)}
          {check(128, -79, done, 1.25)}
        </g>
      ))}
      <g opacity={n === 16 ? ease(t * 3 - 1.15) : 0}>
        <path d="M208 644V701H789V644" stroke={aqua} strokeWidth="5" fill="none" />
        <rect
          width="284"
          height="94"
          x="358"
          y="652"
          rx="47"
          fill="#173634"
          stroke={aqua}
          strokeWidth="3"
        />
        {word(500, 713, '汇总周报', 42, aqua)}
      </g>
    </g>
  );
}
function split(n: number, t: number) {
  const end = n === 19 ? ease(t * 2.2) : 1;
  const cover = n === 21;
  return (
    <g>
      {[0, 1].map((i) => (
        <g
          key={i}
          transform={`translate(${267 + i * 466} ${400 + (i ? 1 - end : 0) * 70}) rotate(${cover ? (i ? 7 : -7) : 0})`}
          opacity={i ? 0.46 + end * 0.54 : 1}
        >
          {pad(
            -208,
            -241,
            416,
            491,
            43,
            i ? 'url(#copper)' : 'url(#paper)',
            i ? '#ffb26c' : '#ffe8cd',
          )}
          <rect
            x="-140"
            y="-179"
            width="280"
            height="71"
            rx="35"
            fill={i ? '#562617' : '#482c27'}
          />
          {word(0, -131, i ? '每周都做' : '只管这次', 37, i ? gold : ivory)}
          {word(0, 6, i ? '技能' : '提示词', cover ? 94 : 80, ink)}
          <path d="M-148 58H148" stroke="#752f1c" strokeWidth="3" opacity=".6" />
          {word(0, 130, i ? '固定流程' : '临时要求', 45, ink)}
          {word(0, 201, i ? 'SKILL' : 'PROMPT', 31, '#662618')}
        </g>
      ))}
      <circle cx="500" cy="389" r="56" fill="#20181e" stroke={gold} strokeWidth="4" />
      {word(500, 412, cover ? '?' : '+', 69, gold)}
    </g>
  );
}
function calendar(n: number, t: number) {
  const arc = n === 17 ? 0 : ease(t * 2);
  return (
    <g transform={`translate(500 420) rotate(${-5 + arc * 10})`}>
      {pad(-299, -236, 598, 493, 44, 'url(#paper)', '#fff2db')}
      <path d="M-299 -97V-200Q-299 -236 -254 -236H254Q299 -236 299 -200V-97Z" fill="url(#copper)" />
      {[-183, 183].map((x) => (
        <rect
          key={x}
          x={x - 17}
          y="-280"
          width="34"
          height="94"
          rx="17"
          fill="url(#teal)"
          stroke="#432823"
          strokeWidth="5"
        />
      ))}
      {word(0, -146, arc > 0.5 ? '下周' : '这周', 58, ink)}
      {word(0, 62, '周报', 107, ink)}
      {word(0, 179, arc > 0.5 ? '还得重复吗？' : '哪些话说过？', 49, '#96422a')}
      <g transform={`translate(256 174) rotate(12) scale(${0.89 + 0.16 * arc})`}>
        <circle r="108" fill="#261a20" stroke={gold} strokeWidth="6" />
        {word(0, 56, '?', 161, gold)}
      </g>
    </g>
  );
}
function paint(n: number, t: number) {
  switch (n) {
    case 0:
      return repeat(t);
    case 1:
    case 8:
    case 12:
    case 22:
      return <Folder t={t} mode={n === 12 ? 'project' : n === 22 ? 'cover' : 'skill'} />;
    case 2:
    case 3:
    case 4:
      return prompt(n, t);
    case 5:
    case 6:
      return list(n, t);
    case 7:
    case 11:
      return (
        <g>
          {doc(324, 415, 1.17, -12 + 5 * t, n === 7 ? '固定流程' : '产品资料', 1)}
          {doc(678, 389, 1.17, 15 - 6 * t, n === 7 ? '好范例' : '项目计划', lift(t * 1.6))}
          {word(500, 722, n === 7 ? '说明  +  样稿' : '项目背景资料', 45, gold)}
        </g>
      );
    case 9:
    case 10:
      return search(n, t);
    case 13:
    case 14:
      return link(n, t);
    case 15:
    case 16:
      return agents(n, t);
    case 17:
    case 18:
      return calendar(n, t);
    default:
      return split(n, t);
  }
}
export function Weekly({ n, t, kind }: { n: number; t: number; kind: string }) {
  const cover = kind === 'poster' || kind === 'question',
    i = cover ? (kind === 'poster' ? 22 : 21) : Math.min(19, n);
  const v = cover || !i || n === 20 ? 1 : ease((t * (film.timeline[n].frames - 1)) / 8);
  return (
    <svg width="100%" height="100%" viewBox="0 0 1000 800">
      {defs()}
      <ellipse cx="500" cy="401" rx="500" ry="392" fill="url(#warm)" />
      <rect x="53" y="44" width="894" height="700" fill="url(#stipple)" opacity=".48" />
      {[372, 352].map((r) => (
        <circle
          key={r}
          cx="500"
          cy="398"
          r={r}
          fill="none"
          opacity=".28"
          stroke="#ef9e6d"
          strokeWidth="2"
          strokeDasharray={r === 372 ? '2 14' : '195 72'}
        />
      ))}
      {v < 1 && <g opacity={1 - v}>{paint(i - 1, 1)}</g>}
      <g
        opacity={v}
        transform={`translate(500 ${400 + 18 * (1 - v)}) scale(${cover ? 1.05 : 0.96 + 0.04 * t}) translate(-500 -400)`}
      >
        {paint(i, t)}
      </g>
    </svg>
  );
}
