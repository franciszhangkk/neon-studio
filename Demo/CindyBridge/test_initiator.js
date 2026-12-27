'use strict';
// Exercise the actual packaged script, with fake host metadata and a local in-memory service.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { webcrypto } = require('node:crypto');
const path = require('node:path');
const vm = require('node:vm');

module.exports = async function testInitiator() {
  const manifest=JSON.parse(execFileSync('/usr/bin/unzip',
    ['-p',path.join(__dirname,'NeonStudio.cindy'),'ghost.json'],{encoding:'utf8'}));
  const invitation=manifest.tools.find(tool=>tool.name==='ask_colleague').description;
  assert(invitation.includes('需要确认时由 App 在本次调用中请求确认；不要重复提交同一问题；失败不重试。'));
  assert.doesNotMatch(invitation,/confirmed=true|sent=false|正式发出首问/);
  const script = execFileSync('/usr/bin/unzip',
    ['-p',path.join(__dirname,'NeonStudio.cindy'),'main.js'],{encoding:'utf8'});
  const disk = new Map(), requests = [], results = [], bad = [];
  const receive = name => disk.has(name) ? JSON.parse(disk.get(name)) : undefined;
  const save = (name,value) => disk.set(name,JSON.stringify(value));
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const local = { session_id:'main-1', workdir:'/路径/测试 项目', workdir_is_local:true,
    workspace_kind:'project', task_kind:'chat' };
  const proposal = { mode:'B', provider:'codex', topic:'布局', question:'如何避免视觉干扰？' };
  let dispatch, clock = 18e11, reply = 'ok', calls = 0;
  const cindy = {
    onHostMessage(handler) { assert(!dispatch); dispatch = handler; },
    send(data) { results.push(JSON.parse(JSON.stringify(data))); },
    async fs({ op,root,path,content }) {
      if (root !== 'data' || !['read','write'].includes(op)) bad.push(op);
      if (op === 'read') return disk.has(path) ? {ok:true,content:disk.get(path)}
        : {ok:false,errorCode:'NOT_FOUND'};
      if (path === 'outgoing.json' && content !== '{}') {
        if (reply === 'denied') throw new Error('private host failure');
        const request = JSON.parse(content);
        requests.push(request);
        if (reply !== 'timeout') {
          save('incoming.json',{id:request.id, text:'本机答复', error:reply==='error'});
        }
      }
      disk.set(path,content);
      return {ok:true};
    }
  };
  vm.runInNewContext(script,{ cindy, crypto:webcrypto, Date:{now:()=>clock}, setInterval:()=>{},
    setTimeout(fn,ms) { clock += reply === 'timeout' ? 115000 : ms; setImmediate(fn); }
  });
  await flush();
  assert.equal(receive('heartbeat.json').initiator,true);
  const call = async (tool,args,ctx = local) => {
    const callId = 'private-call-'+ (++calls);
    await dispatch({type:'tool-call',callId,tool,args:{...args,session_context:ctx}});
    const result = results.find(r=>r.callId===callId);
    assert.equal(result?.type,'tool-result');
    return result;
  };
  await dispatch({type:'tool-call',tool:'ask_colleague',args:{...proposal,session_context:local}});
  assert.equal(results.length,0);
  for (const invalid of [null,{task_kind:'orca_worker'},{task_kind:'plugin_task'},
    {task_kind:'scheduler'},{task_kind:undefined},{workspace_kind:'dialogue'},{workspace_kind:undefined},
    {workdir_is_local:false},{workdir:'../elsewhere'},{session_id:'../x'},{archived:true},{hidden:true}]) {
    const r = await call('ask_colleague',proposal,invalid && {...local,...invalid});
    assert.equal(r.errorCode,'NOT_LEAD');
  }
  save('meeting-tasks.json',{version:1,tasks:[{id:local.session_id,at:clock/1000}]});
  assert.equal((await call('ask_colleague',proposal)).errorCode,'NOT_LEAD');
  disk.delete('meeting-tasks.json');
  for (const invalid of [{mode:'A'},{mode:undefined},{provider:'cindy'},{topic:' '},
    {topic:'x'.repeat(81)},{question:'x'.repeat(1601)},{question:'敏感 /Users/example/key'},
    {question:'secret=abcd'}]) {
    const r = await call('ask_colleague',{...proposal,...invalid});
    assert.equal(r.errorCode,'INVALID_ARGUMENT');
  }
  assert.equal(requests.length,0);
  assert.equal((await call('discussion_status',{})).ok,true);
  assert.deepEqual(requests[0].args,{});
  assert.equal(requests[0].expires,18e8+12);
  const when = clock/1000;
  const first = call('ask_colleague',{...proposal,session:'private',project:'private',thread:'private'});
  assert.equal((await call('ask_colleague',proposal)).errorCode,'BUSY');
  dispatch({type:'event',name:'did-approval-start',ts:clock,data:{sessionId:local.session_id,requestId:'private'}});
  assert.equal(receive('status.json').sessions[0].approvals,1);
  assert.deepEqual((await first).result,{text:'本机答复'});
  assert.equal(requests.length,2);
  const job = requests[1];
  assert.match(job.id,/^[a-f0-9]{32}$/);
  assert.deepEqual(job,{id:job.id,session:local.session_id,project:local.workdir,
    kind:'chat',name:'ask_colleague',expires:when+110,args:proposal});
  assert(!JSON.stringify(requests).includes('private'));
  assert.deepEqual(receive('outgoing.json'),{});
  assert.deepEqual(receive('incoming.json'),{});
  for (const provider of ['gemini','codex']) {
    assert.equal((await call('ask_colleague',{...proposal,mode:'C',provider},
      {...local,task_kind:'orca_lead'})).ok,true);
    assert.equal(requests.at(-1).kind,'orca_lead');
    assert.equal(requests.at(-1).args.provider,provider);
  }
  assert.equal((await call('end_discussion',{conclusion:'采用第二个提议。'})).ok,true);
  assert.deepEqual(requests.at(-1).args,{conclusion:'采用第二个提议。'});
  const foreign = {id:job.id,expires:clock/1000+100};
  save('outgoing.json',foreign);
  assert.equal((await call('ask_colleague',proposal)).errorCode,'BUSY');
  assert.deepEqual(receive('outgoing.json'),foreign);
  disk.delete('outgoing.json');
  reply = 'error';
  assert.equal((await call('ask_colleague',proposal)).errorCode,'DISCUSSION_FAILED');
  reply = 'denied';
  assert.equal((await call('ask_colleague',proposal)).errorCode,'UNAVAILABLE');
  assert(!JSON.stringify(results).includes('private host failure'));
  const stale = {id:job.id,text:'过期意见',error:false};
  save('incoming.json',stale);
  reply = 'timeout';
  assert.equal((await call('ask_colleague',proposal)).errorCode,'TIMEOUT');
  assert.deepEqual(receive('incoming.json'),stale);
  assert.deepEqual(receive('outgoing.json'),{});
  assert.equal(new Set(requests.map(j=>j.id)).size,requests.length);
  assert.equal(calls,results.length);
  assert.deepEqual(bad,[]);
  console.log('PASS Cindy startup tools, host context, guest exclusions, concurrent approvals, B/C calls, expiry and isolation');
};
