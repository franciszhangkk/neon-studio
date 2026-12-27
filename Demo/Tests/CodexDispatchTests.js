'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const crypto=require('node:crypto').webcrypto;
const window={act:(...args)=>opened.push(args)},opened=[],sent=[],locks=[],started=[],messages=[];
const live={book:{parcels:[]},dispatches:[]};
const platforms={codex:{title:'Codex'},deepseek:{title:'DeepSeek'},cindy:{title:'Cindy'},antigravity:{title:'Antigravity'}};
const host={setAttribute(){},replaceChildren(){this.textContent=''}},tip={};
const actions={querySelector:()=>null,prepend(b){this.button=b},set innerHTML(v){this.button=null}};
const context={window,crypto,live,platforms,sim:null,document:{createElement:()=>({
  isConnected:true,setAttribute(k,v){this[k]=v},addEventListener(k,f){this[k]=f}
 })},$:key=>key==='#codexDispatch'?host:key==='#fileActions'?actions:tip,
 bridge:{postMessage(x){sent.push(x)}},icon:()=>'',escapeText:s=>s,btn:(action,label)=>label,
 clock:()=>'10:25:00',employee:id=>({name:id}),toast:s=>messages.push(s)};
vm.runInNewContext(fs.readFileSync(require.resolve('../Web/codexDispatch.js'),'utf8'),context);
const dispatch=window.codexDispatch;
const setup=(p={})=>{
 actions.button=null;
 dispatch.mount({source:'codex',studio:'A',target:'to',targetName:'小林',targetStatus:'idle',targetTurn:'last',
   from:'src',sim:context.sim,enabled:true,note:'做样例',text:'接手任务\n做样例',setBusy:v=>locks.push(v),
   onStarted:r=>started.push(r),...p});
 return actions.button
};
for(const input of [{source:'gemini'},{note:'  '},{enabled:false},{targetTurn:''},
 {targetStatus:'working'},{targetStatus:'waiting'},{targetStatus:'unknown'}]){
 assert.equal(setup(input),null)
}
assert.match(setup({targetStatus:'unknown',historical:true}).innerHTML,/核对并开工/);
live.disabledSources=['codex'];assert.equal(setup(),null);
live.disabledSources=[];setup({disabled:true}).click();assert.equal(sent.length,0);
const b=setup();b.click();b.click();assert.equal(sent.length,1);
const first=sent[0];
assert.equal(first.expected,'last');assert.equal(first.action,'startCodex');
assert.equal(first.text,'接手任务\n做样例');assert.ok(!('targetName' in first));
assert.match(first.requestId,/^[a-f0-9-]{36}$/);
dispatch.receive({requestId:'other',state:'started'});assert.deepEqual(locks,[true]);
dispatch.receive({requestId:first.requestId,state:'cancelled'});assert.deepEqual(locks,[true,false]);
assert.equal(b.disabled,false);b.click();
dispatch.receive({requestId:sent[1].requestId,state:'refused',error:'忙碌'});
assert.equal(host.textContent,'忙碌');assert.equal(started.length,0);
const n=setup({target:'',targetStatus:'new'});n.click();
assert.equal(sent[2].expected,'');assert.equal(sent[2].target,'');assert.notEqual(sent[2].requestId,first.requestId);
const receipt={requestId:sent[2].requestId,studio:'A',from:'src',state:'started',threadId:'new',turnId:'turn',at:1};
dispatch.receive(receipt);dispatch.receive(receipt);
assert.equal(started.length,1);assert.equal(locks.at(-1),false);
live.dispatches=[receipt];assert.match(dispatch.records('A'),/已开工/);assert.equal(dispatch.records('B'),'');
assert.equal(dispatch.act('other',''),false);dispatch.act('codexResult',receipt.requestId);
assert.deepEqual(opened,[['open','new']]);
live.book.parcels=[{studio:'A',id:'new',turn:'other',key:'new/other'}];
receipt.state='finished';assert.doesNotMatch(dispatch.records('A'),/查看交付/);
live.book.parcels.push({studio:'A',id:'new',turn:'turn',key:'new/turn'});
assert.match(dispatch.records('A'),/查看交付/);dispatch.act('codexResult',receipt.requestId);
assert.deepEqual(opened.at(-1),['delivery','new/turn']);
context.sim={};assert.equal(dispatch.records('A'),'');setup().click();assert.equal(sent.length,3);
assert.equal(started.length,2);

