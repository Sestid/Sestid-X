// Use only reviewed sources. Never walk the working directory or attach the user's media.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { publicPath, publicContent } from './check-public.mjs';

const root = resolve(import.meta.dirname, '..');
const prefix = '.agents/skills/sestidx/';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const version = JSON.parse(fs.readFileSync(join(root, 'package.json'))).version;
const out = resolve(root, '.cache', 'sestidx-' + version + '.zip');
const stage = fs.mkdtempSync(join(tmpdir(), 'sestidx-pack-'));
const skill = join(stage, 'sestidx');
const zip = (cwd, dest, files) =>
  execFileSync('zip', ['-q', '-X', dest, '-@'], { cwd, input: files.join('\n') + '\n' });
try {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split(
    '\0',
  );
  const manifest = { version, files: {} };
  const resources = [];
  // Explicit additions also support pre-commit packaging.
  const files = new Set([
    ...tracked,
    'scripts/sestidx.mjs',
    'scripts/upgrade.mjs',
    'docs/agent-skill.md',
    prefix + 'scripts/engine.sh',
    'src/emotions.ts',
  ]);
  for (const path of [...files].sort()) {
    if (
      path === 'examples/publications.json' ||
      !publicPath(path) ||
      !/^(src\/|scripts\/|templates\/|examples\/[\w-]+\.json$|\.agents\/|docs\/[^/]+\.md$|(?:Install|Dashboard)\.command$|LICENSE$|README.md$|tsconfig.json$|package(?:-lock)?.json$)/.test(
        path,
      )
    )
      continue;
    const local = join(root, path);
    if (!fs.lstatSync(local).isFile() || fs.realpathSync(local) !== local)
      throw Error('拒绝链接 ' + path);
    const bytes = fs.readFileSync(local);
    if (!publicContent(path, bytes)) throw Error('内容检查未通过 ' + path);
    manifest.files[path] = hash(bytes);
    if (path.startsWith(prefix)) {
      const target = 'sestidx/' + path.slice(prefix.length);
      fs.mkdirSync(resolve(stage, target, '..'), { recursive: true });
      fs.writeFileSync(join(stage, target), bytes);
      resources.push(target);
    }
  }
  const archive = join(skill, 'scripts/engine.zip');
  zip(root, archive, Object.keys(manifest.files));
  fs.writeFileSync(join(stage, 'engine-manifest.json'), JSON.stringify(manifest, null, 2));
  zip(stage, archive, ['engine-manifest.json']);
  fs.writeFileSync(
    join(skill, 'scripts/engine.sha256'),
    hash(fs.readFileSync(archive)) + '  engine.zip\n',
  );
  fs.mkdirSync(resolve(out, '..'), { recursive: true });
  const dest = join(stage, 'skill.zip');
  zip(stage, dest, [...resources, 'sestidx/scripts/engine.zip', 'sestidx/scripts/engine.sha256']);
  fs.copyFileSync(dest, out);
  console.log(
    JSON.stringify({
      version,
      out,
      sha256: hash(fs.readFileSync(out)),
      files: Object.keys(manifest.files).length,
    }),
  );
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
}
