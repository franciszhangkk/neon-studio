"""Replay Harness SDK notifications without an account, network or user sessions."""
from collections import deque
import contextlib
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import deepseek_dispatch as worker


def uid():
    return str(uuid.uuid4())


class Harness(worker.Server):
    def __init__(self):
        self.seq, self.blocked, self.on_event = 0, False, None
        self.frames, self.sent, self.interactive = deque(), [], []
        self.outcome, self.user, self.turn = 'completed', 'accepted-id', 4
        self.closed = self.occupied = self.lost = self.delayed = False
        self.approval_frames = []

    def open(self, project, folder, session, preset, mode):
        self.cwd, self.session, self.preset, self.mode = str(project), session, preset, mode
        return self

    def close(self):
        self.closed = True

    def read(self, until):
        if not self.frames:
            raise TimeoutError()
        return self.frames.popleft()

    def calls(self, method):
        return [msg['params'] for msg in self.sent if msg.get('method') == method]

    def event(self, kind, **data):
        self.frames.append(dict(method='session.event', params=dict(
            sessionId=self.session, event=dict(type=kind, data=data))))

    def send(self, msg):
        self.sent.append(msg)
        method = msg.get('method')
        reply = dict(jsonrpc='2.0', id=msg['id'], result={})
        if not method:
            return
        if method == 'session/resume' and self.occupied:
            reply = dict(id=msg['id'], error=dict(message='private path'))
        if method == 'session/working-directory/get':
            if not self.calls('session/resume'):
                self.event('sandbox/mode', mode=self.mode)
                self.event('approval/policy', policy='ask')
                self.event('permission/preset', preset=self.mode)
            reply['result'] = {'cwd': self.cwd}
        if method == 'session/prompt':
            reply['result'] = {'messageId': 'accepted-id'}
            if self.lost:
                return
            if not self.delayed:
                self.frames.append(reply)
            self.event('turn/start', turn=self.turn)
            self.event('user/message', id='injected', source={'kind': 'system'})
            self.event('user/message', id=self.user, source={'kind': 'user'})
            for number, name in enumerate(self.interactive):
                self.frames.append(dict(method=name, id=100+number, params={}))
            self.frames.extend(self.approval_frames)
            self.event('turn/end', turn=self.turn, reason={'kind': self.outcome})
            if not self.delayed:
                return
        self.frames.append(reply)


class DispatchTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.project = Path(folder.name).resolve()
        self.session = 'session-' + uid()
        self.request = dict(op='startDeepSeek', source='deepseek', studio='b'*24,
                            target='deepseek:'+self.session, expected='3', requestId=uid(),
                            text='接手任务\n检查交付\n\n私有材料')
        self.request['from'] = uid()
        self.info = dict(id=self.session, project=str(self.project), turn='3', createdAt=10,
                         preset='standard', mode='read-only', permission='read-only', policy='ask',
                         provider='deepseek-account', model='deepseek-pro')
        self.records = [self.info, self.info.copy()]
        self.server, self.receipts = Harness(), []
        for mock in [patch.object(worker.dispatch_io, 'project_for', return_value=self.project),
                     patch.object(worker, 'inspect', side_effect=lambda _: self.records.pop(0)),
                     patch.object(worker.handoffs, 'dispatch', return_value={'items': []}),
                     patch.object(worker.subprocess, 'Popen', side_effect=AssertionError('offline test'))]:
            mock.start()
            self.addCleanup(mock.stop)

    def run_worker(self):
        worker.dispatch(self.request, self.receipts.append, self.server.open)
        self.assertTrue(self.server.closed)
        self.assertNotIn('私有材料', json.dumps(self.receipts, ensure_ascii=False))
        self.assertEqual(len(self.server.calls('session/prompt')), 1)
        return [r['state'] for r in self.receipts]

    def test_resume_preserves_session_and_model(self):
        self.assertEqual(self.run_worker(), ['started', 'finished'])
        self.assertEqual(self.server.calls('session/resume'), [{'sessionId': self.session}])
        self.assertEqual(self.server.calls('initialize')[0]['model'], 'deepseek-pro')
        self.assertEqual((self.server.preset, self.server.mode), ('standard', 'read-only'))
        self.assertEqual(self.server.calls('session/prompt')[0], dict(sessionId=self.session,
            contentBlocks=[dict(type='text', text=self.request['text'])]))
        for receipt in self.receipts:
            self.assertEqual(receipt['threadId'], self.request['target'])
            self.assertEqual(receipt['turnId'], '4')

    def test_plain_session_initializes_read_only_without_adding_preset(self):
        self.records = [dict(self.info, preset='', mode='', permission='', policy=''),
                        dict(self.info, preset='')]
        self.assertEqual(self.run_worker(), ['started', 'finished'])
        self.assertEqual((self.server.preset, self.server.mode), ('', 'read-only'))

    def test_summary_resumes_source_without_changing_model_or_permissions(self):
        text = worker.handoff_summary.prompt()+worker.handoff_summary.SUPPLEMENT_HEADER+json.dumps(
            dict(task='整理执行清单', materials='参考材料\n'*2000), ensure_ascii=False)
        self.assertGreater(len(text.encode()), 12000)
        self.request.update(purpose='handoffSummary', text=text)
        self.request['from'] = self.request['target']
        self.assertEqual(self.run_worker(), ['started', 'finished'])
        self.assertEqual(self.server.calls('session/resume'), [{'sessionId': self.session}])
        self.assertEqual(self.server.calls('initialize')[0]['model'], 'deepseek-pro')
        self.assertEqual((self.server.preset, self.server.mode), ('standard', 'read-only'))
        self.assertEqual(self.server.calls('session/prompt')[0]['contentBlocks'],
                         [dict(type='text', text=self.request['text'])])

    def test_summary_still_refuses_pending_material(self):
        self.request.update(purpose='handoffSummary', text=worker.handoff_summary.prompt())
        self.request['from'] = self.request['target']
        worker.handoffs.dispatch.return_value = {'items': [dict(state='pending', target=self.request['target'])]}
        with self.assertRaises(worker.Refused):
            self.run_worker()
        self.assertFalse(self.server.sent)

    def test_permission_change_before_delivery(self):
        self.records[1].update(mode='workspace-write', permission='workspace-write')
        with self.assertRaises(worker.Refused):
            self.run_worker()
        self.assertFalse(self.server.calls('session/prompt'))

    def test_create_new_fast_completion_before_prompt_ack(self):
        self.request.update(target='', expected='')
        session = 'session-' + self.request['requestId']
        self.server.delayed, self.server.turn = True, 1
        self.records = [dict(missing=True), dict(id=session, project=str(self.project), turn='',
            preset='neon', createdAt=1, mode='', permission='', policy='')]
        (self.project/'neon.patch.yml').touch()
        with patch.object(worker, 'BASE', self.project):
            self.assertEqual(self.run_worker(), ['started', 'finished'])
        self.assertFalse(self.server.calls('session/resume'))
        self.assertEqual(self.server.calls('initialize')[0]['model'], 'deepseek-flash')
        self.assertEqual(self.receipts[0]['threadId'], 'deepseek:'+session)
        self.assertEqual(self.receipts[0]['turnId'], '1')

    def test_recheck_after_lease(self):
        self.records[1]['turn'] = '4'
        with self.assertRaises(worker.Refused):
            self.run_worker()
        self.assertTrue(self.server.calls('session/resume'))
        self.assertFalse(self.server.calls('session/prompt'))

    def test_refuse_ineligible_before_sdk(self):
        for change in [dict(project='/'), dict(id='other'), dict(provider='other'), dict(preset='unknown'),
                       dict(policy='never'), dict(mode='danger-full-access'), dict(turn='9')]:
            self.records = [dict(self.info, **change)]
            with self.assertRaises(worker.Refused):
                self.run_worker()
        self.assertFalse(self.server.sent)

    def test_reject_bad_requests(self):
        for change in [dict(target='cindy:one'), dict(expected='03'), dict(expected='-1'),
                       dict(source='codex'), dict(op='startCodex'), dict(text='仅分享资料'),
                       dict(text='接手任务\n  '), dict(text='接手任务\n'+'文'*4000)]:
            with self.assertRaises(worker.Refused):
                worker.validate(dict(self.request, **change))

    def test_occupied_never_falls_back(self):
        self.server.occupied = True
        with self.assertRaises(worker.Refused):
            self.run_worker()
        self.assertFalse(self.server.calls('session/prompt'))
        self.assertTrue(self.server.closed)

    def test_pending_manual_material(self):
        worker.handoffs.dispatch.return_value = {'items': [dict(state='pending', target=self.request['target'])]}
        with self.assertRaises(worker.Refused):
            self.run_worker()
        self.assertFalse(self.server.sent)

    def test_asks_are_never_approved_or_answered(self):
        self.server.interactive = ['approval/request', 'user-question/ask']
        self.assertEqual(self.run_worker(), ['started', 'attention'])
        self.assertEqual([m['result'] for m in self.server.sent if 'result' in m],
                         [dict(outcome='rejected'), dict(cancelled=True)])

    def test_interactive_approval_waits_for_matching_audit_decision(self):
        s = self.server
        def event(kind, **data):
            return dict(method='session.event', params=dict(sessionId=self.session,
                event=dict(type=kind, data=data)))
        s.approval_frames = [
            event('tool/call', turn=4, callId='exec-1', name='exec', arguments='{"command":"pwd"}'),
            event('approval/asked', id='audit-1', callId='exec-1', toolName='exec'),
            dict(id='rpc-1', method='approval/request', params=dict(sessionId=self.session,
                 callId='exec-1', toolName='exec', reason='需要执行'))]
        send = s.send
        def send_with_ack(msg):
            send(msg)
            if msg.get('id') == 'rpc-1' and 'result' in msg:
                s.frames.appendleft(event('approval/decided', id='audit-1', outcome='rejected'))
        s.send = send_with_ack
        def emit(row):
            self.receipts.append(row)
            if row['state'] == 'approval':
                self.assertTrue(row['canAllow'])
                s.approvals.decide(dict(s.approvals.base(row['approvalId']),
                                       action='approvalDecision', decision='deny'))
        worker.dispatch(self.request, emit, s.open, control=object())
        self.assertEqual([row['state'] for row in self.receipts],
                         ['started', 'approval', 'approvalResolved', 'finished'])
        self.assertEqual(self.receipts[2]['status'], 'denied')
        self.assertEqual([m for m in s.sent if m.get('id') == 'rpc-1'],
                         [dict(jsonrpc='2.0', id='rpc-1', result={'outcome':'rejected'})])

    def test_lost_ack_no_retry(self):
        self.server.lost = True
        self.assertEqual(self.run_worker(), ['unknown'])

    def test_wrong_message_or_turn_never_marks_started(self):
        for field, value in [('user', 'different-id'), ('turn', 7)]:
            self.server, self.receipts = Harness(), []
            self.records = [self.info, self.info]
            setattr(self.server, field, value)
            self.assertEqual(self.run_worker(), ['unknown'])

    def test_foreign_session_events_are_ignored(self):
        self.server.frames.append(dict(method='session.event', params=dict(sessionId='other',
                                  event=dict(type='turn/start', data=dict(turn=50)))))
        self.server.outcome = 'error'
        self.assertEqual(self.run_worker(), ['started', 'failed'])


