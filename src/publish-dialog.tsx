import { useEffect, useRef, useState } from 'react';
import type { PublishState } from './editor-publish.ts';

export function PublishDialog({
  current,
  dirty,
  disabled,
  pause,
}: {
  current?: string;
  dirty?: boolean;
  disabled?: boolean;
  pause?: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, set] = useState<PublishState>({ options: [] });
  const [selected, select] = useState('');
  const [loading, load] = useState(false);
  const [accepted, accept] = useState(false);
  const [review, show] = useState(false);
  const choice =
    state.options.find((x) => x.id === selected) ??
    state.options.find((x) => x.job === current) ??
    state.options[0];
  const preview = review ? state.preview : undefined;
  const blocked = !!(dirty && choice?.job === current);
  async function request(body?: unknown, open = false) {
    if (body || open) load(true);
    try {
      const res = await fetch(
        '/publication',
        body
          ? {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'X-Sestidx': 'editor' },
              body: JSON.stringify(body),
            }
          : {},
      );
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      set(data);
      if (data.preview && (open || body || state.busy)) {
        select(data.preview.id);
        accept(false);
        show(true);
      }
      if (!data.preview) show(false);
    } catch (e) {
      set((s) => ({
        ...s,
        busy: false,
        error: e instanceof Error ? e.message : '无法连接本机服务。',
      }));
    } finally {
      load(false);
    }
  }
  useEffect(() => {
    if (!state.busy) return;
    const timer = setTimeout(() => void request(), 1200);
    return () => clearTimeout(timer);
  }, [state]);
  function back() {
    show(false);
    if (state.preview) void request({ action: 'discard', token: state.preview.token });
  }
  function begin(action: string) {
    void request({ action, id: state.pending || choice?.id, job: choice?.job });
  }
  return (
    <>
      <button
        className="outline publishTrigger"
        disabled={disabled}
        onClick={() => {
          pause?.();
          ref.current?.showModal();
          select('');
          accept(false);
          show(false);
          void request(undefined, true);
        }}
      >
        <svg
          aria-hidden
          width="17"
          height="17"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 18a5 5 0 0 1-1-9.9A7 7 0 0 1 18.5 9 4.5 4.5 0 0 1 19 18M12 21V10m-4 4 4-4 4 4" />
        </svg>
        {state.busy ? '发布处理中' : '发布到线上'}
      </button>
      <dialog
        className="exportDialog publishDialog"
        aria-label="发布到线上"
        ref={ref}
        onClose={() => {
          if (preview && !loading) back();
        }}
      >
        <h2>
          发布到线上
          <button aria-label="关闭发布窗口" onClick={() => ref.current?.close()}>
            ×
          </button>
        </h2>
        {state.repository && (
          <div className="publishRepo">
            GitHub Pages <span>{state.repository} · main</span>
          </div>
        )}
        {loading ? (
          <p>正在读取项目信息…</p>
        ) : state.busy ? (
          <>
            <progress aria-label="发布进度" />
            <p role="status">{state.note}</p>
            <p>可以收起窗口。请保持本机编辑器服务运行。</p>
          </>
        ) : preview ? (
          <>
            <div className="publishTitle">
              {preview.title} {preview.revision && <small>· {preview.revision}</small>}
            </div>
            {preview.names.length > 0 ? (
              <>
                <details>
                  <summary>
                    公开 {preview.names.length} 个文件 · {(preview.bytes / 1048576).toFixed(1)} MB
                  </summary>
                  {preview.names.map((n) => (
                    <code key={n}>{n}</code>
                  ))}
                </details>
                <p>
                  访客可单独下载动画源码、成片、旁白、配乐、音效、品牌、画面和精简工程。已排除参考录音、音色库、原文、个人配置和历史版本。
                </p>
                {preview.warning && <p className="problem">{preview.warning}</p>}
              </>
            ) : (
              <p>
                {state.pending
                  ? '继续推送或部署上次确认的提交，不会带入新的工程改动。'
                  : '将从在线编辑器撤下作品，保留本地工程。Git 历史、README 案例及他人已下载的文件仍会保留。'}
              </p>
            )}
            <label className="publishConsent">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => accept(e.target.checked)}
              />
              {preview.names.length
                ? '我已核对动画代码和素材，确认可公开并部署到 Pages'
                : '确认执行此操作并部署到 Pages'}
            </label>
            <div className="publishActions">
              <button className="outline" onClick={back}>
                返回
              </button>
              <button
                className="primary"
                disabled={!accepted}
                onClick={() =>
                  void request({
                    id: preview.id,
                    token: preview.token,
                    confirm: true,
                    action: state.pending ? 'retry' : preview.names.length ? 'publish' : 'remove',
                  })
                }
              >
                {preview.action === '取消发布' ? '确认下架' : '确认' + preview.action}
              </button>
            </div>
          </>
        ) : state.pending ? (
          <>
            <p>上次提交仍有推送或部署待完成。请先处理该提交。</p>
            <button className="outline" onClick={() => begin('retry')}>
              重试上次部署
            </button>
          </>
        ) : (
          choice && (
            <>
              <label className="publishSelect">
                选择项目
                <select
                  value={choice.id}
                  onChange={(e) => {
                    select(e.target.value);
                    set((s) => ({ ...s, error: '', note: '', site: '', link: '' }));
                  }}
                >
                  {state.options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.published ? '已发布' : '未发布'} · {o.title}{' '}
                      {o.job ? '(' + o.job + ')' : '（仅线上）'}
                    </option>
                  ))}
                </select>
              </label>
              <p>
                {blocked
                  ? '当前工程有未保存的修改，请先保存并导出完整版本。'
                  : choice.job
                    ? '使用最近一次导出的版本。下一步会检查隐私并列出公开文件，确认后才会推送。'
                    : '本机没有对应工程，仍可撤下在线作品。'}
              </p>
              <div className="publishActions">
                {choice.published && (
                  <button className="unpublish" onClick={() => begin('remove')}>
                    取消发布
                  </button>
                )}
                {choice.job && (
                  <button className="primary" disabled={blocked} onClick={() => begin('publish')}>
                    {choice.published ? '更新已发布项目' : '检查并发布'}
                  </button>
                )}
              </div>
            </>
          )
        )}
        {state.error && (
          <p className="problem" role="alert">
            {state.error}
          </p>
        )}
        {!state.busy && state.note && <p role="status">{state.note}</p>}
        {state.link && (
          <a target="_blank" rel="noopener" href={state.link}>
            查看部署进度 ↗
          </a>
        )}
        {state.site && (
          <a target="_blank" rel="noopener" href={state.site}>
            打开线上编辑器 ↗
          </a>
        )}
      </dialog>
    </>
  );
}
