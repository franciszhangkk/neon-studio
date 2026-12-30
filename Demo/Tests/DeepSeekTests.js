'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const d=require('../Discussion/deepseek.cjs');
async function hostIdentityCases(){
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../Discussion/deepseek_host.mjs'),'utf8')
  .replace(/^import .*;$/gm,'').replace(/export /g,'')
  .replace("const script=fileURLToPath(new URL('deepseek_host.py',import.meta.url));","");
 const home=fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(),'neon-dsh-')));
 try {
 const root=path.join(home,'Library/Application Support/NeonStudio/CollaborationRuntime');
 const resources=path.join(home,'霓虹 测试.app/Contents/Resources');
 const script=path.join(home,'studio/deepseek_host.py'),python=path.join(resources,'Python/bin/python3');
 const required=path.join(resources,'BundledPython.required'),helper=path.join(resources,'Discussion/deepseek_host.py');
 const marker=path.join(root,'deepseek-runtime.json'),socket=path.join(root,'runtime.sock');
 const identity={version:1,python,socketDevice:'42',socketInode:'9007199254740993'};
 const socketInfo={isSocket:()=>true,nlink:1n,uid:BigInt(process.geteuid()),mode:0o600n,
  dev:BigInt(identity.socketDevice),ino:BigInt(identity.socketInode)};
 let listening=false,reads=0,spawns=0;
 // Only the socket is synthetic. Marker, mode, links and package resources
 // are real files in a disposable profile. Spawn always stops at the stub.
 const fileSystem={...fs,lstatSync(file,options){
  reads++;
  if(file===socket && listening){assert.equal(options.bigint,true);return socketInfo}
  return fs.lstatSync(file,options)
 }};
 function saveMarker(value=identity){
  fs.writeFileSync(marker,typeof value==='string'?value:JSON.stringify(value),{mode:0o600});
 }
 for(const file of [script,python,required,helper]){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,'',{mode:file===python?0o700:0o600});
 }
 const toolset=new Map(),pastIdentity=new Error('offline boundary reached');
 let current='neon',open=true,boundaryReads=0,spawnOptions,executable,argv,launchError='';
 const posted=[];
 function spawn(exe,args,options){
  spawns++;executable=exe;argv=args;spawnOptions=options;
  if(launchError==='sync')throw new Error('launch failed');
  const child=new (require('node:events').EventEmitter)();
  if(launchError==='no-pipes'){
   queueMicrotask(()=>child.emit('error',new Error('pipes unavailable')));
   return child;
  }
  child.stdout=new (require('node:stream').PassThrough)();
  child.stdin=new (require('node:stream').Writable)({
   write(body,encoding,done){
    posted.push(JSON.parse(body.toString()));
    child.stdout.end('{"status":"ok"}');
    child.emit('close',0);
    done();
   }
  });
  return child
 }
 const ctx={tools:{register:tool=>toolset.set(tool.name,tool)},
  agents:{turnBoundaryOf:()=>{boundaryReads++;return {openTurnStartSeq:open?1:null,lastTurn:1}}},
  agentPresets:{presetForSession:()=>current}};
 vm.runInNewContext(source+'\napply(ctx);',{ctx,defineTool:t=>t,homedir:()=>home,
  fs:fileSystem,path,Buffer,geteuid:()=>process.geteuid(),script,spawn});
 assert.equal(reads,0);
 assert.equal(toolset.size,3);
 const main={agent:{session:{id:'main',header:{delegationDepth:0}}},signal:{throwIfAborted(){}}};
 const offline=async()=>{
  for(const tool of toolset.values())assert.match((await tool.execute({},main)).error,/未就绪/);
  assert.equal(spawns,0);
 };
 await offline();
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 saveMarker();await offline();
 listening=true;fs.unlinkSync(marker);await offline();
 for(const data of ['{',' '.repeat(8193),{...identity,version:2},{...identity,python:'/usr/bin/python3'},
    {...identity,socketInode:'9007199254740992'},{...identity,socketDevice:'43'},
    {...identity,socketDevice:42},JSON.stringify(identity).replace('{','{"version":2,')]){
  saveMarker(data);await offline();
 }
 saveMarker();
 fs.chmodSync(marker,0o644);await offline();fs.chmodSync(marker,0o600);
 fs.chmodSync(root,0o755);await offline();fs.chmodSync(root,0o700);
 socketInfo.mode=0o644n;await offline();socketInfo.mode=0o600n;
 socketInfo.uid++;await offline();socketInfo.uid--;
 fs.linkSync(marker,marker+'.copy');await offline();fs.unlinkSync(marker+'.copy');
 for(const file of [marker,required,helper,python,script]){
  fs.renameSync(file,file+'.saved');await offline();
  fs.symlinkSync(file+'.saved',file);await offline();
  fs.unlinkSync(file);fs.renameSync(file+'.saved',file);
 }
 fs.chmodSync(python,0o600);await offline();fs.chmodSync(python,0o700);
 const client=fs.readFileSync(path.join(__dirname,'../Discussion/collaboration_client.py'),'utf8');
 const ipcTimeoutMs=Number(client.match(/^TIMEOUT = (\d+)$/m)[1])*1000;
 for(const tool of toolset.values()){
  const session={id:'main',header:{agentPreset:'standard',delegationDepth:0}};
  const exec={agent:{session},signal:{throwIfAborted(){throw pastIdentity}}};
  // Real UI behavior: standard immutable header, then committed neon selection.
  current='neon';open=true;
  await assert.rejects(tool.execute({},exec),e=>e===pastIdentity);
  // Cross-process deadline ordering: an outer timeout must not hide the
  // actual IPC result. The stub simulates stdio without launching a child.
  const signal={throwIfAborted(){}};
  assert.equal((await tool.execute({},{agent:{session},signal})).status,'ok');
  assert.deepEqual(posted.at(-1).studioInstance,[identity.socketDevice,identity.socketInode]);
  assert.equal(executable,python);
  assert.deepEqual(Array.from(argv),['-I','-B',script]);
  assert.equal(spawnOptions.signal,signal);
  assert.ok(spawnOptions.timeout>ipcTimeoutMs);
  assert.ok(tool.timeoutMs>spawnOptions.timeout);
  // Switching away must deny even if the header originally named neon.
  session.header.agentPreset='neon';current='standard';let before=boundaryReads;
  assert.match((await tool.execute({},exec)).error,/主员工/);
  assert.equal(boundaryReads,before);
  for(const value of [null,undefined,'missing']){
   current=value;assert.match((await tool.execute({},exec)).error,/主员工/);
  }
  current='neon';session.header.parentSession='parent';
  assert.match((await tool.execute({},exec)).error,/主员工/);
  delete session.header.parentSession;session.header.delegationDepth=1;
  assert.match((await tool.execute({},exec)).error,/主员工/);
  session.header.delegationDepth=0;open=false;
  assert.match((await tool.execute({},exec)).error,/进行中的任务/);
  assert.match((await tool.execute({},{agent:null})).error,/主员工/);
 }
 assert.equal(spawns,3);
 // The same loaded preset survives a sleep/wake or a restart. A stale marker
 // must never launch a helper, and the new marker applies to the next click.
 open=true;
 const status=toolset.get('discussion_status');
 for(let i=0;i<5;i++){
  listening=false;
  assert.match((await status.execute({},main)).error,/未就绪/);
  listening=true;
  socketInfo.ino++;
  assert.match((await status.execute({},main)).error,/未就绪/);
  assert.equal(spawns,3+i);
  saveMarker({...identity,socketInode:String(socketInfo.ino)});
  assert.equal((await status.execute({},main)).status,'ok');
  assert.deepEqual(posted.at(-1).studioInstance,[identity.socketDevice,String(socketInfo.ino)]);
  assert.equal(spawns,4+i);
 }
 // Failed child setup may throw synchronously or emit error without creating
 // any stdio streams. The next explicit call must still work in this session.
 for(launchError of ['sync','no-pipes']){
  assert.match((await status.execute({},main)).error,/未能启动|中断/);
  assert.equal(posted.length,8);
 }
 launchError='';
 assert.equal((await status.execute({},main)).status,'ok');
 assert.equal(posted.length,9);
 console.log('PASS Harness off/stale markers, bundled-only Python, current preset, child exclusion and deadlines; zero processes/models');
 } finally { fs.rmSync(home,{recursive:true,force:true}); }
}
hostIdentityCases().catch(error=>{console.error(error);process.exitCode=1});
{
 const header={id:'session-sample',cwd:'/example',createdAt:1,agentPreset:'standard',delegationDepth:0};
 const event=(type,data)=>({type,data});
 const route={provider:'deepseek-account',model:'deepseek-flash'};
 const history=[
   event('turn/start',{turn:1}),
   event('user/message',{content:[{type:'text',text:'private text'}]}),
   event('request/header',{header:{config:route}}),
   event('turn/end',{turn:1,reason:{kind:'completed'}})
 ];
 const info=(events=[],changes={})=>d.dispatchInfo({header:{...header,...changes},events:[...history,...events]});
 assert.equal(info().turn,'1');
 assert.equal(info().model,'deepseek-flash');
 assert.equal(info([event('model/selection',{...route,model:'deepseek-pro'})]).model,'deepseek-pro');
 assert.equal(info([event('agent-preset/selected',{agentPreset:'neon'})]).preset,'neon');
 assert.doesNotMatch(JSON.stringify(info()),/private text/);
 for(const changes of [{delegationDepth:1},{parentSession:'child'},{origin:'subagent'}])
   assert.deepEqual(info([],changes),{});
 assert.deepEqual(info([event('turn/start',{turn:2})]),{});
 assert.deepEqual(info([event('workspace-root/change',{cwd:'/elsewhere'})]),{});
 for(const target of ['next-turn','next-step']){
   const enqueue=event('agent/inbox/spliced',{target,start:0,inserted:[{id:'waiting'}]});
   assert.deepEqual(info([enqueue]),{});
   assert.equal(info([enqueue,event('agent/inbox/spliced',{target,start:0,removedCount:1,inserted:[],outcome:'canceled'})]).turn,'1');
 }
 console.log('PASS Harness dispatch routing, session identity, queue and active-turn guards');
}
const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'studio-dsh-')));
try {
 const rejected=require('node:child_process').spawnSync(process.execPath,
  [require.resolve('../Discussion/deepseek.cjs'),'ask'],{env:{HOME:root},input:'公开问题',encoding:'utf8'});
 assert.equal(rejected.status,0);
 assert.match(JSON.parse(rejected.stdout).error,/旧 DeepSeek 邀请入口已停用/);
 assert.deepEqual(fs.readdirSync(root),[]);
 console.log('PASS legacy DeepSeek ask refuses without reading credentials or launching a guest');
 const profile=d.guestProfile(root);
 const plugin=id=>profile.find(p=>p.id===id);
 assert.deepEqual(plugin('agent-default-model').config,{provider:'deepseek-account',model:'deepseek-flash'});
 assert.ok(plugin('llm-deepseek-account'));
 assert.deepEqual(plugin('headless-runner').config,{task:'-',json:true});
 assert.equal(plugin('system-prompt').config.includeRuntimeContext,false);
 assert.equal(plugin('session-persistence-jsonl').config.root,path.join(root,'sessions'));
 assert(!profile.some(p=>/mcp|api-key|tool-bash|workspace|delegation|retry/.test(p.name)));
 const sessionId='session-test',start={type:'session',sessionId};
 const final={type:'final',reason:{kind:'completed'},sessionId,text:'  公开发言  '};
 const parse=(events,status=0)=>d.parseGuest({status,stdout:events.map(e=>JSON.stringify(e)).join('\n')});
 assert.deepEqual(parse([start,{type:'thinking',text:'private'},{type:'text',text:'partial'},final]),
  {answer:'公开发言',model:'deepseek-flash'});
 assert(parse([start,{type:'tool_call'},final]).error);
 assert(parse([start,{...final,sessionId:'other'}]).error);
 assert(parse([start,{...final,text:' '}]).error);
 assert(parse([start,final],1).error);
 assert.match(parse([start,{...final,reason:{kind:'error',error:{code:'ACCOUNT_SIGN_IN_REQUIRED'}}}],1).error,/登录/);
 assert.match(d.parseGuest({error:{code:'ETIMEDOUT'}}).error,/超时/);
 console.log('PASS Harness CLI account profile, final-only replies, session isolation, errors and timeout');
 const id='session-demo',folder=path.join(root,'example',id);
 fs.mkdirSync(folder,{recursive:true});
 const time=Date.now(),header={type:'session',id,cwd:'/example',delegationDepth:1,parentSession:'session-parent'};
 const events=[];
 const add=(type,data)=>events.push({type,time,seq:events.length,data});
 add('turn/start',{turn:1});
 for(const [name,expected] of [
  ['read','读取文件'],['read_file','读取文件'],['read_image','查看图片'],
  ['write','更新文件'],['write_file','更新文件'],['apply_patch','更新文件'],['edit','更新文件'],
  ['grep','搜索文件'],['glob','搜索文件'],['web_search','查找资料'],['web_fetch','读取资料'],
  ['bash','执行本地命令'],['pwsh','执行本地命令'],['subagent','协调助手'],['todo_write','更新任务进度'],
  ['unknown_read','调用工具'],['__proto__','调用工具'],['constructor','调用工具'],[['ask_user'],'调用工具']
 ]){
  const data={name,get arguments(){throw Error('tool arguments should not be read')}};
  const run=d.project({header,events:[...events,{type:'tool/call',time,data}]});
  assert.equal(run.state,'working');
  assert.equal(run.step,expected);
  assert.equal(run.log.at(-1).step,expected);
 }
 add('user/message',{source:{kind:'user'},content:[{type:'text',text:'问题'}]});
 add('user/message',{source:{kind:'injected'},content:[{type:'text',text:'secret'}]});
 add('tool/call',{name:'bash',arguments:'secret'});
 add('approval/asked',{});
 assert.equal(d.project({header,events}).waitingKind,'approval');
 add('approval/decided',{});
 add('tool/result',{message:'secret'});
 add('assistant/message',{message:{content:[{type:'reasoning',text:'secret'},{type:'text',text:'回答'}]},
  usage:{inputTokens:6,outputTokens:5,cacheReadTokens:10}});
 add('turn/end',{reason:{kind:'completed'}});
 const encode=obj=>Buffer.from(JSON.stringify(obj)+'\n');
 // Node 22 only decodes the first of multiple concatenated frames.
 const zip=Number(process.versions.node.split('.')[0])>=24&&zlib.zstdCompressSync;
 const file=path.join(folder,'session.v4.jsonl'+(zip?'.zstd':''));
 fs.writeFileSync(file,Buffer.concat([header,...events].map(x=>zip?zip(encode(x)):encode(x))));
 const session=d.load(d.files(root)[0]),row=d.project(session);
 assert.equal(row.parent,'session-parent');assert.equal(row.state,'done');
 assert(!JSON.stringify(row).includes('问题'));
 const read=d.project(session,'1');
 assert.deepEqual(read.messages.map(m=>m.text),['问题','回答']);
 assert(read.messages.at(-1).final);assert(!JSON.stringify(read).includes('secret'));
 assert.deepEqual(Object.values(d.usage(session.events,0)),[{total:21,cache:10}]);
 const lead={type:'session',id,cwd:'/example',title:'secret'};
 assert.equal(d.taskPrompt(session,'1'),undefined); // delegated assistant
 assert.equal(d.taskPrompt({header:lead,events},'1'),'问题');
 add('turn/start',{turn:2});add('tool/call',{name:'ask_user_question'});
 assert.equal(d.project({header,events}).waitingKind,'input');
 add('turn/end',{reason:{kind:'aborted'}});
 assert.equal(d.project({header,events}).state,'aborted');
 assert.equal(d.project({header,events},'1').messages.length,2);
 assert.equal(d.taskPrompt({header:lead,events},'1'),undefined); // older turn
 assert.equal(d.taskPrompt({header:lead,events},'2'),undefined); // no user text
 add('turn/start',{turn:3});
 add('user/message',{source:{kind:'injected'},content:[{type:'text',text:'secret'}]});
 add('tool/result',{content:[{type:'text',text:'secret'}]});
 add('assistant/message',{content:[{type:'text',text:'secret'}]});
 add('user/message',{role:'assistant',source:{kind:'user'},content:[{type:'text',text:'secret'}]});
 add('user/message',{source:{kind:'user'},message:{content:[
  {type:'image',text:'secret'},{type:'file',text:'secret'},{type:'reasoning',text:'secret'},
  {type:'text',text:'新请求'},{type:'text',text:'🪴'.repeat(2048)}
 ]}});
 const prompt='新请求\n'+'🪴'.repeat(2044);
 assert.equal(d.taskPrompt({header:lead,events},'3'),prompt);
 assert.equal(d.taskPrompt({header:lead,events},'03'),undefined);
 assert(!JSON.stringify(d.project({header:lead,events})).includes('新请求'));
 const dir=path.join(root,'.dsh/sessions/demo',id);
 fs.mkdirSync(dir,{recursive:true});
 fs.writeFileSync(path.join(dir,path.basename(file)),Buffer.concat([lead,...events].map(x=>zip?zip(encode(x)):encode(x))));
 const runPrompt=turn=>JSON.parse(require('node:child_process').execFileSync(process.execPath,
  [require.resolve('../Discussion/deepseek.cjs'),'task-prompt',id,turn],{env:{HOME:root},encoding:'utf8'}));
 assert.deepEqual(runPrompt('3'),{prompt});
 assert.deepEqual(runPrompt('1'),{});
 console.log('PASS Harness current main user request only, bounded Unicode, independent poll and CLI');
 console.log('PASS Harness v4 '+(zip?'Zstd':'plain')+', approval, child, abort, public text, token accounting');
}finally{fs.rmSync(root,{recursive:true,force:true})}
