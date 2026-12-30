"""Explicit install or repair of the separate Neon Harness preset."""
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Demo/Discussion'))
import preset_cleanup
import setup_project


def install(home):
    base = home / '.local/share/neon-dsh'
    template = (base / 'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml').read_text()
    if template.count('id: preset-standard') != 1 or '        id: standard\n' not in template:
        raise ValueError('无法识别标准预设。')
    text = template[template.index('- insert:'):].replace('id: preset-standard', 'id: preset-neon', 1)
    title = '标准工具与由运行中的工作室按项目授权的员工会议'
    text = text.replace('        id: standard\n',
                        '        id: neon\n        name: 霓虹工作室\n        description: '+title+'\n',1)
    text = text.replace('order: 1\n', 'order: 10\n', 1).rstrip()+"""
          - id: neon-studio
            name: './studio/deepseek_host.mjs'
"""
    settings = base / 'neon.patch.yml'
    old = setup_project.contents(settings)
    if old not in (None, text, text.replace(title, '标准工具与仅在已启用项目可用的员工会议', 1)):
        raise ValueError('预设配置已更改。')
    preset_cleanup.update(base / 'studio', installing=True)
    setup_project.replace_rule(settings, old, text)


if __name__ == '__main__':
    try:
        install(Path.home())
    except (OSError, RuntimeError, ValueError):
        sys.exit('无法安全安装霓虹工作室预设，请检查已有配置、文件权限及自定义内容。')