const target='deepseek:session-abc';
const deep={source:'deepseek',target,targetTurn:'1'};
setup(deep).click();assert.equal(started.at(-1).threadId,target);
setup({...deep,target:''}).click();assert.equal(started.at(-1).threadId,'new/deepseek');
assert.match(messages.at(-1),/未调用 DeepSeek/);assert.equal(sent.length,3);
context.sim=null;
live.disabledSources=['deepseek'];assert.equal(setup(deep),null);assert.ok(setup());
live.disabledSources=[];
assert.equal(setup({...deep,targetStatus:'working'}),null);
assert.match(tip.textContent,/忙.*DeepSeek/);
assert.equal(setup({...deep,targetStatus:'waiting'}),null);
assert.equal(setup({...deep,targetStatus:'unknown'}),null);
assert.match(setup({...deep,targetStatus:'unknown',historical:true}).innerHTML,/核对并开工/);
assert.match(tip.textContent,/DeepSeek 额度/);

// Drive both actions through the actual handoff form and project index. No
// native mailbox, approval UI or model is available in this test.
const controls={'#codexDispatch':host,'#fileActions':actions,'#fileTo':{},'#fileHint':{},'#fileParts':{}};
const formButtons=new Map();
const sender={id:'src',key:'src/turn',studio:'A',source:'codex',state:'working',turn:'turn'};
const receiver={id:target,studio:'A',source:'deepseek',state:'done',turn:'1'};
const events={},walks=[];
live.book.parcels=[];live.rows=[sender,receiver];
live.discussionStatus={collaboration:{projects:[{studio:'A',active:true}]}};
context.document.addEventListener=(k,f)=>{events[k]=f};
context.document.querySelectorAll=()=>[];
Object.assign(context,{WorkFiles:require('../Web/workFiles.js'),TextEncoder,data:()=>live,people:live.rows,
  scene:{handoff:args=>walks.push(args)},panel:'',loungeOpen:false,avatar:()=>'',portraits(){},
  btn:(action,label,key,style,disabled)=>{formButtons.set(action,{label,disabled,key});return label},
  renderPanel(){if(context.panel==='handoff')window.studioHandoff.mount()},
  $:key=>controls[key]||tip,setTimeout:()=>0,clearTimeout(){}});
