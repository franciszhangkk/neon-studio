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
        for mock in (patch.object(discuss.gemini,'available',return_value=True),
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
                      dict(connectorVersion=2, installed=True, enabled=False, project=str(self.project), registration='aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))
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

    def test_initialize_has_runtime_scoped_tools_and_no_write_tool(self):
        info=discuss.rpc(dict(id=1,method='initialize',params={}),self.project)['result']
        self.assertIn('工作室运行',info['instructions'])
        confirmation='需要确认时由 App 在本次调用中请求确认；不要重复提交同一问题；失败不重试。'
        self.assertIn(confirmation,info['instructions'])
        self.assertNotIn('confirmed=true',info['instructions'])
        self.assertNotIn('sent=false',info['instructions'])
        listing=discuss.rpc(dict(id=2,method='tools/list'),self.project)['result']['tools']
        self.assertEqual({tool['name'] for tool in listing},
                         {'discussion_status','ask_colleague','end_discussion','wait_for_studio_answer'})
        self.assertNotIn('set_policy',str(listing))
        for host in ('codex','gemini'):
            ask=next(tool for tool in discuss.tools_for(host) if tool['name']=='ask_colleague')
            self.assertIn(confirmation,ask['description'])

    def test_legacy_two_stage_confirmation_cannot_write_or_request_resubmission(self):
        with patch.object(discuss,'write') as write, patch.object(discuss,'status') as status:
            with self.assertRaisesRegex(RuntimeError,'旧会前确认入口已停用'):
                discuss.verify_send(None,None,None,None,None,None)
            write.assert_not_called()
            status.assert_not_called()

    def test_receive_answer_remains_local_with_app_offline(self):
        import collaboration_client
        def receive(thread,turn,path,validate):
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
        def receive(thread,turn,path,validate):
            validate()
            project_registry.configure(self.project,manual_allowed=False,expected_revision=1)
            setup_project.require_registered(self.project,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')
            with self.assertRaises(RuntimeError):validate()
            return '{"status":"stale"}'
        with patch('replies.receive',side_effect=receive) as receiver:
            self.assertFalse(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_called_once()
        with patch('replies.receive') as receiver:
            self.assertTrue(self.rpc('wait_for_studio_answer',{})['isError'])
            receiver.assert_not_called()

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
