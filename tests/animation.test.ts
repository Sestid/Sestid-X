import test from 'node:test';
import assert from 'node:assert/strict';
import { collectAnimation, validateAnimation } from '../src/animation.ts';

test('发布按实际引用收集动画和分镜，保留嵌套模块，不读取原文或未引用源码', () => {
  const source: Record<string, string> = {
    'Film.tsx':
      "import {Art} from './art/Visual'; import {Scenes} from './Scenes';export const Movie=Art;",
    'art/Visual.tsx':
      "import React from 'react'; import film from '../film.json'; import {color} from '../palette'; export const Art=()=> <svg fill={color}/>;",
    'palette.ts': "export const color='#f70';",
    'Scenes.tsx': "import {Movie} from './Film';export const Scenes=()=> <Movie/>;",
    'unused.tsx': "export const unused='notes';",
    'film.json': 'private',
  };
  const snapshot = collectAnimation((name) => source[name]);
  assert.deepEqual(Object.keys(snapshot).sort(), [
    'Film.tsx',
    'Scenes.tsx',
    'art/Visual.tsx',
    'palette.ts',
  ]);
  assert.deepEqual(validateAnimation(snapshot), snapshot);
  assert.throws(
    () => validateAnimation({ ...snapshot, 'unused.ts': source['unused.tsx'] }),
    /未引用/,
  );
  delete snapshot['palette.ts'];
  assert.throws(() => validateAnimation(snapshot), /依赖缺失/);
});

test('拒绝动画中的越界引用、动态加载、本地隐私、外部请求和未登记资源', () => {
  for (const code of [
    "import x from '../outside'",
    "import 'node:fs'",
    "import {x} from './Root'",
    "import('./remote')",
    "require('fs')",
    "fetch('remote')",
    'window.localStorage',
    "const a='someone@example.org'",
    "staticFile('hidden.png')",
    'const x=<iframe/>',
    "export const Art=()=> <img src='https://example.org/a.jpg'/>",
  ])
    assert.throws(() => validateAnimation({ 'Film.tsx': code }), code);
});
