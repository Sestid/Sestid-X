import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, loadArticle, publicAddress, publicURL } from '../src/ingest.ts';
import { request, editorial, validate } from '../src/contracts.ts';
import { defaults, merge, rootCode, savedProps } from '../src/compose.ts';
import { join, json, root, safe } from '../src/io.ts';
import { requestedTargets } from '../src/delivery.ts';

const req = request.parse(json(join(root, 'examples/request.json')));
const src = { id: 'S1', ...extract(req.text!) };
const plan = editorial.parse(json(join(root, 'examples/plan.json')));
test('微信同页 HTML 仅提取文章区，保留分段和来源', async () => {
  const url = 'https://mp.weixin.qq.com/s/test';
  const sentence = '这一段介绍火箭两级先后返回地面的完整过程。'.repeat(4);
  const html = `<meta property="og:url" content="${url}">
    <h1 id="activity-name">火箭回收</h1><span id="js_name">科技观察</span>
    <section id="js_content" style="visibility: hidden; opacity: 0;">
      <p>${sentence}<span>结论</span><br>第二行</p><section>尾声</section>
      <script>throw Error()</script><p hidden>按钮</p>
    </section><p>更多内容</p>`;
  const data = await loadArticle({ url }, html);
  assert.equal(data.method, 'wechat-saved-html');
  assert.equal(data.title, '火箭回收');
  assert.equal(data.publisher, '科技观察');
  assert.deepEqual(
    data.paragraphs.map((p) => p.text),
    [sentence + '结论', '第二行', '尾声'],
  );
  assert.equal(extract(html, url, true).digest, data.digest);
  await assert.rejects(loadArticle({ url: url + '2' }, html), /SOURCE_INCOMPLETE/);
  await assert.rejects(
    loadArticle({ url }, html.replace(sentence, '请完成验证' + sentence)),
    /SOURCE_INCOMPLETE/,
  );
  await assert.rejects(loadArticle({ url }, '<p>' + sentence + '</p>'), /SOURCE_INCOMPLETE/);
  await assert.rejects(loadArticle({ url: 'https://example.org' }, html), /仅支持/);
});
test('拒绝内网、凭据、非标准端口及路径逃逸', () => {
  for (const a of [
    '::1',
    '::ffff:127.0.0.1',
    '127.1.0.1',
    '10.2.3.4',
    'fc00::b',
    '169.254.169.254',
    '0.0.0.0',
    '192.168.2.1',
    '100.64.0.1',
  ])
    assert.throws(() => publicAddress(a));
  for (const url of [
    'https://localhost/',
    'https://2130706433/',
    'http://[::1]',
    'file:///tmp/a',
    'https://example.org:8090',
    'https://example.org/?token=example',
    'https://user@example.org/',
  ])
    assert.throws(() => publicURL(url));
  assert.equal(publicURL('https://example.org/news#a').href, 'https://example.org/news');
  assert.throws(() => safe('../job'));
});
test('提取中英文正文，过滤脚本、导航和推荐区', () => {
  const title = '专题报道中的两个观测结果';
  const p = '研究团队持续观察了天体的遮挡现象，比较撞击前后同一种亮度变化。';
  const text = extract(
    `<title>${title}</title><nav>忽略导航</nav><article><script>throw Error()</script><p>${p.repeat(4)}</p><p>Follow-up measurements.</p><h2>相关推荐</h2><p>忽略广告</p></article>`,
    'https://example.org',
    true,
  );
  assert.equal(text.paragraphs.length, 2);
  assert.equal(text.paragraphs[0].text, p.repeat(4));
  assert.match(text.paragraphs[1].text, /Follow-up/);
});
test('空页、登录墙和残缺正文不能放行', () => {
  for (const s of [
    '',
    '登录后继续阅读'.repeat(20),
    'Too short',
    'Please sign in to read'.repeat(10),
  ])
    assert.throws(() => extract(s, 'https://example.org'));
});
test('策划可映射全部来源，按平台选择目标', () => {
  assert.doesNotThrow(() => validate(req, src, plan));
  assert.equal(requestedTargets(req).length, 8);
  assert.deepEqual(requestedTargets({ ...req, platforms: ['bilibili'] }), [
    'Landscape',
    'Cover-16x9-A',
    'Cover-16x9-B',
  ]);
});
test('校验首句、主张、引用、单位、数值、平台文案和定稿', () => {
  for (const mutate of [
    (p: typeof plan) => (p.hooks[0].text = '改写开头'),
    (p: typeof plan) => (p.lines[0].claimIds = ['NO']),
    (p: typeof plan) => (p.claims[0].refs = ['S1:P99']),
    (p: typeof plan) => (p.lines[15].unit = ''),
    (p: typeof plan) => (p.lines[0].text += '多出789次'),
    (p: typeof plan) => (p.posts[0].titles[0] = '多出2028次'),
    (p: typeof plan) => p.posts.pop(),
  ]) {
    const p = structuredClone(plan);
    mutate(p);
    assert.throws(() => validate(req, src, p));
  }
  assert.throws(() => validate({ ...req, mode: 'verbatim' }, src, plan), /锁定/);
});
test('源码属性往返、转义和三方合并', () => {
  const b = defaults(plan),
    u = structuredClone(b),
    g = structuredClone(b);
  u.Portrait.offsetY = -46;
  u.Portrait.title = '文本 <> " { } 换行\n';
  g.Landscape.title = '新版标题';
  assert.deepEqual(savedProps(rootCode(u, 450)), u);
  const merged = merge(b, u, g);
  assert.equal(merged.Portrait.offsetY, -46);
  assert.equal(merged.Landscape.title, '新版标题');
  assert.equal(merged.Landscape.offsetY, 0);
  g.Portrait.title = '冲突';
  assert.throws(() => merge(b, u, g), /EDIT_CONFLICT/);
});
test('主题校验与只读定稿不会自动改词', () => {
  const p = structuredClone(plan);
  const source = {
    ...src,
    paragraphs: p.lines.map((l) => ({
      id: l.id.replace('L', 'P').replace('P0', 'P'),
      text: l.text,
    })),
  };
  validate({ ...req, mode: 'verbatim' }, source, p);
  assert.ok(p.lines.every((x) => x.locked));
});
