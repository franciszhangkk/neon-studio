"""Run the built .cindy and real worker against a simulated public API and a temporary store."""
import json
from pathlib import Path
import subprocess
import sys
import time
import unittest
from unittest.mock import patch
import uuid

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'Discussion'))
import cindy_dispatch as worker
import discuss
import project_registry
import setup_project
from test_cindy_receipt import CindyFixture


HOST = r"""
const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const [pkg,project,mode]=process.argv.slice(1);
const code=require('child_process').execFileSync('/usr/bin/unzip',['-p',pkg,'main.js'],{encoding:'utf8'});
let notify,prepared=false;
const load=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const save=(f,v)=>{fs.writeFileSync(f+'.new',v);fs.renameSync(f+'.new',f)};
const cindy={
  onHostMessage(fn){notify=fn},
  async fs({op,path,root,content}){
    assert.equal(root,'data');assert.match(path,/^[a-z-]+\.json$/);
    if(op==='read')return fs.existsSync(path)?{ok:true,content:fs.readFileSync(path,'utf8')}:{ok:false,errorCode:'NOT_FOUND'};
    assert.equal(op,'write');
    if(mode==='no-summary'&&path==='heartbeat.json'){
      const value=JSON.parse(content);delete value.summarySupplement;content=JSON.stringify(value)
    }
    save(path,content);return {ok:true}
  },
  tasks:{capabilities:()=>({createPermissionMode:mode!=='old'})},
  targets:{
    list(){throw Error('unexpected target enumeration')},
    async resolve(params){
      const job=load('dispatch.json');
      if(job.phase==='prepare'){assert(!job.text);prepared=true}
      const target=params.target||{kind:'task',id:params.session};
      if(mode==='denied')throw Object.assign(Error('private error'),{code:'PERMISSION_DENIED'});
      if(mode==='busy'&&job.phase==='send')notify({type:'event',name:'did-turn-start',data:{sessionId:params.session}});
      return {...target,detail:mode==='moved'?'/different':project};
    },
    async send(input){
      assert(prepared);assert.equal(load('dispatch.json').phase,'send');
      fs.appendFileSync('sent',JSON.stringify(input)+'\n');
      if(mode==='lost')throw Error('private host failure');
      return {taskId:mode==='wrong'?'other':'task-abc',accepted:true,delivery:'queue'};
    }
  }
};
vm.runInNewContext(code,{cindy,crypto:require('crypto').webcrypto,setTimeout,
  setInterval:(fn,ms)=>setInterval(fn,ms===2000?20:500)});
"""


