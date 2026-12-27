"""Manual actions retain their own permission, without providers or real profiles."""
import json
import os
from pathlib import Path
import tempfile
import unittest
import sys
import unicodedata
from unittest.mock import patch

import collaboration_policy as policy
import dispatch_io
import project_registry as registry
import setup_project


class RegistryTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.project = self.home / '测试项目'
        self.project.mkdir()
        for module, name in ((registry, 'Projects'), (setup_project, 'Cooperation'), (policy, 'Policies')):
            guard = patch.object(module, 'ROOT', self.home / name)
            guard.start()
            self.addCleanup(guard.stop)
        self.key = setup_project.project_id(self.project)
        self.studio = self.key[:24]

    def legacy(self, enabled=True):
        setup_project.ROOT.mkdir(exist_ok=True)
        setup_project.manifest(self.key).write_text(json.dumps(dict(project=str(self.project), enabled=enabled)))

    def write(self, allowed, revision=0):
        return registry.configure(self.project, manual_allowed=allowed, expected_revision=revision)

    def denied(self):
        with self.assertRaises((ValueError, RuntimeError, OSError)):
            dispatch_io.project_for(self.studio)
        with self.assertRaises(RuntimeError):
            registry.require_manual(self.project)

    def test_observation_and_policy_reads_do_not_create_or_grant(self):
        before = list(self.home.iterdir())
        self.denied()
        self.assertFalse(policy.allows(self.project, 'codex'))
        self.assertEqual(before, list(self.home.iterdir()))

    def test_manual_status_is_read_only_and_reports_revision_for_confirmation(self):
        before=list(self.home.iterdir())
        self.assertEqual(registry.manual_status(self.project),
                         dict(id=self.key,revision=0,manualAllowed=False))
        self.assertEqual(before,list(self.home.iterdir()))
        self.write(True)
        self.assertEqual(registry.manual_status(self.project),
                         dict(id=self.key,revision=1,manualAllowed=True))
        self.write(False,1)
        self.assertEqual(registry.manual_status(self.project),
                         dict(id=self.key,revision=2,manualAllowed=False))

    def test_manual_status_preserves_only_verified_legacy_permission(self):
        self.legacy()
        self.assertEqual(registry.manual_status(self.project),
                         dict(id=self.key,revision=0,manualAllowed=True))
        self.assertFalse(registry.ROOT.exists())
        self.legacy(False)
        self.assertFalse(registry.manual_status(self.project)['manualAllowed'])
        self.legacy()
        self.write(False)
        self.assertFalse(registry.manual_status(self.project)['manualAllowed'])

    def test_manual_status_never_masks_corrupt_new_record_with_legacy_grant(self):
        self.legacy()
        self.write(True)
        file=registry.ROOT/(self.key+'.json')
        file.write_text('{')
        with self.assertRaises(ValueError):registry.manual_status(self.project)
        with self.assertRaises(ValueError):self.write(True)
        self.assertEqual(file.read_text(),'{')

    def test_legacy_compatibility_does_not_reinstall_or_modify_project(self):
        self.legacy()
        self.assertEqual(dispatch_io.project_for(self.studio), self.project)
        registry.require_manual(self.project)
        self.assertFalse(registry.ROOT.exists())
        self.assertEqual(list(self.project.iterdir()), [])
        self.legacy(False)
        self.denied()

    def test_new_record_overrides_old_grant_and_stale_writes(self):
        self.legacy()
        first = self.write(False)
        self.denied()
        with self.assertRaises(ValueError):
            self.write(True)
        self.assertEqual(self.write(True, first['revision'])['revision'], 2)
        self.assertEqual(dispatch_io.project_for(self.studio), self.project)
        self.write(False, 2)
        self.denied()

    def test_collaboration_grant_never_grants_manual_action_and_toggle_never_revokes_it(self):
        options = dict(participants=['codex', 'cindy'], invitations={'codex':['cindy'], 'cindy':['codex']},
                       conditions=['verify'], confirm=False)
        policy.configure(self.project, enabled=True, expected_revision=0, **options)
        self.assertTrue(policy.allows(self.project, 'codex', 'cindy'))
        self.denied()
        self.write(True)
        for revision, enabled in ((1, False), (2, True), (3, False)):
            policy.configure(self.project, enabled=enabled, expected_revision=revision, **options)
            self.assertEqual(dispatch_io.project_for(self.studio), self.project)
        self.assertEqual(list(self.project.iterdir()), [])

    def test_invalid_record_does_not_restore_legacy_permission(self):
        self.legacy()
        value = self.write(True)
        path = registry.ROOT / (self.key + '.json')
        for change in ({'version':2}, {'version':True}, {'revision':0}, {'manualAllowed':1},
                       {'id':'a'*64}, {'project':str(self.home)}, {'unknown':True}):
            with self.subTest(change=change):
                path.write_text(json.dumps(dict(value, **change)))
                self.denied()
        for body in ('{', '[]', json.dumps(value)[:-1] + ',"manualAllowed":true}'):
            path.write_text(body)
            self.denied()

    def test_project_relocation_and_cross_project_do_not_inherit(self):
        self.write(True)
        other = self.home / '另一个项目'
        other.mkdir()
        with self.assertRaises(ValueError):
            dispatch_io.project_for(setup_project.project_id(other)[:24])
        self.project.rename(self.home / '已移动')
        self.denied()

    def test_symlink_hardlink_fifo_permissions_and_directory_fail_closed(self):
        self.legacy()
        value = self.write(True)
        path = registry.ROOT / (self.key + '.json')
        saved = self.home / 'saved.json'
        saved.write_text(json.dumps(value))
        saved.chmod(0o600)
        path.unlink()
        path.symlink_to(saved)
        self.denied()
        path.unlink()
        os.link(saved, path)
        self.denied()
        path.unlink()
        os.mkfifo(path, 0o600)
        self.denied()
        path.unlink()
        path.write_text(json.dumps(value))
        path.chmod(0o644)
        self.denied()
        path.chmod(0o600)
        registry.ROOT.chmod(0o755)
        self.denied()
        registry.ROOT.chmod(0o700)
        original = registry.ROOT.rename(self.home / 'moved-records')
        registry.ROOT.symlink_to(original)
        self.denied()
        self.assertEqual(saved.read_text(), json.dumps(value))

    def test_no_partial_permission_if_atomic_replace_fails(self):
        self.write(False)
        with patch.object(registry.os, 'replace', side_effect=OSError('synthetic interruption')):
            with self.assertRaises(OSError):
                self.write(True, 1)
        self.denied()
        self.assertFalse(list(registry.ROOT.glob('.tmp-*')))

    @unittest.skipUnless(sys.platform == 'darwin', 'Foundation system aliases are macOS-specific')
    def test_macos_foundation_aliases_preserve_room_id_and_canonical_registration(self):
        temporary = tempfile.TemporaryDirectory(dir='/private/tmp')
        self.addCleanup(temporary.cleanup)
        tmp_project = Path(temporary.name).resolve() / '已有项目 e\u0301'
        tmp_project.mkdir()
        for project in (self.project, tmp_project):
            with self.subTest(project=project.parts[1:3]):
                canonical = project.resolve()
                self.assertIn(canonical.parts[1:3], (('private', 'var'), ('private', 'tmp')))
                foundation = Path('/', *canonical.parts[2:])
                self.assertTrue(foundation.samefile(canonical))
                room = setup_project.digest(unicodedata.normalize('NFC', str(foundation)))[:24]
                key = setup_project.project_id(canonical)
                self.assertNotEqual(room, key[:24])
                self.assertEqual(registry._studio_ids(canonical), {room, key[:24]})
                setup_project.ROOT.mkdir(exist_ok=True)
                old = setup_project.manifest(key)
                old.write_text(json.dumps(dict(project=str(canonical), enabled=True)))
                for studio in (room, key[:24]):
                    self.assertEqual(dispatch_io.project_for(studio), canonical)
                old.write_text(json.dumps(dict(project=str(foundation), enabled=True)))
                for studio in (room, key[:24]):
                    self.assertEqual(dispatch_io.project_for(studio), canonical)
                record = registry.configure(foundation, manual_allowed=False, expected_revision=0)
                self.assertEqual(record['id'], key)
                self.assertEqual(record['project'], str(canonical))
                for studio in (room, key[:24]):
                    with self.assertRaises(ValueError):
                        dispatch_io.project_for(studio)
                registry.configure(canonical, manual_allowed=True, expected_revision=1)
                for studio in (room, key[:24]):
                    self.assertEqual(dispatch_io.project_for(studio), canonical)
                self.assertEqual(list(canonical.iterdir()), [])

    def test_alias_lookup_never_restores_corrupt_or_revoked_current_grant(self):
        self.legacy()
        value = self.write(True)
        path = registry.ROOT / (self.key + '.json')
        for body in ('{', '[]', json.dumps(dict(value, manualAllowed=False)),
                     json.dumps(dict(value, version=999)),
                     json.dumps(dict(value, project=str(self.home)))):
            path.write_text(body)
            for studio in registry._studio_ids(self.project):
                with self.subTest(body=body, studio=studio):
                    with self.assertRaises((ValueError, RuntimeError, OSError)):
                        dispatch_io.project_for(studio)

    def test_alias_lookup_requires_same_directory_and_rejects_user_symlinks(self):
        self.legacy()
        alias = self.home / 'shortcut'
        alias.symlink_to(self.project, target_is_directory=True)
        room = setup_project.digest(str(alias))[:24]
        self.assertNotIn(room, registry._studio_ids(self.project))
        with self.assertRaises(ValueError):
            dispatch_io.project_for(room)
        setup_project.manifest(self.key).write_text(json.dumps(dict(project=str(alias), enabled=True)))
        for studio in registry._studio_ids(self.project):
            with self.assertRaises(ValueError):
                dispatch_io.project_for(studio)
        # Even a known system alias is not accepted if it stops naming the
        # same directory. No unrelated symlink can add a second display ID.
        with patch.object(Path, 'samefile', return_value=False):
            self.assertEqual(registry._studio_ids(self.project), {self.key[:24]})

    def test_alias_collision_and_canonical_prefix_collision_deny(self):
        self.write(True)
        other = self.home / '另一个项目'
        other.mkdir()
        registry.configure(other, manual_allowed=True, expected_revision=0)
        # Force the display-ID collision deterministically without needing
        # two filesystem paths whose real digest prefixes collide.
        with patch.object(registry, '_studio_ids', return_value={self.studio}):
            with self.assertRaises(ValueError):
                dispatch_io.project_for(self.studio)
        collision = self.studio + ('0' * 40 if self.key[24:] != '0' * 40 else '1' * 40)
        path = registry.ROOT / (collision + '.json')
        path.write_text('{}')
        path.chmod(0o600)
        with self.assertRaises(ValueError):
            dispatch_io.project_for(self.studio)

    def test_unrelated_corrupt_record_does_not_block_a_healthy_project(self):
        self.write(True)
        other = self.home / '另一个项目'
        other.mkdir()
        record = registry.configure(other, manual_allowed=True, expected_revision=0)
        (registry.ROOT / (record['id'] + '.json')).write_text('{')
        for studio in registry._studio_ids(self.project):
            self.assertEqual(dispatch_io.project_for(studio), self.project)

    def test_revision_matches_native_safe_integer_range(self):
        self.legacy()
        value = self.write(True)
        path = registry.ROOT / (self.key + '.json')
        for revision in (True, registry.MAX_REVISION + 1, 2**100):
            path.write_text(json.dumps(dict(value, revision=revision)))
            self.denied()
        path.write_text(json.dumps(dict(value, revision=registry.MAX_REVISION)))
        self.assertEqual(dispatch_io.project_for(self.studio), self.project)
        for revision in (True, registry.MAX_REVISION, registry.MAX_REVISION + 1, 2**100):
            with self.assertRaises(ValueError):
                self.write(False, revision)
        self.assertEqual(json.loads(path.read_text())['revision'], registry.MAX_REVISION)


if __name__ == '__main__':
    unittest.main()
