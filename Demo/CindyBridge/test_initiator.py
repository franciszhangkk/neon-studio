"""Run the packaged Cindy plugin against the real local dispatcher and a fake project."""
import hashlib
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent / 'Discussion'))
import cindy_host
import collaboration_client
import discuss
import project_registry
import setup_project

# Only the Cindy SDK and App response are simulated. No live user data,
# plugin installation, external requests or real model credentials are used.
HOST = r"""
const fs = require('node:fs'), vm = require('node:vm');
const [pkg, project, commands] = process.argv.slice(1);
const src = require('node:child_process').execFileSync('/usr/bin/unzip',
  ['-p',pkg,'main.js'],{encoding:'utf8'});
let dispatch;
const results = [];
const cindy = {
  onHostMessage(fn) { dispatch = fn; },
  async send(msg) { results.push(msg); },
  async fs({op,root,path:file,content}) {
    if(root !== 'data' || !/^[a-z-]+\.json$/.test(file)) throw new Error('bad destination');
    if(op === 'read') return fs.existsSync(file) ? {ok:true,content:fs.readFileSync(file,'utf8')}
      : {ok:false,errorCode:'NOT_FOUND'};
    if(op !== 'write') throw new Error('bad operation');
    fs.writeFileSync(file+'.tmp',content);
    fs.renameSync(file+'.tmp',file);
    return {ok:true};
  }
};
vm.runInNewContext(src,{cindy,crypto:require('node:crypto').webcrypto,
  setTimeout:f=>setTimeout(f,30),setInterval:()=>{}});
(async()=>{
  const task = {workdir_is_local:true,workspace_kind:'project',workdir:project,session_id:'test-session'};
  for(const [tool,args,kind] of JSON.parse(commands)) {
    const callId = 'test-call-'+results.length;
    await dispatch({type:'tool-call',callId,tool,
      args:{...args,session_context:{...task,task_kind:kind || 'chat'}}});
    if(results.at(-1)?.callId !== callId) throw new Error('missing or mismatched reply');
  }
  console.log(JSON.stringify(results));
})().catch(err=>{console.error(err);process.exitCode=1;});
"""


def ask(provider, mode='C', kind='chat'):
    return ['ask_colleague', dict(mode=mode, topic='通知布局', provider=provider,
                                   question='建议用角标，可行吗？'), kind]


