"""Opt a single trusted project into meeting tools. Leave other settings intact."""
import argparse
import fcntl
import json
import os
from pathlib import Path
import re
import sys


def settings(project):
    script = Path(__file__).resolve().with_name('discuss.py')
    args = ['-I','-B',str(script),'--project',str(project),'serve']
    command = sys.executable
    if not isinstance(command,str) or not command or '\x00' in command or not Path(command).is_absolute():
        raise ValueError('无法确定当前 Python 运行环境，请重新打开工作室。')
    return ('[mcp_servers.neon_studio]\ncommand = '+json.dumps(command,ensure_ascii=False)+'\n'
            'args = '+json.dumps(args,ensure_ascii=False)+'\ntool_timeout_sec = 110\n')


def enable(project):
    project = project.resolve(strict=True)
    folder = project/'.codex'
    if not project.is_dir() or folder.is_symlink() or project in (Path.home(),Path('/')):
        raise ValueError('请指定单独的项目目录。')
    folder.mkdir(mode=0o700,exist_ok=True)
    path = folder/'config.toml'
    content = settings(project)
    fd = os.open(path,os.O_RDWR | os.O_APPEND | os.O_NOFOLLOW | os.O_CREAT,0o600)
    with os.fdopen(fd,'a+',encoding='utf-8') as file:
        fcntl.flock(file,fcntl.LOCK_EX)
        file.seek(0)
        old = file.read()
        if content in old:
            return
        if 'neon_studio' in old or re.search(r'^\s*mcp_servers\s*=',old,re.M):
            raise ValueError('项目已有同名或内联配置，未更改。')
        file.write(('\n' if old else '') + content)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    options = parser.parse_args()
    try:
        enable(options.project)
    except (ValueError,OSError) as error:
        sys.exit(str(error))
    print('本项目已配置霓虹工作室。请在受信任的项目中新开 Codex 对话。')
