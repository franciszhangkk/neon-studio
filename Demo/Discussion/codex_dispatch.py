"""Codex P0. One local stdio worker per confirmed handoff. No shell, shared
socket, automatic approvals, CLI --last, transcript writes or blind retries.
The GUI keeps the receipt. Stdout carries IDs and status only.
"""
import contextlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import codex_guest
import dispatch_io
import dispatch_approvals
import handoffs
import handoff_summary
from discuss import reverse_events

HOME = Path.home()
BUSY = '对话忙碌、已换轮或无法核对空闲状态，请重新选择。'
UNKNOWN = '未收到明确的启动回执，请先到 Codex 核对，避免重复派工。'
UNAVAILABLE = '无法连接本机 Codex，请检查应用版本和登录状态。'
WRONG = '请确认目标是当前已启用项目下的 Codex 主对话。'


class Refused(Exception):
    pass


class Declined(Refused):
    pass


def identifier(value):
    try:
        if isinstance(value,str) and str(uuid.UUID(value)) == value:
            return value
    except ValueError:
        pass
    raise Refused(WRONG)


def project_for(studio):
    try:
        return dispatch_io.project_for(studio)
    except ValueError:
        raise Refused(WRONG)


def idle_turn(thread, expected, project):
    # thread/read on a second app-server may say notLoaded while the desktop
    # is busy. Require the latest persisted turn to be terminal as well.
    identifier(thread)
    identifier(expected)
    base = HOME/'.codex'
    db = (base/'state_5.sqlite').as_uri() + '?mode=ro'
    with contextlib.closing(sqlite3.connect(db, uri=True, timeout=1)) as conn:
        row = conn.execute("""SELECT cwd, rollout_path FROM threads WHERE id=? AND archived=0
            AND thread_source='user' AND NOT EXISTS
            (SELECT 1 FROM thread_spawn_edges WHERE child_thread_id=threads.id)""",
            (thread,)).fetchone()
    if not row or Path(row[0]).resolve() != project:
        raise Refused(WRONG)
    path = Path(row[1]).resolve(strict=True)
    if (not path.name.endswith(thread+'.jsonl') or not path.is_file()
            or (base/'sessions').resolve() not in path.parents):
        raise Refused(WRONG)
    for line in reverse_events(path):
        if b'event_msg' not in line[:256]:
            continue
        obj = json.loads(line)
        if obj.get('type') != 'event_msg':
            continue
        item = obj.get('payload') or {}
        if item.get('thread_id',thread) != thread:
            continue
        if item.get('type') in ('task_complete','turn_aborted','turn_failed','task_failed'):
            if item.get('turn_id') == expected:
                return
            break
        if item.get('type') in ('task_started','user_message','request_user_input','request_permissions'):
            break
    raise Refused(BUSY)


def worker_env():
    return dispatch_io.worker_env(HOME)


class Server(dispatch_io.StdioWorker):
    def __init__(self, project):
        exe=codex_guest.executable()
        if not exe:
            raise Refused(UNAVAILABLE)
        super().__init__([exe,'app-server','--listen','stdio://'],project,worker_env())
        self.blocked=False
        self.terminal=None
        self.thread=None

    def handle(self,msg):
        method=msg.get('method')
        params=msg.get('params') or {}
        handled = getattr(self, 'approvals', None) and self.approvals.handle(msg)
        if method and 'id' in msg and not handled:
            # Unsupported interactions and legacy non-interactive workers
            # must never infer permission from ordinary text.
            self.blocked=True
            self.send({'id':msg['id'],'error':{'code':-32601,'message':'Open Codex to handle this request.'}})
        if method=='turn/completed' and params.get('threadId')==self.thread:
            self.terminal=params.get('turn') or {}

    def call(self,method,params):
        self.seq+=1
        self.send(dict(id=self.seq,method=method,params=params))
        until=time.monotonic()+35
        while True:
            waiting=bool(getattr(self,'approvals',None) and self.approvals.pending)
            msg=self.read(until)
            if waiting:
                until=time.monotonic()+35
            if msg.get('id')==self.seq and 'method' not in msg:
                if 'error' in msg:
                    if method=='turn/start':
                        raise Declined('Codex 未接受任务，请核对原对话。')
                    raise Refused('Codex 无法建立该会话，请检查版本、账号与项目设置。')
                return msg['result']
            self.handle(msg)

    def begin(self):
        self.call('initialize',dict(clientInfo=dict(name='neon_studio',title='霓虹工作室',version='1.0.0')))
        self.send({'method':'initialized','params':{}})

    def finish(self,turn_id):
        while not self.terminal or self.terminal.get('id')!=turn_id:
            self.handle(self.read(None))
        if self.blocked:
            return 'attention'
        return {'completed':'finished','failed':'failed','interrupted':'interrupted'}.get(
            self.terminal.get('status'),'unknown')


