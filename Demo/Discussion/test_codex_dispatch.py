"""Exercise the worker against synthetic indexes and an in-memory app-server."""
import contextlib
from collections import deque
from functools import partial
import io
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import codex_dispatch as worker
import handoffs
import setup_project


def uid():
    return str(uuid.uuid4())


class FakeServer(worker.Server):
    """Replace only the transport. Keep Server.call, handle and finish intact."""
    def __init__(self, project, thread):
        self.seq = 0
        self.blocked = self.closed = False
        self.terminal = self.thread = None
        self.sent, self.incoming = [], deque()
        self.before_reply = {}
        self.turn_id = uid()
        self.new_id = uid()
        self.before_ack, self.after_ack = [], []
        self.denied = self.drop_ack = False
        self.outcome = 'completed'
        self.results = {'initialize':{}, 'turn/start':{
            'turn':dict(id=self.turn_id, status='inProgress')}}
        for method in ('thread/read', 'thread/resume', 'thread/start'):
            self.results[method] = dict(
                thread=dict(id=self.new_id if method=='thread/start' else thread,
                            cwd=str(project), status=dict(type='idle'), threadSource='user'),
                sandbox=dict(type='workspaceWrite'))

    def calls(self, method):
        return [m['params'] for m in self.sent if m.get('method') == method]

    def completed(self, thread, turn, status):
        return dict(method='turn/completed', params=dict(threadId=thread,
                    turn=dict(id=turn,status=status,error={'message':'synthetic-private-failure'})))

    def send(self, msg):
        self.sent.append(msg)
        method = msg.get('method')
        if not method or 'id' not in msg:
            return
        if method in self.before_reply:
            self.before_reply[method]()
        if method == 'turn/start':
            if self.drop_ack:
                return
            if self.denied:
                self.incoming.append(dict(id=msg['id'], error=dict(code=-32000,
                                          message='synthetic-private-decline')))
                return
            self.incoming.extend(self.before_ack)
        self.incoming.append(dict(id=msg['id'], result=self.results[method]))
        if method == 'turn/start':
            self.incoming.extend(self.after_ack)
            if self.outcome:
                self.incoming.append(self.completed(msg['params']['threadId'], self.turn_id, self.outcome))

    def read(self, until):
        if not self.incoming:
            raise TimeoutError('synthetic-private-timeout')
        return self.incoming.popleft()

    def close(self):
        self.closed = True


class DispatchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.project = self.home/'合成 项目'
        self.project.mkdir()
        self.other = self.home/'other'
        self.other.mkdir()
        self.inbox = self.home/'inbox'
        for guard in (
            patch.object(worker, 'HOME', self.home),
            patch.object(setup_project, 'ROOT', self.home/'registry'),
            patch.object(handoffs, 'ROOT', self.inbox),
            patch.object(handoffs, 'dispatch', partial(handoffs.dispatch, root=self.inbox)),
            patch.object(worker.codex_guest, 'executable', side_effect=AssertionError('no real Codex')),
            patch.object(worker.subprocess, 'Popen', side_effect=AssertionError('no child processes')),
        ):
            guard.start()
            self.addCleanup(guard.stop)
        setup_project.ROOT.mkdir()
        key = setup_project.project_id(self.project)
        self.studio = key[:24]
        self.manifest = setup_project.manifest(key)
        self.enable(True)
        self.thread, self.expected, self.sender = uid(), uid(), uid()
        self.log = self.home/'.codex/sessions'/('rollout-'+self.thread+'.jsonl')
        self.log.parent.mkdir(parents=True)
        self.db = sqlite3.connect(self.home/'.codex/state_5.sqlite')
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE threads(id TEXT PRIMARY KEY,cwd,rollout_path,thread_source,archived);
            CREATE TABLE thread_spawn_edges(child_thread_id);
        """)
        self.db.execute("INSERT INTO threads VALUES(?,?,?,'user',0)",
                        (self.thread, str(self.project), str(self.log)))
        self.db.commit()
        self.log.write_text(json.dumps(dict(type='session_meta',payload=dict(
            id=self.thread,cwd=str(self.project))))+'\n')
        self.event('task_started')
        self.event('task_complete')
        self.request = {'requestId':uid(), 'target':self.thread, 'expected':self.expected,
                        'studio':self.studio, 'from':self.sender, 'text':'交接资料\nsynthetic-private-body'}
        self.server = FakeServer(self.project, self.thread)

    def enable(self, enabled):
        self.manifest.write_text(json.dumps(dict(project=str(self.project), enabled=enabled,
                                                 registration='synthetic')))

    def event(self, kind, turn=None):
        with self.log.open('a') as stream:
            stream.write(json.dumps(dict(type='event_msg', payload=dict(
                type=kind,thread_id=self.thread,turn_id=turn or self.expected)))+'\n')

    def queue(self, target=None):
        return handoffs.dispatch(dict(self.request, op='put',source='codex',target=target or self.thread))

    def run_worker(self, **changes):
        # Run the real stdin/stdout entry point with the fake transport injected.
        original = worker.dispatch
        def factory(project):
            self.assertEqual(project,self.project)
            return self.server
        data = json.dumps(dict(self.request,**changes)).encode()
        output, errors = io.StringIO(), io.StringIO()
        with patch.object(worker,'dispatch',partial(original,server_factory=factory)), \
             patch.object(sys,'stdin',io.TextIOWrapper(io.BytesIO(data))), \
             contextlib.redirect_stdout(output), contextlib.redirect_stderr(errors):
            worker.main()
        self.assertEqual(errors.getvalue(),'')
        for private in ['synthetic-private', str(self.home), self.sender]:
            self.assertNotIn(private,output.getvalue())
        if self.server.sent:
            self.assertTrue(self.server.closed)
        return [json.loads(line) for line in output.getvalue().splitlines()]

    def refused(self, **changes):
        result, = self.run_worker(**changes)
        self.assertEqual(result['state'],'refused')
        self.assertFalse(self.server.calls('turn/start'))

    def test_resume_and_match_both_ids(self):
        s = self.server
        s.results['thread/read']['thread']['status']['type']='notLoaded'
        s.after_ack = [s.completed(uid(),s.turn_id,'failed'),
                       s.completed(self.thread,uid(),'interrupted')]
        original = self.log.read_bytes()
        self.assertEqual(self.run_worker(), [
            dict(state=status,threadId=self.thread,turnId=s.turn_id) for status in ('started','finished')])
        self.assertEqual([m['method'] for m in s.sent],
                         ['initialize','initialized','thread/read','thread/resume','turn/start'])
        self.assertEqual(s.calls('thread/resume')[0]['threadId'],self.thread)
        self.assertEqual(self.log.read_bytes(),original)
        self.assertNotIn('synthetic-private', str(s.sent[:-1]))
        turn, = s.calls('turn/start')
        self.assertEqual(turn['threadId'], self.thread)
        self.assertEqual(turn['clientUserMessageId'],self.request['requestId'])
        self.assertEqual(turn['input'],[dict(type='text',text=self.request['text'])])

    def test_new_thread_is_user_visible_and_carries_explicit_receipt(self):
        s = self.server
        s.results['thread/start']['sandbox']['type']='readOnly'
        started, finished = self.run_worker(target='',expected='')
        self.assertEqual(started,dict(state='started',threadId=s.new_id,turnId=s.turn_id))
        self.assertEqual(finished,dict(started,state='finished'))
        self.assertFalse(s.calls('thread/resume'))
        create, = s.calls('thread/start')
        self.assertEqual(create['threadSource'],'user')
        self.assertEqual(create['cwd'],str(self.project))
        self.assertEqual(s.calls('turn/start')[0]['threadId'],s.new_id)

    def test_summary_resumes_source_once_and_keeps_idle_checks(self):
        supplement = dict(task='任务'*1000, materials='材'*14000)
        text = worker.handoff_summary.prompt()+worker.handoff_summary.SUPPLEMENT_HEADER+json.dumps(supplement,ensure_ascii=False)
        changes = dict(source='codex', purpose='handoffSummary', text=text)
        changes['from'] = self.thread
        size = len(json.dumps(dict(self.request, **changes)).encode())
        self.assertGreater(size, 96000)
        self.assertLessEqual(size, 160000)
        self.assertEqual([r['state'] for r in self.run_worker(**changes)], ['started','finished'])
        self.assertEqual(self.server.calls('thread/resume')[0]['threadId'], self.thread)
        self.assertEqual(self.server.calls('turn/start')[0]['input'], [dict(type='text',text=text)])
        self.event('task_started', uid())
        self.server.sent.clear()
        self.refused(**changes)
        self.assertFalse(self.server.sent)

    def test_invalid_requests_send_nothing(self):
        for change in [dict(text='月'*4001),dict(text=''),dict(text='a\0b'),
                       dict(requestId='bad'),dict(target=self.sender),dict(target=''),
                       dict(expected='bad'),dict(studio='../private'),dict(studio='0'*24)]:
            with self.subTest(keys=list(change)):
                self.refused(**change)
        self.assertFalse(self.server.sent)

    def test_non_primary_stale_or_wrong_project_never_connect(self):
        (self.home/'outside.jsonl').write_bytes(self.log.read_bytes())
        for command,args in [
                ('UPDATE threads SET archived=1',()),
                ("UPDATE threads SET thread_source='subagent'",()),
                ('UPDATE threads SET cwd=?',(str(self.other),)),
                ('UPDATE threads SET rollout_path=?',(str(self.home/'outside.jsonl'),)),
                ('INSERT INTO thread_spawn_edges SELECT id FROM threads',())]:
            with self.subTest(sql=command):
                self.db.execute(command,args)
                self.db.commit()
                self.refused()
                self.db.execute("UPDATE threads SET archived=0,thread_source='user',cwd=?,rollout_path=?",
                                (str(self.project),str(self.log)))
                self.db.execute('DELETE FROM thread_spawn_edges')
                self.db.commit()
        self.refused(expected=uid())
        self.enable(False)
        self.refused()
        self.assertFalse(self.server.sent)

    def test_long_followup_is_busy_until_its_own_completion(self):
        def append(kind,turn,field):
            with self.log.open('a') as stream:
                payload=dict(type=kind,turn_id=turn,thread_id=self.thread)
                payload[field]='x'*150000
                print(json.dumps(dict(type='event_msg',payload=payload),sort_keys=True),file=stream)
        turn=uid()
        append('user_message',turn,'message')
        with self.assertRaises(worker.Refused):
            worker.idle_turn(self.thread,self.expected,self.project)
        self.event('task_started',turn)
        append('task_complete',turn,'last_agent_message')
        worker.idle_turn(self.thread,turn,self.project)
        with self.assertRaises(worker.Refused):
            worker.idle_turn(self.thread,self.expected,self.project)

    def test_later_busy_event_invalidates_idle_snapshot(self):
        for kind in ['task_started','user_message','request_user_input','request_permissions','task_complete']:
            with self.subTest(kind=kind):
                self.event(kind,uid())
                self.refused()
        self.assertFalse(self.server.sent)

    def test_read_and_resume_reject_wrong_identity_or_busy_thread(self):
        for method in ['thread/read','thread/resume','thread/start']:
            for override in [dict(id=uid()),dict(threadSource='subagent'),dict(ephemeral=True),
                             dict(parentThreadId=uid()),dict(cwd=str(self.other)),
                             dict(status={'type':'active'}),dict(status={})]:
                if method=='thread/start' and 'id' in override:
                    continue
                with self.subTest(method=method,field=list(override)):
                    self.server=FakeServer(self.project,self.thread)
                    self.server.results[method]['thread'].update(override)
                    self.refused(**(dict(target='',expected='') if method=='thread/start' else {}))

    def test_changed_during_preflight_cannot_start_turn(self):
        for method in ['thread/read','thread/resume']:
            with self.subTest(method=method):
                self.server=FakeServer(self.project,self.thread)
                self.server.before_reply[method]=lambda:self.event('task_started',uid())
                self.refused()
                self.assertTrue(self.server.calls(method))
                self.event('task_complete')
        self.server=FakeServer(self.project,self.thread)
        self.server.before_reply['thread/resume']=lambda:self.enable(False)
        self.refused()

    def test_sandbox_must_be_bounded(self):
        for kind in ['dangerFullAccess','externalSandbox',None]:
            with self.subTest(kind=kind):
                self.server=FakeServer(self.project,self.thread)
                self.server.results['thread/resume']['sandbox']={'type':kind}
                self.refused()

    def test_pending_hand_off_conflict_and_race(self):
        ticket=self.queue()['ticket']
        self.refused()
        self.assertFalse(self.server.sent)
        handoffs.dispatch(dict(op='cancel',ticket=ticket))
        self.server.before_reply['thread/resume']=self.queue
        self.refused()
        self.assertTrue(self.server.calls('thread/resume'))

    def test_expired_or_unrelated_delivery_is_not_a_conflict(self):
        self.queue(uid())
        with patch.object(handoffs.time,'time',return_value=time.time()-handoffs.DAY-60):
            self.queue()
        self.assertEqual([m['state'] for m in self.run_worker()],['started','finished'])
        records=handoffs.dispatch(dict(op='list'))['items']
        self.assertEqual({r['target']:r['state'] for r in records}[self.thread],'expired')

    def test_timeout_or_malformed_ack_never_retries(self):
        for ack in [None,{},dict(turn=dict(id='bad',status='inProgress')),
                    dict(turn=dict(id=uid(),status='completed'))]:
            with self.subTest(ack=ack):
                self.server=FakeServer(self.project,self.thread)
                self.server.drop_ack=ack is None
                self.server.results['turn/start']=ack
                result,=self.run_worker()
                self.assertEqual(result['state'],'unknown')
                self.assertEqual(result['threadId'],self.thread)
                self.assertEqual(len(self.server.calls('turn/start')),1)

    def test_explicit_start_rejection_is_distinct_from_lost_ack(self):
        self.server.denied=True
        result,=self.run_worker()
        self.assertEqual(result['state'],'refused')
        self.assertEqual(len(self.server.calls('turn/start')),1)

    def test_early_completion_does_not_need_a_second_event(self):
        s=self.server
        s.before_ack=[s.completed(self.thread,s.turn_id,'completed')]
        s.outcome=None
        first,last=self.run_worker()
        self.assertEqual(first,dict(state='started',threadId=self.thread,turnId=s.turn_id))
        self.assertEqual(last,dict(first,state='finished'))
        self.assertEqual(len(s.calls('turn/start')),1)

    def test_failed_interrupted_or_lost_after_start(self):
        for status in ['failed','interrupted',None]:
            with self.subTest(status=status):
                self.server=FakeServer(self.project,self.thread)
                self.server.outcome=status
                first,last=self.run_worker()
                self.assertEqual(first['state'],'started')
                self.assertEqual(last,dict(first,state=status or 'unknown'))
                self.assertEqual(len(self.server.calls('turn/start')),1)

    def test_approval_request_is_never_accepted(self):
        self.server.before_ack=[dict(id=55,method='item/commandExecution/requestApproval',params={})]
        first,last=self.run_worker()
        self.assertEqual(last,dict(first,state='attention'))
        reply,=[m for m in self.server.sent if m.get('id')==55]
        self.assertIn('error',reply)
        self.assertNotIn('result',reply)

    def test_interactive_dispatch_binds_early_request_and_completes_after_decision(self):
        s, receipts = self.server, []
        s.before_ack = [dict(id=55, method='item/commandExecution/requestApproval', params=dict(
            threadId=self.thread, turnId=s.turn_id, itemId='cmd-1', command='pwd', cwd=str(self.project)))]
        send = s.send
        def send_with_ack(msg):
            send(msg)
            if msg.get('id') == 55 and 'result' in msg:
                s.incoming.appendleft(dict(method='serverRequest/resolved', params=dict(
                    threadId=self.thread, requestId=55)))
        s.send = send_with_ack
        def emit(event):
            receipts.append(event)
            if event['state'] == 'approval':
                s.approvals.decide(dict(s.approvals.base(event['approvalId']),
                                       action='approvalDecision', decision='allow'))
        worker.dispatch(self.request, emit, server_factory=lambda _: s, control=object())
        self.assertEqual([r['state'] for r in receipts], ['started', 'approval', 'approvalResolved', 'finished'])
        self.assertEqual(receipts[2]['status'], 'allowed')
        self.assertEqual([m for m in s.sent if m.get('id') == 55], [dict(id=55, result={'decision':'accept'})])

    def test_interactive_early_completion_clears_request_before_late_click(self):
        s, receipts = self.server, []
        s.before_ack = [dict(id=55, method='item/commandExecution/requestApproval', params=dict(
            threadId=self.thread, turnId=s.turn_id, itemId='cmd-1', command='pwd')),
            s.completed(self.thread, s.turn_id, 'completed')]
        s.outcome = None
        worker.dispatch(self.request, receipts.append, server_factory=lambda _: s, control=object())
        approval = next(row for row in receipts if row['state'] == 'approval')
        s.approvals.decide(dict(s.approvals.base(approval['approvalId']), action='approvalDecision', decision='allow'))
        self.assertEqual([r['state'] for r in receipts], ['started','approval','approvalResolved','finished'])
        self.assertEqual(receipts[2]['status'], 'stale')
        self.assertFalse([m for m in s.sent if m.get('id') == 55])

    def test_worker_environment_has_no_parent_identity_or_credentials(self):
        with patch.dict(os.environ,{'CODEX_THREAD_ID':self.sender,'OPENAI_API_KEY':'synthetic-private-token',
                                    'CODEX_HOME':'/unrelated','PWD':str(self.other)}, clear=True):
            env=worker.worker_env()
        self.assertEqual(env['HOME'],str(self.home))
        self.assertFalse({'CODEX_THREAD_ID','OPENAI_API_KEY','CODEX_HOME','PWD'}.intersection(env))


if __name__ == '__main__':
    unittest.main()
