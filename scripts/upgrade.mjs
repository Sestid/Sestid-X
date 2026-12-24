// Run from the new unpacked package, never from the user's Git checkout.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { publicPath } from './check-public.mjs';

const source = resolve(import.meta.dirname, '..');
const index = 'engine-manifest.json';
const manifest = (dir) => JSON.parse(fs.readFileSync(join(dir, index), 'utf8'));
const digest = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function validate(dir, path, expected) {
  if (!publicPath(path) || path.split('/').includes('..')) throw Error('升级路径不合法');
  const file = join(dir, path);
  if (!fs.lstatSync(file).isFile() || fs.realpathSync(file) !== file || digest(file) !== expected)
    throw Error('文件有改动，停止升级 ' + path);
}
function versionParts(version) {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:-rc\.(\d+))?$/.exec(version);
  if (!m) throw Error('版本格式不支持');
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4] ?? Infinity)];
}
function newer(next, old) {
  const a = versionParts(next),
    b = versionParts(old);
  const index = a.findIndex((value, i) => value !== b[i]);
  return index >= 0 && a[index] > b[index];
}
function update(target, apply) {
  if (target === source || fs.existsSync(join(target, '.git'))) throw Error('仅支持独立安装');
  if (fs.realpathSync(join(target, index)) !== join(target, index))
    throw Error('安装清单必须是本地文件');
  const old = manifest(target),
    next = manifest(source);
  const files = Object.keys(next.files);
  for (const [name, sha] of Object.entries(old.files)) validate(target, name, sha);
  for (const name of files) {
    validate(source, name, next.files[name]);
    if (Object.hasOwn(old.files, name)) continue;
    const dest = join(target, name);
    if (fs.lstatSync(dest, { throwIfNoEntry: false })) throw Error('已存在本地文件 ' + name);
    let dir = dirname(dest);
    while (dir !== target) {
      const entry = fs.lstatSync(dir, { throwIfNoEntry: false });
      if (entry && !entry.isDirectory()) throw Error('目录冲突 ' + name);
      dir = dirname(dir);
    }
  }
  const changed = files.filter((f) => old.files[f] !== next.files[f]);
  const removed = Object.keys(old.files).filter((f) => !Object.hasOwn(next.files, f));
  const result = { installed: old.version, available: next.version, changed, removed };
  if (!apply || (!changed.length && !removed.length)) return result;
  if (!newer(next.version, old.version)) throw Error('仅接受更高版本');
  const backup = fs.mkdtempSync(join(target, '.upgrade-'));
  const done = [];
  try {
    for (const name of [...changed, ...removed, index]) {
      const dest = join(target, name),
        saved = join(backup, name);
      fs.mkdirSync(dirname(dest), { recursive: true });
      fs.mkdirSync(dirname(saved), { recursive: true });
      if (fs.existsSync(dest)) fs.renameSync(dest, saved);
      done.push({ dest, saved });
      if (name === index || Object.hasOwn(next.files, name))
        fs.copyFileSync(join(source, name), dest, fs.constants.COPYFILE_EXCL);
    }
  } catch (error) {
    for (const { dest, saved } of done.reverse()) {
      if (fs.existsSync(saved)) fs.renameSync(saved, dest);
      else fs.rmSync(dest, { force: true });
    }
    throw error;
  }
  return { ...result, applied: true, backup, next: '运行 install 并选择原安装模式' };
}
try {
  const [target, flag, ...extra] = process.argv.slice(2);
  if (!target || (flag && flag !== '--apply') || extra.length) throw Error('update [--apply]');
  const path = fs.realpathSync(target);
  if (!flag) console.log(JSON.stringify(update(path, false)));
  else {
    if (!fs.existsSync(join(path, index))) throw Error('仅支持独立安装');
    const lock = join(path, '.local/install.lock');
    fs.mkdirSync(dirname(lock), { recursive: true });
    fs.mkdirSync(lock);
    try {
      console.log(JSON.stringify(update(path, true)));
    } finally {
      fs.rmdirSync(lock);
    }
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
