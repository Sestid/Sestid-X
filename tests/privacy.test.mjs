import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicContent, publicPath, safeText } from '../scripts/check-public.mjs';

test('README 仅允许指定路径的已审核媒体，替换、错配和额外视频仍被拒绝', () => {
  const path = 'docs/readme/orbit-wide.mp4';
  const bytes = readFileSync(new URL('../' + path, import.meta.url));
  assert.ok(publicPath(path));
  assert.ok(publicContent(path, bytes));
  assert.ok(!publicContent(path, bytes.subarray(1)));
  assert.ok(!publicContent('docs/readme/orbit-tall.mp4', bytes));
  assert.ok(!publicContent('README.md', bytes));
  assert.ok(!publicPath('docs/readme/private.mp4'));
  assert.ok(!publicPath('docs/readme/other.webp'));
  assert.ok(!publicPath('projects/pilot/orbit-wide.mp4'));
});

test('个人定制卡片只引用固定展示版，原始工程与额外文件不进入 README', () => {
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  assert.doesNotMatch(readme, /(?:href|src|srcset)="(?:\.\/)?(?:projects|\.local)\//);
  for (const name of ['bridge', 'biosphere', 'skills', 'starship']) {
    for (const suffix of ['-preview.webp', '-still.webp', '.mp4']) {
      const path = 'docs/readme/showcase/' + name + suffix;
      assert.ok(readme.includes('"' + path + '"'), path);
      assert.ok(publicPath(path));
      const data = readFileSync(new URL('../' + path, import.meta.url));
      assert.ok(publicContent(path, data), path);
      assert.ok(!publicContent(path, data.subarray(1)));
    }
  }
  assert.ok(!publicPath('docs/readme/showcase/original.mp4'));
  assert.ok(!publicPath('docs/readme/showcase/voice.wav'));
});

test('公开检查允许核心、安装器和项目技能，排除个人资料和生成物', () => {
  for (const path of [
    'src/cli.ts',
    'Install.command',
    '.agents/skills/sestidx/SKILL.md',
    'templates/remotion/src/Film.tsx',
    'tests/privacy.test.mjs',
  ])
    assert.ok(publicPath(path), path);
  for (const path of [
    '.local/profile.json',
    '.local/voices/host/profile.json',
    'templates/remotion/public/brand/logo.png',
    'assets/sound/catalog.json',
    'projects/story/work/plan.json',
    'runs/story/work/plan.json',
    'docs/notes.personal.md',
    '.env.production',
    'scripts/.npmrc',
    'demo.zip',
    'src/../private.ts',
  ])
    assert.equal(publicPath(path), false, path);
});
test('公开检查发现本机绝对路径、凭据模式和二进制内容', () => {
  const scan = (s) => safeText(Buffer.from(s));
  assert.ok(scan('读取 .local/profile.json，密钥通过环境变量 SPEECH_KEY 传入'));
  assert.ok(!scan('/' + 'Users/' + 'example/Desktop/story.txt'));
  assert.ok(!scan('GITHUB_TOKEN=' + 'x'.repeat(30)));
  assert.ok(!scan('abc\0def'));
});
