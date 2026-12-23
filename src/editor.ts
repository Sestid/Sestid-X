import { createServer, type ServerResponse, type IncomingMessage } from 'node:http';
import { execFile, fork } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import { mediaDirs } from './profile.ts';
import fs from 'node:fs';
import { relative, extname } from 'node:path';
import { buildDashboard, scanProjects, type LibraryProject } from './dashboard.ts';
import { projectIdentity, trashProject } from './editor-delete.ts';
import { join, root, read, base, safe, projectsRoot } from './io.ts';
import { locked } from './workflow.ts';
import { targets } from './compose.ts';
import {
  model,
  projectPath,
  regularPath,
  saveEdits,
  checkVersion,
  type Task,
} from './editor-state.ts';

const mime: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.woff2': 'font/woff2',
};
export function streamMedia(
  req: IncomingMessage,
  res: ServerResponse,
  path: string,
  contentType?: string,
) {
  const type = contentType || mime[extname(path).toLowerCase()],
    stat = fs.statSync(path);
  if (!type || !stat.isFile()) throw Error('没有可播放的文件');
  const { size } = stat;
  let start = 0,
    end = size - 1;
  res.setHeader('Accept-Ranges', 'bytes');
  if (req.headers.range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (match) {
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
    }
    if (!match || (!match[1] && !match[2]) || start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + size });
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD' || !size) {
    res.end();
    return;
  }
  const file = fs.createReadStream(path, { start, end });
  file.on('error', () => res.destroy());
  res.on('close', () => file.destroy());
  file.pipe(res);
}

