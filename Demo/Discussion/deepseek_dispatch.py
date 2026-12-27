"""One confirmed handoff to a local Harness SDK session. No shell or CLI prompt arguments."""
import contextlib
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispatch_io
import dispatch_approvals
import handoffs
import handoff_summary

HOME = Path.home()
BASE = HOME / '.local/share/neon-dsh'
CLI = Path('/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh')
WRONG = '请确认目标是本项目的 DeepSeek 主对话，并重新选择交接内容。'
BUSY = 'DeepSeek 对话已换轮、仍有排队任务或正被占用，请核对原对话。'
UNAVAILABLE = '无法连接本机 DeepSeek，请检查 Harness 安装、登录和工作室预设。'
UNSUPPORTED = '无法沿用此对话的模型、预设或权限，请在 DeepSeek 内继续。'
UNKNOWN = '尚未确认这次派工的结果，请先回 DeepSeek 核对，避免重复发送。'


STAGE = 'request'


def unavailable(exc):
    # Fixed categories only: never expose paths, credentials or provider output.
    kinds = ((PermissionError, 'permission'), (FileNotFoundError, 'missing-file'),
             ((TimeoutError, subprocess.TimeoutExpired), 'timeout'),
             (subprocess.SubprocessError, 'subprocess'))
    kind = next((label for classes, label in kinds if isinstance(exc, classes)), 'internal')
    return UNAVAILABLE + f' [DS:{STAGE}:{kind}]'


class Refused(Exception):
    pass


def validate(req):
    try:
        summary = handoff_summary.is_summary(req, 'deepseek')
    except (ValueError, KeyError, OSError):
        raise Refused(WRONG)
    text, target, expected = req['text'], req['target'], req['expected']
    if (req['op'] != 'startDeepSeek' or req['source'] != 'deepseek'
            or str(uuid.UUID(req['requestId'])) != req['requestId']
            or not isinstance(text, str) or not text.startswith('接手任务\n')
            or not text[len('接手任务\n'):].strip() or '\0' in text
            or len(text.encode()) > (handoff_summary.MAX_TEXT if summary else 12000)
            or not isinstance(target, str) or not isinstance(expected, str)
            or not req['from'] or target == req['from'] and not summary):
        raise Refused(WRONG)
    if not target and not expected:
        return 'session-' + req['requestId']
    if (not re.fullmatch(r'deepseek:[A-Za-z0-9_-]{1,128}', target)
            or not re.fullmatch(r'0|[1-9][0-9]{0,15}', expected) or int(expected) >= 2**53 - 1):
        raise Refused(WRONG)
    return target.split(':', 1)[1]


def inspect(session):
    result = subprocess.run([BASE/'node_modules/node/bin/node', Path(__file__).with_name('deepseek.cjs'),
                             'dispatch-info', session], stdin=subprocess.DEVNULL,
                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=15,
                            env=dispatch_io.worker_env(HOME), check=True)
    info = json.loads(result.stdout)
    if info.get('unavailable'):
        raise Refused(UNAVAILABLE)
    return info


def verify(req, session, project, info):
    if (info.get('id') != session or info.get('turn') != req['expected']
            or not info.get('createdAt')):
        raise Refused(BUSY)
    if Path(info['project']).resolve(strict=True) != project:
        raise Refused(WRONG)
    if (info['preset'] not in ('', 'standard', 'neon', 'chat', 'minimal', 'ptc', 'cordis')
            or info['mode'] not in ('', 'read-only', 'workspace-write')
            or info['permission'] not in ('', info['mode'])
            or info['policy'] not in ('', 'ask')):
        raise Refused(UNSUPPORTED)
    if req['target']:
        if (info.get('provider') != 'deepseek-account' or not info.get('model')
                or not re.fullmatch(r'[a-zA-Z0-9_.-]{1,100}', info['model'])):
            raise Refused(UNSUPPORTED)
        pending = handoffs.dispatch({'op': 'list'})['items']
        if any(t['target'] == req['target'] and t['state'] == 'pending' for t in pending):
            raise Refused('对方还有待领的交接单，请先处理或撤回，避免混用。')


def proxy_env():
    # Harness runs under Node. Follow the user's existing local macOS HTTPS
    # proxy for this child only, without inheriting a parent agent's environment.
    try:
        settings = subprocess.check_output(['/usr/sbin/scutil', '--proxy'], text=True,
                                           stderr=subprocess.DEVNULL, timeout=3)
        values = dict(re.findall(r'^\s*(HTTPS\w+)\s*:\s*(\S+)', settings, re.M))
        host, port = values.get('HTTPSProxy'), int(values.get('HTTPSPort', '0'))
        if values.get('HTTPSEnable') == '1' and host in ('localhost', '127.0.0.1') and 0 < port < 65536:
            return {'HTTPS_PROXY': f'http://{host}:{port}', 'NODE_USE_ENV_PROXY': '1'}
    except (ValueError, OSError, subprocess.SubprocessError):
        pass
    return {}


