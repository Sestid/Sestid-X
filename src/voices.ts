import fs from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { digest, exists, ff, hash, join, json, root, write } from './io.ts';

const library = join(root, '.local/voices');
const idSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9_-]{0,39}$/)
  .refine((s) => s !== 'all', 'all 为批量试听保留');
export const isCloneId = (id: string) => idSchema.safeParse(id).success;
export const cloneName = (voice: string) =>
  voice.startsWith('clone:') ? idSchema.parse(voice.slice(6)) : undefined;
const spec = z
  .object({
    id: idSchema,
    label: z.string().trim().min(1).max(64),
    file: z.string().min(1),
    text: z.string().trim().min(1).max(1000),
    from: z.number().nonnegative().default(0),
    to: z.number().positive().optional(),
  })
  .strict();
const profile = spec.omit({ file: true }).extend({
  seconds: z.number().min(3).max(30),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  textHash: z.string().regex(/^[0-9a-f]{64}$/),
});
function checkPath(folder: string) {
  if (fs.realpathSync(folder) !== resolve(folder)) throw Error('音色库不接受符号链接');
}
export function reference(id: string, dir = library) {
  const folder = join(dir, idSchema.parse(id));
  if (!exists(folder))
    throw Error('找不到可用音色 clone:' + id + '，请检查 voices 或恢复已归档音色');
  checkPath(folder);
  const data = join(folder, 'profile.json'),
    audio = join(folder, 'reference.wav');
  checkPath(data);
  checkPath(audio);
  const p = profile.parse(json(data));
  if (p.id !== id || digest(audio) !== p.sha256 || hash(p.text) !== p.textHash)
    throw Error('音色资料校验失败 ' + id);
  return { id, label: p.label, seconds: p.seconds, sha256: p.sha256, textHash: p.textHash };
}
export function listVoices(dir = library) {
  if (!exists(dir)) return [];
  checkPath(dir);
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((x) => x.isDirectory() && !x.name.startsWith('.'))
    .map((x) => x.name)
    .sort()
    .map((id) => {
      try {
        const { label, seconds } = reference(id, dir);
        return { voice: 'clone:' + id, label, seconds, ready: true };
      } catch {
        return { voice: 'clone:' + id, ready: false };
      }
    });
}
export function archivedVoices() {
  return listVoices(join(library, '.archive')).map(({ ready, ...entry }) => ({
    ...entry,
    archived: true,
    valid: ready,
  }));
}
export function addVoice(input: unknown, dir = library) {
  const { file, ...info } = spec.parse(input);
  if (!fs.statSync(file).isFile()) throw Error('只接受本地录音文件');
  if (info.to !== undefined && (info.to - info.from < 3 || info.to - info.from > 30))
    throw Error('请截取 3 到 30 秒的录音');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  checkPath(dir);
  const dest = join(dir, info.id);
  if (exists(dest) || exists(join(dir, '.archive', info.id)))
    throw Error('音色 ID 已占用，请换用新的 ID');
  const pcm = ff([
    '-protocol_whitelist',
    'file',
    '-ss',
    String(info.from),
    '-i',
    resolve(file),
    '-t',
    String(info.to === undefined ? 30.1 : info.to - info.from),
    '-map',
    '0:a:0',
    '-af',
    'highpass=f=75,afftdn=nr=7:nf=-43',
    '-ac',
    '1',
    '-ar',
    '24000',
    '-f',
    's16le',
    '-',
  ]);
  const seconds = pcm.length / 48000;
  if (seconds < 3 || seconds > 30 || (info.to !== undefined && seconds < info.to - info.from - 0.1))
    throw Error('录音不足、超过 30 秒或截取范围越界');
  let peak = 0,
    power = 0;
  for (let i = 0; i < pcm.length; i += 2) {
    const x = pcm.readInt16LE(i);
    peak = Math.max(peak, Math.abs(x));
    power += x * x;
  }
  if (peak < 300 || Math.sqrt(power / (pcm.length / 2)) < 30) throw Error('录音静音或过小');
  const tmp = fs.mkdtempSync(join(dir, '.import-'));
  try {
    const output = join(tmp, 'reference.wav');
    ff(
      [
        '-f',
        's16le',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-i',
        '-',
        '-af',
        'volume=' + Math.min(8, 27000 / peak),
        '-c:a',
        'pcm_s16le',
        output,
      ],
      pcm,
    );
    write(join(tmp, 'profile.json'), {
      ...info,
      seconds,
      sha256: digest(output),
      textHash: hash(info.text),
    });
    fs.renameSync(tmp, dest);
  } finally {
    if (exists(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
  }
  return reference(info.id, dir);
}
export function archiveVoice(voice: string, restore = false, dir = library) {
  const id = cloneName(voice);
  if (!id) throw Error('需要 clone:音色ID');
  const archive = join(dir, '.archive');
  const from = restore ? archive : dir,
    to = restore ? dir : archive;
  reference(id, from);
  fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  checkPath(to);
  if (exists(join(to, id))) throw Error('同名音色已存在');
  fs.renameSync(join(from, id), join(to, id));
  return { voice, archived: !restore };
}
