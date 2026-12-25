import { downloadZip } from 'client-zip';
import { documents, studioMedia, studioSource } from './pages-project.ts';
import type { Example } from './editor-online.ts';
import type { Registry } from './film-defaults.ts';
import type { Post } from './social.ts';

async function checked(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw Error('无法读取工程文件 ' + url + '，请刷新后重试。');
  return res;
}

export async function studioZip(m: Example, props: Registry, posts: Post[]) {
  const template: Record<string, string> = await (
    await checked(
      (m.animation ? m.mediaBase : 'studio/') + 'template.json?v=' + encodeURIComponent(m.version),
    )
  ).json();
  const files: { name: string; input: string | Blob }[] = Object.entries({
    ...template,
    ...studioSource(m, props),
  }).map(([name, input]) => ({ name, input }));
  for (const doc of documents(m, props, posts))
    files.push({ name: 'docs/' + doc.name, input: doc.text });
  for (const name of studioMedia(m)) {
    const input = await (await checked(m.mediaBase + name)).blob();
    if (!input.size) throw Error('缺少素材 ' + name);
    files.push({ name: 'public/' + name, input });
  }
  return downloadZip(files).blob();
}