vm.runInNewContext(fs.readFileSync(require.resolve('../Web/handoff.js'),'utf8'),context);
const handoff=window.studioHandoff;
const edit=(id,value)=>events.input({target:{id,value}});
const requests=()=>sent.filter(x=>x.action==='startDeepSeek');
handoff.act('handoffStart',sender.key);
edit('fileText','材料');assert.equal(actions.button,null);
edit('fileNote','检查结果');
assert.match(controls['#fileTo'].innerHTML,/请选择接手人/);
assert.equal(actions.button,null);assert.equal(formButtons.get('handoffPut').disabled,true);
assert.equal(formButtons.get('handoffCopy').disabled,false);
const beforeSelection=sent.length;
handoff.act('handoffPut');
assert.equal(sent.length,beforeSelection);assert.match(messages.at(-1),/请先选择接手人/);
handoff.act('fileChoose');handoff.act('fileBack');
assert.match(controls['#fileTo'].innerHTML,/请选择接手人/);
assert.equal(actions.button,null);
handoff.act('pickRecipient',target);
assert.match(actions.button['aria-label'],/DeepSeek 原对话/);
// Manual permission overrides the legacy meeting list in either direction.
live.projectAccess=[];
handoff.sync(true);assert.equal(actions.button,null);
live.projectAccess=[{studio:'A',active:true}];
live.discussionStatus.collaboration.projects=[];
handoff.sync(true);assert.match(actions.button['aria-label'],/DeepSeek 原对话/);
delete live.projectAccess;
live.discussionStatus.collaboration.projects=[{studio:'A',active:true}];
receiver.state='working';receiver.turn='2';handoff.sync(true);assert.equal(actions.button,null);
receiver.state='done';handoff.sync(true);
actions.button.click();actions.button.click();
handoff.act('handoffPut');
assert.equal(requests().length,1);assert.equal(walks.length,0);
const resume=requests()[0];
assert.equal(resume.source,'deepseek');assert.equal(resume.target,target);assert.equal(resume.expected,'2');
assert.equal(resume.from,'src');assert.match(resume.text,/检查结果.*材料/s);
const result={...resume,at:1,state:'started',threadId:target,turnId:'3'};
dispatch.receive({...result,source:'codex'});assert.equal(walks.length,0);
dispatch.receive(result);dispatch.receive(result);
assert.equal(walks.length,1);assert.equal(walks[0].to.id,target);assert.equal(walks[0].to.source,'deepseek');
assert.match(messages.at(-1),/DeepSeek 已开工/);
live.dispatches=[result,receipt];
assert.match(dispatch.records('A'),/自动派工.*DeepSeek.*打开应用.*Codex/);
dispatch.act('codexResult',resume.requestId);assert.deepEqual(opened.at(-1),['open',target]);
live.book.parcels=[{studio:'A',id:target,turn:'2',key:target+'/2'}];
assert.doesNotMatch(dispatch.records('A'),/查看交付/);
live.book.parcels.push({studio:'A',id:target,turn:'3',key:target+'/3'});
dispatch.act('codexResult',resume.requestId);assert.deepEqual(opened.at(-1),['delivery',target+'/3']);
dispatch.receive({...result,state:'attention'});assert.match(messages.at(-1),/DeepSeek 派工/);
handoff.act('handoffStart',sender.key);handoff.act('pickRecipient','new:deepseek');
edit('fileNote','检查新稿');assert.match(actions.button['aria-label'],/新建 DeepSeek/);
actions.button.click();assert.equal(requests().length,2);
const fresh=requests()[1];
assert.equal(fresh.target,'');assert.equal(fresh.expected,'');
dispatch.receive({...fresh,state:'started',threadId:'deepseek:session-new',turnId:'1'});
assert.equal(walks.length,2);assert.equal(walks[1].to.id,'deepseek:session-new');
assert.equal(walks[1].to.source,'deepseek');

// A Cindy turn is the user's message ID. It can contain letters, dashes and
// underscores. Keep it unchanged when selecting a live or historical employee.
const cindy={id:'cindy:project-task',studio:'A',source:'cindy',state:'waiting',turn:'msg_a-11'};
const cindyRequests=()=>sent.filter(x=>x.action==='startCindy');
live.book.parcels=[];live.rows=[sender,cindy];
handoff.act('handoffStart',sender.key);
handoff.act('pickRecipient',cindy.id);
edit('fileText','待确认的版本');assert.equal(actions.button,null);
edit('fileNote','检查表格');assert.equal(actions.button,null);
assert.match(tip.textContent,/等你确认.*Cindy/);
cindy.state='done';live.disabledSources=['cindy'];handoff.sync(true);assert.equal(actions.button,null);
live.disabledSources=[];handoff.sync(true);
assert.match(actions.button['aria-label'],/Cindy 原对话/);
actions.button.click();actions.button.click();assert.equal(cindyRequests().length,1);
const request=cindyRequests()[0];
assert.equal(request.source,'cindy');assert.equal(request.expected,cindy.turn);assert.equal(request.target,cindy.id);
const refusal='请在 Cindy 更新霓虹工作室插件。';
dispatch.receive({requestId:request.requestId,source:'cindy',state:'refused',error:refusal});
assert.equal(host.textContent,refusal);assert.equal(actions.button.disabled,false);
assert.equal(walks.length,2);
live.rows=[sender];live.book.parcels=[{...cindy,key:cindy.id+'/'+cindy.turn}];handoff.sync(true);
assert.match(actions.button.innerHTML,/核对并开工/);
actions.button.click();
const retry=cindyRequests()[1];
assert.notEqual(retry.requestId,request.requestId);
assert.equal(retry.text,request.text);assert.equal(retry.expected,cindy.turn);
const cindyResult={...retry,state:'started',at:2,threadId:cindy.id,turnId:'msg_b-22'};
dispatch.receive(cindyResult);assert.equal(walks.length,3);
assert.equal(walks.at(-1).to.id,cindy.id);assert.match(messages.at(-1),/Cindy 已开工/);
live.dispatches=[cindyResult,result,receipt];
assert.match(dispatch.records('A'),/Cindy.*打开对话.*DeepSeek.*Codex/);
dispatch.act('codexResult',retry.requestId);assert.deepEqual(opened.at(-1),['open',cindy.id]);
const key=cindy.id+'/'+cindyResult.turnId;
live.book.parcels.push({...cindy,turn:cindyResult.turnId,key});
dispatch.act('codexResult',retry.requestId);assert.deepEqual(opened.at(-1),['delivery',key]);
handoff.act('handoffStart',sender.key);handoff.act('pickRecipient','new:cindy');
edit('fileNote','准备新表');assert.match(actions.button['aria-label'],/新建 Cindy/);
actions.button.click();assert.equal(cindyRequests().length,3);
const cindyNew=cindyRequests()[2];assert.equal(cindyNew.target,'');assert.equal(cindyNew.expected,'');
dispatch.receive({...cindyNew,state:'started',threadId:'cindy:new-task',turnId:'first-msg'});
assert.equal(walks.length,4);assert.equal(walks.at(-1).to.id,'cindy:new-task');assert.equal(walks.at(-1).to.source,'cindy');

