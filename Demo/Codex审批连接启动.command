#!/bin/zsh
set -eu
cd "$(dirname "$0")"
runtime="./Python/bin/python3"
if [[ -e ./BundledPython.required || -d ./Python ]]; then
  if [[ ! -x "$runtime" ]]; then
    print -u2 '工作室内置 Python 不完整，请重新安装插件。'
    exit 1
  fi
  exec "$runtime" -I -B Discussion/codex_desktop_relay.py --studio-launch-desktop
fi
exec /usr/bin/python3 -I -B Discussion/codex_desktop_relay.py --studio-launch-desktop
