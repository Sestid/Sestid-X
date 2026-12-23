import test from 'node:test';
import assert from 'node:assert/strict';
import { accessSync, constants, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseProfile } from '../src/profile.ts';
import { join, json, root } from '../src/io.ts';
import { brandAssets } from '../src/brand.ts';
import { catalog, soundFile } from '../src/sound.ts';

test('发行版的默认配置和本地品牌互相独立', () => {
  const p = parseProfile(json(join(root, 'examples/profile.json')));
  assert.equal(p.host, '小星');
  assert.equal(parseProfile({ host: '老师' }).pronunciation, '老师');
  assert.equal(parseProfile({}).pronunciation, '赛斯蒂');
  assert.throws(() => parseProfile({ color: 'rgb(0,0,0)' }));
  assert.throws(() => parseProfile({ secret: 'not-a-profile-key' }));
});

test('安装器可执行，已安装时运行素材初始化保留所有原文件', () => {
  accessSync(join(root, 'Install.command'), constants.X_OK);
  for (const file of ['Install.command', 'scripts/install-mac.sh']) {
    assert.equal(spawnSync('/bin/bash', ['-n', file], { cwd: root }).status, 0);
  }
  const media = () => [
    brandAssets(),
    catalog().map((row) => soundFile(row)),
    readFileSync(join(root, 'assets/sound/catalog.json'), 'utf8'),
  ];
  const before = media();
  const init = spawnSync(process.execPath, ['scripts/demo-assets.mjs'], { cwd: root });
  assert.equal(init.status, 0, init.stderr.toString());
  assert.deepEqual(media(), before);
});
