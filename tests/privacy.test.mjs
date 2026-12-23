import test from 'node:test';
import assert from 'node:assert/strict';
import { publicPath, safeText } from '../scripts/check-public.mjs';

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