class CindyInitiator(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        home = Path(temp.name).resolve()
        self.project = home / '项目 A'
        self.project.mkdir()
        owners = home / 'owners'
        owner = hashlib.sha256(b'fake').hexdigest()[:20]
        self.mail = owners / owner / 'ghost-fs' / '_ns__local__studio-discussion'
        self.mail.mkdir(parents=True)
        self.apply(patch.object(setup_project, 'ROOT', home / 'enrollment'))
        self.apply(patch.object(project_registry, 'ROOT', home / 'Projects'))
        self.apply(patch.multiple(discuss, CINDY=owners, STORE=home / 'discussions'))
        self.apply(patch.object(discuss.gemini, 'available', return_value=True))
        self.apply(patch.object(discuss,'deepseek_call',return_value={}))
        self.apply(patch.object(discuss.codex_guest, 'executable', return_value='mock'))
        self.codex = self.apply(patch.object(discuss.codex_guest, 'ask', return_value='Codex mock'))
        self.gemini = self.apply(patch.object(discuss.gemini, 'ask', return_value='Gemini mock'))
        self.apply(patch.object(discuss, 'cindy_ask', side_effect=AssertionError('self invitation')))
        self.relay = self.apply(patch.object(collaboration_client, 'request', side_effect=self.answer))
        self.db = sqlite3.connect(home / 'cindy-fake.db')
        self.addCleanup(self.db.close)
        self.db.executescript("""
            CREATE TABLE sessions(id,project_dir,working_dir,worktree_path,active_turn_started_at,
                source,status,hidden_at,remote_host_id,workspace_kind,parent_session_id,orca_role,
                last_turn_ended_at,cleared_at);
            CREATE TABLE messages(id,session_id,created_at,role,rewind_at,agent_meta);
            CREATE TABLE subagent_runs(session_id,ended_at,rewind_at,deleted_at,status);
        """)
        now = int(time.time() * 1000)
        self.db.execute("""INSERT INTO sessions VALUES ('test-session',?,NULL,NULL,?,'desktop',
            'active',NULL,NULL,'project',NULL,NULL,NULL,NULL)""", (str(self.project), now))
        self.db.execute("""INSERT INTO messages VALUES
            ('test-turn','test-session',?,'user',NULL,?)""", (now, json.dumps({'delivery':'turn'})))

    def apply(self, patcher):
        obj = patcher.start()
        self.addCleanup(patcher.stop)
        return obj

    @staticmethod
    def answer(name, args, **identity):
        if name == 'discussion_status':
            return json.dumps(dict(grade='C', host=identity['host']))
        if name == 'ask_colleague':
            return json.dumps(dict(colleague=args['provider'], text='App reply'))
        return '结论已保存。'

    def call(self, *commands):
        self.db.commit()
        argv = ['node', '-e', HOST, str(HERE / 'NeonStudio.cindy'), str(self.project),
                json.dumps(commands)]
        with subprocess.Popen(argv, cwd=self.mail, stdout=subprocess.PIPE, text=True) as host:
            try:
                deadline = time.monotonic() + 8
                while host.poll() is None:
                    self.assertLess(time.monotonic(), deadline, 'plugin round-trip timed out')
                    cindy_host.process()
                    time.sleep(0.01)
                self.assertEqual(host.returncode, 0)
                results = json.loads(host.stdout.read())
                self.assertEqual(len(results), len(commands))
                for name in ('outgoing.json', 'incoming.json'):
                    self.assertEqual(discuss.read(self.mail / name), {})
                return results
            finally:
                if host.poll() is None:
                    host.terminate()

    def test_team_discussion(self):
        setup_project.configure('install', self.project)
        results = self.call(['end_discussion',dict(conclusion='@grade impact,coupled|线上流程和回滚方案互相制约')], ask('codex'), ask('gemini'),
                            ['end_discussion', {'conclusion':'结论是采用角标。'}])
        self.assertTrue(all(r['ok'] for r in results), results)
        self.assertEqual(json.loads(results[0]['result']['text'])['host'], 'cindy')
        self.assertEqual([json.loads(r['result']['text'])['colleague'] for r in results[1:3]],
                         ['codex','gemini'])
        self.codex.assert_not_called()
        self.gemini.assert_not_called()
        self.assertEqual(self.relay.call_count, 4)
        for forwarded in self.relay.call_args_list:
            self.assertEqual(forwarded.kwargs, dict(project=self.project, host='cindy',
                                                    thread='test-session', turn='test-turn'))
        self.assertFalse(list(discuss.STORE.glob('cindy-' + '?' * 64 + '.json')))

    def denied(self):
        result, = self.call(ask('codex', 'B'))
        self.assertFalse(result['ok'])
        self.assertEqual(result['errorCode'], 'DISCUSSION_FAILED')
        self.codex.assert_not_called()
        self.gemini.assert_not_called()
        return result['message']

    def test_disabled_project(self):
        self.assertIn('连接器未安装', self.denied())
        setup_project.configure('install', self.project)
        setup_project.configure('uninstall', setup_project.project_id(self.project))
        self.assertIn('连接器未安装', self.denied())
        self.relay.assert_not_called()

    def test_app_offline_never_uses_legacy_sender(self):
        setup_project.configure('install', self.project)
        self.relay.side_effect = RuntimeError(collaboration_client.UNAVAILABLE)
        self.assertEqual(self.denied(), collaboration_client.UNAVAILABLE)
        self.relay.assert_called_once()

    def test_active_subagent(self):
        setup_project.configure('install', self.project)
        self.db.execute("INSERT INTO subagent_runs VALUES ('test-session',NULL,NULL,NULL,'running')")
        self.assertEqual(self.denied(), cindy_host.NO_HOST)
        self.relay.assert_not_called()
        self.db.execute("UPDATE subagent_runs SET ended_at=1,status='completed'")
        grade,result = self.call(['end_discussion',dict(conclusion='@grade choice|需要比较方案')],ask('codex', 'B'))
        self.assertTrue(grade['ok'],grade)
        self.assertTrue(result['ok'], result)
        self.assertEqual(self.relay.call_count, 2)
        self.codex.assert_not_called()

    def test_non_leads(self):
        setup_project.configure('install', self.project)
        calls = [ask('codex', 'B', role) for role in ('orca_worker','plugin_task','unknown')]
        for result in self.call(*calls):
            self.assertEqual(result['errorCode'], 'NOT_LEAD')
        self.assertFalse((self.mail / 'outgoing.json').exists())
        # Even an apparent 'chat' request must match the real session in the DB.
        self.db.execute("UPDATE sessions SET orca_role='worker'")
        self.assertEqual(self.denied(), cindy_host.NO_HOST)
        self.db.execute("UPDATE sessions SET orca_role=NULL,parent_session_id='parent'")
        self.assertEqual(self.denied(), cindy_host.NO_HOST)
        self.relay.assert_not_called()


if __name__ == '__main__':
    unittest.main()
