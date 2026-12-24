import fs from 'node:fs';
import { bundle } from '@remotion/bundler';
import { getCompositions, openBrowser, renderStill } from '@remotion/renderer';
import { root, join, read, json, write, mkdir, ff } from '../src/io.ts';
import { studioSource } from '../src/pages-project.ts';

// Explicit allowlist for the portable project. Never copy a local public/ directory.
export function studioTemplate() {
  const pkg = json(join(root, 'package.json'));
  const template = Object.fromEntries(
    [
      'loopback.cjs',
      'tsconfig.json',
      ...['Article.tsx', 'Diagram.tsx', 'Film.tsx', 'Orbit.tsx', 'index.ts', 'soundGain.ts'].map(
        (f) => 'src/' + f,
      ),
    ].map((name) => [name, read(join(root, 'templates/remotion', name))]),
  );
  pkg.scripts = {
    studio:
      'node --require ./loopback.cjs ./node_modules/@remotion/cli/remotion-cli.js studio --no-open',
    check: 'tsc --noEmit',
    render: 'remotion render',
  };
  template['package.json'] = JSON.stringify(pkg, null, 2);
  template['package-lock.json'] = read(join(root, 'package-lock.json'));
  template['README.md'] =
    '# Sestid X · 多轨示例\n\n解压后，使用 Node 24 在此目录运行 npm ci 和 npm run studio。在终端显示的地址编辑并保存 Props。运行 npm run render -- Landscape out.mp4 导出横屏，或将 Landscape 换成 Portrait 导出竖屏。\n\n本工程使用公开示例配音和素材。五平台文案与分镜资料放在 docs 目录。\n';
  return template;
}

// Render all six ratios/variants for every example in one isolated Remotion bundle.
export async function renderCovers(out, models, template) {
  const dir = fs.mkdtempSync(join(mkdir(join(root, '.cache')), 'pages-covers-'));
  let url, browser;
  try {
    const imports = [],
      stills = [];
    for (const m of models) {
      const folder = join(dir, m.id);
      for (const [file, source] of Object.entries({ ...template, ...studioSource(m, m.props) }))
        if (file.startsWith('src/')) write(join(folder, file), source);
      imports.push('import {Cover as Cover_' + m.id + "} from './" + m.id + "/src/Film';");
      for (const id of m.ids.filter((k) => k.startsWith('Cover-'))) {
        const [w, h] = m.sizes[id];
        stills.push(
          '<Still id="' +
            m.id +
            '-' +
            id +
            '" component={Cover_' +
            m.id +
            '} width={' +
            w +
            '} height={' +
            h +
            '} defaultProps={' +
            JSON.stringify(m.props[id]) +
            '}/>',
        );
      }
    }
    const entryPoint = join(dir, 'index.tsx');
    write(
      entryPoint,
      [
        "import React from 'react';import {registerRoot,Still} from 'remotion';",
        ...imports,
        'registerRoot(()=><>',
        ...stills,
        '</>);',
      ].join('\n'),
    );
    const publicDir = mkdir(join(dir, 'public/brand'));
    fs.copyFileSync(join(out, models[0].mediaBase, 'brand/logo.png'), join(publicDir, 'logo.png'));
    url = await bundle({ entryPoint, publicDir: join(dir, 'public'), rootDir: root });
    const executable =
      process.env.CHROME_BIN ||
      (process.platform === 'darwin'
        ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
        : '/usr/bin/google-chrome');
    const browserExecutable = fs.existsSync(executable) ? executable : null;
    browser = await openBrowser('chrome', { browserExecutable });
    const opts = { puppeteerInstance: browser, browserExecutable };
    const comps = await getCompositions(url, opts);
    if (comps.length !== stills.length) throw Error('封面合成数量不符');
    for (const m of models) {
      const folder = mkdir(join(out, m.mediaBase, 'covers'));
      const paths = [];
      for (const composition of comps.filter((c) => c.id.startsWith(m.id + '-'))) {
        const output = join(folder, composition.id.slice(m.id.length + 7) + '.jpg');
        await renderStill({
          ...opts,
          serveUrl: url,
          composition,
          frame: 0,
          imageFormat: 'jpeg',
          jpegQuality: 95,
          output,
        });
        paths.push(output);
      }
      const filters = paths.map(
        (_, i) =>
          '[' +
          i +
          ':v]scale=320:360:force_original_aspect_ratio=decrease,pad=320:360:(ow-iw)/2:(oh-ih)/2[v' +
          i +
          ']',
      );
      filters.push(
        '[v0][v1][v2][v3][v4][v5]xstack=inputs=6:layout=0_0|320_0|640_0|0_360|320_360|640_360[grid]',
      );
      ff([
        ...paths.flatMap((file) => ['-i', file]),
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[grid]',
        '-frames:v',
        '1',
        join(folder, 'grid.jpg'),
      ]);
    }
  } finally {
    await browser?.close({ silent: true });
    if (url && /^remotion-webpack-bundle-/.test(url.split('/').pop()))
      fs.rmSync(url, { recursive: true, force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
