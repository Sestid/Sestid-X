import { spawnSync } from 'node:child_process';
export function audioLevels(file: string) {
  const result = spawnSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-nostats',
      '-i',
      file,
      '-vn',
      '-af',
      'ebur128=peak=true:framelog=verbose',
      '-f',
      'null',
      '-',
    ],
    { encoding: 'utf8', timeout: 180000 },
  );
  if (result.status !== 0)
    throw Error(
      '无法测量响度 ' + file + ' ' + (result.error?.message ?? result.stderr?.slice(-340)),
    );
  const summary = result.stderr.split('Summary:').at(-1) ?? '';
  const integratedLUFS = Number(summary.match(/I:\s*(-?[\d.]+) LUFS/)?.[1]);
  const peak = summary.match(/Peak:\s*(-?[\d.]+|-inf) dBFS/)?.[1];
  if (!Number.isFinite(integratedLUFS) || !peak) throw Error('缺少响度报告 ' + file);
  const truePeakDbTP = peak === '-inf' ? null : Number(peak);
  const warnings: string[] = [];
  if (truePeakDbTP === null) warnings.push('成片静音，请检查混音开关');
  else {
    if (integratedLUFS < -16 || integratedLUFS > -14)
      warnings.push('综合响度 ' + integratedLUFS + ' LUFS 超出项目参考区间 −16 至 −14，请试听');
    if (truePeakDbTP > -1) warnings.push('真峰值 ' + truePeakDbTP + ' dBTP 高于 −1，请检查峰值');
  }
  return { integratedLUFS, truePeakDbTP, warnings };
}
