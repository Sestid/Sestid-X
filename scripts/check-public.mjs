// Read-only preflight. Never stages, commits, fetches or pushes anything.
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const list = (...args) =>
  git(...args)
    .toString()
    .split('\0')
    .filter(Boolean);
const top = new Set([
  '.gitignore',
  'AGENTS.md',
  'Install.command',
  'Dashboard.command',
  'LICENSE',
  'README.md',
  'package-lock.json',
  'package.json',
  'tsconfig.json',
]);
const include = [
  /^src\/[\w/-]+\.tsx?$/,
  /^tests\/[\w/-]+\.test\.(?:ts|mjs)$/,
  /^scripts\/[\w-]+\.(?:sh|mjs|py|json|txt)$/,
  /^templates\/(?:[\w-]+\.html|remotion\/(?:loopback\.cjs|tsconfig\.json|src\/[\w/-]+\.tsx?))$/,
  /^\.agents\/skills\/sestidx\/(?:SKILL|references\/[\w-]+)\.md$/,
  /^examples\/[\w-]+\.json$/,
  /^docs\/(?:07-local-narration|08-sound|maintenance)\.md$/,
];
export function publicPath(path) {
  return top.has(path) || include.some((pattern) => pattern.test(path));
}
export function safeText(bytes) {
  if (bytes.includes(0)) return false;
  const body = bytes.toString('utf8');
  return !/(?:\/(?:Users|home|private\/var\/folders)\/[^/\s]+\/|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-)[\w-]{20,}|\b(?:SPEECH_KEY|OPENAI_API_KEY|GITHUB_TOKEN)\s*=\s*["']?[\w-]{12,})/.test(
    body,
  );
}
function run() {
  if (git('rev-parse', '--show-toplevel').toString().trim() !== root)
    throw Error('请在 Sestid X Git 项目内运行');
  const blocked = new Set(),
    verified = new Set();
  function check(path, mode, oid) {
    if (!publicPath(path) || !['100644', '100755'].includes(mode)) {
      blocked.add(path);
      return;
    }
    if (oid && verified.has(oid)) return;
    const bytes = oid ? git('cat-file', 'blob', oid) : readFileSync(join(root, path));
    if (!safeText(bytes)) blocked.add(path);
    if (oid) verified.add(oid);
  }
  function objects(rows) {
    for (const row of rows) {
      const tab = row.indexOf('\t'),
        path = row.slice(tab + 1);
      const [mode, second, third] = row.slice(0, tab).split(' ');
      check(path, mode, second === 'blob' ? third : second);
    }
  }
  const files = list('ls-files', '--cached', '--others', '--exclude-standard', '-z');
  for (const path of files) {
    const local = join(root, path);
    if (!existsSync(local)) continue;
    check(path, lstatSync(local).isFile() ? '100644' : 'denied');
  }
  objects(list('ls-files', '--stage', '-z'));
  const commits = git('rev-list', 'origin/main..HEAD')
    .toString()
    .trim()
    .split('\n')
    .filter(Boolean);
  for (const rev of commits) objects(list('ls-tree', '-rz', rev));
  if (blocked.size) {
    console.error('发现非公开路径、链接、二进制或敏感内容，请检查以下文件。');
    for (const path of blocked) console.error(JSON.stringify(path));
    process.exitCode = 1;
  } else
    console.log(
      '公开范围检查通过 · 工作目录 ' +
        files.length +
        ' 个文件 · 已检查暂存区和相对 origin/main 的 ' +
        commits.length +
        ' 个提交 · 未上传',
    );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
