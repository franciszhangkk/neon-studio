"""Synthetic two-client approval relay; never connects to the user's Codex."""
from collections import deque
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import socket
import signal
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import codex_desktop_approvals as worker
import codex_desktop_relay as relay


def uid():
    return str(uuid.uuid4())


class ObserverTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.project = Path(temp.name).resolve()
        self.studio, self.request = 'a'*24, uid()
        self.thread, self.turn = uid(), uid()
        self.events, self.sent = [], []
        self.enabled = True
        def project_for(studio):
            if self.enabled and studio == self.studio:
                return self.project
            raise ValueError()
        self.observer = worker.Observer(dict(action='connect', requestId=self.request, studios=[self.studio]),
            None, self.events.append, self.sent.append, project_for)

    def metadata(self, **changes):
        return dict(id=self.thread, cwd=str(self.project), parentThreadId=None, ephemeral=False,
                    threadSource='user', source='appServer', status={'type':'active'}, **changes)

    def attach(self):
        view = self.observer.metadata(self.metadata())
        self.observer.views[self.thread] = view
        self.observer.resumed(self.thread, dict(thread=self.metadata(), initialTurnsPage=dict(data=[
            dict(id=self.turn, status='inProgress', itemsView='notLoaded', items=[])])))
        return view

    def approval(self, number=42, **overrides):
        params = dict(threadId=self.thread, turnId=self.turn, itemId='item-'+str(number), command='pwd', cwd=str(self.project))
        params.update(overrides)
        return dict(method='item/commandExecution/requestApproval', id=number, params=params)

    def click(self, event=None, decision='allow', **changes):
        event = event or self.events[-1]
        data = dict(action='approvalDecision', requestId=self.request, source='codex',
                    approvalId=event['approvalId'], threadId=self.thread, turnId=self.turn, decision=decision)
        data.update(changes)
        self.observer.decide(data)

    def resolved(self, number=42):
        self.observer.event(dict(method='serverRequest/resolved', params=dict(threadId=self.thread, requestId=number)))

    def test_replayed_request_uses_same_host_id_and_first_click_only(self):
        self.attach()
        request = self.approval()
        self.observer.event(request)
        card = self.events[-1]
        self.observer.event(request)
        self.assertEqual(len(self.events), 1)
        self.assertEqual(card['studio'], self.studio)
        self.assertNotIn('project', card)
        self.click(card)
        self.click(card, decision='deny')
        self.assertEqual(self.sent, [dict(id=42, result={'decision':'accept'})])
        self.assertEqual(self.events[-1]['state'], 'approval')
        self.resolved()
        self.assertEqual(self.events[-1]['status'], 'allowed')
        self.observer.event(request)
        self.assertEqual(len(self.events), 2)

    def test_original_client_wins_race_without_mirror_reply(self):
        self.attach()
        self.observer.event(self.approval())
        card = self.events[-1]
        self.resolved()  # Another client consumed the host's callback.
        self.click(card)
        self.assertFalse(self.sent)
        self.assertEqual(self.events[-1]['status'], 'stale')

    def test_disconnect_and_disable_never_reject_original_request(self):
        for reason in ('disconnect', 'configure', 'project'):
            with self.subTest(reason=reason):
                self.setUp()
                view = self.attach()
                self.observer.event(self.approval())
                card = self.events[-1]
                if reason == 'disconnect':
                    self.observer.invalidate(answer=True)
                elif reason == 'configure':
                    self.observer.decide(dict(action='configure', requestId=self.request, studios=[]))
                else:
                    self.enabled = False
                    self.observer.expire()
                self.click(card)
                self.assertFalse(self.sent)
                self.assertFalse(view['bridge'].pending)
                self.assertEqual(self.events[-1]['status'], 'stale')

    def test_long_wait_keeps_host_pending_prompt_until_actual_resolution(self):
        self.attach()
        self.observer.event(self.approval())
        card = self.events[-1]
        self.assertNotIn('expiresAt', card)
        with patch.object(worker.time, 'monotonic', return_value=time.monotonic()+7200):
            self.observer.expire()
            self.click(card)
        self.assertEqual(self.sent, [dict(id=42,result={'decision':'accept'})])
        self.resolved()
        self.click(card)
        self.assertEqual(len(self.sent), 1)
        self.assertEqual(self.events[-1]['status'], 'allowed')

    def test_foreign_unknown_and_human_ceremony_requests_are_untouched(self):
        self.attach()
        requests = [self.approval(threadId=uid()), self.approval(turnId=uid()), self.approval(kind='humanCommand'),
                    dict(method='some/new/approval', id=43, params={'threadId':self.thread,'turnId':self.turn}),
                    dict(method='mcpServer/elicitation/request', id=44, params=dict(threadId=self.thread,
                         turnId=self.turn, mode='url', serverName='node_repl', url='https://example.com'))]
        for request in requests:
            self.observer.event(request)
        self.assertFalse(self.events)
        self.assertFalse(self.sent)

    def test_exact_identity_and_configuration_required(self):
        self.attach()
        self.observer.event(self.approval())
        card = self.events[-1]
        for field in ('requestId', 'threadId', 'turnId', 'approvalId'):
            self.click(card, **{field:uid()})
        self.assertFalse(self.sent)
        self.observer.decide(dict(action='configure', requestId=uid(), studios=[]))
        self.assertEqual(set(self.observer.allowed), {self.studio})
        self.click(card, decision='deny')
        self.assertEqual(self.sent, [dict(id=42, result={'decision':'decline'})])

    def test_only_confirmed_main_threads_in_enabled_project(self):
        for change in [dict(parentThreadId=uid()), dict(ephemeral=True), dict(threadSource='agent'),
                       dict(threadSource=None), dict(source={'subAgent':'review'}), dict(source='exec'),
                       dict(cwd='/'), dict(status={'type':'notLoaded'})]:
            data = self.metadata()
            data.update(change)
            self.assertIsNone(self.observer.metadata(data))

    def test_resume_without_verified_live_turn_has_no_buttons(self):
        for page in [None, {'data':[]}, {'data':[dict(id=self.turn, status='inProgress',itemsView='full',items=[])]}]:
            self.observer.views[self.thread] = self.observer.metadata(self.metadata())
            self.observer.resumed(self.thread, dict(thread=self.metadata(), initialTurnsPage=page))
            self.observer.event(self.approval())
            self.assertFalse(self.events)
            self.assertFalse(self.sent)

    def test_next_turn_cannot_receive_previous_turn_click(self):
        self.attach()
        self.observer.event(self.approval())
        old = self.events[-1]
        self.observer.event(dict(method='turn/completed', params=dict(threadId=self.thread,turn={'id':self.turn})))
        self.turn = uid()
        self.observer.event(dict(method='turn/started', params=dict(threadId=self.thread,turn={'id':self.turn,'status':'inProgress'})))
        self.observer.event(self.approval(43))
        self.click(old)
        self.assertFalse(self.sent)
        self.click()
        self.assertEqual(self.sent, [dict(id=43,result={'decision':'accept'})])

    def test_discard_message_content_and_command_output(self):
        view = self.attach()
        self.observer.event(dict(method='item/started', params=dict(threadId=self.thread,turnId=self.turn,
            item=dict(id='text',type='agentMessage',text='SYNTHETIC_PRIVATE_HISTORY'))))
        self.observer.event(dict(method='item/started', params=dict(threadId=self.thread,turnId=self.turn,
            item=dict(id='cmd',type='commandExecution',command='pwd',aggregatedOutput='SYNTHETIC_PRIVATE_OUTPUT'))))
        self.assertNotIn('SYNTHETIC_PRIVATE', repr(view['bridge'].items))

    def test_resume_buffer_also_discards_completed_message_content(self):
        view = self.observer.metadata(self.metadata())
        self.observer.views[self.thread] = view
        for kind in ('agentMessage', 'commandExecution'):
            self.observer.event(dict(method='item/completed', params=dict(threadId=self.thread, turnId=self.turn,
                item=dict(id='done',type=kind,text='SYNTHETIC_PRIVATE',aggregatedOutput='SYNTHETIC_PRIVATE'))))
        self.assertNotIn('SYNTHETIC_PRIVATE', repr(view['early']))

    def test_unknown_form_and_managed_checkpoint_are_not_answered(self):
        self.attach()
        params = dict(threadId=self.thread,turnId=self.turn,mode='form',serverName='node_repl',
            message='允许此应用',requestedSchema={'type':'object','properties':{},'required':[]},
            _meta={'codex_approval_kind':'mcp_tool_call','connector_id':'computer-use',
                   'connector_name':'Computer Use','persist':['session'],'riskLevel':'low',
                   'tool_name':'get_app_state','tool_params':{'app':'com.example.App'},
                   'tool_params_display':[{'name':'app','display_name':'App','value':'Example'}]})
        request = dict(method='mcpServer/elicitation/request', id=70, params=params)
        bad = json.loads(json.dumps(request));bad['params']['_meta']['persist']=['always']
        self.observer.event(bad)
        self.assertFalse(self.events)
        self.observer.event(self.approval(kind='futureManagedCheckpoint'))
        self.assertFalse(self.events)
        self.observer.event(request)
        self.assertTrue(self.events[-1]['canAllow'])
        self.click()
        self.assertEqual(self.sent[-1]['result'], dict(action='accept',content={},_meta={'persist':'session'}))


