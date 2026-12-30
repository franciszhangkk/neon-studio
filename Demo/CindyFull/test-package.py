"""Relocate the actual archive and verify its executable and signed resources."""
import argparse
import json
import os
import plistlib
import subprocess
import tempfile
from pathlib import Path
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--report', type=Path, default=root / '发布包/Cindy完整插件验证版/1.8.15/package-report.json')
parser.add_argument('--candidate', type=Path, default=root / '.build/StudioPluginCandidate.app')
args = parser.parse_args()
report = json.loads(args.report.read_text())
package = args.report.parent / report['package']
with tempfile.TemporaryDirectory(prefix='neon plugin relocated ') as temp:
    target = Path(temp).resolve()
    with ZipFile(package) as archive:
        for info in archive.infolist():
            relative = Path(info.filename)
            assert not relative.is_absolute() and '..' not in relative.parts
            file = target / relative
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_bytes(archive.read(info))
            file.chmod((info.external_attr >> 16) & 0o777)
    manifest = json.loads((target / 'ghost.json').read_text())
    assert manifest['id'] == 'studio-discussion'
    assert manifest['version'] == report['candidateVersion']
    assert isinstance(manifest.get('description'), str) and manifest['description'].strip()
    assert isinstance(manifest.get('releaseNotes'), str) and manifest['releaseNotes'].strip()
    assert manifest['icon'] == 'assets/icon.png'
    icon = (target / manifest['icon']).read_bytes()
    assert icon == (Path(__file__).parent / manifest['icon']).read_bytes()
    assert icon.startswith(bytes.fromhex('89504e470d0a1a0a')) and icon[16:20] == icon[20:24]
    assert int.from_bytes(icon[16:20], 'big') > 0
    assert manifest['node'] == dict(entry='node/worker.cjs', protocol='json-rpc-stdio', lifecycle='resident')
    for name in [manifest['entry'], manifest['mainView']['html'], manifest['node']['entry']]:
        assert (target / name).is_file()
    app = target / 'native/NeonStudio.app'
    info = plistlib.loads((app / 'Contents/Info.plist').read_bytes())
    assert info['CFBundleShortVersionString'] == manifest['version']
    assert json.loads((target / 'runtime.json').read_text())['appVersion'] == manifest['version']
    resources = app / 'Contents/Resources'
    tracks = {f.name: f.read_bytes() for f in (root / 'Demo/Music').glob('*.m4a')}
    assert len(tracks) == 10
    assert tracks == {f.name: f.read_bytes() for f in (resources / 'Music').glob('*.m4a')}
    for locale, prefix in [('zh-Hans', ''), ('en', 'en-')]:
        assert (resources / (locale + '.lproj') / 'InfoPlist.strings').is_file()
        for name in ['index.html', 'desktop.html', 'desktopCat.html', 'desktopControls.js', 'desktopRoster.js']:
            assert (resources / 'Web' / (prefix + name)).is_file(), prefix + name
    assert os.access(app / 'Contents/MacOS/Studio', os.X_OK)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(app)], check=True)
    candidate = args.candidate
    for source in candidate.rglob('*'):
        if source.is_file():
            assert (app / source.relative_to(candidate)).read_bytes() == source.read_bytes()
    # A quarantined/fresh Mac still needs a separate installation acceptance;
    # this verifies the actual relocated artifact without relying on system
    # Python, the developer's PATH, user-site packages or live provider accounts.
    python = app / 'Contents/Resources/Python/bin/python3'
    assert python.is_file() and not python.is_symlink() and os.access(python, os.X_OK)
    assert (app / 'Contents/Resources/BundledPython.required').is_file()
    assert json.loads((target / 'runtime.json').read_text())['pythonBundled'] is True
    isolated_home = target / 'isolated home'
    isolated_home.mkdir()
    environment = dict(os.environ, HOME=str(isolated_home.resolve()), PATH='/nonexistent',
                       PYTHONHOME='/nonexistent/python', PYTHONPATH='/nonexistent/modules')
    probe = subprocess.run([str(python), '-I', '-B', '-c',
        'import ctypes,json,sqlite3,ssl,socket,subprocess,sys,sysconfig; '
        'print(json.dumps(dict(executable=sys.executable,prefix=sys.prefix,'
        'version=sys.version,isolated=sys.flags.isolated,stdlib=sysconfig.get_path("stdlib"))))'],
        env=environment, capture_output=True, text=True, check=True, timeout=15)
    runtime = json.loads(probe.stdout)
    assert runtime['executable'] == str(python)
    assert Path(runtime['prefix']).resolve().is_relative_to(app.resolve())
    assert Path(runtime['stdlib']).resolve().is_relative_to(app.resolve())
    assert runtime['isolated'] == 1
    registry = subprocess.run([str(python), '-I', '-B',
        str(app / 'Contents/Resources/Discussion/setup_project.py'), 'list'],
        env=environment, capture_output=True, text=True, check=True, timeout=15)
    assert json.loads(registry.stdout)['projects'] == []
    # Exercise the shipped permission helpers with the relocated bundled
    # interpreter and a fresh HOME, independent of any developer grants.
    manual_project=isolated_home/'new manual project'
    manual_project.mkdir()
    setup=app/'Contents/Resources/Discussion/setup_project.py'
    def manual_action(action, body=None, expected_code=0):
        completed=subprocess.run([str(python),'-I','-B',str(setup),action,str(manual_project)],
            input=None if body is None else json.dumps(body),env=environment,
            capture_output=True,text=True,timeout=15)
        assert completed.returncode==expected_code,completed.stderr+completed.stdout
        return json.loads(completed.stdout)
    initial=manual_action('manual-status')['manual']
    assert initial['revision']==0 and initial['manualAllowed'] is False
    assert not (isolated_home/'Library/Application Support/NeonStudio/Projects').exists()
    granted=manual_action('manual',dict(manualAllowed=True,expectedRevision=0,expectedProjectID=initial['id']))['manual']
    assert granted['manualAllowed'] is True and granted['revision']==1
    stale=manual_action('manual',dict(manualAllowed=False,expectedRevision=0,expectedProjectID=initial['id']),expected_code=1)
    assert stale['error'] and manual_action('manual-status')['manual']==granted
    revoked=manual_action('manual',dict(manualAllowed=False,expectedRevision=1,expectedProjectID=initial['id']))['manual']
    assert revoked['manualAllowed'] is False and revoked['revision']==2
    assert manual_action('manual-status')['manual']==revoked
    assert list(manual_project.iterdir())==[]
    assert not (isolated_home/'Library/Application Support/NeonStudio/CollaborationPolicies').exists()
    assert not (isolated_home/'Library/Application Support/NeonStudio/Cooperation').exists()
    # Generate connector text in memory only. Confirm an actual player install
    # would register the bundled interpreter, without touching a project.
    connector_probe = subprocess.run([str(python), '-I', '-B', '-c',
        'import json,pathlib,sys,tomllib; sys.path.insert(0,sys.argv[1]); import setup_project; '
        'changes=setup_project.edits(pathlib.Path(sys.argv[2]),"a"*32); '
        'assert tomllib.loads(changes[".codex/config.toml"]["output"])["mcp_servers"]["neon_studio"]["command"]==sys.executable; '
        'print(json.dumps(changes,ensure_ascii=False))',
        str(app / 'Contents/Resources/Discussion'), str(isolated_home / 'unused project')],
        env=environment, capture_output=True, text=True, check=True, timeout=15)
    connectors = json.loads(connector_probe.stdout)
    assert connectors['.agents/mcp_config.json']['entry']['command'] == str(python)
    # Execute the REAL relocated Node entry through its public stdio protocol,
    # without opening production UI, touching saves or launching model work.
    worker = subprocess.run(['node', str(target / 'node/worker.cjs')],
        input=json.dumps(dict(jsonrpc='2.0', id=1, method='studio/status', params={}))+'\n',
        text=True, capture_output=True, timeout=10, check=True)
    response = json.loads(worker.stdout.strip())
    assert response['id'] == 1 and response['result']['running'] is False

    # Cindy's utility-process bootstrap loads the entry with createRequire,
    # so require.main is the bootstrap, not the plugin. Keep this regression
    # separate from direct `node worker.cjs`, which missed the original bug.
    bootstrap = target / 'host-bootstrap.cjs'
    bootstrap.write_text("""'use strict';
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const entry = process.argv[2];
assert.notEqual(require.main.filename, entry);
Object.defineProperty(globalThis, '__CINDY_NODE__', {
  configurable: false, enumerable: false, writable: false,
  value: Object.freeze({})
});
createRequire(entry)(entry);
""")
    required_worker = subprocess.run(
        ['node', str(bootstrap), str(target / manifest['node']['entry'])],
        input=json.dumps(dict(jsonrpc='2.0', id='host-require-status',
                              method='studio/status', params={}))+'\n',
        text=True, capture_output=True, timeout=10, check=True)
    lines = required_worker.stdout.strip().splitlines()
    assert len(lines) == 1, 'Required entry must register stdin and emit exactly one JSON-RPC response'
    required_response = json.loads(lines[0])
    assert required_response['jsonrpc'] == '2.0'
    assert required_response['id'] == 'host-require-status'
    assert 'error' not in required_response
    assert required_response['result']['running'] is False
    assert required_response['result']['ready'] is False
print('PASS relocated archive: signatures, resource equality, bundled Python isolation, fresh-project grant/revoke/CAS, connector registration, worker stdio')
