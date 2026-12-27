import json
from contextlib import contextmanager
import os
from pathlib import Path
import select
import signal
import socket
import subprocess
import sys
import tempfile
import unittest

HERE=Path(__file__).resolve().parent


def line(stream, timeout=5):
    if not select.select([stream],[],[],timeout)[0]: raise AssertionError('no event')
    return json.loads(stream.readline())


class PipeTest(unittest.TestCase):
    @contextmanager
    def session(self, protocol='cindy-script/1', expect_ready=True):
        with tempfile.TemporaryDirectory(prefix='neon-fd-',dir='/private/tmp') as directory:
            scope=Path(directory)
            (scope/'config.json').write_text(json.dumps({'nonce':'offline-test'}))
            receiver=subprocess.Popen([sys.executable,str(HERE/'probe.py'),'--scope',str(scope)],
                stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
            helper=None
            try:
                self.assertEqual(line(receiver.stdout)['event'],'LISTENING')
                helper=subprocess.Popen([sys.executable,'-I',str(HERE/'pipe_helper.py'),
                    '--socket',str(scope/'admission.sock'),'--nonce','offline-test'],
                    stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
                helper.stdin.write(json.dumps(dict(protocol=protocol,type='start',context=dict(
                    scheduleId='test-schedule',targetSessionId='test-target',runId='test-run')))+'\n');helper.stdin.flush()
                if not expect_ready:
                    helper.wait(timeout=5)
                    self.assertEqual(helper.returncode,1)
                    self.assertFalse(select.select([receiver.stdout],[],[],0.05)[0], 'unsupported start transferred descriptors')
                    yield receiver,helper
                    return
                ready=line(receiver.stdout)
                self.assertEqual(ready['event'],'READY')
                self.assertEqual(ready['helperPID'],helper.pid)
                self.assertFalse(select.select([helper.stdout],[],[],0.05)[0], 'helper submitted data')
                yield receiver, helper
            finally:
                for child in (receiver,helper):
                    if child is not None:
                        if child.poll() is None: child.kill();child.wait(timeout=5)
                        child.stdin.close();child.stdout.close()

    def run_case(self, crash):
        with self.session() as (receiver, helper):
            if crash:
                receiver.kill();receiver.wait(timeout=5)
                helper.wait(timeout=5)
                self.assertEqual(helper.stdout.read(),'')
            else:
                receiver.stdin.write('quit\n');receiver.stdin.flush()
                complete=line(helper.stdout)
                self.assertEqual(complete['type'],'complete')
                receiver.wait(timeout=5);helper.wait(timeout=5)
                self.assertEqual(helper.stdout.read(),'')
                self.assertEqual(receiver.returncode,0)
            self.assertEqual(helper.returncode,0)

    def exchange_capabilities(self, receiver, helper, available):
        receiver.stdin.write('capabilities\n');receiver.stdin.flush()
        request=line(helper.stdout)
        self.assertEqual(request['method'],'host.capabilities')
        helper.stdin.write(json.dumps(dict(protocol='cindy-script/1',type='call_result',id=request['id'],ok=True,
            result=dict(protocol='cindy-script/1',granted=['sessions.dispatch'],methods=[dict(
                method='sessions.dispatch',available=available)])))+'\n');helper.stdin.flush()
        event=line(receiver.stdout)
        self.assertEqual(event['event'],'CAPABILITIES')
        self.assertEqual(event['supportsDispatch'],available)

    def test_unavailable_capability_cannot_dispatch(self):
        with self.session() as (receiver, helper):
            for available in (None,False):
                if available is not None:self.exchange_capabilities(receiver,helper,available)
                receiver.stdin.write('send\n');receiver.stdin.flush()
                self.assertEqual(line(receiver.stdout)['event'],'CAPABILITY_NOT_VERIFIED')
                self.assertFalse(select.select([helper.stdout],[],[],0.05)[0])

    def test_unknown_receipt_is_not_replayed(self):
        with self.session() as (receiver, helper):
            self.exchange_capabilities(receiver,helper,True)
            receiver.stdin.write('send\n');receiver.stdin.flush()
            self.assertEqual(line(receiver.stdout)['event'],'SUBMITTING')
            request=line(helper.stdout)
            self.assertEqual(request['method'],'sessions.dispatch')
            self.assertEqual(request['params']['target_session_id'],'test-target')
            self.assertTrue(request['params']['idempotency_key'])
            # An incomplete official receipt is UNKNOWN, never a reason to resend.
            helper.stdin.write(json.dumps(dict(protocol='cindy-script/1',type='call_result',id=request['id'],
                ok=True,result={}))+'\n');helper.stdin.flush()
            self.assertEqual(line(receiver.stdout)['event'],'UNKNOWN')
            receiver.stdin.write('send\n');receiver.stdin.flush()
            self.assertEqual(line(receiver.stdout)['event'],'DUPLICATE_BLOCKED')
            self.assertFalse(select.select([helper.stdout],[],[],0.05)[0])

    def test_quit_without_model_dispatch(self): self.run_case(False)
    def test_crash_has_no_submission_writer(self): self.run_case(True)

    def test_official_legacy_start_negotiates_public_protocol(self):
        with self.session('xdt-maker-script/1') as (receiver,helper):
            self.exchange_capabilities(receiver,helper,True)
            receiver.stdin.write('quit\n');receiver.stdin.flush()
            self.assertEqual(line(helper.stdout)['protocol'],'cindy-script/1')
            receiver.wait(timeout=5);helper.wait(timeout=5)
            self.assertEqual(receiver.returncode,0)
            self.assertEqual(helper.returncode,0)

    def test_unknown_start_protocol_has_no_handoff(self):
        with self.session('cindy-script/unknown',expect_ready=False) as (_,helper):
            self.assertEqual(helper.stdout.read(),'')


if __name__=='__main__': unittest.main()
