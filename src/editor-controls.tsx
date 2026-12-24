import { useEffect, useRef, useState } from 'react';
import type { Task } from './editor-state.ts';
import { online } from './editor-online.ts';

export type ProjectItem = {
  id: string;
  title: string;
  poster?: string;
  active?: string;
  identity: string;
};
const paths = {
  folder: 'M2 7V5a2 2 0 0 1 2-2h6l3 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7Zm0 3h20',
  down: 'm6 9 6 6 6-6',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Zm-2 6 6 6',
  tick: 'm5 12 5 5 9-10',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7',
  close: 'M6 6l12 12M6 18 18 6',
  minimize: 'M5 12h14',
  video: 'M3 5h18v14H3zm7 4 5 3-5 3z',
  still: 'M3 3h18v18H3zm0 14 6-6 4 4 2-2 6 6M15 8h1',
  stack: 'm2 7 10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  export: 'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  next: 'm9 6 6 6-6 6',
  warn: 'M12 7v6m0 4h.1',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-5v5l4 2',
};
function Glyph({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
function Thumbnail({ item }: { item: ProjectItem }) {
  const [failed, fail] = useState(false);
  return (
    <span className="projectThumb">
      {item.poster && !failed ? (
        <img loading="lazy" alt="" src={item.poster} onError={() => fail(true)} />
      ) : (
        <Glyph name="video" />
      )}
    </span>
  );
}
function TrashDialog({
  item,
  blocked,
  onTrash,
  dismiss,
}: {
  item: ProjectItem;
  blocked?: string;
  onTrash: (item: ProjectItem) => Promise<void>;
  dismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function confirm() {
    if (pending || blocked) return;
    setPending(true);
    setError('');
    try {
      await onTrash(item);
      dialog.current?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : '删除失败，请重试。');
      setPending(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="exportDialog trashDialog"
      aria-labelledby="trashTitle"
      aria-describedby="trashInfo"
      onCancel={(e) => {
        if (pending) e.preventDefault();
      }}
      onClose={dismiss}
    >
      <h2 id="trashTitle">
        <Glyph name="trash" />
        {online ? '清理浏览器数据？' : '删除项目？'}
      </h2>
      <div className="exportJob">
        <Thumbnail item={item} />
        <span className="jobText">
          <b>{item.title}</b>
          <small>{online ? item.id : 'projects/' + item.id + '/'}</small>
        </span>
      </div>
      <p id="trashInfo">
        {online
          ? '将永久删除此案例在当前浏览器中的草稿和所有导出版本。公开案例和已下载的文件会保留。'
          : '整个本地项目文件夹将移到废纸篓，包括工程、素材、成片和所有历史版本。清空废纸篓前可在访达中恢复。'}
      </p>
      {(blocked || error) && (
        <p className="problem" role="alert">
          {blocked || error}
        </p>
      )}
      <div className="trashActions">
        <button className="outline" disabled={pending} onClick={() => dialog.current?.close()}>
          取消
        </button>
        <button className="trashConfirm" disabled={!!blocked || pending} onClick={confirm}>
          {pending ? '处理中…' : online ? '确认清理' : '移到废纸篓'}
        </button>
      </div>
    </dialog>
  );
}

export function ProjectPicker({
  items,
  current,
  disabled,
  currentBlock,
  onTrash,
  pause,
}: {
  items: ProjectItem[];
  current: ProjectItem;
  disabled: boolean;
  currentBlock?: string;
  onTrash: (item: ProjectItem) => Promise<void>;
  pause: () => void;
}) {
  const [deleting, setDeleting] = useState<ProjectItem | null>(null);
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(''),
    [cursor, setCursor] = useState(0);
  const box = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null),
    search = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const rows = [current, ...items.filter((i) => i.id !== current.id)].filter((i) =>
    (i.title + ' ' + i.id).toLowerCase().includes(term),
  );
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  function show() {
    setQuery('');
    setCursor(0);
    setOpen(true);
  }
  function select(item: ProjectItem) {
    close();
    if (item.id !== current.id) location.href = '?job=' + encodeURIComponent(item.id);
  }
  useEffect(() => {
    if (!open || deleting) return;
    search.current?.focus();
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open, deleting]);
  useEffect(() => {
    if (open) document.getElementById('job-option-' + cursor)?.scrollIntoView({ block: 'nearest' });
  }, [open, cursor, query]);
  return (
    <div
      className="picker"
      ref={box}
      onKeyDown={(e) => {
        if (!open) return;
        e.stopPropagation();
        if (deleting || e.nativeEvent.isComposing) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          close();
        }
        if (e.key === 'Enter' && rows[cursor] && !(e.target as Element).closest('.trashButton')) {
          e.preventDefault();
          select(rows[cursor]);
        }
        if (['ArrowUp', 'ArrowDown'].includes(e.key) && rows.length) {
          e.preventDefault();
          setCursor((cursor + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length);
        }
      }}
    >
      <button
        ref={trigger}
        className="projectTrigger"
        aria-label={'切换项目 · ' + current.title}
        title={current.title + ' · ' + current.id}
        aria-expanded={open}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (!open && e.key === 'ArrowDown') {
            e.preventDefault();
            show();
          }
        }}
      >
        <Glyph name="folder" />
        <b>{current.title}</b>
        <Glyph name="down" />
      </button>
      {open && (
        <div className="projectMenu">
          <div className="projectSearch">
            <Glyph name="search" />
            <input
              ref={search}
              role="combobox"
              aria-label="搜索项目"
              autoComplete="off"
              placeholder="搜索项目名称或编号"
              value={query}
              aria-controls="job-list"
              aria-expanded
              aria-activedescendant={rows[cursor] ? 'job-option-' + cursor : undefined}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
            />
            {query && (
              <button
                aria-label="清空搜索"
                tabIndex={-1}
                onClick={() => {
                  setQuery('');
                  setCursor(0);
                  search.current?.focus();
                }}
              >
                <Glyph name="close" />
              </button>
            )}
          </div>
          <div className="menuMeta">
            {term ? '搜索结果' : '可编辑项目'} <span>{rows.length}</span>
          </div>
          <div className="jobList" role="listbox" id="job-list" aria-label="项目列表">
            {rows.map((item, i) => (
              <div className="jobRow" key={item.id} role="presentation">
                <button
                  type="button"
                  role="option"
                  id={'job-option-' + i}
                  tabIndex={-1}
                  aria-selected={item.id === current.id}
                  className={i === cursor ? 'pointed' : ''}
                  title={item.title + ' · ' + item.id}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseMove={() => {
                    if (cursor !== i) setCursor(i);
                  }}
                  onClick={() => select(item)}
                >
                  <Thumbnail item={item} />
                  <span className="jobText">
                    <b>{item.title}</b>
                    <small>{item.id}</small>
                  </span>
                  {item.id === current.id && <Glyph name="tick" />}
                </button>
                <button
                  className="trashButton"
                  type="button"
                  aria-label={
                    (online ? '清理浏览器数据 · ' : '删除项目 · ') + item.title + ' · ' + item.id
                  }
                  title={online ? '清理草稿与已导出版本' : '删除项目及本地文件夹'}
                  tabIndex={cursor === i ? 0 : -1}
                  disabled={disabled}
                  onClick={() => {
                    pause();
                    setDeleting(item);
                  }}
                >
                  <Glyph name="trash" />
                </button>
              </div>
            ))}
          </div>
          {!rows.length && <div className="noJobs">没有找到匹配项目</div>}
          <div className="menuHints">
            <kbd>↑</kbd>
            <kbd>↓</kbd>选择<kbd>↵</kbd>打开<kbd>Esc</kbd>收起
          </div>
          {deleting && (
            <TrashDialog
              item={deleting}
              blocked={deleting.id === current.id ? currentBlock : undefined}
              onTrash={async (item) => {
                await onTrash(item);
                if (!online) setCursor(Math.max(0, Math.min(cursor, rows.length - 2)));
              }}
              dismiss={() => setDeleting(null)}
            />
          )}
        </div>
      )}
    </div>
  );
}

export const targetName = (k: string) =>
  k === 'Portrait'
    ? '竖屏 9:16'
    : k === 'Landscape'
      ? '横屏 16:9'
      : k.replace('Cover-', '封面 ').replace('x', ':').replace('-', ' · ');
function Elapsed({ task }: { task: Task }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!task.busy) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [task.busy]);
  if (!task.started) return null;
  const sec = Math.max(0, Math.floor(((task.finished || now) - task.started) / 1000));
  return (
    <time>
      <Glyph name="clock" />
      {String(Math.floor(sec / 60)).padStart(2, '0')}:{String(sec % 60).padStart(2, '0')}
    </time>
  );
}
type ExportProps = {
  current: ProjectItem;
  target: string;
  task: Task;
  hasRevision: boolean;
  saving: boolean;
  onExport: (mode: 'one' | 'all') => void;
  pause: () => void;
  dismiss: () => void;
  cancel?: () => void;
};
export function ExportPanel({
  current,
  target,
  task,
  hasRevision,
  saving,
  onExport,
  pause,
  dismiss,
  cancel,
}: ExportProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'pick' | 'status' | null>(null);
  const { busy, error, step, download } = task;
  const done = !!download && !busy && !error;
  const live = busy && step?.stage === 'render' ? step : null;
  const percentage = live?.percent;
  const heading = error
    ? '导出未完成'
    : done
      ? '导出完成'
      : step?.stage === 'check'
        ? '正在检查文件'
        : live
          ? '正在渲染'
          : '正在准备导出';
  const destination = task.mode === 'all' ? '完整版本' : task.target ? targetName(task.target) : '';
  const compactStage =
    live && live.count > 1
      ? '渲染 ' + live.index + '/' + live.count
      : step?.stage === 'check'
        ? '检查中'
        : '导出中';
  const cover = target.startsWith('Cover');
  function open(status: boolean) {
    pause();
    setView(status ? 'status' : 'pick');
    dialog.current?.showModal();
  }
  function close() {
    dialog.current?.close();
  }
  function run(mode: 'one' | 'all') {
    setView('status');
    onExport(mode);
  }
  const notice = !view && !busy && (error || done);
  return (
    <>
      <button
        className={'primary exportTrigger' + (busy ? ' busy' : '')}
        disabled={saving && !busy}
        onClick={() => open(busy)}
      >
        {busy ? (
          <>
            <i className="spin" />
            {compactStage}
            {percentage != null ? ' ' + percentage + '%' : ''}
          </>
        ) : (
          <>
            <Glyph name="export" />
            导出
          </>
        )}
      </button>
      {notice && (
        <div role="status" className={'exportNotice ' + (error ? 'failed' : '')}>
          <span className="resultMark">
            <Glyph name={error ? 'warn' : 'tick'} />
          </span>
          <button className="noticeInfo" onClick={() => open(true)}>
            {heading}
            <small>{destination ? destination + ' · ' : ''}查看详情</small>
          </button>
          {download && !error && (
            <a href={download} download={task.filename ?? true}>
              下载
            </a>
          )}
          <button aria-label="关闭导出提示" onClick={dismiss}>
            <Glyph name="close" />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="exportDialog"
        aria-labelledby="exportTitle"
        onClose={() => {
          if (view === 'status' && !busy) dismiss();
          setView(null);
        }}
      >
        <h2 id="exportTitle">
          {view === 'pick' ? '导出作品' : heading}
          <button aria-label={busy ? '收起导出进度' : '关闭'} onClick={close}>
            <Glyph name={busy ? 'minimize' : 'close'} />
          </button>
        </h2>
        <div className="exportJob">
          <Thumbnail item={current} />
          <span className="jobText">
            <b>{current.title}</b>
            <small>{current.id}</small>
          </span>
        </div>
        {view === 'pick' ? (
          <>
            {hasRevision && (
              <button className="exportChoice" onClick={() => run('one')}>
                <span className="choiceIcon">
                  <Glyph name={cover ? 'still' : 'video'} />
                </span>
                <span className="jobText">
                  <b>导出当前{targetName(target)}</b>
                  <small>
                    {cover ? 'JPG 封面' : 'MP4 视频'} ·{' '}
                    {online ? '在浏览器中渲染下载' : '单独保存到样片目录'}
                  </small>
                </span>
                <Glyph name="next" />
              </button>
            )}
            <button className="exportChoice" onClick={() => run('all')}>
              <span className="choiceIcon">
                <Glyph name="stack" />
              </span>
              <span className="jobText">
                <b>导出完整版本</b>
                <small>
                  {online
                    ? '横竖屏视频、六张封面和五平台文案 · ZIP'
                    : '按平台设置生成成片、封面和发布文案'}
                </small>
              </span>
              <Glyph name="next" />
            </button>
            <p>
              {!hasRevision && '首次导出需生成完整版本。'}导出前会自动保存所有画幅的修改。
              {online && '建议使用桌面版 Chrome，渲染时请保持页面打开。'}
            </p>
          </>
        ) : (
          <div className={'exportBody ' + (error ? 'failed' : done ? 'finished' : '')}>
            <div className="taskLine" role="status">
              {busy ? (
                <i className="spin" />
              ) : (
                <span className="resultMark">
                  <Glyph name={error ? 'warn' : 'tick'} />
                </span>
              )}
              <b>{live ? targetName(live.item) : destination || '导出任务'}</b>
              {live && live.count > 1 && (
                <small>
                  第 {live.index} / {live.count} 项
                </small>
              )}
              <Elapsed task={task} />
            </div>
            {busy && (
              <>
                <div className="meterLabel">
                  <span>
                    {live
                      ? '当前文件进度'
                      : step?.stage === 'check'
                        ? '检查输出并整理文件'
                        : '正在准备工程与素材'}
                  </span>
                  {percentage != null && <strong>{percentage}%</strong>}
                </div>
                <div
                  role="progressbar"
                  aria-label="当前文件渲染进度"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={percentage}
                  className="meter"
                >
                  <i
                    className={percentage == null ? 'indeterminate' : ''}
                    style={{ width: percentage == null ? '38%' : percentage + '%' }}
                  />
                </div>
                <div className="steps">
                  {['准备', '渲染', '检查'].map((s, i) => {
                    const at = live ? 1 : step?.stage === 'check' ? 2 : 0;
                    return (
                      <span key={s} className={i === at ? 'now' : i < at ? 'passed' : ''}>
                        <i />
                        {s}
                      </span>
                    );
                  })}
                </div>
                <button className="outline" onClick={close}>
                  收起进度，继续预览
                </button>
                {cancel && (
                  <button className="outline" onClick={cancel}>
                    取消导出
                  </button>
                )}
              </>
            )}
            {error && (
              <>
                <p className="problem" role="alert">
                  {error}
                </p>
                <button
                  className="outline"
                  onClick={() => {
                    dismiss();
                    setView('pick');
                  }}
                >
                  返回导出选项
                </button>
              </>
            )}
            {done && (
              <>
                <p>{task.note}</p>
                <a
                  className="primary downloadResult"
                  download={task.filename ?? true}
                  href={download}
                >
                  <Glyph name="download" />
                  下载导出文件
                </a>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
