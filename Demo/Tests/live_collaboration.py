#!/usr/bin/env python3
"""Assemble an isolated live harness. It never creates host conversation records.

prepare/build/start are model-free. install and authorize are separate explicit
actions, confined to the empty project created by prepare. Production validators
and official guest launchers are never replaced.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import unicodedata
import uuid

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
HOSTS = ('codex', 'gemini', 'deepseek')
MARKER = '.neon-live-harness.json'

BOOTSTRAP = r'''"""Test-only namespace binding; all admission functions stay production."""
import json,os,stat,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
CONFIG=json.loads((HERE/'live-scope.json').read_text())
ROOT=Path(CONFIG['root']);PROJECT=Path(CONFIG['project'])
if ROOT.resolve(strict=True)!=ROOT or PROJECT.resolve(strict=True)!=PROJECT:
    raise RuntimeError('live scope path changed')
marker=json.loads((ROOT/'.neon-live-harness.json').read_text())
if marker!=CONFIG or (PROJECT/'.neon-live-project').read_text()!=CONFIG['token']:
    raise RuntimeError('live scope marker changed')
for path in (ROOT,PROJECT):
    info=path.stat()
    if info.st_uid!=os.getuid() or stat.S_IMODE(info.st_mode)!=0o700:
        raise RuntimeError('live scope must stay private')
sys.path.insert(0,str(HERE/'Production'))
import setup_project,project_registry,collaboration_policy,collaboration_client,discuss
setup_project.ROOT=ROOT/'Cooperation'
setup_project.HERE=HERE
project_registry.ROOT=ROOT/'Projects'
collaboration_policy.ROOT=ROOT/'CollaborationPolicies'
collaboration_client.ROOT=ROOT/'CollaborationRuntime'
discuss.STORE=ROOT/'Discussions'
def project(value):
    if Path(value).resolve(strict=True)!=PROJECT:
        raise ValueError('This harness accepts only its dedicated test project')
def event(kind,**values):
    # Never record prompt, argument text, reason, model response or raw errors.
    allowed={'host','thread','turn','name','state','revision','registered'}
    import time
    data={'event':kind,'at':time.time()}
    data.update({key:value for key,value in values.items() if key in allowed})
    target=ROOT/'connector-events.jsonl'
    fd=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_APPEND|os.O_NOFOLLOW,0o600)
    try:os.write(fd,(json.dumps(data,separators=(',',':'))+'\n').encode())
    finally:os.close(fd)
'''

CONTEXT = r'''import json,sys
import live_scope as scope
import collaboration_context as production
try:
    raw=sys.stdin.buffer.read(production.MAX_BYTES+1)
    request=json.loads(raw,object_pairs_hook=production.unique,parse_constant=production.nonfinite)
    if request.get('name')!='validate_answer':scope.project(request['project'])
    checked=production.decode(raw)
    if request.get('name')!='validate_answer':
        scope.event('validated',host=request['host'],thread=request['thread'],turn=request['turn'],name=request['name'],revision=checked['policy']['revision'])
    print(json.dumps(dict(ok=True,**checked),ensure_ascii=False,allow_nan=False))
except Exception:
    print(json.dumps(dict(ok=False,error='Dedicated live test validation failed')))
    sys.exit(1)
'''

DISCUSS = r'''import sys
import live_scope as scope
if '--project' not in sys.argv:raise SystemExit('Explicit test project required')
scope.project(sys.argv[sys.argv.index('--project')+1])
scope.discuss.main()
'''

SETUP = r'''import argparse,json,sys
import live_scope as scope
p=argparse.ArgumentParser();p.add_argument('action',choices=['list','install','uninstall','policy','retire-legacy']);p.add_argument('selection',nargs='?');a=p.parse_args()
try:
    key=scope.setup_project.project_id(scope.PROJECT)
    if a.action=='retire-legacy':scope.setup_project.configure('retire-legacy',None)
    elif a.action=='install':
        scope.project(a.selection);scope.setup_project.configure('install',str(scope.PROJECT))
    elif a.action=='uninstall':
        if a.selection!=key:raise ValueError('Wrong test project')
        scope.setup_project.configure('uninstall',key)
    elif a.action=='policy':
        if a.selection!=key:raise ValueError('Wrong test project')
        raw=sys.stdin.buffer.read(65537)
        if len(raw)>65536:raise ValueError('Oversized settings')
        scope.setup_project.set_policy(key,json.loads(raw))
    rows=scope.setup_project.registry()
    print(json.dumps(dict(projects=[r for r in rows if r['id']==key],error=''),ensure_ascii=False))
except Exception:
    print(json.dumps(dict(projects=[],error='Dedicated test configuration failed')))
    sys.exit(1)
'''

CINDY = r'''import live_scope as scope
import cindy_host as production
folder,heart=scope.discuss.cindy_connection()
if folder and heart.get('initiator') is True:
    job=scope.discuss.read(folder/'outgoing.json')
    # A live test must not consume another project's pending plugin call.
    try:scope.project(job.get('project'))
    except (TypeError,ValueError,OSError):pass
    else:production.process()
'''

DEEPSEEK = r'''import json,sys
import live_scope as scope
import deepseek_host as production
try:
    request=json.load(sys.stdin);scope.project(request['project'])
    print(json.dumps(production.handle(request),ensure_ascii=False))
except Exception:
    print(json.dumps(dict(error='Dedicated live test invitation failed')))
'''


def private_write(path, data):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(fd, 'wb') as stream:
        stream.write(data.encode() if isinstance(data, str) else data)


def read_scope(bundle):
    bundle = Path(bundle).resolve(strict=True)
    config = json.loads((bundle/'Contents/Resources/Discussion/live-scope.json').read_text())
    root, project = Path(config['root']), Path(config['project'])
    if (root.resolve(strict=True) != root or project.resolve(strict=True) != project
            or json.loads((root/MARKER).read_text()) != config
            or (project/'.neon-live-project').read_text() != config['token']):
        raise ValueError('Test scope marker changed')
    for path in (root, project):
        info = path.stat()
        if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700:
            raise ValueError('Test directories must be private')
    return bundle, config


def prepare(args):
    resources = Path(args.resources).resolve(strict=True)
    root, project, bundle = [Path(value).absolute() for value in (args.root, args.project, args.bundle)]
    for target in (root, project, bundle):
        if target.exists() or target.is_symlink() or target.parent.resolve(strict=True) != target.parent:
            raise ValueError('Use fresh paths under a canonical existing private parent')
    if len({str(root), str(project), str(bundle)}) != 3 or any(a in b.parents for a in (root, project, bundle) for b in (root, project, bundle) if a != b):
        raise ValueError('Use separate support, project and bundle directories')
    if len(os.fsencode(root/'CollaborationRuntime/runtime.sock')) >= 104:
        raise ValueError('Test runtime socket path is too long')
    required=('setup_project.py','project_registry.py','collaboration_policy.py','collaboration_client.py',
              'collaboration_context.py','discuss.py','cindy_host.py','deepseek.cjs')
    if not all((resources/name).is_file() for name in required):
        raise ValueError('Production Discussion resource directory is incomplete')
    root.mkdir(mode=0o700);project.mkdir(mode=0o700)
    discussion=bundle/'Contents/Resources/Discussion'
    production=discussion/'Production';production.mkdir(mode=0o700,parents=True)
    (bundle/'Contents/MacOS').mkdir(mode=0o700)
    hashes={}
    for source in sorted(resources.iterdir()):
        if source.is_file() and not source.is_symlink() and source.suffix in ('.py','.cjs','.mjs','.json') and not source.name.startswith('test_'):
            data=source.read_bytes();private_write(production/source.name,data)
            hashes[source.name]=hashlib.sha256(data).hexdigest()
    # Native DeepSeek reads this resource directly; keep the production bytes.
    private_write(discussion/'deepseek.cjs',(resources/'deepseek.cjs').read_bytes())
    config=dict(version=1,token=uuid.uuid4().hex,root=str(root),project=str(project),resources=str(resources),hashes=hashes)
    encoded=json.dumps(config,ensure_ascii=False,sort_keys=True)
    private_write(root/MARKER,encoded);private_write(project/'.neon-live-project',config['token'])
    private_write(discussion/'live-scope.json',encoded)
    for name,source in [('live_scope.py',BOOTSTRAP),('collaboration_context.py',CONTEXT),('discuss.py',DISCUSS),('setup_project.py',SETUP),('cindy_host.py',CINDY),('deepseek_host.py',DEEPSEEK)]:
        if name!='live_scope.py':
            source="import sys\nfrom pathlib import Path\nsys.path.insert(0,str(Path(__file__).resolve().parent))\n"+source
        private_write(discussion/name,source)
    if (resources/'deepseek_host.mjs').is_file():
        # The official runtime module remains unchanged and resolves its sibling
        # Python script to our namespace-only wrapper.
        private_write(discussion/'deepseek_host.mjs',(resources/'deepseek_host.mjs').read_bytes())
    import plistlib
    private_write(bundle/'Contents/Info.plist',plistlib.dumps(dict(CFBundleIdentifier='local.neon.live-harness.'+config['token'],
        CFBundleName='Neon Live Harness',CFBundleExecutable='LiveCollaborationHarness',CFBundlePackageType='APPL')))
    print(json.dumps(dict(prepared=True,bundle=str(bundle),root=str(root),project=str(project),authorized=False),ensure_ascii=False))


def build(args):
    bundle, _ = read_scope(args.bundle)
    names=('StudioPython','StudioBook','StudioFloor','StudioMeetingGate','StudioLocalSocket','StudioGuest',
           'StudioCindyChannel','StudioCindyResult','StudioCindyGuest','StudioCollaboration',
           'Cooperation','GeminiModels','Sources','CodexIndex','CodexReader','Transcript','CindySource','DeepSeek','AntigravitySource','TaskFocus','Usage')
    command=['swiftc','-parse-as-library','-module-cache-path',str(REPO/'.build/Modules')]
    command += [str(REPO/'Demo/Native'/(name+'.swift')) for name in names]
    command += [str(HERE/'LiveCollaborationHarness.swift'),'-o',str(bundle/'Contents/MacOS/LiveCollaborationHarness')]
    subprocess.run(command,check=True)
    _, config=read_scope(bundle)
    evidence=dict(productionCore=True,defines=[],
        sources={name+'.swift':hashlib.sha256((REPO/'Demo/Native'/(name+'.swift')).read_bytes()).hexdigest() for name in names},
        executable=hashlib.sha256((bundle/'Contents/MacOS/LiveCollaborationHarness').read_bytes()).hexdigest())
    destination=Path(config['root'])/'build-evidence.json'
    if destination.exists():destination.unlink()
    private_write(destination,json.dumps(evidence,sort_keys=True))
    print(json.dumps(dict(built=True,productionCore=True,injectedValidators=False)))


def configuration(args):
    bundle, config = read_scope(args.bundle)
    script=bundle/'Contents/Resources/Discussion/setup_project.py'
    project=Path(config['project'])
    key=hashlib.sha256(unicodedata.normalize('NFC',str(project)).encode()).hexdigest()
    action={'install':'install','uninstall':'uninstall','inspect':'list','authorize':'policy','disable':'policy'}[args.command]
    argv=['/usr/bin/python3','-I','-B',str(script),action]
    if action!='list':argv += [str(project) if action=='install' else key]
    data=None
    if action=='policy':
        data=json.dumps(dict(enabled=args.command=='authorize',participants=list(HOSTS),
            invitations={host:[guest for guest in HOSTS if guest!=host] for host in HOSTS},
            conditions=['choice','verify','coupled'],confirm=True,expected_revision=args.expected_revision)).encode()
    result=subprocess.run(argv,input=data,stdout=subprocess.PIPE,check=False)
    # Only expose registration/policy status, never user paths or tokens.
    decoded=json.loads(result.stdout)
    rows=[dict(id=row['id'],connectorInstalled=row['connectorInstalled'],active=row['active'],
        policyStatus=row['policyStatus'],revision=(row.get('policy') or {}).get('revision',0)) for row in decoded.get('projects',[])]
    print(json.dumps(dict(projects=rows,error=decoded.get('error','')),ensure_ascii=False))
    if result.returncode:raise SystemExit(result.returncode)


def build_gui(args):
    import plistlib
    bundle, config=read_scope(args.bundle)
    if Path(config['root']).name!='NeonStudio':
        raise ValueError('GUI acceptance root must end in NeonStudio')
    web=bundle/'Contents/Resources/Web'
    shutil.copytree(REPO/'Demo/Web',web,dirs_exist_ok=True)
    sources=sorted((REPO/'Demo/Native').glob('*.swift'))+[HERE/'StudioAcceptance.swift']
    subprocess.run(['swiftc','-D','STUDIO_E2E','-module-cache-path',str(REPO/'.build/Modules'),
        *map(str,sources),'-o',str(bundle/'Contents/MacOS/Studio')],check=True)
    info=bundle/'Contents/Info.plist'
    value=plistlib.loads(info.read_bytes())
    value.update(CFBundleName='Neon Acceptance',CFBundleDisplayName='Neon Acceptance',
        CFBundleExecutable='Studio',NSPrincipalClass='NSApplication',NSHighResolutionCapable=True)
    info.write_bytes(plistlib.dumps(value))
    subprocess.run(['codesign','--force','--sign','-',str(bundle)],check=True)
    subprocess.run(['codesign','--verify','--strict',str(bundle)],check=True)
    evidence=dict(productionCore=True,defines=['STUDIO_E2E'],
        sources={str(path.relative_to(REPO)):hashlib.sha256(path.read_bytes()).hexdigest() for path in sources},
        executable=hashlib.sha256((bundle/'Contents/MacOS/Studio').read_bytes()).hexdigest())
    private_write(Path(config['root'])/'gui-build-evidence.json',json.dumps(evidence,sort_keys=True))
    print(json.dumps(dict(built=True,gui=True,productionCore=True,injectedValidators=False)))


def main():
    p=argparse.ArgumentParser(description=__doc__)
    sub=p.add_subparsers(dest='command',required=True)
    create=sub.add_parser('prepare')
    for name in ('root','project','resources','bundle'):create.add_argument('--'+name,required=True)
    for command in ('build','build-gui','install','uninstall','inspect','authorize','disable'):
        item=sub.add_parser(command);item.add_argument('--bundle',required=True)
        if command in ('authorize','disable'):item.add_argument('--expected-revision',type=int,required=True)
    args=p.parse_args()
    if args.command=='prepare':prepare(args)
    elif args.command=='build':build(args)
    elif args.command=='build-gui':build_gui(args)
    else:configuration(args)


if __name__=='__main__':
    try:main()
    except (OSError,ValueError,KeyError,subprocess.CalledProcessError) as error:
        raise SystemExit('Live harness preparation failed: '+str(error))
