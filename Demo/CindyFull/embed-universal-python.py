"""Embed the two pinned CPython builds into a standalone macOS release candidate."""
import argparse
import json
import os
from pathlib import Path
import runpy
import subprocess
import tempfile

source = Path(__file__).resolve().parent
runtime = runpy.run_path(str(source / 'embed-python.py'))
root = runtime['ROOT']
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--app', required=True, type=Path)
parser.add_argument('--offline', action='store_true')
args = parser.parse_args()
app = args.app.resolve()
resources = (app / 'Contents/Resources').resolve()
if app.suffix != '.app' or not app.is_relative_to(root / '.build') or not resources.is_relative_to(app):
    raise RuntimeError('Expected a candidate under .build')
target = resources / 'Python'
if target.exists() or target.is_symlink():
    raise RuntimeError('Use a fresh standalone candidate')
locks = [runtime['LOCK'], json.loads((source / 'python-runtime-x86_64.json').read_text())]
if len({(x['pythonVersion'], x['release']) for x in locks}) != 1:
    raise RuntimeError('Python releases differ')
with tempfile.TemporaryDirectory(dir=resources) as tmp:
    builds = {}
    natives = {}
    for lock in locks:
        arch = lock['architecture']
        path = Path(tmp) / arch
        path.mkdir()
        archive = runtime['fetch_archive'](root / '.build/cindy-python-cache', args.offline, lock)
        commit = runtime['prepare'](archive, path)
        natives[arch] = runtime['sign_native_files'](path, arch)
        builds[arch] = path
    arm, intel = builds['arm64'], builds['x86_64']
    files = lambda p: {f.relative_to(p) for f in p.rglob('*') if f.is_file()}
    if files(arm) != files(intel) or natives['arm64'] != natives['x86_64']:
        raise RuntimeError('Runtime layouts differ')
    for rel in files(arm):
        left, right = arm / rel, intel / rel
        if rel.as_posix() in natives['arm64']:
            merged = Path(tmp) / 'universal'
            subprocess.run(['lipo', '-create', left, right, '-output', merged], check=True)
            merged.chmod(left.stat().st_mode & 0o777)
            os.replace(merged, left)
            subprocess.run(['codesign', '--verify', '--strict', '--all-architectures', left], check=True)
        elif rel.name == '_sysconfigdata__darwin_darwin.py':
            for arch, tree in builds.items():
                (tree / rel).rename(left.with_name('_neon_config_' + arch + '.py'))
            left.write_text('import os\nif os.uname().machine == "arm64":\n    from _neon_config_arm64 import build_time_vars\nelse:\n    from _neon_config_x86_64 import build_time_vars\n')
        elif left.read_bytes() != right.read_bytes():
            raise RuntimeError('Unexpected platform-specific resource: ' + str(rel))
    probes = {a: runtime['verify_runtime'](arm, a) for a in builds}
    os.replace(arm, target)
manifest = dict(archives=locks, sourceCommit=commit, architecture='universal2',
                pythonVersion=locks[0]['pythonVersion'], nativeFiles=natives['arm64'],
                usesSystemPython=False, downloadedAtRuntime=False, probes=probes)
(resources / 'python-runtime.json').write_text(json.dumps(manifest, indent=2) + '\n')
(resources / 'BundledPython.required').write_text('Use only the private runtime.\n')
print(json.dumps(probes))
