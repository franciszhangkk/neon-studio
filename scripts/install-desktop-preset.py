"""Add the opt-in Neon preset to Harness Desktop, keeping existing settings intact."""
import os
import re
import tempfile
from pathlib import Path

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
    if begin in original or end in original:
        if original.count(begin) != 1 or original.count(end) != 1 or original.index(begin) > original.index(end):
            raise ValueError('发现不完整的预设，已保留原配置。')
        original = original[:original.index(begin)] + original[original.index(end)+len(end):].lstrip('\n')
    # Desktop may have saved a custom copy of this preset. Never overwrite it.
    if re.search(r'''\bid:\s*["']?preset-neon\b''', original):
        raise ValueError('已有自定义霓虹预设，已保留原配置。')
    if any(line and not line.startswith(('#', ' ', '- ')) for line in original.splitlines()):
        raise ValueError('配置不是列表，已保留原配置。')
    path = os.path.relpath(plugin, profile)
    local = template.replace("'./studio/deepseek_host.mjs'", repr(path))
    return original.rstrip() + '\n' + begin + '\n' + local.rstrip() + '\n' + end + '\n'


def main():
    if not plugin.is_file() or not patch.is_file() or patch.resolve()!=patch:
        raise SystemExit('请先安装工作室会议工具并启动官方桌面版。')
    old = patch.read_text()
    new = compose(old, (base/'neon.patch.yml').read_text())
    if new == old:
        print('桌面预设已就绪')
        return
    with tempfile.NamedTemporaryFile('w',dir=profile,delete=False) as f:
        tmp = Path(f.name)
        f.write(new)
    try:
        if patch.read_text()!=old:
            raise SystemExit('设置刚刚更新，请重新运行。')
        backup = profile/'cordis.patch.before-neon.yml.bak'
        if not backup.exists():
            with backup.open('xb') as stream:
                os.fchmod(stream.fileno(),0o600)
                stream.write(old.encode())
        os.replace(tmp,patch)
        print('已加入独立的霓虹工作室桌面预设')
    finally:
        tmp.unlink(missing_ok=True)


if __name__=='__main__':
    main()
