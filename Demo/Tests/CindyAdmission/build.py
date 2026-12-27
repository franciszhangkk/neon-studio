#!/usr/bin/env python3
"""Build a reviewable standalone test plugin; does not install or grant access."""
import argparse
import json
import os
from pathlib import Path
import shlex
import uuid
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

HERE=Path(__file__).resolve().parent
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('--scope',type=Path,required=True)
p.add_argument('--package',type=Path,required=True)
p.add_argument('--reuse-scope',action='store_true',help='Reuse only this experiment\'s existing private config; never create a new nonce for an existing task')
p.add_argument('--script-runtime',action='store_true',help='Build a separate reviewable package declaring the Node capability required by Cindy for scripts; does not install or approve it')
p.add_argument('--native',action='store_true',help='Include the production preparation module for explicit native-gate acceptance testing')
args=p.parse_args()
scope=args.scope.absolute()
if scope.parent.resolve(strict=True)!=scope.parent or scope.is_symlink(): raise SystemExit('Use a canonical scope')
if len(os.fsencode(scope/'admission.sock'))>=104: raise SystemExit('Socket path too long')
if args.reuse_scope:
    for path,mode in [(scope,0o700),(scope/'project',0o700),(scope/'config.json',0o600)]:
        if path.is_symlink() or path.stat().st_uid!=os.getuid() or path.stat().st_mode & 0o777!=mode:
            raise SystemExit('Existing scope must be private and owned')
    config=json.loads((scope/'config.json').read_text())
else:
    scope.mkdir(mode=0o700)
    (scope/'project').mkdir(mode=0o700)
    config={'nonce':uuid.uuid4().hex,'project':str(scope/'project')}
command='exec '+shlex.join(['/usr/bin/python3','-I',str(HERE/'pipe_helper.py'),'--socket',str(scope/'admission.sock'),'--nonce',config['nonce']])
if args.reuse_scope and (config.get('project')!=str(scope/'project') or config.get('command')!=command):
    raise SystemExit('Existing experiment configuration changed')
config['command']=command
if not args.reuse_scope:
    (scope/'config.json').write_text(json.dumps(config));os.chmod(scope/'config.json',0o600)
config['scriptRuntime']=args.script_runtime
if args.native and not args.script_runtime:raise SystemExit('Native acceptance requires the already-approved script runtime')
config['native']=args.native
args.package.parent.mkdir(parents=True,exist_ok=True)
with ZipFile(args.package,'w',ZIP_DEFLATED) as z:
    def add(name, data):
        # Record the regular-file type as the production package builder does.
        info=ZipInfo(name, (2026, 1, 1, 0, 0, 0))
        info.external_attr=0o100644 << 16
        z.writestr(info, data, compress_type=ZIP_DEFLATED)
    for file in sorted((HERE/'plugin').iterdir()):
        if file.name=='ghost.json':
            manifest=json.loads(file.read_text())
            if args.script_runtime:
                manifest['version']='0.3.2' if args.native else '0.2.0'
                manifest['node']={'entry':'node-worker.cjs','protocol':'json-rpc-stdio','lifecycle':'on-demand','idleTimeoutSeconds':30}
            add(file.name,json.dumps(manifest,ensure_ascii=False))
        elif file.name=='main.js' and args.native:
            add(file.name,(HERE.parents[1]/'CindyBridge/plugin/native-admission.js').read_bytes()+b'\n'+file.read_bytes())
        else: add(file.name,file.read_bytes())
    add('probe-config.json',json.dumps(config))
    if args.native:add('native-script.json',json.dumps({'source':(HERE/'pipe_helper.py').read_text()}))
with ZipFile(args.package) as z:
    assert z.testzip() is None
    manifest=json.loads(z.read('ghost.json'))
    assert manifest['id']=='neon-admission-probe'
    # No agent-facing tools: omit this optional declaration; [] is invalid.
    assert 'tools' not in manifest
    assert all(info.external_attr >> 16 == 0o100644 for info in z.infolist())
print(json.dumps({'package':str(args.package),'scope':str(scope),'installed':False,'modelInputInPlugin':False,'scriptRuntimeDeclared':args.script_runtime}))
