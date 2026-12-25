import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, digest, read, json, write, mkdir, hash, root } from './io.ts';
import { change, registry, registryPath, publicDir, type Entry } from './publication.ts';

export type Progress = (note: string, link?: string) => void;
export type Release = {
  id: string;
  entry?: Entry;
  folder: string;
  baseline: string;
  repository: string;
};
type Receipt = {
  id: string;
  repository: string;
  sha: string;
  base: string;
  removed: boolean;
  run?: number;
};
const receiptPath = (cwd: string) => join(cwd, '.local', 'pages-pending.json');
export function pending(cwd = root): Receipt | undefined {
  const path = receiptPath(cwd);
  return fs.existsSync(path) ? json(path) : undefined;
}
export function command(cwd: string, bin: string, args: string[], input?: string) {
  try {
    return execFileSync(bin, args, {
      cwd,
      encoding: 'utf8',
      input,
      stdio: 'pipe',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 600000,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    }).trim();
  } catch {
    throw Error(
      bin + ' ' + args.slice(0, 2).join(' ') + ' 执行失败，请在终端检查仓库、权限和网络。',
    );
  }
}
export function repository(cwd = root) {
  const remote = command(cwd, 'git', ['remote', 'get-url', '--push', '--all', 'origin']);
  const repo = remote.match(
    /^(?:https:\/\/github\.com\/|git@github\.com:)([\w-]+\/[\w.-]+?)(?:\.git)?$/,
  )?.[1];
  if (!repo || repo.includes('..')) throw Error('需要不含凭据的 GitHub origin 地址。');
  if (command(cwd, 'git', ['remote', 'get-url', 'origin']) !== remote)
    throw Error('拉取和推送仓库不一致。');
  return repo;
}
function github(repo: string) {
  let token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) {
    try {
      token = command(
        root,
        'git',
        ['credential', 'fill'],
        'url=https://github.com/' + repo + '.git\n\n',
      )
        .split('\n')
        .find((s) => s.startsWith('password='))
        ?.slice(9);
    } catch {}
  }
  if (!token) throw Error('请先配置 GitHub 凭据或 GH_TOKEN，需要仓库写入和 Actions 权限。');
  return async (route: string, post = false) => {
    const res = await fetch('https://api.github.com/repos/' + repo + route, {
      method: post ? 'POST' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
      headers: {
        'User-Agent': 'Sestid-X-Pages',
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2026-03-10',
      },
      body: post ? JSON.stringify({ ref: 'main' }) : undefined,
    });
    if (!res.ok)
      throw Error('GitHub Actions 请求失败（' + res.status + '），请核对权限和 Pages 工作流。');
    return res.status === 204 ? {} : await res.json();
  };
}

