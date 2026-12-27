"""Observe approvals on the desktop's existing official app-server connection.

This client never starts a turn, clones history, changes thread permissions, or
answers a request without a current matching click. Leaving it merely detaches
the observer; the original Codex client remains in charge of its pending work.
"""
import argparse
import contextlib
import json
import os
from pathlib import Path
import re
import signal
import stat
import subprocess
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispatch_approvals as shared
import dispatch_io
from codex_desktop_relay import validate_control_socket, websocket_command

ROOT = Path.home()/'Library/Application Support/NeonStudio/CodexApprovalRelays'
OFFICIAL_CLI = {
    Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'),
    Path('/Applications/Codex.app/Contents/Resources/codex'),
}
SERVER_EXECUTABLES = {
    Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'):
        Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex'),
    Path('/Applications/Codex.app/Contents/Resources/codex'):
        Path('/Applications/Codex.app/Contents/Resources/codex'),
}
SOCKET_ROOT = Path('/private/tmp')/('neon-codex-relay-'+str(os.getuid()))
INTERESTING = {'item/started', 'item/completed', 'turn/started', 'turn/completed',
               'serverRequest/resolved', 'thread/status/changed', 'thread/closed'}


def identifier(value):
    try:
        return isinstance(value, str) and str(uuid.UUID(value)) == value
    except ValueError:
        return False


def checked(path, kind, mode):
    if not path.is_absolute() or path.resolve() != path:
        raise ValueError('Unexpected relay path')
    info = path.lstat()
    if not kind(info.st_mode) or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != mode:
        raise ValueError('Invalid relay owner or permissions')
    return info


def supported_request(msg):
    params, method = msg.get('params') or {}, msg.get('method')
    if not isinstance(params, dict) or 'id' not in msg or type(msg['id']) not in (str, int):
        return False
    if method in shared.CODEX:
        return params.get('kind') in (None, 'command', 'writeStdin')
    if method == shared.ELICITATION and shared.computer_app_request(params):
        return shared.computer_app_details(params)[0]
    return False


def official_server(cli, executable):
    expected = SERVER_EXECUTABLES.get(cli)
    if expected is None or not isinstance(executable, str):
        return False
    spellings = {str(expected)}
    if cli == Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'):
        # The official shell launcher execs this lexical bin/../ spelling;
        # macOS ps preserves it even though the executable is the same Mach-O.
        spellings.add(str(cli.parent/'../CodexCLI.app/Contents/MacOS/codex'))
    if executable not in spellings:
        return False
    # The only accepted lexical alias crosses a real canonical bin directory.
    # Do not normalize arbitrary outside aliases or follow replacement links.
    return (cli.parent.resolve() == cli.parent and expected.resolve() == expected
            and Path(executable).resolve() == expected and expected.is_file()
            and os.access(expected, os.X_OK))


def official_parent(cli, executable):
    if cli == Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'):
        spot = Path('/Applications/ChatGPT.app/Contents/Resources/Spot.app/Contents/MacOS/Spot')
        dot = spot.with_name('ChatGPT Dot')
        if executable in (str(spot), str(dot)):
            # This installed, fixed alias is the sole allowed parent symlink.
            # Do not follow a replacement alias or a symlinked target/ancestor.
            return (spot.parent.resolve() == spot.parent and spot.is_symlink()
                    and os.readlink(spot) == 'ChatGPT Dot' and not dot.is_symlink()
                    and dot.resolve() == dot and dot.is_file() and os.access(dot, os.X_OK))
        allowed = executable in {
            '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
        } or re.fullmatch(
            r'/Applications/ChatGPT\.app/Contents/Frameworks/Codex Framework\.framework/Versions/'
            r'[0-9]+(?:\.[0-9]+)*/Helpers/Codex \(Aperitif\)\.app/Contents/MacOS/Codex \(Aperitif\)',
            executable) is not None
    elif cli == Path('/Applications/Codex.app/Contents/Resources/codex'):
        allowed = executable == '/Applications/Codex.app/Contents/MacOS/Codex'
    else:
        return False
    path = Path(executable)
    return bool(allowed and path.resolve() == path and path.is_file() and os.access(path, os.X_OK))


