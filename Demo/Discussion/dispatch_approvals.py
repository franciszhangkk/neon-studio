"""Memory-only approvals on the pipes owned by one foreground dispatch.

No socket, transcript editing, durable grants, or approval through model text.
The native client sees complete bounded details and opaque per-request handles.
"""
import contextlib
import json
import os
import re
import time
import uuid

# Each approval helper belongs to one studio instance. Consume its UI setting
# here so it is never forwarded to a provider process or written to a receipt.
_ENGLISH = os.environ.pop('NEON_APPROVAL_LANGUAGE', '') == 'en'

MAX_DETAILS = 128 * 1024
MAX_PENDING = 64
TTL = 600
ELICITATION = 'mcpServer/elicitation/request'
# These are the official Computer Use dispatcher's registered server names and
# macOS application operations. Audio, arbitrary MCP forms, and verification
# challenges must keep the dispatcher's unsupported-request path.
COMPUTER_SERVERS = {'node_repl', 'cua_repl', 'computer-use'}
COMPUTER_APP_TOOLS = {'get_app_state', 'click', 'drag', 'paste', 'perform_secondary_action',
                      'press_key', 'scroll', 'select_text', 'set_value', 'type_text'}
COMPUTER_META = {'codex_approval_kind', 'connector_id', 'connector_name', 'persist',
                 'riskLevel', 'subtitle', 'tool_call_id', 'tool_name', 'tool_params',
                 'tool_params_display'}
CODEX = {
    'item/commandExecution/requestApproval': ('command', '执行命令'),
    'item/fileChange/requestApproval': ('files', '修改文件'),
    'item/permissions/requestApproval': ('permissions', '申请本轮权限'),
}

# Only fixed UI fragments belong here. Render labels before joining them to
# provider values, which can contain blank lines and even identical labels.
_LABELS = {
    '执行命令': 'Run command',
    '修改文件': 'Edit files',
    '申请本轮权限': 'Request permissions for this turn',
    '执行工具': 'Run tool',
    '允许使用应用': 'Allow app access',
    '允许此对话': 'Allow for this chat',
    '允许本轮': 'Allow for this turn',
    '允许本次': 'Allow once',
    '授权范围：仅此对话，可查看和操作该应用；不会保存“始终允许”。':
        'This chat only. Codex can view and control the app. “Always allow” will not be saved.',
    '应用': 'App',
    '无法核实应用名称': 'Could not verify the app name',
    '应用标识': 'App identifier',
    '缺失': 'Missing',
    '来源': 'Source',
    '触发操作（授权范围不限于此操作）': 'Triggering action (access extends beyond this action)',
    'Codex 请求': 'Codex request',
    '风险等级': 'Risk level',
    'Codex 提示': 'Codex notice',
    '命令': 'Command',
    '工作目录': 'Working directory',
    '原因': 'Reason',
    '申请权限（仅本轮）': 'Requested permissions (this turn only)',
    '本次操作申请的权限': 'Permissions requested for this action',
    '网络访问目标': 'Network destination',
    '操作内容': 'Actions',
    '申请写入目录（宿主标记为会话范围）': 'Requested write directory (the host specifies session-wide access)',
    '工具': 'Tool',
    '工具参数': 'Tool arguments',
    '文件修改': 'File changes',
    '宿主提出的命令规则（此处不会保存）': 'Command rule proposed by the host (will not be saved here)',
    '宿主提出的网络规则（此处不会保存）': 'Network rule proposed by the host (will not be saved here)',
    '这次决定可能同时处理发往同一网络目标的并发请求。':
        'This decision may also apply to concurrent requests to the same network destination.',
    '审批内容过长，无法完整展示。本次只能拒绝；请缩小操作后重试。':
        'This request is too long to display in full. You can only deny it. Try again with a smaller action.',
    '此请求包含会话级目录授权，本版不支持在此允许。':
        'This request includes session-wide folder access. This version cannot grant it here.',
    '无法核实完整操作或授权范围，本次只能拒绝。':
        'Could not verify the entire action or permission scope. You can only deny this request.',
    '无法完整展示审批内容，本次只能拒绝。':
        'Cannot display the full request. You can only deny it.',
}