class LivePipeTests(unittest.TestCase):
    """Exercise the real transport using a local, account-free SDK stand-in."""
    def open_server(self, source):
        folder = tempfile.TemporaryDirectory(prefix='neon-offline-sdk-')
        self.addCleanup(folder.cleanup)
        project = Path(folder.name)
        script = project/'sdk.py'
        script.write_text(source)
        server = worker.Server.__new__(worker.Server)
        worker.dispatch_io.StdioWorker.__init__(server,
            [sys.executable, '-I', '-B', '-u', str(script)], project,
            {'PATH': '/usr/bin:/bin', 'HOME': folder.name})
        server.session, server.blocked, server.on_event = 'offline-session', False, None
        self.addCleanup(self.stop_server, server)
        return server

    @staticmethod
    def stop_server(server):
        if server.proc.poll() is None:
            server.proc.kill()
            server.proc.wait(timeout=2)
        for stream in (server.proc.stdin, server.proc.stdout):
            if not stream.closed:
                stream.close()

    def test_shutdown_deadline_survives_pending_approval(self):
        server = self.open_server('import sys\nfor line in sys.stdin: pass\n')
        read_fd, write_fd = os.pipe()
        rows, errors = [], []
        bridge = worker.dispatch_approvals.Approvals('deepseek', {'requestId': uid()},
            rows.append, server.send, worker.dispatch_approvals.ControlInput(read_fd), lambda: True)
        server.approvals = bridge
        bridge.bind('deepseek:offline-session', '1')
        bridge.handle(dict(id='offline-approval', method='approval/request',
                           params=dict(sessionId=server.session, reason='Offline lifecycle test')))
        self.assertEqual(len(bridge.pending), 1)

        def close():
            try:
                server.close()
            except Exception as error:
                errors.append(error)

        closing = threading.Thread(target=close, daemon=True)
        closing.start()
        try:
            # A still-open UI pipe must not turn shutdown's four-second
            # deadline into the approval's ten-minute interactive lifetime.
            closing.join(5.5)
            self.assertFalse(closing.is_alive(), 'pending approval suspended the shutdown deadline')
            self.assertFalse(errors)
            self.assertIsNotNone(server.proc.poll())
            self.assertFalse(bridge.pending)
            self.assertEqual(rows[-1]['status'], 'stale')
        finally:
            # Unblock the old implementation even when the assertion fails;
            # no test child or background cleanup may survive this test.
            os.close(write_fd)
            closing.join(2)
            if closing.is_alive():
                self.stop_server(server)
                closing.join(2)
            os.close(read_fd)

    def test_fast_events_before_ack_route_real_control_decision_and_reap_sdk(self):
        server = self.open_server('''
import json, sys
def out(message):
    print(json.dumps(message), flush=True)
def event(kind, **data):
    out({'method': 'session.event', 'params': {'sessionId': 'offline-session',
         'event': {'type': kind, 'data': data}}})
wait_id, finished = None, False
for line in sys.stdin:
    message = json.loads(line)
    method = message.get('method')
    if method == 'session/prompt':
        event('turn/start', turn=1)
        event('user/message', id='owned-input', source={'kind': 'user'})
        event('tool/call', turn=1, callId='exec-1', name='exec', arguments='{"command":"pwd"}')
        event('approval/asked', id='audit-1', callId='exec-1', toolName='exec')
        out({'id': 'approval-1', 'method': 'approval/request', 'params': {
             'sessionId': 'offline-session', 'callId': 'exec-1', 'toolName': 'exec', 'reason': 'Offline'}})
        out({'id': message['id'], 'result': {'messageId': 'owned-input'}})
    elif method == 'session/wait':
        wait_id = message['id']
        if finished:
            out({'id': wait_id, 'result': {}})
    elif message.get('id') == 'approval-1':
        assert message['result'] == {'outcome': 'rejected'}
        event('approval/decided', id='audit-1', outcome='rejected')
        event('turn/end', turn=1, reason={'kind': 'completed'})
        finished = True
        if wait_id is not None:
            out({'id': wait_id, 'result': {}})
    elif method == 'shutdown':
        out({'id': message['id'], 'result': {}})
        break
''')
        read_fd, write_fd = os.pipe()
        rows = []
        request = dict(requestId=uid(), expected='')
        def emit(row):
            rows.append(row)
            if row['state'] == 'approval':
                decision = dict(server.approvals.base(row['approvalId']),
                                action='approvalDecision', decision='deny')
                os.write(write_fd, (json.dumps(decision)+'\n').encode())
        turn = worker.Turn(request, server.session, emit)
        server.approvals = worker.dispatch_approvals.Approvals('deepseek', request, emit,
            server.send, worker.dispatch_approvals.ControlInput(read_fd), lambda: True)
        turn.approvals = server.approvals
        # Bound the failure path independently of production interactive TTL.
        watchdog = threading.Timer(5, lambda: server.proc.kill() if server.proc.poll() is None else None)
        watchdog.start()
        try:
            self.assertEqual(turn.send(server, '接手任务\n离线管道验证'), 'finished')
            server.close()
            self.assertEqual([row['state'] for row in rows], ['started', 'approval', 'approvalResolved'])
            self.assertEqual(rows[-1]['status'], 'denied')
            self.assertEqual(server.proc.poll(), 0)
        finally:
            watchdog.cancel()
            watchdog.join()
            os.close(write_fd)
            os.close(read_fd)


