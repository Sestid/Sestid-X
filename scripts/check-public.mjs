// Read-only preflight. Never stages, commits, fetches or pushes anything.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 128 * 1024 * 1024 });
const list = (...args) =>
  git(...args)
    .toString()
    .split('\0')
    .filter(Boolean);
const top = new Set([
  '.github/workflows/pages.yml',
  '.gitignore',
  'AGENTS.md',
  'Install.command',
  'Dashboard.command',
  'LICENSE',
  'README.md',
  'docs/readme/banner.svg',
  'package-lock.json',
  'package.json',
  'tsconfig.json',
]);
// Only these exact, reviewed demo files may be binary. A replacement needs a fresh review.
const manifest = join(root, 'scripts/showcase-files.json');
const demoMedia = new Map([
  ...Object.entries(existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : []).filter(
    ([path, hash]) =>
      /^examples\/showcase\/[\w/-]+\.(?:json|tsx|mp3|mp4|jpg|png|flac)$/.test(path) &&
      /^[a-f0-9]{64}$/.test(hash),
  ),
  // Public scripts narrated with Qwen stock voices, never cloned recordings.
  ['examples/orbit-voice.mp3', '8bb89cce6c48b64de594601edfae8eb1102aa3f7664084db63adfdbabce32f81'],
  ['examples/frames-voice.mp3', 'c50039281bd74327479513ef72dc9cdf81cf2da8a4fdbbe8ce7269c112c1842d'],
  ['examples/bridge-voice.mp3', '73ff72f05e1a2f4ea1a3faee4539dd273cd860d836978c5de910a300d5c3b1b9'],
  [
    'examples/biosphere-voice.mp3',
    'ebdb2465ff015b00f6e3a72694adfb4c10e9eae66b00bbae19855f8d1bc6563b',
  ],
  ['examples/skills-voice.mp3', '14e73ca855c36deade674910c532e79ffa246089d9043380b9c484b505de8432'],
  [
    'examples/starship-voice.mp3',
    'e7ce9d1e2e4c5d45acd31d08d9bd716f3e2890a6f30e96ed9accc01ae49ae120',
  ],
  ['docs/readme/choices.webp', '6c7b1f02a82bec4d77068019aaeb699a539cfffed7c4f716e91568a7361b5f91'],
  ['docs/readme/dashboard.webp', 'a1f7b57440c1ee3ab62a4bf816c9f99fce0f0034907772d5c9962ff2b699c318'],
  ['docs/readme/editor.webp', '7b245a944c6f3ecf861c3e3bed79ffe552e728f5513f3308746fa6b344e2e15b'],
  ['docs/readme/export.webp', '943e5c5bfa47bf00abcf74c5b0b6801eb9f437ebdc650416d006f3a250ab2350'],
  ['docs/readme/frames-preview.webp', 'd9a90b295ab3693194c264eed9f54ccd182f5fc2f07d26f1d00dd42a0c2ff979'],
  ['docs/readme/frames-still.webp', 'cab9a8ee46e03dc54013334bb42596dc9a2dbc0be13eb23889ef2cf0857de188'],
  ['docs/readme/frames-wide.mp4', 'c1896a2062a4004518d64ee7e5c99aa3e679046c4595e0098baff49d6499847c'],
  ['docs/readme/orbit-preview.webp', '5dd580a4da15bd6a6006fed7ab262d669c38ee68f5915b8a9243856ca8be2c4f'],
  ['docs/readme/orbit-still.webp', '9cf24410df72515ad681548d51c313b673e945d2a59a0983c27c3c0c9940d7e5'],
  ['docs/readme/orbit-tall.mp4', '3d96aa5824c8d248bf93c298b816a814282a50120ff580a4496244c4baf43bac'],
  ['docs/readme/orbit-wide.mp4', '529accdbd0912547a8e5f14c19b004c8affed631e9e5454cdb9f2dcab24ebfa1'],
  // Selected channel cuts and their previews. Checksums do not establish publishing rights.
  ['docs/readme/showcase/bridge-preview.webp', '9d12c623f0d5a6e86fedc228dcf47b849285170964f8a28eb44246abdad75cfb'],
  ['docs/readme/showcase/bridge-still.webp', 'd259c38eedaebc382d2bd5778c0efa015fecfca6027afa4a8d32eb135c1a5e09'],
  ['docs/readme/showcase/bridge.mp4', '63248ead9810175b26861df6f81bd3c0b2aeebfa40539f8e6b8dadca4c3c7599'],
  ['docs/readme/showcase/biosphere-preview.webp', 'd6d5611e5b155449fb060737867e170d65ca0119017939bea89ae032faa1a9ab'],
  ['docs/readme/showcase/biosphere-still.webp', '3a78f97343cb2154333ac44c951704580da0a305c1e9f3550d8d516b64c42632'],
  ['docs/readme/showcase/biosphere.mp4', '6cefe3d2b84aa4e697127c771d381ea16e7c4ba9a62407d375d4eedbc1db2fc7'],
  ['docs/readme/showcase/skills-preview.webp', '714900847824144f659199337751dadc36e81d65a472de2e26436484c3a8f6d6'],
  ['docs/readme/showcase/skills-still.webp', '308346cdc6e9808c9e70922d64821c206375c39096c6644e7ae449d98bd84e89'],
  ['docs/readme/showcase/skills.mp4', 'ecdaed76d2ade6bcb46987671f8b52ff142e53c08d72d893dc2bd1412c0cdfad'],
  ['docs/readme/showcase/starship-preview.webp', '459b3ea0639312a9539074b7fe052864337dcc61ae25840a26276ac7e558b2cf'],
  ['docs/readme/showcase/starship-still.webp', 'acddb23bb641ff07ee3bcb45e137e83c848c7d0def9ba9c05bdb07f1ee37a8ec'],
  ['docs/readme/showcase/starship.mp4', '35827421b478e221836c91a4fc4fa3d321774a37b56867d54ba4abb8046f2661'],
]);
// Only data, checked animation snapshots and media in a confirmed project manifest can enter a managed release.
const publications = join(root, 'examples/publications.json');
export function managedPaths(data) {
  const paths = new Map();
  for (const [id, entry] of Object.entries(data.entries)) {
    if (!/^(?:bridge|skills|biosphere|starship|video-[a-f0-9]{16})$/.test(id))
      throw Error('无效的发布编号');
    for (const [name, sha] of Object.entries(entry.hashes)) {
      if (
        !/^(?:(?:project|animation)\.json|(?:voice|effects)\.flac|[a-z]+-\d+\.mp3|logo\.png|(?:(?:end|signoff)-(?:16x9|9x16)|portrait|landscape)\.mp4|M\d+\.(?:mp4|jpg)|(?:9x16|3x4|16x9)-[AB]\.jpg)$/.test(
          name,
        ) ||
        !/^[a-f0-9]{64}$/.test(sha)
      )
        throw Error('发布文件清单无效');
      paths.set('examples/published/' + id + '/' + name, sha);
    }
  }
  return paths;
}
if (existsSync(publications))
  for (const [path, sha] of managedPaths(JSON.parse(readFileSync(publications, 'utf8'))))
    demoMedia.set(path, sha);
