#!/bin/zsh
# Keep older shortcuts pointing at the same login as the meeting room.
set -eu
cd "$(dirname "$0")"
if [[ -x ./Discussion/Gemini登录.command ]]; then
  exec ./Discussion/Gemini登录.command
fi
exec ./Gemini登录.command
