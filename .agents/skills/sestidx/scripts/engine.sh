#!/bin/bash
# Resolve the original skill even when installed through a directory symlink.
set -euo pipefail
umask 077
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
skill=$(cd -P "$(dirname "$0")/.." && pwd -P)
bundle="$skill/scripts/engine.zip"
if [[ -f "$bundle" ]]; then
  root=${SESTIDX_HOME:-"$HOME/.local/share/sestidx"}
  [[ "$root" == /* ]] || { echo 'SESTIDX_HOME 需要绝对路径' >&2; exit 1; }
  if [[ ! -e "$root" || ${1:-} == update ]]; then
    case "${1:-}" in
      install|init|update) ;;
      *) echo '请先在此 Skill 运行 bash scripts/engine.sh install --standard' >&2; exit 1 ;;
    esac
    (cd "$skill/scripts" && shasum -a 256 -c engine.sha256 >&2)
    mkdir -p "$(dirname "$root")"
    stage=$(mktemp -d "$root.stage.XXXXXXXX")
    trap 'if [[ -d "$stage" ]]; then rm -rf "$stage"; fi' EXIT
    unzip -q "$bundle" -d "$stage"
    if [[ $1 == update ]]; then
      node "$stage/scripts/upgrade.mjs" "$root" "${@:2}"
      exit
    fi
    [[ ! -e "$root" && ! -L "$root" ]] || { echo '目标已存在' >&2; exit 1; }
    mv "$stage" "$root"
  fi
  [[ -f "$root/engine-manifest.json" ]] || { echo '目标不是独立安装，请另设 SESTIDX_HOME' >&2; exit 1; }
else
  root=$(cd "$skill/../../.." && pwd -P)
fi
cd "$root"
case "${1:-}" in
  root) pwd -P ;;
  install|init|repair)
    shift
    [[ $# -le 1 ]] || exit 2
    exec bash Install.command "${1:---standard}" ;;
  check) exec bash Install.command --check ;;
  *) exec node scripts/sestidx.mjs "$@" ;;
esac
