// Preparation only. The App owns the official script FD and the final write.
// This module never accepts a prompt and never calls tasks.send/targets.send.
function createNativeAdmission({read,write,now,routeForJob,scriptSource,workingDir,hidden=false}) {
  const idOK=value=>typeof value==='string'&&/^[a-f0-9]{32}$/.test(value);
  const hostID=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value);
  const instance=Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
  let busy=false,enabled=false;
  const quote=text=>"'"+text.replaceAll("'","'\\''")+"'";
  const fail=(code='UNAVAILABLE',field)=>{throw Object.assign(new Error('unavailable'),{code,field});};
  async function host(tool,args) {
    const result=await cindy.host.call('cindy_scheduler',tool,args);
    const text=result?.content?.find(row=>row.type==='text')?.text;
    const value=text?JSON.parse(text):result;
    if(result?.isError||value?.ok!==true||!Object.hasOwn(value,'data')) {
      const message=String(value?.message??value?.error?.message??'');
      const field=['workingDir','scriptConfig','command','expireAt','targetSessionId','cronExpr','agentKind','timezone'].find(k=>message.includes(k));
      fail(value?.code??value?.error?.code,field);
    }
    return value.data;
  }
  function valid(job) {
    const keys=['version','id','instance','pluginInstance','expires','socket','nonce'];
    return job&&Object.keys(job).length===keys.length&&keys.every(key=>Object.hasOwn(job,key))&&
      job.version===1&&idOK(job.id)&&idOK(job.nonce)&&job.pluginInstance===instance&&
      typeof job.instance==='string'&&/^[A-Fa-f0-9-]{36}$/.test(job.instance)&&
      Number.isFinite(job.expires)&&job.expires>now()&&job.expires<=now()+30&&
      job.socket==='/private/tmp/neon-cindy-'+job.nonce+'/admission.sock';
  }
  async function stillCurrent(job) {
    const current=await read('native-prepare.json');
    return enabled&&valid(current)&&current.id===job.id&&current.instance===job.instance;
  }
  async function run(job) {
    const prior=await read('native-attempts.json');
    if(prior!==undefined&&(!Array.isArray(prior.ids)||prior.version!==1))fail();
    const ids=prior?.ids??[];
    if(ids.includes(job.id)||ids.length>=4096)return;
    // Durable consumption before creating any task or schedule. Unknown host
    // results never create another task, schedule, or run under another key.
    await write('native-attempts.json',{version:1,ids:[...ids,job.id]});
    let schedule,taskId,stage='capabilities';
    const answer=fields=>write('native-prepared.json',{version:1,id:job.id,pluginInstance:instance,...fields});
    try {
      const caps=await cindy.tasks.capabilities();
      if(caps.createPermissionMode!==true||!await stillCurrent(job))fail();
      stage='route';
      const route=await routeForJob();
      if(!route||!['cc','codex','pi'].includes(route.agentKind)||!await stillCurrent(job))fail();
      stage='create-task';
      const target=await cindy.tasks.create({requestKey:'neon-native-'+job.id,title:'霓虹协作咨询',
        route,permissionMode:'ask',isolatedWorkspace:true,...(hidden&&caps.hiddenTasks===true?{hidden:true}:{})});
      if(!hostID(target.taskId))fail();
      taskId=target.taskId;stage='inspect-task';
      const task=await cindy.tasks.get({taskId:target.taskId});
      if(task.permissionMode!=='ask'||task.planModeEnabled===true||task.status!=='active'||!await stillCurrent(job))fail();
      stage='empty-task';const history=await cindy.tasks.readMessages({taskId:target.taskId,limit:1});
      if(!Array.isArray(history.items)||history.items.length||history.nextCursor)fail();
      stage='role-ledger';const old=await read('meeting-tasks.json');
      if(old!==undefined&&(old.version!==1||!Array.isArray(old.tasks)))fail();
      const tasks=(old?.tasks??[]).filter(t=>hostID(t.id)&&Number.isFinite(t.at)&&now()-t.at<172800);
      if(tasks.length>=512)fail();
      // Role ownership is durable before the official runner can start.
      await write('meeting-tasks.json',{version:1,tasks:[...tasks,{id:target.taskId,at:now()}]});
      if(!await stillCurrent(job))fail();
      const command='exec /usr/bin/python3 -I -c '+quote(scriptSource)+' --socket '+quote(job.socket)+' --nonce '+quote(job.nonce);
      stage='create-schedule';
      const value=await host('schedule_create',{name:'霓虹协作通道',executionMode:'script',
        scriptConfig:{command,timeoutMs:120000,capabilities:['sessions.dispatch']},
        workingDir:job.socket.slice(0,-'/admission.sock'.length),agentKind:{cc:'claude-code',codex:'codex',pi:'pi'}[route.agentKind],
        targetSessionId:target.taskId,cronExpr:'0 0 1 1 *',timezone:'Etc/UTC',recurring:false,manual:true,
        notify:{desktop:false,feishu:false},expireAt:Date.now()+180000});
      schedule=(value.schedule??value).id;if(!hostID(schedule))fail();
      stage='inspect-schedule';
      const found=await host('schedule_get',{id:schedule}),snapshot=found.schedule??found;
      if(snapshot.targetSessionId!==target.taskId||snapshot.manual!==true||snapshot.recurring===true||
          snapshot.webhookTrigger||snapshot.prTrigger||snapshot.nextFireAt||!await stillCurrent(job))fail();
      await answer({state:'prepared',task:target.taskId,schedule,permission:'ask'});
      if(!await stillCurrent(job))fail();
      stage='run-schedule';
      await host('schedule_run_now',{id:schedule});
      stage='channel-active';
      // run_now acknowledges a run; it does not wait for the script to exit.
      // Keep this manual channel until the App releases its preparation slot.
      const deadline=now()+125;
      while(enabled&&now()<deadline) {
        const current=await read('native-prepare.json');
        if(current?.id!==job.id||current.pluginInstance!==instance)break;
        await new Promise(resolve=>setTimeout(resolve,250));
      }
    } catch (error) {
      const safe=new Set(['UNSUPPORTED_CAPABILITY','PERMISSION_DENIED','INVALID_ARGS','INVALID_PARAMS',
        'INVALID_REQUEST','HOST_NOT_READY','ROUTE_UNAVAILABLE','TASK_BUSY','UNAVAILABLE']);
      await write('native-diagnostics.json',{version:1,id:job.id,stage,
        code:safe.has(error?.code)?error.code:'HOST_RESULT_UNKNOWN',...(error?.field?{field:error.field}:{}),
        ...(taskId?{task:taskId}:{}),...(schedule?{schedule}:{})}).catch(()=>{});
      await answer({state:'failed'}).catch(()=>{});
    }
    finally {
      // Only our freshly created manual schedule. Pausing cannot submit input.
      if(schedule)await host('schedule_pause',{id:schedule}).catch(()=>{});
    }
  }
  async function tick() {
    if(!enabled)return;
    await write('native-heartbeat.json',{version:1,instance,at:now(),ready:true});
    if(busy)return;
    const job=await read('native-prepare.json');if(!valid(job))return;
    busy=true;try{await run(job);}finally{busy=false;}
  }
  return {start(){enabled=true;},stop(){enabled=false;},tick,instance};
}
