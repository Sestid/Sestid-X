// A single-item export has its own snapshot, never merged with media from another edit.
import type { Registry } from './film-defaults.ts';
import type { Catalog } from './editor-results.tsx';
import { example, samples, draftKey, type Example } from './editor-online.ts';
import { documents } from './pages-project.ts';

export type Output = { id: string; name: string; input: Blob };
export type Snapshot = {
  project: string;
  key: string;
  created: number;
  props: Registry;
  outputs: Output[];
};
const store = 'exports';
function transaction<T>(
  mode: IDBTransactionMode,
  action: (bucket: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    let blocked = false;
    const open = indexedDB.open('sestidx:' + location.pathname, 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore(store, { keyPath: ['project', 'key'] });
    open.onerror = () => reject(open.error);
    open.onblocked = () => {
      blocked = true;
      reject(Error('无法打开版本库'));
    };
    open.onsuccess = () => {
      const db = open.result;
      if (blocked) {
        db.close();
        return;
      }
      try {
        const tx = db.transaction(store, mode);
        const request = action(tx.objectStore(store));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}
const projectKey = (m: Example) => m.version + ':' + m.id;
export async function remember(m: Example, props: Registry, outputs: Output[]) {
  const created = Date.now();
  const key = created.toString(36) + '-' + crypto.randomUUID().slice(0, 6);
  await transaction('readwrite', (s) =>
    s.add({ project: projectKey(m), key, created, props, outputs } satisfies Snapshot),
  );
}
export async function forget(id: string, key?: string) {
  const m = example(id);
  if (m.id !== id || key === 'demo') throw Error('不能删除公开案例');
  const p = projectKey(m);
  await transaction('readwrite', (s) =>
    s.delete(key ? [p, key] : IDBKeyRange.bound([p, ''], [p, '\uffff'])),
  );
  if (!key) localStorage.removeItem(draftKey(m));
}
export async function versionProps(m: Example, key: string): Promise<Registry> {
  if (key === 'demo') return m.props;
  const result: Snapshot = await transaction('readonly', (s) => s.get([projectKey(m), key]));
  if (!result) throw Error('此版本已删除，请刷新项目库。');
  return result.props;
}
export function withHistory(
  base: Catalog,
  models: Example[],
  rows: Snapshot[],
  url: (b: Blob) => string,
): Catalog {
  const catalog = base.catalog.map((p) => {
    const m = models.find((m) => m.id === p.id)!;
    const demo = p.versions[0];
    const saved = rows
      .filter((r) => r.project === projectKey(m))
      .sort((a, b) => b.created - a.created);
    if (!saved.length) return p;
    const versions = saved.map(({ key, props, outputs, created }) => {
      const videos = [],
        pictures = [],
        files = [];
      for (const file of outputs) {
        if (!m.ids.includes(file.id)) continue;
        const id = file.id,
          link = url(file.input);
        if (id.startsWith('Cover-')) {
          pictures.push({
            name: id.slice(6).replace('x', ':').replace('-', ' · '),
            url: link,
            filename: file.name,
          });
        } else {
          const [width, height] = m.sizes[id];
          const clip = {
            name: id === 'Landscape' ? '横屏 16:9' : '竖屏 9:16',
            url: link,
            filename: file.name,
            width,
            height,
            seconds: m.frames / 30,
          };
          videos.push(clip);
          files.push(clip);
        }
      }
      for (const doc of documents(m, props, demo.posts))
        files.push({
          name: doc.label,
          url: url(new Blob([doc.text], { type: 'text/plain;charset=utf-8' })),
          filename: doc.name,
        });
      return {
        ...demo,
        key,
        created,
        voice: m.speaker,
        title: String(props[outputs[0].id].title),
        videos,
        pictures,
        files,
      };
    });
    const latest = versions[0];
    return {
      ...p,
      updated: latest.created,
      active: latest.key,
      status: '已导出',
      versions: [...versions, demo],
      thumb:
        latest.pictures.find((i) => i.name.startsWith('16:9'))?.url ??
        latest.pictures[0]?.url ??
        p.thumb,
    };
  });
  return {
    catalog,
    items: base.items.map((item) => ({
      ...item,
      poster: catalog.find((p) => p.id === item.id)?.thumb,
    })),
  };
}
export async function loadHistory() {
  const base = samples();
  const rows: Snapshot[] = await transaction('readonly', (s) => s.getAll());
  const urls: string[] = [];
  const dispose = () => urls.forEach((url) => URL.revokeObjectURL(url));
  try {
    const data = withHistory(base, base.models, rows, (b) => {
      const link = URL.createObjectURL(b);
      urls.push(link);
      return link;
    });
    return { ...data, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