export async function bundleUI(project?: string) {
  if (!project) {
    const result = await build({
      entryPoints: [join(root, 'src/editor-home.tsx')],
      bundle: true,
      write: false,
      minify: true,
      platform: 'browser',
      jsx: 'automatic',
    });
    return result.outputFiles[0].contents;
  }
  const film = regularPath(project, 'src', 'Film.tsx');
  const result = await build({
    entryPoints: [join(root, 'src/editor-ui.tsx')],
    bundle: true,
    write: false,
    minify: true,
    platform: 'browser',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [
      {
        name: 'local-film',
        setup(b) {
          b.onResolve({ filter: /^\.\/editor-film\.ts$/ }, () => ({ path: film }));
          // Studio uses composition IDs for cover variants. Player has a single generic ID.
          b.onLoad({ filter: /Film\.tsx$/ }, (a) =>
            a.path === film
              ? {
                  contents: read(film).replace(/\bid\.endsWith\((['"])B\1\)/g, 'p.__coverB'),
                  loader: 'tsx',
                }
              : undefined,
          );
        },
      },
    ],
  });
  return result.outputFiles[0].contents;
}

type Running = Task & { path?: string };
function startExport(id: string, target: string, version: string, mode: string, task: Running) {
  const child = fork(join(root, 'src/editor-export.ts'), [id, target, version, mode], {
    silent: true,
    cwd: root,
    execArgv: [],
  });
  let errors = '';
  child.stdout!.resume();
  child.stderr!.on('data', (chunk) => {
    errors = (errors + chunk).slice(-700);
  });
  child.on('message', (result: Running) => {
    if (result.step) {
      task.step = result.step;
      return;
    }
    task.path = result.path;
    task.note = result.note;
    task.revision = result.revision;
  });
  child.on('error', (e) => {
    task.error = e.message;
    task.busy = false;
  });
  child.on('close', (code) => {
    task.busy = false;
    task.finished = Date.now();
    if (code !== 0 || !task.path) task.error = errors.trim() || '导出未完成';
    else task.download = '/result/' + id + '/' + randomUUID();
  });
}
async function body(req: IncomingMessage) {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 256 * 1024) throw Error('请求过大');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
// Only expose files enumerated by the dashboard, never an arbitrary project path.
export function libraryFiles(projects: LibraryProject[]) {
  const paths = new Set<string>();
  for (const p of projects) {
    if (p.thumb) paths.add(p.thumb);
    for (const m of [p.extras, ...p.versions]) {
      for (const item of [...m.videos, ...m.pictures, ...m.audio, ...m.files]) paths.add(item.url);
      for (const clip of m.videos) if (clip.poster) paths.add(clip.poster);
    }
  }
  return paths;
}

export function editorServer() {
  const tasks = new Map<string, Running>();
  let allowed = new Set<string>();
  function library() {
    const dir = projectsRoot();
    const catalog = scanProjects(dir);
    allowed = libraryFiles(catalog);
    const items = catalog
      .filter((p) => p.studio)
      .map(({ id, title, active, thumb }) => ({
        id,
        title,
        active,
        identity: projectIdentity(dir, id),
        poster: thumb ? '/asset/' + thumb : undefined,
      }));
    return { catalog, items };
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
    );
    const send = (data: unknown, code = 200) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    };
    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw Error('地址不可用');
      const host = '127.0.0.1:' + addr.port,
        origin = 'http://' + host;
      const url = new URL(req.url || '/', origin);
      if (
        req.headers.host !== host ||
        url.origin !== origin ||
        (req.headers.origin && req.headers.origin !== origin) ||
        (req.headers['sec-fetch-site'] === 'cross-site' &&
          req.headers['sec-fetch-mode'] !== 'navigate')
      )
        return send({ error: '仅本机同源访问' }, 403);
      const [, route, id, ...extra] = url.pathname.split('/');
      if (req.method === 'POST') {
        if (
          req.headers.origin !== origin ||
          req.headers['content-type'] !== 'application/json' ||
          req.headers['x-sestidx'] !== 'editor'
        )
          return send({ error: '无效来源' }, 403);
        const data = await body(req);
        if (route === 'folder' && !extra.length && id && decodeURIComponent(id) === data?.id) {
          const dir = projectsRoot();
          if (!scanProjects(dir).some((p) => p.id === data.id)) throw Error('未找到项目目录');
          const path = regularPath(dir, data.id);
          if (!fs.statSync(path).isDirectory() || process.platform !== 'darwin')
            throw Error('无法打开访达');
          await promisify(execFile)('/usr/bin/open', ['-a', 'Finder', path]);
          return send({ opened: true });
        }
        if (tasks.get(id)?.busy) throw Error('正在导出，请稍后再试');
        if (route === 'trash') {
          if (!id || extra.length || data?.confirm !== id)
            return send({ error: '请确认要删除的项目' }, 400);
          const dir = projectsRoot();
          trashProject(dir, id, data.identity);
          for (const file of allowed) if (file.startsWith(id + '/')) allowed.delete(file);
          tasks.delete(id);
          try {
            buildDashboard(dir);
          } catch {
            return send({
              removed: id,
              warning: '项目已移到废纸篓，更新总面板失败，请重新运行 Dashboard.command。',
            });
          }
          return send({ removed: id });
        }
        const project = projectPath(id);
        if (route === 'save') {
          const result = await locked(
            id,
            async () => saveEdits(project, data.version, data.changes),
            false,
          );
          return send(result);
        }
        if (route === 'export') {
          checkVersion(project, data.version);
          if (!targets.includes(data.target) || !['one', 'all'].includes(data.mode))
            throw Error('导出选项无效');
          const task: Running = {
            busy: true,
            note: '正在准备导出…',
            mode: data.mode,
            target: data.target,
            started: Date.now(),
          };
          startExport(id, data.target, data.version, data.mode, task);
          tasks.set(id, task);
          return send(task, 202);
        }
      }
      if (!['GET', 'HEAD'].includes(req.method || '')) return send({ error: '无效操作' }, 405);
      if (route === 'health') return send({ app: 'sestidx-editor' });
      if (route === 'brand.png')
        return streamMedia(req, res, regularPath(mediaDirs.brand, 'logo.png'));
      if (route === 'library') return send(library());
      if (route === 'asset') {
        const rel = url.pathname.slice('/asset/'.length);
        if (!allowed.has(rel)) return send({ error: '未收录的项目文件' }, 404);
        const path = regularPath(projectsRoot(), ...rel.split('/').map(decodeURIComponent));
        const ext = extname(path).toLowerCase();
        const text = ['.md', '.txt', '.json', '.srt'].includes(ext);
        if (!text && !mime[ext]) res.setHeader('Content-Disposition', 'attachment');
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
        return streamMedia(
          req,
          res,
          path,
          text ? 'text/plain; charset=utf-8' : mime[ext] || 'application/octet-stream',
        );
      }
      if (route === 'home.js') {
        const js = await bundleUI();
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(js);
        return;
      }
      if (route === '') {
        const { catalog, items } = library();
        const job = url.searchParams.get('job') || items[0]?.id;
        if (job && !items.some((p) => p.id === job)) throw Error('未找到此项目的可编辑工程');
        let editing;
        try {
          if (job) editing = model(job);
        } catch (error) {
          // A broken default project must not block access to other exports.
          if (url.searchParams.has('job')) throw error;
        }
        const state = {
          ...editing,
          items,
          catalog,
          logo: fs
            .lstatSync(join(mediaDirs.brand, 'logo.png'), { throwIfNoEntry: false })
            ?.isFile(),
        };
        const html = read(join(root, 'templates/editor.html'))
          .replace('EDITOR_ENTRY', editing ? '/app/' + safe(editing.id) : '/home.js')
          .replace('EDITOR_MODEL', () => JSON.stringify(state).replaceAll('<', '\\u003c'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (!id) return send({ error: '路径不存在' }, 404);
      safe(id);
      if (route === 'poster' && extra.length === 1 && /^r\d+$/.test(extra[0])) {
        const path = regularPath(
          projectsRoot(),
          id,
          'revisions',
          extra[0],
          '08-export',
          'covers',
          '16x9-A.jpg',
        );
        res.setHeader('Cache-Control', 'private, max-age=3600');
        return streamMedia(req, res, path);
      }
      if (route === 'app') {
        const js = await bundleUI(projectPath(id));
        res.writeHead(200, { 'Content-Type': 'application/javascript' });
        res.end(js);
        return;
      }
      if (route === 'media')
        return streamMedia(
          req,
          res,
          regularPath(projectPath(id), 'public', ...extra.map(decodeURIComponent)),
        );
      if (route === 'progress') {
        const { path, ...task } = tasks.get(id) ?? { busy: false, note: '' };
        return send(task);
      }
      if (route === 'result') {
        const task = tasks.get(id);
        if (!task?.path || task.download !== url.pathname) throw Error('导出文件不可用');
        const parts = relative(base(id), task.path).split('/');
        const path = regularPath(base(id), ...parts);
        res.setHeader(
          'Content-Disposition',
          'attachment; filename="' + id + '-' + parts.at(-1) + '"',
        );
        return streamMedia(req, res, path);
      }
      send({ error: '路径不存在' }, 404);
    } catch (e) {
      const message = e instanceof Error ? e.message : '操作失败';
      if (!res.headersSent)
        send({ error: message.slice(0, 400) }, message.includes('别处修改') ? 409 : 400);
      else res.destroy();
    }
  });
  return server;
}
if (import.meta.main) {
  const server = editorServer();
  server.on('error', (e) => {
    console.error('编辑器启动失败', e.message);
    process.exitCode = 1;
  });
  server.listen(3698, '127.0.0.1', () => console.log('Sestid X 编辑器  http://127.0.0.1:3698/'));
}
