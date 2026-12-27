'use strict';
// Run the packaged JS in a VM. Files, catalogues, approvals and tasks are all fake.
const {strict: assert} = require('node:assert');
const path = require('node:path'), vm = require('node:vm');
const {webcrypto} = require('node:crypto');
const source = require('node:child_process').execFileSync('/usr/bin/unzip',
  ['-p',path.join(__dirname,'../../CindyBridge/NeonStudio.cindy'),'main.js'],{encoding:'utf8'});
const files = new Map(), unexpected = [], creates = [], sends = [], cancellations = [], picks = [];
const allowed = new Set(['claimed','request','response','heartbeat','meeting-tasks','status',
  'model-request','model-response','model-preference','model-claim','meeting-routes'].map(n=>n+'.json'));
const read = name => files.has(name) && JSON.parse(files.get(name));
const write = (name, value) => files.set(name, JSON.stringify(value));
const heartbeat = () => read('heartbeat.json');
let tick, publish, event, now = 1800000000, index = 0, mode = '', picked, accepted, deadlines = 0;
const id = () => (++index).toString(16).padStart(32,'0');
const share = 'share:example';
const opus = { id:'claude-opus-5-5', name:'Opus 5.5', agent:'claude-code', providerName:'Provider',
  providerId:'test-ug', efforts:['low','medium'], defaultEffort:'low' };
const route = { agentKind:'cc', model:opus.id, providerId:opus.providerId, agentDeviceId:share,
  fastMode:false, effort:'medium' };
const local = { ...opus, id:'model-a', name:'本地模型', agent:'codex', providerId:'test-local',
  supportsUltrafastMode:true, supportsFastMode:true, effortDisplayNames:{medium:'标准'} };
const localRoute = {agentKind:'codex', model:local.id, providerId:local.providerId, fastMode:false, effort:'medium'};
const hidden = {...local, id:'hidden', name:'隐藏模型', agent:'pi', visible:false, efforts:[],defaultEffort:null};
const acp = {...hidden, id:'default', name:'自带引擎', agent:'acp',providerId:'acp-plugin:example',visible:true};
const location = { name:'Claude-UG · chengfei', agentDeviceId:share };
const twin = {name:'同名电脑', agentDeviceId:'device-A'};
const locations = [location,{name:'Claude-UG · chengfei2',agentDeviceId:'share:someone'},
  twin,{...twin,agentDeviceId:'device-B'}];
