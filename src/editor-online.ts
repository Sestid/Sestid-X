import type { Registry } from './compose.ts';
import type { Model } from './editor-state.ts';
import type { Catalog } from './editor-results.tsx';

declare const __SESTID_PAGES__: boolean;
export const online = typeof __SESTID_PAGES__ !== 'undefined' && __SESTID_PAGES__;
export const repository = 'https://github.com/Sestid/Sestid-X';
type Example = Model & { sources: Record<string, string> };
export function editorData(): Model & Catalog & { sources?: Record<string, string> } {
  const data = JSON.parse(document.getElementById('data')!.textContent!);
  if (!online) return data;
  const { models, catalog, items } = data as Catalog & { models: Example[] };
  const requested = new URLSearchParams(location.search).get('job');
  const sample = models.find((m) => m.id === requested) ?? models[0];
  return { ...sample, catalog, items };
}
const draftKey = (model: Model) =>
  'sestidx:' + location.pathname + ':' + model.version + ':' + model.id;
export function restoreDraft(model: Model) {
  const result = structuredClone(model.props);
  try {
    const stored = JSON.parse(localStorage.getItem(draftKey(model)) || 'null');
    for (const [target, props] of Object.entries(result)) {
      for (const [key, original] of Object.entries(props)) {
        const val = stored?.[target]?.[key];
        if (typeof val !== typeof original) continue;
        if (
          typeof val === 'string' &&
          (key === 'accent' ? !/^#[a-f0-9]{6}$/i.test(val) : val.length > 160)
        )
          continue;
        if (typeof val === 'number') {
          const [min, max] =
            key === 'zoom' ? [0.6, 1.35] : key === 'voiceVolume' ? [0, 1] : [-220, 220];
          if (!Number.isFinite(val) || val < min || val > max) continue;
        }
        props[key] = val;
      }
    }
  } catch {
    /* Storage may be disabled, the public example still plays. */
  }
  return result;
}
export function saveDraft(model: Model, props: Registry) {
  try {
    localStorage.setItem(draftKey(model), JSON.stringify(props));
  } catch {
    throw Error('浏览器无法保存草稿，请检查站点存储权限。');
  }
}
