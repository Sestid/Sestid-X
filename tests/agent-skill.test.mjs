import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { publicPath } from '../scripts/check-public.mjs';

const root = resolve(import.meta.dirname, '..');
function fixture(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sestidx agent ')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function cli(dir, ...args) {
  return spawnSync(process.execPath, [join(root, 'scripts/sestidx.mjs'), ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, HOME: dir },
  });
}
test('项目级和用户级链接可重复安装，保留源码、同名目录与父目录链接', (t) => {
  const dir = fixture(t);
  const project = join(dir, 'work');
  fs.mkdirSync(project);
  for (const flags of [['--project', project], ['--user']]) {
    const base = flags[1] || dir;
    const call = (op) => cli(dir, 'skill', op, ...flags);
    for (const op of ['install', 'install', 'status']) {
      const result = call(op);
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(
        JSON.parse(result.stdout).entries.map((e) => e.state),
        ['linked', 'linked'],
      );
    }
    for (const folder of ['.agents', '.claude']) {
      const entry = join(base, folder, 'skills/sestidx');
      assert.equal(fs.realpathSync(entry), join(root, '.agents/skills/sestidx'));
      const result = spawnSync('bash', [join(entry, 'scripts/engine.sh'), 'root'], {
        encoding: 'utf8',
        cwd: base,
      });
      assert.equal(result.stdout.trim(), root);
    }
    assert.equal(call('uninstall').status, 0);
    assert.equal(call('uninstall').status, 0);
    const conflict = join(base, '.claude/skills/sestidx');
    fs.mkdirSync(conflict);
    assert.notEqual(call('install').status, 0);
    assert.notEqual(call('uninstall').status, 0);
    assert.ok(fs.existsSync(conflict));
    assert.ok(!fs.existsSync(join(base, '.agents/skills/sestidx')));
  }
  const other = fixture(t);
  fs.symlinkSync(dir, join(other, '.agents'));
  assert.notEqual(cli(other, 'skill', 'install').status, 0);
  assert.ok(publicPath('.agents/skills/sestidx/scripts/engine.sh'));
  assert.ok(!publicPath('.agents/skills/sestidx/scripts/engine.zip'));
});
test('旧入口和三种模式保持可用，非法模式不安装', (t) => {
  const dir = fixture(t);
  assert.equal(
    JSON.parse(cli(dir, 'version').stdout).version,
    JSON.parse(fs.readFileSync(join(root, 'package.json'))).version,
  );
  for (const script of [
    'scripts/install-mac.sh',
    'scripts/setup-qwen.sh',
    '.agents/skills/sestidx/scripts/engine.sh',
  ]) {
    assert.equal(spawnSync('bash', ['-n', join(root, script)]).status, 0);
  }
  assert.notEqual(cli(dir, 'init', '--other').status, 0);
  assert.notEqual(cli(dir, 'repair', '--lite', '--full').status, 0);
  assert.equal(cli(dir, 'skill', 'status', '--agent', 'cursor').status, 0);
});
test('独立安装升级先预览，遇到源码修改停止，保留个人文件和历史工程', (t) => {
  const dest = fixture(t),
    source = fixture(t);
  const engine = (dir, version, text) => {
    fs.mkdirSync(join(dir, 'scripts'));
    fs.writeFileSync(join(dir, 'README.md'), text);
    fs.writeFileSync(
      join(dir, 'engine-manifest.json'),
      JSON.stringify({
        version,
        files: { 'README.md': createHash('sha256').update(text).digest('hex') },
      }),
    );
  };
  engine(dest, '2.0.0-rc.1', 'old');
  engine(source, '2.0.0', 'new');
  for (const name of ['upgrade.mjs', 'check-public.mjs'])
    fs.copyFileSync(join(root, 'scripts', name), join(source, 'scripts', name));
  const paths = ['.local/profile.json', '.local/media/logo.png', 'projects/job/work/plan.json'];
  for (const path of paths) {
    fs.mkdirSync(resolve(dest, path, '..'), { recursive: true });
    fs.writeFileSync(join(dest, path), 'private');
  }
  const update = (...args) =>
    spawnSync(process.execPath, [join(source, 'scripts/upgrade.mjs'), dest, ...args], {
      encoding: 'utf8',
    });
  const read = () => fs.readFileSync(join(dest, 'README.md'), 'utf8');
  assert.equal(update().status, 0);
  assert.equal(read(), 'old');
  fs.writeFileSync(join(dest, 'README.md'), 'manual');
  assert.notEqual(update('--apply').status, 0);
  assert.equal(read(), 'manual');
  fs.writeFileSync(join(dest, 'README.md'), 'old');
  const result = update('--apply');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(read(), 'new');
  assert.equal(fs.readFileSync(join(JSON.parse(result.stdout).backup, 'README.md'), 'utf8'), 'old');
  for (const path of paths) assert.equal(fs.readFileSync(join(dest, path), 'utf8'), 'private');
});

test('首次配置和样片交接使用独立目录，拒绝覆盖配置或复用任务', (t) => {
  const dir = fixture(t);
  for (const path of ['scripts', 'examples']) fs.mkdirSync(join(dir, path));
  for (const path of [
    'package.json',
    'scripts/sestidx.mjs',
    'examples/profile.json',
    'examples/pilot-request.json',
    'examples/pilot.json',
  ]) {
    fs.copyFileSync(join(root, path), join(dir, path));
  }
  fs.cpSync(join(root, 'src'), join(dir, 'src'), { recursive: true });
  fs.symlinkSync(join(root, 'templates'), join(dir, 'templates'), 'dir');
  fs.symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  const run = (...args) =>
    spawnSync(process.execPath, ['scripts/sestidx.mjs', ...args], { encoding: 'utf8', cwd: dir });
  const setup = () => run('profile', '--file', 'examples/profile.json');
  const first = setup();
  assert.equal(first.status, 0, first.stderr);
  const config = join(dir, '.local/profile.json');
  const before = fs.readFileSync(config, 'utf8');
  assert.equal(JSON.parse(before).host, '小星');
  assert.notEqual(setup().status, 0);
  assert.equal(fs.readFileSync(config, 'utf8'), before);
  const start = () =>
    run('start', '--job', 'test-story', '--request', 'examples/pilot-request.json');
  const started = start();
  assert.equal(started.status, 0, started.stderr);
  assert.equal(JSON.parse(started.stdout).state, 'needs_agent');
  const work = join(dir, 'projects/test-story/work');
  const plan = join(work, 'plan.json');
  const check = () => run('validate', '--job', 'test-story');
  fs.writeFileSync(plan, '{}');
  assert.notEqual(check().status, 0);
  fs.copyFileSync(join(dir, 'examples/pilot.json'), plan);
  const result = check();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).next, 'resume');
  assert.notEqual(start().status, 0);
  assert.equal(
    fs.readFileSync(plan, 'utf8'),
    fs.readFileSync(join(root, 'examples/pilot.json'), 'utf8'),
  );
  assert.ok(!fs.existsSync(join(work, 'project')));
});
