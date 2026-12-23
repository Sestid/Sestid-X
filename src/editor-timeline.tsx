import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { Model } from './editor-state.ts';
import type { Props } from './compose.ts';
import {
  audioPeaks,
  binsPerFrame,
  frameAt,
  fps,
  labelWidth,
  lanesFor,
  timecode,
} from './editor-tracks.ts';
import { musicGain } from '../templates/remotion/src/soundGain.ts';

const icons = {
  shots: 'M3 5h18v14H3zM9 9l6 3-6 3z',
  media: 'M3 4h18v16H3zM3 17l6-6 4 4 3-3 5 5M15 8h1',
  captions: 'M3 5h18v14H3zM6 11h4m3 0h5M6 15h12',
  voice: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4',
  music: 'M9 17V5l11-2v12M9 9l11-2M9 17a3 3 0 1 0 0 .1M20 15a3 3 0 1 0 0 .1',
  effects: 'M3 10v4m4-8v12M12 3v18m5-14v10m4-7v4',
  outro: 'M5 22V3m0 1c6-5 8 5 15 0v10c-7 5-9-5-15 0',
  sound: 'M3 9h4l5-4v14l-5-4H3zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mute: 'M3 9h4l5-4v14l-5-4H3zm13 0 6 6m0-6-6 6',
  eye: 'M2 12Q12-3 22 12Q12 27 2 12Zm13 0a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  hide: 'M3 3l18 18M2 12q4-6 7-6m4 0q5 0 9 6l-3 4m-4 2Q7 20 2 12',
  plus: 'M5 12h14M12 5v14',
  minus: 'M5 12h14',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
};
function Glyph({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="16"
      height="16"
      aria-hidden="true"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    >
      <path d={icons[name]} />
    </svg>
  );
}
type Peaks = ReturnType<typeof audioPeaks>;
const Wave = memo(function Wave({
  url,
  length,
  loop,
  duck,
  strength,
  volume,
}: {
  url: string;
  length: number;
  loop: boolean;
  duck: number[];
  strength: number;
  volume: number;
}) {
  const [audio, setAudio] = useState<Peaks | null>(null);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    async function decode() {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw Error('音频不可用');
      const bytes = await response.arrayBuffer();
      if (!active) return;
      const buffer = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(bytes);
      if (active) setAudio(audioPeaks(buffer));
    }
    // A browser without the source codec can still show its timed clip and use Player.
    decode().catch(() => {
      if (active) setAudio(null);
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [url]);
  const shape = useMemo(() => {
    if (!audio?.max || !audio.data.length || volume === 0) return '';
    const count = length * binsPerFrame;
    const cycle = audio.duration * fps * binsPerFrame;
    const points: string[] = [];
    for (let i = 0; i < count; i++) {
      const sample = audio.data[loop ? Math.floor(i % cycle) : i] || 0;
      const gain = loop
        ? musicGain(Math.floor(i / binsPerFrame), length, duck, volume, strength)
        : volume;
      const amp = Math.round(100 * Math.sqrt((sample * gain) / audio.max));
      if (amp) points.push('M' + i + ' ' + (100 - amp) + 'v' + amp * 2);
    }
    return points.join('');
  }, [audio, length, loop, volume, duck, strength]);
  return (
    <svg
      className="wave"
      aria-hidden="true"
      viewBox={'0 0 ' + length * binsPerFrame + ' 200'}
      preserveAspectRatio="none"
    >
      <path d={shape} stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
});
type TimelineProps = {
  model: Model;
  props: Props;
  target: string;
  frame: number;
  playing: boolean;
  busy: boolean;
  seek: (frame: number) => void;
  setTab: (tab: string) => void;
  change: (name: string, value: Props[string]) => void;
};
const zooms = [1, 1.5, 2, 3, 4, 6, 8, 12, 16];
const pct = (n: number, total: number) => (n * 100) / total + '%';
function Ruler({ width, frames }: { width: number; frames: number }) {
  const scale = width / frames;
  const step =
    [1, 3, 6, 15, 30, 60, 90, 150, 300, 450, 600, 900, 1800, 3600, 7200].find(
      (s) => s * scale >= 76,
    ) ?? 7200;
  return (
    <div className="timeMarks" style={{ backgroundSize: pct(step / 5, frames) + ' 100%' }}>
      {Array.from({ length: Math.ceil(frames / step) }, (_, i) => i * step).map((f) => (
        <span key={f} style={{ left: pct(f, frames) }}>
          {timecode(f, step < fps)}
        </span>
      ))}
    </div>
  );
}
export function Timeline({
  model,
  props,
  target,
  frame,
  playing,
  busy,
  seek,
  setTab,
  change,
}: TimelineProps) {
  const { frames, body } = model;
  const lanes = useMemo(
    () => lanesFor(model, props, target === 'Landscape'),
    [model, props, target],
  );
  const [z, setZ] = useState(0),
    [collapsed, collapse] = useState(false);
  const [width, setWidth] = useState(1100);
  const [height, resize] = useState(0);
  const zoom = zooms[z];
  const scroller = useRef<HTMLDivElement>(null),
    ruler = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null),
    resizeStart = useRef<{ y: number; h: number } | null>(null);
  const saved = useRef<Record<string, number>>({});
  const shown = collapsed ? lanes.slice(0, 1) : lanes;
  useEffect(() => {
    const node = scroller.current!;
    const observer = new ResizeObserver(() => setWidth(Math.max(1, node.clientWidth - labelWidth)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const previous = useRef({ zoom, frame, width });
  useEffect(() => {
    const el = scroller.current!;
    const x = (frame / frames) * width * zoom;
    const before = previous.current;
    if (zoom !== before.zoom || width !== before.width)
      el.scrollLeft = Math.max(0, x - width * 0.4);
    else if (
      zoom > 1 &&
      drag.current === null &&
      (playing || frame !== before.frame) &&
      (x < el.scrollLeft || x >= el.scrollLeft + width - 1)
    )
      el.scrollLeft = Math.max(0, x - width * (playing ? 0.08 : 0.45));
    previous.current = { zoom, frame, width };
  }, [frame, zoom, width, playing, frames]);
  function scrub(e: ReactPointerEvent) {
    const rect = ruler.current!.getBoundingClientRect();
    seek(frameAt(e.clientX - rect.left, rect.width, frames));
  }
  function start(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !e.isPrimary) return;
    const node = e.target as Element;
    if (node.closest('.laneLabel')) return;
    const tab = node.closest<HTMLElement>('[data-tab]')?.dataset.tab;
    if (tab) setTab(tab);
    drag.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrub(e);
  }
  function flip(key: string) {
    const v = props[key],
      name = target + '-' + key;
    if (typeof v === 'boolean') change(key, !v);
    else if (typeof v === 'number') {
      if (v > 0) saved.current[name] = v;
      change(key, v > 0 ? 0 : (saved.current[name] ?? 1));
    }
  }
  const total = shown.length * 32 + 80;
  const boardHeight = collapsed ? total : height || total;
  return (
    <section
      aria-label="多轨时间轴"
      className="timeline editTracks"
      style={{ height: 'min(' + boardHeight + 'px, 45dvh)' }}
    >
      {!collapsed && (
        <div
          className="dragHeight"
          title="拖动调整时间轴高度"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            resizeStart.current = { y: e.clientY, h: e.currentTarget.parentElement!.clientHeight };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const a = resizeStart.current;
            if (a) resize(Math.min(total, Math.max(144, a.h + a.y - e.clientY)));
          }}
          onLostPointerCapture={() => {
            resizeStart.current = null;
          }}
        />
      )}
      <div className="trackTools">
        <b>时间轴</b>
        <time>{timecode(frame, true)}</time>
        <span>/ {timecode(frames, true)}</span>
        <div className="trackZoom">
          <button aria-label="缩小时间轴" disabled={z === 0} onClick={() => setZ(z - 1)}>
            <Glyph name="minus" />
          </button>
          <input
            type="range"
            min={0}
            max={zooms.length - 1}
            value={z}
            aria-label="时间轴缩放"
            aria-valuetext={zoom + ' 倍'}
            onChange={(e) => setZ(Number(e.target.value))}
          />
          <button
            aria-label="放大时间轴"
            disabled={z === zooms.length - 1}
            onClick={() => setZ(z + 1)}
          >
            <Glyph name="plus" />
          </button>
          <button title="显示全部时长" onClick={() => setZ(0)}>
            适应
          </button>
          <button
            title={collapsed ? '展开全部轨道' : '收起轨道'}
            aria-expanded={!collapsed}
            aria-label={collapsed ? '展开全部轨道' : '收起轨道'}
            onClick={() => collapse(!collapsed)}
          >
            <Glyph name={collapsed ? 'up' : 'down'} />
          </button>
        </div>
      </div>
      <div className="trackViewport" ref={scroller}>
        <div
          className="railSheet"
          style={{
            width: 'calc(' + zoom * 100 + '% - ' + (zoom - 1) * labelWidth + 'px)',
            gridTemplateColumns: labelWidth + 'px minmax(0,1fr)',
          }}
          onPointerDown={start}
          onPointerMove={(e) => {
            if (drag.current === e.pointerId) scrub(e);
          }}
          onLostPointerCapture={() => {
            drag.current = null;
          }}
        >
          <div className="laneLabel railCorner">30 FPS</div>
          <div
            ref={ruler}
            className="ruler"
            role="slider"
            aria-label="播放进度"
            aria-valuetext={timecode(frame, true)}
            aria-valuemin={0}
            aria-valuemax={frames - 1}
            aria-valuenow={frame}
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Home' || e.key === 'End') {
                e.preventDefault();
                seek(e.key === 'Home' ? 0 : frames - 1);
              }
            }}
          >
            <Ruler width={width * zoom} frames={frames} />
          </div>
          {shown.map((lane) => {
            const key = lane.toggle;
            const control = key && key in props ? key : undefined;
            const off = !!control && !props[control];
            const volume = Number(props[lane.volume || ''] ?? 1);
            const audioEnd = lane.kind === 'outro' ? frames - body : body;
            const name = lane.kind === 'captions' ? (off ? '显示' : '隐藏') : off ? '恢复' : '静音';
            const at = lane.clips.find((c) => c.from <= frame && frame < c.end);
            const mediaKey = lane.kind === 'media' && at?.key && at.key in props ? at.key : null;
            return (
              <div key={lane.kind} className={'lane lane-' + lane.kind + (off ? ' isOff' : '')}>
                <div className="laneLabel">
                  <Glyph name={lane.kind} />
                  <span>{lane.name}</span>
                  {control && (
                    <button
                      disabled={busy}
                      title={name + lane.name}
                      aria-label={name + lane.name}
                      aria-pressed={!off}
                      onClick={() => flip(control)}
                    >
                      <Glyph
                        name={
                          lane.kind === 'captions' ? (off ? 'hide' : 'eye') : off ? 'mute' : 'sound'
                        }
                      />
                    </button>
                  )}
                  {mediaKey && (
                    <button
                      disabled={busy}
                      title="切换当前文章素材"
                      aria-label="切换当前文章素材"
                      aria-pressed={!at?.muted}
                      onClick={() => flip(mediaKey)}
                    >
                      <Glyph name={at?.muted ? 'hide' : 'eye'} />
                    </button>
                  )}
                </div>
                <div className="laneBody" data-tab={lane.tab}>
                  {lane.audio && (
                    <div
                      className="audioRegion"
                      style={{
                        left: lane.kind === 'outro' ? pct(body, frames) : 0,
                        width: pct(audioEnd, frames),
                      }}
                    >
                      <Wave
                        key={lane.audio}
                        url={lane.audio}
                        length={audioEnd}
                        loop={lane.kind === 'music'}
                        duck={model.duck}
                        strength={Number(props.duckingStrength ?? 0)}
                        volume={volume}
                      />
                    </div>
                  )}
                  {lane.clips.map((c, i) => {
                    const title = [
                      c.label,
                      c.hint,
                      timecode(c.from, true) + ' – ' + timecode(c.end, true),
                    ]
                      .filter(Boolean)
                      .join(' · ');
                    return (
                      <button
                        key={i}
                        className={
                          'railClip' +
                          (at === c ? ' activeClip' : '') +
                          (c.muted ? ' clipMuted' : '')
                        }
                        title={title}
                        aria-label={lane.name + ' · ' + title}
                        style={{ left: pct(c.from, frames), width: pct(c.end - c.from, frames) }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            seek(c.from);
                            setTab(lane.tab);
                          }
                        }}
                      >
                        {c.image && <img src={c.image} alt="" draggable={false} />}
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <div className="needleLayer" style={{ left: labelWidth }}>
            <div className="needle" style={{ left: pct(frame, frames) }} />
          </div>
        </div>
      </div>
    </section>
  );
}
