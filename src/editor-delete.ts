import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { hash, join, json, safe } from './io.ts';
import { regularPath } from './editor-state.ts';
import { withProjectGuard } from './workflow.ts';

// Bind a menu entry to a particular directory, even if its name is reused.
export function projectIdentity(dir: string, id: string) {
  if (!fs.lstatSync(dir).isDirectory()) throw Error('项目根目录无效');
  const folder = regularPath(dir, safe(id));
  const stat = fs.lstatSync(folder, { bigint: true });
  if (!stat.isDirectory()) throw Error('项目目录无效');
  return hash([id, stat.dev, stat.ino, stat.birthtimeNs].join(':'));
}

function macTrash(folder: string) {
  if (process.platform !== 'darwin' || !fs.existsSync('/usr/bin/trash'))
    throw Error('当前系统不支持移到废纸篓，请在访达中操作。');
  try {
    execFileSync('/usr/bin/trash', [folder], { stdio: 'pipe' });
  } catch {
    throw Error('无法移到废纸篓，请检查项目目录权限后重试。');
  }
}

export function trashProject(dir: string, id: string, identity: unknown, move = macTrash) {
  if (!identity || !fs.lstatSync(dir).isDirectory() || !fs.readdirSync(dir).includes(safe(id)))
    throw Error('项目不存在或列表已过期，请刷新后重试。');
  withProjectGuard(dir, id, () => {
    const folder = regularPath(dir, id);
    if (fs.lstatSync(join(folder, '.lock'), { throwIfNoEntry: false }))
      throw Error('项目有任务锁，请等制作或导出结束后重试。');
    const manifest = regularPath(folder, 'manifest.json');
    const root = regularPath(folder, 'work', 'project', 'src', 'Root.tsx');
    if (!fs.statSync(manifest).isFile() || !fs.statSync(root).isFile() || json(manifest).id !== id)
      throw Error('无法确认项目身份，已取消删除。');
    if (projectIdentity(dir, id) !== identity)
      throw Error('项目文件夹已被替换，请刷新列表后重试。');
    move(folder);
    if (fs.lstatSync(folder, { throwIfNoEntry: false })) throw Error('文件夹未移到废纸篓。');
  });
}
