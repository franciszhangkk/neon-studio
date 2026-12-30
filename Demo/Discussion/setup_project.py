"""Explicit project connector installation, separate from manual access and consent.

New connectors never write AGENTS rules. Legacy enabled stays false so an old
resident executor cannot treat the new installation as its permission.
"""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import sys
import time
import uuid
import unicodedata

# Release builds carry Python 3.11+ with the standard parser. The macOS
# developer interpreter (3.9) ships the same parser in its bundled pip.
try:
    import tomllib
except ImportError:
    try:
        import tomli as tomllib
    except ImportError:
        try:
            from pip._vendor import tomli as tomllib
        except ImportError:
            tomllib=None

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
ROOT = Path.home()/'Library/Application Support/NeonStudio/Cooperation'
FILES = ('AGENTS.md','AGENTS.override.md','.codex/config.toml','.agents/mcp_config.json')
MARK = 'neon-studio:cooperation'
NAME = 'neon_studio'
# Old resident clients authorize every installed v2 registration, including
# requests without tokens. They must never see v2 again after migration.
CONNECTOR_VERSION = 3
RULE_FILES = FILES[:2]
# SHA-256 of the complete historical rules(), including both comments and
# its final LF, without the optional two separating newlines. Neither a local
# manifest's "insert" nor a comment alone establishes authorship.
LEGACY_RULE_HASHES = frozenset({
    # 1.0.0 ZIP / 11:01 DMG, with and without the Codex answer channel.
    '6e72fa5e38f32ee92455e7864832b3f04c5973928654525b6f55a1eb7f885c84',
    '0fd5e43eb3c46fed04c3f10a85db8b5e41d85abf746ed3c0ab0889e1e442bafd',
    # 1.0.0 13:32 through Build 13, 1.1–1.2 (feec1f8).
    'c3ef69d22f35a35d0cc5b37ee0f6175686c90ce7b9278823738b6aa61765cfbb',
    '135c476dd47e8188e60b033c09b6e8800888a63edd1f14442925c737f94ea6da',
    # Earlier project connector and the transitional DeepSeek connector.
    'a02260b3ed33ec215eb660c5bb01aaee321c8e0fd3218e7109d3a4d03ecab7bb',
    '0efe3c5ccaeca584ade68805795a2c4e5957efc7b0d5e03d5a24c27a1b21b3e3',
    '4664974586986ff31c28d8d7f898e8e0c084fb350e49de3bfddcaba070e4ab63',
})
RULE_WARNING = '未能安全清理旧 AGENTS 协作规则，已保留有冲突的文件。请检查项目访问权限或自定义内容，工作室将在下次启动时重试。'


def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()


def project_id(project):
    return digest(unicodedata.normalize('NFC',str(project.resolve())))


def file_identity(info):
    return [info.st_dev,info.st_ino,getattr(info,'st_birthtime',None)]


def registered_project(record,meta):
    """Only an existing canonical directory bound to this record is writable."""
    raw=meta.get('project') if isinstance(meta,dict) else None
    if not isinstance(raw,str) or not raw.startswith('/') or any(ord(c)<32 for c in raw):
        raise ValueError('无效项目路径。')
    try:
        project=Path(raw).resolve(strict=True)
    except RuntimeError as exc:
        raise ValueError('项目路径无法验证。') from exc
    if (str(project)!=raw or not project.is_dir() or project in (Path.home().resolve(),Path('/'))
            or manifest(project_id(project))!=record
            or ('projectIdentity' in meta and meta['projectIdentity']!=file_identity(project.stat()))):
        raise ValueError('项目身份已变化。')
    return project


FILE_LIMIT=2_000_000
PROTECTED_FLAGS=sum(getattr(stat,name,0) for name in
    ('UF_IMMUTABLE','UF_APPEND','SF_IMMUTABLE','SF_APPEND','UF_NOUNLINK','SF_NOUNLINK','SF_SNAPSHOT')) | (
    getattr(stat,'SF_RESTRICTED',0x80000) if sys.platform=='darwin' else 0)


@contextlib.contextmanager
def _directory(path,create=False):
    """Pin each component, including the parent of a missing output folder."""
    if not path.is_absolute() or '..' in path.parts or path.resolve()!=path:
        raise ValueError('配置目录位置无效或包含符号链接。')
    flags=os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW
    fd=os.open('/',flags)
    try:
        for i,part in enumerate(path.parts[1:],1):
            if create and i==len(path.parts)-1:
                with contextlib.suppress(FileExistsError):
                    os.mkdir(part,mode=0o700,dir_fd=fd)
            child=os.open(part,flags,dir_fd=fd)
            os.close(fd)
            fd=child
        yield fd
    finally:
        os.close(fd)


