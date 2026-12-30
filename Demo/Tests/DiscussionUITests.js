'use strict';
// Run the same panel renderer and floor planner as the WKWebView. Mocks cover
// only DOM output, timers and the native bridge, never a live model or account.
const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const views=new Map(),events={},requests=[],timers=new Map();
const noop=()=>{},selection={isCollapsed:true};
let serial=0;
function element(id){
 if(id==='#product')return null;
 if(!views.has(id))views.set(id,{
   style:{setProperty:noop},classList:{toggle:noop},replaceChildren(){this.innerHTML=''},
   querySelector(){return this.chat},get innerHTML(){return this.html},
   set innerHTML(html){
     this.html=html;
     this.chat=html.includes('class="messages"')?
       {scrollTop:0,clientHeight:120,scrollHeight:html.length,contains:()=>true}:null
   }
 });
 return views.get(id)
}
const ctx=vm.createContext({
  document:{querySelector:element,querySelectorAll:()=>[],addEventListener:(k,fn)=>{
    const previous=events[k];
    events[k]=e=>{previous?.(e);fn(e)}
  }},
  addEventListener:noop,getSelection:()=>selection,scene:new Proxy({},{get:()=>noop}),URL,
  webkit:{messageHandlers:{office:{postMessage:m=>requests.push(m)}}},
  setTimeout:fn=>{timers.set(++serial,fn);return serial},clearTimeout:n=>timers.delete(n)
});
ctx.window=ctx;
const run=code=>vm.runInContext(code,ctx);
for(const f of ['floor','leisure','loungePanel','usage','geminiModels','cindyModels','markdown-it.min','chatMarkdown','requests','triggerPolicy','meetingStrategy','meetingMenu','studio'])run(fs.readFileSync(path.join(__dirname,'../Web/'+f+'.js'),'utf8'));
const panel=element('#panel'),act=ctx.act;
const speeches=()=>panel.innerHTML.match(/class="speech"/g)?.length||0;
const feed=(rows,parcels=[])=>ctx.studioFeed({
 rows,book:{...run('blank()'),parcels,recent:['city'],themes:{city:1}},
 online:[...new Set(['codex',...rows.filter(r=>!r.guest).map(r=>r.source)])],names:{city:'城市'}
});
feed([]);
act('studios');
assert.match(panel.innerHTML,/体验跨平台讨论/);
for(const provider of ['gemini','cindy']){
 const name=provider==='gemini'?'Gemini':'Cindy';
 act('discussionDemo',provider);
 assert.equal(run('panel'),'conference');
 assert.equal(run('plan.meetings[0].team.length'),2);
 assert.equal(run('plan.managers.length'),1);
 assert.equal(run('software(plan.meetings[0].team[1]).title'),name);
 assert.equal(speeches(),1);
 assert(panel.innerHTML.includes('等待 '+name+' 回复'));
 const advance=timers.get(run('replayTimer'));advance();
 assert.equal(speeches(),2);
 assert(panel.innerHTML.includes('已收到回复'));
 act('close');act('meetings');
 assert.equal(speeches(),2);
 act('person','guest:demo/lead');
 assert.equal(speeches(),2);
 act('person','lead/lead');assert.match(panel.innerHTML,/旁听讨论/);
 act('discussion','lead/lead');act('next');act('next');act('next');
 assert.equal(run('plan.meetings.length'),0);
 assert.equal(speeches(),5);assert.match(panel.innerHTML,/已散会/);
 act('next');assert.equal(speeches(),5);assert.match(panel.innerHTML,/查看结果/);
 act('delivery','lead/lead');assert.match(panel.innerHTML,/查看会议记录/);
 act('archive','lead/lead');act('common','common/0');assert.match(panel.innerHTML,/最近的跨平台讨论/);
 act('discussion','lead/lead');assert.equal(speeches(),5);
 act('replay');assert.equal(run('live.book.credits'),0);assert.equal(run('sim'),null)
}
act('discussionDemo','team');
assert.equal(run('plan.meetings[0].team.length'),2);
assert.match(panel.innerHTML,/Cindy · 发起人/);
assert.match(panel.innerHTML,/等待 Gemini 回复/);
act('next');act('next');
assert.equal(run('plan.meetings[0].team.length'),3);
assert.equal(run('plan.managers.length'),1);
assert.match(panel.innerHTML,/C · Cindy × Gemini × Codex/);
assert.match(panel.innerHTML,/等待 Codex 回复/);
act('next');act('next');
assert.equal(speeches(),5);
assert.match(panel.innerHTML,/Cindy · 结论/);
act('next');act('delivery','lead/lead');
assert.match(panel.innerHTML,/查看会议记录.*Cindy × Gemini × Codex/);
act('replay');
assert.equal(requests.length,1); // 'ready' only
const job=(id,turn,parent='')=>({id,turn,parent,studio:'city',state:'working',source:'codex',step:'检查',at:3,start:1,log:[]});
const msg=(speaker,text)=>({speaker,text,at:5});
{
 const brief=run('meetingBrief');
 const topic='提醒方式',host='cindy';
 const lines=[
   msg(host,'如何提醒？'),msg('gemini','先显示角标。'),
   msg(host,'多人同时等待呢？'),msg('codex','合并为一条。'),
   msg(host,'如何区分优先级？'),msg('gemini','审批排在前面。'),
   msg(host,'采用合并提醒，审批优先。')
 ];
 function check(state,count,kind){
   const messages=lines.slice(0,count),last=messages.at(-1);
   const actual=brief({topic,host,state,messages});
   assert.deepEqual({...actual},{topic,kind,speaker:last.speaker,excerpt:last.text})
 }
 check('asking',1,'question');
 check('replied',2,'opinion');
 check('asking',3,'question');
 check('replied',4,'opinion');
 check('asking',5,'question');
 check('replied',6,'opinion');
 // A guest may have the last word if the meeting times out after a reply.
 check('closed',4,'opinion');
 check('closed',6,'opinion');
 check('closed',7,'conclusion');
 const reply=text=>brief({topic,host,state:'replied',messages:[lines[0],msg('gemini',text)]});
 const short='若尚未验证兼容性，就不要扩大试用。';
 const answer='观点：'+short+'\n理由：旧设备可能无法使用。\n建议先做小范围测试。';
 assert.deepEqual({...reply(answer)},{topic,kind:'opinion',speaker:'gemini',excerpt:short,authored:true});
 assert.equal(ctx.briefByline(reply(answer)),'Gemini · 观点');
 assert.equal(ctx.briefByline(reply('先试用。')),'Gemini · 意见摘录');
 assert.equal(reply('**观点：** '+short+'\r\n理由见下。').excerpt,short);
 assert.equal(reply('观点: 仅当条件 A 与 B 都满足时才通过。\n优先验证 A。').excerpt,'仅当条件 A 与 B 都满足时才通过。');
 assert.equal(reply('观点：'+('字'.repeat(23))+'。\n后续理由').excerpt,'字'.repeat(23)+'。');
 for(const bad of ['观点：','观点：先上线，','观点：先上线。但仅限内测。','观点：'+('字'.repeat(24))+'。','观点：见 /Users/example/doc','观点：<script>bad</script>','观点：见 https://example.org/']){
   const missing=reply(bad+'\n详细分析。');
   assert.equal(missing.excerpt,'');
   assert(!missing.authored);
 }
 const guest=msg('gemini',answer);
 const closed=brief({topic,host,state:'closed',messages:[lines[0],guest]});
 assert.equal(closed.kind,'opinion');assert.equal(closed.authored,true);
 assert.equal(guest.text,answer);
 const decision=brief({topic,host,state:'closed',messages:[lines[0],guest,msg(host,'决定先试用。')]});
 assert.equal(decision.kind,'conclusion');assert.equal(decision.excerpt,'决定先试用。');
 const followUp=brief({topic,host,state:'asking',messages:[lines[0],guest,lines[2]]});
 assert.equal(followUp.excerpt,lines[2].text);assert(!followUp.authored);
 assert.equal(reply('先不要扩大。\n观点：可以扩大。').excerpt,'先不要扩大。');
 assert.equal(reply('观点：不要直接批准。\n理由：版本 1.2 仍在测试。').excerpt,'不要直接批准。');
 assert.equal(reply('好的。**不建议**弹窗。也可以改用角标。').excerpt,'不建议弹窗。');
 assert.equal(reply('见 /Users/example/本地任务.md').excerpt,'');
 assert.equal(reply('建议看 https://example.org/demo').excerpt,'');
 assert.equal(reply('这里是 `command`').excerpt,'');
 assert.equal(Array.from(reply('🌠'.repeat(70)).excerpt).length,48);
 assert.equal(brief({topic,host,state:'asking',messages:[msg(host,'我想显示角标。你觉得可行吗？')]}).excerpt,'你觉得可行吗？');
 const interrupted=brief({topic,host,state:'failed',messages:[...lines.slice(0,3),msg('system','讨论中断')]});
 assert.equal(interrupted.kind,'failed');
 assert.equal(interrupted.topic,topic);
 for(const empty of [null,undefined,{},...['','  \n ',undefined].map(topic=>({topic,host,state:'closed',messages:lines}))]){
   assert.equal(brief(empty),null)
 }
 console.log('PASS meeting briefs for follow-ups, latest opinions, explicit conclusions, automatic closure and interruption');
}
{
 const trio={id:'trio',host:'gemini',mode:'C',provider:'codex',guests:['codex','cindy'],target:'cindy',
   guestIDs:{codex:'guest:trio',cindy:'guest:trio:cindy'},state:'asking',topic:'两个方案的取舍',
   messages:[msg('gemini','请提供建议'),msg('codex','可以先试用'),msg('gemini','有没有遗漏？')],at:5};
 const host={...job('antigravity:s','1'),source:'antigravity',discussion:trio};
 const guests=trio.guests.map(guest=>({...job(trio.guestIDs[guest],'1',host.id),source:guest,guest}));
 const unrelated={...guests[0],id:'guest:unknown'};
 feed([host,...guests,unrelated]);
 assert.equal(run('plan.meetings[0].team.length'),3);
 assert.equal(run('plan.managers[0].source'),'antigravity');
 assert.equal(run('people.find(p=>p.id==="guest:unknown").meetingIndex'),-1);
 act('person','guest:trio:cindy/1');
 assert.match(panel.innerHTML,/C · Gemini × Codex × Cindy/);
 assert.match(panel.innerHTML,/Gemini · 发起人/);
 assert.match(panel.innerHTML,/等待 Cindy 回复/);
 const reply={...trio,state:'replied',messages:[...trio.messages,msg('cindy','需要边界条件测试')]};
 feed([{...host,discussion:reply},...guests]);
 assert.equal(speeches(),4);
 const again={...reply,state:'asking',target:'codex',messages:[...reply.messages,msg('gemini','如何测试？')]};
 feed([{...host,discussion:again},...guests]);
 assert.match(panel.innerHTML,/等待 Codex 回复/);
 assert.equal(speeches(),5);
 act('close');
}
const d={id:'d',guestID:'guest:d',provider:'gemini',topic:'<img src=x>',state:'asking',messages:[msg('codex','<b>提问</b>')],at:5};
const lead={...job('a','t'),discussion:d};
const guest={...job('guest:d','x','a'),guest:'gemini',source:'antigravity'};
const unrelated={...job('else','t','a'),source:'antigravity'};
feed([lead,guest,unrelated]);
assert.equal(run('plan.meetings[0].team.length'),2);
assert.equal(run('people.find(p=>p.id==="else").meetingIndex'),-1);
act('conference',run('plan.meetings[0].id'));
assert.doesNotMatch(panel.innerHTML,/<img|<b>提问/);
assert.match(panel.innerHTML,/&lt;img src=x&gt;/);
assert.equal(speeches(),1);
const d2={...d,state:'replied',messages:[...d.messages,{...msg('gemini','&建议'),model:'gemini-4-neon-high'}]};
feed([{...lead,discussion:d2},guest]);
assert.equal(speeches(),2);assert.match(panel.innerHTML,/&amp;建议/);
assert.match(panel.innerHTML,/gemini-4-neon-high/);
assert.equal(panel.chat.scrollTop,panel.chat.scrollHeight);
panel.chat.scrollTop=31;
selection.isCollapsed=false;
const d3={...d2,state:'asking',messages:[...d2.messages,msg('codex','追问')]};
feed([{...lead,discussion:d3},guest]);
assert.equal(speeches(),2);
selection.isCollapsed=true;events.selectionchange();
assert.equal(speeches(),3);assert.equal(panel.chat.scrollTop,31);
const result={...lead,key:'a/t',state:'done',read:true,discussion:{...d3,state:'failed',
    messages:[...d3.messages,msg('system','<script>bad</script>')]}};
