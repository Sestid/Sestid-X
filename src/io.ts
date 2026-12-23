import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';

export const root = path.resolve(import.meta.dirname, '..');
export const join = path.join;
export const exists = fs.existsSync;
export const read = (p: string) => fs.readFileSync(p, 'utf8');
export const json = (p: string) => JSON.parse(read(p));
export const mkdir = (p: string) => {
  fs.mkdirSync(p, { recursive: true });
  return p;
};
export function write(p: string, x: unknown) {
  mkdir(path.dirname(p));
  const tmp = p + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(
    tmp,
    Buffer.isBuffer(x) || typeof x === 'string' ? x : JSON.stringify(x, null, 2) + '\n',
  );
  fs.renameSync(tmp, p);
}
export const hash = (x: string | Buffer) => createHash('sha256').update(x).digest('hex');
export const digest = (p: string) => hash(fs.readFileSync(p));
export function files(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((d) => {
      if (d.name.startsWith('.') || d.name === 'node_modules') return [];
      if (d.isSymbolicLink()) throw Error('不接受符号链接 ' + d.name);
      return d.isDirectory() ? files(join(dir, d.name)).map((p) => join(d.name, p)) : [d.name];
    });
}
export const fingerprint = (dir: string) =>
  hash(JSON.stringify(files(dir).map((p) => [p, digest(join(dir, p))])));
export function copyTree(a: string, b: string, excludePrefix?: string | string[]) {
  for (const p of files(a)) {
    if (excludePrefix && [excludePrefix].flat().some((prefix) => p.startsWith(prefix))) continue;
    mkdir(path.dirname(join(b, p)));
    fs.copyFileSync(join(a, p), join(b, p));
  }
}
export function exec(bin: string, args: string[], input?: string | Buffer) {
  return execFileSync(bin, args, {
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 128 * 1024 * 1024,
    timeout: 180000,
  });
}
export const ff = (args: string[], input?: string | Buffer) =>
  exec('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], input);
export const probe = (p: string) =>
  JSON.parse(
    exec('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', p]).toString(),
  );
export const safe = (id: string) => {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(id)) throw Error('无效 ID');
  return id;
};
export const base = (id: string) => join(root, 'runs', safe(id));