def manifest(path):
    path = Path(path)
    checked(ROOT, stat.S_ISDIR, 0o700)
    if path.parent != ROOT or not re.fullmatch(r'[0-9a-f]{32}\.json', path.name):
        raise ValueError('Unexpected relay manifest')
    info = checked(path, stat.S_ISREG, 0o600)
    if info.st_size > 8192 or info.st_nlink != 1:
        raise ValueError('Invalid relay manifest')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as stream:
        if os.fstat(stream.fileno()).st_ino != info.st_ino:
            raise ValueError('Relay changed')
        data = json.loads(stream.read(8193))
    if (data.get('schemaVersion') != 1 or data.get('relayId') != path.stem
            or type(data.get('serverPid')) is not int or data['serverPid'] <= 1
            or type(data.get('parentPid')) is not int or data['parentPid'] <= 1
            or type(data.get('createdAt')) not in (int, float)
            or not 0 < data['createdAt'] <= time.time()+10):
        raise ValueError('Invalid relay identity')
    cli = Path(data.get('cliPath', ''))
    if cli not in OFFICIAL_CLI or cli.resolve() != cli or not cli.is_file() or not os.access(cli, os.X_OK):
        raise ValueError('Unsupported official Codex executable')
    folder = SOCKET_ROOT/path.stem
    socket = folder/'control.sock'
    if data.get('socketPath') != str(socket):
        raise ValueError('Unexpected relay socket')
    validate_control_socket(socket, path.stem)
    # ps prints executable identity only, never process arguments or conversation data.
    process = subprocess.check_output(['/bin/ps', '-p', str(data['serverPid']), '-o', 'ppid=', '-o', 'uid=',
                                       '-o', 'comm='], text=True, timeout=3).strip().split(None, 2)
    if (len(process) != 3 or process[:2] != [str(data['parentPid']), str(os.getuid())]
            or not official_server(cli, process[2])):
        raise ValueError('Relay process no longer matches')
    parent = subprocess.check_output(['/bin/ps', '-p', str(data['parentPid']), '-o', 'uid=', '-o', 'comm='],
                                     text=True, timeout=3).strip().split(None, 1)
    if len(parent) != 2 or parent[0] != str(os.getuid()) or not official_parent(cli, parent[1]):
        raise ValueError('Relay parent is not the official desktop application')
    os.kill(data['parentPid'], 0)
    return data


class MirrorApprovals(shared.Approvals):
    """Reuse rendering/response validation, never the owned-worker fail-closed replies."""
    def __init__(self, connection, view, turn):
        self.owner, self.view = connection, view
        def emit(event):
            # A mirrored prompt has the original host's lifetime. An arbitrary
            # local deadline must not hide work still pending in Codex.
            event.pop('expiresAt', None)
            connection.emit(event)
        super().__init__('codex', {'requestId': connection.request}, emit,
                         connection.send, connection.control, lambda: connection.eligible(view))
        self.thread, self.turn = view['id'], turn
        self.seen = set()

    def base(self, handle):
        return dict(super().base(handle), studio=self.view['studio'])

    def invalidate(self, answer=False):
        super().invalidate(answer=False)

    def expire(self):
        pass  # Only provider resolution/turn end or connection invalidation expires this view.

    def decide(self, data):
        if data.get('source') != 'codex' or data.get('requestId') != self.owner.request:
            return
        if not self.owner.eligible(self.view):
            self.invalidate()
            return
        # The native control frame need not contain studio: it is derived from
        # the confirmed thread and must never be supplied by the page.
        super().decide(dict(data, studio=self.view['studio']))

    def handle(self, msg):
        method, params = msg.get('method'), msg.get('params') or {}
        if self.closed or not isinstance(params, dict) or params.get('threadId') != self.thread:
            return
        if method == 'serverRequest/resolved':
            for handle, entry in list(self.pending.items()):
                if entry['msg']['id'] == params.get('requestId'):
                    self.resolve(handle, entry['decision'] or 'stale')
            return
        if params.get('turnId') != self.turn:
            return
        item = params.get('item') or {}
        if method == 'item/started' and isinstance(item, dict) and item.get('type') in ('commandExecution', 'fileChange'):
            # Ignore assistant/user messages and command output entirely.
            self._cache(self.items, item.get('id'), {k: item[k] for k in ('id', 'type', 'command', 'cwd', 'changes') if k in item})
        elif method == 'item/completed':
            self.items.pop(item.get('id'), None)
            for handle, entry in list(self.pending.items()):
                if item.get('id') and entry['msg']['params'].get('itemId') == item.get('id'):
                    self.resolve(handle, 'stale')
        if not supported_request(msg):
            return
        key = (type(msg['id']).__name__, msg['id'])
        if key in self.seen or len(self.pending) >= shared.MAX_PENDING or len(self.seen) >= 10000:
            return
        self.seen.add(key)
        self.offer(msg)


