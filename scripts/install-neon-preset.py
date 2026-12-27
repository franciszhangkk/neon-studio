"""Install a separate preset alongside the user's unmodified Web profile."""
from pathlib import Path
import os, shutil

base=Path.home()/'.local/share/neon-dsh'
source=Path(__file__).resolve().parents[1]/'Demo/Discussion'
target=base/'studio'
target.mkdir(exist_ok=True,mode=0o700)
for name in ['deepseek_host.mjs','deepseek_host.py','collaboration_client.py','collaboration_context.py','collaboration_policy.py','project_registry.py','handoffs.py','discuss.py','setup_project.py','gemini.py','codex_guest.py','deepseek.cjs','replies.py']:
    shutil.copyfile(source/name,target/(name+'.new'))
    os.replace(target/(name+'.new'),target/name)
template=(base/'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml').read_text()
assert template.count('id: preset-standard')==1 and '        id: standard\n' in template
text=template[template.index('- insert:'):].replace('id: preset-standard','id: preset-neon',1)
text=text.replace('        id: standard\n','        id: neon\n        name: 霓虹工作室\n        description: 标准工具与由运行中的工作室按项目授权的员工会议\n',1).replace('order: 1\n','order: 10\n',1)
text=text.rstrip()+"""
          - id: neon-studio
            name: './studio/deepseek_host.mjs'
"""
(base/'neon.new').write_text(text)
os.replace(base/'neon.new',base/'neon.patch.yml')
