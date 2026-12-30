"""Opt a single trusted project into meeting tools. Leave other settings intact."""
import argparse
import json
from pathlib import Path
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
    # Never append a permanent, untracked MCP entry from the legacy CLI.
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    import setup_project
    setup_project.configure('session-install',project)


if __name__=='__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('project',type=Path)
    options = parser.parse_args()
    try:
        enable(options.project)
    except (ValueError,OSError) as error:
        sys.exit(str(error))
    print('本项目已配置霓虹工作室。请在受信任的项目中新开 Codex 对话。')