class CindyDispatch(CindyFixture):
    def setUp(self):
        super().setUp()
        self.rid = str(uuid.uuid4())
        self.req = dict(op='startCindy', source='cindy', studio=setup_project.project_id(self.project)[:24],
                        requestId=self.rid, target='', expected='', text=self.text,
                        cindyOwner=self.plugin.parent.parent.name)
        self.req['from'] = str(uuid.uuid4())
        self.receipts = []
        for p in (patch.object(setup_project, 'ROOT', self.home/'registration'),
                  patch.object(project_registry, 'ROOT', self.home/'Projects'),
                  patch.object(worker.handoffs,'dispatch',return_value={'items':[]})):
            p.start()
            self.addCleanup(p.stop)
        setup_project.configure('install', self.project)
        project_registry.configure(self.project, manual_allowed=True, expected_revision=0)

    def start_host(self, mode='ok'):
        host = subprocess.Popen(['node', '-e', HOST, HERE/'NeonStudio.cindy',self.project,mode], cwd=self.plugin)
        self.addCleanup(host.wait, 3)
        self.addCleanup(host.terminate)
        for _ in range(100):
            self.assertIsNone(host.poll())
            if discuss.read(self.plugin/'heartbeat.json').get('dispatch'):
                return
            time.sleep(.02)
        self.fail('missing target capability')

    def resume(self):
        self.prepare()
        self.req.update(target='cindy:'+self.session, expected='prev')

    def run_job(self):
        # The host writes its fake session only after it receives the SDK input.
        observe = worker.cindy_receipt.observe
        def host_progress(folder,session,previous,project,text,since):
            self.assertEqual(session, self.session)
            if not self.receipts:
                self.start = int(time.time()*1000)-10950
                if not previous:
                    self.session_fields(source='plugin',created_at=int(since*1000)+1)
                self.user(content=text)
                self.respond()
            return observe(folder,session,previous,project,text,since)
        with patch.object(worker.cindy_receipt,'observe',side_effect=host_progress):
            worker.dispatch(self.req,self.receipts.append)

    def check(self, kind):
        self.assertEqual([r['state'] for r in self.receipts],['started','finished'])
        self.assertTrue(all(r['turnId']=='next' and r['threadId']=='cindy:'+self.session for r in self.receipts))
        self.assertNotIn(self.text,json.dumps(self.receipts,ensure_ascii=False))
        self.assertEqual(discuss.read(self.plugin/'dispatch.json'),{})
        sent,=(self.plugin/'sent').read_text().splitlines()
        claim=json.loads(sent)
        self.assertEqual(claim['target'],dict(kind=kind,id=str(self.project) if kind=='project' else self.session))
        self.assertEqual(claim['requestKey'],'neon-dispatch-'+uuid.UUID(self.rid).hex)
        self.assertEqual(claim['text'],self.text)
        self.assertEqual(claim['delivery'],'queue')
        self.assertNotIn('route',claim)
        if kind=='project':
            self.assertEqual(claim['permissionMode'],'ask')
        else:
            self.assertNotIn('permissionMode',claim)
        self.assertFalse((self.plugin/'meeting-tasks.json').exists())

    def test_create(self):
        self.start_host()
        self.run_job()
        self.check('project')
        with self.assertRaises(worker.Refused):
            self.run_job()
        self.check('project')

    def test_continue(self):
        self.start_host()
        self.resume()
        self.run_job()
        self.check('task')

    def test_summary_accepts_source_ack_without_creating_a_task(self):
        self.start_host()
        self.resume()
        self.text = worker.handoff_summary.prompt()+worker.handoff_summary.SUPPLEMENT_HEADER+json.dumps(
            dict(task='请保留当前任务要求',materials='reference material\n'*2000),ensure_ascii=False)
        self.assertGreater(len(self.text.encode()),12000)
        self.req.update(purpose='handoffSummary', text=self.text)
        self.req['from'] = self.req['target']
        self.run_job()
        self.check('task')

    def test_legacy_plugin_refuses_summary_before_prepare(self):
        self.start_host('no-summary')
        self.resume()
        self.req.update(purpose='handoffSummary',text=worker.handoff_summary.prompt())
        self.req['from'] = self.req['target']
        with self.assertRaisesRegex(worker.Refused, '1.5.1.*整理补充材料'):
            self.run_job()
        self.assertFalse((self.plugin/'dispatch.json').exists())
        self.assertFalse((self.plugin/'sent').exists())
        self.assertEqual(self.receipts,[])

    def test_legacy_plugin_still_accepts_ordinary_dispatch(self):
        self.start_host('no-summary')
        self.run_job()
        self.check('project')

    def test_reject_changed_turn_before_commit(self):
        self.start_host()
        self.resume()
        reply=worker.wait_reply
        def race(*args):
            result=reply(*args)
            self.user()
            return result
        with patch.object(worker,'wait_reply',side_effect=race), self.assertRaises(worker.Refused):
            self.run_job()
        self.assertFalse((self.plugin/'sent').exists())
        self.assertEqual(discuss.read(self.plugin/'dispatch.json'),{})

    def test_request_validation(self):
        for change in [dict(target='codex:id'),dict(expected='1'),dict(source='codex'),
                       dict(text='仅分享资料'),dict(text='接手任务\n  '),dict(op='startDeepSeek'),
                       dict(cindyOwner='invalid'),dict(target='cindy:abc',expected='abc')]:
            with self.assertRaises(worker.Refused):
                worker.validate(dict(self.req, **change))

    def test_legacy_or_switched_account(self):
        for owner,ready in [(self.req['cindyOwner'], False),('a'*20, True)]:
            discuss.write(self.plugin/'heartbeat.json',dict(version=1,dispatch=ready,at=time.time(),
                                                          mode='models',unified=True))
            with self.assertRaises(worker.Refused):
                worker.connection(owner)
        self.assertFalse((self.plugin/'dispatch.json').exists())

    def rejection(self,mode):
        self.start_host(mode)
        if mode=='busy':
            self.resume()
        with self.assertRaises(worker.Refused):
            self.run_job()
        self.assertEqual(self.receipts,[])
        self.assertFalse((self.plugin/'sent').exists())
        self.assertEqual(discuss.read(self.plugin/'dispatch.json'),{})

    def test_permission_denial(self):
        self.rejection('denied')

    def test_changed_project(self):
        self.rejection('moved')

    def test_incompatible_host(self):
        self.rejection('old')

    def test_race_at_send(self):
        self.rejection('busy')

    def test_lost_ack(self):
        self.start_host('lost')
        self.run_job()
        self.assertEqual(self.receipts,[dict(state='unknown',error=worker.UNKNOWN)])
        self.assertEqual(len((self.plugin/'sent').read_text().splitlines()),1)

    def test_wrong_task_ack(self):
        self.start_host('wrong')
        self.resume()
        self.run_job()
        self.assertEqual(self.receipts,[dict(state='unknown',error=worker.UNKNOWN)])


if __name__ == '__main__':
    unittest.main()
