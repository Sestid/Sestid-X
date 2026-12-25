#!/usr/bin/env node
// Keep management commands usable before npm ci. Production stays in src/cli.ts.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';

const root = resolve(import.meta.dirname, '..');
const version = JSON.parse(fs.readFileSync(join(root, 'package.json'))).version;
const [command, ...args] = process.argv.slice(2);
const log = (data) => console.log(JSON.stringify(data, null, 2));
function run(bin, argv) {
  const r = spawnSync(bin, argv, { cwd: root, stdio: 'inherit' });
  if (r.error) throw r.error;
  process.exitCode = r.status ?? 1;
}
function modeOf(flags, fallback = 'standard') {
  if (flags.length > 1 || (flags.length && !['--lite', '--standard', '--full'].includes(flags[0])))
    throw Error('请选择 --lite、--standard 或 --full');
  return flags[0]?.slice(2) ?? fallback;
}
function doctor() {
  const mode = modeOf(args, 'lite');
  const probe = (bin, argv) => spawnSync(bin, argv, { cwd: root, encoding: 'utf8' });
  const result = probe(process.execPath, ['src/cli.ts', 'doctor']);
  const checks = {
    appleSilicon: process.platform === 'darwin' && process.arch === 'arm64',
    node: Number(process.versions.node.split('.')[0]) >= 24,
    npm: probe('npm', ['--version']).status === 0,
    ffmpeg: probe('ffmpeg', ['-version']).status === 0,
    ffprobe: probe('ffprobe', ['-version']).status === 0,
    dependencies: ['.bin/tsc', '.bin/remotion', 'remotion/package.json'].every((f) =>
      fs.existsSync(join(root, 'node_modules', f)),
    ),
    engine: result.status === 0,
  };
  const status = result.stdout ? JSON.parse(result.stdout) : {};
  const chrome = join(root, 'node_modules/.remotion/chrome-headless-shell');
  checks.browser =
    fs.existsSync(chrome) &&
    fs
      .readdirSync(chrome, { recursive: true, withFileTypes: true })
      .some((f) => f.isFile() && f.name === 'chrome-headless-shell');
  if (mode !== 'lite') {
    checks.narration = Boolean(status.qwen?.ready);
    checks.metal =
      checks.narration &&
      probe(join(root, '.local/qwen/venv/bin/python'), [
        '-c',
        'import mlx.core as mx; mx.eval(mx.ones(1))',
      ]).status === 0;
  }
  if (mode === 'full') checks.cloning = Boolean(status.qwen?.baseReady);
  const missing = Object.keys(checks).filter((k) => !checks[k]);
  const disk = fs.statfsSync(root);
  log({
    ...status,
    version,
    mode,
    checks,
    missing,
    freeGB: Math.floor((disk.bavail * disk.bsize) / 1e9),
    ...(missing.length && {
      next: 'bash Install.command --' + mode,
      hint:
        checks.narration && checks.metal === false
          ? '无法使用本机 MLX / Metal，请检查 GPU 访问权限'
          : result.stderr?.trim().split('\n').slice(-2).join(' '),
    }),
  });
  if (missing.length) process.exitCode = 1;
}

function skills() {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      agent: { type: 'string', default: 'all' },
      project: { type: 'string' },
      user: { type: 'boolean' },
    },
  });
  const [op] = positionals;
  if (
    positionals.length !== 1 ||
    !['status', 'install', 'uninstall'].includes(op) ||
    !['codex', 'claude', 'cursor', 'all'].includes(values.agent) ||
    (values.user && values.project)
  )
    throw Error(
      'skill status|install|uninstall [--agent codex|claude|cursor|all] [--project DIR | --user]',
    );
  const base = fs.realpathSync(values.user ? homedir() : values.project || process.cwd());
  const source = fs.realpathSync(join(root, '.agents/skills/sestidx'));
  const targets =
    values.agent === 'all'
      ? ['.agents', '.claude']
      : [values.agent === 'claude' ? '.claude' : '.agents'];
  const entries = targets.map((folder) => {
    const target = join(base, folder, 'skills/sestidx');
    for (const parent of [join(base, folder), dirname(target)]) {
      const info = fs.lstatSync(parent, { throwIfNoEntry: false });
      if (info && !info.isDirectory()) throw Error('技能父目录必须是本地目录 ' + parent);
    }
    const stat = fs.lstatSync(target, { throwIfNoEntry: false });
    const state =
      source === target
        ? 'source'
        : !stat
          ? 'absent'
          : stat.isSymbolicLink() && fs.readlinkSync(target) === source
            ? 'linked'
            : 'conflict';
    return { agents: folder === '.claude' ? ['claude'] : ['codex', 'cursor'], target, state };
  });
  if (op !== 'status' && entries.some((e) => e.state === 'conflict'))
    throw Error('存在其他同名技能，已保留原件，运行 skill status 查看');
  for (const entry of entries) {
    if (op === 'install' && entry.state === 'absent') {
      fs.mkdirSync(dirname(entry.target), { recursive: true });
      fs.symlinkSync(source, entry.target, 'dir');
      entry.state = 'linked';
    } else if (op === 'uninstall' && entry.state === 'linked') {
      fs.unlinkSync(entry.target);
      entry.state = 'absent';
    }
  }
  log({ version, entries });
}

