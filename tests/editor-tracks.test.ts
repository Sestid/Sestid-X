import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { root } from '../src/io.ts';
import { audioPeaks, frameAt, lanesFor, timecode, type Timing } from '../src/editor-tracks.ts';

const timing: Timing = {
  id: 'example',
  frames: 120,
  body: 90,
  shots: [
    { id: 'a', from: 0, frames: 45, text: '开场', media: { id: 'photo' } },
    { id: 'b', from: 45, frames: 45, text: '转场', media: { id: 'movie', startSec: 1 } },
  ],
  captions: [{ startMs: 215, endMs: 1885, text: '第一句' }],
  media: [
    { id: 'photo', kind: 'image', frames: 0 },
    { id: 'movie', kind: 'video', frames: 50 },
  ],
  cues: [{ id: 'sweep', frame: 80, reason: '转场', shot: 'b' }],
  effects: { sweep: { title: '拂过', seconds: 1.1 } },
  trackNames: { day: '日出' },
};
const props = {
  showCaptions: true,
  showMedia_a: false,
  heading_a: '新标题',
  musicEnabled: true,
  musicTrack: 'day',
  voiceVolume: 0.81,
  sfxEnabled: true,
  outroVolume: 0.95,
};

test('七条轨道按正文、素材偏移、毫秒字幕、音效及画幅对应到实际帧', () => {
  const rows = lanesFor(timing, props, false);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['shots', 'media', 'captions', 'voice', 'music', 'effects', 'outro'],
  );
  assert.deepEqual(
    rows.map((r) => r.clips.map((c) => [c.from, c.end])),
    [
      [
        [0, 45],
        [45, 90],
        [90, 120],
      ],
      [
        [0, 45],
        [45, 65],
      ],
      [[7, 57]],
      [[0, 90]],
      [[0, 90]],
      [[80, 90]],
      [[90, 120]],
    ],
  );
  assert.match(rows[0].clips[0].label, /新标题/);
  assert.equal(rows[1].clips[0].image, '/media/example/article/photo.jpg');
  assert.equal(rows[1].clips[0].muted, true);
  assert.equal(rows[4].audio, '/media/example/sound/day.mp3');
  assert.equal(rows[5].clips[0].label, '拂过');
  assert.equal(rows[6].audio, '/media/example/brand/end-9x16.mp4');
  assert.equal(lanesFor(timing, props, true)[6].audio, '/media/example/brand/end-16x9.mp4');
});
test('无独立声音和片尾的早期工程只保留已有轨道，定位不超出边界', () => {
  const rows = lanesFor({ ...timing, frames: 90, media: [], cues: [] }, {}, false);
  assert.deepEqual(
    rows.map((r) => r.kind),
    ['shots', 'captions', 'voice'],
  );
  assert.equal(rows[0].clips.length, 2);
  assert.deepEqual(
    [-1, 0, 500, 999, 1000, 1100].map((x) => frameAt(x, 1000, 90)),
    [0, 0, 45, 89, 89, 89],
  );
  assert.equal(timecode(1829, true), '01:00:29');
});
test('波形合并双声道绝对峰值并保留静音及末尾不足一格的采样', () => {
  const data = [new Float32Array([0, 0, 0.5, 0, 0.25]), new Float32Array([0, 0, 0, -0.75, 0])];
  const peaks = audioPeaks({
    duration: 5 / 240,
    length: 5,
    sampleRate: 240,
    numberOfChannels: 2,
    getChannelData: (i) => data[i],
  });
  assert.deepEqual([...peaks.data], [0, 0.75, 0.25]);
  assert.equal(peaks.max, 0.75);
});

test('时间轴支持拖动定位、音量恢复、字幕显隐、缩放和收起，解码失败时保留片段', async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
 import {createRoot} from 'react-dom/client';
 import {flushSync} from 'react-dom';
 import {Timeline} from './src/editor-timeline.tsx';
 const app=createRoot(document.getElementById('root'));
 window.draw=()=>flushSync(()=>app.render(<Timeline model={window.model} props={{...window.props}} target="Portrait" frame={window.frame} playing={false} busy={false} seek={v=>window.frame=v} setTab={v=>window.tab=v} change={(k,v)=>window.props[k]=v}/>));
 window.stopTest=()=>app.unmount();
 `,
      resolveDir: root,
      loader: 'tsx',
    },
    jsx: 'automatic',
    platform: 'browser',
    write: false,
    bundle: true,
  });
  const { window: w } = new JSDOM('<body><div id="root"></div></body>', {
    runScripts: 'outside-only',
  });
  t.after(() => {
    w.stopTest?.();
    w.close();
  });
  w.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  w.HTMLElement.prototype.setPointerCapture = () => {};
  w.model = { ...timing, duck: [] };
  w.props = { ...props };
  w.frame = 0;
  w.eval(bundle.outputFiles[0].text);
  w.draw();
  const el = (s: string) => {
    const e = w.document.querySelector<HTMLElement>(s);
    assert.ok(e, s);
    return e;
  };
  const click = async (s: string) => {
    el(s).click();
    await new Promise((r) => setImmediate(r));
    w.draw();
  };
  assert.equal(w.document.querySelectorAll('.lane').length, 7);
  el('.ruler').getBoundingClientRect = () => ({ left: 120, width: 600 }) as DOMRect;
  const pointer = (type: string, x: number) =>
    Object.assign(new w.MouseEvent(type, { bubbles: true, clientX: x }), {
      isPrimary: true,
      pointerId: 1,
    });
  el('.lane-music .railClip').dispatchEvent(pointer('pointerdown', 420));
  assert.equal(w.frame, 60);
  assert.equal(w.tab, '声音');
  el('.railSheet').dispatchEvent(pointer('pointermove', 690));
  assert.equal(w.frame, 114);
  el('.railSheet').dispatchEvent(pointer('lostpointercapture', 690));
  el('.railSheet').dispatchEvent(pointer('pointermove', 180));
  assert.equal(w.frame, 114);
  await click('[aria-label="静音旁白"]');
  assert.equal(w.props.voiceVolume, 0);
  await click('[aria-label="恢复旁白"]');
  assert.equal(w.props.voiceVolume, 0.81);
  await click('[aria-label="隐藏字幕"]');
  assert.equal(w.props.showCaptions, false);
  await click('[aria-label="放大时间轴"]');
  assert.equal(el('[aria-label="时间轴缩放"]').getAttribute('aria-valuetext'), '1.5 倍');
  await click('[aria-label="收起轨道"]');
  assert.equal(w.document.querySelectorAll('.lane').length, 1);
  assert.match(el('.lane-shots').textContent || '', /品牌片尾/);
  await click('[aria-label="展开全部轨道"]');
  assert.equal(w.document.querySelectorAll('.lane').length, 7);
});
