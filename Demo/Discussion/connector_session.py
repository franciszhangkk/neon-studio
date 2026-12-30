"""Scope project MCP registrations to the GUI's lifetime.

Only a verified installation can be resumed. No project discovery or new grants.
The app is the sole writer of the stdin pipe. EOF also covers a killed GUI.
"""
import contextlib
import errno
import fcntl
import json
import os
from pathlib import Path
import re
import select
import signal
import sys
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import collaboration_client
import setup_project as setup

TOML = '.codex/config.toml'
JSON = '.agents/mcp_config.json'
HOSTS = (TOML, JSON)
NOTICE = '连接器配置已更改或项目不可访问。已保留无法核对的内容，请检查项目设置并重载原应用。'
CONFLICT = '项目配置已更改，已停止自动恢复连接器。请检查项目设置，按需重新安装。'
ERRORS = (OSError, ValueError, KeyError, TypeError, RuntimeError, AttributeError, IndexError)


def _verify(project, token, name, entry):
    """Reconstruct only our historical entries, never trust an arbitrary insert."""
    if (not isinstance(token, str) or not re.fullmatch('[a-f0-9]{32}', token)
            or not isinstance(project, Path) or not project.is_absolute()
            or name not in HOSTS or not isinstance(entry, dict)
            or not isinstance(entry.get('insert'), str) or type(entry.get('existed')) is not bool):
        raise ValueError('registration')
    insert = entry['insert']
    if name == TOML:
        lines = insert.lstrip('\n').splitlines()
        command = json.loads(lines[2].removeprefix('command = '))
        args = json.loads(lines[3].removeprefix('args = '))
    else:
        command = entry['entry']['command']
        args = entry['entry']['args']
    if (not Path(command).is_absolute() or not isinstance(args, list)
            or not Path(args[2]).is_absolute() or Path(args[2]).name != 'discuss.py'):
        raise ValueError('connector')
    conf, server = setup.connector_entries(project, token, command, args[2])
    if name == TOML:
        valid = insert in (conf, '\n\n'+conf)
    else:
        # Older installers eagerly advertised the three meeting tools.
        legacy = dict(server, tools={n: {'eager': True} for n in
                                     ('discussion_status', 'ask_colleague', 'end_discussion')})
        key = entry['key']
        value = entry['entry']
        member = {setup.NAME: value}
        if key == 'mcpServers':
            member = {key: member}
        body = '\n  '+json.dumps(member, ensure_ascii=False)[1:-1]
        blank = entry['blank']
        valid = (key in ('mcpServers', setup.NAME)
                 and any(json.dumps(value, sort_keys=True) == json.dumps(item, sort_keys=True)
                         for item in (server, legacy))
                 and (blank is None or (isinstance(blank, str) and not blank.strip()
                                        and setup.digest(blank) == entry['before']))
                 and insert in (body+'\n', body+',\n'))
    if not valid:
        raise ValueError('unrecognized connector')


def _toml_span(text, insert):
    if insert in text:
        start = text.index(insert)
        return start, start+len(insert)
    # Editors may wrap the args array, realign assignments or trim blank lines.
    # Only accept an equivalent complete table between the two original markers.
    opening, *lines, closing = insert.strip('\n').split('\n')
    begin = re.search(r'(?m)^[ \t]*'+re.escape(opening)+r'[ \t]*\r?\n', text)
    end = re.search(r'(?m)^[ \t]*'+re.escape(closing)+r'[ \t]*(?:\r?\n|\Z)', text)
    if not begin or not end or end.start() < begin.end():
        raise ValueError('edited TOML')
    actual = text[begin.end():end.start()].replace('\r\n','\n')
    original = '\n'.join(lines)+'\n'
    if actual != original:
        # A parsed table drops user comments and Python compares 115 == 115.0.
        # Preserve both kinds of edits. Do not rewrite unrelated settings.
        parsed = json.dumps(setup.load_toml(actual), sort_keys=True)
        if parsed != json.dumps(setup.load_toml(original), sort_keys=True):
            raise ValueError('edited TOML')
        if '#' in actual:
            # A project name can contain '#'. Only literal hashes in parsed
            # strings survive doubling. A comment's hash disappears instead.
            doubled = json.dumps(setup.load_toml(actual.replace('#', '##')), sort_keys=True)
            if doubled.count('#') - parsed.count('#') != actual.count('#'):
                raise ValueError('user comment in TOML')
    start = begin.start()
    if insert.startswith('\n\n'):
        separator = re.search(r'(?:\r?\n){2}\Z', text[:start])
        if separator:
            start = separator.start()
    return start, end.end()