def _label(text):
    return _LABELS[text] if _ENGLISH else text


def computer_app_request(params):
    meta = params.get('_meta')
    return (params.get('mode') == 'form' and isinstance(params.get('serverName'), str)
            and params['serverName'] in COMPUTER_SERVERS
            and isinstance(meta, dict) and meta.get('codex_approval_kind') == 'mcp_tool_call'
            and meta.get('connector_id') == 'computer-use'
            and isinstance(meta.get('tool_name'), str) and meta['tool_name'] in COMPUTER_APP_TOOLS)


def computer_app_details(params, label=str):
    """Recognize only the official empty application-consent form, fail closed."""
    meta, schema = params['_meta'], params.get('requestedSchema')
    tool_params, display = meta.get('tool_params'), meta.get('tool_params_display')
    app = tool_params.get('app') if isinstance(tool_params, dict) else None
    row = display[0] if isinstance(display, list) and len(display) == 1 and isinstance(display[0], dict) else {}
    name = row.get('value')
    text = lambda value: isinstance(value, str) and bool(value.strip()) and len(value) <= 4096 and not any(
        ord(c) < 32 and c not in '\n\t' for c in value)
    empty_form = (isinstance(schema, dict) and set(schema) <= {'type', 'properties', 'required', '$schema'}
                  and schema.get('type') == 'object' and schema.get('properties') == {}
                  and schema.get('required') in (None, []) and schema.get('$schema') is None)
    can_allow = (computer_app_request(params) and empty_form
                 and set(params) <= {'threadId', 'turnId', 'serverName', 'environmentId',
                                    'mode', 'message', 'requestedSchema', '_meta'}
                 and params.get('environmentId') is None
                 and set(meta) <= COMPUTER_META and meta.get('connector_name') == 'Computer Use'
                 and meta.get('persist') in (['session'], ['session', 'always'])
                 and isinstance(tool_params, dict) and set(tool_params) == {'app'}
                 and isinstance(app, str) and len(app) <= 512
                 and re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9][A-Za-z0-9_-]*)+', app) is not None
                 and set(row) == {'name', 'display_name', 'value'}
                 and row.get('name') == 'app' and row.get('display_name') == 'App' and text(name)
                 and meta.get('riskLevel') in ('low', 'high') and text(params.get('message'))
                 and all(meta.get(key) is None or text(meta[key]) for key in ('subtitle', 'tool_call_id')))
    lines = [label('授权范围：仅此对话，可查看和操作该应用；不会保存“始终允许”。'),
             label('应用') + '\n' + (name if text(name) else label('无法核实应用名称')),
             label('应用标识') + '\n' + (app if isinstance(app, str) else label('缺失')),
             label('来源') + '\nComputer Use / ' + params['serverName'],
             label('触发操作（授权范围不限于此操作）') + '\n' + meta['tool_name']]
    for title, value in (('Codex 请求', params.get('message')), ('风险等级', meta.get('riskLevel')),
                         ('Codex 提示', meta.get('subtitle'))):
        if value is not None:
            lines.append(label(title) + '\n' + (value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)))
    return bool(can_allow), '\n\n'.join(lines)


def describe(params, item, kind, label=str):
    labels = {'command': '命令', 'cwd': '工作目录', 'reason': '原因',
              'permissions': '申请权限（仅本轮）', 'additionalPermissions': '本次操作申请的权限',
              'networkApprovalContext': '网络访问目标', 'commandActions': '操作内容',
              'grantRoot': '申请写入目录（宿主标记为会话范围）', 'toolName': '工具',
              'arguments': '工具参数', 'changes': '文件修改',
              'proposedExecpolicyAmendment': '宿主提出的命令规则（此处不会保存）',
              'proposedNetworkPolicyAmendments': '宿主提出的网络规则（此处不会保存）'}
    ignored = {'threadId', 'turnId', 'itemId', 'sessionId', 'callId', 'startedAtMs', 'availableDecisions'}
    values = {k: v for k, v in params.items() if k not in ignored and v is not None}
    for key in ('command', 'cwd', 'changes', 'arguments'):
        if item and key not in values and key in item:
            values[key] = item[key]
    lines = []
    if params.get('networkApprovalContext'):
        lines.append(label('这次决定可能同时处理发往同一网络目标的并发请求。'))
    for key, value in values.items():
        text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False, indent=2)
        heading = label(labels[key]) if key in labels else key
        lines.append(heading + '\n' + text)
    return '\n\n'.join(lines)