const replacement={...job('a','t2'),discussion:{...d,id:'e',guestID:'guest:e',topic:'另一轮'}};
feed([replacement,{...guest,id:'guest:e'}],[result]);
assert.equal(speeches(),3);assert.match(panel.innerHTML,/讨论未完成/);
assert.doesNotMatch(panel.innerHTML,/<script>|另一轮/);
act('delivery','a/t');assert.match(panel.innerHTML,/查看会议记录/);
act('discussion','a/t');assert.equal(speeches(),3);
act('conference',run('plan.meetings[0].id'));assert.match(panel.innerHTML,/另一轮/);
act('close');assert.equal(panel.innerHTML,'');
const opusFeed=(cindy,cindyRoute,cindyUnified=true)=>ctx.studioFeed({
 rows:[],book:run('blank()'),online:[],names:{},cindyBridge:true,discussionStatus:{cindy,cindyMode:'opus',cindyRoute,cindyUnified}
});
act('sources');
assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"|导入霓虹工作室插件/);
act('sourceDetail','cindy');
assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"/);
act('sourceAdvanced','cindy');
assert.equal((panel.innerHTML.match(/data-do="cindySetup"/g)||[]).length,1);
assert.match(panel.innerHTML,/导入霓虹工作室插件/);
opusFeed(true,'ready',false);
assert.match(panel.innerHTML,/更新霓虹工作室插件/);
assert.equal((panel.innerHTML.match(/data-do="cindySetup"/g)||[]).length,1);
act('close');
opusFeed(false,'SHARE');act('sources');
assert.doesNotMatch(panel.innerHTML,/请检查 Claude-UG 分享|讨论模型|自动邀请|discussionPause|enableProject|discussionDemo/);
assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"|审批提醒已接入/);
const baseSetupCount=requests.length;
act('cindySetup');assert.equal(requests.length,baseSetupCount);
act('sourceAdvanced','cindy');
assert.equal((panel.innerHTML.match(/data-do="cindySetup"/g)||[]).length,1);
assert.doesNotMatch(panel.innerHTML,/导入讨论插件|data-do="cindyModels"/);
act('cindySetup');assert.equal(requests.at(-1).action,'cindySetup');
assert.match(panel.innerHTML,/审批提醒<\/strong><span>已接入/);
act('meetings');act('meetingModels');assert.match(panel.innerHTML,/请检查 Claude-UG 分享/);
opusFeed(true,'ready');
assert.match(panel.innerHTML,/Opus 5.5 · 已找到分享/);
act('close');
const shared={...d,provider:'cindy',state:'replied',messages:[...d.messages,{...msg('cindy','建议'),model:'Opus 5.5'}]};
feed([{...lead,discussion:shared},{...guest,guest:'cindy',source:'cindy'}]);
act('discussion','a/t');
assert.match(panel.innerHTML,/Cindy · Opus 5.5/);
const newReply={...shared,messages:[...d.messages,{...msg('cindy','建议'),model:'Cindy <Studio> 4'}]};
feed([{...lead,discussion:newReply},{...guest,guest:'cindy',source:'cindy'}]);
assert.match(panel.innerHTML,/Cindy &lt;Studio&gt; 4/);
console.log('PASS Codex + Gemini/Cindy, live updates, scroll, text escaping, replay, receipt and turn isolation');

act('close');
const low='gemini-4-neon-low',high='gemini-4-neon-high',other='gemini-3-flash';
const geminiStatus=(geminiModel='',geminiModelError=false)=>ctx.studioFeed({
 rows:[],book:run('blank()'),names:{},online:[],discussionStatus:{gemini:true,geminiModel,geminiModelError}
});
const list={models:[high,low,other],automatic:low,error:'',saved:false};
geminiStatus();act('meetings');act('meetingModels');
assert.match(panel.innerHTML,/讨论模型.*自动选择/);
act('geminiModels');
assert.equal(requests.at(-1).action,'geminiModels');
assert.match(panel.innerHTML,/正在读取/);
ctx.geminiModelFeed(list);
assert.match(panel.innerHTML,/Gemini 4 Neon/);
assert.match(panel.innerHTML,/gemini-3-flash/);
assert.equal((panel.innerHTML.match(/data-do="geminiChoose"/g)||[]).length,4);
act('geminiChoose','gemini-4-not-listed');
assert.equal(requests.at(-1).action,'geminiModels');
act('geminiChoose',high);
assert.equal(requests.at(-1).value,high);
assert.equal(requests.at(-1).action,'geminiModel');
geminiStatus(high);ctx.geminiModelFeed({...list,saved:true});
assert.match(panel.innerHTML,/data-key="gemini-4-neon-high"[^>]*aria-pressed="true"/);
act('meetingModels');assert.match(panel.innerHTML,/Gemini 4 Neon High/);
act('geminiModels');ctx.geminiModelFeed({...list,models:[low]});
assert.match(panel.innerHTML,/指定型号已不可用/);
assert.equal(requests.at(-1).action,'geminiModels');
act('geminiChoose','');
assert.equal(requests.at(-1).value,'');
geminiStatus();ctx.geminiModelFeed({...list,saved:true});
geminiStatus(null,true);assert.match(panel.innerHTML,/设置读取失败/);
ctx.geminiModelFeed({models:[],error:'查询失败',automatic:'',saved:false});
assert.match(panel.innerHTML,/查询失败/);
assert.match(panel.innerHTML,/重新登录 Gemini/);
act('close');act('replay');
const before=requests.length;
act('geminiModels');act('geminiChoose',low);
assert.equal(requests.length,before);
console.log('PASS Gemini model picker, live choices, reset, stale and damaged preferences, replay isolation');

