"""Offline app-to-host handoffs. Use only synthetic identities and temporary inboxes."""
import concurrent.futures
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import uuid

import collaboration_client
import antigravity_host
import cindy_host
import deepseek_host
import discuss
import handoffs
import project_registry
import setup_project


def new_id():
    return str(uuid.uuid4())


class HandoffTests(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.home = Path(home.name).resolve()
        self.project = self.home/'Cafe\u0301 项目'
        self.project.mkdir()
        self.studio = hashlib.sha256(str(self.home/'Café 项目').encode()).hexdigest()[:24]
        self.root = self.home/'Library/Application Support/NeonStudio/Handoffs'
        self.thread, self.turn, self.sender = new_id(), new_id(), new_id()
        self.text = '待交接的工作\n保留条件和排版。\n只有参考意义。'
        for stub in (
            patch.multiple(discuss, STORE=self.root.with_name('Discussions'),
                           CINDY=self.home/'owners', CODEX=self.home/'.codex'),
            patch.object(setup_project, 'ROOT', self.home/'registration'),
            patch.object(project_registry, 'ROOT', self.home/'Projects'),
            patch.object(collaboration_client, 'active_instance', return_value=(1, 2)),
            patch.object(collaboration_client, 'request', return_value=json.dumps(dict(grade='A',inviteCount=0))),
            patch.object(discuss, 'status', side_effect=lambda host: dict(
                availableProviders=[], allowedProviders=[], paused=False)),
            patch.object(discuss, 'deepseek_call', side_effect=AssertionError('no providers')),
            patch.object(discuss.gemini, 'ask', side_effect=AssertionError('no providers')),
            patch.object(discuss.codex_guest, 'ask', side_effect=AssertionError('no providers')),
            patch.object(discuss, 'cindy_ask', side_effect=AssertionError('no providers')),
        ):
            stub.start()
            self.addCleanup(stub.stop)
        setup_project.ROOT.mkdir()
        manifest = setup_project.manifest(setup_project.project_id(self.project))
        discuss.write(manifest, dict(connectorVersion=setup_project.CONNECTOR_VERSION,installed=True,enabled=False, project=str(self.project), registration='cccccccccccccccccccccccccccccccc'))
        project_registry.configure(self.project,manual_allowed=True,expected_revision=0)
        self.file = discuss.CODEX/'sessions'/'test.jsonl'
        self.file.parent.mkdir(parents=True)
        self.db = sqlite3.connect(discuss.CODEX/'state_5.sqlite')
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE threads(id,cwd,rollout_path,thread_source,archived);
            CREATE TABLE thread_spawn_edges(child_thread_id);
        """)
        self.db.execute("INSERT INTO threads VALUES(?,?,?,'user',0)",
                        (self.thread, str(self.project), str(self.file)))
        self.db.commit()
        self.start()

    def start(self):
        self.turn = new_id()
        self.file.write_text(json.dumps(dict(type='event_msg',payload=dict(
            type='task_started',thread_id=self.thread,turn_id=self.turn)))+'\n')

    def request(self, **changes):
        return {**{'op':'put', 'studio':self.studio, 'from':self.sender,
                   'target':self.thread, 'source':'codex', 'text':self.text}, **changes}

    def put(self, **changes):
        return handoffs.dispatch(self.request(**changes), self.root)['ticket']

    def items(self):
        result = handoffs.dispatch(dict(op='list'), self.root)
        self.assertTrue(result['ok'])
        for item in result['items']:
            self.assertEqual(set(item), set(handoffs.FIELDS))
        return {item['ticket']:item for item in result['items']}

    def cli(self, data):
        result = subprocess.run([sys.executable, '-I', '-B', handoffs.__file__],
                                input=json.dumps(data), text=True, capture_output=True,
                                check=True, env=dict(HOME=str(self.home)), timeout=8)
        self.assertEqual(result.stderr, '')
        return json.loads(result.stdout)

    def manual(self, ticket):
        value = discuss.run('end_discussion', dict(conclusion='@handoff '+ticket),
                            self.thread, self.project)
        return json.loads(value)['handoff']

    def pickup(self):
        return json.loads(discuss.run('end_discussion',dict(conclusion='@inbox'),
                                      self.thread,self.project))

    def grade(self):
        return json.loads(discuss.run('discussion_status',dict(features='none',reason='本机测试'),
                                      self.thread,self.project))

    def test_app_protocol_and_cancellation(self):
        self.assertEqual(self.cli(dict(op='list')), dict(ok=True,items=[]))
        self.assertFalse(self.root.exists())
        put = self.cli(self.request(text='月'*4000))
        self.assertEqual(set(put), {'ticket','expires','ok'})
        self.assertTrue(put['ok'])
        self.assertRegex(put['ticket'], r'^[0-9a-f]{32}$')
        item, = self.cli(dict(op='list'))['items']
        self.assertEqual(set(item), set(handoffs.FIELDS))
        self.assertEqual(item['expires']-item['at'], 86400)
        self.assertEqual(item['expires'], put['expires'])
        self.assertEqual(stat.S_IMODE(self.root.stat().st_mode), 0o700)
        self.assertTrue(all(stat.S_IMODE(p.stat().st_mode)==0o600 for p in self.root.iterdir()))
        self.assertEqual(self.cli(dict(op='cancel',ticket=put['ticket'])), dict(ok=True))
        self.assertEqual(self.items()[put['ticket']]['state'], 'cancelled')
        with self.assertRaises(RuntimeError):
            self.manual(put['ticket'])
        self.assertFalse(any('月' in p.read_text() for p in self.root.iterdir()))

    def test_wrong_recipient_and_invalid_input(self):
        for bad in [{'studio':'a'*25}, {'from':self.thread.upper()}, {'from':'../a'}, {'target':'../id'},
                    {'target':'cindy:a'}, {'source':'unknown'}, {'source':'gemini'}, {'text':''},
                    {'text':'月'*4000+'x'}, {'text':None}, {'text':'a\0b'}]:
            with self.subTest(bad=list(bad)):
                with self.assertRaises(handoffs.Refused):
                    self.put(**bad)
        for ticket in [self.put(studio='0'*24),self.put(target=new_id()),
                       self.put(target='',source='cindy'),self.put(target='',**{'from':self.thread})]:
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
            self.assertEqual(self.items()[ticket]['state'], 'pending')
        self.assertNotIn('handoff',self.grade())
        self.assertFalse(self.cli(dict(op='claim',ticket=ticket))['ok'])
        error = self.cli(dict(op='cancel',ticket='../'+self.text))
        self.assertFalse(error['ok'])
        self.assertNotIn(self.text, error['error'])

    def test_expiration_and_receipt_cleanup(self):
        ticket = self.put()
        expires = self.items()[ticket]['expires']
        with patch.object(handoffs.time,'time',return_value=expires):
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
            self.assertEqual(self.items()[ticket]['state'], 'expired')
            self.assertNotIn('text',json.loads((self.root/(ticket+'.json')).read_text()))
        with patch.object(handoffs.time,'time',return_value=expires+86400):
            self.assertEqual(self.items(), {})

    def test_manual_is_local_and_never_writes_meetings(self):
        ticket = self.put(target='')
        self.assertNotIn('handoff',self.grade())
        note = discuss.STORE/(self.thread+'-'+self.turn+'.json')
        note.parent.mkdir(parents=True, exist_ok=True)
        discuss.write(note, dict(state='replied',thread=self.thread,turn=self.turn,messages=[]))
        before = {p:p.read_bytes() for p in discuss.STORE.rglob('*') if p.is_file()}
        discuss.status.reset_mock()
        for bad in ['../other', ticket+' extra', ticket.upper()+'!']:
            with self.assertRaises(RuntimeError):
                self.manual(bad)
        result = self.manual(ticket)
        self.assertEqual(result['text'], self.text)
        self.assertEqual(result['ref'],ticket[-8:])
        self.assertIn('授权',result['notice'])
        self.assertNotIn(ticket, json.dumps(result))
        with self.assertRaises(RuntimeError):
            self.manual(ticket)
        self.assertEqual(before,{p:p.read_bytes() for p in discuss.STORE.rglob('*') if p.is_file()})
        discuss.status.assert_not_called()
        self.assertEqual(self.items()[ticket]['target'],'')
        self.assertEqual(self.items()[ticket]['state'],'claimed')
        self.assertFalse(any('待交接' in p.read_text() for p in self.root.iterdir()))

    def test_manual_code_never_falls_back_to_another_delivery(self):
        older = self.put()
        requested = self.put(text='本次指定的交接')
        another = self.put(text='留给下一轮')
        answer = self.pickup()['handoff']
        self.assertEqual(answer['ref'],older[-8:])
        self.assertEqual(self.manual(requested)['text'],'本次指定的交接')
        for ticket in (older,requested,uuid.uuid4().hex):
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
        self.assertEqual(self.items()[another]['state'],'pending')
        self.start()
        self.assertEqual(self.pickup()['handoff']['ref'],another[-8:])

    def test_parked_or_cached_clients_cannot_pick_up_after_studio_exits(self):
        record=setup_project.manifest(setup_project.project_id(self.project))
        discuss.write(record,dict(discuss.read(record),parkedConnector={'existing':{}}))
        codex=self.put()
        deepseek=self.put(source='deepseek',target='deepseek:host')
        with patch.object(collaboration_client,'active_instance',return_value=None), \
                patch.object(handoffs,'claim') as claim:
            for command in ('@inbox','@handoff '+codex):
                with self.assertRaises(RuntimeError):
                    discuss.run('end_discussion',dict(conclusion=command),self.thread,self.project)
            for command in ('@inbox','@handoff '+deepseek):
                with self.assertRaises(RuntimeError):
                    deepseek_host.handle(dict(tool='end_discussion',args=dict(conclusion=command),
                                              project=str(self.project),id='host',turn='1'))
            claim.assert_not_called()
        self.assertTrue(all(entry['state']=='pending' for entry in self.items().values()))
        for extra in (dict(parkedConnector={}),dict(connectorError='edited')):
            current=discuss.read(record)
            current.pop('parkedConnector',None)
            discuss.write(record,dict(current,**extra))
            with self.assertRaises(RuntimeError):
                deepseek_host.handle(dict(tool='end_discussion',args=dict(conclusion='@inbox'),
                                          project=str(self.project),id='host',turn='1'))
            with self.assertRaises(RuntimeError):
                self.manual(codex)
            self.assertNotIn('handoff',self.pickup())
            self.assertTrue(all(entry['state']=='pending' for entry in self.items().values()))

    def test_inbox_commands_never_reach_the_meeting_channel_or_a_new_app(self):
        ticket=self.put()
        with patch.object(collaboration_client,'active_instance',side_effect=[(1,2),(1,3)]):
            self.assertNotIn('handoff',self.pickup())
        with self.assertRaises(RuntimeError):
            discuss.run('end_discussion',dict(conclusion='@inbox extra'),self.thread,self.project)
        collaboration_client.request.assert_not_called()
        self.assertEqual(self.items()[ticket]['state'],'pending')

    def test_system_alias_is_accepted_only_for_the_same_directory(self):
        if sys.platform != 'darwin' or self.project.parts[1] != 'private':
            self.skipTest('macOS system alias')
        alias = Path('/',*self.home.parts[2:])/'Café 项目'
        self.assertTrue(alias.samefile(self.project))
        studio = hashlib.sha256(str(alias).encode()).hexdigest()[:24]
        ticket = self.put(studio=studio)
        with patch.object(Path,'samefile',return_value=False):
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
        self.assertEqual(self.manual(ticket)['ref'],ticket[-8:])

    def test_stalled_lock_and_interrupted_write_do_not_consume(self):
        ticket = self.put()
        with patch.object(handoffs,'fcntl') as lock, \
             patch.object(handoffs.time,'monotonic',side_effect=[1,2]):
            lock.flock.side_effect = BlockingIOError
            self.assertNotIn('handoff',self.grade())
            lock.flock.assert_not_called()
            self.assertNotIn('handoff',self.pickup())
            lock.flock.assert_called_once()
        with patch.object(os,'replace',side_effect=OSError):
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
        self.assertFalse(list(self.root.glob('.tmp-*')))
        self.assertEqual(self.items()[ticket]['state'],'pending')
        self.assertEqual(self.manual(ticket)['text'],self.text)

    def test_only_explicit_pickup_consumes_one_bound_item_per_turn(self):
        ticket = self.put()
        self.assertNotIn('handoff',json.loads(discuss.run('discussion_status',{},None,self.project)))
        with self.assertRaises(RuntimeError):
            discuss.run('discussion_status',dict(features='bad',reason='无效'),self.thread,self.project)
        self.assertEqual(self.items()[ticket]['state'],'pending')
        self.assertNotIn('handoff',self.grade())
        self.assertNotIn('handoff',json.loads(discuss.run('end_discussion',
            dict(conclusion='@grade choice|用户要求复核'),self.thread,self.project)))
        self.assertEqual(self.items()[ticket]['state'],'pending')
        first = self.pickup()
        self.assertEqual(first['handoff']['text'],self.text)
        self.assertEqual(self.items()[ticket]['state'],'claimed')
        other = self.put(text='第二份')
        self.assertNotIn('handoff', self.pickup())
        self.assertEqual(self.items()[other]['state'],'pending')
        self.start()
        self.assertEqual(self.pickup()['handoff']['text'],'第二份')
        self.assertFalse(any('待交接' in p.read_text() for p in discuss.STORE.rglob('*.json')))

    def test_only_active_primary_codex_in_the_enabled_project(self):
        ticket = self.put()
        for statement in ["UPDATE threads SET thread_source='subagent'",
                          "UPDATE threads SET archived=1",
                          "INSERT INTO thread_spawn_edges SELECT id FROM threads",
                          "UPDATE threads SET cwd='/'"]:
            self.db.execute(statement)
            self.db.commit()
            with self.assertRaises(RuntimeError):
                self.manual(ticket)
            self.db.execute("UPDATE threads SET thread_source='user',archived=0,cwd=?",(str(self.project),))
            self.db.execute("DELETE FROM thread_spawn_edges")
            self.db.commit()
        self.file.write_text('{"type":"event_msg","payload":{"type":"task_complete"}}\n')
        with self.assertRaises(RuntimeError):
            self.manual(ticket)
        self.assertEqual(self.items()[ticket]['state'],'pending')

    def test_new_manual_revocation_blocks_all_receivers_with_legacy_grant_intact(self):
        project_registry.configure(self.project, manual_allowed=False, expected_revision=1)
        setup_project.require_registered(self.project, 'cccccccccccccccccccccccccccccccc',active=False)
        for host, source, thread in (('codex', 'codex', self.thread),
                                     ('gemini', 'antigravity', self.thread),
                                     ('cindy', 'cindy', 'host'),
                                     ('deepseek', 'deepseek', 'host')):
            with self.subTest(host=host):
                target = thread if host == 'codex' else source+':'+thread
                ticket = self.put(source=source, target=target)
                with self.assertRaises(RuntimeError):
                    discuss.receive_handoff(self.project, host, thread, self.turn, ticket)
                self.assertIsNone(discuss.receive_handoff(self.project, host, thread, self.turn))
                self.assertEqual(self.items()[ticket]['state'], 'pending')
        self.assertNotIn('handoff', self.grade())
        self.assertTrue(all(item['state'] == 'pending' for item in self.items().values()))

    def test_new_manual_grant_does_not_replace_original_connector_gate(self):
        ticket = self.put()
        project_registry.configure(self.project, manual_allowed=True, expected_revision=1)
        manifest = setup_project.manifest(setup_project.project_id(self.project))
        discuss.write(manifest, dict(enabled=False, project=str(self.project), registration='cccccccccccccccccccccccccccccccc'))
        request = dict(id=1, method='tools/call', params=dict(name='end_discussion',
                       arguments=dict(conclusion='@handoff '+ticket), _meta={'threadId':self.thread}))
        result = discuss.rpc(request, self.project, registration='cccccccccccccccccccccccccccccccc')['result']
        self.assertTrue(result['isError'])
        self.assertEqual(self.items()[ticket]['state'], 'pending')

    def test_adapters_and_cross_platform_namespaces(self):
        args = dict(conclusion='@inbox')
        # The same UUID in another provider must not take the Codex delivery.
        codex = self.put()
        gemini = self.put(source='antigravity',target='antigravity:'+self.thread)
        def rpc(meta):
            return discuss.rpc(dict(id=1,method='tools/call',params=dict(
                name='end_discussion',arguments=args,_meta=meta)),
                self.project,host='gemini',registration='cccccccccccccccccccccccccccccccc')['result']
        meta = {antigravity_host.PREFIX+'conversation_id':self.thread}
        with patch.object(antigravity_host, '_active_turn', return_value='3'):
            self.assertTrue(rpc({**meta,antigravity_host.PREFIX+'parent_conversation_id':'parent'})['isError'])
            result = rpc(meta)
        self.assertEqual(json.loads(result['content'][0]['text'])['handoff']['text'],self.text)
        self.assertEqual(self.items()[gemini]['state'],'claimed')
        self.assertEqual(self.items()[codex]['state'],'pending')
        self.put(source='deepseek',target='deepseek:host')
        cached = deepseek_host.handle(dict(project=str(self.project),tool='discussion_status',
                                          args=dict(features='none',reason='旧会话'),id='host',turn='1'))
        self.assertNotIn('handoff',cached)
        reply = deepseek_host.handle(dict(project=str(self.project),tool='end_discussion',
                                          args=args,id='host',turn='1'))
        self.assertEqual(json.loads(reply)['handoff']['text'],self.text)
        self.put(source='cindy',target='cindy:host')
        folder = self.home/'cindy'
        folder.mkdir()
        job = dict(kind='chat',session='host',project=str(self.project),name='end_discussion',listenerEpoch='d'*32,
                   args=args,expires=handoffs.time.time()+30)
        discuss.write(folder/'outgoing.json',job)
        with patch.object(cindy_host,'current_turn',return_value='t'),patch.dict(os.environ,NEON_CINDY_LISTENER='d'*32):
            with self.assertRaises(RuntimeError):
                cindy_host.dispatch(folder,dict(job,kind='worker'))
            self.assertEqual(json.loads(cindy_host.dispatch(folder,job))['handoff']['text'],self.text)

    def test_reject_symlinks_links_and_unsafe_modes_without_blocking_grade(self):
        outside = self.home/'other'
        outside.mkdir()
        self.root.parent.mkdir(parents=True)
        self.root.symlink_to(outside)
        self.assertFalse(self.cli(self.request())['ok'])
        self.assertEqual(list(outside.iterdir()),[])
        self.root.unlink()
        ticket = self.put()
        file = self.root/(ticket+'.json')
        file.chmod(0o644)
        self.assertFalse(self.cli(dict(op='list'))['ok'])
        file.chmod(0o600)
        victim = outside/'data'
        os.link(file,victim)
        self.assertFalse(self.cli(dict(op='cancel',ticket=ticket))['ok'])
        file.unlink()
        file.symlink_to(victim)
        with self.assertRaises(RuntimeError):
            self.manual(ticket)
        self.assertEqual(self.grade()['grade'],'A')
        self.assertEqual(json.loads(victim.read_text())['state'],'pending')

    def test_one_of_several_processes_can_claim(self):
        ticket = self.put()
        # Each worker has its own interpreter and file descriptors.
        code = """import sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
import handoffs
try:
    handoffs.claim(Path(sys.argv[2]),Path(sys.argv[3]),'codex',*sys.argv[4:])
except handoffs.Refused:
    print('refused')
else:
    print('claimed')
"""
        def worker(_):
            return subprocess.check_output([sys.executable,'-I','-B','-c',code,
                str(Path(handoffs.__file__).parent),str(self.root),str(self.project),self.thread,
                self.turn,ticket],text=True,timeout=8,env=dict(HOME=str(self.home))).strip()
        with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
            self.assertCountEqual(pool.map(worker,range(6)),['claimed']+['refused']*5)
        self.assertEqual(self.items()[ticket]['state'],'claimed')


if __name__ == '__main__':
    unittest.main()