async function configure() {
  const file = join(root, '.local/profile.json');
  if (fs.existsSync(file)) throw Error('个人配置已存在，保留原文件。');
  const { parseProfile } = await import('../src/profile.ts');
  let data;
  if (args.length === 2 && args[0] === '--file') {
    data = JSON.parse(fs.readFileSync(args[1], 'utf8'));
  } else if (!args.length && process.stdin.isTTY) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    data = {};
    try {
      for (const [key, hint] of Object.entries({
        brand: '频道名',
        host: '主持人署名',
        pronunciation: '实际读音',
        color: '主题色 #RRGGBB',
        motto: '品牌话术',
        goodbye: '告别语',
      })) {
        const value = (await rl.question(hint + '（留空采用默认值） ')).trim();
        if (value) data[key] = value;
      }
    } finally {
      rl.close();
    }
  } else throw Error('在终端运行 profile 或用 profile --file 配置.json');
  const config = parseProfile(data);
  if (config.personalVoice) {
    const { reference } = await import('../src/voices.ts');
    for (const id of new Set([config.personalVoice, ...Object.values(config.emotionVoices ?? {})]))
      reference(id);
  }
  fs.mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  log({ created: true, media: config.media });
}

try {
  switch (command) {
    case 'version':
    case '--version':
      log({ name: 'sestidx', version });
      break;
    case 'skill':
      skills();
      break;
    case 'profile':
      await configure();
      break;
    case 'doctor':
      doctor();
      break;
    case 'init':
    case 'install':
    case 'repair':
      run('bash', ['Install.command', '--' + modeOf(args)]);
      break;
    case 'update': {
      if (!fs.existsSync(join(root, 'engine-manifest.json')) || fs.existsSync(join(root, '.git')))
        throw Error('源码版按仓库维护流程升级，独立包支持 update --from 新版Skill目录');
      const { values } = parseArgs({
        args,
        options: { from: { type: 'string' }, apply: { type: 'boolean' } },
      });
      if (!values.from) throw Error('请指定 --from 新版Skill目录，确认来源可信');
      const scripts = resolve(values.from, 'scripts');
      if (!fs.existsSync(join(scripts, 'engine.zip'))) throw Error('缺少新版引擎包');
      const r = spawnSync(
        'bash',
        [join(scripts, 'engine.sh'), 'update', ...(values.apply ? ['--apply'] : [])],
        {
          cwd: root,
          env: { ...process.env, SESTIDX_HOME: root },
          stdio: 'inherit',
        },
      );
      if (r.error) throw r.error;
      process.exitCode = r.status ?? 1;
      break;
    }
    case 'pilot':
    case 'editor':
      run(process.execPath, ['src/' + command + '.ts', ...args]);
      break;
    case 'help':
    case '--help':
    case undefined:
      console.log(
        'sestidx version | init | install | repair | doctor [--lite|--standard|--full] | update --from DIR [--apply] | profile [--file FILE] | skill status|install|uninstall [--agent codex|claude|cursor|all] [--project DIR|--user] | pilot | editor',
      );
      if (fs.existsSync(join(root, 'node_modules/zod')))
        run(process.execPath, ['src/cli.ts', 'help']);
      break;
    default:
      run(process.execPath, ['src/cli.ts', command, ...args]);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
}
