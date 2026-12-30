"""Build a relocatable full-app preview from the production candidate.

No installation, publication, user data, or installed plugin files are touched.
"""
import argparse
import hashlib
import json
import plistlib
import shutil
import stat
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[2]
SOURCE = Path(__file__).resolve().parent
VERSION = '1.8.15'
parser = argparse.ArgumentParser()
parser.add_argument('--app', type=Path, default=ROOT / '.build/StudioPluginCandidate.app')
parser.add_argument('--output', type=Path, default=ROOT / '发布包/Cindy完整插件验证版' / VERSION)
args = parser.parse_args()
app = args.app.resolve()
info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
assert info['CFBundleShortVersionString'] == VERSION, 'Rebuild the native app for this plugin version'
for group in ('Web', 'Discussion', 'Music'):
    for bundled in (app / 'Contents/Resources' / group).iterdir():
        source = ROOT / 'Demo' / group / bundled.name
        if bundled.is_file() and source.is_file():
            assert bundled.read_bytes() == source.read_bytes(), f'Rebuild candidate after changing {source}'
subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
music = {p.name:p.read_bytes() for p in (ROOT / 'Demo/Music').glob('*.m4a')}
assert len(music) == 10 and music == {p.name:p.read_bytes() for p in (app / 'Contents/Resources/Music').glob('*.m4a')}
executable = app / 'Contents/MacOS/Studio'
archs = subprocess.check_output(['lipo', '-archs', str(executable)], text=True).strip()
assert archs in ('arm64', 'x86_64'), 'Build one architecture per local preview'
arch = 'arm64' if archs == 'arm64' else 'x64'
runtime_manifest = app / 'Contents/Resources/python-runtime.json'
python_runtime = json.loads(runtime_manifest.read_text())
assert (app / 'Contents/Resources/BundledPython.required').is_file()
assert (app / 'Contents/Resources/Python/bin/python3').is_file()
stage = ROOT / f'.build/CindyFull-source-{VERSION}'
if stage.exists():
    shutil.rmtree(stage)
stage.mkdir(parents=True)
(stage / 'native').mkdir()
shutil.copytree(app, stage / 'native/NeonStudio.app')
with ZipFile(ROOT / 'Demo/CindyBridge/NeonStudio.cindy') as bridge:
    manifest = json.loads(bridge.read('ghost.json'))
    main = bridge.read('main.js')
(stage / 'assets').mkdir()
shutil.copyfile(SOURCE / 'assets/icon.png', stage / 'assets/icon.png')
manifest.update(version=VERSION, icon='assets/icon.png', minCindyVersion='0.1.200',
    releaseNotes='修复了一些 Bug，优化了 Codex 连接。工作音乐新增两张专辑《霓虹夜班》和《像素假日》，共 10 首纯器乐，含 7 首新曲和 3 首重制曲。未拥有的曲目可试听 12 秒，集齐第一张专辑后即可用积分兑换第二张专辑的曲目。手动交接时，选定主对话后也能复制领取指令。',
    description='把 Mac 桌面变成一间像素办公室。点开工位，看看 Cindy、Codex、DeepSeek 和 Antigravity 谁在忙、谁在等你确认，还能让他们一起开会、交接任务。收工后，带大家上楼泡温泉、撸猫。支持简体中文和英文。仅适用于搭载 Apple 芯片且运行 macOS 14 或更高版本的 Mac。',
    mainView=dict(title='霓虹工作室', icon='globe', html='launcher.html'),
    node=dict(entry='node/worker.cjs', protocol='json-rpc-stdio', lifecycle='resident'))
(stage / 'ghost.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
(stage / 'main.js').write_bytes(main + b'\n' + (SOURCE / 'launcher.js').read_bytes())
(stage / 'node').mkdir()
for name in ('worker.cjs', 'manager.cjs'):
    shutil.copy2(SOURCE / 'node' / name, stage / 'node' / name)
for name in ('launcher.html', 'launcher.css', 'launcher-ui.js'):
    shutil.copy2(SOURCE / name, stage / name)
(stage / 'runtime.json').write_text(json.dumps(dict(arch=arch, macOS='14.0', appVersion=VERSION, pythonBundled=True)) + '\n')
if arch != 'arm64':
    ui = stage / 'launcher-ui.js'
    ui.write_text(ui.read_text().replace('Apple silicon', 'Intel').replace('Apple 芯片', 'Intel 芯片'))
files = sorted(p for p in stage.rglob('*') if p.is_file())
assert not any(p.is_symlink() for p in stage.rglob('*')), 'Symlinks require explicit packaging review'
assert len(files) <= 2048
assert sum(p.stat().st_size for p in files) <= 256 * 1024 * 1024
assert executable.stat().st_mode & stat.S_IXUSR
args.output.mkdir(parents=True, exist_ok=True)
package = args.output / f'NeonStudio-Full-{VERSION}-macos-{arch}.cindy'
with ZipFile(package, 'w', compression=ZIP_DEFLATED) as archive:
    for file in files:
        info = ZipInfo(file.relative_to(stage).as_posix(), (2026, 1, 1, 0, 0, 0))
        info.create_system = 3
        info.external_attr = (stat.S_IFREG | (file.stat().st_mode & 0o777)) << 16
        archive.writestr(info, file.read_bytes(), compress_type=ZIP_DEFLATED)
assert package.stat().st_size <= 128 * 1024 * 1024
with ZipFile(package) as archive:
    assert archive.testzip() is None
    assert len(archive.namelist()) == len(files)
    for file in files:
        name = file.relative_to(stage).as_posix()
        assert archive.read(name) == file.read_bytes(), name
    assert archive.getinfo('native/NeonStudio.app/Contents/MacOS/Studio').external_attr >> 16 & 0o111
report = dict(package=package.name, sha256=hashlib.sha256(package.read_bytes()).hexdigest(),
              bytes=package.stat().st_size, files=len(files), architecture=arch,
              cindyVersion='0.1.200', candidateVersion=VERSION,
              sourceCommit=subprocess.check_output(['git','rev-parse','HEAD'], cwd=ROOT, text=True).strip(),
              sourceWorkingTree='Includes current uncommitted project sources; not a clean commit build',
              unpackedBytes=sum(p.stat().st_size for p in files), pythonRuntime=python_runtime,
              nativeExecutableSha256=hashlib.sha256(executable.read_bytes()).hexdigest(),
              checks=['native codesign verification', 'archive CRC', 'all file contents', 'executable modes', 'package limits'],
              hostInstallVerified=False, marketplacePublished=False)
(args.output / 'package-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
shutil.copy2(SOURCE / 'README.md', args.output / '安装说明.md')
shutil.copy2(SOURCE / 'PYTHON-RUNTIME.md', args.output / 'PYTHON-RUNTIME.md')
print(json.dumps(report, ensure_ascii=False, indent=2))
