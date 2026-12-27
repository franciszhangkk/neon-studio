"""Build and verify the single local Cindy Desktop package for Neon Studio."""
import argparse
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

root = Path(__file__).resolve().parent
plugin = root / 'plugin'
package = root / 'NeonStudio.cindy'
parser = argparse.ArgumentParser()
parser.add_argument('--check', action='store_true', help='Verify only, without writing')
args = parser.parse_args()

manifest = json.loads((plugin / 'ghost.json').read_bytes())
# Keep the ID of the existing plugin that owns the user's meeting tasks.
assert manifest['id'] == 'studio-discussion' and manifest['entry'] == 'main.js'
assert manifest['launch'] == 'resident' and manifest['fs'] is True
assert manifest['subscribe'] == {'topics': ['turn', 'activity', 'task-state']}
assert manifest['agent'] == {'tasks': True, 'targets': True, 'hiddenTasks': True} and manifest['showTaskPreferences'] is True
assert manifest['sessionContext'] is True
assert [t['name'] for t in manifest['tools']] == ['discussion_status', 'ask_colleague', 'end_discussion']
for tool in manifest['tools']:
    assert set(tool) == {'name', 'exposure', 'description', 'parameters'}
    assert tool['exposure'] == 'startup'
    assert len(json.dumps(tool['parameters'], ensure_ascii=False).encode()) <= 4096
assert set(manifest) == {'schemaVersion', 'id', 'name', 'description', 'version',
                         'minCindyVersion', 'entry', 'launch', 'fs', 'subscribe',
                         'agent', 'showTaskPreferences', 'tools', 'sessionContext'}

sys.path.insert(0, str(root.parent / 'Discussion'))
import handoff_summary
# Generate the plugin's fixed task from the same bundled source as the native
# controller and workers. No runtime path or caller-supplied template is read.
summary = dict(prompt=handoff_summary.prompt(), header=handoff_summary.SUPPLEMENT_HEADER,
               maxSupplement=handoff_summary.MAX_SUPPLEMENT, maxText=handoff_summary.MAX_TEXT)
constants = ('const HANDOFF_SUMMARY = Object.freeze('+json.dumps(summary, ensure_ascii=False)+');\n').encode()
script = constants + b'\n'.join((plugin / name).read_bytes() for name in
                    ('approvals.js', 'models.js', 'tasks.js', 'initiator.js', 'dispatch.js', 'main.js'))
files = {'ghost.json': (plugin / 'ghost.json').read_bytes(), 'main.js': script}
if not args.check:
    with ZipFile(package, 'w') as archive:
        for name, data in files.items():
            info = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)
with ZipFile(package) as archive:
    assert archive.testzip() is None and archive.namelist() == list(files)
    assert all(archive.read(name) == content for name, content in files.items())
print('PASS NeonStudio.cindy ID, permissions, files and CRC')
