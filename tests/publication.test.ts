import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { join, mkdir, write, digest, read } from '../src/io.ts';
import {
  change,
  registry,
  registryPath,
  publicId,
  visible,
  sanitize,
  describe,
  publicDir,
} from '../src/publication.ts';
import { commitSnapshot, pending, deploy } from '../src/publish-git.ts';
import type { Model } from '../src/editor-state.ts';
import { targets } from '../src/film-defaults.ts';

test('公开工程白名单剥离本地标识、输入请求、未引用素材和多余字段，拒绝敏感文案', () => {
  const m = {
    id: 'my-private-name',
    revision: 'r008',
    ids: targets,
    frames: 180,
    body: 90,
    shots: [
      {
        id: 'L1',
        text: '你好',
        headline: '标题',
        speak: 'private',
        from: 0,
        frames: 90,
        visual: 'private',
        claimIds: ['private'],
      },
    ],
    media: [{ id: 'M10', kind: 'image', source: 'private' }],
    props: Object.fromEntries(
      targets.map((k) => [
        k,
        { title: '标题', credit: 'private', email: 'private', brand: '频道', heading_L1: '简介' },
      ]),
    ),
    captions: [{ startMs: 0, endMs: 100, text: '你好', private: 'private' }],
    duck: [],
    cues: [],
    version: 'private',
  } as unknown as Model;
  const posts = [
    {
      platform: 'douyin',
      name: '抖音',
      caption: '正文',
      tags: ['标签'],
      titles: ['标题'],
      chapters: 'private',
      sources: ['private'],
    },
  ];
  const out = sanitize(m, { theme: 'diagram', request: 'private' }, posts);
  assert.doesNotMatch(JSON.stringify(out), /private|r008|M10/);
  assert.equal(out.props.Portrait.heading_L1, '简介');
  assert.equal(out.posts[0].caption, '正文');
  for (const value of [
    'clone:private',
    'someone@example.org',
    'file:///private',
    'https://example.org/?key=private',
    '13812345678',
  ]) {
    m.shots[0].text = value;
    assert.throws(() => sanitize(m, {}, posts), /疑似隐私/);
  }
  assert(!publicId(m.id).includes(m.id));
  assert.throws(() => change({ entries: {}, hidden: [] }, '../unsafe'));
  const hidden = change({ entries: {}, hidden: [] }, 'bridge');
  assert.equal(visible(hidden).bridge, undefined);
  assert.equal(visible(change(hidden, 'bridge', { title: '新版', hashes: {} })).bridge, '新版');
});

test('隔离 Git 项目完成新增、更新、取消发布，只推送确认的文件，失败可重试', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sx-publish-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cwd = mkdir(join(dir, 'repo')),
    remote = join(dir, 'remote.git');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '-b', 'main');
  git('config', 'user.name', 'Local test');
  git('config', 'user.email', 'test@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('init', '--bare', remote);
  git('remote', 'add', 'origin', remote);
  write(join(cwd, registryPath), { hidden: [], entries: {} });
  write(join(cwd, '.gitignore'), '.local/\n*.flac\n');
  mkdir(join(cwd, 'scripts'));
  const checkPath = 'scripts/check-public.mjs';
  fs.copyFileSync(checkPath, join(cwd, checkPath));
  const preflight = () => execFileSync(process.execPath, [checkPath], { cwd, stdio: 'pipe' });
  git('add', registryPath, '.gitignore', checkPath);
  git('commit', '-m', 'test');
  git('push', 'origin', 'main');
  const id = publicId('private-job');
  let i = 0;
  const plan = (title?: string) => {
    const folder = mkdir(join(dir, 'preview' + i++)),
      snap = mkdir(join(folder, 'snapshot'));
    write(join(snap, 'project.json'), { title });
    if (title === '第一版') write(join(snap, 'voice.flac'), 'public audio');
    return {
      id,
      repository: 'test/local',
      folder,
      baseline: digest(join(cwd, registryPath)),
      entry: title ? describe(snap, title) : undefined,
    };
  };
  const broken = plan('第一版');
  write(join(broken.folder, 'snapshot/project.json'), 'tampered');
  assert.throws(() => commitSnapshot(cwd, broken, () => {}), /预览文件/);
  assert.equal(git('status', '--porcelain'), '');
  const dirty = join(cwd, 'private.txt');
  write(dirty, 'private');
  assert.throws(() => commitSnapshot(cwd, plan('第一版'), () => {}), /工作区/);
  fs.unlinkSync(dirty);
  const before = git('rev-parse', 'HEAD');
  for (const title of ['第一版', '更新版', undefined]) {
    const next = plan(title);
    const prev = read(join(cwd, registryPath));
    assert.throws(
      () =>
        commitSnapshot(cwd, next, () => {
          throw Error('preflight');
        }),
      /preflight/,
    );
    assert.equal(read(join(cwd, registryPath)), prev);
    assert.equal(git('status', '--porcelain'), '');
    const receipt = commitSnapshot(cwd, plan(title), preflight);
    preflight();
    assert.equal(pending(cwd)?.sha, receipt.sha);
    const fake = (conclusion: string) => async (_url: string, post?: boolean) =>
      post ? { workflow_run_id: 8 } : { head_sha: receipt.sha, status: 'completed', conclusion };
    if (title === '第一版') {
      await assert.rejects(
        deploy(cwd, receipt, fake('failure'), () => {}),
        /部署未成功/,
      );
      assert.equal(pending(cwd)?.sha, receipt.sha);
    }
    await deploy(cwd, receipt, fake('success'), () => {});
    assert.equal(pending(cwd), undefined);
    assert.equal(git('rev-parse', 'origin/main'), receipt.sha);
    assert.equal(visible(registry(cwd))[id], title);
    assert.equal(fs.existsSync(join(cwd, publicDir, id, 'voice.flac')), title === '第一版');
    assert.equal(git('status', '--porcelain'), '');
  }
  assert.equal(git('diff', '--stat', before, 'HEAD'), '');
});
