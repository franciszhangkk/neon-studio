"""Offline approval state machine and real duplex pipe replay; no agent accounts."""
import contextlib
import json
import os
from pathlib import Path
import subprocess
import sys
import time
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import dispatch_approvals as module
import dispatch_io
import codex_dispatch
import deepseek_dispatch


def uid():
    return str(uuid.uuid4())


def computer_request(thread, turn, number=42):
    # Official createElicitation default schema and app-server wire metadata.
    return dict(id=number, method='mcpServer/elicitation/request', params=dict(
        threadId=thread, turnId=turn, serverName='node_repl', mode='form',
        message='Allow Computer Use to use "Example App"?',
        requestedSchema={'type': 'object', 'properties': {}}, _meta={
            'codex_approval_kind': 'mcp_tool_call', 'connector_id': 'computer-use',
            'connector_name': 'Computer Use', 'persist': ['session', 'always'],
            'riskLevel': 'low', 'tool_name': 'get_app_state',
            'tool_params': {'app': 'com.example.App'},
            'tool_params_display': [{'name': 'app', 'display_name': 'App', 'value': 'Example App'}]}))


class ApprovalTests(unittest.TestCase):
    def setUp(self):
        self.events, self.sent = [], []
        self.req = {'requestId': uid()}
        self.thread, self.turn = uid(), uid()
        self.bridge = module.Approvals('codex', self.req, self.events.append, self.sent.append,
                                      None, lambda: True)
        self.bridge.bind(self.thread, self.turn)

    def request(self, number=42, method='commandExecution', **params):
        return dict(id=number, method='item/'+method+'/requestApproval', params=dict(
            threadId=self.thread, turnId=self.turn, itemId='item-'+str(number),
            **({'command': 'echo "合成测试"', 'cwd': '/tmp'} if method == 'commandExecution' else {}), **params))

    def decision(self, event=None, **changes):
        event = event or self.events[-1]
        return dict(self.bridge.base(event['approvalId']), action='approvalDecision', decision='allow', **changes)

    def resolve(self, number=42):
        self.bridge.handle(dict(method='serverRequest/resolved', params=dict(threadId=self.thread, requestId=number)))

    @patch.object(module, '_ENGLISH', True)
    def test_english_labels_preserve_commands_paths_and_multiline_messages(self):
        command = 'echo "测试"\n\n工作目录\n允许本轮\n\n命令\npwd'
        reason = '原因\n\n工具参数\n调整按钮'
        request = self.request(reason=reason, networkApprovalContext={'host': 'example.invalid'})
        request['params'].update(command=command, cwd='/tmp/工作目录', **{'工具': '工具参数'})
        self.assertTrue(self.bridge.handle(request))
        card = self.events[-1]
        self.assertEqual((card['title'], card['allowLabel']), ('Run command', 'Allow once'))
        self.assertIn('concurrent requests to the same network destination', card['details'])
        self.assertIn('Command\n' + command + '\n\nWorking directory\n/tmp/工作目录', card['details'])
        self.assertIn('Reason\n' + reason, card['details'])
        self.assertIn('工具\n工具参数', card['details'])  # Unrecognized external key and value.
        self.assertTrue(card['canAllow'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1], dict(id=42, result={'decision': 'accept'}))

    @patch.object(module, '_ENGLISH', True)
    def test_english_turn_and_app_scope_match_unchanged_host_decisions(self):
        permissions = {'fileSystem': {'write': ['/tmp/文件修改']}}
        self.bridge.handle(self.request(1, method='permissions', permissions=permissions))
        event = self.events[-1]
        self.assertEqual(event['allowLabel'], 'Allow for this turn')
        self.assertIn('this turn only', event['details'])
        self.assertIn('/tmp/文件修改', event['details'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result'], dict(permissions=permissions, scope='turn'))
        self.resolve(1)
        request = computer_request(self.thread, self.turn)
        request['params']['message'] = '允许本轮\n\n工作目录\n命令'
        request['params']['_meta']['tool_params_display'][0]['value'] = '应用'
        self.assertTrue(self.bridge.handle(request))
        card = self.events[-1]
        self.assertEqual((card['title'], card['allowLabel']), ('Allow app access', 'Allow for this chat'))
        for fragment in ('This chat only', 'view and control', '“Always allow” will not be saved',
                         'App\n应用', 'App identifier\ncom.example.App', 'access extends beyond this action',
                         'Risk level\nlow', 'Codex request\n' + request['params']['message']):
            self.assertIn(fragment, card['details'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result']['_meta'], {'persist': 'session'})

    @patch.object(module, '_ENGLISH', True)
    def test_english_deny_only_warnings_and_display_bounds(self):
        self.bridge.handle(self.request(1, method='fileChange', grantRoot='/tmp'))
        self.assertFalse(self.events[-1]['canAllow'])
        self.assertEqual(self.events[-1]['title'], 'Edit files')
        self.assertIn('session-wide folder access', self.events[-1]['details'])
        self.bridge.handle(self.request(2, reason='x' * module.MAX_DETAILS))
        self.assertFalse(self.events[-1]['canAllow'])
        self.assertIn('only deny', self.events[-1]['details'])
        self.bridge.handle(self.request(3, availableDecisions=['cancel']))
        self.assertFalse(self.events[-1]['canAllow'])
        self.assertIn('permission scope', self.events[-1]['details'])
        self.assertTrue(all(len(event['details'].encode()) <= module.MAX_DETAILS for event in self.events))

    @patch.object(module, '_ENGLISH', True)
    def test_english_tool_keeps_original_arguments_and_one_time_decision(self):
        self.deepseek()
        arguments = '{"command":"echo 允许此对话"}'
        self.event('tool/call', turn=4, callId='call-1', name='exec', arguments=arguments)
        self.event('approval/asked', id='audit-1', toolName='exec', callId='call-1')
        self.bridge.handle(dict(id='rpc-1', method='approval/request', params=dict(
            sessionId='session-synthetic', toolName='exec', callId='call-1', reason='执行工具')))
        event = self.events[-1]
        self.assertEqual((event['title'], event['allowLabel']), ('Run tool', 'Allow once'))
        self.assertIn('Tool arguments\n' + arguments, event['details'])
        self.assertIn('Reason\n执行工具', event['details'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result'], {'outcome': 'allowed-once'})

    def test_approval_language_is_private_to_the_helper(self):
        code = """import os,sys
sys.path.insert(0,sys.argv[1])
import dispatch_approvals
assert 'NEON_APPROVAL_LANGUAGE' not in os.environ
print(dispatch_approvals._label('允许本轮'))
"""
        for language, expected in [('en', 'Allow for this turn'), ('zh', '允许本轮')]:
            output = subprocess.check_output(
                [sys.executable, '-I', '-B', '-c', code, str(Path(__file__).resolve().parent)],
                text=True, env=dict(os.environ, NEON_APPROVAL_LANGUAGE=language))
            self.assertEqual(output.strip(), expected)

    def test_allow_and_deny_wait_for_host_ack_and_are_one_shot(self):
        for number, choice, expected in [(1, 'allow', 'accept'), (2, 'deny', 'decline')]:
            self.bridge.handle(self.request(number))
            event = self.events[-1]
            self.assertTrue(event['canAllow'])
            self.assertIn('命令\necho', event['details'])
            self.assertNotIn(self.thread, event['details'])
            data = self.decision(event)
            data['decision'] = choice
            self.bridge.decide(data)
            self.assertEqual(self.sent[-1], dict(id=number, result={'decision': expected}))
            self.assertEqual(self.events[-1]['state'], 'approval')
            self.bridge.decide(dict(data, decision='deny' if choice == 'allow' else 'allow'))
            self.assertEqual(len(self.sent), number)
            self.resolve(number)
            self.assertEqual(self.events[-1]['status'], 'allowed' if choice == 'allow' else 'denied')
            self.bridge.decide(data)
            self.assertEqual(len(self.sent), number)

    def test_concurrent_requests_cannot_cross_sessions_or_handles(self):
        self.bridge.handle(self.request(1))
        first = self.events[-1]
        self.bridge.handle(self.request(2))
        second = self.events[-1]
        for field in ('requestId', 'approvalId', 'threadId', 'turnId'):
            data = self.decision(first)
            data[field] = uid()
            self.bridge.decide(data)
        self.assertFalse(self.sent)
        self.bridge.decide(self.decision(second))
        self.assertEqual(self.sent[0]['id'], 2)
        self.resolve(1)
        self.assertEqual(self.events[-1]['status'], 'stale')
        self.bridge.decide(self.decision(first))
        self.assertEqual(len(self.sent), 1)

    def test_completed_turn_and_foreign_turn_requests_fail_closed(self):
        self.bridge.handle(self.request())
        click = self.decision()
        self.bridge.handle(dict(method='turn/completed', params=dict(
            threadId=self.thread, turn={'id': self.turn})))
        self.bridge.decide(click)
        self.assertEqual(self.events[-1]['status'], 'stale')
        self.assertFalse(self.sent)
        self.bridge.handle(self.request(9))
        self.assertEqual(self.sent[-1]['result']['decision'], 'decline')

    def test_permissions_only_grant_requested_profile_for_current_turn(self):
        permissions = {'fileSystem': {'write': ['/tmp/example']}, 'network': {'enabled': True}}
        self.bridge.handle(self.request(method='permissions', permissions=permissions))
        self.assertEqual(self.events[-1]['allowLabel'], '允许本轮')
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result'], dict(permissions=permissions, scope='turn'))

    def test_complete_file_diff_required_and_session_root_is_not_granted(self):
        self.bridge.handle(self.request(method='fileChange'))
        self.assertFalse(self.events[-1]['canAllow'])
        self.bridge.decide(self.decision())
        self.assertFalse(self.sent)
        self.resolve()
        self.bridge.handle(dict(method='item/started', params=dict(threadId=self.thread, turnId=self.turn,
            item={'id': 'item-2', 'type': 'fileChange', 'changes': [{'path': '/tmp/a', 'diff': '+hello'}]})))
        self.bridge.handle(self.request(2, method='fileChange'))
        self.assertTrue(self.events[-1]['canAllow'])
        self.assertIn('+hello', self.events[-1]['details'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result'], {'decision': 'accept'})
        self.bridge.handle(self.request(3, method='fileChange', grantRoot='/tmp'))
        self.assertFalse(self.events[-1]['canAllow'])
        self.assertIn('会话级目录授权', self.events[-1]['details'])

    def test_unavailable_accept_and_large_details_still_allow_denial(self):
        self.bridge.handle(self.request(1, availableDecisions=['cancel']))
        self.assertFalse(self.events[-1]['canAllow'])
        click = self.decision()
        click['decision'] = 'deny'
        self.bridge.decide(click)
        self.assertEqual(self.sent[-1]['result']['decision'], 'cancel')
        self.bridge.handle(self.request(2, reason='字' * module.MAX_DETAILS))
        event = self.events[-1]
        self.assertFalse(event['canAllow'])
        self.assertLess(len(event['details'].encode()), module.MAX_DETAILS)
        click = self.decision()
        click['decision'] = 'deny'
        self.bridge.decide(click)
        self.assertEqual(self.sent[-1]['result']['decision'], 'decline')

    def test_timeout_and_disabled_project_do_not_approve(self):
        self.bridge.handle(self.request())
        click = self.decision()
        with patch.object(module.time, 'monotonic', return_value=time.monotonic()+module.TTL+1):
            self.bridge.decide(click)
        self.assertEqual(self.sent[-1]['result']['decision'], 'decline')
        self.assertEqual(self.events[-1]['status'], 'stale')
        self.bridge.handle(self.request(2))
        self.bridge.project_check = lambda: False
        with self.assertRaises(ConnectionError):
            self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1]['result']['decision'], 'decline')

    def test_requests_before_start_ack_are_held_until_bound(self):
        self.bridge.thread = self.bridge.turn = None
        self.bridge.handle(self.request())
        self.assertFalse(self.events)
        self.bridge.bind(self.thread, self.turn)
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.assertTrue(self.events[-1]['canAllow'])

    def test_computer_app_consent_returns_only_session_and_waits_for_resolution(self):
        request = computer_request(self.thread, self.turn)
        self.assertTrue(self.bridge.handle(request))
        event = self.events[-1]
        self.assertEqual((event['kind'], event['allowLabel']), ('appAccess', '允许此对话'))
        self.assertTrue(event['canAllow'])
        for detail in ('Example App', 'com.example.App', 'node_repl', '查看和操作', '授权范围不限于此操作'):
            self.assertIn(detail, event['details'])
        click = self.decision()
        # Untrusted UI fields must not widen or overwrite the precomputed reply.
        click.update(content={'anything': True}, _meta={'persist': 'always'})
        self.bridge.decide(click)
        self.assertEqual(self.sent, [dict(id=42, result={
            'action': 'accept', 'content': {}, '_meta': {'persist': 'session'}})])
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.bridge.decide(dict(click, decision='deny'))
        self.assertEqual(len(self.sent), 1)
        self.resolve(99)
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.resolve()
        self.assertEqual(self.events[-1]['status'], 'allowed')
        self.bridge.decide(click)
        self.assertEqual(len(self.sent), 1)

    def test_computer_app_consent_supported_servers_and_operations(self):
        for number, (server, tool) in enumerate(
                ( (server, tool) for server in module.COMPUTER_SERVERS for tool in module.COMPUTER_APP_TOOLS), 1):
            with self.subTest(server=server, tool=tool):
                request = computer_request(self.thread, self.turn, number)
                request['params']['serverName'] = server
                request['params']['_meta']['tool_name'] = tool
                request['params']['_meta']['persist'] = ['session']
                request['params']['_meta']['riskLevel'] = 'high' if number % 2 else 'low'
                request['params']['requestedSchema'].update(required=None, **{'$schema': None})
                self.assertTrue(self.bridge.handle(request))
                self.assertTrue(self.events[-1]['canAllow'])
                self.bridge.decide(dict(self.decision(), decision='deny'))
                self.assertEqual(self.sent[-1], dict(id=number, result={
                    'action': 'decline', 'content': None, '_meta': None}))
                self.resolve(number)
                self.assertEqual(self.events[-1]['status'], 'denied')

    def test_unrelated_elicitations_use_existing_unsupported_path(self):
        variants = [dict(mode=mode) for mode in ('url', 'openai/form', 'openaiForm', 'openai/userVerification', None)]
        variants += [dict(serverName=name) for name in ('arbitrary-mcp', None, ['node_repl'], {'name': 'node_repl'})]
        variants += [dict(_meta=meta) for meta in (None, {}, [], {'connector_id': 'computer-use'})]
        for fields in variants:
            with self.subTest(fields=fields):
                request = computer_request(self.thread, self.turn)
                request['params'].update(fields)
                self.assertFalse(self.bridge.handle(request))
        for key, value in [('tool_name', 'start_audio_recording'), ('tool_name', 'unknown'),
                           ('tool_name', []), ('tool_name', {}), ('connector_id', 'other'),
                           ('codex_approval_kind', 'other')]:
            request = computer_request(self.thread, self.turn)
            request['params']['_meta'][key] = value
            self.assertFalse(self.bridge.handle(request))
        self.assertFalse(self.events)
        self.assertFalse(self.sent)

    def test_codex_host_routes_computer_consent_and_rejects_other_forms(self):
        server = object.__new__(codex_dispatch.Server)
        server.thread, server.terminal, server.blocked = self.thread, None, False
        server.send, server.approvals = self.sent.append, self.bridge
        server.handle(computer_request(self.thread, self.turn))
        self.assertFalse(server.blocked)
        self.assertTrue(self.events[-1]['canAllow'])
        self.assertFalse(self.sent)
        request = computer_request(self.thread, self.turn, 43)
        request['params']['mode'] = 'openai/userVerification'
        server.handle(request)
        self.assertTrue(server.blocked)
        self.assertEqual(self.sent[-1]['id'], 43)
        self.assertEqual(self.sent[-1]['error']['code'], -32601)

    def test_computer_app_incomplete_or_expanded_consent_cannot_be_allowed(self):
        mutations = [
            lambda p: p.pop('requestedSchema'),
            lambda p: p.update(requestedSchema={'type': 'object', 'properties': {'answer': {'type': 'string'}}}),
            lambda p: p['requestedSchema'].update(required=['answer']),
            lambda p: p['requestedSchema'].update(**{'$ref': 'https://example.invalid/schema'}),
            lambda p: p['requestedSchema'].update(**{'$schema': 'unknown-dialect'}),
            lambda p: p['_meta'].pop('persist'),
            lambda p: p['_meta'].update(persist=['always']),
            lambda p: p['_meta'].update(persist=['session', 'unknown']),
            lambda p: p['_meta'].update(persist='session'),
            lambda p: p['_meta'].update(tool_params={}),
            lambda p: p['_meta'].update(tool_params={'app': ''}),
            lambda p: p['_meta'].update(tool_params={'app': 'com.example.App', 'scope': 'all'}),
            lambda p: p['_meta'].update(tool_params={'app': 'com.example.App\nother'}),
            lambda p: p['_meta'].update(tool_params={'app': ['com.example.App']}),
            lambda p: p['_meta'].pop('tool_params_display'),
            lambda p: p['_meta'].pop('riskLevel'),
            lambda p: p['_meta'].update(riskLevel='unknown'),
            lambda p: p['_meta'].update(connector_name='Other'),
            lambda p: p['_meta'].update(unknown_scope='all'),
            lambda p: p.update(environmentId='another-environment'),
            lambda p: p.update(unknown_scope='all'),
        ]
        for number, mutate in enumerate(mutations, 1):
            with self.subTest(number=number):
                request = computer_request(self.thread, self.turn, number)
                mutate(request['params'])
                self.assertTrue(self.bridge.handle(request))
                self.assertFalse(self.events[-1]['canAllow'])
                before = len(self.sent)
                self.bridge.decide(self.decision())
                self.assertEqual(len(self.sent), before)
                self.bridge.decide(dict(self.decision(), decision='deny'))
                self.assertEqual(self.sent[-1]['result'], {'action': 'decline', 'content': None, '_meta': None})
                self.resolve(number)

    def test_computer_app_requires_current_thread_and_turn(self):
        for field, value in [('threadId', uid()), ('turnId', uid()), ('turnId', None)]:
            request = computer_request(self.thread, self.turn)
            request['params'][field] = value
            self.assertTrue(self.bridge.handle(request))
            self.assertEqual(self.sent[-1]['result'], {'action': 'decline', 'content': None, '_meta': None})
        request = computer_request(self.thread, self.turn)
        request['params'].pop('turnId')
        self.assertTrue(self.bridge.handle(request))
        self.assertFalse(self.events)
        self.assertEqual(len(self.sent), 4)

    def test_computer_app_timeout_cancellation_and_early_shutdown_decline(self):
        request = computer_request(self.thread, self.turn)
        self.bridge.handle(request)
        click = self.decision()
        with patch.object(module.time, 'monotonic', return_value=time.monotonic()+module.TTL+1):
            self.bridge.decide(click)
        self.assertEqual(self.sent[-1]['result'], {'action': 'decline', 'content': None, '_meta': None})
        self.assertEqual(self.events[-1]['status'], 'stale')
        self.bridge.decide(click)
        self.assertEqual(len(self.sent), 1)
        self.bridge.handle(computer_request(self.thread, self.turn, 43))
        click = self.decision()
        self.resolve(43)
        self.bridge.decide(click)
        self.assertEqual(len(self.sent), 1)
        self.bridge.thread = self.bridge.turn = None
        self.bridge.handle(computer_request(self.thread, self.turn, 44))
        self.bridge.invalidate(answer=True)
        self.assertEqual(self.sent[-1], dict(id=44, result={'action': 'decline', 'content': None, '_meta': None}))
        self.bridge.handle(computer_request(self.thread, self.turn, 45))
        self.assertEqual(self.sent[-1]['result']['action'], 'decline')

    def test_computer_app_missing_item_event_does_not_resolve_consent(self):
        self.bridge.handle(computer_request(self.thread, self.turn))
        self.bridge.handle(dict(method='item/completed', params=dict(threadId=self.thread, turnId=self.turn, item={})))
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.assertTrue(self.bridge.pending)

    def test_computer_app_large_prompt_is_bounded_and_deny_only(self):
        request = computer_request(self.thread, self.turn)
        request['params']['message'] = '字' * module.MAX_DETAILS
        self.bridge.handle(request)
        self.assertFalse(self.events[-1]['canAllow'])
        self.assertLess(len(self.events[-1]['details'].encode()), module.MAX_DETAILS)
        self.bridge.decide(dict(self.decision(), decision='deny'))
        self.assertEqual(self.sent[-1]['result']['action'], 'decline')

    def test_codex_rpc_budget_resumes_after_long_human_wait(self):
        server = object.__new__(codex_dispatch.Server)
        server.seq, server.thread, server.terminal, server.blocked = 0, self.thread, None, False
        server.send = self.sent.append
        server.approvals = self.bridge
        self.bridge.send = server.send
        clock = [100.0]
        incoming = [self.request(), dict(method='serverRequest/resolved', params=dict(
            threadId=self.thread, requestId=42)), dict(id=1, result={'ok': True})]
        def read(until):
            if len(incoming) == 2:
                clock[0] += 40
                self.bridge.decide(self.decision())
            elif until < clock[0]:
                raise TimeoutError('approval wait exhausted RPC budget')
            return incoming.pop(0)
        server.read = read
        with patch.object(module.time, 'monotonic', side_effect=lambda: clock[0]):
            self.assertEqual(server.call('synthetic/rpc', {}), {'ok': True})
        self.assertEqual(self.events[-1]['status'], 'allowed')

    def test_cached_cancellation_wins_at_fairness_boundary(self):
        self.bridge.handle(self.request())
        click = self.decision()
        server = object.__new__(dispatch_io.StdioWorker)
        server.approvals, server._approval_frames = self.bridge, 64
        resolved = dict(method='serverRequest/resolved', params=dict(threadId=self.thread, requestId=42))
        server.buffer = bytearray((json.dumps(resolved)+'\n').encode())
        with patch.object(server, 'read_control', side_effect=lambda _: self.bridge.decide(click)) as drain:
            self.bridge.handle(server.read(time.monotonic()+3))
            drain.assert_not_called()
        self.bridge.decide(click)
        self.assertFalse(self.sent)
        self.assertEqual(self.events[-1]['status'], 'stale')

    def deepseek(self):
        self.thread, self.turn = 'deepseek:session-synthetic', '4'
        self.bridge = module.Approvals('deepseek', self.req, self.events.append, self.sent.append, None, lambda: True)
        self.bridge.bind(self.thread, self.turn)

    def event(self, kind, **data):
        self.bridge.handle(dict(method='session.event', params=dict(sessionId='session-synthetic',
                                                                  event=dict(type=kind, data=data))))

    def test_deepseek_binds_exact_call_and_audit_before_allowing(self):
        self.deepseek()
        self.event('tool/call', turn=4, callId='call-1', name='exec', arguments='{"command":"pwd"}')
        self.event('approval/asked', id='audit-1', toolName='exec', callId='call-1')
        self.bridge.handle(dict(id='rpc-1', method='approval/request', params=dict(
            sessionId='session-synthetic', toolName='exec', callId='call-1', reason='需要执行')))
        self.assertTrue(self.events[-1]['canAllow'])
        self.assertIn('pwd', self.events[-1]['details'])
        self.bridge.decide(self.decision())
        self.assertEqual(self.sent[-1], dict(jsonrpc='2.0', id='rpc-1', result={'outcome': 'allowed-once'}))
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.event('approval/decided', id='audit-other', outcome='allowed-once')
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.event('approval/decided', id='audit-1', outcome='allowed-once')
        self.assertEqual(self.events[-1]['status'], 'allowed')

    def test_deepseek_reason_alone_or_ambiguous_audit_cannot_grant(self):
        self.deepseek()
        self.event('approval/asked', id='audit-1', toolName='exec', callId='call-1')
        request = dict(id='rpc-1', method='approval/request', params=dict(
            sessionId='session-synthetic', toolName='exec', callId='call-1', reason='safe'))
        self.bridge.handle(request)
        self.assertFalse(self.events[-1]['canAllow'])
        self.bridge.decide(self.decision())
        self.assertFalse(self.sent)
        self.event('approval/decided', id='audit-1', outcome='cancelled')
        self.assertEqual(self.events[-1]['status'], 'stale')
        self.event('tool/call', turn=4, callId='call-1', name='exec', arguments='{}')
        self.event('approval/asked', id='audit-2', toolName='exec', callId='call-1')
        self.event('approval/asked', id='audit-3', toolName='exec', callId='call-1')
        self.bridge.handle(dict(request, id='rpc-2'))
        self.assertFalse(self.events[-1]['canAllow'])


class TransportDeadlineTests(unittest.TestCase):
    def process(self, code):
        server = dispatch_io.StdioWorker([sys.executable, '-u', '-c', code],
                                         '/tmp', dispatch_io.worker_env(Path.home()))
        self.addCleanup(server.close)
        return server

    def test_slow_first_frame_uses_full_rpc_deadline_before_approval_setup(self):
        # SDK initialization may be silent for more than one polling interval.
        server = self.process('import sys,time\ntime.sleep(1.3)\n'
                              'print(\'{"id":1,"result":{}}\',flush=True)\n'
                              'sys.stdin.readline()\n')
        self.assertEqual(server.read(time.monotonic()+4), {'id': 1, 'result': {}})

    def test_partial_frame_can_wait_across_poll_intervals(self):
        server = self.process('import sys,time\nsys.stdout.write(\'{"id":\')\n'
                              'sys.stdout.flush()\ntime.sleep(1.3)\n'
                              'print(\'2,"result":{}}\',flush=True)\n'
                              'sys.stdin.readline()\n')
        self.assertEqual(server.read(time.monotonic()+4), {'id': 2, 'result': {}})

    def test_silent_worker_still_expires_at_actual_deadline(self):
        server = self.process('import sys\nsys.stdin.readline()\n')
        start = time.monotonic()
        with self.assertRaises(TimeoutError):
            server.read(start+1.3)
        elapsed = time.monotonic()-start
        self.assertGreaterEqual(elapsed, 1.25)
        self.assertLess(elapsed, 3)


class PipeTests(unittest.TestCase):
    def setUp(self):
        self.read_fd, self.write_fd = os.pipe()
        self.addCleanup(lambda: os.close(self.read_fd))
        self.addCleanup(lambda: self.write_fd is not None and os.close(self.write_fd))
        self.events = []
        self.thread, self.turn, self.req = uid(), uid(), {'requestId': uid()}

    def process(self, immediate_resolution=False, request=None):
        request = request or dict(id=42, method='item/commandExecution/requestApproval', params=dict(
            threadId=self.thread, turnId=self.turn, itemId='one', command='pwd', cwd='/tmp'))
        resolved = dict(method='serverRequest/resolved', params=dict(threadId=self.thread, requestId=42))
        code = 'import sys,json\nprint(' + repr(json.dumps(request)) + ',flush=True)\n'
        if immediate_resolution:
            code += 'print(' + repr(json.dumps(resolved)) + ',flush=True)\n'
        code += 'answer=json.loads(sys.stdin.readline())\n'
        code += 'print(json.dumps({"method":"test/decision","params":answer}),flush=True)\n'
        if not immediate_resolution:
            code += 'print(' + repr(json.dumps(resolved)) + ',flush=True)\n'
        server = dispatch_io.StdioWorker([sys.executable, '-u', '-c', code], '/tmp', os.environ.copy())
        control = module.ControlInput(self.read_fd)
        bridge = module.Approvals('codex', self.req, self.events.append, server.send, control, lambda: True)
        bridge.bind(self.thread, self.turn)
        server.approvals = bridge
        self.addCleanup(server.close)
        bridge.handle(server.read(time.monotonic()+3))
        return server, bridge

    def test_actual_duplex_transport_routes_click_and_waits_for_ack(self):
        server, bridge = self.process()
        handle = self.events[-1]['approvalId']
        click = dict(bridge.base(handle), action='approvalDecision', decision='allow')
        os.write(self.write_fd, (json.dumps(click)+'\n').encode())
        decision = server.read(time.monotonic()+3)
        self.assertEqual(decision['params']['result'], {'decision': 'accept'})
        self.assertEqual(self.events[-1]['state'], 'approval')
        bridge.handle(server.read(time.monotonic()+3))
        self.assertEqual(self.events[-1]['status'], 'allowed')

    def test_actual_duplex_computer_consent_preserves_official_response_frame(self):
        server, bridge = self.process(request=computer_request(self.thread, self.turn))
        click = dict(bridge.base(self.events[-1]['approvalId']), action='approvalDecision', decision='allow')
        os.write(self.write_fd, (json.dumps(click)+'\n').encode())
        decision = server.read(time.monotonic()+3)
        self.assertEqual(decision['params'], dict(id=42, result={
            'action': 'accept', 'content': {}, '_meta': {'persist': 'session'}}))
        self.assertEqual(self.events[-1]['state'], 'approval')
        bridge.handle(server.read(time.monotonic()+3))
        self.assertEqual(self.events[-1]['status'], 'allowed')

    def test_native_eof_rejects_pending_and_unblocks_worker(self):
        server, bridge = self.process()
        os.close(self.write_fd)
        self.write_fd = None
        with self.assertRaises(EOFError):
            server.read(time.monotonic()+3)
        self.assertEqual(self.events[-1]['status'], 'stale')
        # The host receives an explicit rejection before its pipe is closed.
        server.approvals = None
        decision = server.read(time.monotonic()+3)
        self.assertEqual(decision['params']['result'], {'decision': 'decline'})

    def test_broken_ui_output_cannot_prevent_host_process_cleanup(self):
        server, bridge = self.process()
        def gone(_):
            raise BrokenPipeError('UI exited')
        bridge.emit = gone
        server.close()
        self.assertIsNotNone(server.proc.poll())
        self.assertTrue(server.proc.stdin.closed)
        self.assertTrue(server.proc.stdout.closed)

    def test_busy_provider_cannot_starve_ui_decisions(self):
        code = 'import sys\nsys.stdout.write(\'{"method":"tick","params":{}}\\n\'*100000)\nsys.stdout.flush()\n'
        server = dispatch_io.StdioWorker([sys.executable, '-u', '-c', code], '/tmp', os.environ.copy())
        sent = []
        bridge = module.Approvals('codex', self.req, self.events.append, sent.append,
                                  module.ControlInput(self.read_fd), lambda: True)
        bridge.bind(self.thread, self.turn)
        server.approvals = bridge
        # The synthetic producer exits on its output pipe closing, avoiding a
        # long shutdown timeout from its intentionally saturated output stream.
        self.addCleanup(server.close)
        self.addCleanup(server.proc.terminate)
        self.assertEqual(server.read(time.monotonic()+3)['method'], 'tick')
        bridge.handle(dict(id=1, method='item/commandExecution/requestApproval', params=dict(
            threadId=self.thread, turnId=self.turn, itemId='cmd-1', command='pwd')))
        click = dict(bridge.base(self.events[-1]['approvalId']), action='approvalDecision', decision='allow')
        os.write(self.write_fd, (json.dumps(click)+'\n').encode())
        for _ in range(5000):
            server.read(time.monotonic()+3)
            if sent:
                break
        self.assertEqual(sent, [dict(id=1, result={'decision':'accept'})])

    def test_initial_request_preserves_following_frames(self):
        initial, following = {'text': '初始任务'}, {'action': 'approvalDecision'}
        os.write(self.write_fd, (json.dumps(initial)+'\n'+json.dumps(following)+'\n').encode())
        control = module.ControlInput(self.read_fd)
        self.assertEqual(control.initial(), initial)
        frames = []
        control.drain(frames.append)
        self.assertEqual(frames, [following])

    def test_large_summary_initial_frame_does_not_expand_decision_frames(self):
        initial, following = {'text': 'x'*120000}, {'action': 'approvalDecision'}
        frame = (json.dumps(initial)+'\n'+json.dumps(following)+'\n').encode()
        chunks = [frame[i:i+4096] for i in range(0,len(frame),4096)]
        control = module.ControlInput(self.read_fd)
        with patch.object(module.os, 'read', side_effect=chunks):
            self.assertEqual(control.initial(), initial)
        frames = []
        control.drain(frames.append)
        self.assertEqual(frames, [following])
        control.buffer = bytearray(b'x'*8193+b'\n')
        with self.assertRaises(ValueError):
            control.drain(frames.append)
        oversized = json.dumps({'text':'x'*160001}).encode()+b'\n'
        chunks = [oversized[i:i+4096] for i in range(0,len(oversized),4096)]
        with patch.object(module.os, 'read', side_effect=chunks), self.assertRaises(ValueError):
            module.ControlInput(self.read_fd).initial()


if __name__ == '__main__':
    unittest.main()