// Antigravity identifies a turn by the first user step. It starts at "0"
// and later steps need not be consecutive. Never replace that ID with a count.
const ag={id:'antigravity:'+crypto.randomUUID(),studio:'A',source:'antigravity',state:'working',turn:'0'};
const agRequests=()=>sent.filter(x=>x.action==='startAntigravity');
live.rows=[sender,ag];live.book.parcels=[];
handoff.act('handoffStart',sender.key);
handoff.act('pickRecipient',ag.id);
edit('fileNote','请继续上次的设计');
for(const state of ['working','waiting','activity']){
 ag.state=state;handoff.sync(true);assert.equal(actions.button,null)
}
ag.state='done';live.disabledSources=['antigravity'];handoff.sync(true);assert.equal(actions.button,null);
live.disabledSources=[];handoff.sync(true);
assert.match(actions.button['aria-label'],/Antigravity 原对话/);
actions.button.click();actions.button.click();assert.equal(agRequests().length,1);
const agResume=agRequests()[0];
assert.equal(agResume.source,'antigravity');assert.equal(agResume.target,ag.id);assert.equal(agResume.expected,'0');
const agResult={...agResume,state:'started',at:3,threadId:ag.id,turnId:'7'};
dispatch.receive({...agResult,source:'codex'});assert.equal(walks.length,4);
dispatch.receive(agResult);dispatch.receive(agResult);
assert.equal(walks.length,5);assert.equal(walks.at(-1).to.id,ag.id);
assert.match(messages.at(-1),/Antigravity 已开工/);
live.dispatches=[agResult,cindyResult,result,receipt];
live.book.parcels=[{...ag,key:ag.id+'/0'}];
assert.match(dispatch.records('A'),/Antigravity.*打开应用.*Cindy.*DeepSeek.*Codex/);
dispatch.act('codexResult',agResume.requestId);assert.deepEqual(opened.at(-1),['open',ag.id]);
live.book.parcels.push({...ag,key:ag.id+'/7',turn:'7'});
dispatch.act('codexResult',agResume.requestId);assert.deepEqual(opened.at(-1),['delivery',ag.id+'/7']);
handoff.act('handoffStart',sender.key);handoff.act('pickRecipient','new:antigravity');
edit('fileText','参考稿');assert.equal(actions.button,null);
edit('fileNote','开始新版本');assert.match(actions.button['aria-label'],/新建 Antigravity/);
actions.button.click();assert.equal(agRequests().length,2);
const agNew=agRequests()[1],threadId='antigravity:'+crypto.randomUUID();
assert.equal(agNew.target,'');assert.equal(agNew.expected,'');
dispatch.receive({...agNew,state:'started',threadId,turnId:'0'});
assert.equal(walks.length,6);assert.equal(walks.at(-1).to.id,threadId);assert.equal(walks.at(-1).to.source,'antigravity');
context.sim={};
setup({source:'antigravity',target:'check',targetTurn:'one'}).click();assert.equal(started.at(-1).threadId,'check');
setup({source:'antigravity',target:''}).click();assert.equal(started.at(-1).threadId,'new/antigravity');
assert.match(messages.at(-1),/未调用 Antigravity/);assert.equal(agRequests().length,2);
context.sim=null;
assert.equal(sent.some(x=>x.action==='handoff'&&x.value==='put'),false);
// Opening another draft must not reuse a prior target or pick the first
// same-platform conversation. Copying remains independent of recipient choice.
live.rows=[sender,{...receiver,id:'codex-other',source:'codex'},receiver];live.book.parcels=[];
handoff.act('handoffStart',sender.key);edit('fileNote','留作参考');
assert.match(controls['#fileTo'].innerHTML,/请选择接手人/);
assert.equal(actions.button,null);assert.equal(formButtons.get('handoffPut').disabled,true);
handoff.act('handoffCopy');
const copied=sent.at(-1);
assert.equal(copied.action,'handoff');assert.equal(copied.value,'copy');
assert.match(copied.text,/留作参考/);assert.equal(copied.target,undefined);
handoff.receive({token:copied.token,ok:true});

