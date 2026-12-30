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
  assert.equal(manifest.version,'1.7.1');
  for (const tool of manifest.tools) {
    assert.match(tool.description,/用户明确要求/);
    assert.match(tool.description,/普通对话和任务无需调用/);
    assert.doesNotMatch(tool.description,/简单任务也要报|每轮先|每轮任务/);
  }
  const [status,invite,end]=manifest.tools;
  assert.deepEqual(Object.keys(status.parameters.properties),['features','reason']);
  assert.equal(status.parameters.properties.features.maxLength,96);
  assert.equal(status.parameters.properties.reason.maxLength,120);
  assert.match(invite.description,/discussion_status.*inviteCount.*availableProviders/);
  for(const keyword of ['@grade','@inbox','@handoff'])assert(end.description.includes(keyword));
  const invitation=invite.description;
  assert(invitation.includes('需要确认时由 App 在本次调用中请求确认。不要重复提交同一问题，失败不重试。'));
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
  const marker = 'studio-listener.json', epoch = 'c'.repeat(32);
  const online = (at = clock/1000) => save(marker,{version:1, epoch, at});
  let waits = 0, listenerReads = 0, onWait, beforeWrite;
  const cindy = {
    onHostMessage(handler) { assert(!dispatch); dispatch = handler; },
    send(data) { results.push(JSON.parse(JSON.stringify(data))); },
    async fs({ op,root,path,content }) {
      if (root !== 'data' || !['read','write'].includes(op)) bad.push(op);
      if (path === marker) {
        assert.equal(op,'read');
        ++listenerReads;
      }
      if (op === 'read' && path === 'outgoing.json') beforeWrite?.();
      if (op === 'read') return disk.has(path) ? {ok:true,content:disk.get(path)}
        : {ok:false,errorCode:'NOT_FOUND'};
      if (path === 'outgoing.json' && content !== '{}') {
        if (reply === 'denied') throw new Error('private host failure');
        const request = JSON.parse(content);
        requests.push(request);
        if (reply !== 'timeout' && reply !== 'deferred') {
          save('incoming.json',{id:request.id, text:'本机答复', error:reply==='error'});
        }
      }
      disk.set(path,content);
      return {ok:true};
    }
  };
  vm.runInNewContext(script,{ cindy, crypto:webcrypto, Date:{now:()=>clock}, setInterval:()=>{},
    setTimeout(fn,ms) {
      ++waits;
      clock += reply === 'timeout' ? 115000 : ms;
      onWait?.();
      setImmediate(fn);
    }
  });
  await flush();
  assert.equal(receive('heartbeat.json').initiator,true);
  assert.equal(receive('heartbeat.json').listenerRequired,true);
  await dispatch({type:'event',name:'did-turn-start',ts:clock,data:{sessionId:local.session_id}});
  await flush();
  assert.equal(listenerReads,0,'Idle heartbeat and turn notifications must never poll the Studio listener');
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
  for (const [tool,args] of [['discussion_status',{}],['ask_colleague',proposal],
                             ['end_discussion',{conclusion:'@inbox'}]]) {
    assert.equal((await call(tool,args)).errorCode,'UNAVAILABLE');
  }
  const fresh = {version:1, epoch, at:clock/1000};
  for(const bad of [{at:fresh.at-6},{at:fresh.at+1.01},{at:String(fresh.at)},
                    {version:2},{epoch:'C'.repeat(32)},{epoch:'c'.repeat(31)},{extra:true}]) {
    save(marker,{...fresh,...bad});
    assert.equal((await call('discussion_status',{})).errorCode,'UNAVAILABLE');
  }
  disk.set(marker,'not-json');
  const malformed=await call('ask_colleague',proposal);
  assert.equal(malformed.errorCode,'UNAVAILABLE');
  assert.match(malformed.message,/本次未提交/);
  online();
  beforeWrite=()=>disk.delete(marker);
  assert.equal((await call('ask_colleague',proposal)).errorCode,'UNAVAILABLE');
  beforeWrite=undefined;
  assert.equal(waits,0,'Offline requests must return without starting a timer');
  assert.equal(disk.has('outgoing.json'),false);
  online(fresh.at+1); // Clock skew at the inclusive lower bound is valid.
  save('meeting-tasks.json',{version:1,tasks:[{id:local.session_id,at:clock/1000}]});
  assert.equal((await call('ask_colleague',proposal)).errorCode,'NOT_LEAD');
  disk.delete('meeting-tasks.json');
  for (const invalid of [{mode:'A'},{mode:undefined},{provider:'cindy'},{topic:' '},
    {topic:'x'.repeat(81)},{question:'x'.repeat(1601)},{question:'敏感 /Users/example/key'},
    {question:'secret=abcd'}]) {
    const r = await call('ask_colleague',{...proposal,...invalid});
    assert.equal(r.errorCode,'INVALID_ARGUMENT');
  }
  await dispatch({type:'event',name:'did-turn-start',ts:clock,data:{sessionId:local.session_id}});
  await flush();
  for(const args of [{features:'choice'},{reason:'有取舍'},{features:'',reason:'有取舍'},
    {features:'none',reason:'secret=abcd'},{features:'a'.repeat(97),reason:'测试'},
    {features:'choice',reason:'x'.repeat(121)}]){
    assert.equal((await call('discussion_status',args)).errorCode,'INVALID_ARGUMENT');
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
  assert.deepEqual(job,{id:job.id,listenerEpoch:epoch,session:local.session_id,project:local.workdir,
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
  const assessment={features:'choice,verify',reason:'两个方案各有利弊，缺少实测'};
  assert.equal((await call('discussion_status',{...assessment,thread:'private'})).ok,true);
  assert.deepEqual(requests.at(-1).args,assessment);
  for(const conclusion of ['@grade choice|两个方案各有利弊','@inbox','@handoff '+'a'.repeat(32)]){
    assert.equal((await call('end_discussion',{conclusion})).ok,true);
    assert.deepEqual(requests.at(-1).args,{conclusion});
  }
  assert.equal((await call('end_discussion',{conclusion:'采用第二个提议。'})).ok,true);
  assert.deepEqual(requests.at(-1).args,{conclusion:'采用第二个提议。'});
  for(const change of [()=>disk.delete(marker), ()=>online(clock/1000-6),
                        ()=>save(marker,{version:1,epoch:'d'.repeat(32),at:clock/1000})]){
    online();
    const started=clock;
    onWait=change;
    // The fake host already wrote a reply. A retired epoch cannot deliver it.
    assert.equal((await call('ask_colleague',{...proposal,listenerEpoch:'fake'})).errorCode,'UNAVAILABLE');
    assert.equal(clock-started,400);
    assert.equal(requests.at(-1).listenerEpoch,epoch);
    assert.deepEqual(receive('outgoing.json'),{});
    assert.deepEqual(receive('incoming.json'),{});
  }
  // A silent listener expires after six seconds, well before the invitation deadline.
  reply='deferred';
  onWait=undefined;
  online();
  const silent=clock;
  assert.equal((await call('ask_colleague',proposal)).errorCode,'UNAVAILABLE');
  assert.equal(clock-silent,6000);
  // A live Studio keeps the same epoch while the user reviews a long question.
  online();
  const start=clock;
  onWait=()=>{
    if ((clock-start)%2000===0) online();
    if (clock-start>=8000) save('incoming.json',{id:requests.at(-1).id,text:'等待后的回复',error:false});
  };
  assert.deepEqual((await call('ask_colleague',proposal)).result,{text:'等待后的回复'});
  assert.equal(clock-start,8000);
  onWait=undefined;
  reply='ok';
  online();
  const foreign = {id:job.id,expires:clock/1000+100};
  save('outgoing.json',foreign);
  assert.equal((await call('ask_colleague',proposal)).errorCode,'BUSY');
  assert.deepEqual(receive('outgoing.json'),foreign);
  // A joint Cindy and Studio restart can leave an unexpired request behind.
  // A new listener will never take the previous listener's request.
  save('outgoing.json',{...job,expires:clock/1000+100});
  assert.equal((await call('discussion_status',{})).errorCode,'BUSY');
  const nextEpoch='d'.repeat(32);
  save(marker,{version:1,epoch:nextEpoch,at:clock/1000});
  const sent=requests.length;
  beforeWrite=()=>online();
  assert.equal((await call('discussion_status',{})).errorCode,'UNAVAILABLE');
  assert.equal(receive('outgoing.json').id,job.id);
  assert.equal(requests.length,sent);
  beforeWrite=undefined;
  save(marker,{version:1,epoch:nextEpoch,at:clock/1000});
  assert.equal((await call('discussion_status',{})).ok,true,'A retired listener cannot keep the mailbox busy');
  assert.equal(requests.length,sent+1);
  assert.equal(requests.at(-1).listenerEpoch,nextEpoch);
  assert.equal(requests.at(-1).name,'discussion_status');
  assert.deepEqual(receive('outgoing.json'),{});
  disk.delete('outgoing.json');
  reply = 'error';
  assert.equal((await call('ask_colleague',proposal)).errorCode,'DISCUSSION_FAILED');
  reply = 'denied';
  const uncertain=await call('ask_colleague',proposal);
  assert.equal(uncertain.errorCode,'UNAVAILABLE');
  assert.doesNotMatch(uncertain.message,/本次未提交/);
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
