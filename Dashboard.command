#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
if ! command -v node >/dev/null || [[ ! -d node_modules/remotion ]]; then
  echo '请先完成 Install.command 安装。'
  exit 1
fi
node src/cli.ts dashboard
editor_pid=''
editor_ready() {
  curl --noproxy '*' --max-time 1 -fsS http://127.0.0.1:3698/health 2>/dev/null | grep -q '"app":"sestidx-editor"'
}
if ! editor_ready; then
  node src/editor.ts &
  editor_pid=$!
  for attempt in {1..50}; do
    if editor_ready || ! kill -0 "$editor_pid" 2>/dev/null; then break; fi
    sleep 0.2
  done
fi
if ! editor_ready; then
  echo '本机编辑器未启动。仍可查看总面板，请检查端口 3698 和安装依赖。'
  url="$PWD/projects/index.html"
else
  url='http://127.0.0.1:3698/?view=results'
fi
open -a 'Google Chrome' "$url" || open "$url"
if [[ -n "$editor_pid" ]]; then
  echo '保留此窗口即可编辑视频。按 Ctrl+C 停止本次启动的编辑器。'
  trap 'kill "$editor_pid" 2>/dev/null || true' INT TERM HUP EXIT
  wait "$editor_pid"
  trap - INT TERM HUP EXIT
fi
