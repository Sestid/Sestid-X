// Only the static dependency graph of the exported Movie and Cover is distributable.
// This is a publication check, not a sandbox for executing third-party programs.
import ts from 'typescript';
import { posix } from 'node:path';

export type Animation = Record<string, string>;
const libraries = new Set(['react', 'remotion', '@remotion/media', '@remotion/zod-types', 'zod']);
const forbidden = new Set([
  'window',
  'document',
  'location',
  'navigator',
  'globalThis',
  'global',
  'process',
  'require',
  'module',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'Worker',
  'SharedWorker',
  'Function',
  'eval',
  'dangerouslySetInnerHTML',
  'innerHTML',
  '__dirname',
  '__filename',
  'setTimeout',
  'setInterval',
  'requestAnimationFrame',
  'Date',
  'constructor',
  '__proto__',
]);

function modulePath(name: string) {
  if (
    !/^(?:[A-Za-z][\w-]*\/)*[A-Za-z][\w-]*\.tsx?$/.test(name) ||
    /(?:^|\/)(?:node_modules|Root|private|secrets?|credentials?|profile|config|env)(?:[./]|$)/i.test(
      name,
    ) ||
    name === 'index.ts' ||
    name === 'index.tsx'
  )
    throw Error('动画引用了非公开模块，请检查导入路径。');
  return name;
}

function inspect(name: string, code: string, resolve: (spec: string) => void) {
  const fail = (reason: string): never => {
    throw Error('动画 ' + name + ' ' + reason + '，已停止发布。');
  };
  if (typeof code !== 'string' || !code.trim() || code.length > 512 * 1024) fail('源码为空或过大');
  const file = ts.createSourceFile(name, code, ts.ScriptTarget.Latest, true);
  if (
    file.referencedFiles.length ||
    file.typeReferenceDirectives.length ||
    file.libReferenceDirectives.length
  )
    fail('不支持外部引用指令');
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier;
      if (spec) {
        if (!ts.isStringLiteral(spec)) return fail('仅支持静态导入');
        if (!libraries.has(spec.text)) resolve(spec.text);
      }
    }
    if (
      ts.isImportEqualsDeclaration(node) ||
      ts.isImportTypeNode(node) ||
      ts.isMetaProperty(node) ||
      node.kind === ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(node) && forbidden.has(node.text))
    )
      fail('包含非绘图接口或动态加载');
    if (ts.isJsxAttribute(node) && /^on[A-Z]/.test(node.name.getText(file))) fail('不支持事件回调');
    if (
      (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
      /^(?:script|iframe|object|embed|form|link|base|meta|foreignObject)$/.test(
        node.tagName.getText(file),
      )
    )
      fail('包含不允许的页面元素');
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'staticFile'
    ) {
      const arg = node.arguments[0];
      const expr = arg?.getText(file).replace(/\s/g, '').replaceAll('"', "'");
      const valid =
        arg &&
        ts.isStringLiteral(arg) &&
        /^(?:mix\.wav|sound\/effects\.wav|brand\/(?:logo\.png|end-(?:16x9|9x16)\.mp4))$/.test(
          arg.text,
        );
      if (
        !valid &&
        ![
          "'sound/'+mix.musicTrack+'.mp3'",
          "width>height?'brand/end-16x9.mp4':'brand/end-9x16.mp4'",
          "width>height?'brand/signoff-16x9.mp4':'brand/signoff-9x16.mp4'",
          "'article/'+a.id+(a.kind==='image'?'.jpg':'.mp4')",
        ].includes(expr)
      )
        fail('引用了未纳入发布清单的静态资源');
    }
    if (ts.isStringLiteralLike(node)) {
      checkText(node.text);
      if (
        /(?:https?:\/\/|javascript:|data:|^\/\/)/i.test(node.text) &&
        node.text !== 'http://www.w3.org/2000/svg'
      )
        fail('包含外部资源地址');
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  checkText(code);
}

// Input is supplied by the frozen revision verifier or the hashed Pages manifest.
// Reject unresolved dependencies rather than pulling a substitute from the build host.
export function collectAnimation(load: (name: string) => string | undefined) {
  const sources: Animation = {};
  function visit(name: string, code?: string) {
    modulePath(name);
    if (Object.hasOwn(sources, name)) return;
    const text = code ?? load(name);
    if (!text) throw Error('缺少动画模块 ' + name + '，请先导出完整版本。');
    if (Object.keys(sources).length >= 64) throw Error('动画依赖数量超过限制。');
    sources[name] = text;
    inspect(name, text, (spec) => {
      if (!/^\.{1,2}\//.test(spec)) throw Error('动画需要尚未支持的外部依赖，请先检查 ' + name);
      const target = posix.join(posix.dirname(name), spec);
      if (target === 'film.json') return;
      // Resolve the same unambiguous, extensionless TS imports as Remotion Studio.
      const paths = [
        target + '.ts',
        target + '.tsx',
        target + '/index.ts',
        target + '/index.tsx',
      ].map(modulePath);
      for (const path of paths) {
        if (Object.hasOwn(sources, path)) return;
        const raw = load(path);
        if (raw !== undefined) return visit(path, raw);
      }
      throw Error('动画依赖缺失或格式不支持，请检查 ' + name);
    });
  }
  visit('Film.tsx');
  return sources;
}

export function validateAnimation(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('缺少动画工程。');
  const raw = value as Animation;
  const result = collectAnimation((name) => (Object.hasOwn(raw, name) ? raw[name] : undefined));
  if (Object.keys(result).length !== Object.keys(raw).length) throw Error('动画清单含未引用模块。');
  return result;
}

export function checkText(value: unknown) {
  if (typeof value !== 'string') return '';
  if (
    /(?:file:\/\/|\/(?:Users|home|private|var|tmp|Volumes|opt|root)\/|[A-Za-z]:[\\/]|\.local[\\/]|(?:projects|work|revisions|voices)\/|clone:|\b(?:github_pat_|gh[pousr]_|sk-)[\w-]{12,}|-----BEGIN .*PRIVATE KEY|(?:api[_-]?key|token|password|secret|authorization)\s*[:=]|https?:\/\/\S+\?\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b1[3-9]\d{9}\b|\0)/i.test(
      value,
    )
  )
    throw Error('公开文案中发现疑似隐私、凭据或本地路径，请先检查标题、字幕和发布文案。');
  return value;
}
