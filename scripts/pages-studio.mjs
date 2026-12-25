import fs from 'node:fs';
import { root, join, read, json, mkdir, ff } from '../src/io.ts';
import { publicFile } from './pages-project.mjs';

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
  // Share the same artwork selector between the web player and downloaded Studio projects.
  for (const name of ['Showcase', 'Bridge', 'Weekly', 'Biosphere', 'Flight'])
    template['src/' + name + '.tsx'] = read(publicFile('examples/showcase/' + name + '.tsx'));
  const film = template['src/Film.tsx'];
  if (!film.includes('function Art({')) throw Error('请检查模板的插图入口');
  template['src/Film.tsx'] =
    "import { Showcase } from './Showcase';\n" +
    film.replace(
      'function Art({',
      `
function Art(props: Parameters<typeof DefaultArt>[0]) {
  return <Showcase {...props}><DefaultArt {...props}/></Showcase>;
}
function DefaultArt({`,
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

// Downloadable originals remain independent of edits to the live cover compositions.
export function copyCovers(out, models, releases) {
  for (const m of models) {
    const folder = mkdir(join(out, m.mediaBase, 'covers'));
    const managed = releases.get(m.id);
    const paths = m.ids
      .filter(
        (id) =>
          id.startsWith('Cover-') &&
          (!managed || managed.project.covers.includes(id.slice(6) + '.jpg')),
      )
      .map((id) => {
        const name = id.slice(6) + '.jpg';
        const output = join(folder, name);
        fs.copyFileSync(
          managed
            ? managed.file(name)
            : publicFile('examples/showcase/' + m.id + '/covers/' + name),
          output,
        );
        return output;
      });
    const filters = paths.map(
      (_, i) =>
        '[' +
        i +
        ':v]scale=320:360:force_original_aspect_ratio=decrease,pad=320:360:(ow-iw)/2:(oh-ih)/2[v' +
        i +
        ']',
    );
    filters.push(
      paths.map((_, i) => '[v' + i + ']').join('') +
        (paths.length === 1
          ? 'null'
          : 'xstack=inputs=' +
            paths.length +
            ':layout=' +
            ['0_0', '320_0', '640_0', '0_360', '320_360', '640_360']
              .slice(0, paths.length)
              .join('|') +
            ':fill=black') +
        '[grid]',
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
}