def verify_thread(data,project,expected):
    if (not isinstance(data,dict) or not data.get('cwd') or Path(data['cwd']).resolve()!=project
            or data.get('parentThreadId') or data.get('ephemeral')
            or data.get('threadSource') not in (None,'user')):
        raise Refused(WRONG)
    actual=identifier(data.get('id'))
    if expected and actual!=expected:
        raise Refused(WRONG)
    if (data.get('status') or {}).get('type') not in ('idle','notLoaded'):
        raise Refused(BUSY)
    return actual


def validate_request(req):
    try:
        summary = handoff_summary.is_summary(req, 'codex')
    except (ValueError, KeyError, OSError):
        raise Refused(WRONG)
    text=req['text']
    if not isinstance(text,str) or not text.strip() or len(text.encode())>(handoff_summary.MAX_TEXT if summary else 12000) or '\x00' in text:
        raise Refused('请检查交接单内容和长度。')
    if req['target']:
        identifier(req['target'])
        identifier(req['expected'])
        if req.get('from')==req['target'] and not summary:
            raise Refused(WRONG)
    elif req['target']!='' or req.get('expected'):
        raise Refused(WRONG)
    identifier(req['requestId'])


def dispatch(req,emit,server_factory=Server,control=None):
    validate_request(req)
    target,studio=req['target'],req['studio']
    project=project_for(studio)
    def verify_idle():
        if target:
            idle_turn(target,req['expected'],project)
            records=handoffs.dispatch({'op':'list'})['items']
            if any(r['target']==target and r['state']=='pending' for r in records):
                raise Refused('该对话还有待领的交接单，请先处理或撤回，避免混用。')
    verify_idle()
    with contextlib.closing(server_factory(project)) as server:
        server.begin()
        # A newly started stdio server does not attach to the desktop approval
        # UI. Honour project defaults, cap dispatch at workspace privileges.
        options=dict(cwd=str(project))
        if target:
            current=server.call('thread/read',dict(threadId=target,includeTurns=False))['thread']
            verify_thread(current,project,target)
            verify_idle()
            session=server.call('thread/resume',dict(options,threadId=target,excludeTurns=True))
        else:
            # This is an explicit, foreground user assignment. Without the
            # classification, the desktop omits the new thread from its inbox.
            session=server.call('thread/start',dict(options,threadSource='user'))
        thread=server.thread=verify_thread(session['thread'],project,target)
        if (session.get('sandbox') or {}).get('type') not in ('readOnly','workspaceWrite'):
            raise Refused('当前环境无法确认受限的项目权限，请在 Codex 内操作。')
        if project_for(studio)!=project:
            raise Refused(WRONG)
        verify_idle()
        if control is not None:
            server.approvals = dispatch_approvals.Approvals('codex',req,emit,server.send,control,
                lambda: project_for(studio)==project)
        try:
            result=server.call('turn/start',dict(threadId=thread,clientUserMessageId=req['requestId'],
                input=[dict(type='text',text=req['text'])]))
            turn=identifier(result['turn']['id'])
            if result['turn']['status']!='inProgress':
                raise ValueError()
        except Declined:
            raise
        except Exception:
            emit(dict(state='unknown',threadId=thread,error=UNKNOWN))
            return
        emit(dict(state='started',threadId=thread,turnId=turn))
        if control is not None:
            server.approvals.bind(thread,turn)
        try:
            state=server.finish(turn)
        except Exception:
            state='unknown'
        emit(dict(state=state,threadId=thread,turnId=turn))


def main():
    def emit(data):
        print(json.dumps(data,ensure_ascii=False),flush=True)
    try:
        if '--interactive' in sys.argv[1:]:
            control=dispatch_approvals.ControlInput(sys.stdin.fileno())
            dispatch(control.initial(),emit,control=control)
        else:
            raw=sys.stdin.buffer.read(160001)
            if len(raw)>160000:
                raise Refused(WRONG)
            dispatch(json.loads(raw),emit)
    except Refused as e:
        emit(dict(state='refused',error=str(e)))
    except Exception:
        emit(dict(state='refused',error=UNAVAILABLE))


if __name__=='__main__':
    main()
