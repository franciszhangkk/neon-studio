"""Offline Desktop dispatch tests. No GUI, real inbox, model or conversation."""
import contextlib
import datetime
import io
import json
from pathlib import Path
import sqlite3
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import antigravity_dispatch as worker
import handoffs
import setup_project


def uid():
    return str(uuid.uuid4())


def stamp(seconds):
    def number(n):
        return bytes([(n & 127) | 128])+number(n >> 7) if n > 127 else bytes([n])
    message = b'\x08'+number(int(seconds))+b'\x10'+number(round(seconds % 1*10**9))
    return b'\x0a'+bytes([len(message)])+message+b'\x18\x04'


def instant(seconds):
    return datetime.datetime.fromtimestamp(seconds, datetime.timezone.utc).isoformat(' ')


class DesktopTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.root = root/'antigravity'
        (self.root/'conversations').mkdir(parents=True)
        self.project = root/'项目 #1'
        self.project.mkdir()
        for guard in (patch.object(setup_project, 'ROOT', root/'enabled'),
                      patch.object(handoffs, 'ROOT', root/'inbox'),
                      patch.object(worker.host, 'ROOT', self.root)):
            guard.start()
            self.addCleanup(guard.stop)
        setup_project.ROOT.mkdir()
        key = setup_project.project_id(self.project)
        self.manifest = setup_project.manifest(key)
        self.manifest.write_text(json.dumps(dict(project=str(self.project), enabled=True)))
        self.pid, self.thread = uid(), uid()
        self.req = dict(source='antigravity', op='startAntigravity', studio=key[:24], phase='prepare',
                        target='antigravity:'+self.thread, expected='0', requestId=uid(),
                        text='接手任务\n仅用于隔离验证\n\n样例 🎨 private-test')
        self.req['from'] = 'cindy:example'
        self.db = sqlite3.connect(self.root/'conversation_summaries.db')
        self.addCleanup(self.db.close)
        self.db.executescript("""
        CREATE TABLE conversation_summaries(
            conversation_id TEXT PRIMARY KEY, project_id TEXT, workspace_uris TEXT,
            status TEXT DEFAULT 'CASCADE_RUN_STATUS_IDLE', source TEXT DEFAULT '',
            killed INTEGER DEFAULT 0, not_fully_idle INTEGER DEFAULT 0,
            nesting_depth INTEGER DEFAULT 0, parent_conversation_id TEXT DEFAULT '',
            step_count INTEGER, last_user_input_step_index INTEGER, last_user_input_time TEXT);
        CREATE VIRTUAL TABLE conversations_fts USING fts5(conversation_id UNINDEXED,
            chunk_index UNINDEXED, chunk_first_step UNINDEXED, chunk_last_step UNINDEXED,
            archived UNINDEXED, user_step_byte_offsets UNINDEXED, agent_step_byte_offsets UNINDEXED,
            user_body, agent_body);
        """)
        self.now = time.time()-.1
        self.files = {}
        self.insert(self.thread, '旧输入', self.now-500)

    def insert(self, thread, text, when):
        path = self.root/'conversations'/(thread+'.db')
        con = self.files[thread] = sqlite3.connect(path)
        self.addCleanup(con.close)
        con.execute("CREATE TABLE steps(idx INTEGER PRIMARY KEY,step_type INTEGER,status INTEGER,metadata BLOB)")
        self.db.execute("""INSERT INTO conversation_summaries(conversation_id,project_id,workspace_uris)
                           VALUES (?,?,?)""",(thread,self.pid,json.dumps([self.project.as_uri()])))
        self.db.execute("INSERT INTO conversations_fts VALUES(?,-1,0,0,0,'','','','')",(thread,))
        self.append(thread, text, when)

    def append(self, thread, text, when, newline=True):
        con = self.files[thread]
        start = con.execute("SELECT count(*) FROM steps").fetchone()[0]
        con.executemany("INSERT INTO steps VALUES (?,?,3,?)",
                        [(start,14,stamp(when)),(start+1,15,stamp(when+.01))])
        con.commit()
        old = self.db.execute("""SELECT user_body,agent_body,user_step_byte_offsets,agent_step_byte_offsets
                               FROM conversations_fts WHERE conversation_id=? AND chunk_index=0""",(thread,)).fetchone()
        user, agent, users, agents = old or ('','','[]','[]')
        offsets = lambda old, idx, body: json.dumps(json.loads(old)+[[idx,len(body.encode())]]).encode()
        self.db.execute("DELETE FROM conversations_fts WHERE conversation_id=? AND chunk_index=0",(thread,))
        self.db.execute("INSERT INTO conversations_fts VALUES(?,0,0,?,0,?,?,?,?)",
                        (thread,start+1,offsets(users,start,user),offsets(agents,start+1,agent),
                         user+text+('\n' if newline else ''), agent+'测试回执 private-answer\n'))
        self.db.execute("""UPDATE conversation_summaries SET step_count=?,last_user_input_step_index=?,
                        last_user_input_time=? WHERE conversation_id=?""",
                        (start+2,start or -1,instant(when),thread))
        self.db.commit()

    def change(self, sql, args=()):
        self.db.execute(sql,args)
        self.db.commit()

    def call(self, req):
        data = req if isinstance(req,bytes) else json.dumps(req,ensure_ascii=False).encode()
        out = io.StringIO()
        with patch.object(sys,'stdin',io.TextIOWrapper(io.BytesIO(data))), contextlib.redirect_stdout(out):
            worker.main()
        for secret in ['private-test','private-answer',str(self.project),'旧输入',self.req['from']]:
            self.assertNotIn(secret,out.getvalue())
        return [json.loads(line) for line in out.getvalue().splitlines()]

    def ready(self, fresh=False):
        r = dict(self.req,target='',expected='') if fresh else dict(self.req)
        first, = self.call(r)
        self.assertEqual(first['state'],'ready')
        self.assertEqual(first['projectId'],self.pid)
        self.assertEqual(first['stepCount'],0 if fresh else 2)
        self.assertEqual(self.call(r),[first])
        return dict(r,phase='observe',since=self.now-.1,ready=first)

    def refused(self, **kw):
        events = self.call(dict(self.req,**kw))
        self.assertEqual([e['state'] for e in events],['refused'])

    def receipt(self, req, thread, turn, final='finished'):
        self.assertEqual(self.call(req),[dict(state=s,threadId='antigravity:'+thread,turnId=str(turn))
                                        for s in ('started',final)])

    def test_new_or_existing_exact_receipt(self):
        old = self.ready()
        self.append(self.thread,self.req['text'],self.now)
        self.receipt(old,self.thread,2)
        new = self.ready(True)
        next_thread = uid()
        self.insert(next_thread,self.req['text'],self.now)
        self.receipt(new,next_thread,0)

    def test_all_unsupported_inputs_rejected(self):
        for kw in [dict(source='cindy'),dict(op='startCodex'),dict(phase='send'),dict(requestId='bad'),
                   dict(studio='../../'),dict(target='antigravity:../db'),dict(target=self.thread),
                   {'from':self.req['target']},dict(expected='01'),dict(expected='-1'),dict(expected=''),
                   dict(expected=0),dict(expected='2'),dict(target=''),dict(text='接手任务\n '),
                   dict(text='仅供参考'),dict(text='接手任务\n\0'),dict(text='接手任务\n'+'字'*4000)]:
            with self.subTest(keys=list(kw)):
                self.refused(**kw)
        for data in [b'{',b'null',b'x'*96001]:
            self.assertEqual(self.call(data)[0]['state'],'refused')
        self.manifest.write_text('{}')
        self.refused()
        self.refused(target='',expected='')

    def test_summary_preflight_and_receipt_stay_in_source_thread(self):
        text = worker.handoff_summary.prompt()+worker.handoff_summary.SUPPLEMENT_HEADER+json.dumps(
            dict(task='整理执行清单', materials='参考材料\n'*2000), ensure_ascii=False)
        self.assertGreater(len(text.encode()), 12000)
        req = dict(self.req, purpose='handoffSummary', text=text)
        req['from'] = req['target']
        ready, = self.call(req)
        self.assertEqual(ready['state'], 'ready')
        self.append(self.thread, req['text'], self.now)
        self.receipt(dict(req, phase='observe', since=self.now-.1, ready=ready), self.thread, 2)

    def test_untrusted_or_stale_target(self):
        for column, value in [('status','CASCADE_RUN_STATUS_RUNNING'),('source','CORTEX_TRAJECTORY_SOURCE_CLI'),
            ('parent_conversation_id',uid()),('nesting_depth',1),('killed',1),('not_fully_idle',1),
            ('step_count',3),('project_id',''),('workspace_uris','["file://elsewhere/"]'),
            ('workspace_uris',json.dumps([self.project.as_uri(),self.project.parent.as_uri()]))]:
            with self.subTest(column=column):
                old, = self.db.execute('select '+column+' from conversation_summaries').fetchone()
                self.change('update conversation_summaries set '+column+'=?',(value,))
                self.refused()
                self.change('update conversation_summaries set '+column+'=?',(old,))
        self.change('UPDATE conversations_fts SET archived=1 WHERE chunk_index=-1')
        self.refused()

    def test_two_projects_or_multiple_folders_ambiguous(self):
        second = uid()
        self.insert(second,'old',self.now-50)
        self.change('UPDATE conversation_summaries SET project_id=? WHERE conversation_id=?',(uid(),second))
        self.refused()
        self.refused(target='',expected='')
        self.change('UPDATE conversation_summaries SET project_id=?,workspace_uris=? WHERE conversation_id=?',
                    (self.pid,json.dumps([self.project.parent.as_uri()]),second))
        self.refused()

    def test_child_or_pending_approval_block_send(self):
        child = uid()
        self.insert(child,'child',self.now-20)
        self.change("""UPDATE conversation_summaries SET parent_conversation_id=?,nesting_depth=1,
                    status='CASCADE_RUN_STATUS_BUSY' WHERE conversation_id=?""",(self.thread,child))
        self.refused()
        self.change("UPDATE conversation_summaries SET status=?",(worker.IDLE,))
        self.ready()
        file = self.files[self.thread]
        file.execute('UPDATE steps SET status=9 WHERE idx=1')
        file.commit()
        self.refused()

    def test_pending_handoff_never_consumed(self):
        ticket = handoffs.dispatch(dict(self.req,op='put'),root=handoffs.ROOT)['ticket']
        path = handoffs.ROOT/(ticket+'.json')
        before = path.read_bytes()
        self.refused()
        self.assertEqual(before,path.read_bytes())
        handoffs.dispatch(dict(op='cancel',ticket=ticket),root=handoffs.ROOT)
        self.ready()

    def test_new_cannot_be_a_replayed_old_thread(self):
        fresh = self.ready(True)
        self.append(self.thread,self.req['text'],self.now)
        self.assertIsNone(worker.observe(fresh,self.project))
        self.change("UPDATE conversation_summaries SET last_user_input_step_index=0")
        self.assertIsNone(worker.observe(fresh,self.project))

    def test_only_one_new_record_possible(self):
        fresh = self.ready(True)
        self.insert(uid(),self.req['text'],self.now)
        self.insert(uid(),self.req['text'],self.now)
        self.assertEqual(self.call(fresh),[dict(state='unknown',error=worker.UNKNOWN)])

    def test_only_the_first_new_turn_can_match(self):
        old = self.ready()
        self.append(self.thread,'wrong',self.now)
        self.append(self.thread,self.req['text'],self.now)
        self.assertIsNone(worker.observe(old,self.project))

    def test_spoofed_or_stale_marker(self):
        old = self.ready()
        self.append(self.thread,old['text'],self.now)
        for changed in [dict(text=old['text']+'!'),dict(requestId=uid()),
                        dict(ready=dict(old['ready'],projectId=uid())),dict(since=float('nan'))]:
            self.assertEqual(self.call(dict(old,**changed))[0]['state'],'unknown')
        self.assertIsNone(worker.observe(dict(old,since=self.now+1),self.project))
        self.change("UPDATE conversation_summaries SET source='CORTEX_TRAJECTORY_SOURCE_CLI'")
        self.assertEqual(self.call(old)[0]['state'],'unknown')

    def test_late_index_exact_newlines_and_non_ascii(self):
        old = self.ready()
        self.append(self.thread,old['text'],self.now,newline=False)
        self.receipt(old,self.thread,2)
        body, = self.db.execute("SELECT user_body FROM conversations_fts WHERE chunk_index=0").fetchone()
        for value in [body+'\n\n',body[:-1],body+' ',body.replace('样例','样本'),'']:
            self.change('UPDATE conversations_fts SET user_body=? WHERE chunk_index=0',(value,))
            self.assertIsNone(worker.observe(old,self.project))
        self.change('UPDATE conversations_fts SET user_body=? WHERE chunk_index=0',(body+'\n',))
        self.receipt(old,self.thread,2)

    def test_started_waits_for_verified_final(self):
        old = self.ready()
        self.append(self.thread,old['text'],self.now)
        self.change("UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING'")
        with patch.object(worker.time,'sleep',side_effect=lambda _: self.change(
                "UPDATE conversation_summaries SET status=?",(worker.IDLE,))) as sleep:
            self.receipt(old,self.thread,2)
            sleep.assert_called_once()

    def test_failed_interrupted_and_unconfirmed(self):
        old = self.ready()
        self.append(self.thread,old['text'],self.now)
        file = self.files[self.thread]
        for status, expected in [(7,'failed'),(12,'interrupted')]:
            file.execute('UPDATE steps SET status=? WHERE idx=3',(status,))
            file.commit()
            self.receipt(old,self.thread,2,expected)
        self.change('UPDATE conversations_fts SET user_body=NULL')
        with patch.object(worker.time,'monotonic',side_effect=[1,2,70]), patch.object(worker.time,'sleep'):
            self.assertEqual(self.call(old),[dict(state='unknown',error=worker.UNKNOWN)])

    def test_missing_final_is_never_marked_as_finished(self):
        old = self.ready()
        self.append(self.thread,old['text'],self.now)
        self.change('UPDATE conversations_fts SET agent_body=NULL')
        with patch.object(worker.time,'monotonic',side_effect=[1,2,3,70]), patch.object(worker.time,'sleep'):
            events = self.call(old)
        self.assertEqual([e['state'] for e in events],['started','unknown'])
        self.assertEqual(events[-1]['turnId'],'2')
        self.assertEqual(events[-1]['threadId'],self.req['target'])
        self.refused(expected='2')

    def test_missing_or_linked_desktop_files_are_rejected(self):
        self.files[self.thread].close()
        path = self.root/'conversations'/(self.thread+'.db')
        other = path.with_suffix('.test')
        path.rename(other)
        self.refused()
        self.assertFalse(path.exists())
        path.symlink_to(other)
        self.refused()


if __name__=='__main__':
    unittest.main()
