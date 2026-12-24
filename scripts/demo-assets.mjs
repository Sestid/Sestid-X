// Original demo material. No downloads, recordings or system fonts.
import fs from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const root = resolve(import.meta.dirname, '..');
const hz = 48000,
  tau = Math.PI * 2,
  sin = (t) => Math.sin(t * tau);
function encode(file, args, input) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-nostdin', '-n', ...args, file], { input });
  if (r.status !== 0) throw r.error || Error(r.stderr.toString());
}
// Publish a directory only when complete. A second installation preserves imports.
function seed(relative, generate) {
  const dir = join(root, relative);
  if (fs.existsSync(dir)) return;
  fs.mkdirSync(resolve(dir, '..'), { recursive: true });
  const tmp = fs.mkdtempSync(dir + '-');
  try {
    generate(tmp);
    fs.renameSync(tmp, dir);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
const scores = {
  mystery: [76, [0, 3, 7, 10], [-5, 0, -2, -5]],
  epic: [92, [0, 7, 12, 15], [0, -4, 3, -2]],
  future: [120, [0, 7, 12, 14], [0, 5, 3, 7]],
  documentary: [82, [0, 4, 7, 14], [0, -3, 5, 0]],
  news: [136, [0, 3, 7, 12], [0, 0, -2, 3]],
  light: [108, [0, 4, 7, 9], [0, 5, 7, 0]],
};
const counts = {
  hit: 9,
  notice: 10,
  scan: 9,
  sweep: 10,
  pop: 8,
  foley: 11,
  tap: 3,
  brand: 5,
  space: 7,
  extra: 3,
};
function library(dir, selection) {
  const catalog = [];
  for (const group of [...Object.keys(scores), ...Object.keys(counts)]) {
    for (let n = 1; n <= (counts[group] || 5); n++) {
      const id = group + '-' + String(n).padStart(2, '0'),
        music = !!scores[group];
      if (selection && !selection.includes(id)) continue;
      const kind = music
        ? 'music'
        : group === 'brand'
          ? 'brand'
          : ['space', 'extra'].includes(group)
            ? 'ambient'
            : 'effect';
      const file = join(dir, id + (music ? '.mp3' : '.wav'));
      const [bpm, chord, bass] = scores[group] || [100];
      const beat = 60 / (bpm + n * 2);
      const seconds = music
        ? 16 * beat
        : kind === 'ambient'
          ? 4 + n / 2
          : kind === 'brand'
            ? 1.6
            : 0.37 + n * 0.038;
      const samples = Math.round(seconds * hz),
        pcm = Buffer.alloc(samples * 2);
      let seed = 12345 * n,
        low = 0;
      for (let i = 0; i < samples; i++) {
        const t = i / hz,
          u = i / samples;
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const noise = seed / 2147483648 - 1;
        low += 0.032 * (noise - low);
        let a;
        if (music) {
          const b = t / beat,
            bar = Math.min(3, Math.floor(b / 4)),
            p = b % 1,
            step = b % 0.5;
          const f = 55 * 2 ** ((n + bass[bar]) / 12);
          const tone =
            f * 4 * 2 ** (chord[(Math.floor(b * 2) * (n % 2 ? 1 : 3) + n + bar) % 4] / 12);
          const pads =
            (sin(t * f * 2) + sin(t * 3.003 * f) + sin(t * f * 4)) *
            0.048 *
            Math.sin((Math.PI * (b % 4)) / 4);
          const arp =
            0.18 *
            sin(tone * step * beat) *
            Math.exp(-step * 8) *
            Math.min(1, step * 60, (0.5 - step) * 50);
          const pulse = 0.19 * sin(f * t) * Math.sin(Math.PI * p) ** 0.5;
          const drum =
            0.27 * sin(36 * p + 1 - Math.exp(-30 * p)) * Math.exp(-10 * p) +
            0.045 * noise * Math.exp(-50 * step);
          a = pads + arp + pulse + drum * (['documentary', 'mystery'].includes(group) ? 0.18 : 0.8);
        } else {
          const f = 240 + 33 * n;
          switch (group) {
            case 'hit':
              a =
                (0.68 * sin((43 + n) * t - 1.2 * Math.exp(-38 * t)) + 0.22 * noise) *
                Math.exp(-6 * u);
              break;
            case 'scan':
              a = 0.38 * sin(f * t * (1 + u)) * Math.sin(12 * Math.PI * u) ** 2;
              break;
            case 'notice':
              a = 0.34 * (sin(f * t) + 0.58 * sin(1.5 * f * t)) * Math.exp(-4 * u);
              break;
            case 'pop':
              a = 0.54 * sin(f * t * (1 - u * 0.48)) * Math.exp(-9 * u);
              break;
            case 'tap':
              a = (0.4 * noise + 0.35 * sin(f * t * 3)) * Math.exp(-60 * u);
              break;
            case 'foley':
              a = (low * 1.5 + noise * 0.11) * Math.exp(-u * 5) * (0.6 + 0.4 * sin(t * 21));
              break;
            case 'sweep':
              a = (1.2 * low + 0.07 * sin(f * t * (0.25 + u))) * Math.sin(Math.PI * u) ** 2;
              break;
            case 'brand':
              a = 0.28 * sin(f * t) * Math.exp(-6 * t);
              if (t > 0.18) a += 0.27 * sin(f * 1.5 * (t - 0.18)) * Math.exp(-4 * (t - 0.18));
              break;
            default:
              a =
                (low * 0.55 + 0.08 * sin((f * t) / 4) + 0.06 * sin(f * t * 0.375)) *
                Math.sin(Math.PI * u);
          }
        }
        const env = Math.min(1, t * 400, (seconds - t) * 90);
        pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, a)) * env * 32400), i * 2);
      }
      encode(
        file,
        [
          '-f',
          's16le',
          '-ar',
          '48000',
          '-ac',
          '1',
          '-i',
          'pipe:0',
          '-ac',
          '2',
          ...(music ? ['-b:a', '160k'] : []),
        ],
        pcm,
      );
      catalog.push({
        id,
        title: 'Studio · ' + id,
        group,
        kind,
        enabled: true,
        seconds: samples / hz,
        sha256: createHash('sha256').update(fs.readFileSync(file)).digest('hex'),
        source: 'scripts/demo-assets.mjs',
        rights: 'MIT · Sestid X contributors',
        tags: [group, id],
      });
    }
  }
  fs.writeFileSync(join(dir, 'catalog.json'), JSON.stringify(catalog, null, 2) + '\n');
}
function brand(dir, sound = join(root, 'assets/sound')) {
  const png = join(dir, 'logo.png'),
    pixels = Buffer.alloc(512 * 512 * 4);
  // Two folded ribbons on a transparent square.
  for (let j = 0; j < 512; j++)
    for (let i = 0; i < 512; i++) {
      const x = i / 512,
        y = j / 512;
      const band = (x, y) =>
        y > 0.1 &&
        y < 0.475 &&
        x > 0.09 &&
        x < 0.92 &&
        ((y < 0.245 && x + y > 0.45 && x + y < 1.02) ||
          (x + y >= 0.45 && x + y < 0.665 && y < 0.405) ||
          (y > 0.33 && x + y > 0.5 && x + y < 1.12));
      if (band(x, y) || band(1 - x, 1 - y))
        pixels.set(
          [255, Math.round(116 + x * 94), Math.round(45 + x * 75), 255],
          (j * 512 + i) * 4,
        );
    }
  encode(
    png,
    ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', '512x512', '-i', 'pipe:0', '-frames:v', '1'],
    pixels,
  );
  for (const [name, size] of [
    ['9x16', '1080x1920'],
    ['16x9', '1920x1080'],
  ]) {
    encode(join(dir, 'end-' + name + '.mp4'), [
      '-f',
      'lavfi',
      '-i',
      'color=c=0x111118:s=' + size + ':r=30:d=2',
      '-loop',
      '1',
      '-framerate',
      '30',
      '-i',
      png,
      '-i',
      join(sound, 'brand-01.wav'),
      '-filter_complex',
      '[1:v]scale=380:380[logo];[0:v][logo]overlay=(W-w)/2:(H-h)/2+80*exp(-8*t):shortest=1,fade=in:0:10,fade=out:48:12[v];[2:a]adelay=100:all=1,volume=0.5,apad[a]',
      '-map',
      '[v]',
      '-map',
      '[a]',
      '-t',
      '2',
      '-pix_fmt',
      'yuv420p',
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-c:a',
      'aac',
    ]);
  }
}
export function demoAssets(dir, selection) {
  const sound = join(dir, 'sound'),
    outro = join(dir, 'brand');
  fs.mkdirSync(sound);
  fs.mkdirSync(outro);
  library(sound, selection);
  brand(outro, sound);
}
if (import.meta.main) {
  seed('assets/sound', library);
  seed('templates/remotion/public/brand', brand);
}