def _same_file(directory,name,info):
    now=os.stat(name,dir_fd=directory,follow_symlinks=False)
    if (not os.path.samestat(now,info) or now.st_nlink!=1 or now.st_ctime_ns!=info.st_ctime_ns
            or now.st_mtime_ns!=info.st_mtime_ns or now.st_size!=info.st_size):
        raise ValueError('配置文件刚刚发生变化，未覆盖。')


def open_lock(name):
    """Return a private, validated lock file. The caller owns flock and close."""
    if name not in ('session.lock','setup.lock'):
        raise ValueError('无效的锁文件。')
    with _directory(ROOT) as directory:
        owner=os.fstat(directory)
        if owner.st_uid!=os.geteuid() or stat.S_IMODE(owner.st_mode)!=0o700:
            raise ValueError('工作室设置目录必须由当前用户专用。')
        fd=os.open(name,os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW|os.O_NONBLOCK,0o600,dir_fd=directory)
        try:
            info=os.fstat(fd)
            if (not stat.S_ISREG(info.st_mode) or info.st_uid!=os.geteuid()
                    or stat.S_IMODE(info.st_mode)!=0o600 or info.st_nlink!=1 or info.st_size):
                raise ValueError('工作室设置锁文件不安全。')
            _same_file(directory,name,info)
            return os.fdopen(fd,'r+')
        except BaseException:
            os.close(fd)
            raise


def _read_checked(directory,name,source):
    info=os.fstat(source.fileno())
    if (not stat.S_ISREG(info.st_mode) or info.st_size>FILE_LIMIT or info.st_nlink!=1
            or info.st_uid!=os.geteuid()):
        raise ValueError('配置必须是当前用户的普通文件且不超过 2 MB。')
    data=source.read(FILE_LIMIT+1)
    if len(data)!=info.st_size:
        raise ValueError('配置文件刚刚发生变化。')
    _same_file(directory,name,info)
    return data.decode('utf-8'),info


def contents(path):
    try:
        with _directory(path.parent) as directory:
            fd=os.open(path.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory)
            with os.fdopen(fd,'rb') as stream:
                return _read_checked(directory,path.name,stream)[0]
    except FileNotFoundError:
        return None


def save(path,text):
    # App-private settings use the same atomic writer as project files.
    replace_rule(path,contents(path),text)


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


def connector_ready(meta):
    """An installed connector can still be waiting for its project to return."""
    return 'parkedConnector' not in meta and not meta.get('connectorError')


def require_registered(project, registration=None, *, active=None):
    # Old discuss.py lazily imports this module on the first real call.
    # Reject its signature even if an upgrade replaced the module in place.
    if type(active) is not bool:
        raise RuntimeError('项目高级连接器未安装或版本已变化，请在工作室更新连接器。基础监控不受影响。')
    try:
        key=project_id(project)
        m=json.loads(contents(manifest(key)) or '{}',object_pairs_hook=unique)
        if (m.get('connectorVersion')==CONNECTOR_VERSION and type(m.get('connectorVersion')) is int
                and m.get('installed') is True and m.get('enabled') is False
                and not m.get('upgradingV2')
                and (not active or connector_ready(m))
                and isinstance(m.get('registration'),str) and re.fullmatch('[a-f0-9]{32}',m['registration'])
                and registered_project(manifest(key),m).samefile(project)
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
                require_registered(p,active=False)
                current=True
            except RuntimeError:
                pass
            ready=current and connector_ready(m)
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
                active=bool(ready and policy and policy['enabled']),connectorInstalled=current,connectorReady=ready,
                legacy=not current and bool(m.get('legacyRetired') or m.get('changes')),policyStatus=status['status'],manualAllowed=manual,
                policy={k:v for k,v in policy.items() if k not in ('project','id')} if policy else None,
                migrationError=' '.join(v for v in (m.get('migrationError'),m.get('rulesError'),m.get('connectorError')) if isinstance(v,str) and v)))
        except (OSError,ValueError,KeyError,TypeError,RuntimeError):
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