def _remove(project, token, name, entry, text):
    _verify(project, token, name, entry)
    if text is None or (name == TOML and setup.MARK not in text and not setup.has_toml_connector(text)):
        return text, False
    if name == TOML:
        insert = entry['insert']
        if text.count(setup.MARK) != 2:
            raise ValueError('edited TOML')
        start, end = _toml_span(text, insert)
        if start and not insert.startswith('\n') and text[start-1] != '\n':
            raise ValueError('inline section')
        suffix = text[end:]
        # A setting added after the end comment can still belong to our
        # table in TOML. Removing the header would silently reassign it.
        first = next((s.strip() for s in suffix.splitlines()
                      if s.strip() and not s.lstrip().startswith('#')), '')
        if first and not first.startswith('['):
            raise ValueError('extra connector options')
        # If the original had no final newline, the connector's final line
        # break also separates a later user section or comment from that line.
        prefix = text[:start]
        # A formatter can collapse the user's final newline plus our two
        # separator lines into two. Keep the original newline if confirmed.
        if insert.startswith('\n\n') and text.startswith(('\n', '\r\n'), start):
            newline = '\r\n' if text.startswith('\r\n', start) else '\n'
            if setup.digest(prefix+newline) == entry.get('before'):
                prefix += newline
        if prefix and suffix and not prefix.endswith('\n') and not suffix.startswith(('\n', '\r\n')):
            prefix += '\r\n' if text[:end].endswith('\r\n') else '\n'
        remaining = prefix+suffix
        result = remaining if remaining or entry['existed'] else None
        if setup.has_toml_connector(result):
            raise ValueError('dependent connector section')
        setup.check_toml_change(result or '', text, entry['insert'])
        return result, True
    obj = json.loads(text, object_pairs_hook=setup.unique)
    servers = obj.get('mcpServers', {})
    if setup.NAME not in servers:
        return text, False
    if json.dumps(servers[setup.NAME], sort_keys=True) != json.dumps(entry['entry'], sort_keys=True):
        raise ValueError('edited JSON')
    del servers[setup.NAME]
    if entry['key'] == 'mcpServers' and not servers:
        obj.pop('mcpServers')
    if (setup.digest(text) == entry['after'] and entry['blank'] is not None and not obj
            and not entry['blank'].strip()):
        return entry['blank'] if entry['existed'] else None, True
    # Preserve the other settings byte-for-byte, including numbers and escapes.
    # If the document has been reformatted, locate just the one object member.
    if text.count(entry['insert']) == 1:
        result = text.replace(entry['insert'], '', 1)
        try:
            if json.loads(result, object_pairs_hook=setup.unique) == obj:
                return result, True
        except ValueError:
            pass
    top = 'mcpServers' not in obj
    i = text.index('{')+1 if top else setup.server_object_start(text)
    decoder = json.JSONDecoder()
    previous = None
    while True:
        start = i + len(text[i:])-len(text[i:].lstrip())
        padding = text[i:start]
        key, i = decoder.raw_decode(text, start)
        i = text.index(':', i)+1
        _, end = decoder.raw_decode(text, i + len(text[i:])-len(text[i:].lstrip()))
        comma = end + len(text[end:])-len(text[end:].lstrip())
        if key == ('mcpServers' if top else setup.NAME):
            if text[comma] == ',':
                end = comma+1
                # Keep one copy of the formatter's newline and indentation.
                if '\n' in padding and text.startswith(padding, end):
                    end += len(padding)
            elif previous is not None:
                start = previous
            result = text[:start]+text[end:]
            if json.loads(result, object_pairs_hook=setup.unique) != obj:
                raise ValueError('unsafe JSON')
            return result, True
        if text[comma] != ',':
            raise ValueError('missing JSON member')
        previous, i = comma, comma+1


