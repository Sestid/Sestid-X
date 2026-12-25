import { hashtags, postText } from './social.ts';
import { memo, useEffect, useRef, useState } from 'react';
import type { LibraryProject as Project } from './dashboard.ts';
import type { ProjectItem } from './editor-controls.tsx';
import { online } from './editor-online.ts';
import { StudioDownload, StemPlayer } from './pages-tools.tsx';
import type { Registry } from './film-defaults.ts';
import { forget } from './pages-library.ts';

type Revision = Project['versions'][number];
type Media = Project['extras'];
export type Catalog = { catalog: Project[]; items: ProjectItem[]; logo?: boolean };
export async function loadCatalog(): Promise<Catalog> {
  const res = await fetch('/library');
  if (!res.ok) throw Error('无法刷新项目库，请检查本机服务。');
  return res.json();
}
const asset = (url: string) => (online ? url : '/asset/' + url);
const currentVersion = (p: Project) => p.versions.find((v) => v.key === p.active) ?? p.versions[0];
const voice = (name?: string) => name?.replace(/^qwen:/, '').replace(/^clone:/, '克隆 · ');
const duration = (s?: number) =>
  s
    ? [Math.floor(Math.round(s) / 60), Math.round(s) % 60]
        .map((n) => String(n).padStart(2, '0'))
        .join(':')
    : '';
function date(n: number, short = false) {
  if (!n) return '';
  return new Date(n).toLocaleString('zh-CN', {
    year: short ? undefined : 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: short ? undefined : '2-digit',
    minute: short ? undefined : '2-digit',
    hour12: false,
  });
}
const icons = {
  refresh: 'M20 4v6h-6m6 0a8 8 0 1 0-1 7',
  folder: 'M3 6h7l2 2h9v12H3zM3 11h18',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  edit: 'M4 16 16 4l4 4L8 20H4zM14 6l4 4',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6',
  expand: 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  film: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  timeline: 'M3 6h8m4 0h6M3 12h3m4 0h11M3 18h13m4 0h1M11 4v4m-5 2v4m10 2v4',
};
export function Mark({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
      aria-hidden
    >
      <path d={icons[name]} />
    </svg>
  );
}

function Copy({ text, label }: { text: string; label: string }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2100);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <button
      className="copyResult outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus('已复制');
        } catch {
          setStatus('复制失败，请手动选择文字');
        }
      }}
    >
      <Mark name="copy" />
      <span aria-live="polite">{status || label}</span>
    </button>
  );
}

function Writing({ posts }: { posts: Revision['posts'] }) {
  const [platform, setPlatform] = useState(0);
  const post = posts[platform] ?? posts[0];
  const tags = hashtags(post);
  return (
    <>
      <div className="platforms">
        {posts.map((p, i) => (
          <button key={p.name} aria-pressed={p === post} onClick={() => setPlatform(i)}>
            {p.name}
          </button>
        ))}
      </div>
      <div key={post.name}>
        <div className="resultLabel">推荐标题</div>
        <strong className="postTitle">{post.titles[0]}</strong>
        <div className="resultLabel">正文</div>
        <p>{post.caption}</p>
        {tags && <p className="postTags">{tags}</p>}
        {post.chapters && (
          <>
            <div className="resultLabel">{online ? '剪辑示例章节' : '视频章节'}</div>
            <p>{post.chapters}</p>
          </>
        )}
        <Copy label="复制发布文案" text={postText(post)} />
        {post.titles.length > 1 && (
          <details>
            <summary>备选标题 · {post.titles.length - 1}</summary>
            {post.titles.slice(1).map((t, i) => (
              <p key={i}>{t}</p>
            ))}
          </details>
        )}
      </div>
    </>
  );
}

function Files({ items, label }: { items: Media['files']; label: string }) {
  if (!items.length) return null;
  return (
    <>
      <div className="resultLabel">{label}</div>
      {items.map((f) => (
        <a
          className="resultFile"
          key={f.url}
          href={asset(f.url)}
          target="_blank"
          rel="noopener"
          download={f.filename || online || /\.(zip|srt|html)$/i.test(f.url)}
        >
          {f.name}
          <Mark name="download" />
        </a>
      ))}
    </>
  );
}
function AudioList({ audio }: { audio: Media['audio'] }) {
  return (
    <>
      {audio.map((a) => (
        <div className="resultAudio" key={a.url}>
          <a href={asset(a.url)} download title={'下载 ' + a.name}>
            {a.name}
            <Mark name="download" />
          </a>
          <audio controls preload="none" src={asset(a.url)} aria-label={a.name} />
        </div>
      ))}
    </>
  );
}