def connector_entries(project,registration,command,script):
    def args(host):
        return ['-I','-B',script,'--project',str(project),'--host',host,
                '--registration',registration,'serve']
    conf = ('# '+MARK+'\n[mcp_servers.neon_studio]\ncommand = '+json.dumps(command,ensure_ascii=False)+'\nargs = '+
            json.dumps(args('codex'),ensure_ascii=False)+'\ntool_timeout_sec = 115\n# /'+MARK+'\n')
    return conf, dict(command=command,args=args('gemini'),timeoutSeconds=115)


def load_toml(text):
    if tomllib is None:
        raise ValueError('无法校验 Codex 配置，请使用工作室内置运行环境。')
    try:
        return tomllib.loads(text)
    except (ValueError,RecursionError) as exc:
        raise ValueError('Codex 配置格式不兼容，已保留原文件。') from exc


def has_toml_connector(text):
    # Neither a comment, a path nor a longer server name declares our table.
    servers=load_toml(text or '').get('mcp_servers')
    return isinstance(servers,dict) and NAME in servers


def check_toml_change(before,after,insert):
    """Adding (or reversing) exactly one table must leave all other options intact."""
    original=load_toml(before)
    updated=load_toml(after)
    expected=load_toml(insert)['mcp_servers'][NAME]
    servers=updated.get('mcp_servers')
    if not isinstance(servers,dict) or servers.pop(NAME,None)!=expected:
        raise ValueError('Codex 工具配置已被编辑，未覆盖。')
    if not servers and 'mcp_servers' not in original:
        del updated['mcp_servers']
    if original!=updated:
        raise ValueError('此操作会修改其他 Codex 设置，已保留原文件。')


def edits(project,registration,originals=None):
    originals=originals or {}
    def current(name):
        return originals[name] if name in originals else contents(project/name)
    command=python_command()
    conf,mcp=connector_entries(project,registration,command,str(HERE/'discuss.py'))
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
                if has_toml_connector(text) or re.search(r'(?m)^\s*mcp_servers\s*=',text):
                    raise ValueError('已有同名 Codex 工具或内联设置，保留原配置。')
            if MARK in text:
                raise ValueError('已存在协作规则，请先停用旧配置。')
            injected=('\n\n' if text else '')+addition
            new=text+injected
            check_toml_change(text,new,injected)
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


def _rule_snapshot(text):
    # A checkout or editor may change the UTF-8 BOM, line endings or closing LF.
    normalized=text.removeprefix('\ufeff').replace('\r\n','\n')
    if normalized.endswith('<!-- /neon-studio:cooperation -->'):
        normalized+='\n'
    return digest(normalized)


def _rule_receipt(original,entry):
    """Remember the known revisions only, never store the user's instructions."""
    receipt={}
    if original and MARK in original:
        receipt['seen']=_rule_snapshot(original)
    if isinstance(entry,dict) and isinstance(entry.get('insert'),str):
        for key in ('before','after'):
            if isinstance(entry.get(key),str) and re.fullmatch('[0-9a-f]{64}',entry[key]):
                receipt[key]=entry[key]
        receipt['separator']=entry['insert'].startswith('\n\n')
        receipt['created']=entry.get('existed') is False and receipt.get('before')==digest('')
    return receipt


