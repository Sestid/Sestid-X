import fs from 'node:fs';
import { fork } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join, root, mkdir, digest, exists } from './io.ts';
import { publicId, registry, registryPath, visible, prepare, type Entry } from './publication.ts';
import { pending, publish, repository, type Release } from './publish-git.ts';
import { locked, acquireLock } from './workflow.ts';
import { model } from './editor-state.ts';

type Choice = { id: string; job?: string; title: string; published: boolean };
export type PublishState = {
  repository?: string;
  options: Choice[];
  pending?: string;
  busy?: boolean;
  note?: string;
  error?: string;
  link?: string;
  site?: string;
  preview?: {
    token: string;
    id: string;
    title: string;
    action: string;
    names: string[];
    bytes: number;
    revision?: string;
    warning?: string;
  };
};
type Request = { job?: string; action: 'publish' | 'remove' | 'retry'; id: string };
type Prepared = { entry: Entry; revision: string; warning: string; version: string };
function cleanError(e: unknown) {
  if (
    !(e instanceof Error) ||
    /Command failed|ENOENT|EACCES|[\\/]|at position|[\r\n]/.test(e.message)
  )
    return '处理失败，请检查完整导出、文件权限和本机环境。';
  return e.message.slice(0, 190);
}
const cache = join(root, '.cache');
if (import.meta.main) {
  process.once(
    'message',
    async ({ job, folder, plan }: { job?: string; folder: string; plan?: Release }) => {
      const lock = join(cache, 'pages-publish.lock');
      try {
        if (job) {
          const result = await locked(
            job,
            async () => ({
              ...prepare(job, mkdir(join(folder, 'snapshot'))),
              version: model(job).version,
            }),
            false,
          );
          process.send?.({ result });
        } else {
          acquireLock(lock);
          try {
            await publish(plan, (note, link) => process.send?.({ note, link }));
          } finally {
            fs.unlinkSync(lock);
          }
          process.send?.({ done: true });
        }
      } catch (e) {
        process.send?.({ error: cleanError(e) });
      } finally {
        process.disconnect();
      }
    },
  );
}
export function publicationController() {
  let state: Omit<PublishState, 'options'> = {},
    current:
      | { request: Request; folder: string; baseline: string; repo: string; prepared?: Prepared }
      | undefined;
  function status(items: { id: string; title: string }[]): PublishState {
    if (!exists(join(root, registryPath)))
      return { options: [], error: '请从包含 Pages 工作流的 Git 源码仓库启动编辑器。' };
    let repo: string;
    try {
      repo = repository();
    } catch {
      return { options: [], error: '请在已配置 GitHub origin 的项目仓库中使用发布功能。' };
    }
    const online = visible(registry());
    const options: Choice[] = items.map((item) => {
      const id = publicId(item.id);
      return { id, job: item.id, title: item.title, published: Object.hasOwn(online, id) };
    });
    for (const [id, title] of Object.entries(online))
      if (!options.some((o) => o.id === id)) options.push({ id, title, published: true });
    return { ...state, repository: repo, options, pending: pending()?.id };
  }
  let expiry: ReturnType<typeof setTimeout> | undefined;
  function expire() {
    clearTimeout(expiry);
    expiry = setTimeout(
      () => {
        if (!state.busy) discard();
      },
      15 * 60 * 1000,
    );
    expiry.unref();
  }
  function discard() {
    clearTimeout(expiry);
    if (current) fs.rmSync(current.folder, { force: true, recursive: true });
    current = undefined;
    state = {};
  }
  function run(job?: string, plan?: Release) {
    clearTimeout(expiry);
    const item = current!;
    state = { busy: true, note: job ? '正在核对导出记录、清理媒体元数据…' : '正在检查发布环境…' };
    const child = fork(join(root, 'src/editor-publish.ts'), [], {
      cwd: root,
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    });
    let done = false;
    const fail = (message: string) => {
      if (done) return;
      done = true;
      const link = state.link;
      discard();
      state = { error: message, link };
    };
    child.on('error', () => fail('无法启动发布进程'));
    child.on('close', () => fail('发布进程中断，请检查仓库后重试。'));
    child.on(
      'message',
      (msg: {
        note?: string;
        error?: string;
        result?: Prepared;
        done?: boolean;
        link?: string;
      }) => {
        if (done) return;
        if (msg.error) return fail(msg.error);
        if (msg.note) state = { busy: true, note: msg.note, link: msg.link };
        if (msg.result) {
          done = true;
          expire();
          item.prepared = msg.result;
          const { entry, revision, warning } = msg.result;
          const names = Object.keys(entry.hashes);
          const bytes = names.reduce(
            (sum, n) => sum + fs.statSync(join(item.folder, 'snapshot', n)).size,
            0,
          );
          state = {
            preview: {
              token: randomUUID(),
              id: item.request.id,
              title: entry.title,
              action: Object.hasOwn(visible(registry()), item.request.id) ? '更新发布' : '发布项目',
              names,
              bytes,
              revision,
              warning,
            },
          };
        }
        if (msg.done) {
          done = true;
          const link = state.link;
          discard();
          const [owner, repo] = item.repo.split('/');
          const site = 'https://' + owner.toLowerCase() + '.github.io/' + repo + '/';
          state = {
            note: '部署成功，页面缓存可能需要几分钟刷新。',
            link,
            site:
              site +
              (Object.hasOwn(visible(registry()), item.request.id)
                ? '?job=' + item.request.id
                : ''),
          };
        }
      },
    );
    child.send({ job, plan, folder: item.folder });
  }
  function start(
    data: Omit<Request, 'action'> & {
      action: Request['action'] | 'discard';
      token?: string;
      confirm?: boolean;
    },
    items: { id: string; title: string }[],
  ) {
    if (state.busy) throw Error('请等待当前发布操作完成。');
    const now = status(items);
    if (!now.repository) throw Error('未配置 GitHub 仓库');
    if (data.action === 'discard' && state.preview?.token === data.token) {
      discard();
      return;
    }
    if (data.confirm) {
      if (
        !current ||
        !data.token ||
        state.preview?.token !== data.token ||
        current.request.id !== data.id ||
        current.request.action !== data.action ||
        current.repo !== now.repository
      )
        throw Error('发布确认已失效，请重新检查。');
      const { request, repo, folder, baseline, prepared } = current;
      if (request.job && prepared) {
        const latest = model(request.job);
        if (latest.version !== prepared.version || latest.revision !== prepared.revision)
          throw Error('工程已改变，请重新检查。');
      }
      run(
        undefined,
        request.action === 'retry'
          ? undefined
          : { id: request.id, repository: repo, folder, baseline, entry: prepared?.entry },
      );
      return;
    }
    if (data.action === 'discard') throw Error('无效确认');
    const choice = now.options.find((o) => o.id === data.id);
    if (
      now.pending
        ? data.action !== 'retry' || data.id !== now.pending
        : !choice ||
          !(data.action === 'remove'
            ? choice.published
            : data.action === 'publish' && choice.job && choice.job === data.job)
    )
      throw Error('无效的发布操作，请刷新后重试。');
    discard();
    const folder = fs.mkdtempSync(join(mkdir(cache), 'publish-'));
    current = {
      request: { id: data.id, action: data.action, job: choice?.job },
      folder,
      baseline: digest(join(root, registryPath)),
      repo: now.repository,
    };
    expire();
    if (data.action === 'publish') run(choice!.job);
    else
      state = {
        preview: {
          token: randomUUID(),
          id: data.id,
          title: choice?.title ?? data.id,
          action: data.action === 'retry' ? '继续部署' : '取消发布',
          names: [],
          bytes: 0,
        },
      };
  }
  return { status, start };
}
