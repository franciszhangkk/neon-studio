"""Codex conversation binding, real stdio contract and storage, with offline models."""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

import collaboration_client
import discuss
import project_registry
import setup_project


class MeetingTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home=Path(temp.name).resolve()
        self.project=self.home/'项目 A'
        self.project.mkdir()
        for module, name in ((project_registry, 'Projects'), (setup_project, 'Cooperation')):
            override = patch.object(module, 'ROOT', self.home/name)
            override.start()
            self.addCleanup(override.stop)
        self.codex=self.home/'.codex'
        self.store=self.home/'Library/Application Support/NeonStudio/Discussions'
        stub=patch.multiple(discuss,CODEX=self.codex, STORE=self.store, CINDY=self.home/'owners')
        for mock in (patch.object(collaboration_client,'active_instance',return_value=(1, 2)),
                     patch.object(discuss.gemini,'available',return_value=True),
                     patch.object(discuss,'deepseek_call',return_value={})):
            mock.start()
            self.addCleanup(mock.stop)
        stub.start()
        self.addCleanup(stub.stop)
        self.thread,self.turn=str(uuid.uuid4()),str(uuid.uuid4())
        self.file=self.codex/'sessions'/'session.jsonl'
        self.file.parent.mkdir(parents=True)
        self.db=sqlite3.connect(self.codex/'state_5.sqlite')
        self.addCleanup(self.db.close)
        self.db.executescript('CREATE TABLE threads(id,cwd,rollout_path,thread_source,archived);CREATE TABLE thread_spawn_edges(child_thread_id);')
        self.db.execute('INSERT INTO threads VALUES(?,?,?,?,0)',(self.thread,str(self.project),str(self.file),'user'))
        self.db.commit()
        self.event('task_started')
        self.file.open('ab').close()
        with self.file.open('ab') as f:
            f.write(b'{"type":"response_item","content":"hidden '+b'X'*250000+b'"}\n')
        setup_project.ROOT.mkdir()
        discuss.write(setup_project.manifest(setup_project.project_id(self.project)),
                      dict(connectorVersion=setup_project.CONNECTOR_VERSION, installed=True, enabled=False, project=str(self.project), registration='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))
        project_registry.configure(self.project, manual_allowed=True, expected_revision=0)
        self.ask=dict(mode='B',provider='gemini',topic='怎么排列工位？',question='请帮我找一个反例。')
        self.notes=self.store/(self.thread+'-'+self.turn+'.json')

    def event(self,kind):
        with self.file.open('a') as out:
            print(json.dumps(dict(type='event_msg',payload={'type':kind,'turn_id':self.turn})),file=out)

    def rpc(self, name='ask_colleague', args=None, thread=True):
        params = dict(name=name, arguments=self.ask if args is None else args)
        if thread:
            params['_meta'] = {'threadId':self.thread}
        return discuss.rpc(dict(id=1,method='tools/call',params=params), self.project, registration='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')['result']

    def test_valid_call_only_forwards_verified_identity(self):
        import collaboration_client
        with patch.object(collaboration_client,'request',return_value='local reply') as relay, \
                patch.object(discuss.gemini,'ask',side_effect=AssertionError('legacy send')):
            result = self.rpc()
            self.assertFalse(result['isError'], result)
            self.assertEqual(result['content'][0]['text'], 'local reply')
            self.assertEqual(relay.call_args.kwargs, dict(project=self.project,host='codex',thread=self.thread,turn=self.turn))
            self.assertEqual(relay.call_args.args, ('ask_colleague', self.ask))
        self.assertFalse(self.store.exists())

    def test_offline_calls_cannot_reach_legacy_senders_or_write_executable_mail(self):
        import collaboration_client
        with patch.object(collaboration_client,'request',side_effect=RuntimeError('App offline')) as relay, \
                patch.object(discuss.gemini,'ask',side_effect=AssertionError('legacy Gemini')), \
                patch.object(discuss.codex_guest,'ask',side_effect=AssertionError('legacy Codex')), \
                patch.object(discuss,'cindy_ask',side_effect=AssertionError('legacy Cindy')), \
                patch.object(discuss,'deepseek_call',side_effect=AssertionError('legacy DeepSeek')):
            for name,args in [('discussion_status',{}),('discussion_status',dict(features='choice',reason='两种方案')),
                              ('ask_colleague',self.ask),('end_discussion',dict(conclusion='结束'))]:
                self.assertTrue(self.rpc(name,args)['isError'])
            self.assertEqual(relay.call_count, 4)
        self.assertFalse(self.store.exists())

    def test_retry_is_rejected_without_contacting_app(self):
        import collaboration_client
        with patch.object(collaboration_client,'request') as relay:
            with self.assertRaisesRegex(RuntimeError, '不能重试'):
                discuss.run('ask_colleague',self.ask,self.thread,self.project,retry=True)
            relay.assert_not_called()

    def test_cached_old_registration_cannot_use_new_connector(self):
        import collaboration_client
        request=dict(id=1,method='tools/call',params=dict(name='ask_colleague',arguments=self.ask,
                     _meta={'threadId':self.thread}))
        with patch.object(collaboration_client,'request') as relay:
            self.assertTrue(discuss.rpc(request,self.project,registration='old-registration')['result']['isError'])
            record=setup_project.manifest(setup_project.project_id(self.project))
            discuss.write(record,dict(enabled=True,project=str(self.project),registration='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))
            self.assertTrue(self.rpc()['isError'])
            relay.assert_not_called()

    def test_missing_and_malformed_tokens_do_not_expose_or_run_tools(self):
        listing=dict(id=1,method='tools/list')
        call=dict(id=2,method='tools/call',params=dict(name='discussion_status',arguments={}))
        with patch.object(collaboration_client,'request') as relay:
            for host in ('codex','gemini'):
                for token in (None, '', 'a'*31, 'A'*32, 'a'*32+'\n', 'b'*32):
                    self.assertEqual(discuss.rpc(listing,self.project,host,token)['result']['tools'], [])
                    self.assertTrue(discuss.rpc(call,self.project,host,token)['result']['isError'])
            relay.assert_not_called()
        for arguments in ([], ['--registration','missing']):
            result=subprocess.run([sys.executable,'-I','-B',discuss.__file__,'--project',str(self.project),
                                   *arguments,'serve'],env=dict(HOME=str(self.home)),input=b'',
                                  capture_output=True,timeout=3)
            self.assertNotEqual(result.returncode,0)
            self.assertIn(b'--registration',result.stderr)

    def test_parked_or_conflicted_connector_is_unavailable_even_with_live_app(self):
        record=setup_project.manifest(setup_project.project_id(self.project))
        current=discuss.read(record)
        with patch.object(collaboration_client,'request') as relay, patch.object(discuss,'active_session') as session:
            for extra in (dict(parkedConnector={}),dict(connectorError='edited')):
                discuss.write(record,dict(current,**extra))
                self.assertEqual(discuss.rpc(dict(id=1,method='tools/list'),self.project,
                                             registration='a'*32)['result']['tools'],[])
                self.assertTrue(self.rpc('discussion_status',{})['isError'])
                self.assertTrue(self.rpc('end_discussion',dict(conclusion='@inbox'))['isError'])
            relay.assert_not_called()
            session.assert_not_called()

    def test_host_bindings_and_untrusted_tool_arguments_are_rejected(self):
        import collaboration_client
        with patch.object(collaboration_client,'request') as relay:
            self.assertTrue(self.rpc(thread=False)['isError'])
            for statement in ["UPDATE threads SET thread_source='subagent'", "UPDATE threads SET archived=1",
                              "INSERT INTO thread_spawn_edges VALUES('"+self.thread+"')", "UPDATE threads SET cwd='/'"]:
                self.db.execute(statement);self.db.commit()
                self.assertTrue(self.rpc()['isError'])
                self.db.execute("UPDATE threads SET thread_source='user',archived=0,cwd=?",(str(self.project),))
                self.db.execute('DELETE FROM thread_spawn_edges');self.db.commit()
            for changes in ({'thread':'forged'},{'provider':'codex'},{'mode':'A'},{'question':'password=123456'},
                            {'question':'/Users/example/private'},{'question':'q'*1601}):
                self.assertTrue(self.rpc(args=dict(self.ask,**changes))['isError'])
            self.event('task_complete')
            self.assertTrue(self.rpc()['isError'])
            relay.assert_not_called()

    def test_payload_first_completion_stops_old_turn_even_for_long_final(self):
        for size in (1500,100000,5*1024*1024):
            with self.subTest(size=size):
                self.turn=str(uuid.uuid4())
                self.event('task_started')
                self.assertEqual(discuss.current_turn(self.thread,self.project),self.turn)
                with self.file.open('a') as stream:
                    print(json.dumps(dict(type='event_msg',payload=dict(
                        type='task_complete',turn_id=self.turn,last_agent_message='x'*size)),sort_keys=True),file=stream)
                with self.assertRaises(RuntimeError):
                    discuss.current_turn(self.thread,self.project)

    def test_new_turn_in_same_host_is_forwarded_as_new_identity(self):
        import collaboration_client
        with patch.object(collaboration_client,'request',return_value='{}') as relay:
            self.assertFalse(self.rpc()['isError'])
            previous=self.turn
            self.event('task_complete')
            self.turn=str(uuid.uuid4());self.event('task_started')
            self.assertFalse(self.rpc()['isError'])
            self.assertNotEqual(previous,relay.call_args.kwargs['turn'])
            self.assertEqual(relay.call_args.kwargs['thread'],self.thread)

    def test_initialize_is_silent_and_only_describes_explicit_actions(self):
        with patch.object(collaboration_client,'request') as relay, patch.object(discuss,'active_session') as session:
            for host in ('codex','gemini'):
                info=discuss.rpc(dict(id=1,method='initialize',params={}),self.project,host)['result']
                self.assertNotIn('instructions',info)
                listing=discuss.rpc(dict(id=2,method='tools/list'),self.project,host,'a'*32)['result']['tools']
                expected={'discussion_status','ask_colleague','end_discussion'}
                if host=='codex':
                    expected.add('wait_for_studio_answer')
                self.assertEqual({tool['name'] for tool in listing},expected)
                for item in listing:
                    description=item['description']
                    self.assertIn('仅在用户明确要求通过霓虹工作室执行此操作时使用', description)
                    self.assertIn('普通对话和任务无需调用', description)
                    for forbidden in ('每轮', '简单任务也要报', '请立即调用', 'request_user_input_async',
                                      'confirmed=true', 'sent=false'):
                        self.assertNotIn(forbidden, description)
                ask=next(tool for tool in listing if tool['name']=='ask_colleague')
                self.assertIn('需要确认时由 App 在本次调用中请求确认。不要重复提交同一问题，失败不重试。',ask['description'])
            session.assert_not_called()
            relay.assert_not_called()

    def test_offline_empty_catalog_and_cached_calls_stop_before_session_lookup(self):
        listing=dict(id=2,method='tools/list')
        with patch.object(collaboration_client,'active_instance',return_value=None) as app, \
                patch.object(collaboration_client,'request') as relay, \
                patch.object(discuss,'active_session') as session, patch('replies.receive') as wait:
            for host in ('codex','gemini'):
                self.assertNotIn('instructions',discuss.rpc(dict(id=1,method='initialize'),self.project,host)['result'])
                self.assertEqual(discuss.rpc(listing,self.project,host)['result']['tools'],[])
            app.return_value=(3, 4)
            self.assertEqual(discuss.rpc(listing,self.project,'codex','revoked')['result']['tools'],[])
            self.assertTrue(discuss.rpc(listing,self.project,'codex','a'*32)['result']['tools'])
            app.return_value=None
            self.assertEqual(discuss.rpc(listing,self.project)['result']['tools'],[])
            for name,args in [('discussion_status',{}),('discussion_status',dict(features='none',reason='问候')),
                              ('ask_colleague',self.ask),('end_discussion',dict(conclusion='结束')),
                              ('wait_for_studio_answer',{})]:
                result=self.rpc(name,args)
                self.assertTrue(result['isError'])
                self.assertEqual(result['content'][0]['text'],collaboration_client.UNAVAILABLE)
            session.assert_not_called()
            relay.assert_not_called()
            wait.assert_not_called()

    def test_legacy_two_stage_confirmation_cannot_write_or_request_resubmission(self):
        with patch.object(discuss,'write') as write, patch.object(discuss,'status') as status:
            with self.assertRaisesRegex(RuntimeError,'旧会前确认入口已停用'):
                discuss.verify_send(None,None,None,None,None,None)
            write.assert_not_called()
            status.assert_not_called()

    def test_explicit_answer_uses_local_channel_with_live_app(self):
        def receive(thread,turn,path,validate,*,online):
            self.assertTrue(online())
            self.assertEqual((thread,turn,path),(self.thread,self.turn,self.file.resolve()))
            validate();self.event('task_complete')
            with self.assertRaises(RuntimeError):validate()
            return '{"status":"stale"}'
        with patch('replies.receive',side_effect=receive) as receiver, \
                patch.object(collaboration_client,'request',side_effect=AssertionError('not collaboration')):
            result=self.rpc('wait_for_studio_answer',{})
            self.assertFalse(result['isError'],result)
            receiver.assert_called_once()
        self.assertFalse(self.store.exists())

    def test_manual_revocation_blocks_answer_even_with_connector_installed(self):
        def receive(thread,turn,path,validate,*,online):
            self.assertTrue(online())
            validate()
            project_registry.configure(self.project,manual_allowed=False,expected_revision=1)
            setup_project.require_registered(self.project,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',active=False)
            with self.assertRaises(RuntimeError):validate()
            return '{"status":"stale"}'
        with patch('replies.receive',side_effect=receive) as receiver:
            self.assertFalse(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_called_once()
        with patch('replies.receive') as receiver:
            self.assertTrue(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_not_called()

    def test_answer_cannot_switch_app_instances_during_wait(self):
        def receive(thread,turn,path,validate,*,online):
            self.assertTrue(online())
            with patch.object(collaboration_client,'active_instance',return_value=(1, 3)):
                self.assertFalse(online())
                with self.assertRaises(RuntimeError):
                    validate()
            return '{"status":"unavailable"}'
        with patch('replies.receive',side_effect=receive) as receiver:
            result=self.rpc('wait_for_studio_answer',{})
            self.assertEqual(json.loads(result['content'][0]['text'])['status'], 'unavailable')
            receiver.assert_called_once()

    def test_installed_connector_without_manual_permission_cannot_receive_answer(self):
        path=project_registry.ROOT/(setup_project.project_id(self.project)+'.json')
        path.unlink()
        with patch('replies.receive') as receiver:
            self.assertTrue(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_not_called()

    def test_manual_grant_does_not_replace_connector_identity(self):
        setup_project.manifest(setup_project.project_id(self.project)).unlink()
        with patch('replies.receive') as receiver:
            self.assertTrue(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_not_called()


if __name__=='__main__':
    unittest.main()