def without_legacy_rule(text,entry,*,receipt=None):
    if not text or MARK not in text:
        return text
    if text.count(MARK)!=2:
        raise ValueError('旧协作标记不完整或有多处，未覆盖。')
    # Parse Markdown without its encoding marker so first-line fences count.
    body=text.removeprefix('\ufeff')
    block=re.search(r'(?ms)^<!-- neon-studio:cooperation -->\r?\n.*?^<!-- /neon-studio:cooperation -->(?:\r?\n|\Z)',body)
    if not block:
        raise ValueError('旧协作标记不完整或有多处，未覆盖。')
    rule=block[0].replace('\r\n','\n').removesuffix('\n')+'\n'
    if digest(rule) not in LEGACY_RULE_HASHES:
        raise ValueError('旧协作规则已被编辑，未覆盖。')
    before,after=body[:block.start()],body[block.end():]
    # An exact copy in a fenced Markdown example belongs to the user.
    fence=None
    for line in before.splitlines():
        match=re.match(r'^ {0,3}(`{3,}|~{3,})(.*)',line)
        if match:
            if fence is None:
                fence=match[1]
            elif match[1].startswith(fence) and not match[2].strip():
                fence=None
    if fence is not None:
        raise ValueError('旧协作规则已被编辑，未覆盖。')
    if text.startswith('\ufeff'):
        before='\ufeff'+before
    if receipt is not None:
        if (not isinstance(receipt,dict) or
                (digest(text)!=receipt.get('after') and
                 _rule_snapshot(text) not in (receipt.get('seen'),receipt.get('after')))):
            raise ValueError('旧协作规则已被编辑，未覆盖。')
        # Reconstruct only a verified product block from a revision we know.
        entry=dict(insert=('\n\n' if receipt.get('separator') is True else '')+rule,
                   existed=receipt.get('created') is not True,
                   before=receipt.get('before'),after=receipt.get('after'))
    if entry is not None:
        insert=entry.get('insert') if isinstance(entry,dict) else None
        if insert not in (rule,'\n\n'+rule):
            raise ValueError('登记的旧协作规则与项目不一致，未覆盖。')
        # Only reverse the exact separator that our installer appended.
        if insert.startswith('\n\n'):
            for newline in ('\n','\r\n'):
                if before.endswith(newline*2):
                    prefix=before.removesuffix(newline*2)
                    if entry.get('before') in (digest(prefix),digest(prefix.replace('\r\n','\n'))):
                        before=prefix
                        # An instruction appended after installation started on
                        # its own line. Don't join it to an unterminated prefix.
                        if (prefix not in ('','\ufeff') and not prefix.endswith(('\n','\r'))
                                and after and not after.startswith(('\n','\r'))):
                            before+=newline
                    break
        if (before in ('','\ufeff') and not after and entry.get('existed') is False
                and entry.get('before')==digest('') and entry.get('after')==digest(rule)):
            return None
    return before+after


def _preserve_attributes(source,target,info):
    if os.fstat(target).st_gid!=info.st_gid:
        os.fchown(target,-1,info.st_gid)
    os.fchmod(target,stat.S_IMODE(info.st_mode))
    if sys.platform=='darwin':
        # Copy ACLs and extended attributes, not COPYFILE_STAT. A concurrent
        # chflags on the source must never lock the temporary file in place.
        import ctypes
        libc=ctypes.CDLL(None,use_errno=True)
        fcopyfile=libc.fcopyfile
        fcopyfile.argtypes=[ctypes.c_int,ctypes.c_int,ctypes.c_void_p,ctypes.c_uint32]
        fcopyfile.restype=ctypes.c_int
        if fcopyfile(source,target,None,5)!=0:  # COPYFILE_ACL | COPYFILE_XATTR
            raise OSError('配置文件属性无法保留。')
        # Protective SF_* flags were already rejected above; unprivileged
        # processes can only restore user-space flags (lower 16 bits).
        user_flags=getattr(info,'st_flags',0) & 0xFFFF
        if user_flags:
            fchflags=libc.fchflags
            fchflags.argtypes=[ctypes.c_int,ctypes.c_uint32]
            fchflags.restype=ctypes.c_int
            if fchflags(target,user_flags)!=0:
                raise OSError('配置文件标志无法保留。')


def replace_rule(path,original,output,*,expected_identity=None):
    """Create or compare and replace relative to a pinned directory."""
    if output==original:
        return
    if output is not None and len(output.encode())>FILE_LIMIT:
        raise ValueError('更新后的配置文件超过 2 MB，未覆盖。')
    with _directory(path.parent,create=original is None) as directory,contextlib.ExitStack() as stack:
        if original is not None:
            fd=os.open(path.name,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK,dir_fd=directory)
            source=stack.enter_context(os.fdopen(fd,'rb'))
            fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
            current,info=_read_checked(directory,path.name,source)
            if (not info.st_mode & stat.S_IWUSR or info.st_mode & (stat.S_ISUID|stat.S_ISGID)
                    or getattr(info,'st_flags',0) & PROTECTED_FLAGS):
                raise ValueError('配置文件无法安全更新。')
            if current!=original or (expected_identity is not None and file_identity(info)!=expected_identity):
                raise ValueError('配置文件内容已变化。')
            if output is None:
                _same_file(directory,path.name,info)
                os.unlink(path.name,dir_fd=directory)
                return
        name='.neon-'+uuid.uuid4().hex
        target=os.open(name,os.O_WRONLY|os.O_CREAT|os.O_EXCL|os.O_NOFOLLOW,0o600,dir_fd=directory)
        try:
            with os.fdopen(target,'wb') as stream:
                stream.write(output.encode())
                stream.flush()
                if original is not None:
                    _preserve_attributes(fd,target,info)
                os.fsync(target)
                _same_file(directory,name,os.fstat(target))
                if not os.path.samestat(path.parent.stat(),os.fstat(directory)) or path.parent.resolve(strict=True)!=path.parent:
                    raise ValueError('配置目录已变化。')
                if original is None:
                    # Publish atomically and never clobber a concurrent creation.
                    os.link(name,path.name,src_dir_fd=directory,dst_dir_fd=directory,follow_symlinks=False)
                else:
                    _same_file(directory,path.name,info)
                    os.replace(name,path.name,src_dir_fd=directory,dst_dir_fd=directory)
                return file_identity(os.fstat(target))
        finally:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(name,dir_fd=directory)


