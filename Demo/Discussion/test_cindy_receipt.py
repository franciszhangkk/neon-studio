"""Synthetic Cindy 0.1.192 store. Never open a real account or dispatch a task."""
import hashlib
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cindy_receipt as receipt


class CindyFixture(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        self.project = self.home/'测试项目'
        self.project.mkdir()
        owners = self.home/'owners'
        account = hashlib.sha256(b'fixture').hexdigest()[:20]
        self.plugin = owners/account/'ghost-fs'/receipt.PLUGIN
        self.plugin.mkdir(parents=True)
        root = patch.object(receipt.discuss, 'CINDY', owners)
        root.start()
        self.addCleanup(root.stop)
        self.db_path = self.home/'cindy-fixture.db'
        self.db = sqlite3.connect(self.db_path, isolation_level=None)
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE sessions(
                id TEXT PRIMARY KEY, status DEFAULT 'active', source DEFAULT 'desktop',
                hidden_at, archived_at, cleared_at, created_at, active_turn_started_at, last_turn_ended_at,
                user_send_at, permission_mode DEFAULT 'ask', project_dir, working_dir, worktree_path,
                workspace_kind DEFAULT 'project', remote_host_id, parent_session_id, created_by_session, orca_role
            );
            CREATE TABLE messages(id TEXT PRIMARY KEY, session_id, role, client_id, created_at, content, agent_meta, rewind_at);
            CREATE TABLE agent_input_queue_snapshots(session_id, payload);
            CREATE TABLE bot_session_links(session_id);
            CREATE TABLE session_imports(session_id);
            CREATE TABLE subagent_runs(session_id, ended_at, rewind_at, deleted_at, status);
        """)
        self.start = int(time.time()*1000)-30000
        self.since = (self.start+10000)/1000
        self.text = '接手任务\n继续检查。\n\n随附资料（仅作参考，以接手任务为准）\n私有样本'
        self.session = 'task-abc'
        self.db.execute("INSERT INTO sessions(id,created_at,project_dir) VALUES(?,?,?)",
                        (self.session, self.start, str(self.project)))

    def session_fields(self, **fields):
        assignments = ','.join(key+'=?' for key in fields)
        self.db.execute('UPDATE sessions SET '+assignments, list(fields.values()))

    def user(self, turn='next', *, earlier=False, content=None, plugin=receipt.PLUGIN):
        at = self.start+(1000 if earlier else 11000)
        self.session_fields(active_turn_started_at=at+50, user_send_at=at)
        meta = dict(delivery='turn')
        if plugin:
            meta['sourcePlugin'] = dict(pluginId=plugin)
        self.db.execute("INSERT INTO messages VALUES(?,?,'user',?,?,?,?,NULL)",
                        (turn, self.session, 'client-'+turn, at, content or self.text, json.dumps(meta)))

    def respond(self, turn='next', *, role='assistant', linked=True, end=True, **props):
        at = self.start+(2000 if turn == 'prev' else 12000)
        meta = dict(replyToClientId=('client-' if linked else 'other-')+turn, turnCompleted=True)
        meta.update(props)
        self.db.execute("INSERT INTO messages VALUES(?,?,?,NULL,?,'answer',?,NULL)",
                        ('reply-'+turn, self.session, role, at, json.dumps(meta)))
        if end:
            self.session_fields(last_turn_ended_at=at+200)

    def prepare(self):
        self.user('prev', earlier=True, plugin=None)
        self.respond('prev')

    def idle(self, expected='prev'):
        return receipt.idle(self.plugin, self.session, expected, self.project)

    def observe(self, expected='prev'):
        return receipt.observe(self.plugin, self.session, expected, self.project, self.text, self.since)

class CindyReceiptTests(CindyFixture):
    def test_new_session_ack_queued_started_then_finished(self):
        self.assertIsNone(receipt.observe(self.plugin, 'new-id', '', self.project, self.text, self.since))
        self.session_fields(created_at=self.start+10020, source='plugin')
        self.assertIsNone(self.observe(''))
        self.user()
        self.session_fields(active_turn_started_at=None)
        self.assertIsNone(self.observe(''))
        self.session_fields(active_turn_started_at=self.start+11050)
        self.assertEqual(self.observe(''), ('next', 'started'))
        self.respond(end=False)
        self.assertEqual(self.observe(''), ('next', 'started'))
        self.session_fields(last_turn_ended_at=self.start+13000)
        self.assertEqual(self.observe(''), ('next', 'finished'))
        self.assertIsNone(self.idle('next'))

    def test_same_conversation_resume(self):
        self.db.execute('PRAGMA journal_mode=WAL')
        self.prepare()
        self.session_fields(permission_mode='auto')
        self.assertIsNone(self.idle())
        self.assertIsNone(self.observe())
        self.user(content=json.dumps(dict(text=self.text)))
        self.assertEqual(self.observe(), ('next', 'started'))
        self.respond()
        self.assertEqual(self.observe(), ('next', 'finished'))
        with self.assertRaises(ValueError):
            self.idle()
        with self.assertRaises(ValueError):
            self.observe('')
        self.assertIsNone(self.idle('next'))

    def test_expired_or_competing_input(self):
        self.prepare()
        self.user()
        self.respond()
        with self.assertRaises(ValueError):
            self.observe('wrong')
        with self.assertRaises(ValueError):
            receipt.observe(self.plugin, self.session, 'prev', self.project, self.text, time.time())
        self.user('another')
        with self.assertRaises(ValueError):
            self.observe()

    def test_other_sender_or_changed_text(self):
        self.prepare()
        for plugin, text in [(None, self.text), ('other-plugin', self.text),
                             (receipt.PLUGIN, self.text+' '), (receipt.PLUGIN, '{"text":"different"}')]:
            with self.subTest(plugin=plugin, length=len(text)):
                self.user(content=text, plugin=plugin)
                with self.assertRaises(ValueError) as error:
                    self.observe()
                self.assertNotIn(self.text, str(error.exception))
                self.db.execute("DELETE FROM messages WHERE id='next'")

    def test_permissions_and_ownership(self):
        self.prepare()
        for fields in [dict(permission_mode='bypassPermissions'), dict(project_dir=str(self.home)),
                       dict(source='plugin'), dict(source='automation'), dict(orca_role='worker'),
                       dict(parent_session_id='other'), dict(created_by_session='other'), dict(hidden_at=1),
                       dict(remote_host_id='remote'), dict(archived_at=1), dict(workspace_kind='dialogue')]:
            self.db.execute('SAVEPOINT one')
            self.session_fields(**fields)
            with self.subTest(fields=tuple(fields)), self.assertRaises(ValueError):
                self.idle()
            self.db.execute('ROLLBACK TO one')
            self.db.execute('RELEASE one')
        self.session_fields(created_at=self.start+10001, permission_mode='auto')
        self.db.execute('DELETE FROM messages')
        self.user()
        with self.assertRaises(ValueError):
            self.observe('')

    def test_unresolved_activity(self):
        self.prepare()
        for statement in [
            "INSERT INTO agent_input_queue_snapshots VALUES('task-abc','[{}]')",
            "INSERT INTO agent_input_queue_snapshots VALUES('task-abc','invalid')",
            "INSERT INTO bot_session_links VALUES('task-abc')",
            "INSERT INTO session_imports VALUES('task-abc')",
            "INSERT INTO subagent_runs(session_id,status) VALUES('task-abc','running')",
            "UPDATE sessions SET active_turn_started_at=last_turn_ended_at+1",
            "UPDATE sessions SET user_send_at=last_turn_ended_at+1",
            "UPDATE messages SET agent_meta='{}' WHERE id='prev'",
            "UPDATE messages SET rewind_at=1 WHERE id='prev'",
            "UPDATE messages SET agent_meta='{}' WHERE role='assistant'",
        ]:
            self.db.execute('SAVEPOINT activity')
            self.db.execute(statement)
            with self.subTest(statement=statement), self.assertRaises(ValueError):
                self.idle()
            self.db.execute('ROLLBACK TO activity')
            self.db.execute('RELEASE activity')
        self.assertIsNone(self.idle())

    def test_waiting_for_user(self):
        self.prepare()
        self.user()
        self.respond()
        status = dict(id=self.session, approvals=1, askedAt=self.start+12500)
        (self.plugin/'status.json').write_text(json.dumps(dict(version=1, sessions=[status])))
        self.assertEqual(self.observe(), ('next', 'started'))
        with self.assertRaises(ValueError):
            self.idle('next')
        status.update(approvals=0, inputs=0)
        (self.plugin/'status.json').write_text(json.dumps(dict(version=1, sessions=[status])))
        self.db.execute("INSERT INTO messages VALUES('ask',?,'ask_user',NULL,?,?,?,NULL)", (
            self.session,self.start+11200,json.dumps(dict(status='pending')),
            json.dumps(dict(replyToClientId='client-next'))))
        self.assertEqual(self.observe(), ('next', 'started'))
        with self.assertRaises(ValueError):
            self.idle('next')

    def test_failed_interrupted_and_unrelated_answer(self):
        self.prepare()
        self.user()
        for kwargs, expected in [(dict(role='error'), 'failed'), (dict(stopReason='failed'), 'failed'),
                                 (dict(turnCompleted=False), 'interrupted'), (dict(stopReason='aborted'), 'interrupted'),
                                 (dict(linked=False), 'unknown')]:
            self.respond(**kwargs)
            self.assertEqual(self.observe(), ('next', expected))
            self.db.execute("DELETE FROM messages WHERE id='reply-next'")

    def test_guests_and_wrong_account(self):
        self.prepare()
        other = self.plugin.parents[2]/('a'*20)/'ghost-fs'/receipt.PLUGIN
        other.mkdir(parents=True)
        with self.assertRaises(ValueError):
            receipt.idle(other, self.session, 'prev', self.project)
        (self.plugin/'meeting-tasks.json').write_text(json.dumps(dict(version=1, tasks=[dict(id=self.session)])))
        with self.assertRaises(ValueError):
            self.idle()

    def test_read_only_dormant_database(self):
        self.prepare()
        before = self.db_path.read_bytes()
        self.idle()
        self.assertEqual(self.db_path.read_bytes(), before)
        self.assertFalse(Path(str(self.db_path)+'-shm').exists())
        Path(str(self.db_path)+'-wal').symlink_to(self.db_path)
        with self.assertRaises(ValueError):
            self.idle()


if __name__ == '__main__':
    unittest.main()
