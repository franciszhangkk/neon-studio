'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const d=require('../Discussion/deepseek.cjs');
async function hostIdentityCases(){
 const vm=require('node:vm');
 const source=fs.readFileSync(path.join(__dirname,'../Discussion/deepseek_host.mjs'),'utf8')
  .replace(/^import .*;$/gm,'').replace(/export /g,'')
  .replace("const script=fileURLToPath(new URL('deepseek_host.py',import.meta.url));","const script='unused-offline';");
 const toolset=new Map(),pastIdentity=new Error('offline boundary reached');
 let current='neon',open=true,boundaryReads=0,spawnOptions;
 const ctx={tools:{register:tool=>toolset.set(tool.name,tool)},
  agents:{turnBoundaryOf:()=>{boundaryReads++;return {openTurnStartSeq:open?1:null,lastTurn:1}}},
  agentPresets:{presetForSession:()=>current}};
 vm.runInNewContext(source+'\napply(ctx);',{ctx,defineTool:t=>t,homedir:()=>'/offline',
  spawn:(_exe,_args,options)=>{spawnOptions=options;throw pastIdentity}});
 const client=fs.readFileSync(path.join(__dirname,'../Discussion/collaboration_client.py'),'utf8');
 const ipcTimeoutMs=Number(client.match(/^TIMEOUT = (\d+)$/m)[1])*1000;
 for(const tool of toolset.values()){
  const session={id:'main',header:{agentPreset:'standard',delegationDepth:0}};
  const exec={agent:{session},signal:{throwIfAborted(){throw pastIdentity}}};
  // Real UI behavior: standard immutable header, then committed neon selection.
  current='neon';open=true;
  await assert.rejects(tool.execute({},exec),e=>e===pastIdentity);
  // Cross-process deadline ordering: an outer timeout must not hide the
  // actual IPC result. The stub stops at spawn; no child or model is started.
  const signal={throwIfAborted(){}};
  await assert.rejects(tool.execute({},{agent:{session},signal}),e=>e===pastIdentity);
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
 console.log('PASS Harness current preset projection, switch-away, child and closed-turn admission, IPC deadline ordering; zero processes/models');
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