const cindyStatus=(fields={})=>ctx.studioFeed({
 rows:[],book:run('blank()'),names:{},online:['cindy'],cindyBridge:true,
 discussionStatus:{cindyMode:'models',cindyUnified:true,cindy:false,cindyRoute:'MODEL',cindyProfile:'profile-a',...fields}
});
const local={key:'a'.repeat(32),name:'Studio <Chat>',id:'studio-chat',source:'本机',provider:'Neon',
 agent:'原生',efforts:[],defaultEffort:'',visible:true};
const remote={...local,key:'b'.repeat(32),source:'分享 · A & B',provider:'Group',agent:'Claude',
 efforts:[{id:'medium',name:'中'},{id:'high',name:'高'}],defaultEffort:'medium'};
const hidden={...local,key:'c'.repeat(32),source:'设备 · 工作站',provider:'<img onerror="bad">',visible:false};
const options={models:[local,remote,hidden],native:true,partial:false,saved:false,error:'',activeKey:'',activeEffort:''};
const choice=(key,effort='')=>act('cindyChoose',JSON.stringify({key,effort}));
const search=value=>events.input({target:{id:'cindySearch',value}});
const source=value=>events.change({target:{id:'cindySource',value}});
const results=()=>element('#cindyResults').innerHTML;
cindyStatus();act('cindyModels');choice(remote.key,'high');act('cindyPick');act('cindySetup');
assert.equal(requests.length,before); // replay cannot open, update or change Cindy
act('replay');act('meetingModels');
assert.match(panel.innerHTML,/data-do="cindyModels"/); // model needs repair but can be chosen
assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"/);
act('cindySetup');assert.equal(requests.length,before);
act('cindyModels');assert.equal(requests.at(-1).action,'cindyModels');
assert.match(panel.innerHTML,/正在读取当前账号/);
ctx.cindyModelFeed(options);
assert.match(panel.innerHTML,/Studio &lt;Chat&gt;/);
assert.match(panel.innerHTML,/分享 · A &amp; B/);
assert.match(panel.innerHTML,/智能路由/);
assert.match(panel.innerHTML,/默认 · 中/);
assert.equal((panel.innerHTML.match(/data-do="cindyChoose"/g)||[]).length,3);
act('cindyHidden');
assert.match(results(),/供应商 &lt;img/);
assert.doesNotMatch(results(),/<img/);
search('CHAT cLaUdE');
assert.match(results(),/供应商 Group/);assert.doesNotMatch(results(),/供应商 Neon/);
source('本机');assert.match(results(),/没有匹配/);
search('');assert.match(results(),/供应商 Neon/);assert.doesNotMatch(results(),/供应商 Group/);
events.keydown({target:{id:'cindySearch'},key:'0'});assert.equal(run('panel'),'cindyModels');
source(remote.source);search('STUDIO');
panel.scrollTop=123;
const writes=requests.length;
cindyStatus();
assert.equal(requests.length,writes);assert.equal(panel.scrollTop,123);
assert.equal(run('cindyPicker.query'),'STUDIO');assert.equal(run('cindyPicker.source'),remote.source);
choice('f'.repeat(32));choice(local.key,'high');act('cindyChoose','invalid');
assert.equal(requests.length,writes);
choice(remote.key,'high');choice(remote.key,'medium');act('cindyPick');
assert.equal(requests.length,writes+1);
assert.equal(requests.at(-1).action,'cindyModel');
assert.deepEqual(JSON.parse(requests.at(-1).value),{key:remote.key,effort:'high'});
const chosen={cindy:true,cindyRoute:'ready',cindySelection:'e'.repeat(32),cindyLabel:remote.name,cindyEffort:'high',cindySource:remote.source};
cindyStatus(chosen);
ctx.cindyModelFeed({...options,activeKey:remote.key,activeEffort:'high',saved:true});
assert.equal(panel.scrollTop,123);
assert.match(panel.innerHTML,/aria-pressed="true"[^>]*>高/);
assert.match(panel.innerHTML,/value="STUDIO"/);
assert.match(panel.innerHTML,/value="分享 · A &amp; B" selected/);
choice(remote.key);assert.deepEqual(JSON.parse(requests.at(-1).value),{key:remote.key,effort:''});
ctx.cindyModelFeed({...options,models:[],error:'权限 <error>'});
assert.match(panel.innerHTML,/权限 &lt;error&gt;/);
assert.match(panel.innerHTML,/aria-pressed="true"[^>]*>高/);
act('cindyPick');assert.equal(requests.at(-1).action,'cindyPick');
ctx.cindyModelFeed({...options,partial:true,saved:true,activeKey:local.key});
assert.match(panel.innerHTML,/仅显示部分型号/);
cindyStatus({...chosen,cindySelection:'d'.repeat(32),cindySource:local.source,cindyEffort:''});
assert.match(panel.innerHTML,/本机 · Neon · 原生/);
source('');assert.match(results(),/aria-pressed="true"[^>]*>已选择/);
act('close');
act('common','common/0');assert.match(panel.innerHTML,/自动邀请/);act('meetingModels');assert.match(panel.innerHTML,/Cindy 讨论模型/);
act('cindyModels');assert.doesNotMatch(panel.innerHTML,/供应商 Group/);
const oldRequest=requests.length;
act('close');act('cindyModels');
assert.equal(requests.length,oldRequest);
ctx.cindyModelFeed(options);
assert.equal(requests.length,oldRequest+1);
assert.doesNotMatch(panel.innerHTML,/供应商 Group/);
cindyStatus({cindyProfile:'profile-b'});
ctx.cindyModelFeed(options);
assert.equal(requests.length,oldRequest+2);
assert.doesNotMatch(panel.innerHTML,/供应商 Group/);
const many=Array.from({length:45},(_,i)=>({...local,key:i.toString(16).padStart(32,'0'),name:'M '+i}));
ctx.cindyModelFeed({...options,models:many,native:false});
assert.doesNotMatch(panel.innerHTML,/data-do="cindyPick"/);
assert.match(panel.innerHTML,/查看更多/);
act('cindyMore');assert.match(results(),/M 44/);
const count=requests.length;
choice(remote.key);act('cindyPick');assert.equal(requests.length,count);
cindyStatus({cindyMode:'quick',cindyUnified:true});
assert.doesNotMatch(panel.innerHTML,/供应商 Neon/);
act('sources');assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"/);
act('sourceAdvanced','cindy');assert.equal((panel.innerHTML.match(/data-do="cindySetup"/g)||[]).length,1);
cindyStatus({cindyInitiator:true});
assert.match(panel.innerHTML,/更新霓虹工作室插件/); // 1.4.x can invite but cannot dispatch
assert.match(panel.innerHTML,/派工需更新/);
assert.match(panel.innerHTML,/显示更新包/);assert.match(panel.innerHTML,/目标投递权限/);
const priorSetup=requests.length;
act('cindySetup');assert.equal(requests.length,priorSetup+1);
assert.equal(requests.at(-1).action,'cindySetup');
cindyStatus({cindyInitiator:true,cindyDispatch:true}); // 1.7.0 still has the per-turn prompt
assert.match(panel.innerHTML,/需要更新/);
assert.match(panel.innerHTML,/更新霓虹工作室插件/);
assert.doesNotMatch(panel.innerHTML,/派工需更新/);
cindyStatus({cindyInitiator:true,cindyDispatch:true,cindyListenerRequired:true});
assert.match(panel.innerHTML,/重新检测插件/);
assert.doesNotMatch(panel.innerHTML,/cindySetup|显示更新包/);
act('cindySetup');assert.equal(requests.length,priorSetup+1);
act('sources');assert.doesNotMatch(panel.innerHTML,/data-do="cindySetup"/);
console.log('PASS Cindy profile isolation, source filters, folded models, effort, native picker, failures, upgrade and replay');

