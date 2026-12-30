'use strict';
// Start a turn only from an explicit click on the current handoff form.
// The native sheet is the final confirmation. The sample never calls it.
window.codexDispatch=(()=>{
 const pending=new Map();
 const routes={codex:'startCodex',deepseek:'startDeepSeek',cindy:'startCindy',antigravity:'startAntigravity'};
 const states={starting:'正在派发',started:'已开工',finished:'本轮结束',attention:'请回应用核对',
   failed:'本轮失败',interrupted:'已中断',unknown:'请核对原对话',refused:'未派发'};
 // Receipts written before DeepSeek support belong to Codex.
 const provider=t=>t.source||'codex';
 function requestID(){
   if(crypto.randomUUID)return crypto.randomUUID();
   const b=crypto.getRandomValues(new Uint8Array(16));
   b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;
   return [...b].map((v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('')
 }
 function summarize(p){
   if(sim||!bridge||!Object.hasOwn(routes,p.source)||live.disabledSources?.includes(p.source)||
     typeof p.studio!=='string'||!p.studio||typeof p.from!=='string'||!p.from||
     typeof p.expected!=='string'||!p.expected||typeof p.onUpdate!=='function')return '';
   const input=p.summaryInput;
   if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||
     !Object.hasOwn(input,'task')||!Object.hasOwn(input,'materials')||
     typeof input.task!=='string'||typeof input.materials!=='string'||
     input.task.includes('\0')||input.materials.includes('\0')||
     new TextEncoder().encode(input.task).length+new TextEncoder().encode(input.materials).length>48000)return '';
   const summaryInput={task:input.task,materials:input.materials};
   if([...pending.values()].some(job=>job.kind==='summary'&&job.source===p.source&&
     job.studio===p.studio&&job.from===p.from))return '';
   const requestId=requestID();
   pending.set(requestId,{kind:'summary',source:p.source,studio:p.studio,from:p.from,onUpdate:p.onUpdate});
   try {
     // The native controller supplies the instruction. The current task and
     // selected materials travel as a separate, immutable input snapshot.
     bridge.postMessage({action:routes[p.source],source:p.source,studio:p.studio,from:p.from,
       target:p.from,expected:p.expected,requestId,purpose:'handoffSummary',summaryInput})
   } catch {receive({requestId,source:p.source,state:'refused',error:'未能连接到工作室，请核对应用状态。'})}
   return requestId
 }
 function mount(p){
   if(!p.enabled||!Object.hasOwn(routes,p.source)||!p.note.trim()||p.sim!==sim)return;
   const platform=platforms[p.source].title;
   const host=$('#codexDispatch'),actions=$('#fileActions');
   const tip=$('#fileHint p:not(.fileNotice):not(.gold)');
   if(!host||!actions)return;
   if(!sim&&(!bridge||live.disabledSources?.includes(p.source)))return;
   // Checked-out desks disappear from the live scene after five minutes.
   // Their latest receipt is only an expected turn, never proof of idleness.
   const historical=p.historical&&p.targetStatus==='unknown';
   if(p.target&&((p.targetStatus!=='idle'&&!historical)||!p.targetTurn)){
     if(tip)tip.textContent=(p.targetStatus==='working'?'对方还在忙':p.targetStatus==='waiting'?'对方在等你确认':'暂时无法确认空闲')+
       '，可先放到桌上，或选 '+platform+' 新对话开工。';
     return
   }
   if(tip)tip.textContent=sim?'模拟开工只演示文件夹交接。':historical?
     '先核对对话仍空闲且没有换轮，再用 '+platform+' 额度开工。':p.target?
     '开工使用 '+platform+' 额度。先放到桌上需粘贴指令领取。':
     '开工使用 '+platform+' 额度，也可先备单，稍后手动领取。';
   const manual=actions.querySelector('[data-do="handoffPut"]');
   if(manual){
     manual.className='secondary';
     if(!sim&&!p.disabled)manual.textContent=p.target?'放到桌上':'备好交接单'
   }
   const copy=actions.querySelector('[data-do="handoffCopy"]');
   if(copy){copy.textContent='复制';copy.setAttribute('aria-label','复制交接稿');copy.title='复制交接稿'}
   const launch=document.createElement('button');
   launch.type='button';launch.className='primary launchCodex';launch.disabled=!!p.disabled;
   const title=sim?'模拟开工':historical?'核对并开工':p.target?'立即开工':'新建并开工';
   launch.innerHTML=icon('play')+title;
   launch.setAttribute('aria-label',sim?title:p.target?'让 '+p.targetName+' 在 '+platform+' 原对话开工':'新建 '+platform+' 对话并开工');
   actions.prepend(launch);
   launch.addEventListener('click',()=>{
     if(launch.disabled||!launch.isConnected||p.sim!==sim||host!==$('#codexDispatch'))return;
     if(sim){p.onStarted({threadId:p.target||'new/'+p.source});toast('模拟开工 · 未调用 '+platform);return}
     const requestId=requestID();
     host.textContent='';p.setBusy(true);launch.disabled=true;
     launch.textContent='等待确认…';
     pending.set(requestId,{host,source:p.source,onStarted:p.onStarted,unlock(){
       p.setBusy(false);launch.disabled=!!p.disabled;launch.innerHTML=icon('play')+title
     }});
     try {
       bridge.postMessage({action:routes[p.source],source:p.source,studio:p.studio,from:p.from,
         target:p.target,expected:p.target?p.targetTurn:'',requestId,text:p.text})
     } catch {receive({requestId,state:'refused',error:'未能连接到工作室，请核对应用状态。'})}
   })
 }
 function receive(r){
   const job=pending.get(r.requestId);
   if(job&&r.source&&job.source!==r.source)return;
   if(job?.kind==='summary'){
     if(r.source!==job.source||(r.threadId&&r.threadId!==job.from)||
       !['starting','started','finished','attention','failed','interrupted','unknown','refused','cancelled'].includes(r.state))return;
     if(!['starting','started'].includes(r.state))pending.delete(r.requestId);
     job.onUpdate(r);
     return
   }
   const platform=platforms[provider(job||r)]?.title;
   if(!platform)return;
   if(job){
     pending.delete(r.requestId);job.unlock();
     if(r.state==='cancelled')return;
     if(r.state==='started'){
       job.onStarted(r);
       if(!sim)toast(platform+' 已开工 · 可到档案室查看进度');
       return
     }
     const message=r.error||states[r.state]||'请先核对 '+platform+' 对话';
     if(!sim&&job.host===$('#codexDispatch')){
       job.host.setAttribute('role','alert');job.host.textContent=message
     }else if(!sim)toast(message)
   }else if(!sim&&['failed','interrupted','attention','unknown'].includes(r.state)){
     toast(platform+' 派工 · '+states[r.state])
   }
 }
 function delivery(t){
   return t.turnId&&live.book.parcels.find(d=>d.studio===t.studio&&d.id===t.threadId&&d.turn===t.turnId)
 }
 function row(t){
   const id=t.threadId||t.target,name=id?employee(id).name:'新对话';
   const summary=t.purpose==='handoffSummary';
   const last=delivery(t),label=(summary?{starting:'等待整理',started:'正在整理',finished:'摘要待核对'}[t.state]:'')||states[t.state]||'请核对';
   const time=new Date(t.at*1000),source=provider(t);
   const open=last?'查看交付':['deepseek','antigravity'].includes(source)?'打开应用':'打开对话';
   return '<div class="fileRecord"><div class="flex"><strong>'+escapeText(summary?name+' · 交接摘要':employee(t.from).name+' → '+name)+
     '</strong><span class="spacer"></span><b class="'+(['started','finished'].includes(t.state)?'green':'gold')+'">'+label+
     '</b></div><div class="flex"><small>'+platforms[source].title+' · '+(time.getMonth()+1)+' 月 '+time.getDate()+' 日 · '+clock(t.at).slice(0,5)+
     '</small><span class="spacer"></span>'+(id?btn('codexResult',open,t.requestId,'link'):'')+'</div>'+
     (summary&&t.state==='finished'?'<div class="fileTools">'+btn('handoffReviewSummary','查看摘要并交接',t.requestId,'link')+'</div>':'')+'</div>'
 }
 function records(studio){
   if(sim)return '';
   const items=(live.dispatches||[]).filter(t=>t.studio===studio&&Object.hasOwn(routes,provider(t)));
   if(!items.length)return '';
   return '<h3>'+(items.some(t=>t.purpose==='handoffSummary')?'派工与摘要':'自动派工')+' · 近两天</h3>'+items.slice(0,2).map(row).join('')+
     (items.length>2?'<details class="dispatchPast"><summary>其余 '+(items.length-2)+' 次派工</summary>'+
       items.slice(2).map(row).join('')+'</details>':'')
 }
 function act(action,key){
   if(action!=='codexResult')return false;
   const t=!sim&&live.dispatches?.find(t=>t.requestId===key);
   if(t){
     const last=delivery(t);
     if(last)window.act('delivery',last.key);
     else if(t.threadId||t.target)window.act('open',t.threadId||t.target)
   }
   return true
 }
 return {mount,summarize,receive,records,act}
})();