const include = [
  /^src\/[\w/-]+\.tsx?$/,
  /^tests\/[\w/-]+\.test\.(?:ts|mjs)$/,
  /^scripts\/[\w-]+\.(?:sh|mjs|py|json|txt)$/,
  /^templates\/(?:[\w-]+\.html|remotion\/(?:loopback\.cjs|tsconfig\.json|src\/[\w/-]+\.tsx?))$/,
  /^\.agents\/skills\/sestidx\/(?:SKILL|references\/[\w-]+)\.md$/,
  /^\.agents\/skills\/sestidx\/scripts\/engine\.sh$/,
  /^examples\/[\w-]+\.json$/,
  /^docs\/(?:07-local-narration|08-sound|maintenance|agent-skill)\.md$/,
];
export function publicPath(path) {
  return top.has(path) || demoMedia.has(path) || include.some((pattern) => pattern.test(path));
}
export function safeText(bytes) {
  if (bytes.includes(0)) return false;
  const body = bytes.toString('utf8');
  return !/(?:\/(?:Users|home|private\/var\/folders)\/[^/\s]+\/|-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----|\b(?:github_pat_|gh[pousr]_|sk-)[\w-]{20,}|\b(?:SPEECH_KEY|OPENAI_API_KEY|GITHUB_TOKEN)\s*=\s*["']?[\w-]{12,})/.test(
    body,
  );
}
export function publicContent(path, bytes) {
  const expected = demoMedia.get(path);
  if (expected && createHash('sha256').update(bytes).digest('hex') !== expected) return false;
  return expected && !/\.(json|tsx)$/.test(path) ? true : safeText(bytes);
}
function run() {
  if (git('rev-parse', '--show-toplevel').toString().trim() !== root)
    throw Error('请在 Sestid X Git 项目内运行');
  const blocked = new Set(),
    verified = new Set();
  function check(path, mode, oid) {
    if (!publicPath(path) || !['100644', '100755'].includes(mode)) {
      blocked.add(path);
      return;
    }
    // The same blob may also appear at another path with a different policy.
    const key = oid && (demoMedia.has(path) ? path + ':' + oid : oid);
    if (key && verified.has(key)) return;
    const bytes = oid ? git('cat-file', 'blob', oid) : readFileSync(join(root, path));
    if (!publicContent(path, bytes)) blocked.add(path);
    if (key) verified.add(key);
  }
  function objects(rows) {
    for (const row of rows) {
      const tab = row.indexOf('\t'),
        path = row.slice(tab + 1);
      const [mode, second, third] = row.slice(0, tab).split(' ');
      check(path, mode, second === 'blob' ? third : second);
    }
  }
  const files = list('ls-files', '--cached', '--others', '--exclude-standard', '-z');
  for (const path of files) {
    const local = join(root, path);
    if (!existsSync(local)) continue;
    check(path, lstatSync(local).isFile() ? '100644' : 'denied');
  }
  objects(list('ls-files', '--stage', '-z'));
  const commits = git('rev-list', 'origin/main..HEAD')
    .toString()
    .trim()
    .split('\n')
    .filter(Boolean);
  for (const rev of commits) objects(list('ls-tree', '-rz', rev));
  if (blocked.size) {
    console.error('发现非公开路径、链接、二进制或敏感内容，请检查以下文件。');
    for (const path of blocked) console.error(JSON.stringify(path));
    process.exitCode = 1;
  } else
    console.log(
      '公开范围检查通过 · 工作目录 ' +
        files.length +
        ' 个文件 · 已检查暂存区和相对 origin/main 的 ' +
        commits.length +
        ' 个提交 · 未上传',
    );
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) run();