def clean_legacy_rules(project,record,meta):
    """After initial cleanup, revisit only known files to catch restored copies."""
    changes=meta.get('changes',{})
    # Tombstones after uninstall have no registration. Failed or malformed
    # installations are not a grant to search a user's instructions either.
    token=meta.get('registration')
    if not isinstance(token,str) or not re.fullmatch('[a-f0-9]{32}',token):
        return meta
    if not isinstance(changes,dict):
        raise ValueError('旧配置记录不可识别。')
    receipts=meta.get('rulesReceipts',{})
    if not isinstance(receipts,dict):
        raise ValueError('旧配置记录不可识别。')
    receipts=dict(receipts)
    updated=dict(meta)
    remaining=dict(changes)
    failed=False
    for name in RULE_FILES:
        entry=changes.get(name)
        if name not in changes and (meta.get('rulesVersion')==1 or name in receipts):
            if not receipts.get(name):
                continue
        try:
            path=project/name
            original=contents(path)
            output=without_legacy_rule(original,entry,receipt=receipts.get(name) if name not in changes else None)
            if output!=original:
                replace_rule(path,original,output)
            if name in changes or name not in receipts:
                receipts[name]=_rule_receipt(original,entry)
            remaining.pop(name,None)
        except (OSError,ValueError,RuntimeError):
            failed=True
    if 'changes' in updated:
        updated['changes']=remaining
    if receipts:
        updated['rulesReceipts']=receipts
    if failed:
        updated['rulesError']=RULE_WARNING
    else:
        updated.pop('rulesError',None)
        updated['rulesVersion']=1
    if updated!=meta:
        save(record,json.dumps(updated,ensure_ascii=False))
    return updated


def reverse(name,entry,text,*,project=None,registration=None):
    if name in RULE_FILES:
        return without_legacy_rule(text,entry)
    # Explicit reinstall and uninstall use exactly the same checked removal
    # as session shutdown. Never restore arbitrary text supplied by a receipt.
    import connector_session
    try:
        clean,_=connector_session._remove(project,registration,name,entry,text)
        return clean
    except connector_session.ERRORS as exc:
        raise ValueError('连接器配置与原登记不一致，已保留原文件。') from exc


def apply(project,changes,record,meta):
    done=[]
    try:
        for name,change in changes.items():
            path=project/name
            old=contents(path)
            if (digest(old or '')!=change['before'] or
                    (not old and 'existed' in change and change['existed']!=(old is not None))):
                raise ValueError('配置刚刚发生变化，未覆盖。')
            output=change.pop('output')
            if old==output:
                continue
            identity=change.pop('expectedIdentity',None)
            if identity is not None:
                replace_rule(path,old,output,expected_identity=identity)
            else:
                replace_rule(path,old,output)
            done.append((path,old,output))
        save(record,json.dumps(meta,ensure_ascii=False))
    except Exception:
        for path,old,output in reversed(done):
            try:
                if contents(path)==output:
                    replace_rule(path,output,old)
            except (OSError,ValueError,RuntimeError):
                # A later user edit must win, even during rollback.
                continue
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


def wait_lock(guard,timeout=5.0):
    """A previous GUI's EOF cleanup may still be finishing during a relaunch."""
    deadline=time.monotonic()+timeout
    while True:
        try:
            fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
            return
        except BlockingIOError:
            if time.monotonic()>=deadline:
                raise ValueError('项目设置正忙，请稍后重试。') from None
            time.sleep(.025)


