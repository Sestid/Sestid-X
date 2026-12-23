#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null || [[ ! -d node_modules/remotion ]]; then
  echo '请先完成 Install.command 安装。'
  exit 1
fi
node src/cli.ts dashboard
open -a 'Google Chrome' "$PWD/projects/index.html" || open "$PWD/projects/index.html"