class Observer:
    def __init__(self, request, control, emit, send, project_for=dispatch_io.project_for):
        if not isinstance(request, dict) or request.get('action') != 'connect' or not identifier(request.get('requestId')):
            raise ValueError('Invalid connection')
        self.request, self.control, self.emit, self.send = request['requestId'], control, emit, send
        self.project_for = project_for
        self.allowed, self.views = {}, {}
        self.to_unsubscribe = set()
        self.stopped = False
        self.configure(request.get('studios'))

    @property
    def pending(self):
        # Observation RPCs must never pause their deadlines for another client's
        # human wait. Approval expiry is maintained separately by expire().
        return {}

    def configure(self, studios):
        if (not isinstance(studios, list) or len(studios) > 1000
                or any(not isinstance(s, str) or not re.fullmatch('[0-9a-f]{24}', s) for s in studios)):
            raise ValueError('Invalid enabled projects')
        allowed = {}
        for studio in set(studios):
            with contextlib.suppress(Exception):
                allowed[studio] = self.project_for(studio)
        self.allowed = allowed
        for thread, view in list(self.views.items()):
            if not self.eligible(view):
                self.drop(thread)

    def eligible(self, view):
        try:
            return (not self.stopped and self.allowed.get(view['studio']) == view['project']
                    and self.project_for(view['studio']) == view['project'])
        except Exception:
            return False

    def drop(self, thread):
        view = self.views.pop(thread, None)
        if view and view.get('bridge'):
            view['bridge'].invalidate()
        self.to_unsubscribe.add(thread)

    def expire(self):
        for thread, view in list(self.views.items()):
            if not self.eligible(view):
                self.drop(thread)
            elif view.get('bridge'):
                view['bridge'].expire()

    def invalidate(self, answer=False):
        self.stopped = True
        for thread in list(self.views):
            self.drop(thread)

    def decide(self, data):
        if data.get('requestId') != self.request:
            return
        if data.get('action') == 'configure':
            self.configure(data.get('studios'))
        elif data.get('action') == 'approvalDecision':
            view = self.views.get(data.get('threadId'))
            if view and view.get('bridge'):
                view['bridge'].decide(data)

    def metadata(self, thread):
        if (not isinstance(thread, dict) or not identifier(thread.get('id'))
                or thread.get('parentThreadId') or thread.get('ephemeral') is not False
                or thread.get('threadSource') != 'user' or thread.get('source') not in ('appServer', 'vscode', 'cli')
                or (thread.get('status') or {}).get('type') not in ('active', 'idle')):
            return None
        path = Path(thread.get('cwd', ''))
        if not path.is_absolute():
            return None
        project = path.resolve(strict=True)
        studios = [s for s, p in self.allowed.items() if p == project]
        if len(studios) != 1:
            return None
        view = dict(id=thread['id'], project=project, studio=studios[0], bridge=None, early=[])
        return view if self.eligible(view) else None

    def activate(self, view, turn):
        if view.get('bridge') and view['bridge'].turn == turn and not view['bridge'].closed:
            return
        if view.get('bridge'):
            view['bridge'].invalidate()
        view['bridge'] = MirrorApprovals(self, view, turn)

    def resumed(self, thread, result):
        view = self.views.get(thread)
        validated = self.metadata(result.get('thread'))
        if not view or not validated or validated['id'] != thread or validated['project'] != view['project']:
            self.drop(thread)
            return
        page = result.get('initialTurnsPage')
        if not isinstance(page, dict) or not isinstance(page.get('data'), list):
            self.drop(thread)
            return
        active = [t for t in page['data'] if isinstance(t, dict) and t.get('status') == 'inProgress'
                  and identifier(t.get('id')) and t.get('itemsView') == 'notLoaded' and not t.get('items')]
        if len(active) == 1 and (result['thread'].get('status') or {}).get('type') == 'active':
            self.activate(view, active[0]['id'])
        early = view.pop('early', [])
        for msg in early:
            self.event(msg)

    def event(self, msg):
        params, method = msg.get('params') or {}, msg.get('method')
        if not isinstance(params, dict):
            return
        thread = params.get('threadId')
        view = self.views.get(thread)
        if not view:
            return
        supported = supported_request(msg)
        if method not in INTERESTING and not supported:
            return
        if not self.eligible(view):
            self.drop(thread)
            return
        if 'early' in view:
            if method in ('item/started', 'item/completed'):
                item = params.get('item') or {}
                if not isinstance(item, dict) or item.get('type') not in ('commandExecution', 'fileChange'):
                    return
                keys = ('id', 'type', 'command', 'cwd', 'changes') if method == 'item/started' else ('id', 'type')
                msg = dict(msg, params=dict(params, item={k: item[k] for k in keys if k in item}))
            if len(view['early']) >= 128:
                self.drop(thread)
            else:
                view['early'].append(msg)
            return
        if method == 'turn/started':
            turn = params.get('turn') or {}
            if turn.get('status') == 'inProgress' and identifier(turn.get('id')):
                self.activate(view, turn['id'])
        elif method == 'thread/closed':
            self.drop(thread)
        elif method == 'thread/status/changed' and (params.get('status') or {}).get('type') in ('idle', 'notLoaded', 'systemError'):
            if view.get('bridge'):
                view['bridge'].invalidate()
        elif method == 'turn/completed':
            if view.get('bridge') and (params.get('turn') or {}).get('id') == view['bridge'].turn:
                view['bridge'].invalidate()
        elif view.get('bridge'):
            view['bridge'].handle(msg)