@contextlib.contextmanager
def setup_guard(retiring=False):
    with contextlib.ExitStack() as stack:
        if retiring:
            # Take both locks in the worker's order. Never retire another
            # instance's project registrations or its live preset.
            import collaboration_client
            def check_stopped():
                if (collaboration_client.ROOT.parent==ROOT.parent
                        and collaboration_client.active_instance() is not None):
                    raise ValueError('工作室正在使用项目连接器，未执行迁移。')
            check_stopped()
            wait_lock(stack.enter_context(open_lock('session.lock')))
        wait_lock(stack.enter_context(open_lock('setup.lock')))
        if retiring:
            check_stopped()
        yield


def configure(action,selection,*,preset_home=None):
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
    with setup_guard(retiring=action=='retire-legacy'):
        if action=='retire-legacy':
            import connector_session
            errors=[]
            try:
                retire_legacy()
            except (OSError,ValueError,RuntimeError):
                # Keep the service disabled, but continue removing known
                # prompts and revoking independent project registrations.
                errors.append('paused')
            for record in sorted(ROOT.glob('*.json')):
                if not re.fullmatch('[a-f0-9]{64}',record.stem):
                    continue
                try:
                    old=json.loads(contents(record) or '{}',object_pairs_hook=unique)
                    if not isinstance(old,dict) or type(old.get('enabled')) is not bool or not old.get('project'):
                        continue
                except (OSError,ValueError,TypeError,RuntimeError):
                    errors.append(record.stem)
                    continue
                # Revoke even if a removable drive is disconnected. Never use
                # an unavailable/redirected directory for a grant or a write.
                if old['enabled'] or (old.get('connectorVersion')==2 and old.get('installed') is True):
                    if old['enabled']:
                        old.update(enabled=False,installed=False,legacyRetired=True,legacyManualGrant=True,
                            migrationError='旧邀请入口已撤销，需显式迁移高级连接器。在途请求尚需核验，监控照常。')
                    else:
                        # Keep the previous token exclusively for validating
                        # the old configuration. Reissue only after removal.
                        old.update(connectorVersion=CONNECTOR_VERSION,installed=False)
                        if (isinstance(old.get('changes'),dict)
                                and all(n in old['changes'] for n in connector_session.HOSTS)):
                            old['upgradingV2']=True
                        else:
                            old.pop('parkedConnector',None)
                            old['connectorError']=connector_session.CONFLICT
                    try:
                        save(record,json.dumps(old,ensure_ascii=False))
                    except (OSError,ValueError):
                        errors.append(record.stem)
                        continue
                try:
                    project=registered_project(record,old)
                except (OSError,ValueError):
                    continue
                try:
                    preserve_manual(project,old)
                except (OSError,ValueError,KeyError,TypeError,RuntimeError):
                    errors.append(record.stem)
                try:
                    old=clean_legacy_rules(project,record,old)
                except (OSError,ValueError,RuntimeError):
                    # A failed local cleanup stays pending, independently of
                    # revocation and other projects' collaboration service.
                    continue
            connector_session.sync(False)
            warning=''
            if preset_home is not None:
                import preset_cleanup
                if not preset_cleanup.clean_preset(preset_home):
                    warning='旧 DeepSeek 预设未能安全更新，请检查自定义内容并重装预设。'
            if errors:
                raise ValueError('部分旧邀请记录未能完成撤销或手动许可保留，新协作服务暂不启动。请检查本机设置。')
            if warning:
                return warning
        elif action in ('install','session-install'):
            if action=='session-install':
                import connector_session
                if not connector_session.session_open():
                    raise ValueError('工作室协作服务尚未就绪，未修改项目。')
            if isinstance(selection,str) and re.fullmatch('[a-f0-9]{64}',selection):
                selected=json.loads(contents(manifest(selection)) or '{}',object_pairs_hook=unique)
                project=registered_project(manifest(selection),selected)
            else:
                project=Path(selection).resolve(strict=True)
            if not project.is_dir() or project in (Path.home(),Path('/')) or any(ord(c)<32 for c in str(project)):
                raise ValueError('请选择单独的项目文件夹。')
            record=manifest(project_id(project))
            old=json.loads(contents(record) or '{}',object_pairs_hook=unique)
            retire_legacy()
            registered=False
            try:
                require_registered(project,active=False)
                registered=True
            except RuntimeError:
                pass
            if (registered
                    and set(old.get('changes',{}))=={'.codex/config.toml','.agents/mcp_config.json'}
                    and all(digest(contents(project/n) or '')==v['after'] for n,v in old.get('changes',{}).items())):
                # An explicit reinstall must also refresh a relocated script or
                # a newly bundled interpreter. Matching file hashes only prove
                # that the old connector was not edited, not that it is current.
                originals={name:reverse(name,entry,contents(project/name),project=project,registration=old.get('registration'))
                           for name,entry in old['changes'].items()}
                current=edits(project,old['registration'],originals)
                if all(entry['output']==contents(project/name) for name,entry in current.items()):
                    return
            # Revoke before touching project files, even if cleanup later fails.
            previous=dict(old)
            old.pop('upgradingV2',None)
            old.update(enabled=False,installed=False,project=str(project))
            if previous.get('enabled') is True:
                old.update(legacyRetired=True,legacyManualGrant=True)
            save(record,json.dumps(old,ensure_ascii=False))
            try:
                preserve_manual(project,previous)
                revoke_policy(project)
                if not set(old.get('changes',{})).issubset(FILES):
                    raise ValueError('项目旧配置记录不可识别，已停止迁移。')
                snapshot={name:contents(project/name) for name in old.get('changes',{})}
                clean={name:reverse(name,entry,snapshot[name],project=project,registration=old.get('registration'))
                       for name,entry in old.get('changes',{}).items()}
                registration=uuid.uuid4().hex
                changes=edits(project,registration,clean)
                writes={name:dict(before=digest(snapshot[name] or ''),existed=snapshot[name] is not None,output=text)
                        for name,text in clean.items()}
                for name,entry in changes.items():
                    before=digest(snapshot[name] or '') if name in snapshot else entry['before']
                    existed=snapshot[name] is not None if name in snapshot else entry['existed']
                    writes[name]=dict(before=before,existed=existed,output=entry.pop('output'))
                meta=dict(connectorVersion=CONNECTOR_VERSION,installed=True,enabled=False,registration=registration,
                          project=str(project),projectIdentity=file_identity(project.stat()),changes=changes)
                for field in ('rulesVersion','rulesReceipts'):
                    if field in old:
                        meta[field]=old[field]
                apply(project,writes,record,meta)
            except Exception:
                old['migrationError']='高级连接器迁移未完成，旧邀请已撤销。用户修改已保留，请检查项目配置。'
                save(record,json.dumps(old,ensure_ascii=False))
                raise
        elif action=='uninstall':
            record=manifest(selection)
            meta=json.loads(contents(record) or '{}',object_pairs_hook=unique)
            project=registered_project(record,meta)
            if not set(meta.get('changes',{})).issubset(FILES):
                raise ValueError('项目身份已变化。')
            previous=dict(meta)
            meta.pop('upgradingV2',None)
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
                clean=reverse(name,entry,text,project=project,registration=meta.get('registration'))
                changes[name]=dict(output=clean,before=digest(text or ''),existed=text is not None)
            apply(project,changes,record,dict(connectorVersion=CONNECTOR_VERSION,enabled=False,installed=False,project=str(project)))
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
    with setup_guard():
        meta=json.loads(contents(manifest(key)) or '{}',object_pairs_hook=unique)
        project=Path(meta['project'])
        if project_id(project)!=key:
            raise ValueError('项目身份已变化。')
        require_registered(project,active=False)
        if config['enabled'] is not False and not connector_ready(meta):
            raise ValueError('项目连接器尚未恢复，请重新打开工作室后再开启协作。')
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
    parser.add_argument('action',choices=['retire-legacy','install','session-install','uninstall','register','policy','enable','disable','list','manual-status','manual'])
    parser.add_argument('selection',nargs='?')
    opts=parser.parse_args()
    error=''
    warning=''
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
            # The legacy CLI names must not bypass the GUI lifetime check.
            action='session-install' if opts.action in ('enable','install') else opts.action
            warning=configure(action,opts.selection,preset_home=Path.home()) or ''
    except (ValueError, OSError, KeyError, TypeError, RuntimeError) as e:
        error=str(e) if type(e) is ValueError else '无法更新项目配置，请检查文件格式、位置和访问权限。'
    result=dict(manual=manual,error=error) if opts.action in ('manual-status','manual') else dict(projects=registry(),error=error)
    if warning:
        result['warning']=warning
    print(json.dumps(result,ensure_ascii=False))
    sys.exit(1 if error else 0)
