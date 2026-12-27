"""Offline P2 prototype tests; no app installation, provider or user config access.

Crash tests keep an independent fake supplier alive while SIGKILL terminates the
process representing the App owner. Its actual received datagrams are the send
oracle, rather than the coordinator's cancellation log. This does not validate
production host adapters, native App ownership or connector migration.
"""
from dataclasses import replace
import os
from pathlib import Path
import signal
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest

from collaboration_runtime import (Denied, PLATFORMS, Runtime, RuntimePolicy,
                                   Snapshot, Turn)


class HostRecords:
    """Fake trusted host reader; only the test owner can insert source events."""
    def __init__(self):
        self.cursors = {'source-'+host: 10 for host in PLATFORMS}
        self.turns = {}

    def snapshot(self):
        return Snapshot(dict(self.cursors))

    def resolve(self, handle):
        return self.turns.get(handle)

    def next(self, host='codex', project='project-A', thread='same-host-thread', role='main'):
        source = 'source-'+host
        self.cursors[source] += 1
        turn = Turn(source, project, host, thread, 'turn-'+str(self.cursors[source]),
                    self.cursors[source], role)
        handle = host+'-'+thread
        self.turns[handle] = turn
        return handle


def policy(project='project-A', revision=1, confirm=False, enabled=True):
    return RuntimePolicy(project, revision, enabled, PLATFORMS,
                         frozenset((a, b) for a in PLATFORMS for b in PLATFORMS if a != b),
                         confirm)


class Supplier:
    def __init__(self):
        self.received = []
        self.failure = False

    def deliver(self, request, payload):
        self.received.append((request.id, request.host, request.target, payload))
        if self.failure:
            raise OSError('Fake receipt lost after supplier accepted')
        return 'receipt-'+request.id


class DatagramSupplier:
    """External receiver remains alive after the App process dies."""
    def __init__(self, descriptor, point=None, arrived=None, release=None):
        self.descriptor, self.point = descriptor, point
        self.arrived, self.release = arrived, release

    def pause(self):
        Path(self.arrived).touch()
        deadline = time.monotonic()+10
        while not Path(self.release).exists() and time.monotonic() < deadline:
            time.sleep(0.01)

    def deliver(self, request, payload):
        if self.point == 'before-handoff':
            self.pause()
        with socket.fromfd(self.descriptor, socket.AF_UNIX, socket.SOCK_DGRAM) as client:
            client.send(request.id.encode())
        if self.point == 'after-handoff':
            self.pause()
        return 'receipt-'+request.id


def crash_owner(directory, supplier_descriptor, point, arrived, release):
    records = HostRecords()
    sink = DatagramSupplier(supplier_descriptor, point, arrived, release)
    runtime = Runtime(Path(directory), records, sink)
    runtime.start([policy(confirm=point == 'confirmation')])
    handle = records.next()
    runtime.begin(handle, 'crash-request', 'gemini', 'public summary')
    if point in ('preparation', 'confirmation'):
        sink.pause()
        if point == 'confirmation':
            runtime.confirm('crash-request', True)
    runtime.ready('crash-request')
    runtime.submit('crash-request', 'public summary')
    runtime.close()


class RuntimeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='neon-runtime-')
        self.addCleanup(self.temp.cleanup)
        self.directory = Path(self.temp.name).resolve()/'owner'
        self.host = HostRecords()
        self.supplier = Supplier()
        self.runtime = Runtime(self.directory, self.host, self.supplier)
        self.addCleanup(self.runtime.close)

    def start(self, confirm=False):
        self.runtime.start([policy(confirm=confirm)])
        return self.host.next()

    def request(self, handle, name='request-1', target='gemini'):
        return self.runtime.begin(handle, name, target, 'public summary')

    def send(self, handle, name='request-1', target='gemini'):
        self.request(handle, name, target)
        self.runtime.ready(name)
        return self.runtime.submit(name, 'public summary')

    def assert_denied(self, action):
        with self.assertRaises(Denied):
            action()

    def test_all_four_hosts_can_initiate_only_after_trusted_new_turn(self):
        self.runtime.start([policy()])
        for host in sorted(PLATFORMS):
            handle = self.host.next(host)
            target = next(target for target in sorted(PLATFORMS) if target != host)
            self.send(handle, host, target)
        self.assertEqual({entry[1] for entry in self.supplier.received}, PLATFORMS)

    def test_startup_active_turn_rejected_but_same_host_next_turn_works(self):
        handle = self.host.next()
        self.runtime.start([policy()])
        self.assert_denied(lambda: self.request(handle))
        # Existing host object, thread and connector remain running.
        self.assertEqual(handle, self.host.next())
        self.send(handle)
        self.assertEqual(len(self.supplier.received), 1)

    def test_missing_source_untrusted_role_and_cross_project_rejected(self):
        self.runtime.start([policy()])
        for role in ('guest', 'helper', 'subagent'):
            handle = self.host.next(role=role)
            self.assert_denied(lambda: self.request(handle))
        handle = self.host.next(project='project-B')
        self.assert_denied(lambda: self.request(handle))
        handle = self.host.next()
        self.host.turns[handle] = replace(self.host.turns[handle], source='new-unbaselined-source')
        self.assert_denied(lambda: self.request(handle))
        self.assertEqual(self.supplier.received, [])

    def test_default_missing_and_malformed_policy_fail_closed(self):
        self.runtime.start([])
        handle = self.host.next()
        self.assert_denied(lambda: self.request(handle))
        for revision, change in enumerate(({'enabled': False}, {'participants': frozenset()},
                                           {'directions': frozenset()}, {'confirm': 'yes'},
                                           {'max_questions': True}, {'enabled': 1}), 1):
            self.runtime.update_policy(replace(policy(revision=revision), **change))
            handle = self.host.next()
            self.assert_denied(lambda: self.request(handle))
        self.assertEqual(self.supplier.received, [])

    def test_cached_status_then_stop_rejects_old_and_new_requests(self):
        handle = self.start()
        self.request(handle)
        self.runtime.stop()
        self.assertEqual(self.runtime.record('request-1').state, 'CANCELLED')
        self.assert_denied(lambda: self.runtime.ready('request-1'))
        self.assert_denied(lambda: self.runtime.submit('request-1', 'public summary'))
        self.assert_denied(lambda: self.request(handle, 'new-request-id'))
        self.assert_denied(lambda: self.request(self.host.next(), 'new-turn'))
        self.assertEqual(self.supplier.received, [])

    def test_exit_during_confirmation_and_late_user_answer(self):
        handle = self.start(confirm=True)
        self.assertEqual(self.request(handle).state, 'WAIT_CONFIRM')
        self.runtime.stop()
        self.assert_denied(lambda: self.runtime.confirm('request-1', True))
        self.assertEqual(self.supplier.received, [])

    def test_confirmed_but_not_sent_is_cancelled(self):
        handle = self.start(confirm=True)
        self.request(handle)
        self.runtime.confirm('request-1', True)
        self.runtime.ready('request-1')
        self.runtime.stop()
        self.assert_denied(lambda: self.runtime.submit('request-1', 'public summary'))
        self.assertEqual(self.supplier.received, [])

    def test_ready_callback_after_model_preparation_cannot_send_after_stop(self):
        handle = self.start()
        self.request(handle)
        prepared, release, finished = threading.Event(), threading.Event(), threading.Event()
        failures = []
        def preparation():
            prepared.set()
            release.wait(2)
            try:
                self.runtime.ready('request-1')
                self.runtime.submit('request-1', 'public summary')
            except Denied:
                failures.append('denied')
            finally:
                finished.set()
        worker = threading.Thread(target=preparation)
        worker.start()
        self.assertTrue(prepared.wait(2))
        self.runtime.stop()
        release.set()
        self.assertTrue(finished.wait(2))
        worker.join()
        self.assertEqual(failures, ['denied'])
        self.assertEqual(self.supplier.received, [])

    def test_duplicate_id_and_logical_slot_cannot_resend_or_switch_provider(self):
        handle = self.start()
        self.request(handle)
        self.assertEqual(self.request(handle).number, 1)
        self.assert_denied(lambda: self.request(handle, 'different-id'))
        self.assert_denied(lambda: self.request(handle, 'different-id', 'cindy'))
        self.assert_denied(lambda: self.request(handle, target='cindy'))
        self.runtime.ready('request-1')
        self.runtime.submit('request-1', 'public summary')
        self.runtime.submit('request-1', 'public summary')
        self.assertEqual(len(self.supplier.received), 1)
        self.assert_denied(lambda: self.request(handle, 'before-reply'))

    def test_question_limit_owned_by_service_and_late_reply_never_starts_followup(self):
        handle = self.start()
        for number in range(3):
            name = 'q'+str(number)
            sent = self.send(handle, name)
            self.runtime.replied(name, sent.receipt)
        self.assert_denied(lambda: self.request(handle, 'new-meeting-id'))
        self.runtime.stop()
        self.assert_denied(lambda: self.request(handle, 'new-followup'))
        self.assertEqual(len(self.supplier.received), 3)

    def test_delivery_receipt_loss_becomes_unknown_and_blocks_whole_turn(self):
        handle = self.start()
        self.supplier.failure = True
        with self.assertRaises(OSError):
            self.send(handle)
        self.assertEqual(self.runtime.record('request-1').state, 'UNKNOWN')
        self.assert_denied(lambda: self.runtime.submit('request-1', 'public summary'))
        self.assert_denied(lambda: self.request(handle, 'new-request-id', 'cindy'))
        self.assertEqual(len(self.supplier.received), 1)

    def test_policy_disable_reenable_revokes_old_turn_confirmation_and_direction(self):
        handle = self.start(confirm=True)
        self.request(handle)
        self.runtime.update_policy(policy(revision=2, enabled=False))
        self.assertEqual(self.runtime.record('request-1').state, 'CANCELLED')
        self.runtime.update_policy(policy(revision=3))
        self.assert_denied(lambda: self.runtime.confirm('request-1', True))
        self.assert_denied(lambda: self.request(handle, 'new-request-id'))
        self.send(self.host.next(), 'new-actual-turn')
        self.assertEqual(len(self.supplier.received), 1)

    def test_wake_requires_fresh_baseline_not_wall_clock(self):
        handle = self.start()
        self.request(handle)
        old_epoch = self.runtime.epoch
        self.runtime.suspend()
        self.assertNotEqual(old_epoch, self.runtime.epoch)
        self.assert_denied(lambda: self.request(handle, 'during-suspend'))
        self.runtime.start([policy()])
        self.assert_denied(lambda: self.request(handle, 'after-wake'))
        self.send(self.host.next(), 'new-actual-turn')
        self.assertEqual(len(self.supplier.received), 1)

    def test_reopen_same_host_and_changed_request_id_do_not_restore_old_turn(self):
        handle = self.start()
        self.request(handle)
        old_epoch = self.runtime.epoch
        self.runtime.close()
        self.runtime = Runtime(self.directory, self.host, self.supplier)
        self.addCleanup(self.runtime.close)
        self.runtime.start([policy()])
        self.assertNotEqual(old_epoch, self.runtime.epoch)
        self.assert_denied(lambda: self.request(handle, 'reconnected-request'))
        self.assertEqual(self.runtime.record('request-1').state, 'CANCELLED')
        self.send(self.host.next(), 'new-actual-turn')
        self.assertEqual(len(self.supplier.received), 1)

    def test_turn_started_while_app_closed_is_only_monitored_on_reopen(self):
        self.start()
        self.runtime.close()
        active_during_downtime = self.host.next()
        self.runtime = Runtime(self.directory, self.host, self.supplier)
        self.addCleanup(self.runtime.close)
        self.runtime.start([policy()])
        self.assert_denied(lambda: self.request(active_during_downtime))
        self.assertEqual(self.supplier.received, [])
        self.send(self.host.next(), 'next-user-task')
        self.assertEqual(len(self.supplier.received), 1)

    def test_ready_request_loses_direction_when_policy_changes(self):
        handle = self.start()
        self.request(handle)
        self.runtime.ready('request-1')
        restricted = replace(policy(revision=2), directions=frozenset({('codex', 'cindy')}))
        self.runtime.update_policy(restricted)
        self.assert_denied(lambda: self.runtime.submit('request-1', 'public summary'))
        handle = self.host.next()
        self.assert_denied(lambda: self.request(handle, 'same-target'))
        self.send(handle, 'explicit-new-question', 'cindy')
        self.assertEqual([entry[2] for entry in self.supplier.received], ['cindy'])

    def test_bad_receipt_never_changes_sent_state(self):
        sent = self.send(self.start())
        self.assert_denied(lambda: self.runtime.replied(sent.id, 'receipt-from-other-request'))
        self.assertEqual(self.runtime.record(sent.id).state, 'SENT')
        self.runtime.close()
        self.assert_denied(lambda: self.runtime.replied(sent.id, sent.receipt))

    def test_second_instance_cannot_take_over(self):
        self.start()
        with self.assertRaisesRegex(Denied, 'Another coordinator'):
            Runtime(self.directory, self.host, self.supplier)
        self.assertEqual(self.supplier.received, [])

    def test_changed_host_turn_or_payload_before_submit_is_denied(self):
        handle = self.start()
        self.request(handle)
        self.runtime.ready('request-1')
        self.assert_denied(lambda: self.runtime.submit('request-1', 'modified payload'))
        self.host.next()
        self.assert_denied(lambda: self.runtime.submit('request-1', 'public summary'))
        self.assertEqual(self.supplier.received, [])

    def test_unavailable_snapshot_blocks_start_and_policy_change(self):
        handle = self.start()
        self.request(handle)
        self.host.cursors.clear()
        self.assert_denied(lambda: self.runtime.update_policy(policy(revision=2)))
        self.assert_denied(lambda: self.request(handle, 'after-failed-refresh'))
        self.assertEqual(self.runtime.record('request-1').state, 'CANCELLED')

    def test_stop_waits_for_prior_final_handoff_then_denies_followup(self):
        handle = self.start()
        self.request(handle)
        self.runtime.ready('request-1')
        entered, release, stopped = threading.Event(), threading.Event(), threading.Event()
        original = self.supplier.deliver
        def handoff(record, payload):
            entered.set()
            if not release.wait(2):
                raise TimeoutError('test synchronization')
            return original(record, payload)
        self.supplier.deliver = handoff
        result = []
        sender = threading.Thread(target=lambda: result.append(self.runtime.submit('request-1', 'public summary')))
        sender.start()
        self.assertTrue(entered.wait(2))
        stopper = threading.Thread(target=lambda: (self.runtime.stop(), stopped.set()))
        stopper.start()
        self.assertFalse(stopped.wait(0.05))  # stop has not claimed completion.
        release.set()
        sender.join(2)
        stopper.join(2)
        self.assertTrue(stopped.is_set())
        self.assertEqual(result[0].state, 'SENT')
        self.assertEqual(len(self.supplier.received), 1)
        self.runtime.replied('request-1', result[0].receipt)
        self.assert_denied(lambda: self.request(handle, 'after-late-reply'))

    def test_private_directory_and_symlink_checks(self):
        other = Path(self.temp.name)/'public'
        other.mkdir(mode=0o755)
        self.assert_denied(lambda: Runtime(other, self.host, self.supplier))
        link = Path(self.temp.name)/'linked'
        link.symlink_to(self.directory)
        self.assert_denied(lambda: Runtime(link, self.host, self.supplier))


