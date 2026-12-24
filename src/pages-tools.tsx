import { stems } from './pages-stems.ts';
import { useState, useEffect } from 'react';
import { example } from './editor-online.ts';
import { versionProps } from './pages-library.ts';
import type { Registry } from './film-defaults.ts';
import type { Post } from './social.ts';

export function StudioDownload({
  id,
  revision,
  posts,
  draft,
}: {
  id: string;
  revision: string;
  posts: Post[];
  draft?: Registry;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function download() {
    setBusy(true);
    setError('');
    try {
      const m = example(id);
      const { studioZip } = await import('./pages-download.ts');
      const blob = await studioZip(m, draft ?? (await versionProps(m, revision)), posts);
      const link = document.createElement('a');
      link.download = id + '-' + (draft ? 'draft' : revision) + '-remotion.zip';
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法下载工程，请刷新后重试。');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button disabled={busy} className="outline studioDownload" onClick={download}>
        {busy ? '打包中…' : draft ? '下载当前草稿工程' : '下载工程'}
      </button>
      {error && (
        <small role="alert" className="problem">
          {error}
        </small>
      )}
    </>
  );
}

export function StemPlayer({
  id,
  revision,
  draft,
}: {
  id: string;
  revision: string;
  draft?: Registry;
}) {
  const [target, setTarget] = useState('');
  const [error, setError] = useState('');
  const [items, setItems] = useState<{ name: string; url: string; file: string }[]>([]);
  useEffect(() => {
    if (!target) return;
    let active = true;
    const urls: string[] = [];
    setItems([]);
    setError('');
    const generate = async () => {
      const m = example(id);
      const props = draft ?? (await versionProps(m, revision));
      const audio = await stems(m, props[target]);
      if (!active) return;
      const labels = { master: '混音', voice: '人声', music: '配乐', effects: '音效' };
      setItems(
        (Object.keys(labels) as (keyof typeof labels)[]).map((k) => {
          const url = URL.createObjectURL(audio[k]);
          urls.push(url);
          return { name: labels[k], url, file: id + '-' + target + '-' + k + '.wav' };
        }),
      );
    };
    void generate().catch(() => {
      if (active) setError('无法解码示例音轨，请检查网络或切换浏览器。');
    });
    return () => {
      active = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [target, id, revision, draft]);
  return (
    <>
      <div className="resultLabel">{draft ? '当前草稿' : '剪辑示例'} · 正文分轨</div>
      <div className="platforms">
        {['Landscape', 'Portrait'].map((t) => (
          <button
            key={t}
            aria-pressed={target === t}
            onClick={() => setTarget(target === t ? '' : t)}
          >
            {t === 'Landscape' ? '横屏' : '竖屏'}试听
          </button>
        ))}
      </div>
      {target &&
        (error ? (
          <p role="alert">{error}</p>
        ) : !items.length ? (
          <p>正在生成分轨…</p>
        ) : (
          items.map((item) => (
            <div className="resultAudio" key={item.url}>
              <a href={item.url} download={item.file}>
                下载{item.name} ↓
              </a>
              <audio controls preload="none" aria-label={item.name} src={item.url} />
            </div>
          ))
        ))}
    </>
  );
}
