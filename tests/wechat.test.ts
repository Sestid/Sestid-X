import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join, write } from '../src/io.ts';
import { indexWechat, projectArticle, scanSavedWechat, waitForWechat } from '../src/wechat.ts';
import { sameWechatArticle, loadArticle } from '../src/ingest.ts';

const url = 'https://mp.weixin.qq.com/s/original';
const article = (
  link = url,
  content = '正文里的证据需要和文章的题目、公众号、原始网址逐一核对。'.repeat(4),
) =>
  `<!doctype html><html><head><meta property="og:url" content="${link}"></head><body>
  <h1 id="activity-name">测试文章</h1><span id="js_name">测试号</span>
  <div id="js_content"><p>导语</p><p>${content}</p><img data-src="https://example.org/article.jpg"></div>
  <footer>与正文无关</footer></body></html>`;
const blocked = async () => {
  throw Error('SOURCE_INCOMPLETE 验证');
};
function setup(t: TestContext) {
  const dir = fs.mkdtempSync(join(tmpdir(), 'wx-match-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const job = join(dir, 'projects', 'new'),
    work = join(job, 'work'),
    inbox = join(dir, 'Downloads');
  write(join(work, 'request.json'), { url });
  fs.mkdirSync(inbox);
  return { dir, job, work, inbox };
}

test('保存到下载目录后免填文件名、免重试网络，保留文章与素材', async (t) => {
  const { work, inbox } = setup(t);
  write(join(inbox, '任意标题 (1).html'), article());
  const data = await projectArticle(work, { url }, undefined, blocked, inbox);
  assert.equal(data.method, 'wechat-saved-html');
  assert.ok('recoveredFrom' in data && data.recoveredFrom === 'download');
  assert.equal(data.candidates.length, 1);
  assert.equal(data.paragraphs.length, 2);
  assert.equal(data.publisher, '测试号');
  assert.equal(data.title, '测试文章');
  assert.equal(data.url, url);
  assert.deepEqual(data.paragraphs, (await loadArticle({ url }, article())).paragraphs);
});
test('忽略验证页、错页、残页、旧下载、链接和异源文件', async (t) => {
  const { dir, work, inbox } = setup(t);
  write(join(inbox, 'wrong.html'), article(url + 'wrong'));
  write(join(inbox, 'verify.html'), article(url, '请完成验证'.repeat(30)));
  write(join(inbox, 'incomplete.html'), article().split('</body>')[0]);
  write(join(inbox, 'old.htm'), article());
  fs.utimesSync(join(inbox, 'old.htm'), 1, 1);
  write(join(dir, 'outside.html'), article());
  fs.symlinkSync(join(dir, 'outside.html'), join(inbox, 'link.html'));
  await assert.rejects(
    projectArticle(work, { url }, undefined, blocked, inbox),
    /SOURCE_INCOMPLETE/,
  );
  await assert.rejects(
    projectArticle(work, { url: url + '?token=bad' }, undefined, blocked, inbox),
    /UNSAFE_URL/,
  );
  assert.equal(fs.existsSync(join(work, 'source.json')), false);
});
test('只在直抓失败时回用匹配的历史网页，显式输入优先', async (t) => {
  const { dir, work, job, inbox } = setup(t);
  const other = join(dir, 'projects', 'old');
  write(join(other, 'work/request.json'), { url });
  write(join(other, 'wechat-article.html'), article());
  assert.equal(await scanSavedWechat(work, url, inbox)(), undefined);
  const page = await projectArticle(work, { url }, undefined, blocked, inbox);
  assert.ok('recoveredFrom' in page && page.recoveredFrom === 'archive');
  write(join(job, 'wechat-article.html'), article());
  const local = await projectArticle(work, { url }, undefined, blocked, inbox);
  assert.ok('recoveredFrom' in local && local.recoveredFrom === 'project');
  await assert.rejects(
    projectArticle(work, { url }, article(url + '2'), loadArticle, inbox),
    /SOURCE_INCOMPLETE/,
  );
  const supplied = await projectArticle(
    work,
    { url, text: '手动提供'.repeat(22) },
    undefined,
    loadArticle,
    inbox,
  );
  assert.equal(supplied.method, 'provided');
});
test('长链接严格对齐公众号、文章编号和子篇编号', () => {
  const base = 'https://mp.weixin.qq.com/s?__biz=demo&mid=123&idx=2';
  assert.ok(sameWechatArticle(new URL(base), new URL(base + '&scene=1')));
  for (const wrong of ['idx=3', 'idx=2&idx=3', 'idx=', 'idx=1']) {
    assert.ok(!sameWechatArticle(new URL(base), new URL(base.replace('idx=2', wrong))));
  }
});
test('等待过程允许写完后再读，可与手动补充并存', async (t) => {
  const { work, inbox } = setup(t);
  const file = join(inbox, '未命名.html');
  write(file, article().split('</body>')[0]);
  const pending = waitForWechat(work, { url }, 2, inbox);
  const timer = setTimeout(() => write(file, article()), 120);
  t.after(() => clearTimeout(timer));
  assert.equal((await pending)?.title, '测试文章');
  write(join(work, 'source.json'), {});
  assert.equal(await waitForWechat(work, { url }, 1, inbox), undefined);
  await assert.rejects(waitForWechat(work, { url }, 0, inbox), /时长/);
});

test('网络受限时回用核验过的同页正文与图片，编辑过的缓存不会串入其他项目', async (t) => {
  const { dir, work, inbox } = setup(t);
  const prior = join(dir, 'projects', 'older', 'work');
  const { candidates, ...old } = await loadArticle({ url }, article());
  write(join(prior, 'source.json'), old);
  write(join(prior, 'media-candidates.json'), candidates);
  indexWechat(prior, old);
  const cached = await projectArticle(work, { url: url + '?scene=2' }, undefined, blocked, inbox);
  assert.equal(cached.digest, old.digest);
  assert.equal(cached.url, url + '?scene=2');
  assert.deepEqual(cached.candidates, candidates);
  assert.ok('recoveredFrom' in cached && cached.recoveredFrom === 'cache');
  await assert.rejects(
    projectArticle(work, { url: url + 'wrong' }, undefined, blocked, inbox),
    /验证/,
  );
  write(join(prior, 'media-candidates.json'), []);
  await assert.rejects(projectArticle(work, { url }, undefined, blocked, inbox), /验证/);
});
