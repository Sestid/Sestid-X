import { build, type Plugin } from 'esbuild';
import { root, join, read } from './io.ts';

export async function bundleEditor(film: string, pages?: Plugin) {
  const result = await build({
    entryPoints: [join(root, 'src/editor-ui.tsx')],
    bundle: true,
    write: false,
    minify: true,
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"', __SESTID_PAGES__: String(!!pages) },
    plugins: [
      {
        name: 'editor-film',
        setup(b) {
          if (!pages)
            b.onResolve({ filter: /^\.\/pages-(export|download)\.ts$/ }, () => ({
              external: true,
            }));
          b.onResolve({ filter: /^\.\/editor-film\.ts$/ }, () => ({ path: film }));
          // Studio uses composition IDs for cover variants. Player has a single generic ID.
          b.onLoad({ filter: /Film\.tsx$/ }, (a) =>
            a.path === film || (pages && /[\\/]Film\.tsx$/.test(a.path))
              ? {
                  contents: read(a.path).replace(/\bid\.endsWith\((['"])B\1\)/g, 'p.__coverB'),
                  loader: 'tsx',
                }
              : undefined,
          );
        },
      },
      ...(pages ? [pages] : []),
    ],
  });
  return result.outputFiles[0].contents;
}