def launch(folder, preset, mode):
    # Isolate the SDK profile, not the actual user session. Do not load or
    # rewrite the desktop profile. Plain sessions stay free of agent presets.
    profile = 'sdk-preset' if preset else 'sdk'
    args = [CLI, '--profile', profile]
    rows = [
        {'id': 'hmr', 'disabled': True},
        {'id': 'credentials', 'config': {'path': str(HOME/'.dsh/.credentials.yaml'), 'watch': False}},
        {'id': 'session-persistence-jsonl', 'config': {'root': str(HOME/'.dsh/sessions')}},
        {'id': 'attachment-local', 'config': {'dshHome': str(HOME/'.dsh')}},
    ]
    if preset:
        rows.append({'id': 'agent-preset-registry', 'config': {'default': preset}})
    if preset == 'neon':
        plugin = BASE/'studio/deepseek_host.mjs'
        patch = BASE/'neon.patch.yml'
        if not plugin.is_file() or not patch.is_file():
            raise Refused(UNAVAILABLE)
        studio = folder/'profiles'/profile/'studio'
        studio.mkdir(parents=True, mode=0o700)
        (studio/plugin.name).symlink_to(plugin)
        args.extend(['--patch', patch])
    overlay = folder/'dispatch.yml'
    overlay.write_text(json.dumps(rows), encoding='utf-8')
    env = dict(dispatch_io.worker_env(HOME), DSH_HOME=str(folder), DSH_TELEMETRY_DISABLED='1',
               DSH_PERMISSION_MODE=mode, **proxy_env())
    return args + ['--patch', overlay], env


class Server(dispatch_io.StdioWorker):
    def __init__(self, project, folder, session, preset, mode):
        args, env = launch(folder, preset, mode)
        super().__init__(args, project, env)
        self.session = session
        self.blocked = False
        self.on_event = None

    def handle(self, msg):
        method, params = msg.get('method'), msg.get('params') or {}
        handled = getattr(self, 'approvals', None) and self.approvals.handle(msg)
        if method and 'id' in msg and not handled:
            self.blocked = True
            reply = dict(jsonrpc='2.0', id=msg['id'])
            if method == 'approval/request':
                reply['result'] = {'outcome': 'rejected'}
            elif method == 'user-question/ask':
                reply['result'] = {'cancelled': True}
            else:
                reply['error'] = {'code': -32601, 'message': 'Unsupported interactive request'}
            self.send(reply)
        elif method == 'session.event' and params.get('sessionId') == self.session and self.on_event:
            self.on_event(params['event'])

    def call(self, method, params, timeout=35, progress=None):
        self.seq += 1
        self.send(dict(jsonrpc='2.0', id=self.seq, method=method, params=params))
        until = time.monotonic() + timeout
        while True:
            # Bound an enqueue that never becomes a turn, but let confirmed
            # work run to completion even for a long assignment.
            waiting = bool(getattr(self, 'approvals', None) and self.approvals.pending)
            msg = self.read(None if progress and progress.started else until)
            if waiting:
                until = time.monotonic() + timeout
            if msg.get('id') == self.seq and 'method' not in msg:
                if 'error' in msg:
                    raise Refused(BUSY if method == 'session/resume' else UNAVAILABLE)
                return msg['result']
            self.handle(msg)

    def close(self):
        self.on_event = None
        approvals = getattr(self, 'approvals', None)
        if approvals:
            with contextlib.suppress(Exception):
                approvals.invalidate(answer=True)
        # Closing cannot wait on a UI decision, including when publishing a
        # stale approval failed. New SDK requests are rejected by handle().
        self.approvals = None
        with contextlib.suppress(Exception):
            self.call('shutdown', {}, timeout=4)
        super().close()


class Turn:
    """A prompt ACK means queued. Match the consumed input ID to its actual turn."""
    def __init__(self, req, session, emit):
        self.emit = emit
        self.thread = 'deepseek:' + session
        self.expected = int(req['expected'] or '0') + 1
        self.current = self.input_id = self.message_id = self.terminal = None
        self.started = False
        self.approvals = None

    def bind(self):
        if self.started or not self.message_id or self.input_id != self.message_id:
            return
        self.started = True
        self.emit(dict(state='started', threadId=self.thread, turnId=str(self.expected)))
        if self.approvals:
            self.approvals.bind(self.thread, str(self.expected))

    def event(self, event):
        kind, data = event['type'], event['data']
        if kind == 'turn/start':
            self.current = data['turn']
        if self.current != self.expected:
            return
        if kind == 'user/message' and data.get('source', {}).get('kind') == 'user':
            self.input_id = data.get('id')
            self.bind()
        if kind == 'turn/end' and data['turn'] == self.expected:
            self.terminal = data['reason']['kind']
            self.current = None

    def send(self, server, text):
        server.on_event = self.event
        ack = server.call('session/prompt', dict(sessionId=server.session,
                                                contentBlocks=[dict(type='text', text=text)]))
        self.message_id = ack['messageId']
        self.bind()
        server.call('session/wait', dict(sessionId=server.session), progress=self)
        if not self.started or not self.terminal:
            return 'unknown'
        if server.blocked or self.terminal == 'blocked':
            return 'attention'
        return {'completed': 'finished', 'interrupted': 'interrupted', 'aborted': 'interrupted',
                'error': 'failed', 'max-tokens': 'failed'}.get(self.terminal, 'unknown')