// A real question remains visible even when the user is watching a replay.
act('close');
const asking={...job('ask','1'),state:'waiting',waitingKind:'input',step:'等待你的回答'};
const approving={...job('review','1'),source:'cindy',state:'waiting',waitingKind:'approval'};
feed([asking]);
assert.match(element('#headline').textContent,/等回答/);
assert.match(element('#face').innerHTML,/data-pose="wait"/);
act('focus');
assert.match(element('#requestJump').innerHTML,/去 Codex 回答/);
assert.match(panel.innerHTML,/去 Codex 回答[\s\S]*回答草稿[\s\S]*对话原文/);
const requestID=JSON.stringify(['ask/1',asking.at,'input']);
act('openRequest',requestID);
assert.equal(requests.at(-1).action,'openRequest');
assert.equal(requests.at(-1).value,'ask/1');
assert.equal(requests.at(-1).draft,undefined);
const problem={title:'选一个 <b>',options:['A & B','<img onerror="bad">']};
ctx.studioDialogue(run('reading.token'),{messages:[{role:'assistant',text:'提问',questions:[problem],at:asking.at}]});
assert.match(panel.innerHTML,/选一个 &lt;b&gt;/);
assert.match(panel.innerHTML,/A &amp; B/);
assert.doesNotMatch(panel.innerHTML,/<img onerror=/);
const input=element('#reply0');
Object.assign(input,{value:'',focus:noop,dataset:{index:'0'},closest:()=>({dataset:{request:requestID}})});
const nBeforeFill=requests.length;
act('fillAnswer','0/0');
assert.equal(input.value,'A & B');
assert.equal(requests.length,nBeforeFill);
feed([asking,approving]);
assert.match(panel.innerHTML,/>A &amp; B<\/textarea>/);
act('copyAnswer',requestID);
assert.equal(requests.at(-1).draft,'A & B');
assert.equal(requests.at(-1).value,'ask/1');
act('focus');
assert.equal((panel.innerHTML.match(/data-do="openRequest"/g)||[]).length,2);
feed([{...asking,at:asking.at+1}]);
const nBeforeStale=requests.length;
act('openRequest',requestID);
assert.equal(requests.length,nBeforeStale);
act('focus');assert.doesNotMatch(panel.innerHTML,/A &amp; B/);
act('close');act('replay');
feed([asking,approving]);
assert.match(element('#notice').textContent,/Cindy 等你审批/);
feed([asking]);
assert.match(element('#notice').textContent,/Codex 等你回答/);
feed([job('ask','1')]);
assert.equal(element('#notice').textContent,'');
act('replay');
assert.doesNotMatch(element('#headline').textContent,/等回答/);
console.log('PASS input alert, jump to Codex, approval priority, replay and resume');

// Direct replies are opt-in per native request. Merely opening, choosing or
// editing an answer must not leave the app or post a draft to the bridge.
{
 const replyID='c'.repeat(32),online={...asking,replyID,replyState:'ready'};
 const requestID=JSON.stringify(['ask/1',online.at,'input',replyID]);
 const countSent=()=>requests.filter(r=>r.action==='sendAnswer').length;
 const tell=(at,status)=>ctx.studioAnswerResult('ask/1',at,status,replyID);
 const fill=(at,index,value,id=replyID)=>{
   const field=element('#reply'+index),request=JSON.stringify(['ask/1',at,'input',id]);
   Object.assign(field,{value,dataset:{index},closest:()=>({dataset:{request}}),matches:()=>true,focus:noop});
   events.input({target:field});
   return field
 };
 feed([online,approving]);act('focus');
 assert.match(panel.innerHTML,/data-do="answerRequest"/);
 assert.match(panel.innerHTML,/去 Cindy 审批/);
 feed([online]);
 assert.match(element('#requestJump').innerHTML,/在这里回答/);
 act('answerRequest',requestID);
 assert.match(panel.innerHTML,/data-do="sendAnswer"[^>]*disabled/);
 assert.doesNotMatch(panel.innerHTML,/复制并去/);
 ctx.studioDialogue(run('reading.token'),{messages:[{at:online.at,role:'assistant',text:'问题',
   questions:[problem,{title:'其他要求？',options:[]}]}]});
 const before=requests.length;
 act('sendAnswer',requestID);
 fill(online.at,0,'');
 act('fillAnswer','0/0');
 const extra=fill(online.at,1,'  <备注>  ');
 assert.equal(element('.sendAnswer').disabled,false);
 ctx.document.activeElement=extra;
 const focused=panel.innerHTML;
 feed([online]);
 assert.equal(panel.innerHTML,focused);
 act('copyAnswer',requestID);
 assert.equal(requests.length,before);
 act('sendAnswer',requestID);act('sendAnswer',requestID);
 assert.equal(requests.length,before+1);
 assert.deepEqual({...requests.at(-1)},{action:'sendAnswer',value:'ask/1',kind:'input',at:online.at,replyID,draft:'1. A & B\n2. <备注>'});
 assert.match(panel.innerHTML,/readonly/);
 assert.match(panel.innerHTML,/发送中/);
 ctx.document.activeElement=null;
 tell(online.at+1,'sent');
 assert.match(panel.innerHTML,/发送中/);
 tell(online.at,'failed');
 assert.match(panel.innerHTML,/本轮尚未接收，稍后重试/);
 act('close');act('answerRequest',requestID);
 assert.match(panel.innerHTML,/&lt;备注&gt;/);
 feed([online]);
 act('sendAnswer',requestID);
 assert.equal(countSent(),2);
 tell(online.at,'uncertain');
 assert.match(panel.innerHTML,/未确认送达/);
 feed([online]);
 act('sendAnswer',requestID);
 assert.equal(countSent(),2);
 act('openRequest',requestID);
 assert.equal(requests.at(-1).action,'openRequest');
 assert.equal(requests.at(-1).draft,undefined);
 for(const [i,status] of ['sent','stale'].entries()){
   const at=online.at+i+1,id=JSON.stringify(['ask/1',at,'input',replyID]);
   feed([{...online,at}]);
   assert.doesNotMatch(panel.innerHTML,/备注/);
   fill(at,0,'新的回答');
   act('sendAnswer',requestID);
   act('sendAnswer',id);
   tell(at,status);
   assert.match(panel.innerHTML,status==='sent'?/已送达/:/已失效/);
   act('sendAnswer',id);
   assert.equal(countSent(),3+i)
 }
 for(const row of [asking,{...online,source:'cindy'},{...online,waitingKind:'approval'}]){
   feed([row]);fill(online.at,0,'拒绝发送');act('sendAnswer',requestID);
   assert.doesNotMatch(panel.innerHTML,/data-do="sendAnswer"/)
 }
 assert.equal(countSent(),4);
 // Even with identical timestamps, another question must invalidate the draft,
 // cached transcript and any late result from the previous submission.
 const first='a'.repeat(32),second='b'.repeat(32);
 const identified=replyID=>JSON.stringify(['ask/1',online.at,'input',replyID]);
 feed([{...online,replyID:first}]);
 const oldToken=run('reading.token');
 ctx.studioDialogue(oldToken,{messages:[{at:online.at,role:'assistant',text:'旧题',questions:[problem]}]});
 fill(online.at,0,'旧的回答',first);act('sendAnswer',identified(first));
 assert.equal(requests.at(-1).replyID,first);
 feed([{...online,replyID:second}]);
 assert.notEqual(run('reading.token'),oldToken);
 assert.doesNotMatch(panel.innerHTML,/旧题|旧的回答|A &amp; B/);
 fill(online.at,0,'后一题',second);
 act('sendAnswer',identified(first));
 assert.equal(countSent(),5);
 act('sendAnswer',identified(second));
 assert.equal(requests.at(-1).draft,'后一题');
 ctx.studioAnswerResult('ask/1',online.at,'sent',first);
 assert.match(panel.innerHTML,/发送中/);
 ctx.studioAnswerResult('ask/1',online.at,'sent',second);
 assert.match(panel.innerHTML,/已送达/);
 console.log('PASS direct Codex replies, multiple questions, IME, delivery, retries, duplicate and stale guards')
}

