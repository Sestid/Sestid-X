import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { root } from '../src/io.ts';
import type { Task } from '../src/editor-state.ts';

test('编辑器项目键盘选择、删除确认与重试，以及导出面板、下载和错误返回', async (t) => {
  const bundle = await build({
    stdin: {
      contents: `
 import {createRoot} from 'react-dom/client';
 import {flushSync} from 'react-dom';
 import {ProjectPicker,ExportPanel} from './src/editor-controls.tsx';
 const current={id:'current',title:'项目一',identity:'first'};
 const items=[{id:'other',title:'项目二',identity:'second'},current];
 window.deleted=[];
 const trash=async item=>{
   if(window.failTrash)throw Error('测试删除失败');
   window.deleted.push(item.id);
 };
 const app=createRoot(document.getElementById('root'));
 const noop=()=>{};
 window.draw=task=>flushSync(()=>app.render(<>
 <ProjectPicker items={items.filter(i=>!window.deleted.includes(i.id))} current={current}
 disabled={false} pause={noop} onTrash={trash} currentBlock={window.block}/>
 <ExportPanel current={current} target="Portrait" hasRevision={true} task={task} saving={false} onExport={noop} pause={noop} dismiss={noop}/>
 </>));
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
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  w.eval(bundle.outputFiles[0].text);
  const el = (selector: string) => {
    const e = w.document.querySelector<HTMLElement>(selector);
    assert.ok(e, selector);
    return e;
  };
  const click = async (selector: string) => {
    el(selector).click();
    await new Promise((r) => setImmediate(r));
  };
  const waitFor = async (selector: string, present = true) => {
    const end = Date.now() + 2000;
    while (!!w.document.querySelector(selector) !== present && Date.now() < end)
      await new Promise((r) => setTimeout(r, 5));
    assert.equal(!!w.document.querySelector(selector), present, selector);
  };
  const draw = (task: Task) => w.draw(task);
  const idle = { busy: false, note: '' };
  draw(idle);
  await click('.projectTrigger');
  assert.match(el('[role=option]').textContent!, /项目一/);
  const input = el('[role=combobox]');
  input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  await new Promise((r) => setImmediate(r));
  assert.match(el('.pointed').textContent!, /项目二/);
  const other = '.jobRow:nth-child(2) .trashButton';
  await click(other);
  assert.match(el('.trashDialog').textContent!, /projects\/other\//);
  await click('.trashDialog .outline');
  assert.equal(w.deleted.length, 0);
  w.block = '请先保存';
  draw(idle);
  await click('.jobRow .trashButton');
  assert.ok(el('.trashConfirm').hasAttribute('disabled'));
  assert.match(el('.trashDialog [role=alert]').textContent!, /请先保存/);
  await click('.trashDialog .outline');
  w.failTrash = true;
  await click(other);
  await click('.trashConfirm');
  await waitFor('.trashDialog [role=alert]');
  assert.match(el('.trashDialog [role=alert]').textContent!, /测试删除失败/);
  w.failTrash = false;
  await click('.trashConfirm');
  await waitFor('.trashDialog', false);
  draw(idle);
  assert.equal(w.deleted.join(), 'other');
  assert.equal(w.document.querySelectorAll('.jobRow').length, 1);
  assert.equal(w.document.querySelector('.trashDialog'), null);
  input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await new Promise((r) => setImmediate(r));
  assert.equal(w.document.querySelector('.projectMenu'), null);
  await click('.exportTrigger');
  assert.equal(w.document.querySelectorAll('.exportChoice').length, 2);
  await click('.exportChoice');
  draw({ busy: true, note: '准备' });
  assert.equal(el('[role=progressbar]').hasAttribute('aria-valuenow'), false);
  draw({
    busy: true,
    note: '',
    step: { stage: 'render', item: 'Landscape', percent: 48, index: 2, count: 4 },
  });
  assert.equal(el('[role=progressbar]').getAttribute('aria-valuenow'), '48');
  assert.match(el('.taskLine').textContent!, /横屏 16:9.*2 \/ 4/);
  await click('.exportBody .outline');
  assert.ok(!el('dialog').hasAttribute('open'));
  assert.match(el('.exportTrigger').textContent!, /48%/);
  await click('.exportTrigger');
  assert.ok(el('dialog').hasAttribute('open'));
  draw({ busy: true, note: '', step: { stage: 'check' } });
  assert.match(el('#exportTitle').textContent!, /正在检查文件/);
  draw({ ...idle, download: '/result/test/example', note: '单项样片已导出' });
  assert.equal(el('dialog a[download]').getAttribute('href'), '/result/test/example');
  draw({ ...idle, error: '测试错误' });
  assert.match(el('dialog [role=alert]').textContent!, /测试错误/);
  await click('.exportBody .outline');
  assert.equal(w.document.querySelectorAll('.exportChoice').length, 2);
});
