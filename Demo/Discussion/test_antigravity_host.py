"""Offline Desktop MCP identity tests. No model calls or personal logs."""

import json
from pathlib import Path
import sqlite3
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

import antigravity_host as host


class HostTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name).resolve()
        self.project = self.folder / '一个项目 #1'
        self.project.mkdir()
        root = self.folder / '.gemini' / 'antigravity'
        (root / 'conversations').mkdir(parents=True)
        substitute = patch.object(host, 'ROOT', root)
        substitute.start()
        self.addCleanup(substitute.stop)
        self.thread = str(uuid.uuid4())
        self.meta = {host.PREFIX + 'conversation_id': self.thread,
                     host.PREFIX + 'root_conversation_id': self.thread}
        self.index = sqlite3.connect(root / 'conversation_summaries.db')
        self.addCleanup(self.index.close)
        self.index.executescript("""
          CREATE TABLE conversation_summaries (
            conversation_id TEXT PRIMARY KEY, workspace_uris TEXT,
            last_user_input_step_index INTEGER DEFAULT 3, last_modified_time TEXT DEFAULT CURRENT_TIMESTAMP,
            parent_conversation_id TEXT DEFAULT '', nesting_depth INTEGER DEFAULT 0,
            killed INTEGER DEFAULT 0, source TEXT DEFAULT '', status TEXT DEFAULT 'CASCADE_RUN_STATUS_RUNNING');
          CREATE VIRTUAL TABLE conversations_fts USING fts5(
            conversation_id UNINDEXED, chunk_index UNINDEXED, archived UNINDEXED, body);
        """)
        self.index.execute("INSERT INTO conversation_summaries (conversation_id,workspace_uris) VALUES (?,?)",
                           (self.thread, json.dumps([self.project.as_uri()])))
        self.index.commit()
        self.path = root / 'conversations' / (self.thread + '.db')
        self.steps = sqlite3.connect(self.path)
        self.addCleanup(self.steps.close)
        self.steps.executescript("""
            CREATE TABLE steps (idx INTEGER PRIMARY KEY, step_type INTEGER, status INTEGER);
            INSERT INTO steps(idx,step_type,status) VALUES (0,14,3),(1,15,3),(2,23,3),(3,14,3),(4,15,3),(5,132,2);
        """)
        self.steps.execute('ALTER TABLE steps ADD COLUMN metadata BLOB')

    def who(self, **kwargs):
        return host.identity(kwargs.get('meta', self.meta), kwargs.get('project', self.project),
                             kwargs.get('name', 'ask_colleague'), kwargs.get('args', {}))

    def reject(self, **kwargs):
        with self.assertRaises(RuntimeError) as error:
            self.who(**kwargs)
        self.assertEqual(str(error.exception), host.DENIED)

    def update(self, **kwargs):
        query = 'UPDATE conversation_summaries SET ' + ', '.join(k + '=?' for k in kwargs)
        self.index.execute(query, list(kwargs.values()))
        self.index.commit()

    def test_project_and_turn(self):
        self.assertEqual(self.who(), (self.thread, '3'))
        self.assertEqual(self.who(name='end_discussion'), (self.thread, '3'))
        self.assertEqual(self.who(meta={host.PREFIX+'conversation_id': self.thread}), (self.thread, '3'))
        self.reject(project=self.folder)
        self.reject(name='ask')
        self.update(last_user_input_step_index=-1)
        self.assertEqual(self.who(), (self.thread, '3'))
        self.update(last_user_input_step_index=0)
        self.reject()
        self.update(last_user_input_step_index=3)
        self.steps.execute("INSERT INTO steps(idx,step_type,status) VALUES(6,14,3)")
        self.steps.commit()
        self.reject()
        self.update(last_user_input_step_index=6)
        self.assertEqual(self.who(), (self.thread, '6'))

    def test_fresh_pending_turn_with_lagging_summary(self):
        def stamp(seconds):
            value = int(seconds); encoded = bytearray()
            while value >= 128:
                encoded.append((value & 127) | 128); value >>= 7
            encoded.append(value)
            payload = b'\x08' + bytes(encoded) + b'\x10\x00'
            return b'\x0a' + bytes([len(payload)]) + payload
        now = time.time()
        self.update(last_user_input_step_index=0)
        self.index.execute("UPDATE conversation_summaries SET last_modified_time=datetime('now','-2 seconds')")
        self.index.commit()
        self.steps.execute('UPDATE steps SET metadata=? WHERE idx IN (3,5)', (stamp(now),))
        self.steps.commit()
        self.assertEqual(self.who(), (self.thread, '3'))
        for state in (3, 6, 7, 12):
            self.steps.execute('UPDATE steps SET status=? WHERE idx=5', (state,)); self.steps.commit()
            self.reject()
        self.steps.execute('UPDATE steps SET status=2 WHERE idx=5'); self.steps.commit()
        self.update(last_user_input_step_index=6); self.reject()
        self.update(last_user_input_step_index=0)
        for invalid in (None, b'bad', stamp(now-180), stamp(now+120)):
            self.steps.execute('UPDATE steps SET metadata=? WHERE idx=3', (invalid,)); self.steps.commit()
            self.reject()
        self.steps.execute('UPDATE steps SET metadata=? WHERE idx=3', (stamp(now),)); self.steps.commit()
        self.update(parent_conversation_id=str(uuid.uuid4())); self.reject()

    def test_no_inference_or_parent_fallback(self):
        child = str(uuid.uuid4())
        for invalid in (None, {}, {'conversationId': self.thread}, {'threadId': self.thread},
                        {host.PREFIX + 'root_conversation_id': self.thread},
                        {**self.meta, host.PREFIX + 'conversation_id': child},
                        {**self.meta, host.PREFIX + 'root_conversation_id': child},
                        {**self.meta, host.PREFIX + 'parent_conversation_id': child},
                        {host.PREFIX + 'conversation_id': '../../../example'},
                        {host.PREFIX + 'conversation_id': [self.thread]}):
            with self.subTest(meta=invalid):
                self.reject(meta=invalid, args=self.meta)
        self.update(parent_conversation_id=child)
        self.reject()
        self.update(parent_conversation_id='', nesting_depth=1)
        self.reject()
        self.update(nesting_depth=0, source='CORTEX_TRAJECTORY_SOURCE_CLI')
        self.reject()

    def test_installed_mcp_forwards_only_and_revocation(self):
        import discuss
        import collaboration_client
        import setup_project
        notes = self.folder / 'private' / 'Discussions'
        with patch.object(setup_project, 'ROOT', self.folder / 'private' / 'Cooperation'), \
                patch.object(discuss, 'STORE', notes), \
                patch.object(collaboration_client, 'active_instance', return_value=(1, 2)), \
                patch.object(collaboration_client, 'request', return_value='{"grade":"C"}') as relay, \
                patch.object(discuss.codex_guest, 'ask', return_value='建议先考虑恢复成本。') as codex, \
                patch.object(discuss, 'cindy_ask', return_value='建议加入撤回操作。') as cindy:
            setup_project.configure('install', str(self.project))
            config = json.loads((self.project / '.agents/mcp_config.json').read_text())
            server = config['mcpServers']['neon_studio']
            argv = server['args']
            owner = argv[argv.index('--host') + 1]
            registration = argv[argv.index('--registration') + 1]
            self.assertEqual(owner, 'gemini')
            self.assertNotIn('tools', server)  # No forced eager tool exposure.

            def rpc(args, meta=self.meta, name='ask_colleague'):
                params = dict(name=name, arguments=args, _meta=meta)
                packet = dict(id=1, method='tools/call', params=params)
                return discuss.rpc(packet, self.project, owner, registration)['result']

            ask = dict(topic='设计决策', mode='C', provider='codex', question='哪种方案更稳妥？')
            self.assertTrue(rpc(ask, {})['isError'])
            self.assertTrue(rpc(ask, {**self.meta, host.PREFIX+'conversation_id': str(uuid.uuid4())})['isError'])
            relay.assert_not_called()
            codex.assert_not_called()
            self.assertFalse(rpc(dict(features='impact,coupled',reason='权限与恢复方案互相制约'),name='discussion_status')['isError'])
            self.assertFalse(rpc(ask)['isError'])
            self.assertFalse(rpc(dict(ask, provider='cindy', question='有哪些遗漏？'))['isError'])
            self.assertFalse(rpc(dict(conclusion='保留恢复选项。'), name='end_discussion')['isError'])
            codex.assert_not_called()
            cindy.assert_not_called()
            self.assertEqual(relay.call_count, 4)
            for forwarded in relay.call_args_list:
                self.assertEqual(forwarded.kwargs, dict(project=self.project, host='gemini',
                                                        thread=self.thread, turn='3'))
            self.assertFalse(list(notes.glob('gemini-*.json')))
            setup_project.configure('uninstall', setup_project.project_id(self.project))
            self.assertTrue(rpc({}, name='discussion_status')['isError'])
            self.assertEqual(relay.call_count, 4)

    def test_invalid_projects(self):
        for value in ('{}', '[]', 'bad', 'null', None, '[1]',
                      '["file://remote/folder"]', '["https://example.org"]',
                      json.dumps([self.folder.as_uri(), self.project.as_uri()])):
            self.update(workspace_uris=value)
            self.reject()

    def test_archived_stale_idle_and_killed(self):
        self.update(killed=1)
        self.reject()
        self.update(killed=0, status='CASCADE_RUN_STATUS_CANCELING')
        self.reject()
        self.update(status='CASCADE_RUN_STATUS_IDLE')
        self.steps.execute("UPDATE steps SET status=9 WHERE idx=5")
        self.steps.commit()
        self.assertEqual(self.who(), (self.thread, '3'))
        self.steps.execute("UPDATE steps SET status=3 WHERE idx=5")
        self.steps.commit()
        self.reject()
        self.update(status='CASCADE_RUN_STATUS_BUSY', last_modified_time='2000-01-01')
        self.reject()
        self.index.execute("UPDATE conversation_summaries SET last_modified_time=CURRENT_TIMESTAMP")
        self.index.execute("INSERT INTO conversations_fts VALUES (?, -1, 1, '')", (self.thread,))
        self.index.commit()
        self.reject()

    def test_live_wal_and_terminal_step(self):
        self.steps.execute('PRAGMA journal_mode=WAL')
        self.steps.execute('INSERT INTO steps(idx,step_type,status) VALUES (6,132,2)')
        self.steps.commit()
        self.assertEqual(self.who(), (self.thread, '3'))
        self.steps.execute('UPDATE steps SET status=6 WHERE idx=6')
        self.steps.commit()
        self.reject()

    def test_do_not_follow_symlinks_or_repair_missing_files(self):
        self.steps.close()
        other = self.path.with_suffix('.old')
        self.path.rename(other)
        self.reject()
        self.assertFalse(self.path.exists())
        self.path.symlink_to(other)
        self.reject()
        self.path.unlink()
        other.rename(self.path)
        wal = Path(str(self.path)+'-wal')
        wal.symlink_to(self.folder/'no-such-file')
        self.reject()


if __name__ == '__main__':
    unittest.main()
