import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { join, read, write } from '../src/io.ts';
import { savedProps, type Props } from '../src/compose.ts';
import { editCode, regularPath, saveEdits, sourceVersion } from '../src/editor-state.ts';
import { editorServer, bundleUI } from '../src/editor.ts';

const code = `// 用户原有的自定义逻辑
export const Root=()=> <>
 <Composition defaultProps={{ title:'标题', offsetX:-15, zoom:1, musicTrack:'m1' as const, showCaptions:true, heading_L01:'导语' }} id="Portrait"/>
 <Composition id="Landscape" defaultProps={{title:'横屏'}}/>
 <Still id="Cover-3x4-B" defaultProps={{title:'备选',accent:'#ffdd22'}}/>
</>;`;
test('中文编辑器只改选定合成的字面值，保留注释、枚举断言和其他合成', () => {
  const title = '一行 "字"\\路径 }} </script>\n第二行';
  const next = editCode(
    code,
    {
      Portrait: { heading_L01: title, offsetX: 120, musicTrack: 'm2', showCaptions: false },
      'Cover-3x4-B': { title: '两行\n封面' },
    },
    ['m1', 'm2'],
  );
  const props = savedProps(next);
  assert.equal(props.Portrait.heading_L01, title);
  assert.equal(props.Portrait.showCaptions, false);
  assert.equal(props.Portrait.offsetX, 120);
  assert.equal(props['Cover-3x4-B'].title, '两行\n封面');
  assert.match(next, /"m2" as const/);
  assert.ok(next.startsWith('// 用户原有'));
  assert.ok(next.includes(code.split('\n')[3]));
  assert.equal(editCode(code, { Portrait: { zoom: 1 } }, []), code);
});
test('错误合成、越界属性和未注册曲目不会写入', () => {
  const invalid: Props[] = [
    { zoom: 2 },
    { zoom: false },
    { musicTrack: 'abc' },
    { showCaptions: 1 },
    { brand: '新品牌' },
    { title: '  ' },
    { title: '1\n2\n3' },
    { offsetX: -221 },
    { heading_L99: '未知镜头' },
  ];
  for (const patch of invalid)
    assert.throws(() => editCode(code, { Portrait: patch }, ['m1']), /无效属性/);
  assert.throws(() => editCode(code, { Unknown: { title: '无效' } }, []), /未知合成/);
  assert.throws(() => editCode(code.replace('zoom:1', 'zoom:1,zoom:2'), {}, []), /属性重复/);
});
test('对磁盘工程保存并重开，另一窗口或 Studio 已写入时拒绝旧稿', async (t) => {
  const dir = fs.mkdtempSync(join(tmpdir(), 'sx-edit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'src/Root.tsx');
  write(file, code);
  write(join(dir, 'src/film.json'), {});
  write(join(dir, 'src/Film.tsx'), 'export const Movie=()=>null;export const Cover=Movie;');
  const v = sourceVersion(dir);
  const result = saveEdits(dir, v, { Portrait: { title: '保存后的标题' } });
  assert.notEqual(v, result.version);
  assert.equal(savedProps(read(file)).Portrait.title, '保存后的标题');
  assert.throws(() => saveEdits(dir, v, { Portrait: { title: '旧值' } }), /别处修改/);
  write(join(dir, 'src/film.json'), { totalFrames: 30 });
  assert.throws(() => saveEdits(dir, result.version, { Portrait: { title: '旧值' } }), /别处修改/);
  assert.equal(savedProps(read(file)).Portrait.title, '保存后的标题');
  assert.throws(() => regularPath(dir, '..', 'file'), /路径无效/);
  fs.symlinkSync(file, join(dir, 'shortcut'));
  assert.throws(() => regularPath(dir, 'shortcut'), /符号链接/);
  assert.ok((await bundleUI(dir)).length > 0);
});
test('编辑器仅接受同源写入，GET 和跨站请求无法触发保存、导出或删除', async (t) => {
  const server = editorServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = 'http://127.0.0.1:' + address.port;
  assert.equal((await fetch(origin + '/health')).status, 200);
  const missingConfirmation = await fetch(origin + '/trash/demo', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Sestidx': 'editor' },
    body: '{}',
  });
  assert.equal(missingConfirmation.status, 400);
  for (const originHeader of ['https://example.com', origin]) {
    const r = await fetch(origin + '/publication', {
      method: 'POST',
      headers: { Origin: originHeader, 'Content-Type': 'application/json', 'X-Sestidx': 'editor' },
      body: JSON.stringify({ confirm: true, action: 'remove', id: 'bridge', token: 'invalid' }),
    });
    assert.equal(r.status, originHeader === origin ? 400 : 403);
  }
  assert.equal((await fetch(origin + '/asset/demo/manifest.json')).status, 404);
  for (const url of ['/save/demo', '/export/demo', '/trash/demo', '/folder/demo']) {
    assert.equal((await fetch(origin + url)).status, 404);
    for (const incoming of ['https://example.com', 'null', origin]) {
      const r = await fetch(origin + url, {
        method: 'POST',
        headers: { Origin: incoming, 'Content-Type': 'application/json' },
        body: '{}',
      });
      assert.equal(r.status, 403);
    }
  }
});
