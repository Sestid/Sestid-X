import { loadHistory, remember, forget, versionProps } from './pages-library.ts';
import { Timeline } from './editor-timeline.tsx';
import { Results, ProjectInfo, Mark, loadCatalog } from './editor-results.tsx';
import {
  example,
  editorData,
  online,
  repository,
  restoreDraft,
  saveDraft,
} from './editor-online.ts';
import {
  ProjectPicker,
  ExportPanel,
  targetName as label,
  type ProjectItem,
} from './editor-controls.tsx';
import { createRoot } from 'react-dom/client';
import { useRef, useState, useEffect, useMemo } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { Movie, Cover } from './editor-film.ts';
import type { Registry, Props } from './compose.ts';
import type { Task } from './editor-state.ts';

const model = editorData();
const initial = online ? restoreDraft(model) : model.props;
const { id, shots, frames, items, ids } = model;
const current = items.find((p) => p.id === id)!;
const pad = (n: number) => String(n).padStart(2, '0');
const time = (frame: number) =>
  pad(Math.floor(frame / 1800)) + ':' + pad(Math.floor(frame / 30) % 60);
async function api(route: string, data?: unknown, job = id) {
  if (online) throw Error('此操作需要本地版。');
  const response = await fetch(
    '/' + route + '/' + encodeURIComponent(job),
    data
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Sestidx': 'editor' },
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await response.json();
  if (!response.ok) throw Error(result.error || '请求失败');
  return result;
}
const icons = {
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v3',
  redo: 'M15 5l5 5-5 5m5-5H10a6 6 0 0 0-6 6v3',
  prev: 'M5 5v14M19 5l-10 7 10 7z',
  next: 'M19 5v14M5 5l10 7-10 7z',
  save: 'M4 4h13l3 3v13H4zM8 4v6h8V4M8 20v-6h8v6',
  play: 'M7 4v16l13-8z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  full: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
};
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill={name === 'play' || name === 'pause' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  );
}
type Step = { target: string; key: string; old: Props[string]; value: Props[string] };
const emptyTask: Task = { busy: false, note: '' };
const lastShot = shots[shots.length - 1];
const outro = lastShot.from + lastShot.frames;
function Editor() {
  const [projects, setProjects] = useState(items);
  const [catalog, setCatalog] = useState(model.catalog);
  const [reviewing, setReviewing] = useState(
    new URLSearchParams(location.search).get('view') === 'results',
  );
  const [started, startEditor] = useState(!online || !reviewing);
  const [info, showInfo] = useState(false);
  const project = catalog.find((p) => p.id === id);
  const revision = project?.versions.find((v) => v.key === project.active);
  const refreshId = useRef(0);
  async function refresh() {
    const seq = ++refreshId.current;
    if (online) {
      const data = await loadHistory();
      if (seq !== refreshId.current) {
        data.dispose();
        return;
      }
      setCatalog(data.catalog);
      setProjects(data.items);
      setRelease(() => data.dispose);
      return;
    }
    const data = await loadCatalog();
    if (seq !== refreshId.current) return;
    setCatalog(data.catalog);
    setProjects(data.items);
  }
  const [release, setRelease] = useState<() => void>();
  useEffect(() => release, [release]);
  useEffect(() => {
    if (!online) return;
    void refresh().catch(() => setNotice('无法读取浏览器版本库'));
    return () => {
      ++refreshId.current;
    };
  }, []);
  function view(results: boolean) {
    if (results === reviewing) return;
    player.current?.pause();
    document
      .querySelectorAll<HTMLMediaElement>('.right audio,.results audio,.results video')
      .forEach((m) => m.pause());
    setReviewing(results);
    if (!results) startEditor(true);
    const url = new URL(location.href);
    if (results) url.searchParams.set('view', 'results');
    else {
      url.searchParams.delete('view');
      url.hash = '';
    }
    url.searchParams.set('job', id);
    window.history.replaceState(null, '', url);
    if (results)
      void refresh().catch(() =>
        online ? setNotice('无法刷新浏览器版本库') : setErr('无法刷新本机项目库。'),
      );
  }
  const [registry, setRegistry] = useState(initial),
    [target, setTarget] = useState(ids[0]);
  const [frame, setFrame] = useState(0),
    [playing, setPlaying] = useState(false),
    [tab, setTab] = useState('分镜');
  const [saved, setSaved] = useState(initial),
    [saving, setSaving] = useState(false);
  const [task, setTask] = useState<Task>(emptyTask),
    [notice, setNotice] = useState(''),
    [err, setErr] = useState('');
  const [rev, setRev] = useState(model.revision);
  const [pollKey, setPollKey] = useState(0);
  const [undo, setUndo] = useState<Step[]>([]),
    [redo, setRedo] = useState<Step[]>([]);
  const player = useRef<PlayerRef>(null),
    version = useRef(model.version),
    last = useRef(0),
    position = useRef(0);
  const pending = useRef(false);
  const rendering = useRef<AbortController | null>(null);
  useEffect(() => {
    const url = task.download;
    if (online && url?.startsWith('blob:')) return () => URL.revokeObjectURL(url);
  }, [task.download]);
  const isCover = target.startsWith('Cover'),
    props = registry[target],
    [w, h] = model.sizes[target];
  const input = useMemo(() => ({ ...props, __coverB: target.endsWith('-B') }), [props, target]);
  const index = shots.findIndex((s) => frame >= s.from && frame < s.from + s.frames),
    shot = shots[index];
  const dirty = useMemo(
    () => JSON.stringify(registry) !== JSON.stringify(saved),
    [registry, saved],
  );
  const busy = saving || task.busy;
  async function trash(item: ProjectItem) {
    if (online) {
      await forget(item.id);
      if (item.id === id) {
        setRegistry(model.props);
        setSaved(model.props);
        setUndo([]);
        setRedo([]);
        setTask(emptyTask);
      }
      await refresh();
      setNotice('已清理浏览器中的项目数据');
      return;
    }
    const result = await api('trash', { identity: item.identity, confirm: item.id }, item.id);
    if (result.removed !== item.id) throw Error('未能确认删除结果，请刷新列表后核对。');
    if (item.id === id) {
      if (result.warning) window.alert(result.warning);
      location.replace('/');
      return;
    }
    ++refreshId.current;
    setCatalog((list) => list.filter((p) => p.id !== item.id));
    setProjects((list) => list.filter((p) => p.id !== item.id));
    if (result.warning) setErr(result.warning);
    setNotice('项目已移到废纸篓');
  }
  function switchTo(k: string) {
    if (k === target) return;
    player.current?.pause();
    if (!isCover) position.current = frame;
    setPlaying(false);
    setTarget(k);
    setFrame(k.startsWith('Cover') ? 0 : position.current);
    if (k.startsWith('Cover')) setTab('画面');
    else if (isCover) setTab('分镜');
  }
  function patch(k: string, key: string, value: Props[string]) {
    setRegistry((r) => ({ ...r, [k]: { ...r[k], [key]: value } }));
    setNotice('');
    setErr('');
  }
  function change(key: string, value: Props[string]) {
    if (busy || props[key] === value) return;
    player.current?.pause();
    const prev = undo.at(-1),
      now = Date.now(),
      group =
        prev &&
        prev.target === target &&
        prev.key === key &&
        now - last.current < 550 &&
        redo.length === 0;
    last.current = now;
    const step = { target, key, old: group ? prev.old : props[key], value };
    setUndo([...(group ? undo.slice(0, -1) : undo).slice(-99), step]);
    setRedo([]);
    patch(target, key, value);
  }
  function history(back: boolean) {
    if (busy) return;
    const step = (back ? undo : redo).at(-1);
    if (!step) return;
    last.current = 0;
    if (back) {
      setUndo(undo.slice(0, -1));
      setRedo([...redo, step]);
    } else {
      setRedo(redo.slice(0, -1));
      setUndo([...undo, step]);
    }
    switchTo(step.target);
    patch(step.target, step.key, back ? step.old : step.value);
  }
  function seek(f: number) {
    player.current?.pause();
    player.current?.seekTo(Math.max(0, Math.min(frames - 1, f)));
  }
  function go(i: number) {
    const s = shots[i];
    if (!s) return;
    seek(s.from + Math.min(16, Math.floor(s.frames / 2)));
    setTab('分镜');
  }
  function goOutro() {
    seek(outro + 8);
    setTab('分镜');
  }
  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const update = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    const play = () => setPlaying(true),
      pause = () => setPlaying(false);
    p.addEventListener('frameupdate', update);
    p.addEventListener('play', play);
    p.addEventListener('pause', pause);
    p.addEventListener('ended', pause);
    return () => {
      p.removeEventListener('frameupdate', update);
      p.removeEventListener('play', play);
      p.removeEventListener('pause', pause);
      p.removeEventListener('ended', pause);
    };
  }, [target, started]);
  useEffect(() => {
    document.querySelector('.list button.active')?.scrollIntoView({ block: 'nearest' });
  }, [index, target]);
  useEffect(() => {
    if (!online || !dirty || busy) return;
    const persist = () => {
      try {
        saveDraft(model, registry);
        setSaved(registry);
        setNotice('已自动保存');
      } catch {
        setErr('浏览器无法保存草稿，请检查站点存储权限。');
      }
    };
    const timer = window.setTimeout(persist, 600);
    window.addEventListener('pagehide', persist);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', persist);
    };
  }, [registry, dirty, busy]);
  async function commit(mode?: 'one' | 'all') {
    if (pending.current || busy) return;
    pending.current = true;
    setSaving(true);
    if (mode) setTask({ busy: true, mode, target, started: Date.now(), note: '准备导出' });
    setErr('');
    player.current?.pause();
    try {
      if (online) {
        saveDraft(model, registry);
        setSaved(registry);
        last.current = 0;
        setNotice('已保存到浏览器');
        if (mode) {
          const control = new AbortController();
          rendering.current = control;
          setSaving(false);
          const { exportPages } = await import('./pages-export.ts');
          const result = await exportPages(
            model,
            registry,
            target,
            mode,
            revision?.posts ?? [],
            (step) => setTask((prev) => ({ ...prev, step })),
            control.signal,
          );
          control.signal.throwIfAborted();
          const download = URL.createObjectURL(result.input);
          let note = '已保存，可在「原片与版本」中查看。';
          try {
            await remember(example(id), registry, result.outputs);
            await refresh();
          } catch {
            note = '浏览器版本库不可用或空间不足，请立即下载保存。';
          }
          setTask((prev) => ({
            ...prev,
            busy: false,
            download,
            filename: result.name,
            finished: Date.now(),
            note,
          }));
        }
        return;
      }
      if (dirty) {
        const changes: Registry = {};
        for (const key of ids)
          for (const [name, val] of Object.entries(registry[key])) {
            if (saved[key][name] !== val) (changes[key] ??= {})[name] = val;
          }
        const result = await api('save', { version: version.current, changes });
        version.current = result.version;
        setSaved(registry);
        last.current = 0;
        setNotice('已保存到工程');
      }
      if (mode) {
        setTask(await api('export', { version: version.current, target, mode }));
        setPollKey((k) => k + 1);
        setNotice('');
      }
    } catch (e) {
      if (mode)
        setTask({
          ...emptyTask,
          mode,
          target,
          error: rendering.current?.signal.aborted
            ? '已取消导出。'
            : (online ? '浏览器渲染失败，请使用最新版桌面 Chrome 或本地版。 ' : '') +
              (e as Error).message,
        });
      else setErr((e as Error).message);
    } finally {
      setSaving(false);
      rendering.current = null;
      pending.current = false;
    }
  }
  useEffect(() => {
    if (online) return;
    let alive = true,
      timer = 0;
    async function poll() {
      try {
        const result: Task = await api('progress');
        if (!alive) return;
        if (pending.current) return;
        setTask(result);
        if (result.download && !result.busy) void refresh().catch((e) => setErr(e.message));
        if (result.revision) setRev(result.revision);
        if (result.busy) timer = window.setTimeout(poll, 450);
      } catch {
        if (alive) setTask({ ...emptyTask, error: '无法连接编辑器，请检查本机服务后刷新。' });
      }
    }
    poll();
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [pollKey]);
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => {
      if (dirty || (online && busy)) {
        e.preventDefault();
        e.returnValue = true;
      }
    };
    const hotkey = (e: KeyboardEvent) => {
      if (
        reviewing ||
        document.querySelector('dialog[open]') ||
        (e.target as Element)?.closest('.picker')
      )
        return;
      const cmd = e.metaKey || e.ctrlKey,
        key = e.key.toLowerCase();
      if (cmd && key === 's') {
        e.preventDefault();
        void commit();
        return;
      }
      if ((e.target as Element)?.closest('input,textarea,select')) return;
      if (cmd && key === 'z') {
        e.preventDefault();
        history(!e.shiftKey);
      }
      if (e.code === 'Space' && !isCover) {
        e.preventDefault();
        player.current?.toggle();
      }
      if (key === 'arrowleft' || key === 'arrowright') {
        e.preventDefault();
        seek(frame + (key === 'arrowleft' ? -1 : 1));
      }
    };
    window.addEventListener('beforeunload', leave);
    window.addEventListener('keydown', hotkey);
    return () => {
      window.removeEventListener('beforeunload', leave);
      window.removeEventListener('keydown', hotkey);
    };
  });
  function text(key: string, name: string, multi = false) {
    if (!(key in props)) return null;
    const attr = {
      value: String(props[key]),
      onChange: (e: { target: { value: string } }) => change(key, e.target.value),
      maxLength: key.startsWith('mediaCaption') ? 22 : key === 'title' ? 100 : 160,
    };
    return (
      <label className="field">
        {name}
        {multi ? <textarea {...attr} rows={2} /> : <input {...attr} />}
      </label>
    );
  }
  function toggle(key: string, name: string) {
    if (!(key in props)) return null;
    return (
      <label className="line">
        {name}
        <input
          type="checkbox"
          checked={!!props[key]}
          onChange={(e) => change(key, e.target.checked)}
        />
      </label>
    );
  }
  function slider(key: string, name: string, min = 0, max = 1, step = 0.01) {
    if (!(key in props)) return null;
    const value = Number(props[key]);
    return (
      <label className="range">
        <span>
          {name}
          <b>{step === 1 ? value : Math.round(100 * value) + '%'}</b>
        </span>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => change(key, Number(e.target.value))}
        />
      </label>
    );
  }
  function color(key: string, name: string) {
    if (!(key in props)) return null;
    return (
      <label className="line">
        {name}
        <span className="color">
          <input
            type="color"
            value={String(props[key])}
            onChange={(e) => change(key, e.target.value)}
          />
          {String(props[key]).toUpperCase()}
        </span>
      </label>
    );
  }
  const covers = ids.filter((x) => x.startsWith('Cover'));
  const voice = shot?.id;
  return (
    <main className={reviewing ? 'reviewing' : ''}>
      <header>
        <div className="logo">
          {model.logo ? (
            <img src="/brand.png" width="36" height="36" alt="" />
          ) : (
            <svg width="27" height="27" viewBox="0 0 30 30" fill="#ff9959">
              <path d="M2 11 10 2h19l-5 6H12l-2 2 17 9-8 9H0l6-6h11l2-2z" />
            </svg>
          )}
          SESTID <em>X</em>
        </div>
        {online ? (
          reviewing && (
            <button className="resultBtn outline" onClick={() => view(false)}>
              ← 返回编辑器
            </button>
          )
        ) : (
          <div className="modeSwitch group">
            <button aria-pressed={!reviewing} onClick={() => view(false)}>
              <Mark name="timeline" />
              剪辑
            </button>
            <button aria-pressed={reviewing} onClick={() => view(true)}>
              <Mark name="film" />
              成片与发布
            </button>
          </div>
        )}
        {!reviewing && (
          <ProjectPicker
            current={projects.find((p) => p.id === id) ?? current}
            items={projects}
            disabled={saving || (online && task.busy)}
            currentBlock={
              busy
                ? '请等待当前任务完成。'
                : dirty
                  ? '当前项目有未保存的修改，请先保存再删除。'
                  : undefined
            }
            onTrash={trash}
            pause={() => player.current?.pause()}
          />
        )}
        <div className="status">
          {reviewing && started && <span title={current.title}>剪辑中 · {current.title}　</span>}
          {saving
            ? '正在保存'
            : dirty
              ? '● 未保存'
              : notice || (online ? '在线体验' : '已保存')}{' '}
          {rev && ' · ' + rev}
        </div>
        {!reviewing && (
          <>
            <div className="actions">
              <button
                aria-label="撤销"
                title="撤销 ⌘Z"
                disabled={!undo.length || busy}
                onClick={() => history(true)}
              >
                <Icon name="undo" />
              </button>
              <button
                aria-label="重做"
                title="重做 ⇧⌘Z"
                disabled={!redo.length || busy}
                onClick={() => history(false)}
              >
                <Icon name="redo" />
              </button>
            </div>
            <button className="outline" disabled={busy || !dirty} onClick={() => commit()}>
              <Icon name="save" />
              {online ? '保存草稿' : '保存'}
            </button>
          </>
        )}
        {online ? (
          <>
            {!reviewing && (
              <button
                disabled={busy}
                className="resetExample"
                title="恢复当前案例的初始设置"
                onClick={() => {
                  if (!window.confirm('恢复此案例的全部画幅？浏览器里保存的这份草稿也会重置。'))
                    return;
                  try {
                    saveDraft(model, model.props);
                  } catch {
                    setErr('无法重置浏览器草稿。');
                    return;
                  }
                  setRegistry(model.props);
                  setSaved(model.props);
                  setUndo([]);
                  setRedo([]);
                  setErr('');
                  setNotice('已恢复原样');
                }}
              >
                重置
              </button>
            )}
            {reviewing && (
              <a
                className="resultBtn primary repoLink"
                href={repository}
                target="_blank"
                rel="noopener"
              >
                GitHub ↗
              </a>
            )}
          </>
        ) : null}
        {(!online || !reviewing || task.busy) && (
          <div className="exportSlot" hidden={reviewing && !task.busy}>
            <ExportPanel
              current={current}
              task={task}
              hasRevision={online || !!rev}
              cancel={online ? () => rendering.current?.abort() : undefined}
              target={target}
              saving={saving}
              pause={() => player.current?.pause()}
              onExport={commit}
              dismiss={() => setTask(emptyTask)}
            />
          </div>
        )}
      </header>
      {reviewing && (
        <Results
          catalog={catalog}
          current={id}
          refresh={refresh}
          onRestore={
            online && !busy
              ? async (job, key) => {
                  if (
                    !window.confirm(
                      '将这个版本的全部画幅恢复为当前草稿？会覆盖该案例的现有草稿，导出记录会保留。',
                    )
                  )
                    return;
                  const m = example(job);
                  const props = await versionProps(m, key);
                  saveDraft(m, props);
                  if (job === id) {
                    setRegistry(props);
                    setSaved(props);
                    setUndo([]);
                    setRedo([]);
                    setTask(emptyTask);
                    setNotice('已恢复到所选版本');
                    view(false);
                  } else location.href = '?job=' + encodeURIComponent(job);
                }
              : undefined
          }
          onEdit={(job) => {
            if (job === id) view(false);
            else if (dirty || busy)
              window.open('?job=' + encodeURIComponent(job), '_blank', 'noopener');
            else location.href = '?job=' + encodeURIComponent(job);
          }}
        />
      )}
      <div className="editArea" inert={reviewing}>
        <aside className="left">
          <h2>
            {isCover ? '封面版本' : '分镜列表'}
            <small>{isCover ? covers.length : shots.length}</small>
          </h2>
          <div className="list">
            {isCover
              ? covers.map((k) => (
                  <button
                    key={k}
                    className={k === target ? 'active' : ''}
                    onClick={() => switchTo(k)}
                  >
                    <b>{label(k)}</b>
                    <span>{registry[k].title}</span>
                  </button>
                ))
              : shots.map((s, i) => (
                  <button key={s.id} className={i === index ? 'active' : ''} onClick={() => go(i)}>
                    <div>
                      <small>{pad(i + 1)}</small>
                      <b>{props['heading_' + s.id] || s.headline || s.id}</b>
                      <time>{time(s.from)}</time>
                    </div>
                    <span>{s.text}</span>
                  </button>
                ))}
            {!isCover && outro < frames && (
              <button className={!shot ? 'active' : ''} onClick={goOutro}>
                <div>
                  <b>品牌片尾</b>
                  <time>{time(outro)}</time>
                </div>
              </button>
            )}
          </div>
        </aside>
        <section
          className="center"
          onPlayCapture={() => {
            document.querySelectorAll<HTMLAudioElement>('.right audio').forEach((a) => a.pause());
          }}
        >
          <nav>
            <div className="group">
              {ids
                .filter((k) => !k.startsWith('Cover'))
                .map((k) => (
                  <button key={k} className={k === target ? 'on' : ''} onClick={() => switchTo(k)}>
                    {label(k)}
                  </button>
                ))}
              {!!covers.length && (
                <button className={isCover ? 'on' : ''} onClick={() => switchTo(covers[0])}>
                  封面
                </button>
              )}
            </div>
            <time>
              {w} × {h}
            </time>
          </nav>
          <div className="stage">
            <div
              className="canvas"
              style={{ width: `min(100cqw, ${(100 * w) / h}cqh)`, aspectRatio: w + '/' + h }}
            >
              {started && (
                <Player
                  key={target}
                  ref={player}
                  component={isCover ? Cover : Movie}
                  inputProps={input}
                  compositionWidth={w}
                  compositionHeight={h}
                  durationInFrames={isCover ? 1 : frames}
                  fps={30}
                  initialFrame={isCover ? 0 : position.current}
                  controls={false}
                  clickToPlay={!isCover}
                  spaceKeyToPlayOrPause={false}
                  moveToBeginningWhenEnded={false}
                  style={{ width: '100%', height: '100%' }}
                  errorFallback={({ error }) => (
                    <div className="problem">预览失败 · {error.message}</div>
                  )}
                />
              )}
            </div>
          </div>
          <footer>
            {!isCover ? (
              <>
                <time>
                  {time(frame)}
                  <small>:{pad(frame % 30)}</small> / {time(frames)}
                </time>
                <div className="play">
                  <button
                    aria-label="上一镜"
                    disabled={index === 0}
                    onClick={() => go(index === -1 ? shots.length - 1 : index - 1)}
                  >
                    <Icon name="prev" />
                  </button>
                  <button
                    className="round"
                    aria-label={playing ? '暂停' : '播放'}
                    onClick={() => player.current?.toggle()}
                  >
                    <Icon name={playing ? 'pause' : 'play'} />
                  </button>
                  <button
                    aria-label="下一镜"
                    disabled={index < 0 || (index === shots.length - 1 && outro >= frames)}
                    onClick={() => (index === shots.length - 1 ? goOutro() : go(index + 1))}
                  >
                    <Icon name="next" />
                  </button>
                </div>
              </>
            ) : (
              <span>{label(target)}</span>
            )}
            <button aria-label="全屏" onClick={() => player.current?.requestFullscreen()}>
              <Icon name="full" />
            </button>
          </footer>
        </section>
        <aside
          className="right"
          onPlayCapture={(e) => {
            player.current?.pause();
            for (const audio of e.currentTarget.querySelectorAll('audio'))
              if (audio !== e.target) audio.pause();
          }}
        >
          <h2>
            {info ? '发布资料' : '属性调整'}
            {online ? (
              <button className="versionsLink" onClick={() => view(true)} disabled={busy}>
                <Mark name="film" /> 原片与版本
              </button>
            ) : (
              <small>{info ? revision?.key : label(target)}</small>
            )}
            {project && (
              <button
                className="inspectorSwitch"
                aria-pressed={info}
                onClick={() => showInfo(!info)}
              >
                {info ? '返回属性' : '文案与文件'}
              </button>
            )}
          </h2>
          {info && project ? (
            <ProjectInfo
              key={revision?.key}
              project={project}
              revision={revision}
              draft={registry}
              compact
            />
          ) : (
            <>
              <nav>
                {(isCover ? ['画面'] : ['分镜', '画面', '声音']).map((k) => (
                  <button key={k} className={k === tab ? 'selected' : ''} onClick={() => setTab(k)}>
                    {k}
                  </button>
                ))}
              </nav>
              <fieldset disabled={busy} key={tab + target + (tab === '分镜' ? voice : '')}>
                {tab === '分镜' &&
                  (shot ? (
                    <>
                      <h3>
                        第 {pad(index + 1)} 镜{' '}
                        <time>
                          {time(shot.from)} – {time(shot.from + shot.frames)}
                        </time>
                      </h3>
                      <p className="script">{shot.text}</p>
                      {text('heading_' + voice, '镜头标题')}
                      {text('note_' + voice, '辅助文字')}
                      {text('emphasis_' + voice, '字幕重点词 · 用 | 分隔')}
                      {!('heading_' + voice in props) && (
                        <p>旧版工程仅开放全局属性，可切到「画面」调整。</p>
                      )}
                      {shot.media && (
                        <>
                          <h3>文章素材 · {shot.media.id}</h3>
                          {toggle('showMedia_' + voice, '显示原文素材')}
                          {text('mediaCaption_' + voice, '素材图注')}
                          {toggle('fillMedia_' + voice, '裁剪填满画面')}
                          {props['fillMedia_' + voice] && (
                            <>
                              {slider('focusX_' + voice, '水平焦点', 0, 100, 1)}
                              {slider('focusY_' + voice, '垂直焦点', 0, 100, 1)}
                            </>
                          )}
                        </>
                      )}
                      {online && (
                        <p>
                          {project?.kind === '定制案例'
                            ? '原工程配音 · ' + revision?.voice
                            : '入门样片'}{' '}
                          · 草稿保存在当前浏览器。
                        </p>
                      )}
                    </>
                  ) : (
                    <p>品牌片尾使用工程内的原视频，可在声音面板调整音量。</p>
                  ))}
                {tab === '画面' && (
                  <>
                    {text('title', isCover ? '封面标题 · 最多两行' : '全片标题', isCover)}
                    {color('accent', '主题色')}
                    {!isCover && (
                      <>
                        {toggle('showCaptions', '显示字幕')}
                        {color('highlightColor', '字幕重点色')}
                      </>
                    )}
                    <h3>图解位置</h3>
                    {slider('zoom', '缩放', 0.6, 1.35)}
                    {slider('offsetX', '水平偏移', -220, 220, 1)}
                    {slider('offsetY', '垂直偏移', -220, 220, 1)}
                    <p>调整仅影响当前画幅的图解层。</p>
                  </>
                )}
                {tab === '声音' &&
                  ('musicEnabled' in props ? (
                    <>
                      {slider('voiceVolume', '旁白')}
                      {toggle('musicEnabled', '背景音乐')}
                      {props.musicEnabled && (
                        <>
                          <label className="field">
                            配乐曲目
                            <select
                              value={String(props.musicTrack)}
                              onChange={(e) => change('musicTrack', e.target.value)}
                            >
                              {model.tracks.map((k) => (
                                <option key={k} value={k}>
                                  {model.trackNames?.[k] ? model.trackNames[k] + ' · ' + k : k}
                                </option>
                              ))}
                            </select>
                          </label>
                          {slider('musicVolume', '配乐音量')}
                          {slider('duckingStrength', '旁白期间降低配乐')}
                        </>
                      )}
                      {toggle('sfxEnabled', '动作音效')}
                      {props.sfxEnabled && slider('sfxVolume', '音效音量')}
                      {slider('outroVolume', '片尾原声')}
                    </>
                  ) : (
                    <>
                      <p>此工程没有独立配乐和音效轨道。</p>
                    </>
                  ))}
              </fieldset>
            </>
          )}
        </aside>
        {isCover ? (
          <section className="timeline timelineCovers">
            <div className="coverOptions">
              {covers.map((k) => (
                <button key={k} className={k === target ? 'on' : ''} onClick={() => switchTo(k)}>
                  {label(k)}
                </button>
              ))}
            </div>
          </section>
        ) : (
          started && (
            <Timeline
              model={model}
              props={props}
              target={target}
              frame={frame}
              playing={playing}
              busy={busy}
              seek={seek}
              setTab={setTab}
              change={change}
            />
          )
        )}
      </div>
      {err && (
        <div role="alert" className="message problem">
          {err}
          <button aria-label="关闭提示" onClick={() => setErr('')}>
            ×
          </button>
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById('app')!).render(<Editor />);
