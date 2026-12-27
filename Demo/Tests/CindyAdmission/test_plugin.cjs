const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync(__dirname+'/plugin/main.js','utf8');
async function fixture(options={}) {
  const actions=[],storage={};let bus,created=false,state;
  const config={nonce:'test',command:'fixed-helper',project:'/private/tmp/test',scriptRuntime:options.scriptRuntime??true};
  const context={BroadcastChannel:class{constructor(){bus=this;}postMessage(value){state=value;}},
    cindy:{fs:async({op,path,content})=>op==='read'?
      (options.stored?{ok:true,content:JSON.stringify(options.stored)}:{ok:false,errorCode:'NOT_FOUND'}):
      (storage[path]=content,{ok:true}),
      pickModel:async()=>({ok:true,route:{agentKind:'cc'}}),
      tasks:{capabilities:async()=>({createPermissionMode:true}),
        create:async args=>{actions.push(['create',args]);return{taskId:'owned'};},
        get:async()=>({permissionMode:options.permission??'ask',status:'active',agentKind:'cc'}),open:async()=>{}},
      host:{call:async(server,name,args)=>{
        actions.push([name,args]);
        if(name==='schedule_create' && options.rejectCreate) return {isError:true,content:[{type:'text',
          text:JSON.stringify({ok:false,code:options.rejectCreate,message:'private account details must not leak'})}]};
        if(name==='schedule_create') created=true;
        if(name==='schedule_run_now' && options.unknownRun) throw Error('private transport diagnostics');
        const schedule={id:'schedule',manual:true,targetSessionId:'owned',status:'active'};
        const data=name==='schedule_list'?(created||options.existingSchedule?[schedule]:[]):
          name==='schedule_create'||name==='schedule_get'?schedule:{ok:true};
        return{content:[{type:'text',text:JSON.stringify(options.malformed?{id:'schedule'}:{ok:true,data})}]};
      }}},fetch:async()=>({json:async()=>config})};
  vm.runInNewContext(source,context);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(actions.length,0,'startup must not prepare or send');
  return {actions,act:action=>bus.onmessage({data:{type:'action',action}}),state:()=>state};
}
(async()=>{
  const good=await fixture();await good.act('prepare');
  assert.equal(good.actions[0][1].permissionMode,'ask');
  assert.equal(good.actions.filter(x=>x[0]==='schedule_create').length,0,'task creation does not create a script');
  await good.act('prepareScript');
  const create=good.actions.find(x=>x[0]==='schedule_create')[1];
  assert.equal(create.agentKind,'claude-code');assert.equal(create.manual,true);assert.equal(create.recurring,false);
  assert.equal(create.targetSessionId,'owned');assert.equal(create.prompt,undefined);
  assert.equal(create.webhookTrigger,undefined);assert.equal(create.prTrigger,undefined);
  assert.equal(good.state().scheduleId,'schedule','unwrap the real scheduler data envelope');
  await good.act('run');await good.act('run');await good.act('prepare');
  assert.equal(good.actions.filter(x=>x[0]==='schedule_run_now').length,1);
  assert.equal(good.actions.filter(x=>x[0]==='create').length,1);
  for(const permission of ['bypassPermissions','unknown']) {
    const f=await fixture({permission});await f.act('prepare');await f.act('prepareScript');await f.act('run');
    assert.equal(f.actions.filter(x=>['schedule_create','schedule_run_now'].includes(x[0])).length,0);
  }
  const noNode=await fixture({scriptRuntime:false});await noNode.act('prepare');await noNode.act('prepareScript');
  assert.equal(noNode.state().error,'SCRIPT_RUNTIME_NOT_DECLARED');
  assert.equal(noNode.actions.filter(x=>x[0]==='schedule_create').length,0);
  const denied=await fixture({rejectCreate:'UNSUPPORTED_CAPABILITY'});await denied.act('prepare');await denied.act('prepareScript');
  assert.equal(denied.state().error,'UNSUPPORTED_CAPABILITY');
  assert.equal(JSON.stringify(denied.state()).includes('private'),false);
  const unknown=await fixture({unknownRun:true});await unknown.act('prepare');await unknown.act('prepareScript');
  await unknown.act('run');await unknown.act('run');
  assert.equal(unknown.actions.filter(x=>x[0]==='schedule_run_now').length,1,'unknown run cannot be repeated');
  for(const error of ['OPERATION_FAILED','HOST_RESULT_UNKNOWN',undefined]) {
    const f=await fixture({stored:{taskId:'owned',phase:'CREATING_MANUAL_SCRIPT',error}});
    await f.act('prepareScript');assert.equal(f.actions.filter(x=>x[0]==='schedule_create').length,0);
  }
  const recovery=await fixture({stored:{taskId:'owned',phase:'CREATING_MANUAL_SCRIPT',error:'HOST_REJECTED'}});
  await recovery.act('prepareScript');
  assert.equal(recovery.actions.filter(x=>x[0]==='create').length,0,'reuse the existing owned Ask task');
  assert.equal(recovery.actions.filter(x=>x[0]==='schedule_create').length,1);
  const exists=await fixture({existingSchedule:true,stored:{taskId:'owned',phase:'CREATING_MANUAL_SCRIPT',error:'HOST_REJECTED'}});
  await exists.act('prepareScript');assert.equal(exists.state().error,'SCHEDULE_ALREADY_EXISTS');
  assert.equal(exists.actions.filter(x=>x[0]==='schedule_create').length,0);
  const malformed=await fixture({malformed:true});await malformed.act('prepare');
  assert.equal(malformed.state().error,'HOST_RESULT_UNKNOWN');
  console.log('PASS test plugin: official envelopes, redacted rejection, Ask verification, explicit script permission, recovery without duplicate target, no uncertain replay');
})().catch(error=>{console.error(error);process.exitCode=1;});