class ControlInput:
    """Unbuffered framing: preserve bytes following the initial request line."""
    def __init__(self, fd):
        self.fd = fd
        self.buffer = bytearray()

    def initial(self):
        while b'\n' not in self.buffer:
            chunk = os.read(self.fd, 4096)
            if not chunk or len(self.buffer) + len(chunk) > 164096:
                raise ValueError('Invalid dispatch frame')
            self.buffer.extend(chunk)
        line, _, self.buffer = self.buffer.partition(b'\n')
        if len(line) > 160000:
            raise ValueError('Dispatch frame too large')
        return json.loads(line)

    def receive(self):
        chunk = os.read(self.fd, 4096)
        if not chunk:
            raise EOFError()
        self.buffer.extend(chunk)
        if len(self.buffer) > 65536:
            raise ValueError('Decision frame too large')

    def drain(self, handler):
        while b'\n' in self.buffer:
            line, _, self.buffer = self.buffer.partition(b'\n')
            if len(line) > 8192:
                raise ValueError('Decision frame too large')
            value = json.loads(line)
            if isinstance(value, dict):
                handler(value)


class Approvals:
    def __init__(self, source, req, emit, send, control, project_check):
        self.source, self.request = source, req['requestId']
        self.emit, self.send, self.control = emit, send, control
        self.project_check = project_check
        self.thread = self.turn = None
        self.pending, self.items, self.asked = {}, {}, {}
        self.early = []
        self.closed = False

    def bind(self, thread, turn):
        if self.closed or self.thread is not None:
            return
        self.thread, self.turn = thread, turn
        early, self.early = self.early, []
        for msg in early:
            self.handle(msg)

    def base(self, handle):
        return dict(requestId=self.request, source=self.source, threadId=self.thread,
                    turnId=self.turn, approvalId=handle)

    def resolve(self, handle, status):
        if self.pending.pop(handle, None) is not None:
            self.emit(dict(self.base(handle), state='approvalResolved', status=status))

    def response(self, msg, allowed):
        method, params = msg['method'], msg.get('params') or {}
        if self.source == 'deepseek':
            return dict(jsonrpc='2.0', id=msg['id'], result={
                'outcome': 'allowed-once' if allowed else 'rejected'})
        if method == ELICITATION:
            # Never accept caller-supplied form content or a durable grant.
            return dict(id=msg['id'], result={'action': 'accept' if allowed else 'decline',
                        'content': {} if allowed else None,
                        '_meta': {'persist': 'session'} if allowed else None})
        decision = 'accept' if allowed else 'decline'
        choices = params.get('availableDecisions')
        if not allowed and isinstance(choices, list) and 'decline' not in choices:
            if 'cancel' in choices:
                decision = 'cancel'
            else:
                return dict(id=msg['id'], error=dict(code=-32602, message='No supported one-shot decision'))
        result = ({'permissions': params.get('permissions', {}) if allowed else {}, 'scope': 'turn'}
                  if method == 'item/permissions/requestApproval' else
                  {'decision': decision})
        return dict(id=msg['id'], result=result)

    def invalidate(self, answer=False):
        self.closed = True
        for handle, entry in list(self.pending.items()):
            if answer and entry['decision'] is None:
                with contextlib.suppress(Exception):
                    self.send(entry['deny'])
            self.resolve(handle, 'stale')
        for msg in self.early:
            if 'id' in msg and answer:
                with contextlib.suppress(Exception):
                    self.send(self.response(msg, False))
        self.early.clear()
        self.items.clear()
        self.asked.clear()

    def expire(self):
        now = time.monotonic()
        for handle, entry in list(self.pending.items()):
            if entry['deadline'] <= now:
                if entry['decision'] is None:
                    self.send(entry['deny'])
                self.resolve(handle, 'stale')

    def decide(self, data):
        handle = data.get('approvalId')
        entry = self.pending.get(handle) if isinstance(handle, str) else None
        if (not entry or entry['decision'] is not None or self.closed
                or data.get('action') != 'approvalDecision'
                or any(data.get(k) != v for k, v in self.base(handle).items() if k != 'source')
                or data.get('decision') not in ('allow', 'deny')):
            return
        self.expire()
        if handle not in self.pending:
            return
        allowed = data['decision'] == 'allow'
        if allowed and not entry['canAllow']:
            return
        if not self.project_check():
            self.invalidate(answer=True)
            raise ConnectionError('Project no longer enabled')
        # Reserve before writing; neither a repeated click nor a late reply can
        # turn a rejection into an approval.
        entry['decision'] = 'allowed' if allowed else 'denied'
        self.send(entry['allow'] if allowed else entry['deny'])
        # Completion waits for the provider's actual resolution notification.

    def _cache(self, mapping, key, value):
        if isinstance(key, str) and key and len(key) <= 512:
            if len(mapping) >= 128:
                mapping.pop(next(iter(mapping)))
            # Keep bounded details only; an oversized tool cannot be allowed.
            mapping[key] = value if len(json.dumps(value).encode()) <= MAX_DETAILS else None

    def handle(self, msg):
        method, params = msg.get('method'), msg.get('params') or {}
        if not isinstance(params, dict):
            return False
        request = 'id' in msg and ((method in CODEX or method == ELICITATION and computer_app_request(params))
                                  if self.source == 'codex' else method == 'approval/request')
        if self.closed:
            if request:
                self.send(self.response(msg, False))
            return request
        # Queue early events until the foreground task's actual turn is proven.
        if self.thread is None:
            if request or (self.source == 'codex' and method in (
                    'item/started', 'item/completed', 'serverRequest/resolved', 'turn/completed')) or (
                    self.source == 'deepseek' and method == 'session.event'):
                if len(self.early) >= MAX_PENDING:
                    raise ConnectionError('Too many early approval events')
                self.early.append(msg)
                return request
            return False
        if self.source == 'codex':
            if params.get('threadId') != self.thread:
                if request:
                    self.send(self.response(msg, False))
                return request
            if method == 'serverRequest/resolved':
                for handle, entry in list(self.pending.items()):
                    if entry['msg']['id'] == params.get('requestId'):
                        self.resolve(handle, entry['decision'] or 'stale')
            elif method == 'turn/completed' and (params.get('turn') or {}).get('id') == self.turn:
                self.invalidate()
            elif params.get('turnId') == self.turn:
                item = params.get('item') or {}
                if method == 'item/started':
                    self._cache(self.items, item.get('id'), item)
                elif method == 'item/completed':
                    self.items.pop(item.get('id'), None)
                    for handle, entry in list(self.pending.items()):
                        if item.get('id') and entry['msg']['params'].get('itemId') == item.get('id'):
                            self.resolve(handle, 'stale')
            if request and (params.get('turnId') != self.turn or method == ELICITATION
                            and (not isinstance(self.thread, str) or not self.thread
                                 or not isinstance(self.turn, str) or not self.turn)):
                self.send(self.response(msg, False))
                return True
        else:
            session = self.thread.removeprefix('deepseek:')
            if params.get('sessionId') != session:
                if request:
                    self.send(self.response(msg, False))
                return request
            if method == 'session.event':
                event = params.get('event') or {}
                kind, data = event.get('type'), event.get('data') or {}
                if kind == 'tool/call' and str(data.get('turn')) == self.turn:
                    self._cache(self.items, data.get('callId'), data)
                elif kind == 'approval/asked':
                    self._cache(self.asked, data.get('id'), data)
                elif kind == 'approval/decided':
                    audit_id = data.get('id')
                    self.asked.pop(audit_id, None)
                    for handle, entry in list(self.pending.items()):
                        if entry.get('audit') == audit_id:
                            status = {'allowed-once': 'allowed', 'rejected': 'denied'}.get(data.get('outcome'), 'stale')
                            self.resolve(handle, status)
                elif kind == 'turn/end' and str(data.get('turn')) == self.turn:
                    self.invalidate()
        if not request:
            return False
        if type(msg['id']) not in (int, str):
            raise ValueError('Invalid approval ID')
        if any(entry['msg']['id'] == msg['id'] for entry in self.pending.values()):
            return True
        if len(self.pending) >= MAX_PENDING:
            self.send(self.response(msg, False))
            return True
        self.offer(msg)
        return True

    def offer(self, msg):
        params, method = msg['params'], msg['method']
        item, can_allow, audit = None, True, None
        details = None
        label = '允许本次'
        if self.source == 'codex' and method == ELICITATION:
            kind, title, label = 'appAccess', '允许使用应用', '允许此对话'
            can_allow, details = computer_app_details(params)
        elif self.source == 'codex':
            kind, title = CODEX[method]
            item = self.items.get(params.get('itemId'))
            if kind == 'command':
                can_allow = bool(params.get('command') or (item or {}).get('command') or params.get('networkApprovalContext'))
                choices = params.get('availableDecisions')
                can_allow = can_allow and (choices is None or isinstance(choices, list) and 'accept' in choices)
            elif kind == 'files':
                can_allow = bool(item and item.get('changes')) and not params.get('grantRoot')
            else:
                can_allow = isinstance(params.get('permissions'), dict) and bool(params['permissions'])
                label = '允许本轮'
        else:
            kind, title = 'tool', '执行工具'
            call_id = params.get('callId')
            item = self.items.get(call_id)
            matches = [key for key, row in self.asked.items() if row and row.get('toolName') == params.get('toolName')
                       and row.get('callId') == call_id]
            audit = matches[0] if len(matches) == 1 else None
            can_allow = bool(isinstance(call_id, str) and call_id and audit and item
                             and item.get('name') == params.get('toolName')
                             and isinstance(item.get('arguments'), str))
        if details is None:
            details = describe(params, item, kind)
        # Preserve the original size check even if a translated label is
        # shorter. The localized display must also fit without truncation.
        if _ENGLISH and len(details.encode()) <= MAX_DETAILS:
            details = (computer_app_details(params, _label)[1] if kind == 'appAccess'
                       else describe(params, item, kind, _label))
        if len(details.encode()) > MAX_DETAILS:
            details = _label('审批内容过长，无法完整展示。本次只能拒绝；请缩小操作后重试。')
            can_allow = False
        elif not can_allow:
            warning = ('此请求包含会话级目录授权，本版不支持在此允许。' if params.get('grantRoot')
                       else '无法核实完整操作或授权范围，本次只能拒绝。')
            details = _label(warning) + '\n\n' + details
            if len(details.encode()) > MAX_DETAILS:
                details = _label('无法完整展示审批内容，本次只能拒绝。')
        handle = str(uuid.uuid4())
        # Only the response and correlation metadata survive presentation. An
        # oversized request cannot retain an unbounded operation in memory.
        minimal = dict(id=msg['id'], method=method, params={'itemId': params.get('itemId')})
        self.pending[handle] = dict(msg=minimal, decision=None, deadline=time.monotonic()+TTL,
                                    canAllow=bool(can_allow), audit=audit,
                                    allow=self.response(msg, True) if can_allow else None,
                                    deny=self.response(msg, False))
        self.emit(dict(self.base(handle), state='approval', kind=kind, title=_label(title),
                       details=details, canAllow=bool(can_allow), allowLabel=_label(label),
                       expiresAt=time.time()+TTL))