export function commitSnapshot(cwd: string, plan: Release, check: () => void) {
  const git = (...args: string[]) => command(cwd, 'git', args);
  const before = registry(cwd),
    { entry, id } = plan;
  const next = change(before, id, entry);
  const manifest = join(cwd, registryPath),
    prior = read(manifest);
  if (hash(prior) !== plan.baseline) throw Error('线上清单已改变，请重新检查。');
  const path = join(cwd, publicDir, id),
    old = before.entries[id];
  const names = [
    ...new Set([...Object.keys(old?.hashes ?? {}), ...Object.keys(entry?.hashes ?? {})]),
  ];
  if (names.some((name) => !/^[-\w]+\.[a-z0-9]+$/.test(name))) throw Error('文件名无效');
  const paths = [registryPath, ...names.map((name) => publicDir + '/' + id + '/' + name)];
  if (
    git('status', '--porcelain') ||
    git('branch', '--show-current') !== 'main' ||
    git('rev-parse', '--show-toplevel') !== cwd
  )
    throw Error('请先处理工作区改动，在干净的 main 上发布。');
  const parent = join(cwd, publicDir);
  if (
    fs.realpathSync(join(cwd, 'examples')) !== join(cwd, 'examples') ||
    (fs.lstatSync(parent, { throwIfNoEntry: false }) && !fs.lstatSync(parent).isDirectory())
  )
    throw Error('公开目录不可为链接');
  const stat = fs.lstatSync(path, { throwIfNoEntry: false });
  if (
    old
      ? !stat?.isDirectory() || fs.readdirSync(path).length !== Object.keys(old.hashes).length
      : !!stat
  )
    throw Error('公开目录有未知文件');
  for (const [name, sha] of Object.entries(old?.hashes ?? {})) {
    if (!fs.lstatSync(join(path, name)).isFile() || digest(join(path, name)) !== sha)
      throw Error('上次发布文件已改变');
  }
  const base = git('rev-parse', 'HEAD');
  const backup = join(plan.folder, 'previous');
  let staged = false;
  if (old) fs.renameSync(path, backup);
  try {
    if (entry) {
      mkdir(path);
      for (const [name, sha] of Object.entries(entry.hashes)) {
        const src = join(plan.folder, 'snapshot', name);
        if (!fs.lstatSync(src).isFile() || digest(src) !== sha)
          throw Error('预览文件已改变，请重新检查');
        fs.copyFileSync(src, join(path, name), fs.constants.COPYFILE_EXCL);
      }
    }
    write(manifest, next);
    const expected = digest(manifest);
    if (
      git('rev-parse', 'HEAD') !== base ||
      git('diff', '--cached', '--name-only') ||
      digest(manifest) !== expected
    )
      throw Error('发布过程中仓库发生变化，请重新检查');
    git('add', '-f', '--', ...paths);
    staged = true;
    git('diff', '--cached', '--check');
    if (!git('diff', '--cached', '--name-only')) throw Error('公开内容未变化，无需重复发布。');
    // Verify the exact blobs to be committed, including the newly generated manifest.
    const verify = (rev: string) => {
      const changed = git(
        'diff',
        '--name-only',
        '--no-renames',
        base,
        ...(rev ? [rev] : ['--cached']),
      ).split('\n');
      if (changed.some((p) => !paths.includes(p))) throw Error('检测到发布范围外的改动，已停止。');
      for (const [file, sha] of [
        [registryPath, expected],
        ...Object.entries(entry?.hashes ?? {}).map(([name, sha]) => [
          publicDir + '/' + id + '/' + name,
          sha,
        ]),
      ]) {
        if (
          git('rev-parse', rev + ':' + file) !== git('hash-object', '--no-filters', file) ||
          digest(join(cwd, file)) !== sha
        )
          throw Error('发布内容校验失败');
      }
    };
    check();
    if (git('rev-parse', 'HEAD') !== base || git('branch', '--show-current') !== 'main')
      throw Error('发布期间主分支发生变化，请检查仓库。');
    verify('');
    git(
      'commit',
      '-m',
      (entry ? 'Publish ' : 'Unpublish ') + id + ' on Pages',
      '--only',
      '--',
      ...paths,
    );
    verify('HEAD');
    if (git('rev-parse', 'HEAD^') !== base) throw Error('提交基线不一致，已停止推送');
    const receipt = {
      id,
      base,
      sha: git('rev-parse', 'HEAD'),
      repository: plan.repository,
      removed: !entry,
    };
    write(receiptPath(cwd), receipt);
    return receipt;
  } catch (e) {
    if (git('rev-parse', 'HEAD') === base) {
      if (staged) git('restore', '--staged', '--', ...paths);
      if (entry)
        for (const name of Object.keys(entry.hashes)) fs.rmSync(join(path, name), { force: true });
      if (entry && fs.existsSync(path)) fs.rmdirSync(path);
      if (old) fs.renameSync(backup, path);
      write(manifest, prior);
    }
    throw e;
  }
}
export async function deploy(
  cwd: string,
  r: Receipt,
  api: ReturnType<typeof github>,
  progress: Progress,
) {
  const git = (...args: string[]) => command(cwd, 'git', args);
  const remote = () => git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0];
  if (
    git('rev-parse', 'HEAD') !== r.sha ||
    git('branch', '--show-current') !== 'main' ||
    git('rev-parse', 'HEAD^') !== r.base
  )
    throw Error('提交已改变，不能自动重试。');
  progress('正在核对提交并推送 main');
  if (remote() === r.base) git('push', 'origin', r.sha + ':refs/heads/main');
  if (remote() !== r.sha) throw Error('远端主分支已变化，未部署，请核对提交。');
  const workflow = '/actions/workflows/pages.yml';
  if (!r.run) {
    progress('正在启动 GitHub Pages 部署');
    const result = await api(workflow + '/dispatches', true);
    r.run = result.workflow_run_id;
    for (let i = 0; !r.run && i < 10; i++) {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      r.run = (await api(workflow + '/runs?event=workflow_dispatch&head_sha=' + r.sha))
        .workflow_runs?.[0]?.id;
    }
    if (!r.run) throw Error('未能获取部署编号，请检查 GitHub Actions。');
    write(receiptPath(cwd), r);
  }
  const link = 'https://github.com/' + r.repository + '/actions/runs/' + r.run;
  progress('GitHub 正在构建和部署 Pages', link);
  for (let i = 0; i < 180; i++) {
    const run = await api('/actions/runs/' + r.run);
    if (run.head_sha !== r.sha) throw Error('工作流版本不一致，请核查 GitHub Actions。');
    if (run.status === 'completed') {
      if (run.conclusion !== 'success') {
        delete r.run;
        write(receiptPath(cwd), r);
        throw Error('部署未成功，请查看工作流，修复后可重试。');
      }
      fs.unlinkSync(receiptPath(cwd));
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw Error('等待部署超时，重试可继续查询同一工作流。');
}
export async function publish(plan: Release | undefined, progress: Progress) {
  const repo = repository(),
    git = (...args: string[]) => command(root, 'git', args);
  let receipt = pending();
  if ((plan ? plan.repository : receipt?.repository) !== repo || !!plan === !!receipt)
    throw Error('发布状态已变化，请刷新。');
  const api = github(repo);
  progress('核对 GitHub 仓库和工作流');
  await api('/actions/workflows/pages.yml');
  if (plan) {
    const head = git('rev-parse', 'HEAD');
    if (
      git('ls-remote', 'origin', 'refs/heads/main').split(/\s/)[0] !== head ||
      git('rev-parse', 'origin/main') !== head
    )
      throw Error('本地与远端 main 不一致，请先同步仓库。');
    receipt = commitSnapshot(root, plan, () => {
      progress('检查公开范围与类型');
      command(root, 'npm', ['run', 'sync:check']);
      command(root, 'npm', ['run', 'check']);
      progress('回归测试与站点预构建');
      command(root, 'npm', ['test']);
      const site = command(root, 'node', ['scripts/build-pages.mjs']);
      if (
        site.startsWith(join(root, '.cache/pages/site-')) &&
        !site.slice(join(root, '.cache/pages/site-').length).match(/[^a-zA-Z0-9]/)
      )
        fs.rmSync(site, { recursive: true, force: true });
    });
  }
  if (!receipt) throw Error('没有待部署版本');
  command(root, 'npm', ['run', 'sync:check']);
  if (repository() !== repo) throw Error('仓库已改变');
  await deploy(root, receipt, api, progress);
}