def _identity(project):
    return setup.file_identity(project.lstat())


def detach(project, record, meta):
    changes = dict(meta.get('changes', {}))
    if not any(name in changes for name in HOSTS):
        return
    restored = {}
    for name in HOSTS:
        if name not in changes:
            continue
        try:
            text = setup.contents(project/name)
            clean, ours = _remove(project, meta.get('registration'), name, changes[name], text)
            if ours:
                # Cleanup is independent per host. Never reintroduce a
                # removed registration if the other file is read-only.
                restored[name] = setup.replace_rule(project/name, text, clean)
            del changes[name]
        except ERRORS:
            # A conflict on one provider must not leave the other registered.
            continue
    result = dict(meta, changes=changes)
    migrating = result.pop('upgradingV2', False) is True
    if (meta.get('connectorVersion') == setup.CONNECTOR_VERSION
            and (meta.get('installed') is True or migrating)
            and meta.get('enabled') is False and len(restored) == len(HOSTS)):
        if migrating:
            result.update(installed=True,registration=uuid.uuid4().hex)
        result['projectIdentity'] = _identity(project)
        result['parkedConnector'] = dict(files=restored,
            folders={n: _identity((project/n).parent) for n in HOSTS})
        result.pop('connectorError', None)
    elif migrating or meta.get('installed') is True or any(n in changes for n in HOSTS):
        # Never put back a manually removed registration or replace a custom one.
        result.update(installed=False, connectorError=NOTICE)
        result.pop('parkedConnector', None)
    elif not any(n in changes for n in HOSTS):
        result.pop('connectorError', None)
    if result != meta:
        setup.save(record, json.dumps(result, ensure_ascii=False))


def attach(project, record, meta):
    parked = meta.get('parkedConnector')
    if not parked or meta.get('installed') is not True:
        return
    setup.require_registered(project, meta['registration'], active=False)
    if meta['projectIdentity'] != _identity(project) or any(n in meta['changes'] for n in HOSTS):
        raise ValueError('project changed')
    originals = {}
    for name in HOSTS:
        path = project/name
        try:
            if _identity(path.parent) != parked['folders'][name]:
                raise ValueError('configuration directory changed')
        except FileNotFoundError as exc:
            project.stat()  # A missing volume is retryable.
            raise ValueError('configuration directory removed') from exc
        originals[name] = setup.contents(path)
        current = _identity(path) if originals[name] is not None else None
        if parked['files'][name] != current:
            project.stat()
            raise ValueError('configuration removed, created or replaced')
    # The legacy install path can replace an exact demo config. Never do
    # this in the unattended resume path.
    if setup.has_toml_connector(originals[TOML]):
        raise ValueError('existing user connector')
    changes = setup.edits(project, meta['registration'], originals)
    for name in HOSTS:
        changes[name]['expectedIdentity'] = parked['files'][name]
    result = dict(meta, changes={**meta['changes'], **changes})
    result.pop('parkedConnector')
    result.pop('connectorError', None)
    setup.apply(project, changes, record, result)


def sync(active):
    """Caller holds setup.lock. One unavailable volume cannot block other projects."""
    for record in setup.ROOT.glob('*.json'):
        if not re.fullmatch('[a-f0-9]{64}', record.stem):
            continue
        meta = None
        try:
            meta = json.loads(setup.contents(record), object_pairs_hook=setup.unique)
            if not isinstance(meta, dict):
                continue
            if active and not meta.get('parkedConnector'):
                continue
            if not active and not any(n in meta.get('changes', {}) for n in HOSTS):
                continue
            project = setup.registered_project(record, meta)
            (attach if active else detach)(project, record, meta)
        except ERRORS as exc:
            if not isinstance(meta, dict):
                continue
            result = dict(meta, connectorError=NOTICE)
            if active and (not isinstance(exc, OSError) or exc.errno in (errno.ELOOP, errno.ENOTDIR)):
                # A deleted config, replaced project or custom service ends
                # auto-resume. Recreating a file later is not new consent.
                result.pop('parkedConnector', None)
                result.update(installed=False, connectorError=CONFLICT)
            if result != meta:
                with contextlib.suppress(*ERRORS):
                    setup.save(record, json.dumps(result, ensure_ascii=False))


