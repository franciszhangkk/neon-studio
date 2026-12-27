"""Probe the mounted DMG without launching any model or modifying project data."""
import json
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

resources = Path(sys.argv[1]).resolve() / 'Contents/Resources'
runtime = resources / 'Python'
probe = runpy.run_path(str(Path(__file__).with_name('embed-python.py')))['verify_runtime']
manifest = json.loads((resources / 'python-runtime.json').read_text())
assert (resources / 'BundledPython.required').exists()
for path in [resources.parent / 'MacOS/Studio', *(runtime / f for f in manifest['nativeFiles'])]:
    assert set(subprocess.check_output(['lipo', '-archs', path], text=True).split()) == {'arm64', 'x86_64'}
    subprocess.run(['codesign', '--verify', '--strict', '--all-architectures', path], check=True)
for arch in ('arm64', 'x86_64'):
    print(arch, probe(runtime, arch))
    with tempfile.TemporaryDirectory(prefix='Neon DMG ') as home:
        env = dict(HOME=str(Path(home).resolve()), PATH='/nonexistent', PYTHONHOME='/invalid', PYTHONPATH='/invalid')
        command = ['/usr/bin/arch', '-' + arch, runtime / 'bin/python3', '-I', '-B']
        discussion = resources / 'Discussion'
        listing = subprocess.check_output(command + [discussion / 'setup_project.py', 'list'], env=env)
        assert json.loads(listing)['projects'] == []
        subprocess.run(command + ['-c', """
import pathlib,sys,tomllib
sys.path.insert(0,sys.argv[1])
import setup_project
changes=setup_project.edits(pathlib.Path.home()/'unused','a'*32)
assert tomllib.loads(changes['.codex/config.toml']['output'])['mcp_servers']['neon_studio']['command']==sys.executable
assert changes['.agents/mcp_config.json']['entry']['command']==sys.executable
""", discussion], env=env, check=True)
print('PASS universal runtime, signatures, isolated project list and connector paths')
