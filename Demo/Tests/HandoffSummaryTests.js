'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const WorkFiles=require('../Web/workFiles.js');
const flush=async()=>{for(let i=0;i<10;i++)await Promise.resolve()};
const escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const unescape=s=>s.replaceAll('&quot;','"').replaceAll('&gt;','>').replaceAll('&lt;','<').replaceAll('&amp;','&');

// Execute the real handoff and dispatch UI against synthetic project records.
// The bridge captures requests only; every native response is supplied below.
function fixture({simulation=false,project='project'}={}){
 const source={id:'source',key:'source/latest',studio:project,source:'codex',state:'done',turn:'latest',at:20};
 const receiver={id:'receiver',key:'receiver/idle',studio:project,source:'codex',state:'done',turn:'idle',at:15};
 const old={id:source.id,key:'source/older',studio:project,source:'codex',turn:'older',at:10,read:true,sampleText:'此前交付的最后一句。'};
 const live={rows:[source,receiver],book:{parcels:[old]},dispatches:[],disabledSources:[],
   discussionStatus:{collaboration:{projects:[{studio:project,active:true}]}}};
 const simulationData=simulation?{...live,briefDemo:true,handoffDemo:true,fileReceipts:[]}:null;
 const sent=[],opened=[],walks=[],toasts=[],events={},controls=new Map(),buttons=new Map();
 let context;
 function bindTextareas(html){
   for(const m of html.matchAll(/<textarea\b[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/textarea>/g)){
     const el=controls.get('#'+m[1])||element();el.value=unescape(m[2]);controls.set('#'+m[1],el)
   }
 }
 function element(){
   return {value:'',textContent:'',disabled:false,hidden:false,dataset:{},isConnected:true,
     get innerHTML(){return this.html||''},set innerHTML(value){this.html=value;this.launch=null;bindTextareas(value)},
     setAttribute(key,value){this[key]=value},addEventListener(key,fn){this[key]=fn},
     replaceChildren(){this.textContent='';this.html=''},prepend(el){this.launch=el},
     querySelector(selector){const action=selector.match(/data-do="([^"]+)"/)?.[1];return action?buttons.get(action+'|'):null}
   }
 }
 const tip=element();
 context={window:{},crypto,WorkFiles,TextEncoder,live,sim:simulationData,people:live.rows,
   panel:'',loungeOpen:false,plan:{rooms:[]},
   platforms:{codex:{title:'Codex'},deepseek:{title:'DeepSeek'},cindy:{title:'Cindy'},antigravity:{title:'Antigravity'}},
   data:()=>context.sim||live,escapeText:escape,roomName:()=> '测试项目',short:s=>s.slice(-8),
   clock:()=> '10:00:00',employee:id=>({id,name:id,style:0}),avatar:()=>'',icon:()=>'',
   software:p=>context.platforms[p.source||'codex'],meetingBrief:()=>null,portraits(){},
   showEmpty:(_icon,title,text)=>title+text,toast:text=>toasts.push(text),scene:{handoff:value=>walks.push(value)},
   btn(action,label,key='',style='',disabled=false){
     const el=element();Object.assign(el,{textContent:label,disabled,key,action,className:style});buttons.set(action+'|'+key,el);
     return '<button data-do="'+action+'" data-key="'+escape(key)+'"'+(disabled?' disabled':'')+'>'+label+'</button>'
   },
   document:{addEventListener:(name,fn)=>{events[name]=fn},createElement:()=>element(),
     querySelectorAll:()=>[]},
   $:key=>key.startsWith('#fileHint p')?tip:controls.get(key),setTimeout:()=>0,clearTimeout(){},
   bridge:{postMessage(message){
     sent.push(message);
     if(message.action==='handoff'&&message.value==='catalog')queueMicrotask(()=>{
       context.window.studioHandoff.receive({token:message.token,ok:true,items:message.keys.map(key=>({key,title:key,topic:key,excerpt:'简短目录'}))})
     })
   }},
   renderPanel(){
     controls.clear();buttons.clear();
     if(context.panel!=='handoff')return;
     const html=context.window.studioHandoff.body();
     for(const match of html.matchAll(/\bid="([^"]+)"/g))controls.set('#'+match[1],element());
     bindTextareas(html);context.window.studioHandoff.mount()
   }
 };
 context.window.act=(...args)=>opened.push(args);
 vm.runInNewContext(fs.readFileSync(require.resolve('../Web/codexDispatch.js'),'utf8'),context);
 vm.runInNewContext(fs.readFileSync(require.resolve('../Web/handoff.js'),'utf8'),context);
 const handoff=context.window.studioHandoff,dispatch=context.window.codexDispatch;
 const messages=op=>sent.filter(r=>r.action==='handoff'&&r.value===op);
 const summaries=()=>sent.filter(r=>r.purpose==='handoffSummary');
 const reply=(request,result)=>handoff.receive({token:request.token,...result});
 const edit=(id,value)=>{const el=controls.get('#'+id);assert.ok(el,'Missing '+id);el.value=value;events.input({target:{id,value}})};
 const value=id=>controls.get('#'+id)?.value;
 const html=id=>controls.get('#'+id)?.innerHTML||'';
 const button=(action,key='')=>buttons.get(action+'|'+key);
 const start=async()=>{
   handoff.act('handoffStart',old.key);
   if(!simulation)reply(messages('read').at(-1),{ok:true,text:old.sampleText});
   await flush()
 };
 const summarize=()=>{handoff.act('handoffSummarize');return summaries().at(-1)};
 const update=(request,state,more={})=>dispatch.receive({...request,state,at:30,threadId:source.id,turnId:'summary-result',...more});
 const close=()=>{context.panel='';context.renderPanel();handoff.sync(false)};
 return {context,source,receiver,old,live,handoff,dispatch,sent,opened,walks,toasts,controls,
   messages,summaries,reply,edit,value,html,button,start,summarize,update,close}
}

async function requiredSelectionAndReview(){
 const f=fixture();await f.start();
 assert.match(f.html('fileTo'),/请选择接手人/);
 assert.equal(f.button('handoffPut').disabled,true);
 assert.ok(f.value('fileText').includes(f.old.sampleText));
 f.edit('fileNote','继续完成验收');f.edit('fileText','用户编辑前的材料');
 f.handoff.act('pickRecipient',f.receiver.id);
 assert.equal(f.button('handoffPut').disabled,false);
 const request=f.summarize();
 assert.equal(request.from,f.source.id);assert.equal(request.target,f.source.id);
 assert.equal(request.expected,'latest');assert.notEqual(request.expected,f.old.turn);
 assert.equal(request.text,undefined);
 assert.deepEqual(JSON.parse(JSON.stringify(request.summaryInput)),{task:'继续完成验收',materials:'用户编辑前的材料'});
 assert.equal(f.button('handoffPut').disabled,true);
 assert.equal(f.controls.get('#fileActions').launch.disabled,true);
 f.handoff.act('handoffPut');assert.equal(f.messages('put').length,0);
 f.handoff.act('handoffSummarize');assert.equal(f.summaries().length,1);
 f.update(request,'started');
 assert.equal(f.context.panel,'handoff');assert.equal(f.walks.length,0);
 assert.equal(f.button('handoffPut').disabled,true);
 f.edit('fileText','用户在整理期间补充的约束');
 f.edit('fileNote','保持预算，再完成验收');
 assert.deepEqual(JSON.parse(JSON.stringify(request.summaryInput)),{task:'继续完成验收',materials:'用户编辑前的材料'});
 f.update(request,'finished');
 assert.equal(f.messages('summaryRead').length,1);
 const read=f.messages('summaryRead')[0];
 assert.equal(read.requestId,request.requestId);assert.equal(read.studio,'project');
 assert.equal(read.turn,undefined);assert.equal(read.key,undefined);
 const summary='任务目标\n'+'完整上下文与验证证据。'.repeat(220)+'\n最后一项不可丢失。';
 assert.ok(summary.length>1500);
 f.reply(read,{ok:true,text:summary,at:30});await flush();
 assert.equal(f.value('fileSummaryText'),summary);
 assert.equal(f.value('fileText'),'用户在整理期间补充的约束');
 assert.equal(f.value('fileNote'),'保持预算，再完成验收');
 assert.match(f.html('fileSummary'),/确认摘要并替换资料.*确认并追加到资料/s);
 assert.match(f.html('fileSummary'),/未包含最新改动/);
 assert.equal(f.button('handoffSummaryUse').disabled,true);
 assert.equal(f.button('handoffSummaryAppend').disabled,false);
 assert.equal(f.button('handoffPut').disabled,true);
 assert.equal(f.controls.get('#fileActions').launch.disabled,true);
 assert.equal(f.messages('put').length,0);assert.equal(f.walks.length,0);
 f.handoff.act('handoffPut');assert.equal(f.messages('put').length,0);
 f.handoff.act('handoffSummaryUse');
 assert.equal(f.value('fileText'),'用户在整理期间补充的约束');
 f.handoff.act('handoffSummaryAppend');
 assert.ok(f.value('fileText').endsWith(summary));
 assert.ok(f.value('fileText').startsWith('用户在整理期间补充的约束\n\n'));
 assert.equal(f.value('fileNote'),'保持预算，再完成验收');
 assert.equal(f.button('handoffPut').disabled,false);
 assert.equal(f.messages('put').length,0);
}

async function explicitAdoptionAndRegeneration(){
 const f=fixture();await f.start();
 f.edit('fileNote','保留明确的下一步');f.edit('fileText','即将由摘要归纳的完整资料');
 f.handoff.act('pickRecipient',f.receiver.id);
 const first=f.summarize();f.update(first,'finished');
 f.reply(f.messages('summaryRead').at(-1),{ok:true,text:'第一份待核对摘要'});await flush();
 assert.equal(f.button('handoffSummaryUse').disabled,false);
 assert.equal(f.button('handoffPut').disabled,true);
 f.handoff.act('handoffPut');assert.equal(f.messages('put').length,0);
 // Editing after generation must immediately invalidate replacement, while
 // keeping both the edited material and the old preview available.
 f.edit('fileText','生成后新加的重要条件');
 assert.match(f.html('fileSummary'),/未包含最新改动/);
 assert.equal(f.button('handoffSummaryUse').disabled,true);
 assert.equal(f.button('handoffSummarize').disabled,false);
 f.handoff.act('handoffSummaryUse');assert.equal(f.value('fileText'),'生成后新加的重要条件');
 f.source.turn='summary-result';f.source.key='source/summary-result';f.handoff.sync(true);
 const second=f.summarize();
 assert.notEqual(second.requestId,first.requestId);assert.equal(second.expected,'summary-result');
 assert.deepEqual(JSON.parse(JSON.stringify(second.summaryInput)),{task:'保留明确的下一步',materials:'生成后新加的重要条件'});
 assert.equal(first.summaryInput.materials,'即将由摘要归纳的完整资料');
 f.update(second,'finished',{turnId:'new-summary'});
 f.reply(f.messages('summaryRead').at(-1),{ok:true,text:'已经包括新条件的摘要'});await flush();
 assert.doesNotMatch(f.html('fileSummary'),/未包含最新改动/);
 assert.equal(f.button('handoffPut').disabled,true);
 f.handoff.act('handoffSummaryUse');
 assert.ok(f.value('fileText').endsWith('已经包括新条件的摘要'));
 assert.ok(!f.value('fileText').includes('生成后新加的重要条件'));
 assert.equal(f.value('fileNote'),'保留明确的下一步');
 assert.equal(f.button('handoffPut').disabled,false);
 assert.equal(f.messages('put').length,0);assert.equal(f.walks.length,0);
 f.handoff.act('handoffPut');
 assert.equal(f.messages('put').length,1);
 assert.match(f.messages('put')[0].text,/已经包括新条件的摘要/);
 assert.equal(f.messages('put')[0].target,f.receiver.id);
}

async function largerInputsAndLimits(){
 const f=fixture();await f.start();
 f.edit('fileNote','整');f.edit('fileText','材'.repeat(15999));
 f.handoff.act('pickRecipient',f.receiver.id);
 assert.equal(f.button('handoffPut').disabled,true); // The final handoff is still capped at 12k.
 assert.equal(f.button('handoffSummarize').disabled,false);
 const request=f.summarize();
 assert.ok(request);assert.equal(request.summaryInput.materials,'材'.repeat(15999));
 assert.equal(Buffer.byteLength(request.summaryInput.task)+Buffer.byteLength(request.summaryInput.materials),48000);
 f.update(request,'cancelled',{threadId:'',turnId:''});
 f.edit('fileText','材'.repeat(16000));
 assert.equal(f.button('handoffSummarize').disabled,true);
 assert.match(f.html('fileSummary'),/48,000/);
 f.summarize();assert.equal(f.summaries().length,1);
 f.edit('fileText','含有\0不可用字符');
 assert.equal(f.button('handoffSummarize').disabled,true);
 f.summarize();assert.equal(f.summaries().length,1);
 assert.match(f.toasts.at(-1),/不可用字符/);
}

async function appendAndOverBudget(){
 const f=fixture();await f.start();
 f.edit('fileText','必须保留的另一来源材料');f.edit('fileNote','继续执行');
 const request=f.summarize();f.update(request,'finished');
 const summary='长摘要\n'+'详'.repeat(5000)+'\n结尾也要保留';
 f.reply(f.messages('summaryRead').at(-1),{ok:true,text:summary});await flush();
 assert.equal(f.value('fileText'),'必须保留的另一来源材料');
 f.handoff.act('handoffSummaryAppend');
 const combined=f.value('fileText');
 assert.ok(combined.startsWith('必须保留的另一来源材料\n\n'));
 assert.ok(combined.endsWith(summary));
 f.handoff.act('handoffSummaryAppend');assert.equal(f.value('fileText'),combined);
 f.handoff.act('pickRecipient',f.receiver.id);
 assert.match(f.html('fileHint'),/超出/);assert.equal(f.button('handoffPut').disabled,true);
 f.handoff.act('handoffPut');assert.equal(f.messages('put').length,0);
}

async function cancellationAndReadFailure(){
 const f=fixture();await f.start();
 f.edit('fileText','取消后必须保留的手写稿');f.edit('fileNote','既定任务');
 f.handoff.act('pickRecipient',f.receiver.id);
 const request=f.summarize();f.update(request,'cancelled',{threadId:'',turnId:''});
 assert.equal(f.value('fileText'),'取消后必须保留的手写稿');
 assert.equal(f.value('fileNote'),'既定任务');assert.equal(f.button('handoffPut').disabled,false);
 assert.match(f.html('fileSummary'),/让原对话整理交接摘要/);
 assert.equal(f.messages('summaryRead').length,0);
 const retry=f.summarize();assert.notEqual(retry.requestId,request.requestId);
 f.update(retry,'finished');
 f.reply(f.messages('summaryRead').at(-1),{ok:false,error:'来源记录不完整'});await flush();
 assert.match(f.html('fileSummary'),/来源记录不完整/);
 assert.equal(f.value('fileText'),'取消后必须保留的手写稿');
 f.handoff.act('handoffSummaryRead');
 assert.equal(f.messages('summaryRead').length,2);
 assert.equal(f.messages('summaryRead').at(-1).requestId,retry.requestId);
 f.reply(f.messages('summaryRead').at(-1),{ok:true,text:'等待明确采用的摘要'});await flush();
 assert.equal(f.button('handoffPut').disabled,true);
 f.handoff.act('handoffSummaryDismiss');
 assert.equal(f.value('fileText'),'取消后必须保留的手写稿');
 assert.equal(f.button('handoffPut').disabled,false);
 assert.match(f.html('fileSummary'),/让原对话整理交接摘要/);
}

async function recoverAfterClosing(){
 const f=fixture();await f.start();
 const request=f.summarize();f.update(request,'started');f.close();
 f.update(request,'finished');
 assert.equal(f.context.panel,'');assert.equal(f.messages('summaryRead').length,0);
 const {summaryInput,...receipt}=request;
 f.live.dispatches=[{...receipt,state:'finished',threadId:f.source.id,turnId:'summary-result',at:30}];
 f.handoff.act('handoffReviewSummary',request.requestId);
 assert.equal(f.context.panel,'handoff');assert.match(f.html('fileTo'),/请选择接手人/);
 assert.equal(f.messages('summaryRead').length,1);
 assert.equal(f.messages('summaryRead')[0].requestId,request.requestId);
 f.reply(f.messages('summaryRead')[0],{ok:true,text:'回执找回的完整摘要'});await flush();
 assert.equal(f.value('fileText'),'');assert.equal(f.value('fileSummaryText'),'回执找回的完整摘要');
 f.handoff.act('handoffSummaryUse');assert.ok(f.value('fileText').endsWith('回执找回的完整摘要'));
 assert.equal(f.button('handoffPut').disabled,true);assert.equal(f.summaries().length,1);
}

async function busyAndSimulation(){
 const f=fixture();await f.start();
 f.source.state='working';f.handoff.sync(true);f.summarize();
 assert.equal(f.summaries().length,0);assert.match(f.toasts.at(-1),/空闲/);
 const demo=fixture({simulation:true});await demo.start();
 demo.edit('fileText','示例手写稿');demo.summarize();await flush();
 assert.equal(demo.sent.length,0);assert.equal(demo.value('fileText'),'示例手写稿');
 assert.match(demo.value('fileSummaryText'),/离线演示摘要/);
 assert.match(demo.value('fileSummaryText'),/示例手写稿/);
 assert.match(demo.html('fileTo'),/请选择接手人/);
 demo.handoff.act('handoffSummaryAppend');assert.ok(demo.value('fileText').startsWith('示例手写稿\n\n'));
 assert.equal(demo.sent.length,0);assert.equal(demo.walks.length,0);
}

async function synchronousDispatchFailure(){
 for(const outcome of ['refused','cancelled']){
   const f=fixture();await f.start();
   f.edit('fileText','即时失败仍保留的资料');f.edit('fileNote','继续既定任务');
   f.handoff.act('pickRecipient',f.receiver.id);
   const post=f.context.bridge.postMessage;
   f.context.bridge.postMessage=request=>{
     if(request.purpose!=='handoffSummary'){post(request);return}
     if(outcome==='refused')throw Error('disconnected bridge');
     f.sent.push(request);
     f.dispatch.receive({requestId:request.requestId,source:request.source,state:'cancelled'})
   };
   f.summarize();
   assert.equal(f.button('handoffPut').disabled,false);
   assert.equal(f.controls.get('#fileActions').launch.disabled,false);
   assert.equal(f.value('fileText'),'即时失败仍保留的资料');
   assert.equal(f.value('fileNote'),'继续既定任务');
   assert.doesNotMatch(f.html('fileSummary'),/等待确认整理|正在整理交接摘要/);
   assert.match(f.html('fileSummary'),outcome==='refused'?/未能连接到工作室/:/让原对话整理交接摘要/);
   assert.equal(f.messages('summaryRead').length,0);
   assert.equal(f.messages('put').length,0)
 }
}

module.exports={fixture,flush};
if(require.main===module)(async()=>{
 await requiredSelectionAndReview();
 await explicitAdoptionAndRegeneration();
 await largerInputsAndLimits();
 await appendAndOverBudget();
 await cancellationAndReadFailure();
 await recoverAfterClosing();
 await busyAndSimulation();
 await synchronousDispatchFailure();
 console.log('PASS handoff summaries · latest source turn, explicit review, long output, preserved edits, recovery and simulation isolation')
})().catch(error=>{console.error(error);process.exitCode=1});