@unittest.skipUnless(hasattr(signal, 'SIGKILL'), 'Requires process kill fault injection')
class CrashTests(unittest.TestCase):
    def test_kill_at_each_handoff_boundary_and_reopen_with_persistent_host(self):
        for point in ('confirmation', 'preparation', 'before-handoff', 'after-handoff'):
            with self.subTest(point=point), tempfile.TemporaryDirectory(prefix='neon-crash-') as temp:
                root = Path(temp).resolve()
                owner = root/'owner'
                arrived, release = root/'arrived', root/'release'
                # An inherited socketpair needs no listener, network permission,
                # daemon or globally discoverable path. The receiver survives.
                receiver, sender = socket.socketpair(socket.AF_UNIX, socket.SOCK_DGRAM)
                with receiver, sender:
                    try:
                        receiver.settimeout(0.15)
                        code = ('import sys; sys.path.insert(0, sys.argv[1]); '
                                'from test_collaboration_runtime import crash_owner; '
                                'crash_owner(sys.argv[2], int(sys.argv[3]), *sys.argv[4:])')
                        process = subprocess.Popen(
                            [sys.executable, '-I', '-B', '-c', code, str(Path(__file__).parent),
                             str(owner), str(sender.fileno()), point, str(arrived), str(release)],
                            pass_fds=(sender.fileno(),), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
                        try:
                            deadline = time.monotonic()+5
                            while not arrived.exists() and process.poll() is None and time.monotonic() < deadline:
                                time.sleep(0.01)
                            self.assertTrue(arrived.exists(), 'child did not reach fault point')
                            os.kill(process.pid, signal.SIGKILL)
                            process.wait(5)
                            self.assertIsNotNone(process.poll())
                            release.touch()  # Old preparation completion cannot run.
                            received = []
                            while True:
                                try:
                                    received.append(receiver.recv(128).decode())
                                except socket.timeout:
                                    break
                            self.assertEqual(received, ['crash-request'] if point == 'after-handoff' else [])
                            persistent_host = HostRecords()
                            old_handle = persistent_host.next()
                            fake = Supplier()
                            with Runtime(owner, persistent_host, fake) as reopened:
                                reopened.start([policy()])
                                expected = 'UNKNOWN' if point in ('before-handoff', 'after-handoff') else 'CANCELLED'
                                self.assertEqual(reopened.record('crash-request').state, expected)
                                with self.assertRaises(Denied):
                                    reopened.begin(old_handle, 'changed-id', 'cindy', 'public summary')
                                new_handle = persistent_host.next()
                                reopened.begin(new_handle, 'genuinely-new-turn', 'gemini', 'public summary')
                                reopened.ready('genuinely-new-turn')
                                reopened.submit('genuinely-new-turn', 'public summary')
                                self.assertEqual(len(fake.received), 1)
                        finally:
                            if process.poll() is None:
                                process.kill()
                                process.wait(5)
                            process.communicate(timeout=5)
                    finally:
                        receiver.close()


if __name__ == '__main__':
    unittest.main()
