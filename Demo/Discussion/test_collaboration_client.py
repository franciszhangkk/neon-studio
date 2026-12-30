"""Real private socket transport with synthetic App peers; never a model."""
import fcntl
import json
import os
from pathlib import Path
import socket
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import uuid

import collaboration_client as client


class ClientTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory(prefix='neon-ipc-', dir='/private/tmp')
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.project = self.root / 'project'
        self.project.mkdir()
        self.runtime = self.root / 'runtime'
        self.runtime.mkdir(mode=0o700)
        override = patch.object(client, 'ROOT', self.runtime)
        override.start()
        self.addCleanup(override.stop)
        self.path = self.runtime / 'runtime.sock'
        self.requests = []
        self.errors = []

    def server(self, respond=None, *, hello=None):
        epoch = str(uuid.uuid4())
        listener = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.addCleanup(listener.close)
        listener.bind(str(self.path))
        self.path.chmod(0o600)
        listener.listen(1)
        listener.settimeout(2)
        def run():
            try:
                with listener.accept()[0] as peer:
                    greeting = hello if hello is not None else dict(protocol=1, epoch=epoch)
                    peer.sendall(json.dumps(greeting).encode() + b'\n')
                    with peer.makefile('rb') as stream:
                        raw = stream.readline(client.MAX_PACKET + 1)
                        if not raw:
                            return
                        request = json.loads(raw)
                        self.requests.append(request)
                        response = dict(protocol=1, epoch=epoch, requestId=request['requestId'], ok=True, text='local reply')
                        if respond:
                            response = respond(request, response)
                        if response is not None:
                            peer.sendall(json.dumps(response).encode() + b'\n')
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                pass
            except BaseException as error:
                self.errors.append(error)
            finally:
                listener.close()
        worker = threading.Thread(target=run)
        worker.start()
        self.addCleanup(worker.join, 3)
        return worker, epoch

    def call(self):
        return client.request('discussion_status', {}, project=self.project, host='codex')

    def test_real_private_socket_and_single_bound_packet(self):
        worker, epoch = self.server()
        self.assertEqual(self.call(), 'local reply')
        worker.join(3)
        self.assertEqual(self.errors, [])
        self.assertEqual(len(self.requests), 1)
        request = self.requests[0]
        self.assertEqual(request['epoch'], epoch)
        self.assertEqual(request['project'], str(self.project))
        self.assertEqual(set(request), {'protocol','epoch','requestId','name','args','host','project','thread','turn'})
        self.assertIsNone(request['thread'])
        self.assertIsNone(request['turn'])

    def test_app_offline_is_not_a_queue_or_process_launcher(self):
        before = set(self.root.rglob('*'))
        with self.assertRaisesRegex(RuntimeError, '工作室协作服务不可用'):
            self.call()
        self.assertEqual(before, set(self.root.rglob('*')))

    def test_app_liveness_uses_private_socket_and_exclusive_owner_without_rpc(self):
        self.assertIsNone(client.active_instance())
        self.assertEqual(list(self.runtime.iterdir()), [])
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
            listener.bind(str(self.path))
            self.path.chmod(0o600)
            listener.listen(1)
            self.assertIsNone(client.active_instance())
            owner=self.runtime/'owner.lock'
            owner.touch(mode=0o600)
            self.assertIsNone(client.active_instance())
            with owner.open('r+b') as lock:
                fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
                self.assertEqual(client.active_instance(),client._validate_path()[1])
                listener.setblocking(False)
                with self.assertRaises(BlockingIOError):
                    listener.accept()
                owner.chmod(0o644)
                self.assertIsNone(client.active_instance())
                owner.chmod(0o600)
                self.assertIsNotNone(client.active_instance())
            # An abnormal exit can leave a stale socket file.
            self.assertIsNone(client.active_instance())

    def test_silent_peer_does_not_get_the_meeting_timeout_or_any_payload(self):
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
            listener.bind(str(self.path))
            self.path.chmod(0o600)
            listener.listen(1)
            start=time.monotonic()
            with patch.object(client,'HANDSHAKE_TIMEOUT',0.05), patch.object(client,'TIMEOUT',2), \
                    self.assertRaisesRegex(RuntimeError, '工作室协作服务不可用'):
                self.call()
            self.assertLess(time.monotonic()-start,1)
            listener.settimeout(1)
            with listener.accept()[0] as peer:
                self.assertEqual(peer.recv(1), b'')

    def test_disconnect_after_handoff_never_reconnects_or_resends(self):
        worker, _ = self.server(lambda req, res: None)
        with self.assertRaises(RuntimeError):
            self.call()
        worker.join(3)
        self.assertEqual(len(self.requests), 1)

    def test_restart_cannot_rebind_an_existing_call_to_new_epoch(self):
        worker, _ = self.server(lambda req, res: dict(res, epoch=str(uuid.uuid4())))
        with self.assertRaises(RuntimeError):
            self.call()
        worker.join(3)
        self.path.unlink()
        worker, next_epoch = self.server()
        # The process remains alive, but a later call has a fresh connection.
        # Its actual turn eligibility is independently checked by the App.
        self.assertEqual(self.call(), 'local reply')
        worker.join(3)
        self.assertEqual(len(self.requests), 2)
        self.assertNotEqual(self.requests[0]['requestId'], self.requests[1]['requestId'])
        self.assertEqual(self.requests[1]['epoch'], next_epoch)

    def test_protocol_request_id_and_result_types_are_checked(self):
        for change in ({'protocol':True}, {'protocol':2}, {'requestId':'other'}, {'ok':1}, {'text':[]}):
            with self.subTest(change=change):
                worker, _ = self.server(lambda req, res: dict(res, **change))
                with self.assertRaises(RuntimeError):
                    self.call()
                worker.join(3)
                self.path.unlink()

    def test_invalid_handshake_sends_no_payload(self):
        for hello in ({'protocol':2,'epoch':str(uuid.uuid4())}, {'protocol':1,'epoch':'stale'}):
            worker, _ = self.server(hello=hello)
            with self.assertRaises(RuntimeError):
                self.call()
            worker.join(3)
            self.path.unlink()
        self.assertEqual(self.requests, [])

    def test_server_refusal_is_final(self):
        worker, _ = self.server(lambda req, res: dict(res, ok=False, error='旧轮次已撤销'))
        with self.assertRaisesRegex(RuntimeError, '旧轮次已撤销'):
            self.call()
        worker.join(3)
        self.assertEqual(len(self.requests), 1)

    def test_peer_uid_and_socket_permissions(self):
        worker, _ = self.server()
        with patch.object(client, '_peer_uid', return_value=os.geteuid()+1), self.assertRaises(RuntimeError):
            self.call()
        worker.join(3)
        self.assertEqual(self.requests, [])
        self.path.chmod(0o666)
        with self.assertRaises(RuntimeError):
            self.call()
        self.runtime.chmod(0o755)
        with self.assertRaises(RuntimeError):
            self.call()

    def test_symlinks_and_plain_file_are_rejected(self):
        self.path.write_text('not a socket')
        self.path.chmod(0o600)
        with self.assertRaises(RuntimeError):
            self.call()
        self.path.unlink()
        self.path.symlink_to(self.project)
        with self.assertRaises(RuntimeError):
            self.call()


if __name__ == '__main__':
    unittest.main()