// Summary work belongs to the original conversation. It is independent of
// recipient selection and must retain its callback through the completed turn.
const updates=[],summaryInput={task:'  保留换行与空格\n继续验收  ',materials:'用户选中的材料\n来自另一份交付'},
 summaryOptions={studio:'A',from:sender.id,source:'codex',expected:sender.turn,summaryInput,onUpdate:r=>updates.push(r)};
const beforeSummary={sent:sent.length,started:started.length,walks:walks.length,locks:locks.length,panel:context.panel};
const summaryId=dispatch.summarize({...summaryOptions,target:'another-chat',text:'must not be transmitted'});
assert.ok(summaryId);
assert.match(controls['#fileTo'].innerHTML,/请选择接手人/);
assert.equal(sent.length,beforeSummary.sent+1);
const summaryRequest=sent.at(-1);
assert.deepEqual(JSON.parse(JSON.stringify(summaryRequest)),{
 action:'startCodex',source:'codex',studio:'A',from:sender.id,target:sender.id,
 expected:sender.turn,requestId:summaryId,purpose:'handoffSummary',summaryInput
});
assert.notEqual(summaryRequest.summaryInput,summaryInput);
const submittedInput=JSON.stringify(summaryRequest.summaryInput);
summaryInput.task='后来修改的任务';summaryInput.materials='后来修改的资料';
assert.equal(JSON.stringify(summaryRequest.summaryInput),submittedInput);
assert.equal(dispatch.summarize(summaryOptions),'');assert.equal(sent.length,beforeSummary.sent+1);
dispatch.receive({requestId:summaryId,source:'cindy',state:'started'});
dispatch.receive({requestId:summaryId,state:'started'});
dispatch.receive({requestId:summaryId,source:'codex',state:'started',threadId:'another-chat'});
dispatch.receive({requestId:summaryId,source:'codex',state:'unrecognized'});
assert.equal(updates.length,0);
const summaryReceipt={...summaryRequest,at:10,state:'started',threadId:sender.id,turnId:'summary-turn'};
dispatch.receive(summaryReceipt);assert.equal(updates.length,1);
assert.equal(updates[0].turnId,'summary-turn');
live.dispatches=[summaryReceipt,receipt];
assert.match(dispatch.records('A'),/派工与摘要.*交接摘要.*正在整理/);
assert.doesNotMatch(dispatch.records('A'),/查看摘要并交接/);
summaryReceipt.state='finished';dispatch.receive(summaryReceipt);dispatch.receive(summaryReceipt);
assert.equal(updates.length,2);assert.equal(updates[1].state,'finished');
assert.equal(context.panel,beforeSummary.panel);
assert.equal(started.length,beforeSummary.started);assert.equal(walks.length,beforeSummary.walks);
assert.equal(locks.length,beforeSummary.locks);
assert.match(dispatch.records('A'),/摘要待核对.*查看摘要并交接/);
assert.equal(formButtons.get('handoffReviewSummary').key,summaryId);
assert.equal(dispatch.act('handoffReviewSummary',summaryId),false);
dispatch.act('codexResult',summaryId);assert.deepEqual(opened.at(-1),['open',sender.id]);
assert.equal(dispatch.records('other-project'),'');

