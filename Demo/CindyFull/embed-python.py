"""Prepare a pinned private Python runtime in a build candidate, never the system.

Downloads happen only while building. The distributed App performs no runtime
installation or dependency download. Source archives are verified before use.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import subprocess
import tarfile
import tempfile
import urllib.request

SOURCE = Path(__file__).resolve().parent
ROOT = SOURCE.parents[1]
LOCK = json.loads((SOURCE / 'python-runtime.json').read_text())
TRIMMED = ['pip/site-packages', 'ensurepip', 'idlelib', 'tkinter/Tcl/Tk',
           'Python test packages', 'development headers/config/static libraries',
           'manual pages and command aliases']


def sha256(path):
    with path.open('rb') as stream:
        digest = hashlib.sha256()
        while block := stream.read(1024 * 1024):
            digest.update(block)
    return digest.hexdigest()


def fetch_archive(cache, offline, lock=LOCK):
    cache.mkdir(parents=True, exist_ok=True)
    target = cache / lock['archive']
    if not target.exists():
        if offline:
            raise RuntimeError('Pinned Python archive is not cached; build once with network access.')
        with tempfile.NamedTemporaryFile(dir=cache, suffix='.download', delete=False) as out:
            temporary = Path(out.name)
            try:
                with urllib.request.urlopen(lock['url'], timeout=60) as response:
                    count = 0
                    while block := response.read(1024 * 1024):
                        count += len(block)
                        if count > lock['downloadBytes']:
                            raise RuntimeError('Python archive exceeds its pinned size')
                        out.write(block)
                out.flush()
                out.close()
                if temporary.stat().st_size != lock['downloadBytes'] or sha256(temporary) != lock['sha256']:
                    raise RuntimeError('Python archive checksum or size does not match the pinned release')
                os.replace(temporary, target)
            finally:
                temporary.unlink(missing_ok=True)
    if target.is_symlink() or target.stat().st_size != lock['downloadBytes'] or sha256(target) != lock['sha256']:
        raise RuntimeError('Cached Python archive does not match the pinned release')
    return target


def destination(name):
    """Explicit runtime allowlist; do not unpack archive links or build tools."""
    parts = PurePosixPath(name).parts
    if not parts or parts[0] != 'python' or '..' in parts:
        raise RuntimeError('Unsafe Python archive member')
    relative = PurePosixPath(*parts[1:])
    if relative.as_posix() == 'bin/python3.13':
        return Path('bin/python3')
    if relative.as_posix() == 'lib/libpython3.13.dylib':
        return Path(*relative.parts)
    if relative.parts[:2] != ('lib', 'python3.13') or len(relative.parts) < 3:
        return None
    rest = relative.parts[2:]
    if rest[0] in ('site-packages', 'ensurepip', 'idlelib', 'tkinter', 'test'):
        return None
    if rest[0].startswith('config-') or '__pycache__' in rest or any(p in ('test', 'tests') for p in rest):
        return None
    if relative.suffix in ('.pyc', '.a') or rest[-1].startswith(('_tkinter.', '_xxtest', 'xxsubtype.')):
        return None
    return Path(*relative.parts)


def prepare(archive, target):
    written = set()
    with tarfile.open(archive, 'r:gz') as source:
        for member in source:
            output = destination(member.name)
            if output is None or member.isdir():
                continue
            if not member.isfile() or output in written:
                raise RuntimeError('Selected runtime member is not a unique regular file: ' + member.name)
            written.add(output)
            file = target / output
            file.parent.mkdir(parents=True, exist_ok=True)
            with source.extractfile(member) as src, file.open('wb') as dst:
                shutil.copyfileobj(src, dst)
            file.chmod(0o755 if output.as_posix() == 'bin/python3' else 0o644)
    licenses = SOURCE / 'python-licenses'
    license_sources = json.loads((licenses / 'sources.json').read_text())
    for item in license_sources['files']:
        path = licenses / item['name']
        if not path.is_file() or path.is_symlink() or sha256(path) != item['sha256']:
            raise RuntimeError('Python third-party license provenance mismatch: ' + item['name'])
    shutil.copytree(licenses, target / 'licenses')
    return license_sources['sourceCommit']


def sign_native_files(target, architecture=LOCK["architecture"]):
    native = []
    # Mach-O magic for native arm64. Reject fat/other binaries rather than
    # silently shipping an unexpected architecture from a changed lock file.
    for file in sorted(target.rglob('*')):
        if not file.is_file():
            continue
        with file.open('rb') as stream:
            magic = stream.read(4)
        if magic != b'\xcf\xfa\xed\xfe':
            continue
        arch = subprocess.check_output(['/usr/bin/lipo', '-archs', str(file)], text=True).strip()
        if arch != architecture:
            raise RuntimeError('Unexpected runtime architecture: ' + arch)
        libraries = subprocess.check_output(['/usr/bin/otool', '-L', str(file)], text=True).splitlines()[1:]
        for line in libraries:
            library = line.strip().split(' (', 1)[0]
            if not library.startswith(('/usr/lib/', '/System/Library/', '@loader_path/', '@executable_path/', '@rpath/')):
                raise RuntimeError('Python links to a nonportable library: ' + library)
        subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(file)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        subprocess.run(['/usr/bin/codesign', '--verify', '--strict', str(file)],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
        native.append(file.relative_to(target).as_posix())
    if 'bin/python3' not in native:
        raise RuntimeError('The private Python executable is missing')
    return native


def verify_runtime(target, arch=None):
    probe = r'''
import ctypes, json, os, pathlib, socket, sqlite3, ssl, subprocess, sys, tempfile
root = pathlib.Path(sys.executable).resolve().parent.parent
assert sys.version_info[:3] == (3, 13, 18)
assert pathlib.Path(sys.prefix).resolve() == root
assert sys.flags.isolated and sys.flags.dont_write_bytecode
assert not sys.flags.no_site
assert not any('site-packages' in p and not p.startswith(str(root)) for p in sys.path)
assert sqlite3.connect(':memory:').execute('select 2+3').fetchone()[0] == 5
assert ctypes.CDLL(None)
assert ssl.create_default_context().verify_mode == ssl.CERT_REQUIRED
pair = socket.socketpair(); pair[0].send(b'local'); assert pair[1].recv(5) == b'local'
for s in pair: s.close()
child = subprocess.run([sys.executable, '-I', '-B', '-c', 'print(2+3)'],
                       text=True, capture_output=True, check=True)
assert child.stdout.strip() == '5'
print(json.dumps({'version': sys.version.split()[0], 'isolated': True,
                  'prefixIsBundled': True, 'sqlite': sqlite3.sqlite_version,
                  'ssl': ssl.OPENSSL_VERSION, 'childPythonVerified': True}))
'''
    env = {'PATH': '/nonexistent', 'HOME': str(target.parent), 'TMPDIR': tempfile.gettempdir(),
           'PYTHONHOME': '/invalid-system-python', 'PYTHONPATH': '/invalid-user-python'}
    prefix = ['/usr/bin/arch', '-' + arch] if arch else []
    if arch:
        probe = 'import os, sysconfig; assert os.uname().machine == ' + repr(arch) + '; assert sysconfig.get_config_var("SOABI")\n' + probe
    run = subprocess.run(prefix + [str(target / 'bin/python3'), '-I', '-B', '-c', probe],
                         env=env, text=True, capture_output=True, timeout=30)
    if run.returncode:
        raise RuntimeError('Private Python probe failed: ' + run.stderr[-2500:])
    return json.loads(run.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--app', required=True, type=Path)
    parser.add_argument('--offline', action='store_true', help='Require the pinned archive in the build cache')
    args = parser.parse_args()
    app = args.app.resolve()
    if app.suffix != '.app' or not app.is_relative_to(ROOT / '.build'):
        raise RuntimeError('Only an App candidate below this project\'s .build directory may be prepared')
    app.mkdir(parents=True, exist_ok=True)
    resources = app / 'Contents/Resources'
    resources.mkdir(parents=True, exist_ok=True)
    target = resources / 'Python'
    if target.is_symlink():
        raise RuntimeError('Runtime output cannot be a symbolic link')
    archive = fetch_archive(ROOT / '.build/cindy-python-cache', args.offline)
    with tempfile.TemporaryDirectory(prefix='Python build ', dir=resources) as directory:
        staged = Path(directory) / 'Python'
        staged.mkdir()
        source_commit = prepare(archive, staged)
        native = sign_native_files(staged)
        probe = verify_runtime(staged)
        if any(p.is_symlink() for p in staged.rglob('*')):
            raise RuntimeError('Prepared runtime contains symbolic links')
        files = [p for p in staged.rglob('*') if p.is_file()]
        manifest = dict(LOCK, sourceCommit=source_commit, executable=LOCK['executable'],
                        runtimeBytes=sum(p.stat().st_size for p in files), runtimeFiles=len(files),
                        trimmed=TRIMMED, signing='ad-hoc; all native runtime files verified',
                        nativeFiles=native, probe=probe, downloadedAtRuntime=False,
                        usesSystemPython=False, licenses='Contents/Resources/Python/licenses')
        if target.exists():
            shutil.rmtree(target)
        os.replace(staged, target)
    verify_runtime(target)
    (resources / 'python-runtime.json').write_text(json.dumps(manifest, indent=2) + '\n')
    (resources / 'BundledPython.required').write_text('The plugin must use its private bundled Python runtime.\n')
    print(json.dumps({key: manifest[key] for key in ('pythonVersion', 'runtimeBytes', 'runtimeFiles', 'probe')}, indent=2))


if __name__ == '__main__':
    main()
