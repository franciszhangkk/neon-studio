"""Local Codex availability; the legacy invitation executor is retired."""
import os
from pathlib import Path


def executable():
    home = Path.home()
    for path in (Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),
                 Path('/Applications/Codex.app/Contents/Resources/codex'),
                 Path('/opt/homebrew/bin/codex'), Path('/usr/local/bin/codex'),
                 home/'.local/bin/codex',home/'.npm-global/bin/codex'):
        if path.is_file() and os.access(path,os.X_OK):
            return str(path)


def ask(prompt, timeout=90):
    raise RuntimeError('旧 Codex 邀请入口已停用；请通过运行中的工作室项目协作发起。')
