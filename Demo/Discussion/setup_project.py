"""Explicit project connector installation, separate from manual access and consent.

New connectors never write AGENTS rules. Legacy enabled stays false so an old
resident executor cannot treat the new installation as its permission.
"""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import tempfile
import uuid
import unicodedata

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = Path.home()/'Library/Application Support/NeonStudio/Cooperation'
FILES = ('AGENTS.md','AGENTS.override.md','.codex/config.toml','.agents/mcp_config.json')
MARK = 'neon-studio:cooperation'
NAME = 'neon_studio'


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def project_id(project):
    return digest(unicodedata.normalize('NFC',str(project.resolve())))


def contents(path):
    if path.is_symlink() or path.parent.resolve()!=path.parent:
        raise ValueError('检测到配置路径包含符号链接，已停止。')
    if not path.exists():
        return None
    if not path.is_file() or path.stat().st_size>2_000_000 or path.stat().st_nlink!=1:
        raise ValueError('配置必须是普通文件且不超过 2 MB。')
    return path.read_bytes().decode('utf-8')


def save(path,text):
    if text is None:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(mode=0o700,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp = Path(f.name)
        try:
            if path.exists():
                os.fchmod(f.fileno(),stat.S_IMODE(path.stat().st_mode) & 0o777)
            f.write(text.encode())
            f.flush()
            os.fsync(f.fileno())
            f.close()
            os.replace(tmp,path)
        finally:
            tmp.unlink(missing_ok=True)


def manifest(key):
    if not re.fullmatch('[0-9a-f]{64}',key):
        raise ValueError('无效项目。')
    return ROOT/(key+'.json')


def managed(project):
    return manifest(project_id(project)).exists()


def require_enabled(project, registration=None):
    try:
        m=json.loads(contents(manifest(project_id(project))) or '{}')
        if (m.get('enabled') is True and Path(m['project']).samefile(project)
                and (registration is None or registration==m['registration'])):
            return
    except (OSError,ValueError,KeyError):
        pass
    raise RuntimeError('此项目未启用协作或配置已更换，请在工作室启用并新开主任务。')


def require_registered(project, registration=None):
    try:
        key=project_id(project)
        m=json.loads(contents(manifest(key)) or '{}',object_pairs_hook=unique)
        if (m.get('connectorVersion')==2 and type(m.get('connectorVersion')) is int
                and m.get('installed') is True and m.get('enabled') is False
                and isinstance(m.get('registration'),str) and re.fullmatch('[a-f0-9]{32}',m['registration'])
                and project_id(Path(m['project']))==key and Path(m['project']).samefile(project)
                and (registration is None or registration==m['registration'])):
            return
    except (OSError,ValueError,KeyError,TypeError):
        pass
    raise RuntimeError('项目高级连接器未安装或版本已变化，请在工作室更新连接器。基础监控不受影响。')


def registry():
    import collaboration_policy
    import project_registry
    result=[]
    for f in sorted(ROOT.glob('*.json')):
        if not re.fullmatch('[0-9a-f]{64}',f.stem):
            continue
        try:
            m=json.loads(contents(f) or '{}',object_pairs_hook=unique)
            p=Path(m['project'])
            if not p.is_absolute() or project_id(p)!=f.stem:
                continue
            current=False
            try:
                require_registered(p)
                current=True
            except RuntimeError:
                pass
            status=collaboration_policy.read_status(p)
            policy=status['policy']
            manual=False
            try:
                project_registry.require_manual(p)
                manual=True
            except RuntimeError:
                pass
            result.append(dict(id=f.stem,name=p.name,parent=p.parent.name,
                studio=digest(unicodedata.normalize('NFC',str(project_registry._display_paths(p)[-1])))[:24],
                active=bool(current and policy and policy['enabled']),connectorInstalled=current,
                legacy=not current and bool(m.get('legacyRetired') or m.get('changes')),policyStatus=status['status'],manualAllowed=manual,
                policy={k:v for k,v in policy.items() if k not in ('project','id')} if policy else None,
                migrationError=m.get('migrationError','')))
        except (OSError,ValueError,KeyError,TypeError):
            continue
    return result


def unique(pairs):
    result=dict(pairs)
    if len(result)!=len(pairs):
        raise ValueError('配置包含重复键，请检查。')
    return result


def python_command():
    # The native launcher selects the runtime. Register that exact interpreter
    # so bundled plugins do not depend on a second, system Python installation.
    command=sys.executable
    if not isinstance(command,str) or not command or '\x00' in command or not Path(command).is_absolute():
        raise ValueError('无法确定当前 Python 运行环境，请重新打开工作室。')
    return command


def edits(project,registration,originals=None):
    originals=originals or {}
    def current(name):
        return originals[name] if name in originals else contents(project/name)
    command=python_command()
    def args(host):
        return ['-I','-B',str(HERE/'discuss.py'),'--project',str(project),'--host',host,
                '--registration',registration,'serve']
    conf = ('# '+MARK+'\n[mcp_servers.neon_studio]\ncommand = '+json.dumps(command,ensure_ascii=False)+'\nargs = '+
            json.dumps(args('codex'),ensure_ascii=False)+'\ntool_timeout_sec = 115\n# /'+MARK+'\n')
    mcp = dict(command=command,args=args('gemini'),timeoutSeconds=115,
               tools={n:{'eager':True} for n in ('discussion_status','ask_colleague','end_discussion')})
    changes={}
    targets=[('.codex/config.toml',conf),('.agents/mcp_config.json',mcp)]
    for name,addition in targets:
        orig=current(name)
        text=orig or ''
        if name.endswith('.json'):
            source=text if text.strip() else '{}'
            obj=json.loads(source,object_pairs_hook=unique)
            if not isinstance(obj,dict):
                raise ValueError('项目 JSON 配置格式不兼容。')
            existing='mcpServers' in obj
            target=obj.setdefault('mcpServers',{})
            if not isinstance(target,dict) or NAME in target:
                raise ValueError('已有同名 Antigravity 工具，已保留原配置。')
            target[NAME]=addition
            # Keep the original layout byte-for-byte on reversal without storing secrets.
            # Insert only the new object member, never serialize unrelated settings.
            key=NAME if existing else 'mcpServers'
            prefix=json.dumps({key:addition if existing else target},ensure_ascii=False)[1:-1]
            start=server_object_start(source) if existing else source.index('{')+1
            injected='\n  '+prefix+(',' if source[start:].lstrip()[0]!='}' else '')+'\n'
            new=source[:start]+injected+source[start:]
            if json.loads(new,object_pairs_hook=unique)!=obj:
                raise ValueError('不能安全合并项目设置。')
            changes[name]=dict(insert=injected,entry=addition,key=key,blank=text if not text.strip() else None)
        else:
            if name.endswith('.toml'):
                old_args=['-I','-B',str(project/'Demo/Discussion/discuss.py'),'--project',str(project),'serve']
                legacy={'[mcp_servers.neon_studio]\ncommand = '+json.dumps(interpreter,ensure_ascii=False)+'\nargs = '+
                        json.dumps(old_args,ensure_ascii=False)+'\ntool_timeout_sec = 110\n'
                        for interpreter in ('/usr/bin/python3',command)}
                if text in legacy:
                    text=''
                if NAME in text or re.search(r'(?m)^\s*mcp_servers\s*=',text):
                    raise ValueError('已有同名 Codex 工具或内联设置，保留原配置。')
            if MARK in text:
                raise ValueError('已存在协作规则，请先停用旧配置。')
            injected=('\n\n' if text else '')+addition
            new=text+injected
            changes[name]=dict(insert=injected)
        changes[name].update(existed=orig is not None and (bool(text) or not orig),
                             before=digest(orig or ''),after=digest(new),output=new)
    return changes


def server_object_start(source):
    # Walk only top-level fields. Keys and values can contain braces and escapes.
    decoder=json.JSONDecoder()
    pos=source.index('{')+1
    while True:
        pos+=len(source[pos:])-len(source[pos:].lstrip())
        key,pos=decoder.raw_decode(source,pos)
        pos=source.index(':',pos)+1
        pos+=len(source[pos:])-len(source[pos:].lstrip())
        if key=='mcpServers':
            if source[pos]!='{':
                raise ValueError('MCP 设置不是对象。')
            return pos+1
        _,pos=decoder.raw_decode(source,pos)
        pos=source.index(',',pos)+1


def reverse(name,entry,text):
    if text is None:
        return None
    if name.endswith('.json'):
        obj=json.loads(text,object_pairs_hook=unique)
        target=obj.get('mcpServers',{})
        if NAME not in target:
            return text
        if target[NAME]!=entry['entry']:
            raise ValueError('工具配置已被编辑，未覆盖。')
        del target[NAME]
        if entry['key']=='mcpServers' and not target:
            obj.pop('mcpServers')
        if digest(text)==entry['after'] and entry['blank'] is not None:
            return entry['blank'] if entry['existed'] else None
        if entry['insert'] in text:
            candidate=text.replace(entry['insert'],'',1)
            try:
                if json.loads(candidate)==obj:
                    return candidate
            except ValueError:
                pass
        return json.dumps(obj,ensure_ascii=False,indent=2)+'\n'
    if entry['insert'] not in text:
        if MARK not in text and NAME not in text:
            return text
        raise ValueError('协作段落已被编辑，未覆盖。')
    remaining=text.replace(entry['insert'],'',1)
    return remaining if remaining or entry['existed'] else None


def apply(project,changes,record,meta):
    done=[]
    try:
        for name,change in changes.items():
            path=project/name
            old=contents(path)
            if digest(old or '')!=change['before']:
                raise ValueError('配置刚刚发生变化，未覆盖。')
            save(path,change.pop('output'))
            done.append((path,old))
        save(record,json.dumps(meta,ensure_ascii=False))
    except Exception:
        for path,old in reversed(done):
            save(path,old)
        raise


def retire_legacy():
    # Keep the old global marker permanently. New policies do not consume it.
    path=ROOT.parent/'Discussions'/'paused'
    contents(path)  # Refuse unsafe paths; do not follow links.
    save(path,json.dumps(dict(version=1,paused=True,allowed={host:[] for host in ('codex','gemini','cindy','deepseek')})))


def preserve_manual(project, old):
    # Copy only an existing explicit grant. New installations grant nothing.
    import project_registry
    if old.get('enabled') is not True and not (old.get('legacyRetired') is True and old.get('legacyManualGrant') is True):
        return
    with project_registry._directory() as directory:
        current=project_registry._read(directory,project_id(project))
    if current is None:
        project_registry.configure(project,manual_allowed=True,expected_revision=0)


def revoke_policy(project):
    """A removed/replaced connector never revives a previously enabled policy."""
    import collaboration_policy
    status=collaboration_policy.read_status(project)
    if status['status']=='missing':
        return
    policy=status['policy']
    if policy is None:
        raise ValueError('项目协作设置无法验证，连接器已撤销；未覆盖原授权文件。')
    if policy['enabled']:
        collaboration_policy.configure(project,enabled=False,participants=policy['participants'],
            invitations=policy['invitations'],conditions=policy['conditions'],confirm=policy['confirm'],
            expected_revision=policy['revision'])


def configure(action,selection):
    if action=='policy':
        raise ValueError('项目协作设置必须通过独立的设置接口提交。')
    if action=='register':
        import project_registry
        project=Path(selection).resolve(strict=True)
        with project_registry._directory() as directory:
            old=project_registry._read(directory,project_id(project))
        project_registry.configure(project,manual_allowed=True,expected_revision=old['revision'] if old else 0)
        return
    action={'enable':'install','disable':'uninstall'}.get(action,action)
    ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    if ROOT.resolve()!=ROOT:
        raise ValueError('工作室设置目录不可用。')
    with os.fdopen(os.open(ROOT/'setup.lock',os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600),'r+') as guard:
        fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if action=='retire-legacy':
            retire_legacy()
            errors=[]
            for record in sorted(ROOT.glob('*.json')):
                if not re.fullmatch('[a-f0-9]{64}',record.stem):
                    continue
                try:
                    old=json.loads(contents(record) or '{}',object_pairs_hook=unique)
                    if old.get('enabled') is not True:
                        if old.get('legacyRetired') is True and old.get('legacyManualGrant') is True:
                            preserve_manual(Path(old['project']),old)
                        continue
                    project=Path(old['project'])
                    if project_id(project)!=record.stem:
                        raise ValueError('项目身份已变化。')
                    previous=dict(old)
                    old.update(enabled=False,installed=False,legacyRetired=True,legacyManualGrant=True,
                        migrationError='旧邀请入口已撤销，需显式迁移高级连接器。在途请求尚需核验，监控照常。')
                    save(record,json.dumps(old,ensure_ascii=False))
                    preserve_manual(project,previous)
                except (OSError,ValueError,KeyError,TypeError,RuntimeError):
                    errors.append(record.stem)
            if errors:
                raise ValueError('部分旧邀请记录未能完成撤销或手动许可保留，新协作服务暂不启动。请检查本机设置。')
        elif action=='install':
            if isinstance(selection,str) and re.fullmatch('[a-f0-9]{64}',selection):
                selected=json.loads(contents(manifest(selection)) or '{}',object_pairs_hook=unique)
                project=Path(selected['project']).resolve(strict=True)
                if project_id(project)!=selection:
                    raise ValueError('项目身份已变化。')
            else:
                project=Path(selection).resolve(strict=True)
            if not project.is_dir() or project in (Path.home(),Path('/')) or any(ord(c)<32 for c in str(project)):
                raise ValueError('请选择单独的项目文件夹。')
            record=manifest(project_id(project))
            old=json.loads(contents(record) or '{}',object_pairs_hook=unique)
            retire_legacy()
            registered=False
            try:
                require_registered(project)
                registered=True
            except RuntimeError:
                pass
            if (registered
                    and all(digest(contents(project/n) or '')==v['after'] for n,v in old.get('changes',{}).items())
                    and set(old.get('changes',{}))=={'.codex/config.toml','.agents/mcp_config.json'}):
                # An explicit reinstall must also refresh a relocated script or
                # a newly bundled interpreter. Matching file hashes only prove
                # that the old connector was not edited, not that it is current.
                originals={name:reverse(name,entry,contents(project/name))
                           for name,entry in old['changes'].items()}
                current=edits(project,old['registration'],originals)
                if all(entry['output']==contents(project/name) for name,entry in current.items()):
                    return
            # Revoke before touching project files, even if cleanup later fails.
            previous=dict(old)
            old.update(enabled=False,installed=False,project=str(project))
            if previous.get('enabled') is True:
                old.update(legacyRetired=True,legacyManualGrant=True)
            save(record,json.dumps(old,ensure_ascii=False))
            try:
                preserve_manual(project,previous)
                revoke_policy(project)
                if not set(old.get('changes',{})).issubset(FILES):
                    raise ValueError('项目旧配置记录不可识别，已停止迁移。')
                clean={name:reverse(name,entry,contents(project/name)) for name,entry in old.get('changes',{}).items()}
                registration=uuid.uuid4().hex
                changes=edits(project,registration,clean)
                writes={name:dict(before=digest(contents(project/name) or ''),output=text) for name,text in clean.items()}
                for name,entry in changes.items():
                    writes[name]=dict(before=digest(contents(project/name) or ''),output=entry.pop('output'))
                meta=dict(connectorVersion=2,installed=True,enabled=False,registration=registration,
                          project=str(project),changes=changes)
                apply(project,writes,record,meta)
            except Exception:
                old['migrationError']='高级连接器迁移未完成，旧邀请已撤销。用户修改已保留，请检查项目配置。'
                save(record,json.dumps(old,ensure_ascii=False))
                raise
        elif action=='uninstall':
            record=manifest(selection)
            meta=json.loads(contents(record) or '{}',object_pairs_hook=unique)
            project=Path(meta['project'])
            if project_id(project)!=selection or not set(meta.get('changes',{})).issubset(FILES):
                raise ValueError('项目身份已变化。')
            previous=dict(meta)
            meta.update(enabled=False,installed=False)
            if previous.get('enabled') is True:
                meta.update(legacyRetired=True,legacyManualGrant=True)
            save(record,json.dumps(meta,ensure_ascii=False))
            retire_legacy()
            preserve_manual(project,previous)
            revoke_policy(project)
            changes={}
            for name,entry in meta.get('changes',{}).items():
                text=contents(project/name)
                changes[name]=dict(output=reverse(name,entry,text),before=digest(text or ''))
            apply(project,changes,record,dict(connectorVersion=2,enabled=False,installed=False,project=str(project)))
        else:
            raise ValueError('未知设置。')


def set_policy(key, config):
    import collaboration_policy
    fields={'enabled','participants','invitations','conditions','confirm','expected_revision'}
    if not isinstance(config,dict) or set(config)!=fields:
        raise ValueError('项目协作设置不完整。')
    if ROOT.resolve()!=ROOT:
        raise ValueError('工作室设置目录不可用。')
    # Same setup -> policy order as connector replacement and native admission.
    with os.fdopen(os.open(ROOT/'setup.lock',os.O_RDWR|os.O_NOFOLLOW),'r+') as guard:
        fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        meta=json.loads(contents(manifest(key)) or '{}',object_pairs_hook=unique)
        project=Path(meta['project'])
        if project_id(project)!=key:
            raise ValueError('项目身份已变化。')
        require_registered(project)
        return collaboration_policy.configure(project,**config)


def set_manual(selection, config):
    """Native-confirmed manual access, independent of connector/meeting policy."""
    import project_registry
    if (not isinstance(config,dict) or set(config)!={'manualAllowed','expectedRevision','expectedProjectID'}
            or type(config['manualAllowed']) is not bool
            or type(config['expectedRevision']) is not int
            or not isinstance(config['expectedProjectID'],str)
            or re.fullmatch('[a-f0-9]{64}',config['expectedProjectID']) is None):
        raise ValueError('手动交接与派工设置无效。')
    value=project_registry.configure(selection,manual_allowed=config['manualAllowed'],
                                     expected_revision=config['expectedRevision'],
                                     expected_project_id=config['expectedProjectID'])
    return {key:value[key] for key in ('id','revision','manualAllowed')}


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('action',choices=['retire-legacy','install','uninstall','register','policy','enable','disable','list','manual-status','manual'])
    parser.add_argument('selection',nargs='?')
    opts=parser.parse_args()
    error=''
    manual=None
    try:
        if opts.action=='manual-status':
            import project_registry
            manual=project_registry.manual_status(opts.selection)
        elif opts.action=='manual':
            data=sys.stdin.buffer.read(4097)
            if len(data)>4096:
                raise ValueError('手动交接与派工设置过大。')
            manual=set_manual(opts.selection,json.loads(data,object_pairs_hook=unique))
        elif opts.action=='policy':
            data=sys.stdin.buffer.read(65537)
            if len(data)>65536:
                raise ValueError('项目设置过大。')
            set_policy(opts.selection,json.loads(data,object_pairs_hook=unique))
        elif opts.action!='list':
            configure(opts.action,opts.selection)
    except (ValueError, OSError, KeyError, TypeError, RuntimeError) as e:
        error=str(e) if type(e) is ValueError else '无法更新项目配置，请检查文件格式、位置和访问权限。'
    result=dict(manual=manual,error=error) if opts.action in ('manual-status','manual') else dict(projects=registry(),error=error)
    print(json.dumps(result,ensure_ascii=False))
    sys.exit(1 if error else 0)