def session_open():
    with setup.open_lock('session.lock') as guard:
        try:
            fcntl.flock(guard, fcntl.LOCK_SH | fcntl.LOCK_NB)
        except BlockingIOError:
            return collaboration_client.active_instance() is not None
    return False


def runtime_hint(previous=None, *, closing=False):
    """Expose only the owning app's bundled Python to the opt-in Harness preset.

    This hint carries no grant. It is valid only for the current local socket.
    Never overwrite a file that is not our own small, fixed-format hint.
    """
    path = collaboration_client.ROOT/'deepseek-runtime.json'
    try:
        if closing and previous is None:
            return
        old = setup.contents(path)
        if closing:
            if old == previous:
                setup.replace_rule(path, old, None)
            return
        instance = collaboration_client.active_instance()
        executable = Path(sys.executable).resolve(strict=True)
        if (not instance or not executable.is_absolute() or not executable.is_file()
                or executable.parts[-5:] != ('Contents','Resources','Python','bin','python3')
                or not (executable.parents[2]/'BundledPython.required').is_file()):
            return previous
        if old is not None:
            hint = json.loads(old, object_pairs_hook=setup.unique)
            if (not isinstance(hint,dict) or set(hint) != {'version','python','socketDevice','socketInode'}
                    or type(hint['version']) is not int or hint['version'] != 1
                    or not isinstance(hint['python'],str)
                    or not hint['python'].endswith('/Contents/Resources/Python/bin/python3')
                    or not all(isinstance(hint[k],str) and hint[k].isdigit() for k in ('socketDevice','socketInode'))
                    or path.lstat().st_mode & 0o7777 != 0o600):
                return previous
        current = json.dumps(dict(version=1,python=str(executable),
                                  socketDevice=str(instance[0]),socketInode=str(instance[1])))
        setup.replace_rule(path, old, current)
        return current
    except ERRORS:
        # A missing/unsafe preset must not disable the other connectors.
        return previous


def run():
    # Wake select on SIGTERM without interrupting a multi-file transaction.
    # There is no polling or background daemon after the GUI closes.
    read_end, write_end = os.pipe()
    os.set_blocking(write_end, False)
    def request_stop(*_):
        with contextlib.suppress(BlockingIOError):
            os.write(write_end, b'x')
    old = signal.signal(signal.SIGTERM, request_stop)
    try:
        with setup.open_lock('session.lock') as owner:
            setup.wait_lock(owner)
            wake = [sys.stdin.buffer, read_end]
            attaching = False
            hint = None
            def stopped(timeout):
                ready = select.select(wake, [], [], timeout)[0]
                if read_end in ready:
                    return True
                # EOF means the GUI exited. A wake after sleep requests a
                # refresh of the socket identity, without a project rewrite.
                return sys.stdin.buffer in ready and not os.read(sys.stdin.fileno(), 1024)
            try:
                with setup.setup_guard():
                    if not collaboration_client.active_instance() or stopped(0):
                        return
                    attaching = True
                    sync(True)
                if not stopped(0):
                    hint = runtime_hint()
                    print('ready', flush=True)
                    while not stopped(None):
                        hint = runtime_hint(hint)
            finally:
                runtime_hint(hint, closing=True)
                if attaching:
                    # Do not abandon registration removal behind an in-flight
                    # install. The GUI itself only waits briefly at shutdown.
                    with setup.open_lock('setup.lock') as guard:
                        fcntl.flock(guard, fcntl.LOCK_EX)
                        sync(False)
    finally:
        signal.signal(signal.SIGTERM, old)
        os.close(write_end)
        os.close(read_end)


if __name__ == '__main__':
    run()