// A question remains readable without a live receiver. A poll may change the
// available action while an IME is composing in the same textarea.
{
 act('close');
 const ref='d'.repeat(32),id=JSON.stringify(['ask/1',asking.at,'input',ref]);
 const offline={...asking,questionRef:ref,replyState:'offline'};
 const online={...offline,replyID:ref,replyState:'ready'};
 feed([offline]);
 assert.match(element('#requestJump').innerHTML,/查看问题/);
 act('answerRequest',id);
 const load=requests.findLast(r=>r.action==='requestQuestions');
 ctx.studioQuestions(load.token,ref,[problem]);
 assert.match(panel.innerHTML,/本轮尚未接入直接回答/);
 assert.match(panel.innerHTML,/data-do="copyAnswer"[^>]*disabled[^>]*>复制并去 Codex/);
 assert.doesNotMatch(panel.innerHTML,/data-do="sendAnswer"|此项目未接入/);
 const tools={},active={dataset:{request:id},querySelector:s=>s==='.draftControls'?tools:null};
 Object.assign(input,{value:'保留草稿',dataset:{index:'0'},closest:()=>active,matches:()=>true});
 ctx.document.activeElement=input;
 const before=requests.length,focused=panel.innerHTML;
 events.input({target:input});
 assert.equal(element('.copyAnswer').disabled,false);
 act('sendAnswer',id);
 for(const row of [{...online,replyState:'connecting'},{...offline,replyState:'ready'},
                   {...online,replyID:'e'.repeat(32)},offline]){
   feed([row]);
   act('sendAnswer',id)
 }
 assert.equal(requests.length,before,'Editing or switching modes must never send or copy an answer');
 feed([online]);
 assert.match(element('#requestJump').innerHTML,/在这里回答/);
 assert.match(tools.innerHTML,/data-do="sendAnswer"/);
 assert.doesNotMatch(tools.innerHTML,/disabled|复制并去/);
 act('copyAnswer',id);
 feed([offline]);
 assert.match(tools.innerHTML,/本轮尚未接入直接回答[\s\S]*复制并去 Codex/);
 assert.doesNotMatch(tools.innerHTML,/disabled|data-do="sendAnswer"/);
 assert.equal(panel.innerHTML,focused);
 assert.equal(ctx.document.activeElement,input);
 assert.equal(input.value,'保留草稿');
 assert.equal(requests.length,before);
 act('copyAnswer',id);
 assert.deepEqual({...requests.at(-1)},{action:'openRequest',value:'ask/1',kind:'input',at:asking.at,draft:'保留草稿'});
 ctx.document.activeElement=null;
 feed([online]);
 assert.match(panel.innerHTML,/保留草稿<\/textarea>/);
 act('sendAnswer',id);
 const sent=requests.length;
 assert.equal(sent,before+2);
 assert.deepEqual({...requests.at(-1)},{action:'sendAnswer',value:'ask/1',kind:'input',at:asking.at,replyID:ref,draft:'保留草稿'});
 feed([offline]);
 assert.match(panel.innerHTML,/发送中/);
 act('copyAnswer',id);
 ctx.studioAnswerResult('ask/1',asking.at,'uncertain',ref);
 for(const row of [offline,online,{...online,replyState:'connecting'}]){
   feed([row]);
   assert.match(panel.innerHTML,/未确认送达/);
   assert.doesNotMatch(panel.innerHTML,/复制并去/);
   act('sendAnswer',id);act('copyAnswer',id)
 }
 assert.equal(requests.length,sent);
 console.log('PASS Codex manual fallback, live receiver changes, draft focus, explicit copy and uncertain delivery guards')
}

// Opening the floating desktop panel can focus the first textarea before
// either native response. A delayed history must not gate the question card.
{
 act('close');
 const first={...asking,questionRef:'manual1'};
 const second={...first,questionRef:'manual2'};
 const id=p=>JSON.stringify(['ask/1',p.at,'input',p.questionRef]);
 const load=()=>requests.findLast(r=>r.action==='requestQuestions');
 feed([first]);
 assert.match(element('#requestJump').innerHTML,/查看问题/);
 act('answerRequest',id(first));
 const old=load();
 assert.equal(old.ref,first.questionRef);
 feed([second]);
 const current=load();
 assert.notEqual(current.token,old.token);
 ctx.studioQuestions(old.token,old.ref,[{title:'旧题',options:[]}]);
 assert.doesNotMatch(panel.innerHTML,/旧题/);
 const prompt={},field={querySelector:()=>prompt,insertAdjacentHTML:(_,s)=>field.more=s};
 const active={dataset:{request:id(second)},querySelector:()=>field};
 Object.assign(input,{value:'备注',closest:()=>active,dataset:{index:'0'}});
 ctx.document.activeElement=input;
 events.input({target:input});
 const before=requests.length;
 ctx.studioQuestions(current.token,current.ref,[problem,{title:'第二题',options:[]}]);
 assert.match(prompt.innerHTML,/选一个 &lt;b&gt;/);
 assert.match(prompt.innerHTML,/data-do="fillAnswer"/);
 assert.match(field.more,/第二题/);
 assert.equal(input.value,'备注');
 assert.equal(requests.length,before);
 const pending=element('#panel .chatNote[data-loading="'+run('reading.token')+'"]');
 pending.isConnected=true;
 ctx.studioDialogue(run('reading.token'),{messages:[{at:first.at,role:'assistant',text:'已加载原文'}]});
 assert.match(pending.outerHTML,/已加载原文/);
 pending.isConnected=false;
 assert.equal(ctx.document.activeElement,input);
 ctx.document.activeElement=null;
 act('tab','work');
 assert.match(panel.innerHTML,/选一个 &lt;b&gt;[\s\S]*第二题/);
 assert.match(panel.innerHTML,/复制并去 Codex/);
 assert.doesNotMatch(panel.innerHTML,/data-do="sendAnswer"/);
 input.value='';
 const after=requests.length;
 act('fillAnswer','0/0');
 assert.equal(input.value,'A & B');
 assert.equal(requests.length,after);
 feed([first]);
 ctx.studioQuestions(load().token,first.questionRef,[]);
 assert.match(panel.innerHTML,/重新读取问题/);
 act('retryQuestions',id(first));
 ctx.studioQuestions(load().token,first.questionRef,[problem]);
 assert.match(panel.innerHTML,/选一个 &lt;b&gt;/);
 feed([approving]);
 assert.doesNotMatch(panel.innerHTML,/选一个 &lt;b&gt;/);
 console.log('PASS desktop autofocus, delayed history, draft, choices, replacement, retry and manual mode')
}

// A refresh of the floor may reorder employees, but must not retarget an enable button.
act('close');
const projects=[{name:'已启用',parent:'Desktop',studio:'room0',active:false,id:'project0',connectorInstalled:true,policy:null}];
const choices=[{name:'X" <b>',parent:'Desktop',studio:'room2'},{name:'A',parent:'Desktop',studio:'room1'}];
const projectFeed=(suggested,busy=false)=>ctx.studioFeed({rows:[],book:run('blank()'),online:[],names:{},
 discussionStatus:{cindyInitiator:true,collaboration:{projects,suggested,busy,message:''}}});
projectFeed(choices);act('meetings');act('invites');
const priorPanel=panel.innerHTML;
assert.match(priorPanel,/明确要求用工作室复核/);
assert.match(priorPanel,/重新加载旧会话/);
assert.match(priorPanel,/aria-label="安装高级连接器 Desktop \/ X&quot; &lt;b&gt;"/);
assert.match(priorPanel,/aria-label="设置协作 Desktop \/ 已启用"/);
projectFeed(choices.slice().reverse());
assert.equal(panel.innerHTML,priorPanel);
act('installProjectConnector','room1');
assert.equal(requests.at(-1).action,'installProjectConnector');
assert.equal(requests.at(-1).value,'room1');
act('editProjectCollaboration','project0');
assert.match(panel.innerHTML,/保存并开启 AI 协作/);
act('saveProjectPolicy','on');
assert.equal(requests.at(-1).action,'setProjectCollaboration');
assert.equal(JSON.parse(requests.at(-1).value).id,'project0');
assert.equal(JSON.parse(requests.at(-1).value).settings.participants.length,3);
projectFeed(choices,true);
const countBeforeBusy=requests.length;
act('installProjectConnector','room2');
assert.equal(requests.length,countBeforeBusy);
console.log('PASS scoped project enable, disable, busy, stable order and accessible labels');

act('close');
const menuFeed=(disabled=[],paused=false,deepseek=false)=>ctx.studioFeed({rows:[],book:run('blank()'),names:{},
 online:['codex','antigravity','cindy'].filter(id=>!disabled.includes(id)),disabledSources:disabled,
 cindyBridge:true,discussionStatus:{gemini:true,cindy:true,cindyInitiator:true,cindyMode:'models',cindyUnified:true,
 deepseek,paused,collaboration:{projects:[],suggested:choices,busy:false,message:''}}});
