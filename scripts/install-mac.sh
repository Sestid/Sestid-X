#!/bin/bash
# Avoid changing login files, global npm packages and the user's Codex settings.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
[[ $# -le 1 ]] || { echo "只接受一个安装模式" >&2; exit 2; }
mode=full
case "${1:-}" in
  --check) mode=check ;;
  --standard) mode=standard ;;
  --full) mode=full ;;
  --lite) mode=lite ;;
  "") ;;
  *) echo "Usage: bash Install.command [--check|--lite|--standard|--full]" >&2; exit 2 ;;
esac
fail(){ printf '安装中止 · %s\n' "$1" >&2; exit 1; }
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || fail '需要 Apple Silicon Mac。请停用终端的 Rosetta 模式。'
[[ -f package-lock.json && -f .agents/skills/sestidx/SKILL.md && -f src/cli.ts ]] || fail '请解压完整的发行包，保留 .agents 隐藏目录。'
node_ok(){ command -v node >/dev/null && command -v npm >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24 && process.arch==="arm64"?0:1)'; }
media_ok(){ command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; }
python_ok(){ command -v python3.12 >/dev/null && python3.12 -c 'import platform,sys;sys.exit(platform.machine()!="arm64")'; }
packages_ok(){
  [[ -x node_modules/.bin/remotion && -x node_modules/.bin/tsc ]] &&
    node -e 'const p=require("./package.json"); const fs=require("node:fs"); process.exitCode=Object.keys({...p.dependencies,...p.devDependencies}).some(name=>!fs.existsSync("node_modules/"+name+"/package.json"))?1:0'
}
if [[ $mode == check ]]; then
  node_ok || fail '缺少 Node.js 24 或 npm'
  media_ok || fail '缺少 FFmpeg 或 ffprobe'
  packages_ok && [[ -f assets/sound/catalog.json ]] || fail '请先运行 Install.command'
  exec node src/cli.ts doctor
fi
mkdir -p .local
mkdir .local/install.lock 2>/dev/null || fail '已有安装进程，请等待完成。异常退出后请先确认没有安装进程，再移走 .local/install.lock。'
trap 'rmdir .local/install.lock' EXIT
trap 'echo "安装未完成。查看上方出错步骤，修复后可重新运行 Install.command。" >&2' ERR
echo "Sestid X · macOS · $mode"
echo '1/5 检查本机工具'
if ! node_ok || ! media_ok || { [[ $mode != lite ]] && ! python_ok; }; then
  if ! command -v brew >/dev/null; then
    echo '缺少开发工具。可用 Homebrew 官方安装脚本补齐。系统可能要求管理员确认。'
    [[ -t 0 ]] || fail '请先从 https://brew.sh 安装 Homebrew 后重试。'
    read -r -p '下载并启动 Homebrew 官方安装程序？[y/N] ' answer
    [[ "$answer" == y || "$answer" == Y ]] || fail '已取消安装 Homebrew'
    curl --proto '=https' --proto-redir '=https' -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh -o .local/homebrew-install.sh
    /bin/bash .local/homebrew-install.sh
  fi
  node_ok || brew install node@24
  media_ok || brew install ffmpeg
  if [[ $mode != lite ]]; then python_ok || brew install python@3.12; fi
  hash -r
fi
node_ok && media_ok || fail '请检查 Node.js 24、npm、FFmpeg 和 ffprobe 是否在 PATH 内。'
echo '2/5 按锁文件安装依赖和渲染浏览器'
lock=$(shasum -a 256 package-lock.json | cut -d' ' -f1)
if ! packages_ok || [[ ! -f .local/npm.sha || $(cat .local/npm.sha) != "$lock" ]]; then
  npm ci --prefer-offline --no-fund --no-audit
  printf '%s\n' "$lock" >.local/npm.sha
fi
./node_modules/.bin/remotion browser ensure
echo '3/5 生成示例素材，保留已存在的目录'
node scripts/demo-assets.mjs
if [[ ! -e assets/sound/index.html ]]; then
  node --input-type=module -e "import {libraryPage} from './src/library.ts'; libraryPage('assets/sound')"
fi
node --input-type=module -e "import {brandAssets} from './src/brand.ts'; console.log('片尾帧数', brandAssets().frames)"
echo '4/5 配置本机配音'
if [[ $mode != lite ]]; then
  python_ok || fail '需要原生 Python 3.12'
  PYTHON=python3.12 npm run setup:qwen -- "$mode"
else
  echo '轻量模式跳过 Qwen 下载，需要已有本地音色或 macOS Tingting 试听。'
fi
echo '5/5 工程自检'
npm run check
node src/cli.ts doctor
echo "安装完成。请在已启用 sestidx 的 Agent 中打开以下文件夹，发一篇文章链接或输入“制作 15 秒样片”。"
pwd
