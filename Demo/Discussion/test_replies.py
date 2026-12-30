"""Isolated question delivery tests. Never consult the real Codex profile."""
import hashlib
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import replies


class ReplyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        root = self.home / 'Library/Application Support/NeonStudio/Replies'
        override = patch.object(replies, 'ROOT', root)
        override.start()
        self.addCleanup(override.stop)
        self.path = self.home / 'fixture.jsonl'
        self.thread, self.turn = str(uuid.uuid4()), str(uuid.uuid4())
        self.item = 'm' + str(uuid.uuid4())
        self.target = self.thread, self.turn, self.item
        self.answer = 'A & B\n请保留入口，🧩'
        self.event('task_started')
        self.question()
        self.address, self.ack = replies._paths(*self.target)

    def event(self, kind, **attrs):
        payload = dict(type=kind, thread_id=self.thread, turn_id=self.turn)
        payload.update(attrs)
        with self.path.open('a') as stream:
            print(json.dumps(dict(type='event_msg', payload=payload)), file=stream)

    def question(self, **updates):
        item = dict(type='AgentMessage', delivery='async', id=self.item,
                    questions=[dict(title='方向', options=['A', 'B'])])
        item.update(updates)
        self.event('item_completed', item=item)

    def packet(self, **fields):
        msg = dict(thread=self.thread, turn=self.turn, item=self.item, answer=self.answer)
        msg.update(fields)
        return json.dumps(msg, ensure_ascii=False).encode()

    def accept(self, validate=lambda: None, **fields):
        left, right = socket.socketpair()
        with left, right:
            left.sendall(self.packet(**fields))
            left.shutdown(socket.SHUT_WR)
            return replies._accept(right, self.target, self.path, validate,
                                   self.ack, time.monotonic() + 3)

    def test_current_question_and_no_replay(self):
        name = hashlib.sha256((self.thread + '/' + self.turn + '\n' + self.item).encode()).hexdigest()[:32]
        self.assertEqual(self.address.name, name + '.sock')
        self.assertEqual(self.ack.name, name + '.ack')
        self.assertEqual(replies.ROOT.stat().st_mode & 0o777, 0o700)
        self.event('item_completed', item=dict(type='McpToolCall', output='x' * 200000))
        self.event('item_completed', item=dict(type='AgentMessage', delivery='async', content='进度'))
        self.event('item_completed', thread_id='other', item=dict(type='UserMessage'))
        self.event('item_completed', turn_id='older', item=dict(type='UserMessage'))
        with self.path.open('a') as stream:
            print(json.dumps(dict(type='response_item', payload='x' * 200000)), file=stream)
        result = self.accept()
        self.assertEqual(result['status'], 'answered')
        self.assertEqual((result['item'], result['answer']), (self.item, self.answer))
        self.assertIn('不能替代授权', result['notice'])
        self.assertEqual(list(replies.ROOT.iterdir()), [self.ack])
        self.assertEqual(self.ack.read_bytes(), b'')
        self.assertEqual(self.ack.stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.accept()['status'], 'already_received')
        self.assertEqual(replies.send(self.packet()), 'stale')
        self.assertEqual(json.loads(replies.receive(self.thread, self.turn, self.path,
                                                    lambda: None))['status'], 'already_received')

    def test_revocation_replacement_and_deadline(self):
        def revoked():
            raise RuntimeError('revoked')
        self.assertEqual(self.accept(revoked)['status'], 'stale')
        for key in ('thread', 'turn', 'item'):
            self.assertEqual(self.accept(**{key: 'other'})['status'], 'stale')
        self.assertEqual(self.accept(lambda: self.question(id='next'))['status'], 'stale')
        self.assertFalse(self.ack.exists())
        self.assertEqual(replies._latest(self.thread, self.turn, self.path), 'next')
        for attrs in (dict(delivery='sync'), dict(id=None)):
            self.question(**attrs)
            self.assertIsNone(replies._latest(self.thread, self.turn, self.path))
        for kind in replies.STOP:
            self.question()
            self.event(kind)
            self.assertEqual(self.accept()['status'], 'stale')
        for length in (0, 300000):
            self.question()
            self.event('item_completed', item=dict(type='UserMessage', content='x'*length))
            self.assertEqual(self.accept()['status'], 'stale')
        self.question()
        self.assertEqual(self.accept(lambda: self.event('task_started', turn_id='new'))['status'], 'stale')
        self.assertFalse(self.ack.exists())

    def test_closed_and_invalid_packets(self):
        self.assertEqual(replies.send(self.packet()), 'failed')
        for raw in [self.packet(answer=value) for value in
                    (' ', None, True, [], 'a\x00b', '文' * 50000)] + [b'{', b'{}', self.packet(extra='x')]:
            self.assertEqual(replies.send(raw), 'failed')
            with self.assertRaises(ValueError):
                replies._decode(raw)
        self.assertFalse(self.ack.exists())

    def test_reply_and_replacement_with_payload_first(self):
        # JSON object key order is arbitrary. The event marker can occur
        # after a long answer or a new question rather than in the prefix.
        def append(**payload):
            with self.path.open('a') as stream:
                print(json.dumps(dict(type='event_msg', payload=payload), sort_keys=True), file=stream)

        for attrs in (dict(turn_id=self.turn), {}, dict(turn_id=None)):
            self.question()
            append(type='user_message', message='x'*300000, **attrs)
            self.assertIsNone(replies._latest(self.thread, self.turn, self.path))
        self.question()
        append(type='user_message', message='x'*(5*1024*1024), turn_id=self.turn)
        self.assertIsNone(replies._latest(self.thread, self.turn, self.path))
        self.question()
        append(type='user_message', message='x'*300000, turn_id='previous')
        self.assertEqual(replies._latest(self.thread, self.turn, self.path), self.item)
        append(type='item_completed', turn_id=self.turn, item=dict(
            type='AgentMessage', delivery='async', id='next', questions=[dict(title='x'*500)]))
        self.assertEqual(replies._latest(self.thread, self.turn, self.path), 'next')
        self.assertEqual(self.accept()['status'], 'stale')
        self.assertFalse(self.ack.exists())

    def test_private_path_and_cleanup(self):
        replies.ROOT.chmod(0o755)
        with self.assertRaises(ValueError):
            replies._paths(*self.target)
        replies.ROOT.chmod(0o700)
        old = replies.ROOT / ('a' * 32 + '.ack')
        old.touch()
        os.utime(old, (1, 1))
        kept = replies.ROOT / 'other.ack'
        kept.touch()
        os.utime(kept, (1, 1))
        replies._expire(self.ack)
        self.assertFalse(old.exists())
        self.assertTrue(kept.exists())
        alias = self.home / 'alias'
        alias.symlink_to(replies.ROOT)
        with patch.object(replies, 'ROOT', alias), self.assertRaises(ValueError):
            replies._paths(*self.target)

    def test_stdio_and_local_listener(self):
        # Some Codex shell sandboxes forbid even a private AF_UNIX bind.
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            try:
                replies._address(probe.bind, self.home / 'probe')
            except PermissionError:
                self.skipTest('local AF_UNIX bind blocked in this sandbox')
        cwd = Path.cwd()
        script = str(Path(replies.__file__).resolve())

        def launch():
            result = subprocess.run([sys.executable, '-I', '-B', script, 'send'],
                                    input=self.packet(), capture_output=True, timeout=6,
                                    env=dict(os.environ, HOME=str(self.home)))
            self.assertEqual(result.returncode, 0)
            self.assertEqual(result.stderr, b'')
            return result.stdout.strip()

        def run_receiver(validate):
            result = []
            def run():
                result.append(json.loads(replies.receive(self.thread, self.turn, self.path,
                                                         validate, timeout=4)))
            task = threading.Thread(target=run)
            task.start()
            self.addCleanup(task.join)
            end = time.monotonic() + 2
            while not self.address.exists() and time.monotonic() < end:
                time.sleep(.01)
            self.assertTrue(self.address.is_socket())
            self.assertEqual(json.loads(replies.receive(self.thread, self.turn, self.path,
                                                        lambda: None, .02))['status'], 'busy')
            status = launch()
            task.join()
            self.assertFalse(self.address.exists())
            return status, result[0]

        self.assertEqual(json.loads(replies.receive(self.thread, self.turn, self.path,
                                                    lambda: None, .02))['status'], 'timeout')
        self.assertFalse(self.address.exists())
        self.assertEqual(launch(), b'failed')
        # Failure after transmission is ambiguous, even if a peer returns
        # "sent" without leaving a matching receipt. Never resubmit.
        for response in (b'', b'sent'):
            with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as abandoned:
                replies._address(abandoned.bind, self.address)
                abandoned.listen(1)
                abandoned.settimeout(2)
                def disconnect():
                    peer, _ = abandoned.accept()
                    with peer:
                        while peer.recv(1024):
                            pass
                        peer.sendall(response)
                worker = threading.Thread(target=disconnect)
                worker.start()
                self.assertEqual(launch(), b'uncertain')
                worker.join()
            self.address.unlink()
        self.assertEqual(run_receiver(lambda: self.event('request_permissions')),
                         (b'stale', {'status': 'stale'}))
        self.assertFalse(self.ack.exists())
        self.question()
        status, response = run_receiver(lambda: None)
        self.assertEqual(status, b'sent')
        self.assertEqual(response['answer'], self.answer)
        self.assertEqual(launch(), b'stale')
        self.assertEqual(Path.cwd(), cwd)
        self.assertEqual(list(replies.ROOT.iterdir()), [self.ack])

    def test_exit_during_wait_ends_receiver_without_waiting_for_user_timeout(self):
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            try:
                replies._address(probe.bind, self.home / 'probe')
            except PermissionError:
                self.skipTest('local AF_UNIX bind blocked in this sandbox')
        checks=[]
        def online():
            checks.append(self.address.is_socket())
            return len(checks)==1
        start=time.monotonic()
        with patch.object(replies,'_latest',wraps=replies._latest) as latest:
            result=json.loads(replies.receive(self.thread,self.turn,self.path,
                                              lambda:None,timeout=5,online=online))
        self.assertEqual(result,dict(status='unavailable'))
        self.assertLess(time.monotonic()-start,2)
        self.assertEqual(checks,[True,True])
        self.assertLessEqual(latest.call_count,2)
        self.assertFalse(self.address.exists())
        self.assertFalse(self.ack.exists())

    def test_active_wait_stops_when_codex_supersedes_the_question(self):
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as probe:
            try:
                replies._address(probe.bind, self.home / 'probe')
            except PermissionError:
                self.skipTest('local AF_UNIX bind blocked in this sandbox')
        for action in ('user_message', 'replacement', 'turn_aborted'):
            with self.subTest(action=action):
                self.event('task_started')
                self.question()
                checks = []

                def online():
                    checks.append(self.address.is_socket())
                    if len(checks) == 2:
                        if action == 'replacement':
                            self.question(id='next')
                        elif action == 'user_message':
                            self.event(action, turn_id=None)
                        else:
                            self.event(action)
                    return len(checks) <= 2

                result = json.loads(replies.receive(self.thread, self.turn, self.path,
                                                    lambda: None, timeout=5, online=online))
                self.assertEqual(result, dict(status='stale'))
                self.assertEqual(checks, [True, True])
                self.assertFalse(self.address.exists())
                self.assertFalse(self.ack.exists())


if __name__ == '__main__':
    unittest.main()