export const ProjectInfo = memo(function ProjectInfo({
  project: p,
  revision: r,
  compact = false,
  draft,
}: {
  project: Project;
  revision?: Revision;
  compact?: boolean;
  draft?: Registry;
}) {
  const [selected, select] = useState('');
  const tabs = [
    ...(r?.posts.length ? ['发布文案'] : []),
    ...(r?.script ? ['口播稿'] : []),
    '项目文件',
  ];
  const tab = tabs.includes(selected) ? selected : tabs[0];
  const audio = [
    ...(r?.audio || []),
    ...(r || p.extras.videos.length || compact ? p.extras.audio : []),
  ];
  return (
    <div className="projectInfo">
      <nav>
        {tabs.map((t) => (
          <button key={t} aria-pressed={t === tab} onClick={() => select(t)}>
            {t}
          </button>
        ))}
      </nav>
      <div className="infoScroll" key={tab}>
        {tab === '发布文案' && r ? (
          <Writing posts={r.posts} />
        ) : tab === '口播稿' && r ? (
          <>
            <p>{r.script}</p>
            <Copy label="复制口播稿" text={r.script} />
          </>
        ) : (
          <>
            {online && r && (
              <>
                {draft && (
                  <StudioDownload id={p.id} revision={r.key} posts={r.posts} draft={draft} />
                )}
                <Copy label="复制 Studio 启动命令" text="npm ci && npm run studio" />
                <p className="studioNote">解压工程后，在工程目录用 Node 24 运行上面的命令。</p>
              </>
            )}
            {p.studio && !online && (
              <Copy label="复制 Studio 启动命令" text={'npm run studio -- --job ' + p.id} />
            )}
            <Files
              label={
                online
                  ? r?.key === 'demo'
                    ? '公开样片与剪辑资料'
                    : '所选导出版本'
                  : '所选版本 · ' + r?.key
              }
              items={r?.files || []}
            />
            <Files label="项目资料" items={p.extras.files} />
            {online && r && <StemPlayer id={p.id} revision={r.key} draft={draft} />}
            {!!audio.length && (
              <>
                <div className="resultLabel">{online ? '原始音频素材' : '音频与分轨'}</div>
                <AudioList audio={audio} />
              </>
            )}
            {!audio.length && !p.studio && !r?.files.length && !p.extras.files.length && (
              <p>暂无可用文件</p>
            )}
          </>
        )}
      </div>
    </div>
  );
});

function Gallery({ pictures }: { pictures: Media['pictures'] }) {
  const [index, choose] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const image = pictures[index] ?? pictures[0];
  if (!image) return null;
  const move = (direction: number) =>
    choose((i) => (i + direction + pictures.length) % pictures.length);
  return (
    <>
      <div className="galleryTitle">
        封面与预览 <small>{pictures.length}</small>
      </div>
      <div className="resultGallery">
        {pictures.map((pic, i) => (
          <button
            key={pic.url}
            onClick={() => {
              choose(i);
              dialog.current?.showModal();
            }}
          >
            <img src={asset(pic.url)} loading="lazy" alt={pic.name} />
            <span>
              {pic.name}
              <Mark name="expand" />
            </span>
          </button>
        ))}
      </div>
      <dialog
        className="pictureDialog"
        ref={dialog}
        aria-label="查看原图"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') move(-1);
          if (e.key === 'ArrowRight') move(1);
        }}
      >
        <div>
          <button aria-label="上一张" onClick={() => move(-1)}>
            ‹
          </button>
          <strong>{image.name}</strong>
          <small>
            {index + 1} / {pictures.length}
          </small>
          <button aria-label="下一张" onClick={() => move(1)}>
            ›
          </button>
          <a
            className="resultBtn outline"
            href={asset(image.url)}
            download={image.filename || true}
          >
            下载原图
          </a>
          <button aria-label="关闭图片" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </div>
        <img src={asset(image.url)} alt={image.name} />
      </dialog>
    </>
  );
}

function VideoPreview({
  videos,
  index,
  choose,
}: {
  videos: Media['videos'];
  index: number;
  choose: (i: number) => void;
}) {
  const clip = videos[index] ?? videos[0];
  const player = useRef<HTMLVideoElement>(null);
  const resume = useRef({ time: 0, playing: false });
  const [size, setSize] = useState('');
  const [failed, setFailed] = useState(false);
  return (
    <div className="resultVideo">
      <video
        key={clip.url}
        ref={player}
        controls
        playsInline
        preload="metadata"
        poster={clip.poster ? asset(clip.poster) : undefined}
        src={asset(clip.url)}
        aria-label={clip.name}
        onError={() => setFailed(true)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setSize(v.videoWidth + ' × ' + v.videoHeight + ' · ' + duration(v.duration));
          if (resume.current.time < v.duration) v.currentTime = resume.current.time;
          if (resume.current.playing) void v.play().catch(() => {});
        }}
      />
      <div className="resultBar">
        {videos.map((item, i) => (
          <button
            key={item.url}
            aria-pressed={clip === item}
            onClick={() => {
              if (clip === item) return;
              const v = player.current;
              if (v) resume.current = { time: v.currentTime, playing: !v.paused };
              setFailed(false);
              setSize('');
              choose(i);
            }}
          >
            {item.name}
          </button>
        ))}
        <small>{failed ? '无法播放，请检查文件' : size}</small>
        <a
          href={asset(clip.url)}
          target="_blank"
          rel="noopener"
          title="新窗口播放"
          aria-label="新窗口播放"
        >
          <Mark name="expand" />
        </a>
      </div>
    </div>
  );
}