class DiagnosticTests(unittest.TestCase):
    def test_provider_refusal_reports_stage_without_changing_outcome(self):
        output = io.StringIO()
        with patch.object(worker, 'STAGE', 'initialize'), \
                patch.object(worker.sys, 'argv', ['worker']), \
                patch.object(worker.sys, 'stdin', io.TextIOWrapper(io.BytesIO(b'{}'))), \
                patch.object(worker, 'dispatch', side_effect=worker.Refused(worker.UNAVAILABLE)), \
                contextlib.redirect_stdout(output):
            worker.main()
        self.assertEqual(json.loads(output.getvalue()), dict(state='refused',
                         error=worker.UNAVAILABLE + ' [DS:initialize:unavailable]'))

    def test_failure_categories_do_not_expose_exception_contents(self):
        for exception, category in [(PermissionError('private/path'), 'permission'),
                                    (FileNotFoundError('private/path'), 'missing-file'),
                                    (TimeoutError('secret'), 'timeout'),
                                    (RuntimeError('private provider output'), 'internal')]:
            with patch.object(worker, 'STAGE', 'initialize'):
                self.assertEqual(worker.unavailable(exception),
                                 worker.UNAVAILABLE + ' [DS:initialize:' + category + ']')


if __name__ == '__main__':
    unittest.main()