class Session:
    def __init__(self, server, observer):
        self.server, self.observer, self.seq = server, observer, 0

    def call(self, method, params):
        self.seq += 1
        request = 'neon-observer-'+str(self.seq)
        self.server.send(dict(id=request, method=method, params=params))
        until = time.monotonic()+10
        while True:
            msg = self.server.read(until)
            if msg.get('id') == request and 'method' not in msg:
                if 'error' in msg:
                    raise ValueError('Unsupported observer request')
                return msg.get('result') or {}
            self.observer.event(msg)

    def refresh(self):
        self.observer.expire()
        for thread in list(self.observer.to_unsubscribe):
            self.call('thread/unsubscribe', {'threadId': thread})
            self.observer.to_unsubscribe.discard(thread)
        cursor, loaded = None, set()
        for _ in range(20):
            page = self.call('thread/loaded/list', dict(limit=100, **({'cursor': cursor} if cursor else {})))
            loaded.update(t for t in page.get('data', []) if identifier(t))
            cursor = page.get('nextCursor')
            if not cursor:
                break
        for thread in set(self.observer.views)-loaded:
            self.observer.drop(thread)
        for thread in loaded-set(self.observer.views):
            try:
                data = self.call('thread/read', dict(threadId=thread, includeTurns=False))
                view = self.observer.metadata(data.get('thread'))
                if not view or (data['thread'].get('status') or {}).get('type') != 'active':
                    continue
                self.observer.views[thread] = view
                result = self.call('thread/resume', dict(threadId=thread, excludeTurns=True,
                    initialTurnsPage=dict(limit=1, sortDirection='desc', itemsView='notLoaded')))
                self.observer.resumed(thread, result)
            except (ValueError, OSError):
                if thread in self.observer.views:
                    self.observer.drop(thread)


def run(path, control, request, emit):
    info = manifest(path)
    target = validate_control_socket(info['socketPath'], info['relayId'])
    with contextlib.closing(dispatch_io.StdioWorker(
            websocket_command(target), '/private/tmp',
            dispatch_io.worker_env(Path.home()))) as server:
        observer = Observer(request, control, emit, server.send)
        server.approvals = observer
        session = Session(server, observer)
        # Exact method opt-outs prevent streams of assistant/reasoning/output
        # deltas; item starts needed for file diffs are filtered in memory.
        session.call('initialize', dict(clientInfo=dict(name='neon_studio_approval_observer',
            title='霓虹工作室审批', version='1.0.0'), capabilities=dict(experimentalApi=True,
            optOutNotificationMethods=['item/agentMessage/delta', 'item/reasoning/textDelta',
                'item/reasoning/summaryTextDelta', 'item/commandExecution/outputDelta'])))
        server.send(dict(method='initialized', params={}))
        emit(dict(state='ready', requestId=observer.request, source='codex'))
        next_refresh = 0
        while True:
            if time.monotonic() >= next_refresh:
                current = manifest(path)
                if current != info:
                    raise ConnectionError('Relay replaced')
                session.refresh()
                next_refresh = time.monotonic()+3
            try:
                observer.event(server.read(time.monotonic()+1))
            except TimeoutError:
                continue


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', required=True)
    args = parser.parse_args()
    def stop(_signum, _frame):
        # Native stop terminates only this observer. Raising through the normal
        # path closes/reaps our proxy without answering any original request.
        raise InterruptedError('Observer stopped')
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    request = None
    def emit(data):
        print(json.dumps(data, ensure_ascii=False, separators=(',', ':')), flush=True)
    try:
        control = shared.ControlInput(sys.stdin.fileno())
        request = control.initial()
        run(args.manifest, control, request, emit)
    except Exception:
        with contextlib.suppress(Exception):
            if isinstance(request, dict) and identifier(request.get('requestId')):
                emit(dict(state='disconnected', requestId=request['requestId'], source='codex'))


if __name__ == '__main__':
    main()