class FakeRPC:
    """One host with an existing desktop-owned turn and a second observer client."""
    def __init__(self, test):
        self.test, self.frames, self.sent = test, deque(), []

    def send(self, msg):
        self.sent.append(msg)
        method = msg.get('method')
        if method == 'thread/loaded/list':
            result = {'data':[self.test.thread]}
        elif method == 'thread/read':
            result = {'thread':self.test.metadata()}
        elif method == 'thread/resume':
            result = dict(thread=self.test.metadata(), initialTurnsPage=dict(data=[
                dict(id=self.test.turn,status='inProgress',itemsView='notLoaded',items=[])]))
        else:
            result = {}
        self.frames.append(dict(id=msg['id'],result=result))
        if method == 'thread/resume':
            self.frames.append(self.test.approval())

    def read(self, _):
        return self.frames.popleft()


class RPCTests(ObserverTests):
    def test_existing_thread_is_only_rejoined_without_starting_or_cloning(self):
        rpc = FakeRPC(self)
        session = worker.Session(rpc, self.observer)
        session.refresh()
        self.observer.event(rpc.read(None))
        self.assertEqual([m['method'] for m in rpc.sent], ['thread/loaded/list','thread/read','thread/resume'])
        self.assertEqual(rpc.sent[-1]['params'], dict(threadId=self.thread,excludeTurns=True,
            initialTurnsPage=dict(limit=1,sortDirection='desc',itemsView='notLoaded')))
        self.assertEqual(self.events[-1]['threadId'], self.thread)
        self.assertTrue(self.events[-1]['canAllow'])
        # Simulate desktop responding first; the observer must remain silent.
        self.resolved()
        self.click(self.events[-2])
        self.assertFalse(self.sent)


class ManifestTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(dir='/private/tmp', prefix='ns-')
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name).resolve()
        self.root, self.sockets = self.base/'manifests', self.base/'sockets'
        self.root.mkdir(mode=0o700); self.sockets.mkdir(mode=0o700)
        self.daemon = self.base/'d'
        self.daemon.mkdir(mode=0o700)
        self.relay = uuid.uuid4().hex
        directory = self.sockets/self.relay
        directory.mkdir(mode=0o700)
        self.socket = socket.socket(socket.AF_UNIX)
        target = self.daemon/hashlib.sha256(os.fsencode(directory/'control.sock')).hexdigest()
        self.socket.bind(str(target))
        target.chmod(0o600)
        (directory/'control.sock').symlink_to(target)
        self.addCleanup(self.socket.close)
        self.cli = self.base/'official-codex'
        self.cli.write_text('fixture')
        self.cli.chmod(0o700)
        self.data = dict(schemaVersion=1,relayId=self.relay,serverPid=123,parentPid=456,
                         cliPath=str(self.cli),socketPath=str(directory/'control.sock'),createdAt=time.time())
        self.file = self.root/(self.relay+'.json')
        self.write()
        def process_identity(args, **_):
            if 'ppid=' in args:
                return f'456 {os.getuid()} {self.cli}\n'
            return f'{os.getuid()} /synthetic/desktop\n'
        for mock in [patch.object(worker,'ROOT',self.root),patch.object(worker,'SOCKET_ROOT',self.sockets),
                     patch.object(relay,'SOCKET_ROOT',self.sockets),
                     patch.object(relay,'DAEMON_SOCKET_ROOT',self.daemon),
                     patch.object(worker,'SERVER_EXECUTABLES',{self.cli:self.cli}),
                     patch.object(worker,'OFFICIAL_CLI',{self.cli}),patch.object(worker.os,'kill'),
                     patch.object(worker,'official_parent',return_value=True),
                     patch.object(worker.subprocess,'check_output',side_effect=process_identity)]:
            mock.start();self.addCleanup(mock.stop)

    def write(self):
        self.file.write_text(json.dumps(self.data));self.file.chmod(0o600)

    def test_valid_private_manifest(self):
        self.assertEqual(worker.manifest(self.file), self.data)

    def test_arbitrary_executable_wrong_socket_or_pid_rejected(self):
        for field, value in [('cliPath','/bin/sh'),('socketPath','/tmp/unrelated.sock'),('serverPid',False),('relayId','x'*32)]:
            before = self.data[field];self.data[field]=value;self.write()
            with self.assertRaises(ValueError):worker.manifest(self.file)
            self.data[field]=before;self.write()
        worker.subprocess.check_output.side_effect=None
        worker.subprocess.check_output.return_value='999 0 /bin/sh\n'
        with self.assertRaises(ValueError):worker.manifest(self.file)

    def test_shared_or_symlinked_manifests_rejected(self):
        self.file.chmod(0o644)
        with self.assertRaises(ValueError):worker.manifest(self.file)
        self.file.chmod(0o600)
        target=self.file.with_suffix('.other');self.file.rename(target);self.file.symlink_to(target)
        with self.assertRaises(ValueError):worker.manifest(self.file)

    def test_parent_uid_and_official_identity_are_required(self):
        worker.subprocess.check_output.side_effect = [f'456 {os.getuid()} {self.cli}', '9999 /synthetic/desktop']
        with self.assertRaises(ValueError):worker.manifest(self.file)
        worker.subprocess.check_output.side_effect = [f'456 {os.getuid()} {self.cli}', f'{os.getuid()} /bin/zsh']
        worker.official_parent.return_value = False
        with self.assertRaises(ValueError):worker.manifest(self.file)