const json = data => ({ok:data.ok,json:async()=>data});
async function fetch(url) {
  if (url === '/agent-models') {
    let sources = locations.slice();
    if (mode === 'unavailable') sources.shift();
    if (mode === 'ambiguous') sources.push({...location,agentDeviceId:'share:another'});
    if (['offline','hung'].includes(mode)) sources.push({name:'不在线',agentDeviceId:'offline'});
    return json({ok:true, models:[local,hidden,acp,opus],locations:sources,supportsRemoteRoutes:true});
  }
  const prefix = '/agent-models?agent_device_id=';
  const device = decodeURIComponent(url.slice(prefix.length));
  if (!url.startsWith(prefix) || ![...locations.map(l=>l.agentDeviceId),'offline','share:another'].includes(device))
    unexpected.push(url);
  if (device === 'offline') return mode==='hung' ? new Promise(()=>{}) : json({ok:false,errorCode:'NOT_AVAILABLE'});
  return json({ok:true,agentDeviceId:mode==='mismatch'?'other':device,
    models:[mode==='alias'?{...opus,id:'opus'}:opus]});
}
const cindy = {
  onHostMessage(fn) { event=fn; },
  async fs({ op, root, path, content }) {
    if (root!=='data' || !allowed.has(path) || !['read','write'].includes(op)) unexpected.push(path);
    if (op==='read') return files.has(path)?{ok:true,content:files.get(path)}:{ok:false,errorCode:'NOT_FOUND'};
    files.set(path,content);
    return {ok:true};
  },
  async pickModel(opts) {
    picks.push({...opts,initial:opts.initial && {...opts.initial}});
    return picked ? {ok:true,route:picked} : {ok:false,errorCode:'CANCELLED'};
  },
  tasks: {
    async capabilities() { return {remoteRoutes:mode!=='old',hiddenTasks:mode!=='no-background',operations:Object.keys(this)}; },
    async setHidden(args) {
      if (args.hidden !== false || !/^t[0-9]+$/.test(args.taskId)) unexpected.push('setHidden');
    },
    async create(args) {
      creates.push({...args.route});
      if (!args.isolatedWorkspace || args.permissionMode!=='ask' || args.hidden!==true
          || args.requestKey!=='create-'+read('request.json').id) unexpected.push('create');
      accepted = args.route.modelGroup ? localRoute : {...args.route};
      if (mode==='withdrawn') files.delete('request.json');
      return {taskId:'t'+creates.length, revision:12, permissionMode:'ask', hidden:true,
        resolvedConfig:mode==='wrong'?{...accepted,agentDeviceId:'other'}:accepted};
    },
    async send(args) {
      sends.push(args.taskId);
      if (args.expectedRevision!==12 || read('meeting-tasks.json').tasks.at(-1).id!==args.taskId
          || args.requestKey!=='send-'+read('request.json').id
          || !read('claimed.json').ids.includes(read('request.json').id)
          || args.text!=='公开问题') unexpected.push('send');
      if (mode==='ok') {
        event({type:'event',name:'did-approval-start',ts:now*1000,
          data:{sessionId:'example',requestId:'opaque',text:'private message'}});
        if (read('status.json').sessions[0].approvals!==1) unexpected.push('approval');
        event({type:'event',name:'did-approval-end',ts:now*1000+1,
          data:{sessionId:'example',requestId:'opaque'}});
      }
      if (mode==='lost') throw Error('sensitive host error');
      return {runId:'r1',acceptedConfig:mode==='moved'?{...accepted,model:'other'}:accepted,status:'running'};
    },
    async getRun({runId}) {
      if (mode==='late') now+=95;
      if (mode==='lost-status') throw Object.assign(Error('sensitive error'),{code:'PERMISSION_DENIED'});
      return {runId,status:mode==='late'?'reconciling':'completed',acceptedConfig:accepted,outputMessageId:'final'};
    },
    async readMessages({after}) {
      if (!after) return {items:[{role:'assistant',id:'not-final',content:'草稿'}],nextCursor:'p2'};
      return {items:[{role:'assistant',id:'final',content:[{type:'thinking',text:'hidden'},
        {type:'text',text:'仅最终文字'}]},{role:'assistant',id:'other',content:'其他发言'}]};
    },
    async cancel({runId}) {cancellations.push(runId);}
  }
};
async function boot(scenario='') {
  mode=scenario;
  vm.runInNewContext(source, {cindy,fetch,crypto:webcrypto,Date:{now:()=>now*1000},
    setInterval(fn,ms){if(ms===2000) tick=fn; else if(ms===15000) publish=fn; else unexpected.push(ms);},
    setTimeout:(fn,ms)=>setImmediate(()=>{if(ms===8000) deadlines++; fn();}),clearTimeout:clearImmediate});
  await new Promise(done=>setImmediate(done));
  await tick();
}
async function ask(scenario='',fields={}) {
  mode=scenario;
  files.delete('response.json');
  write('request.json',{id:id(),prompt:'公开问题',expires:now+90,selection:heartbeat().selection,
    meeting:id(),followup:false,...fields});
  await tick();
  return read('response.json');
}
async function control(op,fields={},scenario='') {
  mode=scenario;
  const req={id:id(),expires:now+120,op,...fields};
  files.delete('model-response.json');
  write('model-request.json',req);
  await tick();
  const result=read('model-response.json');
  assert.equal(result.id,req.id,op);
  return result;
}
async function choose(row,effort='') {
  const reply=await control('choose',{key:row.key,effort});
  assert.equal(reply.saved,true);
  assert.equal(heartbeat().model,row.id);
  assert.match(heartbeat().selection,/^[a-f0-9]{32}$/);
}
// Fail if a missing catalogue deadline leaves only an unresolved promise.
process.exitCode=1;
(async () => {
  // Fresh and ambiguous sources must not authorize a default model.
  await boot();
  assert.equal(heartbeat().route,'SELECTION');
  const legacy={version:1,at:now,mode:'opus',unified:true,route:'ready'};
  write('heartbeat.json',legacy);
  await boot('ambiguous');
  assert.equal(heartbeat().route,'SHARE');
  write('heartbeat.json',legacy);
  await boot();
  const original=heartbeat();
  assert.equal(original.mode,'models');
  assert.equal(original.unified,true);
  assert.equal(original.route,'ready');
  assert.equal(original.model,opus.id);
  assert.equal(original.label,opus.name);
  assert.deepEqual(read('model-preference.json').route,route);
  await publish();
  assert.deepEqual(read('status.json').sessions,[]);
  assert.equal(original.connectorVersion,2);
  assert.equal(original.guestNativeRequired,true);
  // A valid legacy request is inert both while the plugin stays loaded and
  // after a restart. No model source, quota or task permission can revive it.
  for (const scenario of ['', 'ok', 'unavailable', 'old', 'no-background', 'lost']) {
    assert.equal(await ask(scenario),false);
    await boot();
    assert.equal(read('response.json'),false);
  }
  assert.equal(creates.length,0);
  assert.equal(sends.length,0);
  assert.equal(read('claimed.json'),false);
  event({type:'event',name:'did-approval-start',ts:now*1000,
    data:{sessionId:'example',requestId:'opaque',text:'private message'}});
  event({type:'event',name:'did-approval-end',ts:now*1000+1,
    data:{sessionId:'example',requestId:'opaque'}});
  await publish();
  assert.equal(read('status.json').sessions[0].approvals,0);
  assert.doesNotMatch(files.get('status.json'),/opaque|private message|公开问题/);

  const partial=await control('list',{},'offline');
  assert.equal(partial.partial,true);
  assert.equal(deadlines,0);
  const list=await control('list',{},'hung');
  assert.equal(deadlines,1);
  assert.equal(list.partial,true);
  assert.equal(list.native,true);
  assert.equal(list.models.length,8);
  assert.equal(new Set(list.models.map(m=>m.key)).size,8);
  assert.doesNotMatch(JSON.stringify(list),/share:example|device-A|test-local|acp-plugin:/);
  assert.equal(list.models.find(m=>m.key===list.activeKey).source,'分享 · '+location.name);
  assert.equal(list.activeEffort,'medium');
  const row=id=>list.models.find(m=>m.id===id);
  assert.equal(row(hidden.id).visible,false);
  assert.deepEqual(row(local.id).efforts[1],{id:'medium',name:'标准'});
  assert.equal((await control('choose',{key:id(),effort:''})).error,'SELECTION');
  assert.equal((await control('choose',{key:partial.models[0].key,effort:''})).error,'SELECTION');
  assert.equal((await control('choose',{key:row(local.id).key,effort:'unknown'})).error,'SELECTION');
  assert.equal(heartbeat().selection,original.selection);
  await choose(row(local.id),'medium');
  assert.deepEqual(read('model-preference.json').route,localRoute);
  await choose(row(hidden.id));
  assert.equal(read('model-preference.json').route.agentKind,'pi');
  await choose(row(acp.id));
  assert.equal(read('model-preference.json').route.agentKind,'acp');
  const twins=list.models.filter(m=>m.source.includes('同名电脑'));
  const destinations=[];
  for (const option of twins) {
    await choose(option);
    destinations.push(read('model-preference.json').route.agentDeviceId);
  }
  assert.deepEqual(destinations.sort(),['device-A','device-B']);
  await choose(list.models.find(m=>m.key===list.activeKey),'medium');
  assert.deepEqual(read('model-preference.json').route,route);
  picked={...route,modelGroup:'smart-test'};
  assert.equal((await control('pick')).saved,true);
  assert.deepEqual(picks[0],{allowRemote:true,initial:route});
  assert.deepEqual(read('model-preference.json').route,picked);
  picked={...localRoute,fastMode:'ultrafast'};
  assert.equal((await control('pick')).saved,true);
  assert.deepEqual(read('model-preference.json').route,picked);
  const current=heartbeat().selection;
  picked=null;
  assert.equal((await control('pick')).error,'CANCELLED');
  assert.equal(heartbeat().selection,current);
  await boot();
  assert.equal(picks.length,3);
  assert.equal(heartbeat().selection,current);
  assert.equal(await ask(),false);
  assert.equal(creates.length,0);
  assert.equal(sends.length,0);
  assert.deepEqual(cancellations,[]);
  assert.deepEqual(unexpected,[]);
  console.log('PASS Cindy model catalogue, migration, selection, approvals and inert legacy requests after restart');
  process.exitCode=0;
})().catch(e=>{console.error(e);});
