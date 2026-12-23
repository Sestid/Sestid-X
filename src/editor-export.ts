import { locked, exportOne, resume } from './workflow.ts';
import { checkVersion, projectPath } from './editor-state.ts';
import { refreshDashboard } from './dashboard.ts';
import { base, join, safe, exists } from './io.ts';
import { output, type ReportRender } from './render.ts';

const [id, target, version, mode] = process.argv.slice(2);
safe(id);
const file = output(target);
const report: ReportRender = (step) => {
  if (process.connected) process.send?.({ step });
};
try {
  await locked(
    id,
    async () => {
      checkVersion(projectPath(id), version);
      if (mode === 'one') {
        const result = await exportOne(id, target, report);
        process.send?.({ path: result.output, note: '单项样片已导出' });
      } else {
        const result = await resume(id, { exportOnly: true, report });
        if (result.state !== 'done' || !result.revision) throw Error('导出未完成，请检查工程状态');
        refreshDashboard();
        const dir = join(base(id), 'revisions', result.revision, '08-export');
        const selected = [file, 'portrait.mp4', 'landscape.mp4'].find((name) =>
          exists(join(dir, name)),
        );
        if (!selected) throw Error('本次导出无可下载的成片');
        process.send?.({
          revision: result.revision,
          path: join(dir, selected),
          note:
            '已导出 ' +
            result.revision +
            ' · ' +
            selected +
            (result.warnings?.length ? ' · ' + result.warnings.join('，') : ''),
        });
      }
    },
    mode === 'all',
  );
} catch (e) {
  console.error(e instanceof Error ? e.message : '导出失败');
  process.exitCode = 1;
}