def dispatch(req, emit, server_factory=Server, control=None):
    global STAGE
    STAGE = 'validate'
    session = validate(req)
    STAGE = 'project'
    project = dispatch_io.project_for(req['studio'])
    STAGE = 'inspect-before'
    before = inspect(session)
    if req['target']:
        verify(req, session, project, before)
        preset, model = before['preset'], before['model']
        mode = before['mode'] or 'read-only'
    else:
        if not before.get('missing'):
            raise Refused(BUSY)
        preset = 'neon' if (BASE/'neon.patch.yml').is_file() else 'standard'
        mode, model = 'workspace-write', 'deepseek-flash'
    turn = Turn(req, session, emit)
    STAGE = 'launch'
    with tempfile.TemporaryDirectory(prefix='neon-dsh-dispatch-') as folder, \
            contextlib.closing(server_factory(project, Path(folder), session, preset, mode)) as server:
        # Initial policy events can precede the first JSONL flush. Bind them to
        # the owned session and also reject unexpected activity before prompt.
        changes = {}
        def opening(event):
            kind = event['type']
            if kind in ('turn/start', 'agent/inbox/spliced', 'workspace-root/change'):
                raise Refused(BUSY)
            if kind in ('sandbox/mode', 'permission/preset', 'approval/policy'):
                changes[kind] = event['data'][kind.split('/')[1]]
        server.on_event = opening
        STAGE = 'initialize'
        server.call('initialize', dict(cwd=str(project), provider='deepseek-account', model=model,
                                       approvalRequests=True, capabilities=dict(userQuestions=True)))
        # session/resume takes the SDK's exclusive writer lease. Never steal it,
        # repair the log ourselves, or quietly substitute a different session.
        if req['target']:
            server.call('session/resume', dict(sessionId=session))
        STAGE = 'session-directory'
        current = server.call('session/working-directory/get', dict(sessionId=session))
        if Path(current['cwd']).resolve(strict=True) != project or dispatch_io.project_for(req['studio']) != project:
            raise Refused(WRONG)
        STAGE = 'inspect-after'
        after = inspect(session)
        for key, field in [('sandbox/mode', 'mode'), ('permission/preset', 'permission'), ('approval/policy', 'policy')]:
            if key in changes:
                after[field] = changes[key]
        STAGE = 'verify'
        verify(req, session, project, after)
        # Older plain sessions have no policy events. The SDK initializes
        # these with the read-only default above when it acquires the lease.
        if (after['preset'] != preset or server.blocked or after['mode'] != mode
                or after['policy'] != 'ask'):
            raise Refused(UNSUPPORTED)
        if req['target']:
            if any(before.get(k) != after.get(k) for k in ('createdAt', 'model', 'provider', 'effort')):
                raise Refused(BUSY)
        if control is not None:
            server.approvals = dispatch_approvals.Approvals('deepseek',req,emit,server.send,control,
                lambda: dispatch_io.project_for(req['studio'])==project)
            turn.approvals = server.approvals
        try:
            state = turn.send(server, req['text'])
        except Exception:
            state = 'unknown'  # It may have reached Harness. Never resubmit.
    receipt = dict(state=state, threadId=turn.thread)
    if turn.started:
        receipt['turnId'] = str(turn.expected)
    if state == 'unknown':
        receipt['error'] = UNKNOWN
    emit(receipt)


def main():
    def emit(data):
        print(json.dumps(data, ensure_ascii=False), flush=True)
    try:
        if '--interactive' in sys.argv[1:]:
            control = dispatch_approvals.ControlInput(sys.stdin.fileno())
            dispatch(control.initial(), emit, control=control)
        else:
            raw = sys.stdin.buffer.read(160001)
            if len(raw) > 160000:
                raise Refused(WRONG)
            dispatch(json.loads(raw), emit)
    except Refused as exc:
        message = str(exc)
        if message == UNAVAILABLE:
            message += f' [DS:{STAGE}:unavailable]'
        emit(dict(state='refused', error=message))
    except Exception as exc:
        emit(dict(state='refused', error=unavailable(exc)))


if __name__ == '__main__':
    main()
