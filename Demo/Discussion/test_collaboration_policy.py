"""Consent boundaries in disposable homes; no providers, real settings or App."""
import copy
import fcntl
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import collaboration_policy as policy


class PolicyTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.project = self.home / '项目 A'
        self.other = self.home / '项目 B'
        self.project.mkdir()
        self.other.mkdir()
        self.root = self.home / 'Library/Application Support/NeonStudio/CollaborationPolicies'
        root = patch.object(policy, 'ROOT', self.root)
        root.start()
        self.addCleanup(root.stop)
        self.key = policy.project_id(self.project)
        self.record = self.root / (self.key + '.json')

    def settings(self, **changes):
        result = dict(enabled=True, participants=list(policy.HOSTS),
                      invitations={host: [other for other in policy.HOSTS if host != other]
                                   for host in policy.HOSTS},
                      conditions=['choice', 'verify', 'coupled'], confirm=False, expected_revision=0)
        result.update(changes)
        return result

    def enable(self, **changes):
        return policy.configure(self.project, **self.settings(**changes))

    def put(self, data):
        self.root.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.record.write_text(json.dumps(data), encoding='utf-8')
        self.record.chmod(0o600)

    def test_missing_has_no_side_effect_and_legacy_does_not_grant_consent(self):
        legacy = self.root.parent / 'Cooperation'
        legacy.mkdir(parents=True)
        (legacy / (self.key + '.json')).write_text(json.dumps(dict(enabled=True, project=str(self.project))))
        before = sorted(str(p) for p in self.home.rglob('*'))
        self.assertEqual(policy.read_status(self.project), dict(status='missing', policy=None))
        for host in policy.HOSTS:
            self.assertFalse(policy.allows(self.project, host))
            with self.assertRaises(PermissionError):
                policy.require_allowed(self.project, host)
        self.assertEqual(before, sorted(str(p) for p in self.home.rglob('*')))
        self.assertFalse(self.root.exists())

    def test_explicit_four_platform_matrix_and_project_isolation(self):
        saved = self.enable()
        self.assertEqual(saved['revision'], 1)
        self.assertEqual(policy.read_status(self.project)['status'], 'enabled')
        for host in policy.HOSTS:
            self.assertTrue(policy.allows(self.project, host))
            for target in policy.HOSTS:
                self.assertEqual(policy.allows(self.project, host, target), host != target)
                self.assertFalse(policy.allows(self.other, host, target))
                if host != target:
                    self.assertEqual(policy.require_allowed(self.project, host, target)['revision'], 1)
        self.assertFalse(policy.allows(self.project, 'future-platform'))
        self.assertFalse(policy.allows(self.project, []))
        self.assertFalse(policy.allows(self.project, 'codex', {}))
        self.assertEqual(list(self.project.iterdir()), [])
        self.assertEqual(list(self.other.iterdir()), [])

    def test_direction_is_explicit_not_symmetric_or_default_all(self):
        self.enable(participants=['codex', 'cindy'], invitations={'codex': ['cindy'], 'cindy': []})
        self.assertTrue(policy.allows(self.project, 'codex', 'cindy'))
        self.assertFalse(policy.allows(self.project, 'cindy', 'codex'))
        self.assertFalse(policy.allows(self.project, 'cindy'))
        self.assertFalse(policy.allows(self.project, 'codex', 'gemini'))
        self.assertFalse(policy.allows(self.project, 'deepseek', 'codex'))

    def test_disable_and_stale_save_cannot_restore_consent(self):
        self.enable()
        self.enable(enabled=False, expected_revision=1)
        for host in policy.HOSTS:
            self.assertFalse(policy.allows(self.project, host))
        with self.assertRaises(policy.RevisionConflict):
            self.enable(expected_revision=1)
        self.assertEqual(policy.load(self.project)['revision'], 2)
        self.assertEqual(policy.read_status(self.project)['status'], 'disabled')
        self.enable(expected_revision=2)
        self.assertEqual(policy.require_allowed(self.project, 'deepseek', 'codex')['revision'], 3)

    def test_disabled_empty_configuration_is_not_permission(self):
        saved = self.enable(enabled=False, participants=[], invitations={}, conditions=[], confirm=True)
        self.assertFalse(saved['enabled'])
        self.assertFalse(policy.allows(self.project, 'codex'))

    def test_missing_fields_deny_including_enabled_participants_and_confirm(self):
        valid = self.enable()
        for field in valid:
            with self.subTest(field=field):
                broken = copy.deepcopy(valid)
                del broken[field]
                self.put(broken)
                self.assertIsNone(policy.load(self.project))
                self.assertFalse(policy.allows(self.project, 'codex'))
                self.assertEqual(policy.read_status(self.project)['status'], 'invalid')

    def test_invalid_types_unknown_values_and_empty_permissions_deny(self):
        valid = self.enable()
        cases = [('version', 2), ('version', True), ('enabled', 1), ('confirm', 'false'),
                 ('revision', True), ('revision', 0), ('revision', 1.2),
                 ('revision', policy.MAX_REVISION + 1), ('id', '0' * 64),
                 ('project', str(self.other)), ('participants', []),
                 ('participants', ['codex']), ('participants', ['codex', 'unknown']),
                 ('participants', ['codex', 'codex']), ('participants', {}),
                 ('conditions', ['unknown']), ('conditions', ['choice', 'choice']),
                 ('conditions', [True]), ('invitations', {}),
                 ('invitations', {host: [] for host in policy.HOSTS}),
                 ('invitations', {host: ['codex'] for host in policy.HOSTS})]
        for field, value in cases:
            with self.subTest(field=field, value=value):
                broken = copy.deepcopy(valid)
                broken[field] = value
                self.put(broken)
                self.assertFalse(policy.allows(self.project, 'codex', 'cindy'))
        for value in (None, [], False, dict(valid, futurePermission=True)):
            self.put(value)
            self.assertIsNone(policy.load(self.project))

    def test_malformed_record_is_not_repaired_as_new_consent(self):
        self.enable()
        for raw in ('{', '{"enabled":true,"enabled":false}', 'null', '[]', '\udcff'):
            with self.subTest(raw=repr(raw)):
                encoded = raw.encode('utf-8', errors='surrogatepass')
                self.record.write_bytes(encoded)
                self.assertIsNone(policy.load(self.project))
                with self.assertRaises((ValueError, OSError)):
                    self.enable()
                self.assertEqual(self.record.read_bytes(), encoded)

    def test_invalid_write_has_no_filesystem_side_effect(self):
        for changes in (dict(enabled='yes'), dict(expected_revision=True), dict(expected_revision=-1),
                        dict(participants=[]), dict(invitations={}), dict(confirm=1)):
            with self.subTest(changes=changes), self.assertRaises(policy.PolicyError):
                self.enable(**changes)
            self.assertFalse(self.root.exists())

    def test_symlink_alias_uses_canonical_project_and_moved_project_is_not_authorized(self):
        self.enable()
        alias = self.home / 'alias'
        alias.symlink_to(self.project, target_is_directory=True)
        self.assertEqual(policy.project_id(alias), self.key)
        self.assertTrue(policy.allows(alias, 'gemini', 'deepseek'))
        moved = self.home / 'moved'
        self.project.rename(moved)
        self.assertFalse(policy.allows(moved, 'gemini', 'deepseek'))
        self.assertFalse(policy.allows(self.project, 'gemini', 'deepseek'))

    def test_private_permissions_and_oversize_fail_closed(self):
        self.enable()
        self.assertEqual(self.root.stat().st_mode & 0o777, 0o700)
        self.assertEqual(self.record.stat().st_mode & 0o777, 0o600)
        self.record.chmod(0o644)
        self.assertIsNone(policy.load(self.project))
        with self.assertRaises(policy.PolicyError):
            self.enable(expected_revision=1)
        self.record.chmod(0o600)
        self.root.chmod(0o755)
        self.assertIsNone(policy.load(self.project))
        self.root.chmod(0o700)
        self.record.write_bytes(b' ' * (policy.MAX_BYTES + 1))
        self.assertIsNone(policy.load(self.project))

    def test_record_link_and_lock_link_do_not_mutate_target(self):
        self.enable()
        outside = self.home / 'untouched'
        outside.write_bytes(b'original')
        self.record.unlink()
        self.record.symlink_to(outside)
        self.assertIsNone(policy.load(self.project))
        with self.assertRaises(OSError):
            self.enable()
        self.record.unlink()
        lock = self.root / 'policy.lock'
        lock.unlink()
        lock.symlink_to(outside)
        with self.assertRaises(OSError):
            self.enable()
        self.assertEqual(outside.read_bytes(), b'original')

    def test_hard_link_and_fifo_fail_closed_without_blocking(self):
        self.enable()
        os.link(self.record, self.home / 'linked-policy')
        self.assertIsNone(policy.load(self.project))
        self.record.unlink()
        os.mkfifo(self.record, 0o600)
        self.assertIsNone(policy.load(self.project))

    def test_directory_and_ancestor_symlinks_are_rejected(self):
        other = self.home / 'outside'
        other.mkdir(mode=0o700)
        self.root.parent.mkdir(parents=True)
        self.root.symlink_to(other, target_is_directory=True)
        self.assertIsNone(policy.load(self.project))
        with self.assertRaises(policy.PolicyError):
            self.enable()
        self.assertEqual(list(other.iterdir()), [])
        self.root.unlink()
        self.root.parent.rmdir()
        self.root.parent.symlink_to(other, target_is_directory=True)
        with self.assertRaises(policy.PolicyError):
            self.enable()
        self.assertEqual(list(other.iterdir()), [])

    def test_failed_atomic_replacement_preserves_old_record(self):
        old = self.enable()
        with patch.object(policy.os, 'replace', side_effect=OSError('interrupted')):
            with self.assertRaises(OSError):
                self.enable(enabled=False, expected_revision=1)
        self.assertEqual(policy.load(self.project), old)
        self.assertFalse(list(self.root.glob('.policy-*.tmp')))

    def cli(self):
        return [sys.executable, '-I', '-B', str(Path(policy.__file__).resolve()), 'set', str(self.project)]

    def test_concurrent_native_writes_do_not_lose_a_revision(self):
        env = dict(os.environ, HOME=str(self.home))
        workers = [subprocess.Popen(self.cli(), env=env, stdin=subprocess.PIPE,
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE) for _ in range(5)]
        payload = json.dumps(self.settings()).encode()
        for worker in workers:
            worker.stdin.write(payload)
            worker.stdin.close()
            worker.stdin = None
        outcomes = [worker.communicate(timeout=10) for worker in workers]
        self.assertEqual([worker.returncode for worker in workers].count(0), 1, outcomes)
        self.assertEqual(policy.load(self.project)['revision'], 1)
        self.assertEqual(list(self.project.iterdir()), [])
        self.assertFalse((self.home / '.codex').exists())
        self.assertFalse((self.home / '.agents').exists())

    def test_busy_writer_fails_promptly_and_does_not_block_policy_reads(self):
        old = self.enable()
        before = self.record.read_bytes()
        lock = os.open(self.root/'policy.lock', os.O_RDWR)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            # Lock-free reads retain the last complete consent while another
            # native writer is stalled. The setter must return before timeout.
            self.assertEqual(policy.load(self.project), old)
            with self.assertRaises(BlockingIOError):
                self.enable(enabled=False, expected_revision=1)
            result = subprocess.run(self.cli(), env=dict(os.environ, HOME=str(self.home)),
                                    input=json.dumps(self.settings(enabled=False, expected_revision=1)).encode(),
                                    capture_output=True, timeout=3)
            self.assertEqual(result.returncode, 1)
            self.assertIsNone(json.loads(result.stdout)['policy'])
            self.assertEqual(self.record.read_bytes(), before)
            self.assertFalse(list(self.root.glob('.policy-*.tmp')))
        finally:
            os.close(lock)
        self.enable(enabled=False, expected_revision=1)
        self.assertEqual(policy.read_status(self.project)['status'], 'disabled')

    def test_cli_requires_complete_ui_settings_and_never_accepts_tool_calls(self):
        env = dict(os.environ, HOME=str(self.home))
        for value in ({'enabled': True}, {'name': 'enable_collaboration', 'arguments': self.settings()},
                      dict(self.settings(), tool='ask_colleague')):
            result = subprocess.run(self.cli(), env=env, input=json.dumps(value).encode(), capture_output=True)
            self.assertEqual(result.returncode, 1)
            self.assertFalse(self.root.exists())


if __name__ == '__main__':
    unittest.main()
