"""Add the opt-in Neon preset to Harness Desktop, keeping existing settings intact."""
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'Demo/Discussion'))
import setup_project as setup

home = Path.home()
base = home / '.local/share/neon-dsh'
profile = home / '.dsh/profiles/desktop'
patch = profile / 'cordis.patch.yml'
plugin = base / 'studio/deepseek_host.mjs'
begin = '# neon-studio:desktop-begin'
end = '# neon-studio:desktop-end'


def compose(original, template):
    if template.count("name: './studio/deepseek_host.mjs'") != 1 or template.count('id: preset-neon') != 1:
        raise ValueError('请先生成霓虹工作室预设。')
    path = os.path.relpath(plugin, profile)
    local = template.replace("'./studio/deepseek_host.mjs'", repr(path)).replace('\r\n', '\n')
    block = begin + '\n' + local.rstrip() + '\n' + end
    outside = original
    if begin in original or end in original:
        if original.count(begin) != 1 or original.count(end) != 1:
            raise ValueError('发现不完整的预设，已保留原配置。')
        start, stop = original.index(begin), original.index(end) + len(end)
        prior = original[start:stop]
        # Comments alone do not establish ownership. Replace only the exact
        # installer output, in place, preserving even blank lines around it.
        old_title = '标准工具与仅在已启用项目可用的员工会议'
        new_title = '标准工具与由运行中的工作室按项目授权的员工会议'
        legacy = block.replace(new_title, old_title, 1)
        if ((start and original[start - 1] != '\n')
                or (original[stop:] and not original[stop:].startswith(('\n', '\r\n')))
                or prior.replace('\r\n', '\n') not in (block, legacy)):
            raise ValueError('预设已被编辑，已保留原配置。')
        outside = original[:start] + original[stop:]
        if prior.replace('\r\n', '\n') != block:
            prior = prior.replace(old_title, new_title, 1)
        result = original[:start] + prior + original[stop:]
    else:
        newline = '\r\n' if '\r\n' in original else '\n'
        separator = '' if not original or original.endswith('\n') else newline
        result = original + separator + block.replace('\n', newline) + newline
    if re.search(r'''\bid:\s*["']?preset-neon\b''', outside):
        raise ValueError('已有自定义霓虹预设，已保留原配置。')
    if any(line and not line.startswith(('#', ' ', '- ')) for line in outside.splitlines()):
        raise ValueError('配置不是列表，已保留原配置。')
    return result


def main():
    old = setup.contents(patch)
    template = setup.contents(base / 'neon.patch.yml')
    if old is None or not template or not setup.contents(plugin):
        raise ValueError('请先安装工作室会议工具并启动官方桌面版。')
    new = compose(old, template)
    if new == old:
        print('桌面预设已就绪')
        return
    backup = profile / 'cordis.patch.before-neon.yml.bak'
    if setup.contents(backup) is None:
        setup.replace_rule(backup, None, old)
    setup.replace_rule(patch, old, new)
    print('已加入独立的霓虹工作室桌面预设')


if __name__ == '__main__':
    try:
        main()
    except ValueError as exc:
        sys.exit(str(exc))
    except (OSError, RuntimeError):
        sys.exit('无法安全更新桌面预设，请检查已有配置和文件权限。')
