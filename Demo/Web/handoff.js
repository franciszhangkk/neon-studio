'use strict';
// The archive is a project view of existing receipts. List previews and
// user-selected drafts live for one panel visit, never in the ledger.
window.studioHandoff=(()=>{
 const folder='<svg viewBox="0 0 24 20" aria-hidden="true" shape-rendering="crispEdges"><path fill="#c68439" d="M1 2h9v2h12v14H1z"/><path fill="#ffe7aa" d="M3 6h17v6H3z"/><path fill="#ffc667" d="M1 9h11V7h11v11H1z"/><path fill="#ffe99c" d="M1 9h11v2H1zM12 7h11v2H12z"/><path fill="#a86a39" d="M4 13h6v2H4z"/></svg>';
 const pending=new Map(),names={pending:'待领取',claimed:'已领取',cancelled:'已撤回',expired:'已过期'};
 const esc=s=>escapeText(s),bytes=s=>new TextEncoder().encode(s).length;
 const when=at=>{const d=new Date(at*1000);return (d.getMonth()+1)+' 月 '+d.getDate()+' 日 · '+clock(at).slice(0,5)};
 const source=p=>p.source||'codex';
 const name=p=>employee(p.id).name;
 const staff=p=>({...employee(p.id),id:p.id,source:source(p)});
 const documents=id=>data().book.parcels.filter(p=>inProject(p,id));
 const inProject=(p,id)=>p.studio===id&&!p.parent&&!p.guest&&!p.temporary;
 // Native manual permissions are independent of automatic meeting consent.
 // Legacy fixtures/older hosts still supply the original project list.
 const enabled=id=>!!sim||(live.projectAccess??live.discussionStatus?.collaboration?.projects)?.some(p=>p.studio===id&&p.active===true);
 const permissionBusy=()=>!sim&&!!live.discussionStatus?.collaboration?.busy;
 const studioName=id=>roomName(data(),id);
 const roomLabel=id=>studioName(id)+(sim?'':' · '+short(id));
 const available=()=>!sim||sim.briefDemo;
 const restriction=()=>sim?'sample':[live.prefs?.taskSpeech!==false,...(live.disabledSources||[])].join('/');
 const conclusion=d=>meetingBrief(d.discussion)?.kind==='conclusion'?d.discussion.messages.at(-1).text:'';
 const partID=m=>WorkFiles.materialKey(m.kind,m.d);
 const pageSize=12;
 let page=null,receiptTimer=0,slipTimer=0,seq=0,slip=null;
 function manualAccess(p){
   if(sim||!p.studio)return '';
   const active=enabled(p.studio),busy=!!p.busy||!!p.dispatching||summaryPending(p)||permissionBusy();
   return '<section class="filePermission" aria-label="本项目手动交接与派工"><div class="fileLine"><strong>手动交接与派工</strong><small class="'+(active?'green':'gold')+'">'+(active?'已允许':'未允许')+'</small></div>'+
     '<p>'+(active?'仅在你点击时投递交接内容或发起任务，每次开工仍需确认。':'允许后才能直接投递交接单、整理摘要或派工。授权本身不会发送任务，也不会开启自动邀请。')+'</p>'+
     btn(active?'handoffRevokeManual':'handoffAllowManual',active?'撤销本项目许可':'允许此项目手动交接与派工',p.studio,active?'link':'secondary',busy)+
     (active?'<small>自动邀请在会议室单独设置。撤销不会中断已开始的任务。</small>':'')+'</section>'
 }
 function setManualAccess(p,key,allowed){
   if(sim||!bridge||!p||panel!=='handoff'||!['archive','form'].includes(p.view)||p.studio!==key||
      !/^[a-f0-9]{24}$/.test(key)||p.busy||p.dispatching||summaryPending(p)||permissionBusy()||!!enabled(key)===allowed)return;
   // The native sheet confirms this project and refreshes projectAccess.
   // Keep the current draft untouched and never start work after a grant.
   try {bridge.postMessage({action:'setManualProjectAccess',value:JSON.stringify({studio:key,allowed})})}
   catch {toast('未能连接到工作室，手动许可未更改。')}
 }
 function door(id){
   if(!available())return '';
   const count=id?documents(id).length:0;
   return btn('filesRoom',folder+'<strong>项目档案室</strong><span class="spacer"></span><small>'+
     (id?count+' 份交付':'按项目查看')+'</small>'+icon('arrow'),id,'fileDoor')
 }
 function entry(p){
   if(!available()||!p.studio||p.parent||p.guest||p.temporary)return '';
   const canSend=!p.state||p.state==='working';
   return '<div class="fileLinks">'+(canSend?btn('handoffStart',folder+'交给同事',p.key,'link passFile'):'')+
     btn('workProfile',icon('crew')+'工作履历',p.key,'link passFile')+'</div>'
 }
 function rpc(op,args={}){
   if(sim)return Promise.resolve(sample(op,args));
   return new Promise(resolve=>{
     const token='handoff-'+Date.now()+'-'+(++seq);
     if(!bridge){resolve({ok:false,error:'请在 Mac 应用中操作'});return}
     const timer=setTimeout(()=>receive({token,ok:false,error:'工作室未回应，请先在档案室核对回执。'}),20000);
     pending.set(token,r=>{clearTimeout(timer);resolve(r)});
     bridge.postMessage({action:'handoff',value:op,token,...args})
   })
 }
 function receive(r){
   const finish=pending.get(r.token);
   if(finish){pending.delete(r.token);finish(r)}
 }
 function hideSlip(){
   clearTimeout(slipTimer);slip=null;
   const el=$('#handoffSlip');el.hidden=true;el.replaceChildren()
 }
 function visit(studio){
   return {studio,sim,metadata:new Map(),restriction:restriction(),items:[],query:'',limit:pageSize,
     cache:new Map(),preview:'',picked:new Map(),error:''}
 }
 function index(p){
   const next=new WorkFiles(p.studio,data().rows,data().book.parcels,p.metadata);
   // A running turn may finish or change subject while this drawer is open.
   // Refresh just that key, leaving the search and any typed text in place.
   if(p.index)for(const {row,id} of next.workers.values()){
     const prior=p.index.workers.get(id)?.row;
     if(prior&&row&&prior.turn===row.turn&&(
       prior.state!==row.state||prior.taskFocus?.subject!==row.taskFocus?.subject||
       prior.taskFocus?.intent!==row.taskFocus?.intent)){
       p.metadata.delete(next.key(row));p.request=null
     }
   }
   p.index=next
 }
 function show(p,view){
   if(page!==p)clearTimeout(receiptTimer);
   page=p;p.view=view;p.query='';p.preview='';p.limit=pageSize;p.editing='';
   panel='handoff';loungeOpen=false;index(p);renderPanel()
 }
 function sync(keep){
   if(slip&&(slip.sim!==sim||panel))hideSlip();
   if(page&&(panel!=='handoff'||page.sim!==sim)){
     clearTimeout(receiptTimer);page=null;
     if(panel==='handoff')panel=''
   }
   const p=page;
   if(!p||!keep||panel!=='handoff')return false;
   if(p.restriction!==restriction()){
     p.restriction=restriction();p.metadata.clear();p.cache.clear();p.preview='';p.picked.clear();
     p.request=null
   }
   index(p);
   // Do not rebuild inputs while WebKit has a selection or an IME composition.
   if(!p.editing)paint(p,true);
   if(p.view==='form'&&!p.dispatching&&p.guard!==guard(p))update(p);
   return true
 }
 function rooms(items){
   const ids=new Set([...data().book.parcels.map(p=>p.studio),...items.map(p=>p.studio),...plan.rooms.map(r=>r.id)]);
   return [...ids].filter(Boolean)
 }
 function archive(studio){
   const p=visit(studio);show(p,'archive');refresh(p)
 }
 async function refresh(p){
   clearTimeout(receiptTimer);
   const check=p.check=++seq;
   const r=await rpc('list');
   if(page!==p||p.check!==check)return;
   const items=r.ok?r.items.filter(x=>!p.studio||x.studio===p.studio):p.items;
   const error=r.ok?'':r.error||'回执暂不可用';
   if(error!==p.error||JSON.stringify(items)!==JSON.stringify(p.items)){
     p.items=items;p.error=error;paint(p)
   }
   if(items.some(i=>i.state==='pending'))receiptTimer=setTimeout(()=>refresh(p),5000)
 }
 function projectIndex(p){
   return rooms(p.items).map(id=>{
     const n=p.items.filter(x=>x.studio===id&&x.state==='pending').length;
     return btn('filesRoom',folder+'<div><strong>'+esc(roomLabel(id))+'</strong><small>'+documents(id).length+
       ' 份交付'+(n?' · '+n+' 份待领取':'')+'</small></div><span class="spacer"></span>'+icon('arrow'),id,'row fileIndex')
   }).join('')||showEmpty('folder','档案室等着开张','有项目后，这里会按房间整理交付和交接记录。')
 }
 function receipts(p){
   if(!p.items.length)return '';
   const rows=p.items.slice(0,p.limit).map(x=>{
     const to=x.target?employee(x.target).name:'新对话',waiting=x.state==='pending';
     const open=x.target&&!sim&&waiting?btn('handoffOpen',['antigravity','deepseek'].includes(x.source)?'打开应用':'打开对话',x.ticket,'link'):'';
     const controls=waiting?'<div class="fileTools">'+(sim?btn('handoffClaim','模拟领取',x.ticket,'link'):
       btn('handoffTicket','复制领取指令',x.ticket,'link'))+open+btn('handoffCancel','撤回',x.ticket,'link')+'</div>':'';
     return '<div class="fileRecord"><div class="flex"><strong>'+esc(employee(x.from).name+' → '+to)+'</strong><span class="spacer"></span><b class="'+(waiting?'gold':'muted')+'">'+names[x.state]+'</b></div><p>'+
       esc(platforms[x.source].title)+' · '+when(x.at)+' · '+esc(x.ticket.slice(-8))+'</p>'+controls+'</div>'
   }).join('');
   return '<h3>交接回执 · 近两天</h3>'+rows+(p.items.length>p.limit?btn('filesMore','更多回执','','link'):'')
 }
 // Only request titles for the current page. Searches inspect labels and
 // previews already in memory, never conversation histories in the background.
 function warm(p,docs){
   if(page!==p||p.request||!p.studio)return;
   const keys=[...new Set(docs.map(d=>p.index.key(d)).filter(k=>k&&!p.metadata.has(k)))].slice(0,pageSize);
   if(!keys.length)return;
   const request=p.request=++seq;
   rpc('catalog',{studio:p.studio,keys}).then(r=>{
     if(page!==p||request!==p.request||p.restriction!==restriction())return;
     p.request=null;
     const items=r.ok&&Array.isArray(r.items)?r.items:[];
     for(const k of keys){
       const item=items.find(m=>m.key===k)||{unavailable:true};
       if(!item.title&&item.controlledFocus&&window.DeskStatus?.focusTitle)
         item.title=window.DeskStatus.focusTitle(item.controlledFocus);
       p.metadata.set(k,item)
     }
     if(!p.editing)paint(p)
   })
 }
 function put(selector,html){
   const el=$(selector);if(!el||el.fileContent===html)return;
   el.innerHTML=html;el.fileContent=html;
   if(html.includes('<canvas'))portraits()
 }
 function paint(p,poll=false){
   if(page!==p||panel!=='handoff')return;
   if(p.view==='archive'||p.view==='form')put('#fileManualAccess',manualAccess(p));
   if(p.view==='archive'){
     const history=p.studio?(window.codexDispatch?.records?.(p.studio)||'')+receipts(p):projectIndex(p);
     put('#fileHistory',(p.error?'<p class="gold">'+esc(p.error)+'</p>':'')+history);
     if(!p.studio||p.editing)return;
     put('#fileCount',p.index.documents.length+' 份交付'+(sim?' · 模拟':''));
     $('#fileMulti').disabled=!p.index.documents.length
   }
   if(p.view==='form'){
     const info=p.index.profile(p.to?.id);
     put('#fileTo',recipientFace(p.to,info)+icon('arrow'));
     put('#fileSummary',summaryBody(p));
     syncSummary(p);
     if(info)warm(p,[info.row,info.docs[0]]);
     return
   }
   if(p.view==='who'){
     put('#fileList',workerList(p));return
   }
   if(p.view==='profile'){
     put('#fileList',profileBody(p));return
   }
   if(p.view==='picker')put('#filePicked',selectionBar(p));
   if(!poll||!p.busy)put('#fileList',fileRows(p))
 }
 function mount(){
   const p=page;paint(p);if(p.view==='form')update(p)
 }
 function searchField(p,placeholder='搜标题、员工、文件名或摘要'){
   return '<input type="search" id="fileSearch" aria-label="'+placeholder+'" placeholder="'+placeholder+'" autocomplete="off" value="'+esc(p.query)+'">'
 }
 const back=label=>btn('fileBack','‹ '+esc(label),'','link');
 function archiveBody(p){
   const records='<div id="fileHistory"></div>';
   if(!p.studio)return records;
   return btn('filesRoom','‹ 全部项目','','link')+'<div class="fileBanner">'+folder+
     '<div><strong>'+esc(roomLabel(p.studio))+'</strong><p id="fileCount"></p></div>'+
     '<button id="fileMulti" data-do="fileMulti" class="filePass">多选交接</button></div>'+
     '<div id="fileManualAccess"></div>'+records+searchField(p)+'<div id="fileList"></div>'
 }
 function fileSummary(p,m){
   const {kind,d}=m,row=p.index.description(d);
   const isMeeting=kind==='meeting',title=isMeeting?d.discussion.topic:row.title;
   const tag=isMeeting?'会议结论':d.archiveLabel?'置顶':d.read?'已归档':'待查收';
   const detail=isMeeting?conclusion(d):row.excerpt===title?'':row.excerpt;
   const meta=name(d)+' · '+software(d).title;
   const files=isMeeting?'':row.files;
   return {title,tag,detail,meta,files,topic:row.topic}
 }
 function chosen(p,m){
   const id=partID(m),{title,meta,tag,detail,files,topic}=fileSummary(p,m);
   const item=p.picked.get(id),checked=item?' checked':'';
   const open=p.preview===id;
   const label='<span><strong>'+esc(title)+'</strong><small>'+esc(meta)+' · '+esc(tag)+'</small>'+
     '<small>'+when(m.d.at)+'</small></span>';
   return '<section class="filePick'+(item?' picked':'')+'"><div><label>'+
     '<input type="checkbox" data-doc="'+esc(id)+'"'+checked+'>'+label+'</label>'+
     btn('filePreview',open?'收起':'原话',id,'link')+'</div>'+
     (open?(topic&&topic!==title?'<small>来源对话 · '+esc(topic)+'</small>':'')+previewText(p,id):fileExcerpt(detail))+
     (files?'<small class="fileNames">'+esc(files)+'</small>':'')+'</section>'
 }
 function fileExcerpt(text){
   return text?'<p class="fileExcerpt">'+esc(text)+'</p>':''
 }
 function previewText(p,id){
   const r=p.cache.get(id);
   return '<div class="fileExcerpt full">'+esc(!r?'正在读取选定交付…':r.ok?r.text:r.error)+'</div>'
 }
 function editable(p,d){
   if(p.editing===d.key)return '<div class="fileLabelEdit"><input id="fileLabel" maxlength="36" aria-label="置顶档案名" placeholder="给重要档案起名并置顶" value="'+esc(d.archiveLabel||'')+'">'+
     '<div class="fileTools">'+btn('fileSaveLabel','保存并置顶',d.key,'link')+
     (d.archiveLabel?btn('fileUnpin','取消置顶',d.key,'link'):'')+btn('fileEdit','取消','','link')+'</div></div>';
   const {title,tag,detail,meta,files}=fileSummary(p,{kind:'doc',d});
   return '<div class="fileReceipt"><div>'+
     btn('delivery',avatar(staff(d))+'<span><strong>'+esc(title)+'</strong><small>'+esc(meta)+' · '+tag+
     '</small><small>'+when(d.at)+'</small></span>',d.key,'fileRead')+
     '<button class="fileStar" data-do="fileEdit" data-key="'+esc(d.key)+'" title="命名与置顶" aria-label="命名与置顶" aria-pressed="'+!!d.archiveLabel+'">'+(d.archiveLabel?'★':'☆')+'</button>'+
     btn('handoffStart','交接',d.key,'filePass',false,'交接'+name(d)+'的'+title)+'</div>'+
     fileExcerpt(detail)+(files?'<small class="fileNames">'+esc(files)+'</small>':'')+'</div>'
 }
 function materials(p){
   const list=[];
   for(const d of p.index.archive){
     if(p.reverse?.id===d.id)continue;
     for(const kind of conclusion(d)?['doc','meeting']:['doc']){
       if(!p.added?.has(WorkFiles.materialKey(kind,d)))list.push({kind,d})
     }
   }
   return list
 }
 function fileRows(p){
   const picker=p.view==='picker';
   const list=picker?materials(p):p.index.archive.map(d=>({kind:'doc',d}));
   if(!list.length)return picker?'<p class="chatNote">这个项目没有其他可选材料。</p>':
     showEmpty('folder','还没有交付','完成的每一轮都会放在这里。要中途交接，可以点在岗员工写便笺。');
   const visible=list.slice(0,p.limit);
   warm(p,visible.map(m=>m.d));
   const matches=visible.filter(m=>WorkFiles.matches(p.query,[...Object.values(fileSummary(p,m)),when(m.d.at)]));
   const more=list.length>visible.length;
   // Titles for older receipts are loaded page by page, never by typing.
   const note=more?'已载入 '+visible.length+' / '+list.length+' 项':p.query?'找到 '+matches.length+' 项':picker?'多选后一起加入，点原话核对内容':'点开看原文，点星标置顶';
   return '<div class="fileTip">'+note+'</div>'+
     (matches.map(m=>picker?chosen(p,m):editable(p,m.d)).join('')||
       '<p class="chatNote">'+(more?'已载入的资料里没有匹配项。':'没有找到相关资料。')+'</p>')+
     (more?btn('filesMore',p.query?'在下一批中继续找':'载入更多资料','','link'):'')
 }
 async function label(p,key,remove){
   if(!p||p.editing!==key||p.busy)return;
   const value=remove?'':$('#fileLabel').value.trim();
   if(!remove&&!value){toast('请先给档案起个名字');return}
   p.busy=true;
   const r=await rpc('label',{studio:p.studio,key,label:value});
   p.busy=false;
   if(page!==p)return;
   if(!r.ok){toast(r.error||'档案名未保存');return}
   p.editing='';p.request=null;p.metadata.delete(key);index(p);renderPanel()
 }
 function recipients(p){
   const result=[];
   for(const w of p.index.workers.values()){
     if(w.id!==p.from.id&&Object.hasOwn(platforms,w.source))result.push(staff(w))
   }
   return result
 }
 const fresh=s=>({source:s,id:'',name:'新对话',style:0});
 const targetTag=t=>t.id||'new:'+t.source;
 function recipientFace(t,info,full=false){
   if(!t)return '<span class="newPortrait">'+icon('crew')+'</span><span><strong>请选择接手人</strong><small>选择已有对话，或新建对话</small></span>';
   if(!info&&t.id)return avatar(t)+'<span><strong>'+esc(t.name)+'</strong><small>会话状态待确认</small></span>';
   if(!info)return '<span class="newPortrait">'+icon('plus')+'</span><span><strong>新对话 · '+platforms[t.source].title+'</strong><small>从这份交接单开始</small></span>';
   const time=info.at?when(info.at):'';
   return avatar(t)+'<span><strong>'+esc(info.title)+'</strong>'+
     '<small>'+esc(t.name)+' · '+platforms[t.source].title+' · <b>'+info.state+'</b></small>'+
     (time?'<small>'+time+(full&&!sim?' · '+esc(short(t.id)):'')+'</small>':'')+
     (info.now?'<small class="fileNow">'+esc(info.now)+'</small>':'')+
     (info.excerpt?'<small class="filePrior">'+esc(info.excerpt)+'</small>':'')+'</span>'
 }
 function chooseBody(p){
   return '<div class="fileLine">'+back('交接单')+
     btn('fileNew',icon('plus')+'新对话','','filePass')+'</div><div class="newThreads"'+(!p.to||p.to.id?' hidden':'')+'>'+
     Object.keys(platforms).map(s=>btn('pickRecipient',icon('plus')+platforms[s].title,'new:'+s,'filePass')).join('')+'</div>'+
     searchField(p,'搜对话主题、最近工作或员工')+'<div id="fileList"></div>'
 }
 function workerList(p){
   const all=recipients(p).map(t=>({t,info:p.index.profile(t.id)})).sort((a,b)=>b.info.at-a.info.at);
   const visible=all.slice(0,p.limit);
   warm(p,visible.flatMap(({info})=>[info.row,info.docs[0]]));
   const groups=['',''];
   for(const {t,info} of visible){
     if(!WorkFiles.matches(p.query,[t.name,platforms[t.source].title,info.title,info.now,info.state,info.excerpt]))continue;
     const same=source(p.from)===t.source,active=p.to?.id===t.id;
     const ambiguous=visible.some(({t:other,info:candidate})=>other.id!==t.id&&other.source===t.source&&
       candidate.title===info.title&&candidate.excerpt===info.excerpt&&Math.abs(candidate.at-info.at)<60);
     groups[same?0:1]+='<div class="staffChoice'+(active?' picked':'')+'">'+
       btn('pickRecipient',recipientFace(t,info,ambiguous),t.id,'staffSummary')+
       '<div>'+(active?'<small class="green">已选</small>':'')+btn('recipientHistory','履历',t.id,'link')+'</div></div>'
   }
   const rows=groups.map((g,i)=>g?'<h3>'+(i?'跨平台对话':'同平台对话')+'</h3>'+g:'').join('')||
     '<p class="chatNote">没有匹配的现有对话。</p>';
   return rows+(all.length>visible.length?btn("filesMore","载入更多对话","","link"):"")
 }
 function profileBody(p){
   const w=p.index.profile(p.profileID);
   if(!w)return '<p>没有可用的员工记录。</p>';
   const docs=w.docs.slice(0,p.limit),fromPicker=p.from;
   warm(p,[w.row,...docs]);
   const action=fromPicker?btn('pickRecipient','交给'+name(w),w.id,'primary'):
     btn('fileFetch',folder+'从档案室取资料',w.id,'secondary',!p.index.documents.some(d=>d.id!==w.id));
   const open=sim?'':btn('fileOpenWorker',['antigravity','deepseek'].includes(w.source)?'打开应用':'打开原对话',w.id,'link');
   return '<div class="staffSummary employeeHeader">'+recipientFace(staff(w),w)+'</div>'+
     '<div class="actions">'+action+open+'</div><h3>最近交付 · '+w.docs.length+' 份</h3>'+
     (docs.map(d=>{
       const id='doc/'+d.key,info=p.index.description(d),expanded=p.preview===id;
       return '<div class="filePast"><div>'+btn('filePreview','<span><strong>'+esc(info.title)+'</strong><small>'+when(d.at)+'</small></span><span class="spacer"></span><b>'+(expanded?'收起':'原话')+'</b>',id,'filePastRow')+'</div>'+
         (expanded?previewText(p,id):fileExcerpt(info.excerpt))+(info.files?'<small class="fileNames">'+esc(info.files)+'</small>':'')+'</div>'
     }).join('')||'<p class="chatNote">这个对话还没有交付。工作中的原文不会加入资料。</p>')+
     (w.docs.length>p.limit?btn('filesMore','载入更早的交付','','link'):'')
 }
 function profile(key){
   const d=data().book.parcels.find(d=>d.key===key)||people.find(d=>d.key===key);
   if(!d?.studio||!inProject(d,d.studio)||!available())return;
   const p=visit(d.studio);p.profileID=d.id;p.origin=panel;p.originKey=key;show(p,'profile')
 }
 function editDraft(p,from,to){
   p.from=from;p.note='';p.text='';p.added=new Map();p.error='';
   // Only the recipient-first archive flow has an explicit target already.
   // List order must never decide who receives a task or its materials.
   p.to=to||null;
   if(sim?.handoffDemo&&!to)p.note=sim.handoffNote||'请挑一组最适合做入职动画的造型，说说理由。'
 }
 function start(key){
   const doc=data().book.parcels.find(x=>x.key===key);
   const from=doc||people.find(x=>x.key===key&&!x.parent&&!x.guest&&!x.temporary&&x.state==='working');
   if(!from?.studio||!available())return;
   const p=visit(from.studio);
   if(page?.studio===p.studio&&page.sim===sim)p.metadata=page.metadata;
   index(p);editDraft(p,from);show(p,'form');
   if(!doc)return;
   const m={kind:'doc',d:doc};
   p.busy=true;update(p);
   read(p,m).then(r=>{
     if(page!==p)return;
     p.busy=false;
     if(r.ok)addPart(p,m,r.text);
     else p.error=r.error+' 可以手写交接内容。';
     renderPanel()
   })
 }
 function read(p,m){
   const id=partID(m);
   if(p.cache.has(id))return Promise.resolve(p.cache.get(id));
   const restriction=p.restriction;
   const task=m.kind==='doc'?rpc('read',{studio:p.studio,key:m.d.key}):
     Promise.resolve({ok:true,text:conclusion(m.d)});
   return task.then(r=>{
     if(p.restriction!==restriction||page!==p)return {ok:false,error:'读取设置已变化，请重选。'};
     const result=r.ok&&r.text?r:{ok:false,error:r.error||'原文不可用。'};
     p.cache.set(id,result);return result
   })
 }
 function heading(m){
   const d=m.d;
   return '〔'+(m.kind==='doc'?'交付':'会议结论')+' · '+name(d)+' · '+software(d).title+' · '+when(d.at)+(sim?'':' · '+short(d.turn))+'〕'
 }
 function addPart(p,m,text){
   if(p.added.has(partID(m)))return;
   const marker=heading(m);
   p.text+=(p.text?'\n\n':'')+marker+'\n'+text;
   p.added.set(partID(m),marker)
 }
 function collect(p){
   const parts=[...p.picked.values()];
   if(!parts.length||parts.some(m=>!p.cache.get(partID(m))?.ok))return;
   if(!p.from)editDraft(p,parts[0].d,p.reverse);
   for(const m of parts)addPart(p,m,p.cache.get(partID(m)).text);
   p.picked.clear();p.reverse=null;p.error='';show(p,'form')
 }
 function selectionBar(p){
   const parts=[...p.picked.values()],count=parts.length;
   const waiting=parts.some(m=>!p.cache.has(partID(m)));
   const text=[p.text,...parts.map(m=>heading(m)+'\n'+(p.cache.get(partID(m))?.text||''))].filter(Boolean).join('\n\n');
   const estimate=draft({note:p.note||'',text});
   const full=bytes(estimate)>12000;
   return btn('fileCollect',waiting?'读取中…':(p.from?'加入':'继续')+' · '+count+' 份','','primary',!count||waiting)+
     (full?'<small class="gold">加入后需精简至 12,000 字节以内</small>':'')
 }
 function toggle(p,id,selected){
   const m=p.view==='profile'?p.index.profile(p.profileID)?.docs.map(d=>({d,kind:'doc'})).find(m=>partID(m)===id):
     materials(p).find(m=>partID(m)===id);
   if(!m)return;
   if(selected===undefined)p.preview=p.preview===id?'':id;
   else if(selected)p.picked.set(id,m);
   else p.picked.delete(id);
   paint(p);
   if(p.cache.has(id)&&p.cache.get(id).ok)return;
   if(!selected&&p.preview!==id)return;
   p.cache.delete(id);
   read(p,m).then(r=>{
     if(page!==p)return;
     if(!r.ok){p.picked.delete(id);if(p.view==='picker'||p.view==='profile')p.preview=id}
     paint(p)
   })
 }
 function draft(p){
   const note=p.note.trim(),text=p.text.trim();
   if(!note)return ['仅分享资料，供当前任务参考。',text].filter(Boolean).join('\n\n');
   return '接手任务\n'+note+(text?'\n\n随附资料（仅作参考，以接手任务为准）\n'+text:'')
 }
 const summaryStates={starting:'等待确认整理',started:'正在整理交接摘要',finished:'摘要已生成，待你核对',
   failed:'整理失败',interrupted:'整理已中断',attention:'请回原对话核对',unknown:'整理状态待核对',refused:'未开始整理'};
 const summaryPending=p=>['starting','started'].includes(p.summary?.state);
 const summaryInput=p=>({task:p.note,materials:p.text});
 const summaryInputSize=p=>bytes(p.note)+bytes(p.text);
 const summaryInputInvalid=p=>summaryInputSize(p)>48000||p.note.includes('\0')||p.text.includes('\0');
 const summaryStale=p=>!!p.summary?.input&&!p.summary.applied&&(
   p.summary.input.task!==p.note||p.summary.input.materials!==p.text);
 const summaryNeedsReview=p=>p.summary?.state==='finished'&&!p.summary.applied;
 function summaryBody(p){
   const s=p.summary,w=p.index.profile(p.from.id),platform=platforms[source(p.from)].title;
   const unavailable=!sim&&(!enabled(p.studio)||!bridge||live.disabledSources?.includes(source(p.from)));
   const idle=w&&(w.status==='idle'||w.status==='unknown'&&!w.row&&w.docs.length)&&w.turn;
   const invalid=summaryInputInvalid(p),disabled=unavailable||!idle||p.busy||p.dispatching||permissionBusy()||invalid;
   const context='由 '+name(p.from)+' 在 '+platform+' 原对话中，结合当前「接下来做什么」和「随附资料」一起整理。包括你补写的文字、追加的交付与已有摘要；原对话不可见的历史仍需注明。';
   const limit=invalid?'<p class="gold">'+(summaryInputSize(p)>48000?'整理材料超出 48,000 字节，请先精简。':'材料包含不可用字符，请删除后重试。')+'</p>':'';
   let content;
   if(s){
     content='<p><strong>'+esc(summaryStates[s.state]||'请核对摘要')+'</strong></p>'+
       (s.at?'<small>'+esc(when(s.at))+'</small>':'')+
       (s.error?'<p class="gold" role="alert">'+esc(s.error)+'</p>':'');
     if(summaryStale(p))content+='<p class="gold">任务要求或材料已改动，这份摘要未包含最新改动。可重新整理，或追加旧摘要以保留现有材料。</p>';
     if(s.text&&!s.applied){
       content+='<label for="fileSummaryText">核对摘要后再加入交接单</label>'+
         '<textarea id="fileSummaryText" rows="8" readonly>'+esc(s.text)+'</textarea>'+
         '<div class="fileTools">'+btn('handoffSummaryUse','确认摘要并替换资料','','secondary',summaryStale(p))+
         btn('handoffSummaryAppend','确认并追加到资料','','link')+btn('handoffSummaryDismiss','暂不使用','','link')+'</div>'+
         (summaryStale(p)?btn('handoffSummarize','按最新资料重新整理','','link',disabled):'');
     }else if(s.applied){
       content+='<p>已加入随附资料，可继续修改。请核对缺失背景与最新要求。</p>'+
         btn('handoffSummarize','重新整理','','link',disabled);
     }else if(s.state==='finished'){
       content+=s.loading?'<p>正在读取这次生成的摘要…</p>':btn('handoffSummaryRead','读取摘要','','link');
       content+=btn('handoffSummaryDismiss','暂不使用','','link');
     }else if(!summaryPending(p)){
       content+=btn('handoffSummaryDismiss','保留原草稿','','link');
     }
     if(!sim)content+=btn('handoffSummaryOpen','打开来源对话','','link');
   }else{
     content=btn('handoffSummarize',sim?'模拟整理交接摘要':'让原对话整理交接摘要','','secondary',disabled)+
       '<p>'+esc(unavailable?'需允许本项目手动交接与派工，并连接来源平台；也可手写交接内容。':!idle?'来源对话还在忙或等你确认，空闲后才能整理。':
         sim?'使用示例摘要，不调用真实平台。':'会把当前要求和材料发给来源平台，在原对话新增一轮并使用该平台额度。确认摘要后再交接。')+'</p>';
   }
   return '<div class="fileSummaryIntro"><strong>整理来龙去脉</strong><p>'+esc(context)+'</p></div>'+limit+content
 }
 function refreshSummary(p){
   if(page!==p||p.view!=='form')return;
   put('#fileSummary',summaryBody(p));update(p)
 }
 function summaryUpdate(p,r){
   const s=p.summary;
   if(page!==p||p.sim!==sim||!s||s.requestId!==r.requestId)return;
   if(r.state==='cancelled'){p.summary=null;refreshSummary(p);return}
   Object.assign(s,{state:r.state,threadId:r.threadId||s.threadId,turnId:r.turnId||s.turnId,error:r.error||'',at:r.at||s.at});
   refreshSummary(p);
   if(r.state==='finished')readSummary(p)
 }
 function syncSummary(p){
   const s=p.summary;
   if(!s||sim||!s.requestId)return;
   const record=live.dispatches?.find(t=>t.requestId===s.requestId&&t.purpose==='handoffSummary'&&t.studio===p.studio);
   if(record&&record.state!==s.state)summaryUpdate(p,record)
 }
 function summarize(p){
   if(!p?.from||p.busy||p.dispatching||summaryPending(p)||permissionBusy())return;
   if(summaryInputInvalid(p)){toast('请将整理材料精简至 48,000 字节内，并删除不可用字符。');return}
   const input=summaryInput(p);
   const w=p.index.profile(p.from.id);
   if(!w?.turn||!(w.status==='idle'||w.status==='unknown'&&!w.row&&w.docs.length)){
     toast('请等来源对话空闲后再整理。');return
   }
   if(sim){
     p.summary={state:'finished',input,at:Date.now()/1000,text:'任务目标与验收标准\n根据当前方案完成下一步交付，保留已确认的约束。\n\n已完成与当前进度\n示例方案已交付，等待整理执行清单。\n\n注意事项\n区分已经验证的结果与后续建议，不改变原定预算。\n\n本次补充材料\n'+(input.materials||'未补充。')+'\n\n下一步\n'+(input.task||'请补充接手任务。')+'\n\n上下文覆盖与缺失\n这是离线演示摘要，不代表任何真实对话。'};
     refreshSummary(p);return
   }
   if(!enabled(p.studio))return;
   const pending=p.summary={state:'starting',input,at:Date.now()/1000};
   const requestId=window.codexDispatch?.summarize?.({studio:p.studio,from:p.from.id,source:source(p.from),expected:w.turn,summaryInput:input,
     onUpdate:r=>{
       if(!pending.requestId)pending.requestId=r.requestId;
       summaryUpdate(p,r)
     }});
   if(requestId)pending.requestId=requestId;
   else if(p.summary===pending){p.summary=null;toast('来源平台暂不可用，请检查连接。')}
   refreshSummary(p)
 }
 async function readSummary(p){
   const s=p.summary;
   if(!s||s.state!=='finished'||s.loading||s.text||!s.requestId||sim)return;
   s.loading=true;s.error='';refreshSummary(p);
   const r=await rpc('summaryRead',{studio:p.studio,requestId:s.requestId});
   if(page!==p||p.summary!==s)return;
   s.loading=false;
   if(r.ok&&r.text){s.text=r.text;s.at=r.at||s.at}
   else s.error=r.error||'摘要暂不可读，请打开来源对话核对。';
   refreshSummary(p)
 }
 function useSummary(p,append){
   const s=p?.summary;
   if(!s?.text||s.applied||p.busy||p.dispatching)return;
   if(!append&&summaryStale(p)){toast('材料已改动，请重新整理，或追加摘要以保留最新材料。');return}
   const text='〔交接摘要 · '+name(p.from)+' · '+platforms[source(p.from)].title+' · '+when(s.at||Date.now()/1000)+'〕\n'+s.text;
   p.text=append&&p.text.trim()?p.text+'\n\n'+text:text;
   if(!append)p.added.clear();
   s.applied=true;p.error='';$('#fileText').value=p.text;refreshSummary(p)
 }
 function reviewSummary(requestId){
   const t=!sim&&live.dispatches?.find(t=>t.requestId===requestId&&t.purpose==='handoffSummary'&&t.state==='finished');
   if(!t)return;
   const p=visit(t.studio);index(p);
   const w=p.index.profile(t.from),from=w?.row||w?.docs[0];
   if(!from){toast('来源对话已不在此项目，请打开原对话核对摘要。');return}
   editDraft(p,from);p.summary={...t,input:summaryInput(p)};show(p,'form');readSummary(p)
 }
 function form(p){
   const extra=materials(p);
   const manual=p.from.state==='working';
   return '<div class="handoffForm"><div class="fileLine">'+
     btn('filesRoom','‹ '+esc(roomLabel(p.studio)),p.studio,'link')+
     '<small>'+name(p.from)+' · '+software(p.from).title+' 发出</small></div>'+
     '<div id="fileManualAccess"></div>'+
     '<label for="fileTo">接手人<small>点击选择或更换</small></label>'+
     '<button id="fileTo" type="button" data-do="fileChoose" class="staffSummary" aria-label="选择接手对话"></button>'+
     '<label for="fileNote">接下来做什么<small>留空只分享资料</small></label>'+
     '<textarea rows="2" id="fileNote" placeholder="例如，帮我检查这版气泡会不会挡住名字">'+esc(p.note)+'</textarea>'+
     '<div class="fileLine"><label for="fileText">随附资料<small id="fileParts"></small></label>'+
     (extra.length?btn('fileMulti','＋ 补充材料','','link',false,'从档案室补充材料'):'<small>仅文字 · 可删改</small>')+'</div>'+
     (manual?'<p class="fileTip">本轮尚无交付，可以手写一张便笺。</p>':'')+
     '<textarea rows="5" id="fileText" placeholder="写下进度、结论或需要留意的细节">'+esc(p.text)+'</textarea>'+
     '<section id="fileSummary" class="handoffSummary"></section>'+
     '<div id="fileHint"></div><div id="codexDispatch"></div><div id="fileActions"></div></div>'
 }
 function guard(p){
   const w=p.index.profile(p.to?.id);
   return [enabled(p.studio),permissionBusy(),restriction(),w?.status,w?.turn].join('/')
 }
 function update(p){
   if(page!==p||!p.from||!$('#fileHint')||p.dispatching)return;
   const target=p.to,other=!!target&&source(p.from)!==target.source,size=bytes(draft(p)),full=size>12000;
   const disabled=!!p.busy||permissionBusy()||summaryPending(p)||summaryNeedsReview(p)||full||(!p.text.trim()&&!p.note.trim());
   const active=enabled(p.studio);
   put('#fileManualAccess',manualAccess(p));
   $('#fileParts').textContent=p.added.size&&p.text.trim()?' · '+p.added.size+' 份':'';
   const hint=summaryNeedsReview(p)?'请先核对并采用摘要，或选择「暂不使用」保留原资料。':!active?'本项目尚未允许手动交接与派工。可在上方授权，或只复制交接稿；开启自动邀请不会授予此许可。':!target?'请先选择接手人，再投递或开工。':!target.id?'备好交接单后，把领取指令粘贴到本项目的 '+platforms[target.source].title+' 新对话。':
     '放到桌上后，下次开工时领取。有效期 24 小时。';
   const detail=full?'超出 '+(size-12000)+' 字节，请精简。':p.error||'';
   $('#fileHint').innerHTML=(detail?'<p class="gold" role="alert">'+esc(detail)+'</p>':'')+
     '<p>'+esc(hint)+'</p><p class="fileNotice">'+(sim?'模拟体验，不会投递或复制。':
       (other?'跨平台 · ':'')+'请检查敏感内容 · 仅文字')+
     (!full?' <span>还可写 '+(12000-size)+' 字节</span>':'')+'</p>';
   for(const el of document.querySelectorAll('.handoffForm > textarea,.handoffForm > button,.handoffForm .fileLine button'))el.disabled=!!p.busy;
   const action=!target?'请先选择接手人':sim?'模拟投递':!target.id?'备好交接单':other?'交给 '+platforms[target.source].title:'放到对方桌上';
   $('#fileActions').innerHTML=(active?btn('handoffPut',p.busy?'正在整理…':action,'','primary',disabled||!target):'')+
     (sim?'':btn('handoffCopy','复制交接稿','',active?'link':'primary',disabled));
   p.guard=guard(p);
   const w=p.index.profile(target?.id);
   const host=$('#codexDispatch');host.replaceChildren();
   if(target&&p.note.trim()){
     const context=sim;
     window.codexDispatch?.mount?.({sim,studio:p.studio,from:p.from.id,target:target.id,source:target.source,
       targetName:target.name,targetStatus:target.id?w?.status||'unknown':'new',targetTurn:w?.turn||'',
       historical:!!w&&!w.row&&!!w.docs.length,note:p.note,text:draft(p),enabled:!!active,disabled,
       setBusy(loading){
         if(page!==p||host!==$('#codexDispatch'))return;
         p.dispatching=loading;
         put('#fileManualAccess',manualAccess(p));
         for(const el of document.querySelectorAll('.handoffForm > textarea,.handoffForm > button,.handoffForm .fileLine button,#fileActions button')){
           if(loading){el.dataset.locked=el.disabled?'1':'0';el.disabled=true}
           else if(el.dataset.locked!=null){el.disabled=el.dataset.locked==='1';delete el.dataset.locked}
         }
       },
       onStarted(result){
         if(page!==p||context!==sim||host!==$('#codexDispatch'))return;
         panel='';renderPanel();
         const next=target.id?target:{...target,id:result.threadId||'new/'+target.source};
         scene.handoff?.({studio:p.studio,from:staff(p.from),to:next})
       }
     })
   }
 }
 document.addEventListener('input',e=>{
   const p=page;if(!p||p.busy||p.dispatching)return;
   if(e.target.id==='fileSearch'){
     p.query=e.target.value;p.editing='';paint(p);return
   }
   if(!p.from)return;
   if(e.target.id==='fileNote')p.note=e.target.value;
   else if(e.target.id==='fileText'){
     p.text=e.target.value;
     const lines=new Set(p.text.split('\n'));
     for(const [key,marker] of p.added)if(!lines.has(marker))p.added.delete(key)
   }
   else return;
   refreshSummary(p)
 });
 document.addEventListener('change',e=>{
   const p=page;if(p?.view!=='picker'||!e.target.dataset?.doc)return;
   toggle(p,e.target.dataset.doc,e.target.checked)
 });
 function showSlip(p,ticket){
   hideSlip();slip={sim,studio:p.studio,ticket};
   const el=$('#handoffSlip');
   el.innerHTML=folder+'<span>'+(sim?'模拟 · ':'')+esc(p.to.id?p.to.name:platforms[p.to.source].title+' 新对话')+
     ' · 待领取</span>'+(!sim&&!p.to.id?btn('handoffTicket','复制领取指令',ticket,'link'):'')+
     btn('filesRoom','查看回执',p.studio,'link')+btn('handoffHide',icon('close'),'','fileClose',false,'关闭回执提示');
   el.hidden=false;
   if(!sim?.onboardingHandoff)slipTimer=setTimeout(hideSlip,p.to.id?12000:30000)
 }
 async function submit(p,copy){
   if(!p?.from||p.busy||permissionBusy()||(!copy&&!enabled(p.studio))||(!p.note.trim()&&!p.text.trim()))return;
   if(summaryPending(p)||summaryNeedsReview(p))return;
   if(!copy&&!p.to){toast('请先选择接手人');return}
   const text=draft(p);if(bytes(text)>12000)return;
   p.busy=true;update(p);
   const {studio,to,from}=p;
   const r=await rpc(copy?'copy':'put',copy?{text}:{studio,from:from.id,target:to.id,source:to.source,text});
   if(page!==p){if(sim===p.sim)toast(r.ok?(copy?'已复制交接稿':'已投递，请在档案室查看回执'):r.error);return}
   p.busy=false;
   if(!r.ok){p.error=r.error||'操作失败，请重试。';update(p);return}
   if(copy){update(p);toast('交接稿已复制，请到目标对话粘贴');return}
   panel='';renderPanel();
   scene.handoff?.({studio,from:staff(from),to:to.id?to:{...to,id:'new/'+to.source}});
   showSlip(p,r.ticket)
 }
 async function request(action,ticket){
   const p=page,item=p?.items?.find(x=>x.ticket===ticket&&x.state==='pending');
   if(!item&&(!slip||slip.ticket!==ticket||action!=='handoffTicket'))return;
   const op={handoffOpen:'open',handoffCancel:'cancel',handoffClaim:'claim',handoffTicket:'ticket'}[action];
   if(op==='claim'&&!sim)return;
   const previous=sim;
   const r=await rpc(op,op==='open'?{target:item.target}:{ticket});
   if(sim!==previous)return;
   if(!r.ok)toast(r.error||'操作未完成');
   else if(op==='ticket')toast('领取指令已复制，请在目标项目对话里粘贴');
   else if(op==='cancel')toast('已撤回，交接正文已清除');
   if(page&&page===p)refresh(p)
 }
 function backTo(p){
   if(p.view==='profile'&&!p.from){
     panel=p.origin;selected=p.originKey;renderPanel();return
   }
   if(p.view==='picker'){p.picked.clear();p.reverse=null}
   show(p,p.view==='profile'?'who':p.from?'form':p.profileID?'profile':'archive')
 }
 function act(action,k){
   if(window.codexDispatch?.act?.(action,k))return true;
   const p=page;
   switch(action){
   case 'handoffDemo':demo();break;
   case 'filesRoom':archive(k);break;
   case 'handoffAllowManual':case 'handoffRevokeManual':setManualAccess(p,k,action==='handoffAllowManual');break;
   case 'fileEdit':
     if(p&&!p.busy){
       const prev=$('#panel').scrollTop;
       p.editing=k;put('#fileList',fileRows(p));$('#panel').scrollTop=prev;
       if(k)$('#fileLabel')?.focus()
     }
     break;
   case 'fileSaveLabel':case 'fileUnpin':label(p,k,action==='fileUnpin');break;
   case 'filesMore':if(p){p.limit+=pageSize;paint(p)}break;
   case 'workProfile':profile(k);break;
   case 'fileBack':if(p)backTo(p);break;
   case 'fileChoose':show(p,'who');break;
   case 'fileNew':{
     const choices=$('.newThreads');choices.hidden=!choices.hidden;break
   }
   case 'recipientHistory':p.profileID=k;show(p,'profile');break;
   case 'fileOpenWorker':if(!sim&&k===p.profileID)rpc('open',{target:k}).then(r=>{if(!r.ok)toast(r.error)});break;
   case 'pickRecipient':{
     const to=recipients(p).find(t=>t.id===k)||Object.keys(platforms).map(fresh).find(t=>targetTag(t)===k);
     if(to){p.to=to;p.error='';show(p,'form')}else toast('接手对话已变化，请重选。');
     break
   }
   case 'fileFetch':p.reverse=staff(p.index.profile(k));show(p,'picker');break;
   case 'fileMulti':show(p,'picker');break;
   case 'filePreview':toggle(p,k);break;
   case 'fileCollect':collect(p);break;
   case 'handoffStart':start(k);break;
   case 'handoffSummarize':summarize(p);break;
   case 'handoffSummaryRead':if(p)readSummary(p);break;
   case 'handoffSummaryUse':case 'handoffSummaryAppend':useSummary(p,action==='handoffSummaryAppend');break;
   case 'handoffSummaryDismiss':if(p&&!summaryPending(p)){p.summary=null;refreshSummary(p)}break;
   case 'handoffSummaryOpen':if(p&&!sim)window.act('open',p.from.id);break;
   case 'handoffReviewSummary':reviewSummary(k);break;
   case 'handoffPut':case 'handoffCopy':if(!p?.dispatching)submit(p,action==='handoffCopy');break;
   case 'handoffClaim':case 'handoffTicket':case 'handoffOpen':case 'handoffCancel':request(action,k);break;
   case 'handoffHide':hideSlip();break;
   default:return false
   }
   return true
 }
 function title(){
   return {picker:'选择材料',form:'交给同事',who:'选择接手对话',profile:'工作履历',archive:'项目档案室'}[page.view]
 }
 function body(){
   const p=page;
   switch(p.view){
    case 'form':return form(p);
    case 'who':return chooseBody(p);
    case 'profile':return back(p.from?'选择接手对话':'返回')+'<div id="fileList"></div>';
    case 'picker':return back(p.from?'交接单':p.reverse?'工作履历':'档案室')+
      '<div class="filePickHeader">'+(p.reverse?'<p>选给'+esc(p.reverse.name)+'的资料</p>':'')+
      searchField(p)+'<div id="filePicked"></div></div><div id="fileList"></div>';
    default:return archiveBody(p)
   }
 }
 function demo(){
   loungeOpen=false;StudioBrief.start();StudioBrief.resolve(true);delete sim.away;
   sim.handoffDemo=true;
   sim.book.parcels[0].sampleTitle='员工原画 · 三组造型';
   sim.book.parcels[0].sampleText='已整理好三组员工的原画，每组五人。蓝色组搭配机械耳机，绿色组戴猫耳，红色组抱着黑猫。';
   sim.book.parcels.push({key:'script/old',id:'script',turn:'old',studio:'play',source:'codex',at:Date.now()/1000-1800,
     read:true,assistants:0,sampleTitle:'入职动画 · 镜头草案',sampleText:'电梯门打开，新同事先探头，再抱着文件夹走向自己的工位。镜头停在新同事挥手的瞬间。'});
   sim.book.parcels.push({key:'p/small',id:'p',turn:'small',studio:'play',source:'cindy',at:Date.now()/1000-3600,
     read:true,assistants:0,sampleTitle:'角色配色 · 小窗测试',sampleText:'贴近夜景时，蓝制服轮廓要加一道浅色描边。'},
    {key:'script/first',id:'script',turn:'first',studio:'play',source:'codex',at:Date.now()/1000-87200,
     read:true,assistants:0,sampleTitle:'入职动画 · 第一版',sampleText:'最初设想让新同事在门口转一圈，招手后去工位。'});
   render();archive('play')
 }
 function sample(op,args){
   // No clipboard, network, filesystem or live ledger access in replays.
   const items=sim.fileReceipts??=[];
   if(op==='catalog')return {ok:true,items:args.keys.map(key=>{
     const d=sim.book.parcels.find(x=>x.key===key&&x.studio===args.studio);
     const row=sim.rows.find(x=>x.id+'/'+x.turn===key&&x.studio===args.studio);
     return {key,topic:d?.sampleTopic||row?.sampleTopic||({script:'新同事入职演出',p:'角色造型与配色',art:'员工原画',check:'工位布局验收'})[d?.id||row?.id]||'',
       title:d?.sampleTitle||row?.sampleTitle||(row?.id==='script'?'更换员工气泡':window.DeskStatus?.focusTitle?window.DeskStatus.focusTitle(row?.taskFocus):row?.taskFocus?.subject)||'',excerpt:d?.sampleText||'',
       filenames:d?.sampleFilenames??(d?.id==='art'?['员工原画.png']:[])}
   })};
   if(op==='label'){
     const doc=sim.book.parcels.find(d=>d.key===args.key&&d.studio===args.studio);
     if(doc)doc.archiveLabel=args.label;
     return {ok:!!doc}
   }
   if(op==='read'){
     const doc=sim.book.parcels.find(d=>d.studio===args.studio&&d.key===args.key);
     const text=doc?.sampleText||(doc?.key==='art/one'?'已整理好三组员工的原画，每组五人。':'');
     return text?{ok:true,text}:{ok:false,error:'交付原文不可用。'}
   }
   if(op==='list')return {ok:true,items:items.map(x=>({...x}))};
   if(op==='put'){
     const ticket='sample-'+(++seq),{studio,source,target,from}=args;
     items.unshift({ticket,studio,source,target,from,state:'pending',at:Date.now()/1000});return {ok:true,ticket}
   }
   const item=items.find(x=>x.ticket===args.ticket);
   if(item&&['cancel','claim'].includes(op))item.state=op==='cancel'?'cancelled':'claimed';
   return {ok:true}
 }
 return {door,entry,receive,act,sync,mount,title,body}
})();

