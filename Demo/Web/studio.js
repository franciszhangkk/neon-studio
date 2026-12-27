'use strict';
const $=s=>document.querySelector(s);
const bridge=window.webkit?.messageHandlers?.office;
const send=(action,value='')=>bridge?.postMessage({action,value});
const icons={
 folder:'M2 6V4h8l2 3h10v13H2ZM2 10h20',
 fish:'M7 12Q14 2 22 12Q14 22 7 12L2 7V17ZM17 12h.01M13 7l-2-3 6 3',
 heart:'M12 21 3 12C-2 4 7 0 12 7 17 0 26 4 21 12Z',
 game:'M8 6h8q3 0 4 4l2 7q0 5-7-1H9q-7 6-7 1l2-7q1-4 4-4ZM8 9v5m-2.5-2.5h5M16 10h.2m2 3h.2',
 bowl:'M2 11H22Q21 18 15 19H9Q3 18 2 11ZM8 21h8M8 8q-2-2 0-5m4 5q-2-2 0-5m4 5q-2-2 0-5',
 paw:'M6 16c0-2 4-6 6-6s6 4 6 6-1 4-3 4l-3-1-3 1c-2 0-3-2-3-4ZM8 3a1.5 2.3 0 1 0 .1 0M16 3a1.5 2.3 0 1 0 .1 0M3 8a1.5 2 0 1 0 .1 0M21 8a1.5 2 0 1 0 .1 0',
 lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
 usage:'M3 3v18h18 M8 16v-5 M13 16V5 M18 16V8',
 sync:'M20 11a8 8 0 0 0-14-5L3 9m0-6v6h6M4 13a8 8 0 0 0 14 5l3-3m0 6v-6h-6',
 settings:'M4 6h4m5 0h7M4 12h9m5 0h2M4 18h2m5 0h9M8 4h5v4H8zM13 10h5v4h-5zM6 16h5v4H6z',
 pin:'M9 3h7l-1 5 4 5v2H5v-2l5-5z M12 15v6',
 fit:'M4 9V4h5M15 4h5v5M4 15v5h5M15 20h5v-5',
 plus:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M6 6l12 12M6 18L18 6',
 arrow:'M9 5l7 7-7 7',open:'M12 5H5v14h14v-7M14 4h6v6M10 14L20 4',
 crew:'M3 20v-2a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v2M16 5a3 3 0 0 1 0 6m2 3a4.5 4.5 0 0 1 3 4v2M9 4a3.5 3.5 0 1 0 .01 0Z',
 mail:'M3 5h18v14H3ZM3 6l9 7 9-7',
 shop:'M5 12v8h14v-8M5 4h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0ZM10 20v-5h4v5',
 play:'M6 4v16l13-8Z',moon:'M20 14A9 9 0 0 1 10 4a8.5 8.5 0 1 0 10 10Z',
 cpu:'M5 5h14v14H5zM9 9h6v6H9zM9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3'
};
function icon(key){
  if(key==='coin')return '<svg viewBox="0 0 20 20"><path fill="#b75f23" d="M5 2H15V4H18V6H20V15H17V18H14V20H6V18H3V15H1V6H3V4H5Z"/><path fill="#ffc455" d="M6 1H14V3H17V5H19V13H17V16H14V18H6V16H3V13H1V6H3V3H6Z"/><path fill="#fff297" d="M6 2H14V4H6V6H4V12H2V6H4V4H6ZM9 5H12V13H9Z"/><path fill="#eb8f27" d="M7 6H9V14H13V15H7Z"/></svg>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
}
document.querySelectorAll('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon));
const blank=()=>({credits:0,lamp:false,lamps:[],themes:{},looks:{},desks:{},deskSelection:{},deskPrice:20,deskStep:4,parcels:[],leisure:freshLounge()});
let live={project:'mac 智能桌面',rows:[],book:blank(),issue:'',warning:''},ready=false;
let sim=null,panel='',selected='',people=[],focus=null,toastTimer,replayTimer;
const data=()=>sim||live;
const clock=at=>new Date(at*1000).toLocaleTimeString('zh-CN',{hour12:false});
const short=id=>id.slice(-5).toUpperCase();
const escapeText=str=>String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const stateLabel=p=>data().issue?'待确认':({working:window.DeskStatus?.label(p)||'工作中',done:p.parent?'已交接':p.unread?'待查收':'已完成',waiting:waitingLabel(p),failed:'失败',aborted:'已中断',unknown:'待确认',activity:'待确认'})[p.state];
const realFloor=new FloorPlan();
let demoFloor,plan={rooms:[],meetings:[],managers:[],leaders:[]},meetingKey='',roomKey='',bossKey='',shopKey='';
let discussionKey='',deferredDiscussion=false;
function headshot(p){
  return `<canvas width="100" height="100" data-style="${p.style}" data-pose="${p.state==='waiting'?'wait':'idle'}" data-source="${p.source||'codex'}" data-boss="${p.manager?'1':'0'}"></canvas>`
}
const staffIndex=new Map();
function toast(s){
   clearTimeout(toastTimer);$('#toast').textContent=s;$('#toast').hidden=false;
   toastTimer=setTimeout(()=>$('#toast').hidden=true,3100)
}
function avatar(p){
  return `<div class="portrait">${headshot(p)}</div>`
}
const actions={idle:'待机',walk:'走路',walkUp:'背面',sit:'工作',wait:'举手',deliver:'助手交接'};
let castPose='idle', castStart=0, castTimer=0;
function castMarkup(){
 return '<div class="cast">'+Object.entries(platforms).map(([source,meta])=>`<div style="--tint:${meta.color}"><canvas width="600" height="360" data-preview="${source}"></canvas><b>${meta.title}</b></div>`).join('')+'</div>'
}
window.paintCastFrame=(pose,t)=>{clearTimeout(castTimer);renderCastFrame(pose,t)};
function previewCast(){
 clearTimeout(castTimer);
 const full=panel==='cast',cute=live.prefs?.cute!==false;
 const pose=full?castPose:'idle';
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const time=reduced?0:(performance.now()-castStart)/1000;
 if(full)renderCastFrame(pose,time);
 document.querySelectorAll('canvas[data-preview]').forEach((c,i)=>{
   const g=c.getContext('2d'),src=c.dataset.preview;
   g.clearRect(0,0,c.width,c.height);
   for(const boss of [true,false]){
     const t=reduced?0:time+(boss?.1:.4)*i;
     const moving=pose==='walk'||pose==='deliver';
     const action=boss&&pose!=='walk'?'idle':pose;
     const dir=moving?(boss&&pose==='deliver'?1:-1):boss?1:-1;
     const x=boss?152:448;
     g.fillStyle='#060c24b3';g.beginPath();g.ellipse(x,316,93,14,0,0,7);g.fill();
     drawCrew(g,x,316,boss?275:260,0,action,t,dir,t*(boss?1.2:1.65)%1,src,boss,cute)
   }
 });
 if(full&&!reduced)castTimer=setTimeout(previewCast,66);
}
function portraits(){
 clearTimeout(castTimer);
 if(panel==='settings'||panel==='cast')previewCast();
 if(panel==='roster')document.querySelectorAll('#panel canvas[data-team]').forEach(drawTeamPortrait);
 document.querySelectorAll('canvas[data-style]').forEach(c=>{
  const k=Number(c.dataset.style),g=c.getContext('2d'),source=c.dataset.source,boss=c.dataset.boss==='1';
  g.clearRect(0,0,100,100);
  const cute=live.prefs?.cute!==false;
  drawCrew(g,50,cute?132:boss?149:163,cute?122:boss?128:161,k,c.dataset.pose||'idle',0,boss?1:-1,0,source,boss,cute);
  c.parentNode.style.borderColor=platforms[source].color+'77'
 })
}
window.addEventListener('cast-loaded',portraits);
function employee(id){
 const names=['小舟','小桃','阿栗','阿泽','小葵','阿星','阿宁','小夏','小宇','芋圆','朵朵','明川'];
 const known=sim?sim.staff:staffIndex;
 // Reserve odd badges for assistants. Main badges persist in the native ledger.
 const badge=live.book.badges?.[id];
 const look=data().book.looks?.[id];
 if(!sim&&Number.isSafeInteger(badge)&&badge>=0) {
   const n=badge*2;
   return {name:staffName(n,names),style:look??n%5}
 }
 if(!known.has(id))known.set(id,known.size);
 const n=sim?known.get(id):known.get(id)*2+1;
 const name=sim&&id==='p'?'小桃':sim&&id==='a'?'阿栗':sim&&n>0?staffName(n+2,names):staffName(n,names);
 return {name:name||'员工 '+(n+1),style:look??n%5}
}
function staffName(n,initial){
 if(n<initial.length)return initial[n];
 const first='小阿星月海云亦静子南北安千可春悠青清冬晓言辰舟木',
       last='悠蓝禾遥朔言然橙照语林墨屿川竹柚鹿羽岚雪铃棠霖阳';
 const i=n-initial.length;
 return i>=first.length*last.length?'同事'+(n+1):first[Math.floor(i/last.length)]+last[i%last.length]
}
let deliveries=[];
function buildPeople(model){
 const list=[],openKeys=new Set(deliveries.map(item=>item.key));
 for(const main of model.rows.filter(r=>!r.parent).sort((a,b)=>a.start-b.start)){
 
    const group=[main,...model.rows.filter(p=>p.parent===main.id).sort((a,b)=>a.start-b.start)];
    group.forEach(p=>{
      const key=p.id+'/'+p.turn, source=p.source||'codex';
      list.push({...p,taskFocus:live.prefs?.taskSpeech===false?undefined:p.taskFocus,source,key,...employee(p.id),color:platforms[source].color,unread:openKeys.has(key)})
    })
 }
 // A receipt can outlive its provider's recent-activity window. Recover a
 // waiting employee in a retained room without manufacturing a working turn.
 for(const item of deliveries){
   if(!item.studio||list.some(p=>p.id===item.id))continue;
   const source=item.source||'codex';
   list.push({...item,...employee(item.id),source,color:platforms[source].color,parent:'',
     start:item.at,state:'done',step:'结果待查收',unread:true,log:[]})
 }
 return list.sort((a,b)=>Number(busy(b))-Number(busy(a)));
}
function firstRequest(pending){
 return pending.find(p=>p.waitingKind==='approval')||pending[0]
}
function updateNotice(){
 const request=sim&&firstRequest(live.rows.filter(p=>p.state==='waiting'));
 const action=request?.waitingKind==='approval'?'审批':request?.waitingKind==='input'?'回答':'确认';
 const notice=$('#notice');
 const waiting=meetingStrategy.requests()[0];
 if(waiting){
    notice.disabled=false;notice.classList.toggle('hasRequest',true);
    notice.textContent=meetingName(waiting.host)+' 等你确认邀请 · 查看议题 ›';
    return
 }
 notice.disabled=!request;
 notice.classList.toggle('hasRequest',!!request);
 notice.textContent=request?'真实任务 · '+software(request).title+' 等你'+action+'　退出回放查看 ›':data().warning||data().issue||'';
}
window.studioFeed=payload=>{
 const old=live; live=payload;
 live.book.leisure??=freshLounge();
 const purchase=ready&&!sim&&!window.FloorShop?.buyingAmenity&&['cat','garden'].find(k=>live.book.leisure[k]&&!old.book.leisure[k]);
 const expanded=ready&&!sim&&Object.keys(live.book.desks||{}).find(id=>deskCapacity(live.book,id)>deskCapacity(old.book,id));
 if(expanded)panel='';
 const gain=live.book.parcels.length-old.book.parcels.length;
 const invited=ready&&!sim&&live.rows.find(p=>p.discussion&&discussing(p.discussion)&&
   !old.rows.some(q=>q.discussion?.id===p.discussion.id));
 if(invited&&!panel&&!gain)toast(meetingName(invited.discussion.host)+' 邀请了 '+guestName(invited.discussion)+' · 点上方会议室旁听');
 if(ready&&gain>0){window.StudioSFX?.play('deliver');toast(sim?'真实任务已完成，退出回放后查收':`${gain} 份结果待查收　+${gain*10} 积分`)}
 const milestone=ready&&!sim&&live.book.leisure.cat&&catStories.findLast(s=>
   s.day>(old.book.leisure.catDays||0)&&s.day<=live.book.leisure.catDays);
 const koi=ready&&!sim&&live.book.leisure.garden&&KoiGarden.species.findLast(s=>
   s.day>old.book.leisure.days&&s.day<=live.book.leisure.days);
 const relic=ready&&!sim&&gain>0&&window.StudioGallery?.reward(live.book);
 if(milestone||koi||relic)toast([gain>0&&'+'+gain*10+' 积分',milestone&&'猫咪日记新增「'+milestone.title+'」',
   koi&&'庭院新成员「'+koi.name+'」',relic].filter(Boolean).join(' · '));
 if(!sim&&panel==='letter'){
   const item=live.book.parcels.find(p=>p.key===selected);
   if(item?.read&&old.book.parcels.some(p=>p.key===selected&&!p.read))panel='';
   else if(item&&!item.read){
     const active=live.rows.find(p=>p.id===item.id&&busy(p));
     if(active&&active.turn!==item.turn)panel='';
     else if(active?.state==='waiting'){panel='person';tab='work'}
   }
 }
 if(ready&&live.book.lamps.length>old.book.lamps.length&&!sim){panel='';scene.zoom('fit');toast('琥珀灯已点亮，装修已保存')}
 ready=true;
 window.StudioGrowth?.sync?.(live.book);
 if(!old.cindyBridge&&live.cindyBridge&&ready&&old.online)toast('Cindy 审批提醒已接入');
 if(sim){updateNotice();$('#pin').classList.toggle('selected',live.pinned);if(panel==='settings'||meetingMenu.localPage()||old.prefs?.quick!==live.prefs?.quick||old.prefs?.cute!==live.prefs?.cute)render();return}
 render();
 if(expanded)expandedStudio(expanded);
 if(purchase)showLounge(purchase==='cat'?'cat':'feed');
 else if(loungeOpen&&!loungeGuide&&live.book.leisure.style!==old.book.leisure.style&&!['cat','feed'].includes(loungeFocus))showLounge('feed')
};
window.openResult=(ok,source,message)=>{
 if(!ok)return toast(message||'打开失败，任务状态未改变');
 const next=source==='deepseek'?'已请求打开 Harness，请选择原会话':source==='antigravity'?'已定位到 Antigravity 主对话':'已请求打开原对话';
 toast(next)
};
window.setupResult=ok=>toast(ok?'请在 Cindy 中确认导入并启用，接入后这里会自动更新':'未能打开导入页，请检查 Cindy 是否已安装');
let tab='dialogue',requestSerial=0,reading=null,helperMenu=null;
let formattedChat=true;
function forgetText(){
 if(reading&&!sim&&bridge)bridge.postMessage({action:'releasePictures',token:reading.token});
 window.chatPictures?.clear();
 if(reading){reading=null;++requestSerial}
}
function transcript(p,receiptInfo='',extras=''){
 const sample=sim&&p.id;
 const sampleMsg=sample==='lead'?(sim.discussionDemo?'帮我设计一个不会打断阅读的审批提醒。':p.turn==='follow'?'请再补充一下讨论室的座位和动线。':'检查办公室的工位和走道，给桌灯留个位置。'):null;
 const stamp=p.key+'|'+(p.state||'done')+'|'+(p.at||0)+'|'+(p.replyID||p.questionRef||'');
 if(reading?.stamp!==stamp){
   const cached=!p.questionRef&&reading?.key===p.key&&reading.replyID===p.replyID?reading.body:null;
   reading={key:p.key,stamp,replyID:p.replyID,body:cached,token:++requestSerial,filesOpen:!!cached&&reading.filesOpen};
   if(sim){
     reading.body={name:sim.duplexDemo?roomName(sim,p.studio):sim.discussionDemo?'审批提醒方案':'办公室布置方案',messages:[
       ...(sampleMsg?[{role:'user',text:sampleMsg,at:p.start}]:[]),
       {role:'assistant',text:p.step,at:p.at,final:p.state==='done'}
     ]}
   }else bridge?.postMessage({action:'dialogue',value:p.key,token:reading.token})
 }
 const body=reading.body;
 const intro=content=>receiptInfo?'<div class="receiptInfo">'+receiptInfo+content+'</div>':content;
 if(!body)return intro('<p class="chatNote" data-loading="'+reading.token+'">正在读取本轮对话…</p>')+extras;
 if(body.unavailable)return intro('<p class="chatNote">本轮暂无可读原文，请回到对应应用查看。</p>'+btn('refreshChat','重新读取'))+extras;
 const name=body.name?'<h4 class="chatTitle">'+escapeText(body.name)+'</h4>':'';
 const headings=body.messages.map(m=>{
    if(m.imageOnly&&!formattedChat)return '';
    const user=m.role==='user';
    return `<article class="message ${user?'mine':m.final?'final':''}">
     <div class="flex"><b>${user?'你':m.imageOnly?'生成图片':m.questions?.length?'提问':m.final?'最终回复':'进度消息'}</b><time>${clock(m.at)}</time></div>
     ${chatMarkdown.body(m,formattedChat)}</article>`
 }).join('');
 const empty=p.parent?'助手尚未发来公开回复，可打开主对话查看你的要求。':'这轮暂时还没有可显示的文字。';
 const jump=headings?'<div class="chatJump">'+btn('first','看开头','','link')+btn('last','看最新','','link')+'</div>':'';
 return intro(name)+extras+`<div class="messages">${headings||'<p class="chatNote">'+empty+'</p>'}${body.truncated?'<p class="chatNote">这轮内容较长，完整记录请回原对话查看。</p>':''}</div>`+jump
}
// Keep the transcript and its loaded media in place while browsing files.
function setReceiptFiles(open){
 const list=$('#receiptFiles'),toggle=$('#panel [data-do=toggleFiles]');
 if(panel!=='letter'||!reading||!list||!toggle)return;
 if(open)setConversationHelpers(false);
 reading.filesOpen=open;
 list.hidden=!open;
 toggle.setAttribute('aria-expanded',String(open));
 if(open){
    sizeReceiptFiles();
    list.scrollTop=0;
    list.querySelector('button')?.focus({preventScroll:true})
 }
}
function sizeReceiptFiles(){
 const list=$('#receiptFiles'),body=$('#panel .receiptBody'),helpers=$('#panel .helperMenu');
 if(panel!=='letter'||!reading?.filesOpen||!list||!body)return;
 const bounds=body.getBoundingClientRect();
 const top=helpers?Math.max(0,helpers.getBoundingClientRect().bottom-bounds.top+5):0;
 list.style.top=top+'px';
 list.style.maxHeight=Math.max(0,bounds.height-top-8)+'px'
}
function sizeConversationHelpers(){
 const list=$('#conversationHelpers'),bounds=panel==='letter'?$('#panel .receiptBody'):$('#panel');
 if(!helperMenu?.open||!list||!bounds)return;
 list.style.maxHeight=Math.max(0,Math.min(300,bounds.getBoundingClientRect().bottom-list.getBoundingClientRect().top-8))+'px'
}
function setConversationHelpers(open){
 const list=$('#conversationHelpers'),toggle=$('#panel [data-do=toggleHelpers]');
 if(!helperMenu||!['person','letter'].includes(panel)||!list||!toggle)return;
 if(open)setReceiptFiles(false);
 helperMenu.open=open;
 list.hidden=!open;
 toggle.setAttribute('aria-expanded',String(open));
 if(open){sizeConversationHelpers();list.focus({preventScroll:true})}
}
window.addEventListener('resize',()=>{sizeConversationHelpers();sizeReceiptFiles()});
window.studioDialogue=(token,body)=>{
 if(token!==reading?.token||sim||!['person','letter'].includes(panel))return;
 reading.body=body;
 reading.pictureToken=token;
 renderPanel(true);
 // The nonactivating desktop panel can focus the first textarea on open.
 // In that case sync() keeps the editor alive, so mount only the late history.
 const pending=$('#panel .chatNote[data-loading="'+token+'"]');
 if(panel!=='person'||!pending?.isConnected||reading?.token!==token)return;
 const p=people.find(p=>p.key===selected&&selected===reading.key);
 if(!p)return;
 pending.outerHTML=transcript(p);
 if(body.messages?.length&&!$('#panel .panelTitle .mdMode')){
   $('#panel .panelTitle [data-do=close]')?.insertAdjacentHTML('beforebegin',markdownToggle())
 }
 const chat=$('#panel .messages');
 window.chatPictures?.mount(chat,reading);
 if(chat)chat.scrollTop=chat.scrollHeight
};
function markdownToggle(){return btn('markdownMode',formattedChat?'看原文':'看排版','','mdMode')}
function preferences(){
 const {quick=false,cute=true,taskSpeech=true}=live.prefs||{};
 return '<h2>全员造型</h2><div class="choices">'+btn('cute','<span>全员 Q 版</span><b>'+(cute?'开':'关')+'</b>',cute?'no':'yes','choice'+(cute?' chosen':''))+
 '<button class="showCast" data-do="cast">'+castMarkup()+'<span>查看 20 人动作图鉴 ›</span></button>'+btn('roster','四支团队 · 查看员工原画','','secondary')+'</div>'+ 
 '<h2>头顶气泡</h2>'+btn('taskSpeech','<span>说说手头的任务</span><b>'+(taskSpeech?'开':'关')+'</b>',taskSpeech?'no':'yes','choice'+(taskSpeech?' chosen':''))+
 '<p class="chatNote">在本机识别任务主题，开会时显示公开议题和发言摘录。关闭后隐藏场景简报，员工只说动作，不再为气泡读取任务文字。</p>'+
 '<h2>原位查收</h2><p class="chatNote">员工完成任务后，点头顶的感叹号查看结果。你可以继续追问，或点「完成并归档」把结果收进收件箱。</p><h3>走路与进出电梯</h3>'+
 btn('quick','<span>快速入座和退场</span><b>'+(quick?'开':'关')+'</b>',quick?'no':'yes','choice'+(quick?' chosen':''))+
 '<p class="chatNote">正常速度下，大家依次进电梯。助手将文件交给主理人。归档时只有信封飞向收件柜。开启快速模式会跳过移动动画。</p>'
}

function render(){
 const d=data(),book=d.book;
 deliveries=readyDeliveries(book.parcels,d.rows);
 people=buildPeople(d);
 if(panel==='person'&&people.some(p=>p.key===selected&&p.unread))panel=sim?'sample':'letter';
 plan=(sim?demoFloor:realFloor).compose(d,people);
 const active=people.filter(busy),pending=active.filter(p=>p.state==='waiting');
 const waiting=firstRequest(pending);
 requestUI.footer(pending);
 const mail=deliveries;
 focus=waiting||(mail.length?people.find(p=>p.key===mail[0].key):active.find(p=>!p.parent)||active[0])||null;
 const lastFailure=people.find(p=>['aborted','failed'].includes(p.state)&&Date.now()/1000-p.at<300);
 const n=people.filter(p=>p.parent&&p.state==='done'&&active.some(a=>a.id===p.parent)).length;
 const total=Object.keys(platforms).length,connected=meetingMenu.connected().length;
 $('#connection').textContent=sim?'模拟回放':!ready?'读取中':`本机监控 ${connected}/${total}`;
 $('#connection').title='查看本机任务读取状态；高级操作在平台详情中设置';
 $('#connection').style.setProperty('--status',sim?'#a697ff':live.issue||connected<total?'#ffa55e':'#50edbb');
 $('#pin').classList.toggle('selected',!!live.pinned);
 $('#pin').title=live.pinned?'取消置顶':'窗口置顶';
 $('#project').textContent=`${plan.zoneCount} 个工区${plan.overflow?'（临时 +'+plan.overflow+'）':''} · ${plan.meetings.length?plan.meetings.length+' 场讨论':plan.managers.length?plan.managers.length+' 位主管巡视':'暂无巡视'}  ﹀`;$('#credits').textContent=book.credits;
 window.StudioBrief?.update(d.away);
 if(panel==='away'&&!d.away)panel='';
 $('#badge').hidden=!mail.length;$('#badge').textContent=mail.length;
 updateNotice();
 document.body?.classList?.toggle('replaying',!!sim);
 $('#replayText').textContent=sim?'退出回放':'操作演示';
 $('#replay span:first-child').innerHTML=icon(sim?'close':'play');
 let line='在任一项目里启动任务，或点右下角操作演示',head='工作室待命',img=icon('moon');
 if(d.issue){head='正在重新连接';line='任务状态待确认，点击重试';img=icon('cpu')}
 else if(pending.length>1){head=pending.length+' 人举手等你处理';line=[...new Set(pending.map(p=>software(p).title+' · '+waitingLabel(p)))].join('，')}
 else if(waiting){head=waiting.name+' · '+waitingLabel(waiting);line=software(waiting).title+' · '+waiting.step}
 else if(mail.length){head=mail.length===1?employee(mail[0].id).name+' 完成了任务':`有 ${mail.length} 份交付待查收`;line=software(mail[0]).title+' · '+roomName(d,mail[0].studio)+' · 点此查收';img=icon('mail')}
 else if(active.length){
    head=`${active.length} 人在岗`+(n?`  ·  ${n} 位助手已交接`:'');
    const talk=live.prefs?.taskSpeech!==false&&discussing(focus.discussion)&&meetingBrief(focus.discussion);
    line=talk?'正在讨论 · '+talk.topic:software(focus).title+" · "+focus.name+'  ·  '+focus.step;
 }else if(lastFailure){head=lastFailure.step;line='点开成员可查看这轮状态';img=icon('crew')}
 else if(book.parcels.some(b=>b.read)){
   head='本轮已归档';
   line=!(book.decor?.layout?.garden?.[1]!=null||book.decor?.levels?.garden)&&book.credits>=10?'商店可添置花木盆栽 · 10 积分':'工作室已保存 · 等待下一轮任务'
 }
 else if(sim?.leaderDemo){head='领导工作室试玩';line='点窗下的唱片换首歌，或选一位主管去休息区逛逛'}
 else if(!ready){head='正在连接工作室';line='读取本机工作状态'}
 if(sim?.duplexDemo&&mail.length&&!waiting){
   const p=mail[0];
   line=p.id==='a'&&!book.leisure.cat&&book.credits>=30?'喜欢逗猫 · 可以先开 2F 猫屋再查收':
     '喜欢'+hobbyName(hobbyFor(p))+' · '+(book.decor.auto?'查收后自动上楼休息':'查收后可邀请上楼')
 }
 if(focus&&!d.issue)img=headshot(focus);
 $('#face').innerHTML=img;$('#headline').textContent=head;$('#line').textContent=line;
 window.StudioGallery?.sync(d,live.prefs);
 window.SocialLife?.sync(d);
 window.Duplex?.sync(d);
 scene.sync(people,book,sim?.duplexDemo?'duplex':sim?.leaderDemo?'leaders':sim?.loungeDemo?'lounge':sim?.discussionDemo||sim?.guide?'discussion':sim?.deskDemo?'capacity':sim?.expanded?'expansion':sim?'replay':'live',!!d.issue,
   sim?.discussionDemo||sim?.guide||sim?.expanded&&!sim.leaderDemo&&(!sim.deskDemo||!sim.moved)?{...live.prefs,quick:true}:live.prefs,plan);
 window.Duplex?.roster();
 window.FloorShop?.settle(book);window.FreeEditor?.settle(book);window.LifeShop?.settle(book);window.Pastimes?.sync();
 renderTutorial();renderPanel(true);
 window.StoryCampaign?.sync();
 window.StudioOnboarding?.sync();
}
const btn=(action,title,key='',style='secondary',disabled=false,label='')=>`<button class="${style}" data-do="${action}" data-key="${escapeText(key)}"${label?' aria-label="'+escapeText(label)+'"':''} ${disabled?'disabled':''}>${title}</button>`;
function locationName(p){
 if(p.meetingIndex>=0)return plan.commons[p.meetingIndex].name;
 if(p.sharedIndex>=0)return plan.commons[p.sharedIndex].name;
 const room=plan.rooms.find(r=>r.id===p.studio);
 if(room&&p.deskSlot>=0)return '工位 '+((p.roomIndex-room.index)*4+p.deskSlot+1);
 return ''
}
function personRow(p){
 return `<button class="row" data-do="${p.unread?'delivery':'person'}" data-key="${escapeText(p.key)}">${avatar(p)}<div><strong>${p.name} · ${p.guest?'特邀同事':p.parent?'助手':'主理人'}</strong><small>${software(p).title} · ${locationName(p)||escapeText(p.step)}</small></div><span class="spacer"></span><span class="muted">${stateLabel(p)}</span>${icon('arrow')}</button>`
}
function showEmpty(key,title,text){
 return `<div class="empty">${icon(key)}<h2>${title}</h2><p>${text}</p></div>`
}
function receiptActions(item){
 if(sim?.briefDemo||sim?.duplexDemo)return item.read?'<p class="chatNote">已归档</p>':btn('archive','完成并归档',item.key,'primary');
 if(sim?.discussionDemo)return '<div class="actions">'+btn('discussionDemo','重播讨论',sim.discussionDemo)+(item.read?'':btn('archive','完成并归档',item.key,'primary'))+'</div>';
 const f=sim?.followed?'':btn('follow',item.source==='antigravity'?'打开原对话追问':'继续追问',item.key,item.read?'primary':'secondary');
 if(item.read)return '<div class="actions"><span class="muted signed">已归档</span>'+f+'</div>';
 const group=archiveGroup(data().book.parcels,item.key);
 const latest=deliveries.find(p=>p.id===item.id);
 if(latest?.key!==item.key)return latest?btn('delivery','回到最近一轮',latest.key,'primary'):'<p>有新任务进行中</p>';
 const history=group.length>1?'<div class="receiptHistory"><h3>本次归档共 '+group.length+' 轮</h3><div>'+
     group.slice(1).map((p,i)=>btn('delivery','第 '+(group.length-1-i)+' 轮 · '+clock(p.at),p.key,'link')).join('')+'</div></div>':'';
 const note=sim?(sim.followed?'这轮追问已经完成。':'追问时小舟会留在原位，继续完善方案。'):
   (item.source==='deepseek'?'请在 Harness 选择原会话追问。':item.source==='antigravity'?'将在 Antigravity 中定位对应主对话，等你输入新要求。':'追问将打开原对话，等你输入新要求。');
 return history+'<div class="actions">'+f+btn('archive','完成并归档',item.key,'primary')+'</div><p class="chatNote">'+note+'</p>'
}
function deliveryRows(items){
 return items.map(item=>{
   const p={...item,...employee(item.id)};
   return `<button class="row" data-do="delivery" data-key="${escapeText(item.key)}">${avatar(p)}<div><strong>${p.name} · ${escapeText(roomName(data(),item.studio))}</strong><small>${software(p).title} · ${clock(p.at)}</small></div><span class="spacer"></span><span class="gold">查收</span>${icon('arrow')}</button>`
 }).join('')
}
// Keep a listener attached to the exact turn, including after the room is
// vacated or immediately reused. The live feed and receipts are the only sources.
function discussionFor(key){
 return people.find(p=>!p.parent&&p.key===key&&p.discussion)||
   data().book.parcels.find(p=>p.key===key&&p.discussion)
}
const discussing=d=>d?.state==='asking'||d?.state==='replied';
const meetingName=platform=>platform==='deepseek'?'DeepSeek':platform==='gemini'?'Gemini':platform==='cindy'?'Cindy':'Codex';
function briefByline(brief){
 if(brief.kind==='failed')return '讨论未完成';
 return (brief.speaker?meetingName(brief.speaker)+' · ':'')+({question:'提问',opinion:brief.authored?'观点':'意见摘录',conclusion:'结论'})[brief.kind]
}
const guestName=d=>meetingName(d.target||d.provider);
const discussionTitle=d=>[d.host,...discussionGuests(d)].map(meetingName).join(' × ');
function discussionLink(p){
 if(!p.discussion)return '';
 const d=p.discussion;
 return btn('discussion',icon('crew')+'<span>'+(discussing(d)?'旁听讨论':'查看会议记录')+' · '+discussionTitle(d)+'</span>'+icon('arrow'),p.key,'discussionLink')
}
function conversationHelpers(p){
 const key=panel+'|'+p.key;
 if(helperMenu?.key!==key)helperMenu={key,open:false};
 const a=p.assessment,d=p.discussion;
 if(!a&&!d){helperMenu.open=false;return meetingStrategy.detail(p)}
 const label=d?'帮手详情':'会议判定';
 const status=d?(d.state==='failed'?'邀请未完成':discussing(d)?'正在复核':'已结束'):
   a.state==='pending'?'等待确认':a.grade==='A'?'独立完成':'';
 const guests=d?discussionGuests(d).map(meetingName).join('、'):'';
 return meetingStrategy.confirmations(p.key)+`<div class="helperMenu"><button class="helperToggle fileToggle" data-do="toggleHelpers" aria-controls="conversationHelpers" aria-expanded="${helperMenu.open}">
   ${icon('crew')}<span>${label}</span><small>${escapeText([guests,status].filter(Boolean).join(' · '))}</small></button>
   <div id="conversationHelpers" role="region" aria-label="${label}" tabindex="-1"${helperMenu.open?'':' hidden'}>${meetingStrategy.detail(p,false)}${discussionLink(p)}</div></div>`
}
function recentDiscussions(excludeSeated=false){
 const items=new Map();
 for(const p of [...people,...data().book.parcels]){
   if(p.discussion&&!p.parent&&!items.has(p.key))items.set(p.key,p)
 }
 if(excludeSeated)for(const table of plan.meetings)items.delete(table.key);
 const recent=[...items.values()].sort((a,b)=>b.discussion.at-a.discussion.at).slice(0,5);
 if(!recent.length)return '';
 return '<h3>最近的跨平台讨论</h3>'+recent.map(p=>{
   const d=p.discussion;
   const label=discussing(d)?'讨论中':d.state==='failed'?'未完成':clock(d.at);
   return btn('discussion','<div><strong>'+escapeText(d.topic)+'</strong><small>'+discussionTitle(d)+' · '+escapeText(roomName(data(),p.studio))+'</small></div><span class="spacer"></span><span class="muted">'+label+'</span>'+icon('arrow'),p.key,'row')
 }).join('')
}
function discussionPanel(p){
 const d=p.discussion,name=guestName(d),active=discussing(d);
 const brief=meetingBrief(d);
 const host=d.host||'codex',speakers=new Map([[host,{...employee(p.id),source:discussionSource(host)}]]);
 for(const guest of discussionGuests(d)){
   speakers.set(guest,{...employee(discussionGuestID(d,guest)),source:discussionSource(guest),guest})
 }
 const status=d.state==='asking'?'等待 '+name+' 回复':d.state==='replied'?'已收到回复':d.state==='failed'?'讨论未完成':'已散会';
 const speeches=d.messages.map((m,index)=>{
   const speaker=speakers.get(m.speaker);
   if(!speaker)return '<div class="systemLine"><time>'+clock(m.at)+'</time> '+escapeText(m.text)+'</div>';
   const role=index===0?' · 发起人':d.state==='closed'&&index===d.messages.length-1&&m.speaker===host?' · 结论':'';
   const meta=software(speaker);
   return `<article class="speech" style="--speaker:${meta.color}">${avatar(speaker)}
    <div class="bubble"><div class="flex"><b>${speaker.name} · ${meetingName(m.speaker)}${role}${m.speaker==='cindy'&&m.model==='Opus 5.5'?' · Opus 5.5':''}</b><time>${clock(m.at)}</time></div>
    ${m.model&&(m.speaker==='deepseek'||m.speaker==='gemini'||m.speaker==='cindy'&&m.model!=='Opus 5.5')?'<small class="gmReceipt">'+escapeText(m.model)+'</small>':''}
    ${chatMarkdown.body(m,formattedChat)}</div></article>`
 }).join('');
 return `<section class="discussion">
   <div class="flex"><span>${d.mode==='C'?'C':'B'} · ${discussionTitle(d)}${sim?' · 模拟':''}</span><span class="spacer"></span>
     <span class="${active?'online':d.state==='failed'?'gold':'muted'}">${status}</span></div>
   <p class="mt-who">${meetingName(host)} 邀请了 ${discussionGuests(d).map(meetingName).join(' 和 ')}</p>
   <h2>${escapeText(d.topic)}</h2>
   ${brief?.excerpt&&d.messages.length>1&&d.state==='closed'?`<p class="meetingResult"><b>${brief.kind==='conclusion'?'结论':'末条意见 · 未记录结论'}</b>${escapeText(brief.excerpt)}</p>`:''}
   <div role="log" aria-label="会议公开发言" class="messages">${speeches||'<p class="chatNote">等待第一条公开发言…</p>'}</div>
   <div class="chatJump">${btn('first','看开头','','link')}<span>公开发言 · ${d.messages.filter(m=>m.speaker!=='system').length} 条</span>${btn('last','看最新','','link')}</div>
   ${!sim&&d.state==='failed'?btn('sources','检查讨论连接','','link'):''}
   </section>`
}
function openDiscussion(key,table=plan.meetings.find(m=>m.key===key)){
 discussionKey=key;meetingKey=table?.id||'';panel='conference';renderPanel()
}
document.addEventListener('selectionchange',()=>{
 if(deferredDiscussion&&window.getSelection()?.isCollapsed)renderPanel(true)
});
let lastMenuBody=null;
function renderPanel(keep=false){
 window.LifeShop?.sync();
 // Keep pointer capture and the selected item through native task polling.
 if(keep&&panel==='freeLayout'&&$('.freeViewport canvas'))return;
 if(window.studioHandoff?.sync(keep)){portraits();return}
 if(requestUI.sync(keep)){portraits();return}
 const inRoom=meetingMenu.roomPage(),localPage=meetingMenu.localPage();
 const trackingLeaders=panel==='leaders'||panel==='manager';
 const stableMenu=panel==='shop'&&shopTab==='life'||trackingLeaders||localPage||['roster','studios','studio','quote','invites','strategy','strategyTrial','meetingModels','conferenceList','breakHub','pastimes'].includes(panel);
 if(!stableMenu)lastMenuBody=null;
 const el=$('#panel'),d=data(),b=d.book,prev=keep?el.scrollTop:0;
 if(!['person','letter'].includes(panel))helperMenu=null;
 const helperScroll=keep?el.querySelector('#conversationHelpers')?.scrollTop:0;
 const helperFocus=keep&&document.activeElement?.closest?.('.helperMenu')?document.activeElement.dataset?.do||'region':null;
 const receiptScroll=keep&&panel==='letter'?['.receiptInfo','.receiptHistory>div','#receiptFiles'].map(s=>[s,el.querySelector(s)?.scrollTop]):[];
 const prevChat=keep?el.querySelector('.messages'):null;
 const selection=window.getSelection();
 const host=panel==='conference'&&discussionFor(discussionKey);
 deferredDiscussion=false;
 if(prevChat&&selection&&!selection.isCollapsed&&prevChat.contains(selection.anchorNode)){
   if(host||panel==='letter'||panel==='person'&&tab==='dialogue'){deferredDiscussion=true;return}
 }
 if(keep&&!sim&&!meetingStrategy.requests().length&&panel==='conferenceList'&&plan.meetings.length===1&&
    discussing(plan.meetings[0].lead.discussion)&&!prev){
   return openDiscussion(plan.meetings[0].key,plan.meetings[0])
 }
 const pinEnd=!prevChat||prevChat.scrollHeight-prevChat.clientHeight-prevChat.scrollTop<12;
 const scroll=prevChat?.scrollTop||0;
 const horizontal=Array.from(prevChat?.querySelectorAll?.('.mdTable, .mdCode pre')||[],n=>n.scrollLeft);
 const seen=keep&&host&&prevChat&&!pinEnd?Number(prevChat.dataset?.seen):null;
 if(panel!=='letter'&&!(panel==='person'&&tab==='dialogue'))forgetText();
 if(panel!=='person'){scene.restore();el.classList.toggle('left',panel==='leaders'||panel==='manager'&&scene.onRight(bossKey)||panel==='conference'&&scene.roomOnRight(meetingKey)||(['sample','letter'].includes(panel)&&scene.onRight(selected)))}
 document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('selected',x.dataset.do===panel));
 $('#mapActions').hidden=!!panel||loungeOpen||!!window.SocialLife?.open;
 window.SocialLife?.controls();
 loungeControls();
 usageWatch();el.classList.toggle('usagePanel',panel==='usage');
 el.classList.toggle('meetingMenu',inRoom||localPage);
 el.classList.toggle('floorPanel',panel==='freeLayout'||panel==='shop'&&shopTab==='floors'||panel==='breakHub'||panel==='pastimes');
 $('#connection').classList.toggle('mt-active',localPage);
 el.hidden=!panel;el.classList.toggle('gallery',panel==='cast'||panel==='roster'||panel==='sampleFile');
 el.classList.toggle('reading',!!host||panel==='cindyModels'||panel==='letter'||panel==='person'&&tab==='dialogue');
 const priorPicker=cindyPicker;
 if(cindyPanelStable(keep)){portraits();return}
 const search=keep&&cindyPicker&&priorPicker===cindyPicker&&document.activeElement?.id==='cindySearch'?document.activeElement:null;
 if(!panel){el.replaceChildren();portraits();return}
 let title='',symbol='',body='',fileToggle='';
 const room=plan.rooms.find(r=>r.id===roomKey);
 const tasks=team=>team.map(personRow).join('');
 const conferenceRow=m=>{
   const talk=m.lead.discussion;
   const label=talk?meetingName(talk.host)+' 邀请了 '+discussionGuests(talk).map(meetingName).join(' 和 '):m.team.length+' 人讨论中';
   return `<button class="row" data-do="conference" data-key="${escapeText(m.id)}"><i class="tile meetingTile">${icon('crew')}</i><div><strong>${escapeText(talk?.topic||m.title)}</strong><small>${escapeText(roomName(d,m.studio))} · ${m.review?'待查收':label}</small></div><span class="spacer"></span>${icon('arrow')}</button>`
 };
 const studioRow=r=>`<button class="row" data-do="studio" data-key="${escapeText(r.id)}"><i class="tile t${r.style}"></i><div><strong>${escapeText(r.title)}</strong><small>${r.span} 区 · ${r.seated.length}/${r.capacity} 席${r.discussing?' · '+r.discussing+' 人讨论':''}${r.shared.length?' · '+r.shared.length+' 人共享':''}${r.span<r.selected?' · 收起 '+(r.selected-r.span)+' 区':''}${r.index+r.span>residentZones?' · 临时 +'+(r.index+r.span-Math.max(r.index,residentZones)):''}</small></div><span class="spacer"></span>${icon('arrow')}</button>`;
 // A walk changes the label in place. Keep it out of the menu comparison
 // so that a poll between mouse-down and mouse-up preserves the button.
 const activity=p=>`<span data-activity="${p.key}">${p.state==='idle'?'':scene.managerActivity(p)}</span>`;
 const managerRow=p=>`<button class="row" data-do="manager" data-key="${p.key}">${avatar(p)}<div><strong>${p.name}</strong><small>${activity(p)}</small></div><span class="spacer"></span>${icon('arrow')}</button>`;
 const stroll=p=>p.state==='idle'?btn('stroll','出去逛逛',p.key,'stroll'):'';
 if(panel==='handoff'){
    title=window.studioHandoff.title();symbol='folder';body=window.studioHandoff.body()
 }else if(panel==='usage'){
    title='用量与余额';symbol='usage';body=usagePanel()
 }else if(panel==='geminiModels'){
    title='Gemini 讨论模型';symbol='settings';body=geminiModelPanel()
 }else if(panel==='cindyModels'){
    title='Cindy 讨论模型';symbol='settings';body=cindyModelPanel()
 }else if(meetingMenu.localPage()){
    title=panel==='sources'?'本机连接':panel==='sourceAdd'?'支持的本机 Agent':'平台详情';symbol='cpu';
    body=panel==='sourceDetail'?meetingMenu.detail():meetingMenu.sources()
 }else if(panel==='strategy'||panel==='strategyTrial'){
    title='会议室';symbol='crew';
    body=panel==='strategy'?meetingStrategy.page():meetingStrategy.trial()
 }else if(panel==='invites'||panel==='meetingModels'){
    title='会议室';symbol='crew';
    body=panel==='invites'?meetingMenu.invites():meetingMenu.models()
 }else if(panel==='studios'){
    title='项目工作室';symbol='cpu';
    body=zoneOverview(b)+(plan.rooms.map(studioRow).join('')||showEmpty('moon','工作室待命','第一个项目开工后，工区就会亮灯。'));
    if(plan.meetings.length)body+='<h3>下方会议室</h3>'+plan.meetings.map(conferenceRow).join('');
    body+='<div class="actions">'+btn('meetings','下方会议室')+btn('shared','共享工位 · '+plan.shared.length+' 人')+'</div>';
    body+=recentDiscussions();
    if(sim&&!sim.expanded&&!sim.discussionDemo)body+='<h3>体验工作室轮换</h3>'+btn('swap',sim.swapped?'让灵感资料库复工':'换一个项目进场','','primary')+'<p class="chatNote">换班前可以先给灵感资料库换个装修，回来后再看看。</p>';
    body+='<h3>模拟体验</h3><div class="tryFloor">'+btn('zoneDemo','调整工区 · 临时扩容与收回')+btn('deskDemo','体验扩建 · 同项目 6 个对话')+btn('expand','查看 5 个项目同时开工')+btn('discussionDemo','体验跨平台讨论','','primary')+btn('briefDemo','体验离开汇报与成果预览')+btn('handoffDemo','体验员工抱着文件夹交接')+'</div>';
 }else if(panel==='studio'){
    if(!room){panel='studios';return renderPanel()}
    title='管理工作室';symbol='cpu';
    body=btn('studios','‹ 全部工作室','','link')+'<h2>'+escapeText(room.title)+'</h2>'+
      (window.studioHandoff?.door(room.id)||'')+capacityCard(room,b)+
      '<h3>装修风格 · 随项目保存</h3><div class="choices">'+designs.map((d,i)=>btn('theme',`<i class="tile t${i}"></i><span>${d.title}</span><b>${room.style===i?'✓':''}</b>`,String(i),'choice decor'+(i===room.style?' chosen':''))).join('')+'</div>'+
      '<div class="actions">'+btn('locate','定位工作室',room.id,'primary')+btn('shop',room.lamp?'桌灯已点亮':'添置桌灯',room.id)+'</div><h3>在岗成员 · '+room.team.length+'</h3>'+tasks(room.team);
    body+=plan.meetings.filter(m=>m.studio===room.id).map(conferenceRow).join('');
    if(room.ready.length)body+='<h3>待查收</h3>'+tasks(room.ready);
    if(!room.team.length&&!room.ready.length)body+='<p class="chatNote">工区待命中。项目复工时沿用这里的装修。</p>';
 }else if(panel==='quote'){
    if(!room||room.selected<room.unlocked){panel=room?'studio':'studios';return renderPanel()}
    symbol='shop';title='解锁新工区';body=deskOffer(room,b);
 }else if(panel==='conferenceList'){
    title='会议室';symbol='crew';
    body=plan.meetings.map(conferenceRow).join('')+meetingMenu.activity()+recentDiscussions(true)
 }else if(panel==='common'){
    const f=plan.commons.find(c=>c.id===meetingKey);
    if(!f){panel='studios';return renderPanel()}
    title=f.name;symbol='crew';
    body=btn('locate','定位'+f.name,f.id,'primary');
    if(f.conference){
      body=meetingMenu.activity()+recentDiscussions()+btn('locate','定位'+f.name,f.id,'link')
    }else{
      body+='<h3>共享办公 · '+f.team.length+' / 4 席</h3>';
      for(const r of plan.rooms){
        const guests=f.team.filter(p=>p.studio===r.id);
        if(guests.length)body+=btn('studio',escapeText(r.title)+' · 管理工位 ›',r.id,'link')+tasks(guests);
      }
      body+='<p class="chatNote">项目满座时，员工免费使用这里的工位。专属工位有空位后，在岗员工会自动回工作室。</p>';
    }
 }else if(panel==='conference'&&sim?.guide&&host){
    title='会议室';symbol='crew';body=meetingMenu.guide(host.discussion)
 }else if(panel==='conference'){
    const m=plan.meetings.find(m=>m.id===meetingKey);
    if(!m&&!host){panel='conferenceList';return renderPanel()}
    title=m?.name||'会议记录';symbol='crew';
    const studio=m?.studio||host.studio;
    if(plan.rooms.some(r=>r.id===studio))body=btn('studio','‹ '+escapeText(roomName(d,studio)),studio,'link');
    if(host){
      body+=discussionPanel(host);
      if(sim?.discussionDemo)body+=discussionControls();
    }else body+='<h2>'+m.title+'</h2><p>'+software(m.lead).title+' · '+escapeText(m.lead.step)+'</p>';
    const key=m?.lead.key||host.key;
    const result=b.parcels.find(p=>p.key===key);
    body+='<div class="actions">'+(m?btn('locate','定位讨论室',m.id,'primary'):'')+
      (result?btn('delivery',result.read?'查看归档':'查看结果',key):btn('person','查看主对话',key))+'</div>';
    if(m)body+='<h3>本桌成员 · '+m.team.length+'</h3>'+tasks(m.team);
    if(!host)body+='<p class="chatNote">助手交接后，主理人优先回工作室汇总，满座时会到共享工位办公。</p>';
 }else if(panel==='leaders'){
    title='领导工作室';symbol='crew';
    body=RecordPlayer.markup+plan.leaders.map(p=>'<div class="leaderRow" style="--accent:'+p.color+'">'+managerRow(p)+stroll(p)+'</div>').join('');
    body+='<p class="chatNote">点主管头像可以串门、约伴出游。点唱片一起跳舞，有任务时主管会先去巡视。</p>'+
      btn('original','回到工作室','','secondary')
 }else if(panel==='manager'){
    const boss=plan.leaders.find(m=>m.key===bossKey);
    if(!boss){panel='crew';return renderPanel()}
    title=boss.state==='working'?'主管巡视':'主管动态';symbol='crew';
    body=`<div class="flex">${avatar(boss)}<div><h2>${boss.name} · ${software(boss).role}</h2><p>${activity(boss)}</p></div></div>`;
    body+=usageLink(boss);
    for(const r of plan.rooms.filter(r=>boss.projectRooms.includes(r.index))){
      body+='<h3>'+escapeText(r.title)+'</h3>'+tasks(r.team.filter(p=>!p.guest&&p.source===boss.source))
    }
    const dance=boss.state==='idle'?btn('leadDance','邀请领舞',boss.key,'stroll'):'';
    body+='<div class="actions">'+btn('leaders','领导工作室')+dance+stroll(boss)+'</div>';
    if(boss.state==='idle')body+='<div class="actions leaderFriends" data-guest="'+boss.key+'" hidden>'+
       btn('visitPeer','串门',boss.key)+btn('invitePeer','约伴出游',boss.key)+'</div>';
    body+='<p class="chatNote">主管跟随本平台的在岗成员巡视，不占工位，也不参与积分结算。</p>';
 }else if(panel==='away'){
    title='离开期间';symbol='mail';body=StudioBrief.body(d.away);
 }else if(panel==='deliveries'){
    title='待查收';symbol='crew';
    body=deliveryRows(deliveries)||showEmpty('crew','都查收了','归档后的结果保存在收件箱里。');
 }else if(panel==='pending'){
    title='等待处理';symbol='crew';
    const pending=people.filter(p=>p.state==='waiting');
    body=pending.length?pending.map(p=>'<div class="requestItem"><h3>'+escapeText(roomName(d,p.studio))+'</h3>'+personRow(p)+requestUI.jump(p)+'</div>').join(''):showEmpty('crew','已全部处理','有新的审批或提问时，员工会再次举手。');
 }else if(panel==='crew'){
    title='工作室成员';symbol='crew';
    const rows=people.filter(p=>!p.parent&&(busy(p)||people.some(q=>q.parent===p.id&&busy(q))||['failed','aborted'].includes(p.state)));
    body=(deliveries.length?'<h3>原位查收 · '+deliveries.length+'</h3>'+deliveryRows(deliveries):'')+
      btn('leaders',icon('crew')+'领导工作室','','hobbyInfo')+plan.managers.map(managerRow).join('');
    body+=rows.length?rows.map(r=>`<h3>${escapeText(roomName(d,r.studio))} · ${software(r).title}　/　${clock(r.start)} 开始</h3>`+personRow(r)+tasks(people.filter(p=>p.parent===r.id))).join(''):
      deliveries.length?'':showEmpty('crew','工位已经准备好了','给 Codex、Antigravity 或 Cindy 派活，员工就会从电梯入场。')+btn('replay','先体验一轮分工');
    body+=btn('social',icon('heart')+'员工关系与双人活动','','hobbyInfo')+
      btn('hobbies',icon('crew')+'查看员工爱好','','hobbyInfo')+
      '<p class="chatNote">专属工位满座后，在岗员工会到下方共享工位办公。点成员可以定位并查看进度。</p>'
 } else if(panel==='person'){
    symbol='cpu';title='任务详情';
    const p=people.find(x=>x.key===selected);
    if(!p){panel='crew';return renderPanel()}
    const group=people.filter(x=>x.parent===p.id);
    const label=[software(p).title,escapeText(roomName(d,p.studio)),locationName(p)].filter(Boolean).join(' · ');
    body=`<div class="flex">${avatar(p)}<div><h2>${p.name} · ${p.parent?'助手':'主理人'}</h2><p>${label}</p></div><span class="spacer"></span><span class="status">${stateLabel(p)}</span></div>`;
    if(!sim&&p.state==='waiting')body+=requestUI.editor(p);
    else if(!p.guest){
      const cheer=p.state==='working'&&(!sim||sim.duplexDemo)?btn('duplexCheer',icon('heart')+'鼓励一下',p.key,'link'):'';
      body+='<div class="hobbyRow"><p class="personalHobby">休息时喜欢'+hobbyName(hobbyFor(p))+'</p>'+cheer+'</div>'
    }
    body+=conversationHelpers(p)+'<div class="tabs">'+btn('tab','对话原文','dialogue',tab==='dialogue'?'active':'')+btn('tab','工作动态','work',tab==='work'?'active':'')+'</div>';
    if(tab==='dialogue')body+=transcript(p);
    else{
      body+=usageLink(p);
      body+=`<h3>最近动作　/　${clock(p.start)} 开工</h3><div class="timeline">${p.log.map(r=>`<div><time>${clock(r.at)}</time>${escapeText(r.step)}</div>`).join('')}</div>`;
      if(group.length)body+='<h3>协作助手</h3>'+group.map(personRow).join('');
    }
    const table=plan.meetings.find(m=>m.index===p.meetingIndex);
    if(p.sharedIndex>=0)body+=btn('studio','查看项目工位与扩建',p.studio,'link');
    if(table&&!p.discussion)body+=btn('conference','查看'+table.title,table.id,'link');
    if(sim&&p.state==='waiting')body+='<p class="gold">请在这次模拟中确认读取。</p>';
    if(p.parent){
      const lead=people.find(x=>x.id===p.parent);
      if(lead)body+=btn('person','查看主理人的对话',lead.key,'link')
    }
    if(p.unread)body+=btn('delivery','查看交付',p.key,'primary');
    else if(sim){
      if(p.state==='waiting')body+=btn('next','模拟允许读取','','primary');
      else body+='<p>回放只演示流程，不会执行真实操作。</p>';
    } else if(p.state!=='waiting')body+=btn('open',icon('open')+(p.source==='deepseek'?'打开 Harness':p.source==='antigravity'?(p.parent?'打开 Anti 主对话':'打开 Antigravity'):p.parent?'回到主对话':'回到 '+software(p).title+' 对话'),p.source==='antigravity'?p.id:p.parent||p.id,'primary');
    body+=window.studioHandoff?.entry(p)||'';
 } else if(panel==='roster'){
    symbol='crew';title='员工原画 · 四支团队';
    body=teamPortraitsMarkup()+
      '<p>同一对话沿用同一位员工。新同事会优先选用本工作室还没有的造型。</p>'+btn('settings','‹ 返回造型与进退场','','link');
 } else if(panel==='cast'){
    symbol='crew';title='员工动作图鉴 · 20 人';
    body='<canvas id="castAll" width="1540" height="1040" aria-label="四个平台的二十名员工"></canvas><div class="tabs">'+Object.entries(actions).map(([key,label])=>btn('pose',label,key,castPose===key?'active':'')).join('')+'</div>'+btn('settings','‹ 返回造型与进退场','','link')
 } else if(panel==='settings'){
    symbol='settings';title='造型与进退场';body=preferences();
 } else if(panel==='letter'){
    symbol='crew';title='原位查收';
    const item=b.parcels.find(p=>p.key===selected);
    if(!item){panel='mail';return renderPanel()}
    if(item.read){symbol='mail';title='归档原文'}
    const info=(item.read?btn('mail','‹ 返回收件箱','','link'):'')+'<div class="flex">'+avatar({...item,...employee(item.id)})+'<p>'+employee(item.id).name+' · '+software(item).title+' · '+escapeText(roomName(d,item.studio))+' · '+clock(item.at)+'</p></div>';
    const content=transcript(item,info+(window.studioHandoff?.entry(item)||''),conversationHelpers(item)),files=reading.body?.previews;
    let list='';
    if(files?.length){
       fileToggle=`<button class="mdMode fileToggle" data-do="toggleFiles" aria-controls="receiptFiles" aria-expanded="${reading.filesOpen}">${files.length} 个附件</button>`;
       list=`<div id="receiptFiles"${reading.filesOpen?'':' hidden'}>${StudioBrief.files(files)}</div>`
    }
    body='<div class="receiptBody">'+list+content+'</div><div class="receiptDock">'+receiptActions(item)+'</div>';

 }else if(panel==='mail'){
    title='收件箱 · 已归档';symbol='mail';
    const history=b.parcels.filter(p=>p.read);
    body=history.length?history.map(p=>`<div class="parcel">
    <div class="flex">${avatar({...p,...employee(p.id)})}<span>${employee(p.id).name+' · '+software(p).title+' · '+escapeText(roomName(d,p.studio))}</span></div>
    <p>${new Date(p.at*1000).toLocaleDateString('zh-CN')}　${clock(p.at)}</p>
    <p>${p.assistants? p.assistants+' 位助手已交接　':''}<b class="gold">+10 积分</b></p>
    <div class="actions">${btn(sim?'sample':'letter','查看原文',p.key,'primary')}${sim?.followed?'':btn('follow',p.source==='antigravity'?'打开原对话追问':'继续追问',p.key)}</div>
    </div>`).join(''):showEmpty('mail','还没有归档','在工位上点感叹号查收，选择「完成并归档」后，结果就会保存在这里。');
    body=(window.studioHandoff?.door('')||'')+body;
 }else if(panel==='sampleFile'&&sim?.briefDemo){
    title='成果预览';symbol='mail';
    body=btn('sample','‹ 返回交付',selected,'link')+'<img id="sampleArt" class="roster" src="roster.png" alt="三组员工的原画"><p>员工原画.png · 模拟交付</p>';
 }else if(panel==='sample'){
    title='原位查收';symbol='crew';
    const item=b.parcels.find(p=>p.key===selected);
    if(!item){panel='mail';return renderPanel()}
    if(item.read){symbol='mail';title='模拟归档'}
    body=(item.read?btn('mail','‹ 返回收件箱','','link'):'')+'<div class="flex">'+avatar({...item,...employee(item.id)})+'<h3>模拟交付 · '+employee(item.id).name+' · '+clock(item.at)+'</h3></div>'+
      (sim.duplexDemo?'<p>'+Duplex.sample(item.id)+'。'+(item.read?'':'归档后，'+employee(item.id).name+'就可以上楼休息了。')+'</p>':
      sim.briefDemo?'<p>'+escapeText(item.sampleText||'已整理好三组员工的原画，每组五人。')+'</p>'+(item.id==='art'?StudioBrief.files([{id:'art',name:'员工原画.png',canPreview:true}],true):''):
      item.discussion?'<h2>审批提醒方案已完成</h2><p>'+escapeText(item.discussion.messages.at(-1).text)+'</p>'+discussionLink(item):
      item.turn==='lead'?'<h2>工作室布置方案已完成</h2><p>已确认四个工位和一条公共走道。主管沿走道巡视。主工位右侧预留了桌灯位置。</p>':
      '<h2>追问结果 · 讨论室动线</h2><p>讨论室两侧留出通道，第一张桌子可容纳主理人和七位助手。分工结束后，主理人回原工作室汇总。</p>')+receiptActions(item)
    body+=window.studioHandoff?.entry(item)||'';
 }else if(panel==='pastimes'){
    symbol='heart';title='心愿 · 支线';body=Pastimes.markup(b)
 }else if(panel==='breakHub'){
    symbol='heart';title='下班安排';body=AfterHours.markup()
 }else if(panel==='freeLayout'){
    if(keep&&el.querySelector('.freeCanvas'))return;
    symbol='shop';title='自由布置';body=FreeEditor.markup()
 }else if(panel==='shop'){
    symbol='shop';title='工作室商店';
    if(shopTab==='floors')body=FloorShop.markup(b);
    else if(shopTab==='leisure')body=leisureShop(b);
    else if(shopTab==='life')body=LifeShop.markup(b);
    else{
    const ids=[...new Set([...plan.rooms.map(r=>r.id),...Object.keys(b.desks||{}),...b.parcels.map(p=>p.studio)])].filter(id=>id&&b.themes[id]!=null);
    if(!ids.includes(shopKey))shopKey=ids[0]||'';
    const lit=b.lamps.includes(shopKey);
    body=`<canvas id="product" width="440" height="220"></canvas><div class="flex"><h2>琥珀工位灯</h2><span class="spacer"></span><span class="gold">${lit?'已布置':'10 积分'}</span></div>
      <p style="margin-top:8px">选择工作室，桌灯会随项目保存。每次主任务交付获得 10 积分。${sim?'回放装修不会影响实况。':''}</p>`;
    if(ids.length){
      body+='<div class="choices">'+ids.map(id=>btn('choose',`<span>${escapeText(roomName(d,id))}</span>${b.lamps.includes(id)?'已点亮':''}<b>${id===shopKey?'✓':''}</b>`,id,'choice'+(id===shopKey?' chosen':''))).join('')+'</div>'+
       btn('buy',lit?'已点亮':b.credits<10?'还差 '+(10-b.credits)+' 积分':'购买并点亮',shopKey,'primary',lit||b.credits<10)
      const project=plan.rooms.find(r=>r.id===shopKey);
      if(project)body+=capacityCard(project,b);
      else if(deskCapacity(b,shopKey)>4)body+=capacityCard({id:shopKey,span:0,selected:selectedDesks(b,shopKey)/4,unlocked:deskCapacity(b,shopKey)/4,shared:[],seated:[]},b)
    }else body+='<p class="chatNote">项目开工后就能添置桌灯。</p>'
    }
    body='<div class="tabs shopTabs">'+btn('shopTab','楼层布置','floors',shopTab==='floors'?'active':'')+
      btn('shopTab','生活收藏','life',shopTab==='life'?'active':'')+
      btn('shopTab','猫咪与锦鲤','leisure',shopTab==='leisure'?'active':'')+
      btn('shopTab','项目工位','desks',shopTab==='desks'?'active':'')+'</div>'+body;

 }
 const mode=host&&!sim?.guide||reading?.body?.messages?.length?markdownToggle():'';
 const shortcut=(panel==='shop'||panel==='breakHub')&&(!sim||sim.duplexDemo)?
   btn('pastimes',icon('heart'),'','wishShortcut'+($('#wishButton').classList.contains('hasNews')?' hasNews':''),false,'心愿与奇遇'):'';
 const bar=`<div class="panelTitle">${icon(symbol)}${title}<span class="spacer"></span>${shortcut}${fileToggle}${mode}<button title="关闭" data-do="close">${icon('close')}</button></div>`;
 if(inRoom&&['conferenceList','invites','common'].includes(panel))body=meetingStrategy.confirmations()+body;
 const html=(inRoom?'<div class="mt-head">'+bar+meetingMenu.nav()+'</div>':bar)+body;
 // Do not replace a focused project or connector button on every poll.
 if(stableMenu){
    if(keep&&lastMenuBody===html)return;
    lastMenuBody=html
 }
 const focused=panel==='invites'&&keep?document.activeElement?.dataset?.key?.split('/'):null;
 el.innerHTML=html;
 sizeConversationHelpers();
 sizeReceiptFiles();
 const helperList=el.querySelector('#conversationHelpers');
 if(helperScroll&&helperMenu?.open&&helperList)helperList.scrollTop=helperScroll;
 if(helperFocus)el.querySelector(helperFocus==='region'?'#conversationHelpers':'[data-do="'+helperFocus+'"]')?.focus?.({preventScroll:true});
 if(panel==='handoff')window.studioHandoff.mount();
 if(focused?.length===3&&document.querySelectorAll) {
    const [from,to]=focused;
    for(const toggle of document.querySelectorAll('#panel [data-do=setInvitation]')){
      if(toggle.dataset.key.startsWith(from+'/'+to+'/'))toggle.focus({preventScroll:true})
    }
 }
 if(trackingLeaders)scene.updateLeaders();
 el.scrollTop=cindyPicker&&priorPicker!==cindyPicker?0:prev;
 for(const [selector,top] of receiptScroll){
    const area=el.querySelector(selector);
    if(area&&top)area.scrollTop=top
 }
 if(search){
   const input=$('#cindySearch');
   if(input){input.focus({preventScroll:true});input.setSelectionRange(search.selectionStart,search.selectionEnd)}
 }
 if(panel==='studio'||panel==='studios')scene.tiles();
 const chat=el.querySelector('.messages');
 window.chatPictures?.mount(chat,reading);
 if(chat)chat.scrollTop=pinEnd?chat.scrollHeight:scroll;
 if(horizontal.length)chat?.querySelectorAll?.('.mdTable, .mdCode pre').forEach((n,i)=>{
    if(horizontal[i])n.scrollLeft=horizontal[i]
 });
 if(chat?.dataset&&host){
    const count=host.discussion.messages.length;
    const last=el.querySelector('[data-do=last]');
    const missed=Number.isFinite(seen)?Math.max(0,count-seen):0;
    chat.dataset.seen=count-missed;
    if(missed&&last){
      last.textContent=missed+' 条新消息 ↓';last.classList.add('newSpeech');
      chat.addEventListener('scroll',()=>{
        if(chat.scrollHeight-chat.clientHeight-chat.scrollTop<12){
          chat.dataset.seen=count;last.textContent='看最新';last.classList.remove('newSpeech')
        }
      })
    }
 }
 if($('#product'))scene.drawLamp($('#product').getContext('2d'),220,186,1.9);
 if(panel==='shop'&&shopTab==='life')LifeShop.paint(b);
 if(panel==='shop'&&shopTab==='leisure')paintLeisureShop(b);
 if(panel==='shop'&&shopTab==='floors')FloorShop.paint(b);
 if(panel==='freeLayout')FreeEditor.paint();
 portraits()
}
function seek(p){
 if(!p)return;
 if(p.guest){
   const lead=people.find(r=>r.id===p.parent&&r.discussion);
   if(lead)openDiscussion(lead.key);
   return
 }
 tab='dialogue';selected=p.key;panel='person';renderPanel();$('#panel').classList.toggle('left',scene.locate(selected))
}
const lessons=[
 ['主管巡视中，点角色看分工','分派助手',7900],
 ['主理人和两位助手去下方会议室开会','遇到授权',13200],
 ['小桃举手了，需要允许读取文件','模拟允许',0],
 ['助手向主理人交接后下班','主任务交付',14600],
 ['点小舟头顶的感叹号，在工位查收','去查收',0],
 ['已归档，花 10 积分给工位添盏灯','去商店',0],
 ['灯已点亮，模拟余额与真实积分分开','返回实况',0],
 ['小舟正在补充讨论室动线','交付追问结果',0]
];
function renderTutorial(){
 const el=$('#tutorial');
 el.hidden=!sim||!!panel||!!sim?.duplexDemo||!!sim?.briefDemo||!!sim?.leaderDemo||loungeOpen||!!sim?.galleryDemo||!!sim?.socialDemo||!!window.SocialLife?.open||!!window.Duplex&&window.Duplex.mode!=='work';
 if(el.hidden)return;
 if(sim.loungeDemo){
   el.innerHTML='<b>休息区试玩</b>'+btn('lounge','返回休息区','','primary');return
 }
 if(sim.guide){
   el.innerHTML='<b>'+(sim.rows[0].discussion.mode==='B'?'双方会议演示':'三方会议演示')+'</b>'+btn('discussion','查看演示','lead/lead','primary')+btn('exitGuide','退出演示','','link');return
 }
 if(sim.discussionDemo){
   el.innerHTML='<b>模拟讨论</b>'+btn('discussion','查看讨论','lead/lead','primary')+discussionControls();
   return
 }
 if(sim.zoneDemo){
   el.innerHTML='<b>工区试玩</b><span>'+plan.zoneCount+' 区'+(plan.overflow?' · 临时 +'+plan.overflow:' · 常驻')+'</span>'+
     btn('studio','调整工区','play')+btn('zonePeak',sim.peak?'结束高峰':'模拟高峰','','primary');
   return
 }
 if(sim.deskDemo){
   const room=plan.rooms.find(r=>r.id===(sim.moved||'play'));
   el.innerHTML=sim.moved?
    '<b>模拟扩建</b><span>专属工位 '+room.capacity+' 席</span>'+btn('studio','调整工区',room.id,'primary')+btn('deskDemo','重新体验'):
    sim.book.credits<sim.book.deskPrice?'<span>模拟积分已用于添置桌灯</span>'+btn('deskDemo','重新体验','','primary'):
    '<b>工位体验</b><span>同项目 6 人 · '+room.shared.length+' 人共享</span>'+btn('shared','看共享区')+btn('quote','扩建到 8 席','play','primary');
   return
 }
 if(sim.expanded){
   el.innerHTML='<b>扩建体验</b><span>5 间工作室 · 15 人在岗</span>'+btn('original','原始大小','','secondary')+btn('fit','全景','','primary');
   return
 }
 const [text,action]=lessons[sim.n];
 el.innerHTML=`<b>${sim.n===7?'追问':'0'+(sim.n+1)+' / 07'}</b><span>${text}</span>${btn('next',action,'','primary')}`
}
function discussionControls(){
 const other=({gemini:'cindy',cindy:'deepseek',team:'deepseek'})[sim.discussionDemo]||'gemini';
 return '<div class="replaySteps">'+btn('discussionDemo','换 '+meetingName(other)+' 讨论',other,'link')+
   (sim.discussionDemo==='team'?'':btn('discussionDemo','三方讨论','team','link'))+
   (sim.n<5?btn('next',sim.n===4?'交付结果':'下一句','','link'):btn('discussionDemo','重播',sim.discussionDemo,'link'))+'</div>'
}
function startDiscussionDemo(provider){
 clearTimeout(replayTimer);panel='';demoFloor=new FloorPlan();
 $('#toast').hidden=true;
 const team=provider==='team',host=team?'cindy':'codex',guest=provider==='deepseek'?'deepseek':provider==='cindy'?'cindy':'gemini',at=Date.now()/1000;
 const d={id:'demo',guestID:'guest:demo',host,mode:team?'C':'B',provider:guest,guests:[guest],target:guest,
   state:'asking',at,topic:'审批提醒怎样才不会打断阅读？',messages:[]};
 const row=(id,parent,source)=>({id,parent,source,studio:'play',turn:'lead',start:at,at,state:'working',step:'',log:[]});
 sim={discussionDemo:team?'team':guest,n:-1,staff:new Map([['lead',0],[d.guestID,1]]),names:{play:'像素城计划'},
   rows:[{...row('lead','',host),discussion:d},{...row(d.guestID,'lead',discussionSource(guest)),guest}],
   book:{...blank(),looks:{lead:0,[d.guestID]:1},recent:['play'],themes:{play:0}},followed:true};
 nextSpeech();scene.zoom('meetings');openDiscussion('lead/lead')
}
function nextSpeech(){
 if(!sim?.discussionDemo||sim.n>=5)return;
 clearTimeout(replayTimer);
 const [lead]=sim.rows,d=lead.discussion,at=Date.now()/1000;
 const update=(p,state,step)=>{Object.assign(p,{at,state,step});p.log.push({at,step})};
 const lines=sim.discussionLines||[
   '我想在员工需要审批时自动展开侧栏。要是你正在读长回复，会觉得打扰吗？',
   d.provider==='gemini'?'观点：先让员工举手，点开后再显示审批。\n自动展开侧栏会让正文突然变窄，读长回复时容易丢掉位置。':'观点：用金色举手标记审批，别自动弹窗。\n这样既能和普通提问区分开，也能让读者自己选择查看时机。',
   d.mode==='C'?'Gemini 提议先让员工举手。Codex，如果员工在画面外，或者好几个人同时举手呢？':'如果员工在画面外，或者好几个人同时举手呢？',
   d.provider==='gemini'?'观点：底栏显示待处理人数，点名字定位。\n即使员工在画面外，读者也能找到他的工位。':'观点：底栏显示人数，按等待时间排列名单。\n处理完一个请求后，其他提醒仍保留在名单里。',
   '决定采用举手和底栏计数，不自动弹窗。点击名单定位员工，审批仍在原应用里完成。'
 ];
 const n=++sim.n;
 if(n===5){
   update(lead,'done',lines[4]);
   sim.book.parcels.push({id:lead.id,turn:lead.turn,key:'lead/lead',source:lead.source,studio:'play',at,assistants:d.guests.length,read:false,discussion:d});
   sim.book.credits=10;render();return
 }
 if(n===2&&d.mode==='C'){
   d.target='codex';d.guests.push(d.target);
   const id=discussionGuestID(d,d.target);
   sim.rows.push({...sim.rows[1],id,guest:d.target,source:d.target,start:at,log:[]});
   sim.book.looks[id]=2
 }
 d.at=at;d.state=n===4?'closed':n%2?'replied':'asking';
 d.messages.push({at,speaker:n%2?d.target:d.host,text:lines[n]});
 update(lead,'working',n===4?'汇总讨论结论':n%2?'核对同事的建议':'向 '+guestName(d)+' 请教当前方案');
 for(const visitor of sim.rows.slice(1)){
   update(visitor,n===4?'done':'working',n===4?'讨论结束':visitor.guest!==d.target?'正在听取其他意见':n%2?'已给出建议':'正在构思建议')
 }
 render();
 if(n===4)scene.zoom('original');
 replayTimer=setTimeout(nextSpeech,4500)
}
function startDeskDemo(zones=false){
 clearTimeout(replayTimer);panel='';demoFloor=new FloorPlan();
 $('#toast').hidden=true;
 const names={play:'像素城计划',film:'夜航短片',garden:'灵感资料库'};
 const book={...blank(),credits:20,themes:{play:0,film:1,garden:2}};
 const now=Date.now()/1000,rows=[];
 function add(id,studio,source,slot,step,parent=''){
   book.looks[id]=slot;
   const at=now+rows.length/100;
   rows.push({id,turn:id,source,studio,parent,start:at,at,state:'working',step,log:[{at,step}]})
 }
 add('design','play','codex',0,'检查城市布局');
 add('art','play','antigravity',4,'绘制场景');
 add('copy','play','cindy',2,'编写人物对白');
 add('logic','play','codex',1,'整理角色状态');
 add('lighting','play','antigravity',3,'调整夜景照明');
 add('sound','play','cindy',1,'核对街景音效');
 add('render','film','antigravity',1,'渲染分镜');
 add('clips','film','codex',2,'拆解镜头');
 add('timing','film','codex',3,'核对时长','clips');
 add('shots','film','codex',4,'校对运镜','clips');
 add('book','garden','cindy',0,'整理笔记');
 add('words','garden','cindy',3,'查找资料');
 sim={expanded:true,deskDemo:true,staff:new Map(),names,rows,book};
 if(zones){
   Object.assign(names,{space:'星轨导航',reef:'珊瑚图鉴'});
   Object.assign(book.themes,{space:3,reef:4});
   book.recent=['play','film','garden','space'];
   book.desks.play=8;
   sim.zoneDemo=true;
   add('orbit','space','codex',3,'校准轨道数据');
   add('dive','reef','cindy',4,'绘制珊瑚图谱');
   sim.peakRows=rows.splice(-2)
 }
 render();scene.zoom('fit');
 if(zones)act('studio','play')
}
function zoneOverview(b){
 const {zoneCount,overflow,rooms}=plan;
 const folded=(b.recent||[]).filter(id=>!rooms.some(r=>r.id===id));
 const strip=Array.from({length:residentZones},(_,i)=>{
   const r=rooms.find(r=>r.index<=i&&i<r.index+r.span);
   return r?'<i style="background:'+designs[r.style].accent+'" title="'+escapeText(r.title)+'"></i>':'<i></i>'
 }).join('');
 return '<div class="zoneSummary"><div class="flex"><b>常驻工区　'+Math.min(zoneCount,residentZones)+' / '+residentZones+'</b><span class="spacer"></span>'+
   (overflow?'<strong>临时 +'+overflow+' 区</strong>':rooms.length+' 个项目')+'</div><div class="zoneStrip">'+strip+'</div>'+
   (overflow?'在岗工区已超出常驻位，临时区域免费，空闲后自动收回。':'每区 4 席。在岗优先，空位按最近使用补齐。同一项目可占多区。')+
   (folded.length?'<div class="zoneFolded">等待轮换　'+folded.map(id=>escapeText(roomName(data(),id))).join('、')+'</div>':'')+'</div>'
}
function capacityCard(r,b){
 const {id,selected,unlocked,span}=r;
 const adjust=(diff,title)=>btn('selectDesks',title,id+'/'+selected*4+'/'+(selected+diff)*4,'zoneAdjust',
   selected+diff<1||selected+diff>unlocked);
 const transfer=r.seated.filter(busy).length-Math.max(1,selected-1)*4;
 const hint=!span?'项目暂未上图，复工时会沿用这个设置。':
   span<selected?'当前显示 '+span+' 区，其余 '+(selected-span)+' 区按最近使用顺序补回。':
   transfer>0&&selected>1?'收起一区后，'+transfer+' 位同事会转到免费共享工位。':'每区 4 席，已解锁的工区可以免费收起和恢复。';
 return '<div class="capacity"><div class="flex"><b>已解锁 '+unlocked+' 个工区</b><span class="spacer"></span><strong>'+
   (span?r.seated.length+' / '+r.capacity+' 席':'待轮换')+'</strong></div>'+
   (span?'<div class="meter"><i style="width:'+100*r.seated.length/r.capacity+'%"></i></div>':'')+
   (r.shared.length?btn('shared','有 '+r.shared.length+' 位同事在共享工位 ›','','link'):'')+
   (unlocked>1?'<div class="zonePicker">'+adjust(-1,'− 收起')+'<b>已选 '+selected+' 区</b>'+adjust(1,'＋ 展开')+'</div>':'')+
   '<div class="zoneHint">'+hint+'</div>'+
   (span&&selected===unlocked?btn('quote','解锁第 '+(unlocked+1)+' 区　·　'+b.deskPrice+' 积分',id,'secondary'):'')+'</div>'
}
function selectDesks(key){
 const b=data().book,[id,from,to]=key.split('/'),target=Number(to);
 const current=selectedDesks(b,id);
 if(!(panel==='studio'&&roomKey===id||panel==='shop'&&shopTab==='desks'&&shopKey===id)||
   Number(from)!==current||!validDesks(target)||target>deskCapacity(b,id)||Math.abs(current-target)!==4)return;
 if(!sim){send('selectDesks',key);return}
 b.deskSelection??={};
 if(target===deskCapacity(b,id))delete b.deskSelection[id];
 else b.deskSelection[id]=target;
 render()
}
function deskOffer(r,b){
 const cost=b.deskPrice,step=b.deskStep,missing=cost-b.credits,max=deskCapacity(b,r.id);
 const guests=Math.min(step,r.shared.filter(busy).length);
 const seats=Array.from({length:step},()=>'<i></i>').join('');
 return btn('studio','‹ '+escapeText(r.title),r.id,'link')+
 `<div class="deskPlan"><div>${seats}</div><span>＋</span><div>${seats}</div></div>
 <h2>上限 ${r.unlocked} 区 → ${r.unlocked+1} 区</h2>
 <p>解锁后选用 ${r.unlocked+1} 区，最多 ${max+step} 席。之后可以免费收起或展开，收起不返还积分。</p>
 <p>${guests?guests+' 位在共享工位办公的同事会搬回来。':'常驻位紧张时，空闲工区会暂时收起。在岗工区可以免费超出 4 区。'}</p>
 <div class="balance"><span>${sim?'模拟积分':'可用积分'}</span><b>${b.credits}${missing>0?'':' → '+(b.credits-cost)}</b></div>`+
 btn('confirmDesks',missing>0?'还差 '+missing+' 积分':'确认解锁 · '+cost+' 积分',r.id+'/'+max,'primary',missing>0)+
 (sim?'<p class="chatNote">本次体验只用模拟积分。</p>':'')+
 (missing>0?'<p class="chatNote">每次主任务成功交付可得 10 积分。</p>':'')
}
function confirmDesks(key){
 const r=plan.rooms.find(r=>r.id===roomKey),b=data().book;
 if(panel!=='quote'||!r||r.selected!==r.unlocked||key!==r.id+'/'+deskCapacity(b,r.id)||b.credits<b.deskPrice)return;
 if(!sim){send('expandDesks',key);return}
 b.credits-=b.deskPrice;b.desks[r.id]=deskCapacity(b,r.id)+b.deskStep;
 if(b.deskSelection)delete b.deskSelection[r.id];
 sim.moved=r.id;panel='';render();expandedStudio(r.id)
}
function expandedStudio(id){
 scene.zoom('fit');
 toast(roomName(data(),id)+' 已解锁 '+deskCapacity(data().book,id)/4+' 个工区')
}
function expansionDemo(){
 clearTimeout(replayTimer);panel='';demoFloor=new FloorPlan();
 $('#toast').hidden=true;
 const names={play:'像素城计划',film:'夜航短片',garden:'灵感资料库',space:'星轨导航',reef:'珊瑚图鉴'};
 const themes={play:0,film:1,garden:2,space:3,reef:4};
 const jobs=['设计楼层动线','渲染夜景分镜','整理调研笔记','校准轨道数据','绘制珊瑚图谱'];
 const now=Date.now()/1000,rows=[],looks={};
 const add=(source,slot,studio,parent='')=>{
   const id=source+'-'+slot,step=parent?'核对座位与动线':jobs[themes[studio]];
   looks[id]=slot;
   rows.push({id,turn:id,source,studio,parent,start:now,at:now,state:'working',step,log:[{at:now,step}]});
 };
 // Three Codex members share a table. Twelve other staff stay at their desks.
 for(const [i,studio] of Object.keys(names).entries()){
   if(i===0||i>=3)add('codex',i,studio);
   add('antigravity',(i+1)%5,studio);
   add('cindy',(i+3)%5,studio);
 }
 add('codex',1,'play','codex-0');add('codex',2,'play','codex-0');
 sim={expanded:true,staff:new Map(),names,rows,book:{...blank(),themes,looks}};
 render();scene.zoom('fit')
}
function advance(){
 if(sim?.guide)return;
 if(sim?.discussionDemo)return nextSpeech();
 if(!sim||sim.expanded)return;
 if(sim.n===4)return act('delivery',sim.book.parcels[0].key);
 if(sim.n===5||sim.n===6)return act(sim.n===5?'shop':'replay');
 clearTimeout(replayTimer);
 const at=Date.now()/1000;
 const add=(id,parent,step,source='codex',studio='play')=>{sim.rows.push({id,parent,source,studio,turn:id,start:at,at,state:'working',step,log:[{at,step}]})};
 const update=(i,state,step)=>{const p=sim.rows.find(r=>r.id===['lead','p','a'][i]);Object.assign(p,{at,state,step});p.log.push({at,step})};
 sim.n++;
 switch(sim.n){
 case 0:
   add('lead','','开始设计办公室');
   add('film','','渲染夜景分镜','antigravity','film');
   add('garden','','整理调研笔记','cindy','garden');
   add('check','','核对照明范围','antigravity','play');
   add('review','','检查剪辑脚本','codex','film');
   break;
 case 1:update(0,'working','分派了两位助手');add('p','lead','读取构图说明');add('a','lead','检查工位布局');break;
 case 2:update(1,'waiting','等待允许读取文件');sim.rows.find(p=>p.id==='p').waitingKind='approval';break;
 case 3:delete sim.rows.find(p=>p.id==='p').waitingKind;update(1,'done','读取完成，已向主理人交接');update(2,'done','工位检查完成，已交接');update(0,'working','汇总两份工作结果');break;
 case 4:case 8:{
   const first=sim.n===4,turn=first?'lead':'follow';
   update(0,'done',first?'布置方案已交付':'讨论室动线已补充');
   sim.book.credits+=10;
   sim.book.parcels.unshift({id:'lead',turn,key:'lead/'+turn,source:'codex',studio:'play',at,assistants:first?2:0,read:false});
   sim.n=4;break
 }
 }
 const duration=lessons[sim.n][2]*(live.prefs?.quick ? .45 : 1);
 if(duration)replayTimer=setTimeout(advance,duration);
 if(panel==='person'&&sim.n===3)panel='';
 render();
 if(sim.n===1)scene.zoom('fit');
 if(sim.n===2)scene.zoom('meetings');
 if(sim.n===3)scene.zoom('fit');
 if(sim.n===4)scene.zoom('original')
}
window.act=function act(action,k=''){
 const utilityMenu=$('#duplexMenu');if(utilityMenu)utilityMenu.open=false;
 if(window.StoryCampaign?.handle(action,k))return;
 if(window.StudioOnboarding?.handle(action,k))return;
 if(window.Pastimes?.action(action,k))return;
 if(action==='guide'){window.StudioGuide?.open(k);return}
 if(window.studioHandoff?.act(action,k))return;
 if(window.Duplex?.action(action,k))return;
 if(window.SocialLife?.action(action,k))return;
 if(window.StudioGrowth?.action(action,k))return;
 if(window.DailyReceipt?.action(action,k))return;
 if(window.StudioGallery?.action(action,k))return;
 if(window.LifeShop?.action(action,k))return;
 if(window.FreeEditor?.action(action,k)||window.FloorShop?.action(action,k)||window.AfterHours?.action(action,k))return;
 if(['briefDemo','expand','deskDemo','discussionDemo','replay','original','meetings','shared','fit','locate','quote','loungeDemo','leaders','stroll','manager'].includes(action))loungeOpen=false;
 switch(action){
 case 'usage':case 'usageRefresh':case 'usageDay':case 'usageDetail':case 'usageMore':case 'usageLive':
   usageAction(action,k);break;
 case 'lounge':showLounge();break;
 case 'koiAlbum':leisureGuides.album(k);break;
 case 'fish':leisureGuides.album(k);break;
 case 'koiFeed':if(loungeGuide?.fish)leisureGuides.album(loungeGuide.fish,true);break;
 case 'hobbies':leisureGuides.hobbies(k);break;
 case 'hobby':leisureGuides.visit(k);break;
 case 'hobbyPage':leisureGuides.hobbies('',Number(k));break;
 case 'catJournal':catJournal.show();break;
 case 'catMoment':catJournal.show(k);break;
 case 'catDay':catJournal.day(k);break;
 case 'renameCat':catJournal.edit(true);break;
 case 'cancelCatName':catJournal.edit(false);break;
 case 'saveCatName':catJournal.save();break;
 case 'relax':showLounge(k);break;
 case 'leisureShop':openLeisureShop();break;
 case 'shopTab':shopTab=k;if(k==='floors')FloorShop.select(Duplex.room);renderPanel();break;
 case 'loungeDemo':loungeDemo();break;
 case 'resetLounge':resetLounge();break;
 case 'gardenDay':leisureGuides.day(k);break;
 case 'leisure':updateLeisure(k);break;
 case 'pin':send('pin');break;
 case 'expand':expansionDemo();break;
 case 'deskDemo':startDeskDemo();break;
 case 'zoneDemo':loungeOpen=false;startDeskDemo(true);break;
 case 'zonePeak':
   if(sim?.zoneDemo){
     sim.peak=!sim.peak;
     const base=sim.rows.filter(p=>!sim.peakRows.includes(p));
     sim.rows=sim.peak?base.concat(sim.peakRows):base;
     panel='';render();scene.zoom('fit')
   }
   break;
 case 'briefDemo':StudioBrief.start();break;
 case 'away':
   if(data().away){panel=panel==='away'?'':'away';renderPanel()}
   break;
 case 'dismissAway':
   if(data().away?.id!==k)break;
   if(sim){delete sim.away;render()}else send('dismissAway',k);
   break;
 case 'sampleFile':
   if(sim?.briefDemo&&panel==='sample'){panel='sampleFile';renderPanel()}
   break;
 case 'toggleFiles':setReceiptFiles(!reading?.filesOpen);break;
 case 'toggleHelpers':setConversationHelpers(!helperMenu?.open);break;
 case 'previewFile':case 'revealFile':
   if(!sim&&panel==='letter'&&reading?.body?.previews?.some(file=>file.id===k))
     bridge?.postMessage({action,value:k,token:reading.token});
   break;
 case 'inviteHost':meetingMenu.expand(k);break;
 case 'setInvitation':meetingMenu.setInvitation(k);break;
 case 'previewHost':meetingMenu.previewHost(k);break;
 case 'meetingGuide':meetingMenu.play();break;
 case 'nextGuide':
   if(sim?.guide&&sim.guide<3){
     meetingMenu.play(sim.guide+1);
     $('#panel .mt-progress')?.scrollIntoView?.({block:'nearest'})
   }
   break;
 case 'exitGuide':
   if(sim?.guide){act('replay');act('meetings')}
   break;
 case 'setStrategy':
   // Project settings own consent. Retired global settings are read-only.
   break;
 case 'answerInvitation':
   if(!sim&&['person','conferenceList','invites','common'].includes(panel)&&meetingStrategy.requests().some(r=>r.id===k.split('/')[0]))send(action,k);
   break;
 case 'trialFlag':case 'trialStep':meetingStrategy.step(action,k);break;
 case 'strategy':case 'strategyTrial':case 'invites':case 'meetingModels':
   if(sim)act('replay');
   panel=action;renderPanel();break;
 case 'sourceAdd':panel='sourceAdd';renderPanel();break;
 case 'sourceDetail':meetingMenu.inspect(k);break;
 case 'sourceAdvanced':meetingMenu.advanced(k);break;
 case 'connectSource':case 'disconnectSource':meetingMenu.toggle(action,k);break;
 case 'discussionDemo':startDiscussionDemo(k);break;
 case 'discussion':openDiscussion(k);break;
 case 'common':meetingKey=k;panel='common';renderPanel();break;
 case 'quote':roomKey=k;panel='quote';renderPanel();break;
 case 'selectDesks':selectDesks(k);break;
 case 'confirmDesks':confirmDesks(k);break;
 case 'meetings':{
   meetingMenu.clearPreview();
   panel='';renderPanel();scene.zoom(action);
   const tables=plan.meetings;
   if(sim?.guide)openDiscussion('lead/lead');
   else if(!meetingStrategy.requests().length&&tables.length===1&&tables[0].lead.discussion)openDiscussion(tables[0].key);
   else {panel='conferenceList';renderPanel()}
   break
 }
 case 'shared':panel='';renderPanel();scene.zoom(action);break;
 case 'original':panel='';renderPanel();scene.zoom(action);break;
 case 'west':case 'east':
 case 'fit':panel='';renderPanel();scene.zoom(action);break;
 case 'plus':case 'minus':scene.zoom(action);break;
 case 'close':if(sim?.guide&&panel==='conference'){act('replay');break}panel='';renderPanel();break;
 case 'reviewLive':
   if(meetingStrategy.requests().length){
      if(sim)act('replay');
      panel='conferenceList';renderPanel();break
   }
   if(sim&&live.rows.some(p=>p.state==='waiting')){act('replay');act('focus')}
   break;
 case 'reviewApproval':case 'allowApproval':case 'denyApproval':
 case 'answerRequest':case 'sendAnswer':case 'openRequest':case 'fillAnswer':case 'copyAnswer':case 'retryQuestions':requestUI.act(action,k);break;
 case 'focus':
   if(data().issue)send('refresh');
   else if(people.filter(p=>p.state==='waiting').length>1){panel='pending';renderPanel()}
   else if(focus?.state==='waiting')seek(focus);
   else if(deliveries.length){
     if(deliveries.length===1)act('delivery',deliveries[0].key);
     else {panel='deliveries';renderPanel()}
   }
   else if(focus)seek(focus);else act(sim?.leaderDemo?'leaders':'crew');
   break;
 case 'person':seek(people.find(p=>p.key===k));break;
 case 'roster':panel='roster';renderPanel();break;
 case 'cindySetup':if(bridge&&meetingMenu.canSetupCindy())send('cindySetup');break;
 case 'cindyModels':openCindyModels();break;
 case 'cindyChoose':chooseCindyModel(k);break;
 case 'cindyPick':pickInCindy();break;
 case 'cindyHidden':filterCindy('hidden');break;
 case 'cindyMore':filterCindy('more');break;
 case 'deepseekOpen':if(bridge&&!sim)send('deepseekOpen');break;
 case 'geminiModels':openGeminiModels();break;
 case 'geminiChoose':chooseGeminiModel(k);break;
 case 'showCindyPackage':case 'showCodexApprovalLauncher':
   if(bridge&&!sim)send(action);
   break;
 case 'editProjectCollaboration':meetingMenu.editProject(k);break;
 case 'projectSetting':meetingMenu.projectSetting(k);break;
 case 'saveProjectPolicy':meetingMenu.saveProject(k);break;
 case 'installProjectConnector':case 'removeProjectConnector':
   if(bridge&&!sim&&live.discussionStatus?.collaboration&&!live.discussionStatus.collaboration.busy)send(action,k);
   break;
 case 'discussionPause':break; // Retired global executor stays paused.
 case 'geminiLogin':
   if(bridge&&!sim)send(action,k);
   break;
 case 'cast':castPose='idle';castStart=performance.now();panel='cast';renderPanel();break;
 case 'pose':castPose=k;castStart=performance.now();renderPanel();break;
 case 'manager':bossKey=k;panel='manager';renderPanel();break;
 case 'leaders':panel='leaders';renderPanel();scene.zoom('leaders');break;
 case 'visitPeer':case 'invitePeer':scene.meetLeader(k,action==='invitePeer');break;
 case 'playRecord':case 'stopRecord':case 'recordSound':case 'leadDance':
   if(panel!=='leaders')act('leaders');
   scene.recordAction(action,k);break;
 case 'stroll':{
   const boss=plan.leaders.find(p=>p.key===k);
   if(boss&&scene.stroll(k)){
     panel='';renderPanel();toast(boss.name+' · '+scene.managerActivity(boss))
   }else toast(boss?.state==='working'?'正在巡视，等团队空闲后再出发':'主管状态待确认，请检查本机连接');
   break;
 }
 case 'conference':{
   const table=plan.meetings.find(m=>m.id===k);
   if(table)openDiscussion(table.key,table);
   break
 }
 case 'studio':roomKey=k;panel='studio';renderPanel();break;
 case 'theme':
    if(sim){sim.book.themes[roomKey]=Number(k);render()}
    else send('theme',roomKey+'/'+k);
    break;
 case 'swap':
   if(!sim||sim.expanded||sim.discussionDemo)break;
   sim.swapped=!sim.swapped;
   if(sim.swapped){
     const at=Date.now()/1000,step='绘制城市线路';
     const row=sim.rows.findIndex(p=>p.id==='garden');
     sim.resting=sim.rows[row];
     sim.rows[row]={id:'city',parent:'',turn:'city',source:'codex',studio:'city',start:at,at,state:'working',step,log:[{at,step}]}
   }else sim.rows[sim.rows.findIndex(p=>p.id==='city')]=sim.resting;
   sim.book.recent=['play','film',sim.swapped?'city':'garden'];
   render();break;
 case 'locate':panel='';renderPanel();scene.showRoom(k);break;
 case 'refresh':send('refresh');toast('正在检查本机记录');break;
 case 'choose':shopKey=k;renderPanel(true);break;
 case 'shop':
   shopTab=k||sim&&!sim.loungeDemo&&!sim.duplexDemo?'desks':sim?.loungeDemo?'leisure':'floors';
   if(shopTab==='floors')FloorShop.select(Duplex.room);
   shopKey=k||data().book.parcels[0]?.studio||plan.rooms[0]?.id;
   loungeOpen=false;panel=panel==='shop'?'':'shop';renderPanel();break;
 case 'sources':case 'studios':case 'crew':case 'mail':case 'settings':
   panel=panel===action?'':action;renderPanel();break;
 case 'open':if(!sim)send('open',k);break;
 case 'follow':{
   const item=data().book.parcels.find(p=>p.key===k);
   if(!item)break;
   if(!sim){send('follow',k);break}
   if(sim.followed)break;
   const at=Date.now()/1000,step='补充讨论室通道和座位安排';
   sim.followed=true;sim.n=7;panel='';
   sim.rows=sim.rows.filter(p=>p.parent!==item.id);
   const lead=sim.rows.find(p=>p.id===item.id);
   Object.assign(lead,{turn:'follow',start:at,at,state:'working',step,log:[{at,step}]});
   render();break
 }
 case 'sample':
 case 'delivery':if(sim){selected=k;panel='sample';renderPanel();break}
 // Real deliveries open the selected turn, including when another one is pending.
 case 'letter':selected=k;panel='letter';renderPanel();break;
 case 'tab':tab=k;renderPanel();break;
 case 'markdownMode':{
   const chat=$('.messages');
   if(!chat)break;
   const progress=chat.scrollTop/Math.max(1,chat.scrollHeight-chat.clientHeight);
   window.getSelection()?.removeAllRanges?.();
   formattedChat=!formattedChat;
   renderPanel(true);
   const next=$('.messages');
   if(next)next.scrollTop=progress*(next.scrollHeight-next.clientHeight);
   break
 }
 case 'refreshChat':forgetText();renderPanel(true);break;
 case 'first':case 'last':{
   const chat=$('.messages');if(chat)chat.scrollTop=action==='first'?0:chat.scrollHeight;break
 }
 case 'cute':case 'quick':case 'taskSpeech':
   if(bridge)send(action,k);
   else {live.prefs={...live.prefs,[action]:k==='yes'};render()}
   break;
 case 'archive':{
   if(!deliveries.some(p=>p.key===k))break;
   if(!sim){send('archive',k);break}
   for(const item of archiveGroup(sim.book.parcels,k))item.read=true;
   if(sim.duplexDemo){panel='';render();break}
   if(sim.briefDemo){StudioBrief.resolve(false);break}
   sim.n=sim.book.lamp?6:5;panel='';render();
   break
 }
 case 'buy':
   if(sim){
    if(sim.book.credits<10||sim.book.lamps.includes(k))return;
    sim.book.lamp=true;sim.book.lamps.push(k);sim.book.credits-=10;sim.n=6;panel='';scene.zoom('fit');render()
   }else send('buy',k);
   break;
 case 'replay':
   clearTimeout(replayTimer);panel='';if(!window.Duplex?.split)scene.zoom('fit');
   if(sim){sim=null;render();toast(ready?'已返回本机实况':'预览模式，打开 Mac 应用可接入本机任务')}
   else{
     $('#toast').hidden=true;
     demoFloor=new FloorPlan();
     sim={rows:[],staff:new Map(),n:-1,names:{play:'像素城计划',film:'夜航短片',garden:'灵感资料库',city:'城市线路图'},
       book:{...blank(),looks:{lead:0,p:1,a:2,film:2,garden:1,check:3,city:3,review:4},recent:['play','film','garden'],themes:{play:0,film:1,garden:2,city:0}}};advance()
   }
   break;
 case 'next':if(sim?.briefDemo)StudioBrief.resolve(true);else advance();break
 }
 renderTutorial()
};
document.addEventListener('input',e=>{
 if(e.target.matches?.('.answerDraft textarea'))requestUI.change(e.target)
});
document.addEventListener('click',e=>{
 if(reading?.filesOpen&&!e.target.closest('#receiptFiles,[data-do=toggleFiles]'))setReceiptFiles(false);
 if(helperMenu?.open&&!e.target.closest('.helperMenu'))setConversationHelpers(false);
 const copy=e.target.closest('.mdBody .mdCopy, .mdBody .mdRef');
 if(copy){if(e.isTrusted)copyMarkdownPart(copy);return}
 const el=e.target.closest('[data-do]');if(el&&!el.disabled)act(el.dataset.do,el.dataset.key)
});
document.addEventListener('keydown',e=>{
 if(e.target.id==='fileSearch'){
   if(!e.isComposing&&e.key==='Escape'&&!e.target.value)act('fileBack');
   return
 }
 if(e.target.id==='fileLabel'){
   if(!e.isComposing&&e.key==='Enter')$('#panel [data-do=fileSaveLabel]')?.click();
   if(!e.isComposing&&e.key==='Escape')act('fileEdit');
   return
 }
 if(e.target.closest?.('.handoffForm'))return;
 if(e.target.closest?.('.answerDraft'))return;
 if(e.target.id==='cindySearch'||e.target.id==='cindySource')return;
 if(e.isTrusted&&['Enter',' '].includes(e.key)&&e.target.matches('.mdBody a.mdRef')){
   e.preventDefault();copyMarkdownPart(e.target);return
 }
 if(e.target.id==='catNameInput'){
   if(!e.isComposing&&e.key==='Enter')act('saveCatName');
   if(!e.isComposing&&e.key==='Escape')act('cancelCatName');
   return
 }
 if(e.metaKey||e.ctrlKey)return;
 if(e.key==='Escape'&&helperMenu?.open){
   e.preventDefault();setConversationHelpers(false);
   $('#panel [data-do=toggleHelpers]')?.focus({preventScroll:true});return
 }
 if(e.key==='Escape'&&panel==='letter'&&reading?.filesOpen){
   e.preventDefault();setReceiptFiles(false);
   $('#panel [data-do=toggleFiles]')?.focus({preventScroll:true});return
 }
 const action={Escape:'close', '+':'plus','=':'plus','-':'minus','0':'fit'}[e.key];
 if(action)act(action)
});
if(bridge)send('ready');
else {
 live.issue='浏览器预览未接入本机任务，请打开 Mac 应用';
 const shortcut={'#cats':'catJournal','#koi':'koiAlbum','#hobbies':'hobbies'}[location.hash];
 if(location.hash==='#play')act('wishDemo');
 else if(location.hash==='#handoff')act('handoffDemo');
 else if(location.hash==='#zone-demo')act('zoneDemo');
 else if(location.hash==='#life')act('duplexLife');
 else if(location.hash==='#duplex')act('duplexDemo');
 else if(location.hash==='#leaders'){
   demoFloor=new FloorPlan();
   sim={leaderDemo:true,expanded:true,staff:new Map(),names:{play:'像素城计划',film:'夜航短片',garden:'灵感资料库'},
     rows:[],prefs:{phase:'night',weather:'clear'},book:{...blank(),recent:['play','film','garden'],themes:{play:0,film:1,garden:2},
       leisure:{...freshLounge(),cat:true,catDays:7,garden:true,days:15}}};
   render();act('leaders')
 }else act(location.hash==='#brief'?'briefDemo':location.hash==='#social'?'socialDemo':location.hash==='#cabinet'?'cabinetDemo':shortcut||location.hash==='#lounge'?'loungeDemo':'replay');
 if(shortcut)act(shortcut)
}