menuFeed();
act('sources');
assert.match(panel.innerHTML,/查看支持的 Agent/);
assert.doesNotMatch(panel.innerHTML,/讨论模型|自动邀请|enableProject|discussionDemo|discussionPause/);
act('sourceDetail','deepseek');
assert.doesNotMatch(panel.innerHTML,/登录 Harness 桌面版|会议发言/);
act('sourceAdvanced','deepseek');
assert.match(panel.innerHTML,/登录 Harness 桌面版/);
menuFeed([],false,true);
assert.match(panel.innerHTML,/CLI · 使用桌面账号/);
assert.doesNotMatch(panel.innerHTML,/API Key/);
act('deepseekOpen');
assert.equal(requests.at(-1).action,'deepseekOpen');
act('sources');act('sourceAdd');act('sourceDetail','codex');
assert.doesNotMatch(panel.innerHTML,/原对话审批|完全退出 Codex|实验启动器/);
act('sourceAdvanced','codex');
assert.match(panel.innerHTML,/原对话审批/);
assert.match(panel.innerHTML,/已挂起的审批不会迁移/);
act('showCodexApprovalLauncher');
assert.equal(requests.at(-1).action,'showCodexApprovalLauncher');
ctx.studioFeed({...run('live'),codexDesktopApprovals:{connected:1,connecting:0}});
assert.match(panel.innerHTML,/实验连接已就绪/);
assert.match(panel.innerHTML,/Codex 中仍可处理同一请求/);
assert.doesNotMatch(panel.innerHTML,/已挂起的审批不会迁移/);
act('disconnectSource','codex');
assert.deepEqual({...requests.at(-1)},{action:'disconnectSource',value:'codex'});
menuFeed(['codex']);assert.match(panel.innerHTML,/恢复读取 Codex/);
act('connectSource','codex');assert.equal(requests.at(-1).action,'connectSource');menuFeed();
act('meetings');assert.match(panel.innerHTML,/按项目开启自动邀请/);
const began=requests.length,original=run('live');
const hosts={codex:'Codex',gemini:'Gemini',cindy:'Cindy',deepseek:'DeepSeek'};
const neutral=panel.innerHTML;
assert.match(neutral,/主员工可互相邀请/);
assert.doesNotMatch(neutral,/换个发起人|mt-direction|mt-seat|三方会议示例/);
assert.equal(neutral.match(/data-do="previewHost"/g).length,4);
act('previewHost','unknown');assert.equal(panel.innerHTML,neutral);
act('previewHost','gemini');assert.match(panel.innerHTML,/试看 Gemini 发起会议/);
act('previewHost','gemini');assert.equal(panel.innerHTML,neutral);
for(const [who,name] of Object.entries(hosts)){
  act('previewHost',who);
  const text=panel.innerHTML;
  const targets=text.match(/可邀请 ([^<]+)<\/div>/)[1];
  assert.ok(text.includes('试看 '+name+' 发起会议'));
  assert.ok(text.includes('查看 '+name+' 发起邀请的示例'));
  for(const target of Object.values(hosts))assert.equal(targets.includes(target),target!==name);
  assert.equal(text.match(/data-do="previewHost"[^>]*aria-pressed="true"/g).length,1);
  ctx.studioFeed(original);assert.equal(panel.innerHTML,text);
  act('meetingGuide');
  assert.equal(run('sim.rows[0].discussion.host'),who);
  assert.equal(run('plan.meetings[0].team.length'),2);
  assert.match(panel.innerHTML,/邀请了/);
  const firstGuest=run('sim.rows[0].discussion.provider');
  act('nextGuide');assert.equal(run('plan.meetings[0].team.length'),3);
  assert.equal(run('sim.rows[0].discussion.provider'),firstGuest);
  assert.equal(run('sim.rows[0].discussion.host'),who);
  assert.equal(run('new Set(sim.rows.map(r=>r.source)).size'),3);
  act('nextGuide');assert.equal(run('plan.meetings.length'),0);
  assert.match(panel.innerHTML,/查看结论|给出结论/);
  act('exitGuide');assert.equal(run('sim'),null);
  assert.equal(run('live'),original);assert.equal(panel.innerHTML,neutral)
}
assert.equal(requests.length,began);
menuFeed([],true);assert.match(panel.innerHTML,/按项目开启自动邀请/);
act('invites');assert.doesNotMatch(panel.innerHTML,/data-do="discussionPause"/);
const noLegacyResume=requests.length;act('discussionPause','no');assert.equal(requests.length,noLegacyResume);
act('meetings');act('meetingGuide');act('invites');
assert.equal(run('sim'),null);assert.match(panel.innerHTML,/选择其他项目/);
console.log('PASS local connections, invitation menu, all tutorial hosts, pause and replay isolation')

// Project consent is a separate explicit mutation, never a connector install.
const scoped={name:'范围项目',parent:'Desktop',studio:'scope',id:'scope-id',connectorInstalled:true,active:false,policy:null};
const scopedFeed=(items=[scoped],busy=false,runtimeRunning=true)=>ctx.studioFeed({...original,discussionStatus:{...original.discussionStatus,
  collaboration:{projects:items,suggested:[],busy,message:'',runtimeRunning,guestProviders:['codex','gemini']}}});
scopedFeed([scoped],false,false);act('invites');
const beforeConsent=requests.length;
assert.match(panel.innerHTML,/协作服务尚未就绪/);
assert.doesNotMatch(panel.innerHTML,/data-do="setInvitation"|data-do="discussionPause"|data-do="setStrategy"/);
act('editProjectCollaboration','scope-id');
assert.equal(requests.length,beforeConsent);
assert.match(panel.innerHTML,/data-do="saveProjectPolicy" data-key="on"[^>]*disabled/);
act('saveProjectPolicy','on');
assert.equal(requests.length,beforeConsent);
scopedFeed();
assert.match(panel.innerHTML,/互邀模板/);
assert.match(panel.innerHTML,/DeepSeek 的受邀执行尚未就绪/);
assert.match(panel.innerHTML,/<button[^>]*aria-label="Cindy 参与协作"[^>]*aria-checked="false"[^>]*disabled aria-disabled="true"/);
assert.match(panel.innerHTML,/暂不可用/);
const disabledCindyPanel=panel.innerHTML;
act('projectSetting','participant/cindy');
assert.equal(panel.innerHTML,disabledCindyPanel);
act('projectSetting','participant/deepseek');
act('projectSetting','condition/explore');
act('projectSetting','confirm/toggle');
act('saveProjectPolicy','on');
const consent=JSON.parse(requests.at(-1).value);
assert.deepEqual(consent,{id:'scope-id',settings:{expected_revision:0,participants:['codex','gemini'],
 conditions:['choice','verify','coupled','explore'],confirm:true,enabled:true,
 invitations:{codex:['gemini'],gemini:['codex']}}});
