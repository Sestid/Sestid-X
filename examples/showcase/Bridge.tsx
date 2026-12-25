import React from "react";
const row = (n: number) => Array.from({ length: n }, (_, i) => i);
const arch =
  "M38 525L38 325Q500 133 962 325V525H900Q500 10 100 525Z M87 465V369a42 42 0 0 1 84 0V389Z M190 369V329a29 29 0 0 1 58 0V332Z M913 465V369a42 42 0 0 0 -84 0V389Z M810 369V329a29 29 0 0 0 -58 0V332Z";
const ease = (t: number) =>
  0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));
export function Bridge({
  n,
  t,
  cover,
  alternate,
  color,
}: {
  n: number;
  t: number;
  cover: boolean;
  alternate: boolean;
  color: string;
}) {
  const stack = cover ? alternate : n === 8 || n === 9;
  const web = !cover && (n === 4 || n === 7);
  const sound = !cover && [10, 11, 14, 15].includes(n);
  const cost = !cover && (n === 5 || n === 6);
  const wrong = cover || n === 0 || n === 2;
  const cut = cover ? 1 : n === 9 ? ease(t * 1.38) : 0;
  const phase = t + n,
    play = n === 10 ? 0.35 : n === 11 ? 0.41 + 0.45 * t : t;
  const stone = (
    <g>
      <path
        d={arch}
        fill="url(#stone)"
        stroke="#ffcb85"
        strokeWidth="3"
        fillRule="evenodd"
      />
      <path
        d="M99 512 Q500 -7 901 512"
        fill="none"
        stroke="#522b20"
        strokeWidth="14"
        strokeDasharray="2 16"
      />
      <path
        d="M98 502Q500 -19 902 502"
        fill="none"
        stroke="#874423"
        strokeWidth="3"
      />
      <path
        d="M38 315Q500 123 962 315 M38 291Q500 99 962 291"
        stroke="#ffda98"
        strokeWidth="6"
        fill="none"
      />
      {row(29).map((i) => (
        <path
          key={i}
          d={`M${38 + i * 33} ${276 - 384 * (i / 28) * (1 - i / 28)}v42`}
          stroke={i % 4 ? "#dc924c" : "#fff2bc"}
          strokeWidth={i % 4 ? 5 : 9}
        />
      ))}
    </g>
  );
  return (
    <svg
      viewBox="0 0 1000 800"
      width="100%"
      height="100%"
      style={{ overflow: "visible" }}
    >
      <defs>
        <linearGradient id="stone" x1="0" y1="0" x2=".88" y2=".42">
          <stop stopColor="#aa4b20" />
          <stop offset=".35" stopColor="#ffc980" />
          <stop offset=".6" stopColor="#d58147" />
          <stop offset=".85" stopColor="#ffdd95" />
          <stop offset="1" stopColor="#bc5326" />
        </linearGradient>
        <linearGradient id="river" x2="0" y2="1">
          <stop stopColor="#2297a0" />
          <stop offset="1" stopColor="#0a1b29" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="dawn">
          <stop stopColor="#ffb453" stopOpacity=".9" />
          <stop offset=".38" stopColor="#e25b1c" stopOpacity=".43" />
          <stop offset="1" stopColor="#6b2f1d" stopOpacity="0" />
        </radialGradient>
        <clipPath id="lens">
          <rect x="39" y="22" width="922" height="730" rx="55" />
        </clipPath>
      </defs>
      {stack ? (
        <g>
          <g transform="translate(65 50) scale(.79 .98)">
            {row(28)
              .reverse()
              .map((i) => (
                <path
                  key={i}
                  d="M60 625Q500 44 940 625H906Q500 116 94 625Z"
                  transform={`translate(${i * (3.6 + 5.7 * cut)} ${-i * (2.3 + 5.3 * cut)})`}
                  fill={i === 0 ? "#ffda96" : i % 4 ? "#6a3927" : "#d87239"}
                  stroke={i === 0 ? "white" : "#ffa652"}
                  strokeWidth="2.5"
                />
              ))}
            <g opacity={1 - cut} transform="translate(0 100)">
              {stone}
            </g>
          </g>
          <path
            d="M151 692H849"
            stroke="#644734"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <path d={`M151 692h${698 * cut}`} stroke={color} strokeWidth="8" />
          <circle
            cx={151 + 698 * cut}
            cy="692"
            r="19"
            fill="#fff4d4"
            stroke={color}
            strokeWidth="6"
          />
          <text
            x="500"
            y="752"
            fontSize="32"
            letterSpacing="4"
            fill="#ffdfba"
            textAnchor="middle"
          >
            {cover
              ? "3D  /  交互演示"
              : n === 8
                ? "Ⅱ    暂停"
                : "桥身剖面   /   28 道拱券"}
          </text>
        </g>
      ) : cost ? (
        <g>
          <circle cx="500" cy="391" r="390" fill="url(#dawn)" />
          {row(6).map((i) => (
            <g
              key={i}
              transform={`translate(500 ${529 - i * 42 - 22 * ease(t)})`}
            >
              <ellipse
                rx="320"
                ry="120"
                fill="#391d13"
                stroke={i === 5 ? "#fff9ce" : color}
                strokeWidth="5"
              />
              <ellipse
                rx="305"
                ry="107"
                fill="none"
                stroke="#ffb15d"
                strokeWidth="4"
                strokeDasharray="2 12"
                strokeDashoffset={phase * 230}
              />
            </g>
          ))}
          <text
            x="500"
            y="366"
            textAnchor="middle"
            fill="#fff3d2"
            fontWeight="900"
            fontSize="123"
          >
            {n === 5 ? "6 亿" : "合计"}
          </text>
          <text
            x="500"
            y="722"
            fontSize="38"
            letterSpacing="4"
            fill="#ffdfba"
            textAnchor="middle"
          >
            {n === 5 ? "TOKEN   /   两天累计" : "多轮测试   ≠   单份成本"}
          </text>
        </g>
      ) : (
        <g>
          {web && (
            <g>
              <rect
                x="48"
                y="86"
                width="904"
                height="596"
                rx="32"
                fill="#14171c"
                stroke="#9a6541"
                strokeWidth="3"
              />
              {row(3).map((i) => (
                <circle key={i} cx={99 + 30 * i} cy="131" r="8" fill={color} />
              ))}
              <text
                x="500"
                y="141"
                textAnchor="middle"
                fontSize="28"
                fill="#ffdfba"
              >
                {n === 4 ? "LearnPrompt  /  carl-3d-ppt" : "赵州桥.html"}
              </text>
              <path d="M48 171H952" stroke="#9a6541" strokeWidth="2" />
            </g>
          )}
          <g
            transform={
              web
                ? "translate(142 155) scale(.716)"
                : sound
                  ? "translate(87 9) scale(.826)"
                  : `translate(${-12 * t} ${22 - 9 * t}) scale(${1 + 0.024 * t})`
            }
            clipPath="url(#lens)"
          >
            <circle cx="490" cy="251" r="452" fill="url(#dawn)" />
            <circle
              cx="490"
              cy={138 + 9 * Math.cos(phase * 2)}
              r="86"
              fill="#ffdd91"
            />
            {row(3).map((i) => (
              <path
                key={i}
                transform={`translate(${-8 * t * (i + 1)} ${92 * i})`}
                d="M-20 126L32 143 75 135 184 240 253 214 425 325 559 344 795 175 830 191 974 63 1040 84V526H-20Z"
                fill={["#8e482b", "#583024", "#251d1f"][i]}
                opacity=".86"
              />
            ))}
            <path d="M24 489H976V705H24Z" fill="url(#river)" />
            <g transform="translate(12 12)" opacity=".82">
              <path
                d={arch}
                fill="#41251d"
                fillRule="evenodd"
                stroke="#c07741"
                strokeWidth="6"
              />
            </g>
            {stone}
            {row(46).map((i) => (
              <path
                key={i}
                d={`M${((i * 153) % 900) + 10 + 25 * Math.sin(i + phase * 6)} ${504 + ((i * 37) % 158)}q25 -5 60 0t56 0`}
                stroke={i % 3 ? "#78ebec" : "#ffbc66"}
                strokeWidth={2 + (i % 4)}
                opacity={0.82 - ((i * 37) % 158) / 213}
                fill="none"
              />
            ))}
            {wrong &&
              [129, 871].map((x) => (
                <g key={x}>
                  {row(9).map((i) => (
                    <path
                      key={i}
                      d={`M${x - 37 + 8 * i} 377q0 50 ${(i - 4) * 8} 152`}
                      stroke={i % 3 ? "#45d5e9" : "#e2ffff"}
                      strokeDasharray="44 10"
                      strokeDashoffset={-phase * 200 + i * 22}
                      strokeWidth="10"
                      fill="none"
                    />
                  ))}
                  <circle
                    cx={x}
                    cy="383"
                    r={77 + 8 * Math.sin(phase * 8)}
                    stroke="#ff5d27"
                    strokeWidth="8"
                    fill="none"
                  />
                  <circle
                    cx={x}
                    cy="383"
                    r="66"
                    stroke="#ffe5b5"
                    strokeWidth="2"
                    fill="none"
                  />
                </g>
              ))}
            {(n === 1 || n === 12) && !cover && (
              <g>
                <path
                  d="M378 425Q500 387 622 425"
                  stroke="#fff5d4"
                  strokeDasharray="12 9"
                  strokeDashoffset={-phase * 110}
                  strokeWidth="4"
                  fill="none"
                />
                <text
                  x="500"
                  y="375"
                  textAnchor="middle"
                  fontSize="38"
                  fontWeight="800"
                  fill="#fff8d8"
                >
                  主拱
                </text>
              </g>
            )}
          </g>
          {sound && (
            <g>
              {row(85).map((i) => {
                const h =
                  9 + 78 * Math.pow(Math.sin(i * 77) * Math.cos(i * 0.18), 2);
                return (
                  <rect
                    key={i}
                    x={80 + 10 * i}
                    y={634 - h / 2}
                    width="5"
                    rx="2"
                    height={h}
                    fill={i / 85 < play ? "#ffb055" : "#9d7862"}
                  />
                );
              })}
              <path
                d={`M${80 + 840 * play} 557v152`}
                stroke="#fff7cb"
                strokeWidth="5"
              />
              <circle cx={80 + 840 * play} cy="557" r="9" fill="#fff7cb" />
              <text
                x="500"
                y="751"
                textAnchor="middle"
                fontSize="34"
                fill="#ffdfba"
              >
                {n === 10
                  ? "画面提前了"
                  : n === 11
                    ? "录屏  +  旁白"
                    : "回放检查   /   声画同步"}
              </text>
            </g>
          )}
        </g>
      )}
    </svg>
  );
}