class ServerIdentityTests(unittest.TestCase):
    def test_canonical_and_exact_official_bin_parent_spelling(self):
        cli = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
        expected = worker.SERVER_EXECUTABLES[cli]
        lexical = str(cli.parent/'../CodexCLI.app/Contents/MacOS/codex')
        def resolve(path):
            return expected if str(path) == lexical else path
        with patch.object(Path,'resolve',autospec=True,side_effect=resolve), \
             patch.object(Path,'is_file',return_value=True),patch.object(worker.os,'access',return_value=True):
            self.assertTrue(worker.official_server(cli,str(expected)))
            self.assertTrue(worker.official_server(cli,lexical))
            for bad in ['/private/tmp/official-codex',str(expected)+'.fake',
                        lexical.replace('ChatGPT.app','ChatGPT.app.fake'),
                        lexical.replace('/bin/../','/other/../'),
                        lexical.replace('/bin/../','/bin/../../codex-cli/')]:
                self.assertFalse(worker.official_server(cli,bad))

    def test_external_alias_or_symlinked_components_cannot_claim_server_identity(self):
        cli = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
        expected = worker.SERVER_EXECUTABLES[cli]
        lexical = str(cli.parent/'../CodexCLI.app/Contents/MacOS/codex')
        external = Path('/private/tmp/official-codex')
        with patch.object(Path,'resolve',return_value=expected), \
             patch.object(Path,'is_file',return_value=True),patch.object(worker.os,'access',return_value=True):
            self.assertFalse(worker.official_server(cli,str(external)))
        for replaced in (cli.parent, expected):
            def resolve(path):
                if path == replaced:return external
                return expected if str(path) == lexical else path
            with patch.object(Path,'resolve',autospec=True,side_effect=resolve), \
                 patch.object(Path,'is_file',return_value=True),patch.object(worker.os,'access',return_value=True):
                self.assertFalse(worker.official_server(cli,lexical))


