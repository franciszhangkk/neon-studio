'use strict';

// Drafts never leave this view unless the user explicitly sends or copies one.
// Bind every action to a particular request, including repeat questions in one turn.
const requestUI=(()=>{
 let draft=null,footerMarkup='',serial=0,approvalExpiryTimer=0;
 const submissions=new Map();
 const approvalSubmissions=new Map();
 const token=p=>JSON.stringify([p.key,p.at,p.waitingKind||'',...(p.questionRef||p.replyID?[p.questionRef||p.replyID]:[])]);
 const waiting=p=>!sim&&p?.state==='waiting'&&!p.guest;
 const approvals=p=>!sim&&p&&!p.parent&&!p.guest&&['codex','deepseek'].includes(p.source)&&Array.isArray(p.approvals)?
   p.approvals.filter(a=>a&&typeof a.dispatchId==='string'&&a.dispatchId&&
     typeof a.approvalId==='string'&&a.approvalId&&a.threadId===p.id&&a.turnId===p.turn&&
     ['pending','sending','allowed','denied','stale','failed','uncertain'].includes(a.state)&&
     typeof a.title==='string'&&typeof a.details==='string'):[];
 const approvalToken=(p,a)=>JSON.stringify([p.key,a.dispatchId,a.approvalId]);
 const approvalState=(p,a)=>{
   const state=a.state!=='pending'?a.state:approvalSubmissions.get(approvalToken(p,a))?.state||a.state;
   return state==='pending'&&Number.isFinite(a.expiresAt)&&a.expiresAt*1000<=Date.now()?'expired':state
 };
 const approvalHints={pending:'请选择是否允许这项操作',sending:'正在等待代理接收决定…',
   allowed:'允许决定已提交，等待任务更新',denied:'拒绝决定已提交',stale:'这项审批已失效，请查看最新状态',
   failed:'未能确认处理结果，请等待状态更新',uncertain:'尚未确认决定是否送达，请等待状态更新',
   expired:'这项审批已过期，请等待代理更新状态'};
 const codexInput=p=>waiting(p)&&!p.parent&&p.source==='codex'&&p.waitingKind==='input';
 const direct=p=>codexInput(p)&&p.replyState==='ready'&&typeof p.replyID==='string'&&
   p.replyID.length>0&&(!p.questionRef||p.replyID===p.questionRef);
 const offline=p=>codexInput(p)&&['offline','connecting'].includes(p.replyState);
 const manualMode=state=>!state||state==='offline';
 const locked=state=>['sending','uncertain','sent','stale'].includes(state);
 const hints={offline:'本轮尚未接入直接回答。请复制到 Codex 发送。下次需要时，可请 Codex 通过工作室接收回答。',sending:'正在等待 Codex 接收…',
   failed:'本轮尚未接收，稍后重试或去 Codex 回答',uncertain:'未确认送达，请去 Codex 核对，避免重复发送',
   sent:'回答已送达',stale:'问题已更新，请查看最新提醒'};
 function jump(p,manual=false){
   if(!waiting(p))return '';
   if(!manual&&approvals(p).length)return btn('reviewApproval','在这里审批',token(p),'jumpRequest',false,p.name+' · 在这里审批');
   if(!manual&&(direct(p)||offline(p)||p.questionRef)){
     const label=direct(p)?'在这里回答':'查看问题';
     return btn('answerRequest',label,token(p),'jumpRequest',false,p.name+' · '+label)
   }
   const app=software(p).title;
   const label=p.source==='antigravity'?'打开 Antigravity':
     '去 '+app+(p.waitingKind==='approval'?' 审批':p.waitingKind==='input'?' 回答':' 处理');
   return btn('openRequest',icon('open')+label,token(p),'jumpRequest',false,p.name+' · '+label)
 }
 function footer(pending){
   // Keep a submission across panel changes, but not across questions.
   if(!sim&&submissions.size){
     const active=new Set(pending.map(token));
     for(const [id,item] of submissions)if(item.result!=='sending'&&!active.has(id))submissions.delete(id)
   }
   if(!sim&&approvalSubmissions.size){
     const active=new Set(pending.flatMap(p=>approvals(p).map(a=>approvalToken(p,a))));
     for(const id of approvalSubmissions.keys())if(!active.has(id))approvalSubmissions.delete(id)
   }
   const slot=$('#requestJump');
   const markup=sim||!pending.length?'':pending.length===1?jump(pending[0]):
     btn('focus','查看 '+pending.length+' 项','','jumpRequest');
   if(footerMarkup!==markup){footerMarkup=markup;slot.innerHTML=markup}
   slot.hidden=!markup
 }
 function requestQuestions(p){
   const ref=p.questionRef,token=++serial;
   draft.load={ref,token,pending:true};
   bridge.postMessage({action:'requestQuestions',value:p.key,at:p.at,ref,token});
   setTimeout(()=>window.studioQuestions(token,ref,[]),5000)
 }
 window.studioQuestions=(nonce,ref,questions)=>{
   if(sim||panel!=='person'||!draft?.load||draft.load.token!==nonce||draft.load.ref!==ref||
      !people.some(p=>p.key===selected&&waiting(p)&&draft.id===token(p)))return;
   if(!draft.load.pending&&!questions.length)return;
   draft.load.pending=false;
   draft.questions=questions;
   draft.refresh=true;
   renderPanel(true)
 };
 function sync(keep){
   clearTimeout(approvalExpiryTimer);approvalExpiryTimer=0;
   const p=panel==='person'&&people.find(p=>p.key===selected);
   if(!waiting(p)||p.waitingKind!=='input'){draft=null;return false}
   const id=token(p);
   if(draft?.id!==id){
     draft=submissions.get(id)||{id,values:[],questions:[]};
     if(p.questionRef&&bridge&&!draft.questions.length)requestQuestions(p)
   }
   // Older hosts and other providers attach questions to the transcript.
   if(!p.questionRef&&!draft.questions.length&&reading?.key===p.key&&reading.replyID===p.replyID){
     const q=reading.body?.messages?.findLast(m=>m.at===p.at&&m.questions?.length);
     if(q){draft.questions=q.questions;draft.refresh=true}
   }
   const previous=draft.state;
   // Losing the receiver cannot undo a submission or turn it into a copy action.
   if(codexInput(p)&&locked(p.replyState)&&p.replyState!=='sending'){
     draft.result=p.replyState;
     submissions.set(id,draft)
   }
   draft.state=locked(draft.result)?draft.result:
     codexInput(p)&&p.replyState==='sending'?'sending':
     direct(p)?draft.result||'ready':offline(p)?'offline':'';
   // Leave the actual DOM node alone while a keyboard / IME is composing.
   const refresh=draft.refresh;
   draft.refresh=false;
   const active=document.activeElement?.closest?.('.answerDraft');
   if(!keep||active?.dataset.request!==id)return false;
   if(refresh){
     const first=active.querySelector?.('.draftField');
     if(!first)return false;
     first.querySelector('.draftPrompt').innerHTML=promptFor(draft.questions[0],0);
     first.insertAdjacentHTML('afterend',draft.questions.slice(1).map((q,i)=>field(q,i+1)).join(''))
   }
   if(previous===draft.state)return true;
   if(!locked(previous)&&!locked(draft.state)){
     const tools=active.querySelector?.('.draftControls');
     if(!tools)return false;
     tools.innerHTML=controls(p);
     return true
   }
   return false
 }
 function promptFor(q,i){
   if(draft.load&&!q){
     return draft.load.pending?'<label for="reply0">正在读取问题…</label>':
       '<label for="reply0">暂时读不到问题</label>'+btn('retryQuestions','重新读取问题',draft.id,'link')
   }
   const title=q?.title||(manualMode(draft.state)?'回答草稿':'你的回答');
   const buttons=q?.options.map((value,j)=>
      '<button class="draftOption" data-do="fillAnswer" data-key="'+i+'/'+j+'" aria-pressed="'+
      (draft.values[i]===value)+'"'+(locked(draft.state)?' disabled':'')+'>'+escapeText(value)+'</button>').join('');
   return '<label for="reply'+i+'">'+escapeText(title)+'</label>'+
     (buttons?'<div class="draftOptions">'+buttons+'</div>':'')
 }
 function field(q,i){
   return '<div class="draftField"><div class="draftPrompt">'+promptFor(q,i)+'</div>'+
     '<textarea id="reply'+i+'" data-index="'+i+'" rows="2" maxlength="4000" placeholder="'+
     (q?.options.length?'点选项或输入回答…':'输入回答…')+'" autocomplete="off"'+
     (locked(draft.state)?' readonly':'')+'>'+escapeText(draft.values[i]||'')+'</textarea></div>'
 }
 function editor(p){
   const owned=approvals(p);
   if(owned.length){
     const deadlines=owned.filter(a=>approvalState(p,a)==='pending'&&Number.isFinite(a.expiresAt)).map(a=>a.expiresAt*1000);
     if(deadlines.length)approvalExpiryTimer=setTimeout(()=>{
       if(!sim&&panel==='person'&&selected===p.key)renderPanel(true)
     },Math.min(2147483647,Math.max(1,Math.min(...deadlines)-Date.now()+1)));
     return '<div class="approvalCards">'+owned.map(a=>{
     const id=approvalToken(p,a),state=approvalState(p,a),disabled=state!=='pending';
     return '<section class="approvalCard" data-approval="'+escapeText(id)+'"><h3>'+escapeText(a.title)+'</h3>'+
       '<pre class="approvalDetails">'+escapeText(a.details)+'</pre>'+
       '<p class="approvalStatus" role="status">'+approvalHints[state]+'</p>'+
       '<div class="approvalTools">'+btn('denyApproval','拒绝',id,'denyApproval',disabled)+
       btn('allowApproval',escapeText(a.allowLabel||'允许本次'),id,'allowApproval',disabled||a.canAllow!==true||!a.details.trim())+'</div></section>'
     }).join('')+'</div>'
   }
   if(!waiting(p))return '';
   const name=software(p).title;
   const manual=jump(p,true),notice=p.waitingKind==='approval'?
     '<p class="answerHint">这条审批目前未接入工作室，请在 '+escapeText(name)+' 中确认。</p>':'';
   const bar=notice+'<div class="requestBar">'+manual+'</div>';
   if(!draft||draft.id!==token(p))return bar;
   const fields=(draft.questions.length?draft.questions:[null]).map(field).join('');
   return (draft.state||p.questionRef?'':bar)+'<section class="answerDraft" data-request="'+escapeText(draft.id)+'">'+fields+
     '<div class="draftControls">'+controls(p)+'</div></section>'
 }
 function controls(p){
   const state=draft.state,manual=jump(p,true);
   if(!manualMode(state))return '<div class="answerStatus" role="status">'+(hints[state]||'')+'</div><div class="draftTools">'+manual+
      btn('sendAnswer',({sending:'发送中…',sent:'已送达',uncertain:'待核对',stale:'已失效'})[state]||'发送回答',
        draft.id,'sendAnswer',locked(state)||!text())+'</div>';
   const hint=state==='offline'?hints.offline:p.questionRef?'此项目未接入直接回答，复制后请在 Codex 粘贴发送。':'';
   return (hint?'<div class="answerHint" role="status">'+hint+'</div>':'')+
      '<div class="draftTools">'+(hint?manual:'<span>未发送 · 到原对话粘贴并发送</span>')+
      btn('copyAnswer','复制并去 '+software(p).title,draft.id,'copyAnswer',!text())+'</div>'
 }
 function text(){
   if(!draft)return '';
   return draft.values.map((s,i)=>s?.trim()?(draft.questions.length>1?(i+1)+'. ':'')+s.trim():'').filter(Boolean).join('\n')
 }
 function change(input){
   if(!draft||locked(draft.state)||input.closest('.answerDraft')?.dataset.request!==draft.id)return;
   draft.values[Number(input.dataset.index)]=input.value;
   input.closest('.draftField')?.querySelectorAll?.('.draftOption').forEach(button=>{
     button.setAttribute('aria-pressed',String(button.textContent===input.value))
   });
   $(manualMode(draft.state)?'.copyAnswer':'.sendAnswer').disabled=!text()
 }
 window.studioAnswerResult=(key,at,status,replyID)=>{
   const id=token({key,at,replyID,waitingKind:'input'}),item=submissions.get(id);
   if(item?.result!=='sending'||!['sent','failed','uncertain','stale'].includes(status))return;
   item.result=status;
   if(!sim&&draft===item)renderPanel(true);
   if(!sim&&(!draft||draft===item))toast(hints[status]);
   if(!live.rows.some(r=>r.state==='waiting'&&token({...r,key:r.id+'/'+r.turn})===id))submissions.delete(id)
 };
 window.studioApprovalResult=(dispatchId,approvalId,status)=>{
   if(sim||!Object.hasOwn(approvalHints,status)||status==='pending')return;
   const found=[...approvalSubmissions.values()].find(a=>a.dispatchId===dispatchId&&a.approvalId===approvalId);
   if(!found||found.state!=='sending')return;
   found.state=status;
   if(panel==='person'&&selected===found.key)renderPanel(true);
   if(status!=='sending')toast(approvalHints[status])
 };
 function act(action,key){
   if(sim)return;
   if(action==='allowApproval'||action==='denyApproval'){
     const p=people.find(p=>p.key===selected&&approvals(p).some(a=>approvalToken(p,a)===key));
     if(panel!=='person'||!p)return toast('这项审批已经更新，请查看最新提醒');
     const a=approvals(p).find(a=>approvalToken(p,a)===key),decision=action==='allowApproval'?'allow':'deny';
     if(approvalState(p,a)!=='pending'||(decision==='allow'&&(a.canAllow!==true||!a.details.trim())))return;
     approvalSubmissions.set(key,{key:p.key,dispatchId:a.dispatchId,approvalId:a.approvalId,state:'sending'});
     renderPanel(true);
     try{bridge.postMessage({action:'decideApproval',dispatchId:a.dispatchId,approvalId:a.approvalId,value:p.key,decision})}
     catch{window.studioApprovalResult(a.dispatchId,a.approvalId,'uncertain')}
     return
   }
   if(action==='fillAnswer'){
     if(!draft||locked(draft.state))return;
     const [i,j]=key.split('/').map(Number),value=draft.questions[i]?.options[j];
     const input=$('#reply'+i);
     if(!input||!value||input.closest('.answerDraft')?.dataset.request!==draft.id)return;
     // Preserve manually typed details when inserting a suggested answer.
     if(!input.value.trim()||draft.questions[i].options.includes(input.value))input.value=value;
     else if(input.value.length-input.selectionEnd+input.selectionStart+value.length<=input.maxLength)
       input.setRangeText(value,input.selectionStart,input.selectionEnd,'end');
     else return toast('草稿太长，请先删去一些内容');
     change(input);input.focus({preventScroll:true});return
   }
   const p=people.find(p=>waiting(p)&&token(p)===key);
   if(!p)return toast('这条请求已经更新，请查看最新提醒');
   if(action==='retryQuestions'&&p.questionRef&&draft?.id===key){
     requestQuestions(p);renderPanel();return
   }
   if(action==='answerRequest'||action==='reviewApproval')return seek(p);
   if(action==='sendAnswer'){
     if(!direct(p)||draft?.id!==key||!['ready','failed'].includes(draft.state)||!text())return;
     const answer=text();
     draft.result='sending';submissions.set(key,draft);
     renderPanel(true);
     try{bridge.postMessage({action,value:p.key,at:p.at,kind:'input',draft:answer,replyID:p.replyID})}
     catch{window.studioAnswerResult(p.key,p.at,'failed',p.replyID)}
     return
   }
   const copy=action==='copyAnswer';
   if(copy&&(draft?.id!==key||direct(p)||!manualMode(draft.state)||!text()||p.waitingKind!=='input'))return;
   bridge?.postMessage({action:'openRequest',value:p.key,at:p.at,kind:p.waitingKind||'',...(copy?{draft:text()}:{})})
 }
 return {jump,footer,sync,editor,act,change}
})();
