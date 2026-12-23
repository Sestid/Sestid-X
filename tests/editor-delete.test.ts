import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import test, { type TestContext } from 'node:test';
import { projectIdentity, trashProject } from '../src/editor-delete.ts';
import { buildDashboard } from '../src/dashboard.ts';
import { join, read, write } from '../src/io.ts';
import { withProjectGuard } from '../src/workflow.ts';

function fixture(t: TestContext) {
  const temp = fs.realpathSync(fs.mkdtempSync(join(tmpdir(), 'sx-trash-')));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const dir = join(temp, 'projects');
  const create = (id: string) => {
    const path = join(dir, id);
    write(join(path, 'manifest.json'), { id });
    write(join(path, 'work/project/src/Root.tsx'), 'test');
    write(join(path, 'revisions/r001/movie.mp4'), id);
    return path;
  };
  const folder = create('sample');
  const sibling = create('sibling');
  const key = projectIdentity(dir, 'sample');
  const trash = join(temp, 'Trash');
  const move = (file: string) => fs.renameSync(file, trash);
  return { dir, folder, sibling, key, trash, move, create };
}

test('移走整个项目，更新列表，保留其他项目，放回后可再次使用', (t) => {
  const { dir, folder, sibling, key, trash, move } = fixture(t);
  assert.equal(buildDashboard(dir).count, 2);
  trashProject(dir, 'sample', key, move);
  assert.equal(fs.existsSync(folder), false);
  assert.equal(read(join(trash, 'revisions/r001/movie.mp4')), 'sample');
  assert.equal(read(join(sibling, 'revisions/r001/movie.mp4')), 'sibling');
  assert.equal(buildDashboard(dir).count, 1);
  assert.doesNotMatch(read(join(dir, 'index.html')), /"id":"sample"/);
  fs.renameSync(trash, folder);
  assert.equal(fs.existsSync(join(folder, '.lock')), false);
  assert.equal(buildDashboard(dir).count, 2);
});
test('拒绝越界、错误编号、同名替换、符号链接', (t) => {
  const { dir, folder, sibling, key, trash, move, create } = fixture(t);
  assert.throws(() => trashProject(dir, '../sample', key, move), /无效 ID/);
  assert.throws(() => trashProject(dir, 'sibling', key, move), /替换/);
  fs.renameSync(folder, folder + '-old');
  fs.symlinkSync(sibling, folder);
  assert.throws(() => trashProject(dir, 'sample', key, move), /符号链接/);
  fs.unlinkSync(folder);
  create('sample');
  assert.throws(() => trashProject(dir, 'sample', key, move), /替换/);
  const current = projectIdentity(dir, 'sample');
  const manifest = join(folder, 'manifest.json');
  write(manifest, { id: 'sibling' });
  assert.throws(() => trashProject(dir, 'sample', current, move), /身份/);
  fs.unlinkSync(manifest);
  fs.symlinkSync(join(folder + '-old', 'manifest.json'), manifest);
  assert.throws(() => trashProject(dir, 'sample', current, move), /符号链接/);
  assert.equal(fs.existsSync(trash), false);
});
test('制作或导出途中拒绝删除，移入失败时保留原目录并释放锁', (t) => {
  const { dir, folder, key, move } = fixture(t);
  const lock = join(folder, '.lock');
  write(lock, String(process.pid));
  assert.throws(() => trashProject(dir, 'sample', key, move), /任务锁/);
  fs.unlinkSync(lock);
  withProjectGuard(dir, 'sample', () =>
    assert.throws(() => trashProject(dir, 'sample', key, move)),
  );
  assert.throws(
    () =>
      trashProject(dir, 'sample', key, () => {
        throw Error('无法移动');
      }),
    /无法移动/,
  );
  assert.throws(() => trashProject(dir, 'sample', key, () => {}), /未移到/);
  assert.equal(projectIdentity(dir, 'sample'), key);
  trashProject(dir, 'sample', key, move);
});