class ParentIdentityTests(unittest.TestCase):
    def test_known_desktop_main_spot_and_versioned_helper(self):
        cli = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
        paths = ['/Applications/ChatGPT.app/Contents/MacOS/ChatGPT',
                 '/Applications/ChatGPT.app/Contents/Resources/Spot.app/Contents/MacOS/Spot',
                 '/Applications/ChatGPT.app/Contents/Frameworks/Codex Framework.framework/Versions/'
                 '159.0.8154.113/Helpers/Codex (Aperitif).app/Contents/MacOS/Codex (Aperitif)']
        with patch.object(Path,'resolve',autospec=True,side_effect=lambda path:path), \
             patch.object(Path,'is_symlink',autospec=True,side_effect=lambda path:path.name=='Spot'), \
             patch.object(worker.os,'readlink',return_value='ChatGPT Dot'), \
             patch.object(Path,'is_file',return_value=True),patch.object(worker.os,'access',return_value=True):
            for path in paths:self.assertTrue(worker.official_parent(cli,path))
            for path in ['/System/Applications/Utilities/Terminal.app/Contents/MacOS/Terminal',
                         paths[0]+'.fake', paths[1].replace('ChatGPT.app','ChatGPT.app.fake'),
                         paths[2].replace('159.0.8154.113','Current'),
                         paths[2].replace('159.0.8154.113','../159.0.8154.113')]:
                self.assertFalse(worker.official_parent(cli,path))
            other = Path('/Applications/Codex.app/Contents/Resources/codex')
            self.assertTrue(worker.official_parent(other,'/Applications/Codex.app/Contents/MacOS/Codex'))
            self.assertFalse(worker.official_parent(other,paths[0]))

    def test_only_exact_official_spot_alias_is_accepted(self):
        cli = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
        spot = Path('/Applications/ChatGPT.app/Contents/Resources/Spot.app/Contents/MacOS/Spot')
        target = spot.with_name('ChatGPT Dot')
        with patch.object(Path,'resolve',autospec=True,side_effect=lambda path:path), \
             patch.object(Path,'is_symlink',autospec=True,side_effect=lambda path:path==spot) as links, \
             patch.object(worker.os,'readlink',return_value='ChatGPT Dot') as readlink, \
             patch.object(Path,'is_file',return_value=True) as regular, \
             patch.object(worker.os,'access',return_value=True) as executable:
            self.assertTrue(worker.official_parent(cli,str(spot)))
            self.assertTrue(worker.official_parent(cli,str(target)))
            for value in ['../ChatGPT Dot',str(target),'/private/tmp/ChatGPT Dot','Other']:
                readlink.return_value=value
                self.assertFalse(worker.official_parent(cli,str(spot)))
            readlink.return_value='ChatGPT Dot'
            links.side_effect=lambda path:path in (spot,target)
            self.assertFalse(worker.official_parent(cli,str(spot)))
            links.side_effect=lambda path:path==spot
            regular.return_value=False
            self.assertFalse(worker.official_parent(cli,str(spot)))
            regular.return_value=True;executable.return_value=False
            self.assertFalse(worker.official_parent(cli,str(spot)))
        with patch.object(Path,'resolve',return_value=Path('/private/tmp/replaced-parent')):
            self.assertFalse(worker.official_parent(cli,str(spot)))

    def test_missing_nonexecutable_or_symlinked_parent_is_rejected(self):
        cli = Path('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex')
        parent = '/Applications/ChatGPT.app/Contents/MacOS/ChatGPT'
        with patch.object(Path,'resolve',return_value=Path('/private/tmp/impostor')):
            self.assertFalse(worker.official_parent(cli,parent))
        with patch.object(Path,'resolve',autospec=True,side_effect=lambda path:path), \
             patch.object(Path,'is_file',return_value=False):
            self.assertFalse(worker.official_parent(cli,parent))
        with patch.object(Path,'resolve',autospec=True,side_effect=lambda path:path), \
             patch.object(Path,'is_file',return_value=True),patch.object(worker.os,'access',return_value=False):
            self.assertFalse(worker.official_parent(cli,parent))


class LifecycleTests(unittest.TestCase):
    def test_ready_then_sigterm_disconnects_and_cleans_observer_only(self):
        class Server:
            def __init__(self):self.sent=[];self.closed=False
            def send(self, msg):self.sent.append(msg)
            def read(self, _):return dict(id=self.sent[-1]['id'],result={})
            def close(self):
                self.approvals.invalidate(answer=True)
                self.closed=True
        server, handlers = Server(), {}
        request = dict(action='connect',requestId=uid(),studios=[])
        output = io.StringIO()
        def terminate(_):handlers[signal.SIGTERM](signal.SIGTERM, None)
        with patch.object(sys,'argv',['worker','--manifest','/synthetic']), \
             patch.object(worker,'manifest',return_value=dict(cliPath='/synthetic/official',socketPath='/synthetic/socket',relayId='a'*32)), \
             patch.object(worker,'validate_control_socket',return_value=Path('/synthetic/socket')), \
             patch.object(worker,'websocket_command',return_value=['synthetic-adapter']), \
             patch.object(worker.shared.ControlInput,'initial',return_value=request), \
             patch.object(worker.dispatch_io,'StdioWorker',return_value=server), \
             patch.object(worker.Session,'refresh',terminate), \
             patch.object(worker.signal,'signal',side_effect=lambda signum,handler:handlers.update({signum:handler})), \
             contextlib.redirect_stdout(output):
            worker.main()
        self.assertTrue(server.closed)
        self.assertEqual([x.get('method') for x in server.sent], ['initialize','initialized'])
        self.assertEqual([json.loads(line)['state'] for line in output.getvalue().splitlines()], ['ready','disconnected'])


if __name__ == '__main__':
    unittest.main()
