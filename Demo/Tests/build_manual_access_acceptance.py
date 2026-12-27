"""Build (never launch) an isolated native permission/UI acceptance host."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import tempfile
import uuid

REPO=Path(__file__).resolve().parents[2]
parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('--candidate',type=Path,default=REPO/'.build/StudioPluginCandidate.app')
parser.add_argument('--output',type=Path,default=REPO/'.build/ManualAccessAcceptance-1.8.6.app')
args=parser.parse_args()
app=args.output.resolve()
if app.exists():
    raise SystemExit('Output exists; choose a new --output, do not overwrite an open acceptance app')
scope=Path(tempfile.mkdtemp(prefix='neon-manual-ui-',dir='/private/tmp')).resolve()
os.chmod(scope,0o700)
project=scope/'project';project.mkdir(mode=0o700)
(project/'.neon-live-project').write_text('permission-ui-only\n')
(scope/'home').mkdir(mode=0o700)
resources=app/'Contents/Resources';(app/'Contents/MacOS').mkdir(parents=True);resources.mkdir()
config=json.dumps({'root':str(scope),'project':str(project)},sort_keys=True).encode()
(scope/'scope.json').write_bytes(config);(resources/'scope.json').write_bytes(config)
shutil.copytree(args.candidate/'Contents/Resources/Python',resources/'Python')
shutil.copytree(REPO/'Demo/Discussion',resources/'Discussion',ignore=shutil.ignore_patterns('__pycache__','*.pyc'))
(resources/'Web').mkdir()
for name in ['handoff.js','handoff.css','codexDispatch.js','workFiles.js']:
    shutil.copy2(REPO/'Demo/Web'/name,resources/'Web'/name)
shutil.copy2(REPO/'Demo/Tests/manual-access-acceptance.html',resources)
sources=[REPO/'Demo/Native'/name for name in ['StudioLanguage.swift','StudioFloor.swift','StudioBook.swift','StudioPython.swift','Cooperation.swift','StudioManualAccess.swift']]
sources.append(REPO/'Demo/Tests/ManualAccessAcceptance.swift')
subprocess.run(['swiftc','-D','STUDIO_BUNDLED_PYTHON','-module-cache-path',str(REPO/'.build/Modules'),*map(str,sources),'-o',str(app/'Contents/MacOS/ManualAccessAcceptance')],check=True)
identifier='local.neon.manual-access-acceptance.'+uuid.uuid4().hex
(app/'Contents/Info.plist').write_bytes(plistlib.dumps(dict(CFBundleIdentifier=identifier,CFBundleName='Neon Manual Access Acceptance',CFBundleDisplayName='Neon Manual Access Acceptance',CFBundleExecutable='ManualAccessAcceptance',CFBundleVersion='1',CFBundleShortVersionString='1.8.6',CFBundlePackageType='APPL',NSPrincipalClass='NSApplication',NSHighResolutionCapable=True,LSMinimumSystemVersion='14.0')))
subprocess.run(['codesign','--force','--sign','-',str(app)],check=True)
subprocess.run(['codesign','--verify','--deep','--strict',str(app)],check=True)
report=dict(app=str(app),bundleID=identifier,scope=str(scope),project=str(project),home=str(scope/'home'),launched=False,realModelTasks=0,
            nativeComponents={str(p.relative_to(REPO)):hashlib.sha256(p.read_bytes()).hexdigest() for p in sources},
            webComponents={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in (resources/'Web').iterdir()},
            limitations=['Synthetic delivery only','Does not install into Cindy','Does not test real model dispatch','Native App.swift routing is compiled separately in production candidate'])
(scope/'build-evidence.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(report,ensure_ascii=False,indent=2))