// Every early exit must avoid the bridge; a cancelled/failed attempt may be
// retried explicitly, but may never restart or send again on its own.
const beforeInvalid=sent.length;
for(const invalid of [{studio:''},{from:''},{expected:''},{source:'gemini'},{onUpdate:null}]){
 assert.equal(dispatch.summarize({...summaryOptions,...invalid}),'')
}
for(const summaryInput of [undefined,null,[],{},
 {task:'missing materials'},{task:0,materials:''},{task:'',materials:null},
 {task:'',materials:'',extra:'not allowed'},
 Object.assign(Object.create({task:'inherited'}),{materials:''}),
 {task:'\0',materials:''},{task:'',materials:'embedded\0material'},
 {task:'a',materials:'b'.repeat(48000)},
 {task:'',materials:'中'.repeat(16001)}]){
 assert.equal(dispatch.summarize({...summaryOptions,summaryInput}),'')
}
live.disabledSources=['codex'];assert.equal(dispatch.summarize(summaryOptions),'');live.disabledSources=[];
context.sim={};assert.equal(dispatch.summarize(summaryOptions),'');assert.equal(dispatch.records('A'),'');context.sim=null;
const bridge=context.bridge;context.bridge=null;assert.equal(dispatch.summarize(summaryOptions),'');context.bridge=bridge;
assert.equal(sent.length,beforeInvalid);
for(const summaryInput of [
 {task:'',materials:''},{task:'任务',materials:'资料'.repeat(2500)},
 {task:'a'.repeat(24000),materials:'b'.repeat(24000)},
 {task:'',materials:'中'.repeat(16000)}]){
 const id=dispatch.summarize({...summaryOptions,summaryInput});
 assert.ok(id);assert.deepEqual(JSON.parse(JSON.stringify(sent.at(-1).summaryInput)),summaryInput);
 dispatch.receive({requestId:id,source:'codex',state:'cancelled'})
}
for(const state of ['cancelled','refused','failed','interrupted','attention','unknown']){
 const count=updates.length,id=dispatch.summarize(summaryOptions);
 assert.ok(id);
 dispatch.receive({requestId:id,source:'codex',state,error:'摘要未完成'});
 assert.equal(updates.length,count+1);assert.equal(updates.at(-1).state,state);
 dispatch.receive({requestId:id,source:'codex',state:'finished'});assert.equal(updates.length,count+1)
}
const beforeBroken=updates.length;
context.bridge={postMessage(){throw Error('offline')}};
assert.ok(dispatch.summarize(summaryOptions));
assert.equal(updates.length,beforeBroken+1);assert.equal(updates.at(-1).state,'refused');
context.bridge=bridge;
for(const [source,from,expected,action] of [
 ['deepseek',target,'0','startDeepSeek'],['cindy',cindy.id,'msg_a-11','startCindy'],
 ['antigravity',ag.id,'0','startAntigravity']
]){
 const id=dispatch.summarize({...summaryOptions,source,from,expected});
 assert.ok(id);assert.equal(sent.at(-1).action,action);assert.equal(sent.at(-1).target,from);
 assert.equal(sent.at(-1).expected,expected);assert.equal(sent.at(-1).text,undefined);
 dispatch.receive({requestId:id,source,state:'cancelled'})
}
console.log('PASS Codex, DeepSeek, Cindy and Antigravity dispatch UI · drafts, summary lifecycle, receipts, guards, walks and replay isolation');