type LibraryProps = {
  catalog: Project[];
  current?: string;
  refresh: () => Promise<void>;
  onEdit: (id: string) => void;
  onRestore?: (id: string, key: string) => Promise<void>;
};
export function Results({ catalog, current, refresh, onEdit, onRestore }: LibraryProps) {
  const [selected, select] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get('id') || current,
  );
  const [version, setVersion] = useState(
    () => new URLSearchParams(location.hash.slice(1)).get('v') || '',
  );
  const [filter, setFilter] = useState('全部');
  const [query, search] = useState('');
  const [index, choose] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLElement>(null);
  const p = catalog.find((i) => i.id === selected) ?? catalog[0];
  const r = p && (p.versions.find((v) => v.key === version) ?? currentVersion(p));
  const media = r ?? p?.extras;
  const video = media?.videos[index] ?? media?.videos[0];
  const shown = catalog.filter(
    (i) =>
      (filter === '全部' ||
        filter === i.kind ||
        (filter === '已导出' && i.active !== 'demo' && online)) &&
      [i.title, i.id, i.status, ...i.versions.map((v) => v.voice)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const key = JSON.stringify([p?.id, r?.key]);
  useEffect(() => {
    if (!p) return;
    const hash = new URLSearchParams({ id: p.id });
    if (r) hash.set('v', r.key);
    window.history.replaceState(null, '', '#' + hash);
    if (body.current) body.current.scrollTop = 0;
  }, [key]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !document.querySelector('dialog[open]') &&
        document.activeElement !== input.current
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  async function openFolder() {
    try {
      const response = await fetch('/folder/' + encodeURIComponent(p.id), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sestidx': 'editor' },
        body: JSON.stringify({ id: p.id }),
      });
      if (!response.ok) throw Error('未能打开项目目录，请刷新项目库后重试。');
      setError('');
    } catch {
      setError('未能打开项目目录，请刷新项目库后重试。');
    }
  }
  return (
    <div className="results">
      <aside className="resultLibrary">
        <h2>
          项目库 <small>{shown.length}</small>
          <button
            aria-label="刷新项目库"
            title="刷新项目库"
            disabled={loading}
            onClick={async () => {
              setLoading(true);
              setError('');
              try {
                await refresh();
              } catch {
                setError(
                  online ? '无法读取版本库，请检查浏览器存储权限。' : '刷新失败，请检查本机服务。',
                );
              } finally {
                setLoading(false);
              }
            }}
          >
            <Mark name="refresh" />
          </button>
        </h2>
        <label>
          <Mark name="search" />
          <input
            ref={input}
            type="search"
            placeholder="搜索名称、编号或音色"
            aria-label="搜索项目库"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <kbd>/</kbd>
        </label>
        <nav>
          {(online
            ? ['全部', '入门样片', '定制案例', '已导出']
            : ['全部', '视频', '试听', '其他']
          ).map((f) => (
            <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>
              {f}
            </button>
          ))}
        </nav>
        <div className="resultRows">
          {shown.map((item) => {
            const time = duration((currentVersion(item) ?? item.extras).videos[0]?.seconds);
            return (
              <button
                key={item.id}
                className="resultRow"
                aria-pressed={item === p}
                title={item.title + ' · ' + item.id}
                onClick={() => {
                  if (item !== p) {
                    select(item.id);
                    setVersion('');
                    choose(0);
                    setError('');
                  }
                }}
              >
                <span className="resultThumb">
                  {item.thumb ? <img alt="" src={asset(item.thumb)} /> : <Mark name="film" />}
                  {time && <time>{time}</time>}
                </span>
                <span>
                  <b>{item.title}</b>
                  <span>
                    <small>{item.id}</small>
                    <time>{date(item.updated, true)}</time>
                  </span>
                </span>
              </button>
            );
          })}
          {!shown.length && (
            <p>{catalog.length ? '未找到匹配的项目' : '暂无项目，请先生成视频或试听。'}</p>
          )}
        </div>
      </aside>
      {error && (
        <div className="message problem" role="alert">
          {error}
          <button onClick={() => setError('')}>×</button>
        </div>
      )}
      {p && (
        <section className="resultBody" ref={body}>
          <div className="resultHeading">
            <div>
              <h1>{r?.title || p.title}</h1>
              <div className="resultMeta">
                <span>
                  {r && r.key !== p.active ? '历史版本' : r && !video ? '预览' : p.status}
                </span>
                {online
                  ? r && 'created' in r && <time>{date(Number(r.created))}</time>
                  : !!p.updated && <time title="项目更新时间">{date(p.updated)}</time>}
                {voice(r?.voice)}
                {online && r?.key === 'demo' && (
                  <span>{p.kind === '定制案例' ? '原工程分轨' : '多轨练习示例'}</span>
                )}
                {!!p.versions.length && <span>{p.versions.length} 个版本</span>}
              </div>
            </div>
            <div className="resultActions">
              {r && (!online || p.versions.length > 1) && (
                <select
                  aria-label="历史版本"
                  value={r.key}
                  onChange={(e) => {
                    setVersion(e.target.value);
                    choose(0);
                  }}
                >
                  {p.versions.map((v, i) => (
                    <option key={v.key} value={v.key}>
                      {online
                        ? v.key === 'demo'
                          ? '公开样片'
                          : '导出 ' +
                            (p.versions.length - 1 - i) +
                            (v.videos.length === 2
                              ? ' · 完整'
                              : v.videos.length
                                ? ' · ' + v.videos[0].name
                                : '')
                        : v.key}
                      {v.key === p.active ? ' · 当前' : ''}
                      {v.videos.length ? '' : online ? ' · 封面' : ' · 预览'}
                    </option>
                  ))}
                </select>
              )}
              {online && r && r.key !== 'demo' && onRestore && (
                <button
                  className="outline"
                  disabled={loading}
                  onClick={async () => {
                    try {
                      await onRestore(p.id, r.key);
                    } catch {
                      setError('无法恢复版本，请刷新项目库并检查存储权限。');
                    }
                  }}
                >
                  恢复到剪辑
                </button>
              )}
              {online && r && r.key !== 'demo' && (
                <button
                  className="outline removeVersion"
                  disabled={loading}
                  onClick={async () => {
                    if (!confirm('永久删除本浏览器中所选的导出版本？草稿和公开样片会保留。'))
                      return;
                    setLoading(true);
                    try {
                      await forget(p.id, r.key);
                      await refresh();
                      setVersion('');
                      choose(0);
                    } catch {
                      setError('删除失败，请刷新版本库后重试。');
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  删除此版
                </button>
              )}
              {p.studio && (!r || r.key === p.active || (online && r.key === 'demo')) && (
                <button className={online ? 'primary' : 'outline'} onClick={() => onEdit(p.id)}>
                  <Mark name="edit" />
                  {online
                    ? r?.key === 'demo'
                      ? '体验剪辑'
                      : '继续剪辑'
                    : current === p.id
                      ? '返回剪辑'
                      : '编辑此项目'}
                </button>
              )}
              {online && r && (
                <StudioDownload key={key} id={p.id} revision={r.key} posts={r.posts} />
              )}
              {!online && (
                <button className="outline" onClick={openFolder}>
                  <Mark name="folder" />
                  项目目录
                </button>
              )}
              {video && (
                <a
                  className={online ? 'resultBtn outline' : 'resultBtn primary'}
                  download={video.filename || true}
                  href={asset(video.url)}
                >
                  <Mark name="download" />
                  {online && r?.key === 'demo' ? '下载原片' : '下载成片'}
                </a>
              )}
            </div>
          </div>
          {(p.status === '待处理' || p.status === '待检查') && (
            <p className="reviewNote">当前项目需要检查，已有结果可能不包含最近的修改。</p>
          )}
          <div
            className="resultGrid"
            key={key}
            onPlayCapture={(e) => {
              if (e.target instanceof HTMLMediaElement)
                for (const m of e.currentTarget.querySelectorAll<HTMLMediaElement>('video,audio'))
                  if (m !== e.target) m.pause();
            }}
          >
            <div className="resultMedia">
              {video ? (
                <VideoPreview videos={media.videos} index={index} choose={choose} />
              ) : !!media.audio.length && !r ? (
                <AudioList audio={media.audio} />
              ) : (
                !media.pictures.length && <p>暂无成片，请查看项目文件或选择其他版本。</p>
              )}
              <Gallery pictures={media.pictures} />
            </div>
            <ProjectInfo project={p} revision={r} />
          </div>
        </section>
      )}
    </div>
  );
}