assert.equal(requests.at(-1).action,'setProjectCollaboration');
assert.doesNotMatch(requests.at(-1).value,/\/Users\/|\/private\//);
const {expected_revision,...savedSettings}=consent.settings;
const authorized={...scoped,active:true,connectorReady:true,policy:{...savedSettings,revision:1}};
scopedFeed([scoped],true);
scopedFeed([authorized]);
assert.doesNotMatch(panel.innerHTML,/设置已在别处更新/);
assert.match(panel.innerHTML,/data-do="saveProjectPolicy" data-key="off"[^>]*>关闭此项目/);
// A genuinely different save must still invalidate an open editor.
const changed={...authorized,policy:{...authorized.policy,revision:2,confirm:false}};
scopedFeed([changed]);
const staleConsent=requests.length;
act('saveProjectPolicy','on');assert.equal(requests.length,staleConsent);
assert.match(panel.innerHTML,/设置已在别处更新/);
act('editProjectCollaboration','scope-id');act('editProjectCollaboration','scope-id');
act('projectSetting','participant/gemini');
act('saveProjectPolicy','off');
const offRequest=JSON.parse(requests.at(-1).value);
assert.deepEqual(offRequest.settings,{...savedSettings,confirm:false,enabled:false,expected_revision:2});
scopedFeed([scoped],true);act('saveProjectPolicy','on');assert.equal(requests.length,staleConsent+1);
act('removeProjectConnector','scope-id');assert.equal(requests.length,staleConsent+1);
scopedFeed();act('removeProjectConnector','scope-id');assert.equal(requests.at(-1).action,'removeProjectConnector');
// Removing the connector must discard the editor, even if the same project
// is later reinstalled with the same policy revision.
scopedFeed([{...scoped,connectorInstalled:false}]);
scopedFeed([scoped]);
assert.doesNotMatch(panel.innerHTML,/保存并开启 AI 协作/);
act('editProjectCollaboration','scope-id');
assert.match(panel.innerHTML,/保存并开启 AI 协作/);
act('editProjectCollaboration','scope-id');
const suspended={...authorized,active:false,connectorReady:false};
scopedFeed([suspended]);
assert.match(panel.innerHTML,/自动邀请已授权 · 未就绪/);
assert.doesNotMatch(panel.innerHTML,/自动邀请未开启/);
act('meetings');
assert.doesNotMatch(panel.innerHTML,/在主对话说/);
act('invites');act('editProjectCollaboration','scope-id');
assert.match(panel.innerHTML,/data-do="saveProjectPolicy" data-key="on"[^>]*disabled/);
assert.match(panel.innerHTML,/重新安装高级连接器/);
const beforeSuspended=requests.length;
act('saveProjectPolicy','on');
assert.equal(requests.length,beforeSuspended);
act('saveProjectPolicy','off');
assert.deepEqual(JSON.parse(requests.at(-1).value).settings,{...savedSettings,enabled:false,expected_revision:1});
scopedFeed([{...suspended,policy:{...savedSettings,enabled:false,revision:2}}]);
assert.doesNotMatch(panel.innerHTML,/设置已在别处更新|关闭此项目 AI 协作/);
assert.match(panel.innerHTML,/自动邀请未开启 · 未就绪/);
act('installProjectConnector','scope-id');
assert.deepEqual({...requests.at(-1)},{action:'installProjectConnector',value:'scope-id'});
scopedFeed([{...scoped,connectorReady:true,policy:{...savedSettings,enabled:false,revision:2}}]);
assert.doesNotMatch(panel.innerHTML,/重新安装高级连接器|设置已在别处更新/);
console.log('PASS saved policy acknowledgement, external changes, paused connector, removal and reinstall');
menuFeed();
console.log('PASS per-project explicit consent, disabled Cindy, direction template, CAS, unavailable guests, busy and retired global controls');

// With an idle meeting drawer already open, the first live invitation should
// show its speakers immediately. Settings stay put when another invite comes.
act('meetings');
feed([lead,guest]);
assert.equal(run('panel'),'conference');
assert.match(panel.innerHTML,/Codex 邀请了 Gemini/);
act('invites');feed([lead,guest]);
assert.equal(run('panel'),'invites');
act('meetingModels');feed([lead,guest]);
assert.equal(run('panel'),'meetingModels');
console.log('PASS idle room follows its first live invitation without replacing settings')

// Reading a task or trying a scenario never sends a meeting request.
menuFeed();act('invites');
assert.match(panel.innerHTML,/项目 AI 协作/);
act('strategy');
assert.match(panel.innerHTML,/按项目单独设置/);
assert.match(panel.innerHTML,/打开项目协作设置/);
assert.doesNotMatch(panel.innerHTML,/data-do="setStrategy"|所有已启用项目共用|修改自动保存/);
const noGlobalSettings=requests.length;act('setStrategy','mode/quiet');assert.equal(requests.length,noGlobalSettings);
const initial=requests.length;
act('strategyTrial');
assert.match(panel.innerHTML,/建议请 1 位复核/);
act('trialStep','next');
assert.match(panel.innerHTML,/独立完成/);
act('trialStep','next');act('trialStep','scene');
assert.match(panel.innerHTML,/仅 1 位可用/);
act('trialFlag','coupled');assert.match(panel.innerHTML,/建议请 1 位复核/);
assert.equal(requests.length,initial);
const assessment={grade:'C',reason:'<原始> & 迁移与切换顺序相互制约',flags:['impact','coupled'],conditions:['choice','verify','coupled'],note:'仅 1 位同事获准且可用',available:1};
const report={...job('assessed','now'),assessment};
feed([report]);act('person','assessed/now');
assert.match(panel.innerHTML,/会议判定 · 建议请 2 位复核/);
assert.match(panel.innerHTML,/仅 1 位同事获准且可用/);
assert.match(panel.innerHTML,/&lt;原始&gt; &amp;/);
feed([job('assessed','later')]);act('person','assessed/later');
assert.match(panel.innerHTML,/本轮未发起复核/);assert.doesNotMatch(panel.innerHTML,/待判断|等待主员工上报|迁移与切换/);
const letter={...report,key:'assessed/now',read:true,state:'done'};
feed([],[letter]);act('letter',letter.key);assert.match(panel.innerHTML,/迁移与切换/);
const confirmation={host:'codex',id:'nonce',leadID:'assessed',turn:'now',grade:'C',topic:'<讨论>',preview:'<复核>',roster:['gemini','cindy'],expires:300};
ctx.studioFeed({rows:[report],book:run('blank()'),names:{city:'城市'},online:['codex'],discussionStatus:{confirmations:[confirmation]}});
act('reviewLive');
assert.match(panel.innerHTML,/等待你确认开会/);
assert.match(panel.innerHTML,/&lt;复核&gt;/);
assert.match(panel.innerHTML,/Codex → Gemini \+ Cindy/);
const beforeApproval=requests.length;
act('answerInvitation','stale/yes');assert.equal(requests.length,beforeApproval);
act('answerInvitation','nonce/no');assert.equal(requests.at(-1).value,'nonce/no');
console.log('PASS meeting presets, local trials, task and receipt grades, pending, escaped evidence, confirmation');

// Owned execution approvals use their own native channel. The operation is
// displayed in full; neither a general reply nor a jump grants permission.
{
 act('close');
 const approval=(approvalId,threadId='owned',turnId='1')=>({
   dispatchId:'dispatch-'+threadId,approvalId,threadId,turnId,kind:'command',
   title:'执行 <img src=x onerror="bad">',details:'目录：/tmp/example\n命令：echo "<script>bad</script>" & wait\n最后一步：结束',
   state:'pending',canAllow:true
 });
 const first=approval('one'),second=approval('two');
 const row={...job('owned','1'),state:'waiting',waitingKind:'approval',approvals:[first,second]};
 const id=(p,a)=>JSON.stringify([p.id+'/'+p.turn,a.dispatchId,a.approvalId]);
 const sent=()=>requests.filter(r=>r.action==='decideApproval');
 feed([row]);
 assert.match(element('#requestJump').innerHTML,/在这里审批/);
 act('reviewApproval',JSON.stringify(['owned/1',row.at,'approval']));
 assert.equal(run('selected'),'owned/1');
 assert.equal((panel.innerHTML.match(/class="approvalCard"/g)||[]).length,2);
 assert.match(panel.innerHTML,/&lt;img src=x onerror=&quot;bad&quot;&gt;/);
 assert.match(panel.innerHTML,/&lt;script&gt;bad&lt;\/script&gt;/);
 assert.match(panel.innerHTML,/最后一步：结束/);
 assert.doesNotMatch(panel.innerHTML,/<script>bad|<img src=x|去 Codex 审批|data-do="sendAnswer"/);
 assert.equal(sent().length,0);
 act('allowApproval',id(row,first));act('allowApproval',id(row,first));act('denyApproval',id(row,first));
 assert.equal(sent().length,1);
 assert.deepEqual({...sent()[0]},{action:'decideApproval',dispatchId:first.dispatchId,
   approvalId:first.approvalId,value:'owned/1',decision:'allow'});
 assert.match(panel.innerHTML,/正在等待代理接收决定/);
 // Another request in the same turn stays independently actionable.
 act('denyApproval',id(row,second));
 assert.equal(sent().length,2);assert.equal(sent()[1].decision,'deny');
 ctx.studioApprovalResult(first.dispatchId,'wrong','allowed');
 assert.doesNotMatch(panel.innerHTML,/允许决定已提交/);
 ctx.studioApprovalResult(first.dispatchId,first.approvalId,'allowed');
 ctx.studioApprovalResult(second.dispatchId,second.approvalId,'denied');
 assert.match(panel.innerHTML,/允许决定已提交/);
 assert.match(panel.innerHTML,/拒绝决定已提交/);
 feed([{...row,at:row.at+1}]); // Poll timestamps cannot unlock a submitted request.
 act('allowApproval',id(row,first));assert.equal(sent().length,2);
 // A newly focused card cannot submit a detached button from the prior card.
 const otherApproval=approval('third','deepseek:other','2');
 const other={...job('deepseek:other','2'),source:'deepseek',state:'waiting',waitingKind:'approval',approvals:[otherApproval]};
 feed([row,other]);act('person','deepseek:other/2');
 act('denyApproval',id(row,first));assert.equal(sent().length,2);
 act('allowApproval',id(other,otherApproval));assert.equal(sent().length,3);
 ctx.studioApprovalResult(otherApproval.dispatchId,otherApproval.approvalId,'uncertain');
 assert.match(panel.innerHTML,/尚未确认决定是否送达/);
 feed([other]);act('allowApproval',id(other,otherApproval));assert.equal(sent().length,3);
 // Stale handles and invalid bindings cannot approve a different turn.
 const nextApproval=approval('fourth','deepseek:other','3');
 const next={...other,turn:'3',approvals:[nextApproval]};
 feed([next]);act('person','deepseek:other/3');
 act('allowApproval',id(other,otherApproval));assert.equal(sent().length,3);
 const forged={...nextApproval,approvalId:'wrong-turn',turnId:'2'};
 feed([{...next,approvals:[forged]}]);
 assert.doesNotMatch(panel.innerHTML,/data-do="allowApproval"/);
 assert.match(panel.innerHTML,/去 DeepSeek 审批/);
 const expired={...nextApproval,approvalId:'expired',expiresAt:Date.now()/1000-1};
 feed([{...next,approvals:[expired]}]);
 assert.match(panel.innerHTML,/这项审批已过期/);
 assert.match(panel.innerHTML,/data-do="allowApproval"[^>]*disabled/);
 assert.match(panel.innerHTML,/data-do="denyApproval"[^>]*disabled/);
 act('allowApproval',id(next,expired));act('denyApproval',id(next,expired));assert.equal(sent().length,3);
 // Explicitly incomplete operations can be rejected but cannot be allowed.
 const incomplete={...nextApproval,canAllow:false,allowLabel:'允许 <b>本次</b>'};
 feed([{...next,approvals:[incomplete]}]);
 assert.match(panel.innerHTML,/data-do="allowApproval"[^>]*disabled/);
 assert.match(panel.innerHTML,/允许 &lt;b&gt;本次&lt;\/b&gt;/);
 act('allowApproval',id(next,incomplete));assert.equal(sent().length,3);
 act('denyApproval',id(next,incomplete));assert.equal(sent().length,4);
 ctx.studioApprovalResult(incomplete.dispatchId,incomplete.approvalId,'failed');
 feed([{...next,approvals:[incomplete]}]);
 act('denyApproval',id(next,incomplete));assert.equal(sent().length,4);
 for(const change of [{source:'cindy'},{parent:'lead'},{guest:'codex'}]){
   feed([{...row,...change}]);act('person','owned/1');
   assert.doesNotMatch(panel.innerHTML,/data-do="allowApproval"/)
 }
 feed([{...row,approvals:[]}]);act('person','owned/1');
 act('allowApproval',id(row,first));assert.equal(sent().length,4);
 assert.match(panel.innerHTML,/去 Codex 审批/);
 assert.match(panel.innerHTML,/这条审批目前未接入工作室/);
 const appApproval={...approval('app-access','owned','2'),kind:'appAccess',
   title:'允许访问应用',details:'应用：Example <App>\n标识：com.example.App\n范围：允许此对话使用该应用',
   allowLabel:'允许此对话'};
 const appRow={...row,turn:'2',approvals:[appApproval]};
 feed([appRow]);act('person','owned/2');
 assert.match(panel.innerHTML,/允许此对话/);
 assert.match(panel.innerHTML,/范围：允许此对话使用该应用/);
 assert.match(panel.innerHTML,/Example &lt;App&gt;/);
 assert.doesNotMatch(panel.innerHTML,/允许本次|始终允许|未接入工作室|去 Codex 审批/);
 act('allowApproval',id(appRow,appApproval));
 assert.equal(sent().length,5);
 assert.deepEqual({...sent().at(-1)},{action:'decideApproval',dispatchId:appApproval.dispatchId,
   approvalId:appApproval.approvalId,value:'owned/2',decision:'allow'});
 act('allowApproval',id(appRow,appApproval));assert.equal(sent().length,5);
 console.log('PASS owned Codex/DeepSeek approval details, allow/deny, independent requests, XSS, duplicate and stale isolation');
}

// Task monitoring does not depend on model accounts, a meeting plugin, project
// consent or the optional original-conversation approval connection.
{
 act('close');
 const sourceIDs=['codex','antigravity','cindy','deepseek'];
 const now=Date.now()/1000;
 const rows=sourceIDs.flatMap(source=>[
  {id:source+'-main',source,parent:'',turn:'t',studio:'monitor',state:'working',start:now,at:now,step:'本机工作',log:[]},
  {id:source+'-helper',source,parent:source+'-main',turn:'h',studio:'monitor',state:'working',start:now,at:now,step:'本机助手',log:[]}
 ]);
 rows.push({...rows[0],id:'codex-guest',parent:'cindy-main',guest:'codex'});
 ctx.studioFeed({rows,book:run('blank()'),names:{monitor:'已有项目'},online:sourceIDs,
  notes:{cindy:'未接入 Cindy 审批事件'},cindyBridge:false,codexDesktopApprovals:{connected:0,connecting:0}});
 const before=requests.length;
 act('sources');
 const basic=panel.innerHTML;
 assert.match(basic,/已识别 4 个平台/);
 assert.equal((basic.match(/1 个主任务 · 1 位助手/g)||[]).length,4);
 assert.match(basic,/1 个主任务 · 1 位助手 · 1 位受邀同事/);
 assert.equal((basic.match(/>工作中<\/span>/g)||[]).length,4);
 assert.doesNotMatch(basic,/geminiLogin|cindySetup|deepseekOpen|showCodexApprovalLauncher|未接入 Cindy 审批事件|审批离线/);
 assert.equal(element('#connection').textContent,'本机监控 4/4');
 assert.doesNotMatch(element('#connection').title,/登录|审批离线/);
 assert.equal(requests.length,before);
 ctx.studioFeed({...run('live'),discussionStatus:{paused:true,inviteRulesError:true,gemini:false,cindy:false,deepseek:false}});
 assert.equal(panel.innerHTML,basic); // A collaboration failure cannot alter monitoring.
 const advancedActions={codex:'showCodexApprovalLauncher',antigravity:'geminiLogin',cindy:'cindySetup',deepseek:'deepseekOpen'};
 for(const id of sourceIDs){
  act('sourceDetail',id);
  assert.match(panel.innerHTML,/本机任务监控/);
  assert.match(panel.innerHTML,/aria-expanded="false"/);
  assert.doesNotMatch(panel.innerHTML,/data-do="(?:geminiLogin|cindySetup|deepseekOpen|showCodexApprovalLauncher)"|完全退出 Codex|请.*登录|需登录/);
  const count=requests.length;
  act('sourceAdvanced',id);
  assert.match(panel.innerHTML,/aria-expanded="true"/);
  assert.ok(panel.innerHTML.includes('data-do="'+advancedActions[id]+'"'));
  act(advancedActions[id]);
  assert.equal(requests.length,count+1);
  assert.equal(requests.at(-1).action,advancedActions[id]);
  act('sourceAdvanced',id);
  assert.match(panel.innerHTML,/aria-expanded="false"/);
  assert.ok(!panel.innerHTML.includes('data-do="'+advancedActions[id]+'"'));
 }
 // A model-settings link opens the advanced area directly, with a valid back route.
 act('meetingModels');
 assert.match(panel.innerHTML,/data-do="sourceAdvanced" data-key="antigravity"/);
 act('sourceAdvanced','antigravity');
 assert.match(panel.innerHTML,/data-do="meetingModels"[\s\S]*‹ 讨论模型/);
 assert.match(panel.innerHTML,/data-do="geminiLogin"/);
 act('sources');act('sourceDetail','antigravity');
 assert.match(panel.innerHTML,/aria-expanded="false"/); // Reopening basic details stays basic.
 ctx.studioFeed({...run('live'),rows:[]});
 assert.match(panel.innerHTML,/>当前空闲<\/span>/);
 ctx.studioFeed({...run('live'),disabledSources:['antigravity']});
 assert.match(panel.innerHTML,/已按你的选择停止读取/);
 assert.match(panel.innerHTML,/data-do="connectSource"/);
 assert.doesNotMatch(panel.innerHTML,/sourceAdvanced|geminiLogin/);
 act('connectSource','antigravity');
 assert.deepEqual({...requests.at(-1)},{action:'connectSource',value:'antigravity'});
 ctx.studioFeed({...run('live'),disabledSources:[],online:sourceIDs.filter(id=>id!=='antigravity'),
  notes:{antigravity:'暂时无法读取 <记录>'}});
 assert.match(panel.innerHTML,/>读取异常<\/span>/);
 assert.match(panel.innerHTML,/暂时无法读取 &lt;记录&gt;/);
 assert.doesNotMatch(panel.innerHTML,/暂时无法读取 <记录>/);
 console.log('PASS automatic four-platform monitoring, main/helper counts, missing collaboration, advanced actions, idle/error and explicit disconnect');
}

// A worker click sends its own identity to the native metadata resolver. That
// resolver finds the verified root; the renderer never guesses a deep link.
{
 const parent='antigravity:11111111-2222-4333-8444-aaaaaaaaaaaa';
 const child='antigravity:99999999-8888-4777-8666-bbbbbbbbbbbb';
 const rows=[{...job(parent,'1'),source:'antigravity'},
             {...job(child,'1',parent),source:'antigravity'}];
 feed(rows);
 act('person',child+'/1');
 assert.match(panel.innerHTML,/打开 Anti 主对话/);
 assert(panel.innerHTML.includes('data-do="open" data-key="'+child+'"'));
 act('open',child);
 assert.deepEqual({...requests.at(-1)},{action:'open',value:child});
 act('person',parent+'/1');
 assert(panel.innerHTML.includes('data-do="open" data-key="'+parent+'"'));
 act('open',parent);
 assert.deepEqual({...requests.at(-1)},{action:'open',value:parent});
 ctx.openResult(true,'antigravity');
 assert.match(element('#toast').textContent,/已定位到 Antigravity 主对话/);
 ctx.openResult(false,'antigravity','请在系统设置的「辅助功能」中允许霓虹工作室。');
 assert.match(element('#toast').textContent,/辅助功能/);
 console.log('PASS Antigravity main/helper open buttons, native identity routing and truthful success/permission feedback');
}

// A historical receipt must still route to its own conversation and turn
// after the worker leaves the floor. Different conversations can share turn 0.
{
 const first='antigravity:11111111-2222-4333-8444-aaaaaaaaaaaa';
 const second='antigravity:99999999-8888-4777-8666-bbbbbbbbbbbb';
 const receipt=(id,turn,at,read=true)=>({id,turn,key:id+'/'+turn,at,read,studio:'city',source:'antigravity',assistants:0});
 const parcels=[receipt(second,'22',8,false),receipt(first,'15',7),receipt(second,'0',6),receipt(first,'0',5)];
 feed([],parcels);
 const buttons=()=>Array.from(panel.innerHTML.matchAll(/data-do="follow" data-key="([^"]+)"/g),m=>m[1]);
 function follow(key){
   const before=requests.length;
   act('follow',key);
   assert.equal(requests.length,before+1);
   assert.deepEqual({...requests.at(-1)},{action:'follow',value:key});
 }
 for(const item of parcels){
   act(item.read?'letter':'delivery',item.key);
   assert.deepEqual(buttons(),[item.key]);
   follow(item.key)
 }
 act('mail');
 const archived=buttons();
 assert.deepEqual(archived,parcels.filter(p=>p.read).map(p=>p.key));
 for(const key of archived)follow(key);
 const before=requests.length;
 act('follow',second+'/15');
 assert.equal(requests.length,before,'A missing turn must not fall back to a different receipt');
 console.log('PASS Antigravity receipt and archive follow-ups preserve conversation IDs and turns including 0');
}
