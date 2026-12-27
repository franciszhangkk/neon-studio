const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/../../CindyBridge/plugin/native-admission.js','utf8');
const copy=value=>JSON.parse(JSON.stringify(value));
function fixture(options={}) {
  let clock=1800000000;
  const disk=new Map(),calls=[];
  const bridge={read:async name=>disk.has(name)?copy(disk.get(name)):undefined,
    write:async(name,value)=>disk.set(name,copy(value)),now:()=>clock,scriptSource:'fixed shipped script',
    workingDir:'/private/tmp/test',routeForJob:async()=>({agentKind:'cc',model:'test-model'})};
  const cindy={tasks:{
    capabilities:async()=>({createPermissionMode:true}),
    create:async args=>{
      calls.push(['create',copy(args)]);if(options.createUnknown)throw Error('unknown');
      if(options.closeAfterCreate)disk.delete('native-prepare.json');
      return {taskId:'owned-target'};
    },get:async()=>({permissionMode:options.permission??'ask',status:'active'}),
    readMessages:async()=>({items:options.existingInput?[{id:'prior'}]:[],nextCursor:null}),
    send:()=>{throw Error('MUST NEVER SEND');}},host:{call:async(server,name,args)=>{
      calls.push([name,copy(args)]);
      let data={};
      if(name==='schedule_create')data={id:'owned-schedule'};
      if(name==='schedule_get')data={manual:true,targetSessionId:'owned-target',...(options.automatic?{webhookTrigger:{}}:{})};
      if(name==='schedule_run_now') {
        assert(disk.get('meeting-tasks.json').tasks.some(t=>t.id==='owned-target'));
        assert.equal(disk.get('native-prepared.json').state,'prepared');
        if(options.runUnknown)throw Error('unknown run');
        disk.delete('native-prepare.json');data={runId:'owned-run'};
      }
      return{content:[{type:'text',text:JSON.stringify({ok:true,data})}]};
    }}};
  const native=vm.runInNewContext(source+'\ncreateNativeAdmission(bridge);',{
    bridge,cindy,crypto:{getRandomValues(array){array.fill(1);return array;}},Date,
    setTimeout(callback){clock++;queueMicrotask(callback);}});
  const job={version:1,id:'a'.repeat(32),nonce:'b'.repeat(32),instance:'11111111-2222-3333-4444-555555555555',
    pluginInstance:native.instance,expires:clock+25,socket:'/private/tmp/neon-cindy-'+'b'.repeat(32)+'/admission.sock'};
  return {native,disk,calls,job,prepare(){disk.set('native-prepare.json',copy(job));}};
}
(async()=>{
  const baseline=fixture();baseline.prepare();await baseline.native.tick();assert.equal(baseline.calls.length,0);
  baseline.native.start();await baseline.native.tick();
  assert.equal(baseline.calls.filter(([name])=>name==='create').length,1);
  const create=baseline.calls.find(([name])=>name==='create')[1];assert.equal(create.permissionMode,'ask');assert.equal(create.text,undefined);
  const schedule=baseline.calls.find(([name])=>name==='schedule_create')[1];
  assert.equal(schedule.manual,true);assert.equal(schedule.recurring,false);assert.equal(schedule.prompt,undefined);
  assert.equal(schedule.targetSessionId,'owned-target');assert(schedule.scriptConfig.command.includes('fixed shipped script'));
  assert.equal(baseline.calls.filter(([name])=>name==='schedule_run_now').length,1);
  assert.equal(baseline.calls.at(-1)[0],'schedule_pause');
  baseline.prepare();await baseline.native.tick();assert.equal(baseline.calls.filter(([name])=>name==='create').length,1);
  for(const options of [{createUnknown:true},{closeAfterCreate:true},{permission:'bypassPermissions'},
      {existingInput:true},{automatic:true},{runUnknown:true}]) {
    const f=fixture(options);f.native.start();f.prepare();await f.native.tick();f.prepare();await f.native.tick();
    assert.equal(f.calls.filter(([name])=>name==='create').length,1,'no repeated preparation after failure');
    assert.equal(f.calls.filter(([name])=>name==='schedule_run_now').length,options.runUnknown?1:0);
  }
  for(const fields of [{prompt:'must never enter this protocol'},{pluginInstance:'c'.repeat(32)},
      {socket:'/private/tmp/other.sock'},{expires:0}]) {
    const f=fixture();f.native.start();f.disk.set('native-prepare.json',{...f.job,...fields});await f.native.tick();
    assert.equal(f.calls.length,0,'invalid or stale preparation cannot create anything');
  }
  console.log('PASS native preparation: no prompts, durable consumption, Ask/empty target, role before run, scoped manual cleanup, no unknown retry');
})().catch(error=>{console.error(error);process.exitCode=1;});
