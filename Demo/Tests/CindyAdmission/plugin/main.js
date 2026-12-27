'use strict';
// Test-only preparation. There is deliberately no tasks.send/targets.send,
// model prompt, automatic action at startup, command polling or retry loop.
(() => {
  const bus = new BroadcastChannel('neon-admission-probe');
  let busy = false;
  let current = {};
  let native, nativeTimer;
  const ready = (async () => {
    const stored = await cindy.fs({op:'read',root:'data',path:'probe.json'});
    if (stored.ok) current = {...JSON.parse(stored.content),nativeEnabled:false};
  })();
  const publish = () => bus.postMessage({type:'state',...current,busy});
  async function save() {
    const result = await cindy.fs({op:'write',root:'data',path:'probe.json',content:JSON.stringify(current)});
    if (!result.ok) throw new Error('SAVE_FAILED');
    publish();
  }
  function unpack(result) {
    const text = result?.content?.find(row => row.type==='text')?.text;
    const value = text ? JSON.parse(text) : result;
    if (result?.isError || value?.ok === false) {
      const codes = new Set(['UNSUPPORTED_CAPABILITY','PERMISSION_DENIED','INVALID_ARGS','INVALID_PARAMS']);
      throw new Error(codes.has(value?.code) ? value.code : 'HOST_REJECTED');
    }
    // The official scheduler returns MCP content containing {ok:true,data}.
    if (value?.ok !== true || !Object.hasOwn(value,'data')) throw new Error('HOST_RESULT_UNKNOWN');
    return value.data;
  }
  const host = async (tool,args) => unpack(await cindy.host.call('cindy_scheduler',tool,args));
  async function inspect() {
    if (!current.taskId) return;
    const task = await cindy.tasks.get({taskId:current.taskId});
    current.permission = task.permissionMode ?? task.resolvedConfig?.permissionMode ?? 'unknown';
    current.taskStatus = task.status ?? 'unknown';
    const kind = task.agentKind ?? task.resolvedConfig?.agentKind ?? task.route?.agentKind;
    if (['cc','claude-code','codex','pi'].includes(kind)) current.agentKind = kind==='cc'?'claude-code':kind;
    const schedules = await host('schedule_list',{targetSessionId:current.taskId});
    if (!Array.isArray(schedules)) throw new Error('HOST_RESULT_UNKNOWN');
    current.ownedScheduleCount = schedules.length;
    if (current.scheduleId) {
      const value = await host('schedule_get',{id:current.scheduleId});
      const schedule = value.schedule ?? value;
      current.scheduleStatus = schedule.status ?? 'unknown';
      current.manual = schedule.manual === true;
      current.bound = schedule.targetSessionId === current.taskId;
      current.hasAutomaticTrigger = !!(schedule.webhookTrigger || schedule.prTrigger || schedule.nextFireAt);
    }
    await save();
  }
  bus.onmessage = async ({data}) => {
    if (!data || data.type!=='action') return;
    await ready;
    if (data.action==='state') {publish();return;}
    if (busy) return;
    busy=true;publish();
    try {
      if (data.action==='prepare') {
        if (current.taskId || current.attempted) throw new Error('ALREADY_PREPARED');
        const caps = await cindy.tasks.capabilities();
        if (caps.createPermissionMode!==true) throw new Error('ASK_UNSUPPORTED');
        const selection = await cindy.pickModel({allowRemote:caps.remoteRoutes===true});
        if (!selection.ok) return;
        const agentKind={cc:'claude-code',codex:'codex',pi:'pi'}[selection.route?.agentKind];
        if (!agentKind) throw new Error('ENGINE_UNSUPPORTED');
        const config = await (await fetch('/probe-config.json')).json();
        current={attempted:true,phase:'CREATING_EMPTY_TASK',agentKind};await save();
        const task = await cindy.tasks.create({requestKey:'neon-admission-'+config.nonce,
          title:'霓虹隔离通道验收',route:selection.route,permissionMode:'ask',isolatedWorkspace:true});
        current.taskId=task.taskId;
        if (typeof current.taskId!=='string') throw new Error('NO_TASK_ID');
        await inspect();
        if (current.permission!=='ask') throw new Error('ASK_NOT_VERIFIED');
        current.phase='EMPTY_TASK_READY';await save();
      } else if (data.action==='prepareScript') {
        const config = await (await fetch('/probe-config.json')).json();
        if (config.scriptRuntime!==true) throw new Error('SCRIPT_RUNTIME_NOT_DECLARED');
        if (!current.taskId || !['EMPTY_TASK_READY','CREATING_MANUAL_SCRIPT'].includes(current.phase))
          throw new Error('NOT_READY');
        const priorError=current.error;
        await inspect();
        if (current.permission!=='ask') throw new Error('ASK_NOT_VERIFIED');
        // Never create another target or repeat an uncertain scheduler write.
        // Recovery of the old rejected preparation also requires an empty,
        // official query scoped to this plugin-owned target.
        if (current.scheduleId || current.ownedScheduleCount!==0) throw new Error('SCHEDULE_ALREADY_EXISTS');
        if (current.phase==='CREATING_MANUAL_SCRIPT' && !['HOST_REJECTED','UNSUPPORTED_CAPABILITY',
            'PERMISSION_DENIED','INVALID_ARGS','INVALID_PARAMS'].includes(priorError)) throw new Error('CREATE_RESULT_UNKNOWN');
        if (!['claude-code','codex','pi'].includes(current.agentKind)) throw new Error('ENGINE_UNSUPPORTED');
        current.phase='CREATING_MANUAL_SCRIPT';delete current.error;await save();
        const result = await host('schedule_create',{name:'霓虹隔离通道验收',executionMode:'script',
          scriptConfig:{command:config.command,timeoutMs:120000,capabilities:['sessions.dispatch']},
          workingDir:config.project,agentKind:current.agentKind,targetSessionId:current.taskId,
          cronExpr:'0 0 1 1 *',timezone:'Etc/UTC',recurring:false,manual:true,
          notify:{desktop:false,feishu:false},expireAt:Date.now()+3600000});
        current.scheduleId=(result.schedule??result).id;
        if (typeof current.scheduleId!=='string') throw new Error('NO_SCHEDULE_ID');
        await inspect();
        if (!current.manual || !current.bound || current.hasAutomaticTrigger) throw new Error('UNSAFE_SCHEDULE');
        current.phase='PREPARED';await save();
      } else if (data.action==='run') {
        await inspect();
        if (current.phase!=='PREPARED' || current.permission!=='ask' || !current.manual || !current.bound || current.hasAutomaticTrigger)
          throw new Error('NOT_READY');
        // Consumed before call. Even an unknown run result cannot auto-rerun.
        current.phase='RUN_REQUESTED';await save();
        await host('schedule_run_now',{id:current.scheduleId});
        current.phase='RUN_ACKNOWLEDGED';await save();
      } else if (data.action==='inspect') {
        await inspect();
      } else if (data.action==='open' && current.taskId) {
        await cindy.tasks.open({taskId:current.taskId});
      } else if (data.action==='pause' && current.scheduleId) {
        await host('schedule_pause',{id:current.scheduleId});
        current.phase='PAUSED';await inspect();
      } else if (data.action==='enableNative') {
        const config=await (await fetch('/probe-config.json')).json();
        if(config.native!==true||!current.taskId||native)throw new Error('NOT_READY');
        const script=await (await fetch('/native-script.json')).json();
        const read=async path=>{
          const r=await cindy.fs({op:'read',root:'data',path});
          if(!r.ok&&r.errorCode==='NOT_FOUND')return undefined;
          if(!r.ok)throw new Error('SAVE_FAILED');return JSON.parse(r.content);
        };
        const write=async(path,value)=>{
          const r=await cindy.fs({op:'write',root:'data',path,content:JSON.stringify(value)});
          if(!r.ok)throw new Error('SAVE_FAILED');
        };
        native=createNativeAdmission({read,write,now:()=>Date.now()/1000,
          scriptSource:script.source,workingDir:config.project,routeForJob:async()=>{
            const task=await cindy.tasks.get({taskId:current.taskId});
            if(task.permissionMode!=='ask'||!task.resolvedConfig)throw new Error('ASK_NOT_VERIFIED');
            return task.resolvedConfig;
          }});
        native.start();nativeTimer=setInterval(()=>native.tick().catch(()=>{}),250);
        await native.tick();current.nativeEnabled=true;await save();
      } else if (data.action==='disableNative') {
        native?.stop();clearInterval(nativeTimer);
        await cindy.fs({op:'write',root:'data',path:'native-heartbeat.json',content:JSON.stringify({version:1,ready:false})});
        current.nativeEnabled=false;await save();
      }
    } catch (error) {
      const safe=new Set(['SAVE_FAILED','HOST_REJECTED','ALREADY_PREPARED','ASK_UNSUPPORTED','NO_TASK_ID',
        'ASK_NOT_VERIFIED','NO_SCHEDULE_ID','UNSAFE_SCHEDULE','NOT_READY','ENGINE_UNSUPPORTED',
        'UNSUPPORTED_CAPABILITY','PERMISSION_DENIED','INVALID_ARGS','INVALID_PARAMS','HOST_RESULT_UNKNOWN',
        'SCRIPT_RUNTIME_NOT_DECLARED','SCHEDULE_ALREADY_EXISTS','CREATE_RESULT_UNKNOWN']);
      current.error=safe.has(error.message)?error.message:'OPERATION_FAILED';
      await save().catch(()=>{});
    } finally {busy=false;publish();}
  };
})();
