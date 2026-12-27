"""Real Swift/FD/process tests against a simulated official broker, no model calls."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import select
import sqlite3
import subprocess
import sys
import tempfile
import unittest

HERE=Path(__file__).resolve().parent
REPO=HERE.parents[2]
PROBE=REPO/'.build/cindy-native-probe'
NONCE='a'*32

def line(stream, timeout=5):
    if not select.select([stream],[],[],timeout)[0]:raise AssertionError('missing event')
    text=stream.readline()
    if not text:raise AssertionError('unexpected EOF')
    return json.loads(text)

class NativeTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        subprocess.run(['swiftc','-parse-as-library','-module-cache-path',str(REPO/'.build/Modules'),
            str(REPO/'Demo/Native/StudioCindyChannel.swift'),str(REPO/'Demo/Native/StudioCindyResult.swift'),
            str(REPO/'Demo/Native/StudioCindyGuest.swift'),str(REPO/'Demo/Native/StudioGuest.swift'),
            str(HERE/'NativeProbe.swift'),'-o',str(PROBE)],check=True)

    @contextmanager
    def session(self, nonce=NONCE, target='test-target', schedule='test-schedule', protocol='cindy-script/1'):
        with tempfile.TemporaryDirectory(prefix='neon-native-fd-',dir='/private/tmp') as directory:
            receiver=subprocess.Popen([str(PROBE),directory,NONCE,'test-target','test-schedule'],
                stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
            helper=None
            try:
                self.assertEqual(line(receiver.stdout)['event'],'LISTENING')
                helper=subprocess.Popen([sys.executable,'-I',str(HERE/'pipe_helper.py'),
                    '--socket',directory+'/admission.sock','--nonce',nonce],stdin=subprocess.PIPE,
                    stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
                helper.stdin.write(json.dumps(dict(protocol=protocol,type='start',context=dict(
                    scheduleId=schedule,targetSessionId=target,runId='test-run')))+'\n');helper.stdin.flush()
                yield receiver,helper,Path(directory)
            finally:
                for child in (receiver,helper):
                    if child is not None:
                        if child.poll() is None:child.kill();child.wait(timeout=5)
                        child.stdin.close();child.stdout.close()

    def ready(self, receiver, helper):
        result=line(receiver.stdout)
        self.assertEqual(result['event'],'READY')
        self.assertEqual(result['helperPID'],helper.pid)

    def command(self, child, text):child.stdin.write(text+'\n');child.stdin.flush()

    def capabilities(self, receiver, helper, available=True):
        self.command(receiver,'capabilities')
        request=line(helper.stdout)
        self.assertEqual(request['method'],'host.capabilities')
        self.command(helper,json.dumps(dict(protocol='cindy-script/1',type='call_result',id=request['id'],ok=True,
            result=dict(protocol='cindy-script/1',granted=['sessions.dispatch'],methods=[dict(method='sessions.dispatch',available=available)]))))
        self.assertEqual(line(receiver.stdout)['event'],'CAPABILITIES' if available else 'REJECTED')

    def test_normal_close_removes_socket_and_no_dispatch(self):
        with self.session() as (receiver,helper,scope):
            self.ready(receiver,helper);self.command(receiver,'quit')
            self.assertEqual(line(helper.stdout)['type'],'complete')
            receiver.wait(timeout=5);helper.wait(timeout=5)
            self.assertEqual(receiver.returncode,0);self.assertEqual(helper.stdout.read(),'')
            self.assertFalse((scope/'admission.sock').exists())

    def test_sigkill_removes_only_writer_without_restarting_helper(self):
        with self.session() as (receiver,helper,_):
            self.ready(receiver,helper);receiver.kill();receiver.wait(timeout=5);helper.wait(timeout=5)
            self.assertEqual(helper.stdout.read(),'');self.assertEqual(helper.returncode,0)

    def test_wrong_binding_never_writes_official_input(self):
        for parameters in ({'nonce':'b'*32},{'target':'other-target'},{'schedule':'other-schedule'}):
            with self.subTest(parameters),self.session(**parameters) as (receiver,helper,_):
                self.assertEqual(line(receiver.stdout)['event'],'STOPPED');receiver.wait(timeout=5);helper.wait(timeout=5)
                self.assertEqual(helper.stdout.read(),'')

    def test_unverified_or_unavailable_capability_no_submission(self):
        with self.session() as (receiver,helper,_):
            self.ready(receiver,helper)
            self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'CAPABILITY_NOT_VERIFIED')
            self.capabilities(receiver,helper,False)
            self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'CAPABILITY_NOT_VERIFIED')
            self.assertFalse(select.select([helper.stdout],[],[],0.05)[0])

    def test_acceptance_requires_official_delivery_id(self):
        for accepted in (True,False):
            with self.subTest(accepted=accepted),self.session() as (receiver,helper,_):
                self.ready(receiver,helper);self.capabilities(receiver,helper)
                self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'SUBMITTING')
                request=line(helper.stdout);self.assertEqual(request['method'],'sessions.dispatch')
                self.assertEqual(request['params']['target_session_id'],'test-target')
                result={'target_session_id':'test-target'}
                if accepted:result['delivery_id']='schedule-delivery:test'
                self.command(helper,json.dumps(dict(protocol='cindy-script/1',type='call_result',id=request['id'],ok=True,result=result)))
                self.assertEqual(line(receiver.stdout)['event'],'ACCEPTED' if accepted else 'UNKNOWN')
                self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'DUPLICATE_BLOCKED')
                self.assertFalse(select.select([helper.stdout],[],[],0.05)[0])

    def test_unknown_timeout_is_never_replayed(self):
        with self.session() as (receiver,helper,_):
            self.ready(receiver,helper);self.capabilities(receiver,helper)
            self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'SUBMITTING')
            self.assertEqual(line(helper.stdout)['method'],'sessions.dispatch')
            self.assertEqual(line(receiver.stdout)['event'],'UNKNOWN')
            self.command(receiver,'send');self.assertEqual(line(receiver.stdout)['event'],'DUPLICATE_BLOCKED')
            self.assertFalse(select.select([helper.stdout],[],[],0.05)[0])

    def test_foundation_children_do_not_inherit_even_before_cloexec(self):
        result=subprocess.run([str(PROBE),'inheritance'],capture_output=True,text=True,timeout=30,check=True)
        self.assertEqual(json.loads(result.stdout),dict(event='INHERITANCE_PASSED',children=100))

    def test_result_uses_exact_input_completion_and_does_not_mutate_database(self):
        with tempfile.TemporaryDirectory(prefix='neon-result-',dir='/private/tmp') as directory:
            path=Path(directory)/'test.db';c=sqlite3.connect(path)
            c.execute('create table sessions(id text,permission_mode text,plan_mode_enabled integer,status text,cleared_at integer,parent_session_id text,forked_at_message_id text,created_by_session text,active_turn_started_at integer,last_turn_ended_at integer)')
            c.execute('create table messages(session_id text,client_id text,role text,content text,created_at integer,agent_meta text,rewind_at integer)')
            c.execute("insert into sessions values('owned','default',0,'active',null,null,null,null,10,12)")
            delivery='schedule-delivery:'+'a'*64
            origin=json.dumps({'delivery':'turn','origin':{'kind':'scheduler','scheduleId':'schedule'}})
            c.execute("insert into messages values('owned',?,'user','public',10,?,null)",(delivery,origin))
            meta=json.dumps({'replyToClientId':delivery,'turnCompleted':True})
            c.execute("insert into messages values('owned','answer','assistant','public answer',11,?,null)",(meta,))
            c.commit()
            def read():
                before=path.read_bytes();files=set(Path(directory).iterdir())
                result=subprocess.run([str(PROBE),'result',str(path),'owned',delivery,'schedule'],capture_output=True,text=True,check=True)
                self.assertEqual(path.read_bytes(),before);self.assertEqual(set(Path(directory).iterdir()),files)
                return json.loads(result.stdout)['event']
            self.assertEqual(read(),'COMPLETE')
            for sql,expected in [
                ("update messages set agent_meta='{}' where role='assistant'",'INVALID'),
                ("update messages set agent_meta='"+json.dumps({'replyToClientId':delivery,'turnCompleted':False})+"' where role='assistant'",'WAITING'),
                ("update messages set agent_meta='"+meta+"' where role='assistant'",'COMPLETE'),
                ("update sessions set permission_mode='bypassPermissions'",'INVALID'),
                ("update sessions set permission_mode='default',active_turn_started_at=13",'WAITING'),
                ("update sessions set active_turn_started_at=10",'COMPLETE'),
                ("insert into messages values('owned','takeover','user','other',13,'{}',null)",'INVALID')]:
                c.execute(sql);c.commit();self.assertEqual(read(),expected)
            c.close()

if __name__=='__main__':unittest.main()
