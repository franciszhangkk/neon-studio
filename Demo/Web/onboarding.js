'use strict';
// First-use coaching targets the running UI; practice owns an isolated replay ledger.
window.StudioOnboarding=(()=>{
 const keys=['welcome','connect','delivery','shop','expand','meeting','handoff','rest','tour'];
 const chapters=[
  {title:'开始使用',caption:'需要时查看，不必按顺序完成',ids:['connect','delivery']},
  {title:'空间与生活',caption:'按自己的需要安排空间',ids:['shop','expand','rest']},
  {title:'协作与交接',caption:'需要复核或换人时再用',ids:['meeting','handoff']}
 ];
 const order=chapters.flatMap(c=>c.ids);
 const lessons={
  connect:{name:'查看工作与开工',title:'让第一位员工来上班',text:'打开工作室后，已有 Agent 的本机任务会自动显示。在原应用继续工作，就能看到员工的进度。',tip:'已有 Agent 无需重新接入；高级协作可以以后按项目设置。',when:'第一次使用，或还没有看到员工',target:'#connection',route:'sources',label:'查看本机监控',image:'connect',help:'connect',duration:'约 30 秒',flow:[['查看读取状态','已有任务会自动出现'],['继续工作','在原应用的项目中开工'],['回来看进度','主员工和助手一起呈现']]},
  delivery:{name:'查收第一份成果',title:'把第一项任务，完整收好',text:'员工举手时先处理提问或审批；亮起金色「查收」后，读成果、继续追问，或完成并归档。',tip:'成功主任务每轮结算 10 积分；归档后员工才会下班。',when:'员工完成任务，出现「查收」时',target:'footer [data-do="crew"]',route:'crew',label:'找到待查收的员工',image:'delivery',help:'delivery',practice:true,duration:'约 30 秒',flow:[['看结果','点金色查收，读交付'],['决定下一步','需要修改就继续追问'],['完成并归档','以后从收件箱重看']]},
  shop:{name:'用积分添置',title:'楼下干活攒分，楼上慢慢添置',text:'打开商店预览喜欢的楼层和家具，确认后用积分购买。故事专属设施随剧情逐步解锁，不能直接购买。',tip:'这里用的是工作室积分，和 AI 账号余额分开。',when:'有 10 积分，想布置自己的空间时',target:'footer [data-do="shop"]',route:'floorShop',key:'garden',label:'打开商店',image:'shop',help:'shop',practice:true,duration:'约 20 秒',flow:[['完成任务','成功主任务每轮 +10 分'],['先看试摆','选择花木盆栽，不扣分'],['喜欢再买','确认后扣积分并摆放']]},
  expand:{name:'何时需要扩建',title:'同事坐满了，再添工位',text:'每个项目初始 4 席。满座后同事会去免费共享区，任务继续；想让大家坐回一起，再考虑扩建。',tip:'20 积分增加 4 席；已解锁的闲置工区可以免费展开。',when:'项目工位满了，希望同事留在同一间房时',target:'#project',route:'studios',label:'查看项目工位',image:'expand',help:'rooms',practice:true,duration:'约 30 秒',flow:[['看使用情况','项目门牌显示人数 / 席位'],['选择扩建','共享区仍可免费使用'],['核对再解锁','增加 4 席需要 20 积分']]},
  rest:{name:'下班与休息',title:'在喜欢的地方一起待着',text:'生活故事里的小澈、小满可以一起休息；真实工作员工需要先收好交付并空闲。用电梯换楼层，在「下班」里安排已有场所的活动。',tip:'先从免费庭院开始，其他楼层在建造条件满足后开放；新任务会把同事叫回来。',when:'想让生活伙伴休息，或工作员工已经空闲时',target:'#duplexViews [data-key="rest"]',route:'breakHub',label:'看看下班安排',image:'rest',help:'leisure',duration:'约 20 秒',flow:[['选择伙伴','生活伙伴可直接邀请'],['安排休息','点下班，选择已有活动'],['探索楼层','电梯切换不同的日常']]},
  meeting:{name:'会议室 · 一起想办法',title:'拿不准时，请同事一起想',text:'主员工组织讨论，其他同事补充判断，最后由主员工给出取舍。适合方案有分歧、需要另一种视角时。',tip:'助手分工自动显示。跨平台复核需授权项目并明确提出请求，可能使用受邀账号额度。',when:'例如：活动方案有了，想请同事检查遗漏',target:'#duplexMenu > summary',route:'meetings',label:'打开会议室',image:'meeting',help:'meeting',practice:true,duration:'约 40 秒',flow:[['主员工提问','“这份活动方案遗漏了什么？”'],['同事给意见','指出风险，补充另一种视角'],['主员工做取舍','写明采纳什么、为什么']],compare:[['助手分工','主员工带助手工作，自动在会议室呈现。'],['跨平台复核','启用项目后，告诉主员工「请用霓虹工作室复核」。']]},
  handoff:{name:'任务交接 · 换人继续',title:'方向定了，把下一步交出去',text:'把已选材料和下一步要求交给另一位员工，让他接着做。适合换人执行、换模型，或接续较长的任务。',tip:'只交接你选中的文字；不会自动继承完整对话，也不会自动停止原任务。',when:'例如：方案已复核，让另一位员工整理执行清单',target:'footer [data-do="mail"]',route:'mail',label:'从交付中开始交接',help:'handoff',practice:true,duration:'约 1 分钟',flow:[['找到成果，选接手人','从档案室交接到目标对话'],['写要求，核对材料','“整理执行清单，保持预算不变。”'],['选择开工方式','立即开工，或备单后复制领取指令']],compare:[['会议室：一起判断','原主员工继续负责，吸收同事意见。'],['任务交接：换人继续','另一位员工拿到明确任务与所选材料。']]}
 };
 const chapter=id=>chapters.find(c=>c.ids.includes(id));
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const root=document.createElement('section');root.id='studioOnboarding';root.hidden=true;root.setAttribute('aria-label','使用指南');
 root.innerHTML='<div id="onboardingSpotlight" aria-hidden="true"></div><div id="onboardingCoach" role="region" aria-labelledby="onboardingTitle" tabindex="-1"></div><div id="onboardingHome" role="dialog" aria-modal="true" aria-labelledby="learningTitle" tabindex="-1" hidden></div>';
 const hint=document.createElement('section');hint.id='onboardingHint';hint.hidden=true;hint.setAttribute('aria-label','起步便笺');
 document.body.append(root,hint);
 const card=root.querySelector('#onboardingCoach'),spot=root.querySelector('#onboardingSpotlight'),home=root.querySelector('#onboardingHome');
 const imageViewer=document.createElement('dialog');imageViewer.id='onboardImage';
 imageViewer.innerHTML='<button type="button" data-onboard-image-close aria-label="收起示范截图">×</button><img alt="带编号的真实界面示范截图"><p>示范画面 · 模拟数据 · 按 Esc 返回当前引导</p>';root.append(imageViewer);
 imageViewer.addEventListener('cancel',e=>{e.preventDefault();imageViewer.close()});
 let seen=new Set(),completed=new Set(),lastLesson='',loaded=false,active=null,demo=null,dispatching=false,syncing=false,queued=false,manualPending='',opener=null,priorView='',paintKey='',blocked=[],inlineContext=null;
 let firstRoute='',startNoteManual=false,hintKey='';
 const native=()=>window.webkit?.messageHandlers?.office;
 const currentSim=()=>typeof sim==='undefined'?null:sim;
 const storyOpen=()=>!!(window.StoryCampaign?.isActive?.()??window.StoryCampaign?.isOpen?.());
 const visible=el=>!!el&&!el.hidden&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden';
 const urgent=()=>live.rows?.some(p=>p.state==='waiting')||live.discussionStatus?.confirmations?.length;
 function merge(){
   for(const k of live.prefs?.onboarding?.seen||[])if(keys.includes(k))seen.add(k);
   if(live.book?.story?.welcome)seen.add('welcome');
   if(!loaded){loaded=true;if(!native())try{for(const k of JSON.parse(localStorage.getItem('neon.onboarding.v1')||'[]'))if(keys.includes(k))seen.add(k)}catch{}}
 }
 function mark(k){
   if(!keys.includes(k)||seen.has(k))return;
   seen.add(k);
   if(native())native().postMessage({action:'onboardingSeen',value:k});
   else try{localStorage.setItem('neon.onboarding.v1',JSON.stringify([...seen]))}catch{}
 }
 function invoke(action,key=''){
   const before=dispatching;dispatching=true;
   try{window.act(action,key)}finally{dispatching=before}
 }
 function hideHint(){hint.hidden=true}
 function startNoteWanted(){
   if(startNoteManual)return true;
   const story=live.book?.story||{},route=firstRoute||story.route;
   return ['work','wander'].includes(route)&&!seen.has('tour')&&!story.chapter&&!(story.completed>0)
 }
 function startSummary(){
   const online=(live.online||[]).filter(id=>!live.disabledSources?.includes(id));
   const working=(live.rows||[]).some(p=>!p.parent&&p.state==='working');
   const unread=(live.book?.parcels||[]).some(p=>!p.read);
   if(working)return '员工已经在工作。需要回答或查收时，工作室会显示实际进度；现在也可以先读一段故事。';
   if(unread)return '已有成果可以查收。确认完成后归档；休息时也可以直接开始故事。';
   return online.length?'已检测到 '+online.length+' 个工作应用。回到原应用继续工作，员工会自动出现。':'还没有检测到本机任务记录。可查看常用平台的读取状态，或直接从生活故事开始。'
 }
 function startNoteMarkup(inPanel=false){
   const story=live.book?.story||{},begun=!!story.chapter||story.completed>0;
   if(inPanel)return '<div class="onboardHintTop"><span>连接进度</span><button type="button" data-start-note="dismiss" aria-label="收起连接提示">×</button></div><p>'+esc(startSummary())+'</p><div class="startNoteActions"><button type="button" data-start-note="work">回工作室</button><button type="button" data-start-note="story">'+(begun?'继续故事':'打开故事')+'</button></div>';
   const credits=story.starterCredits===20?'20 启动金币已到账，可以留给喜欢的小物。':'基础庭院与音乐已经可用。';
   return '<div class="onboardHintTop"><span>起步便笺 · 随时可以收起</span><button type="button" data-start-note="dismiss" aria-label="收起起步便笺">×</button></div>'+    '<h2>'+(begun?'接着自己的节奏来':'接下来，给这里一点自己的日常')+'</h2><p>'+esc(startSummary())+'</p>'+    '<p class="startNoteKinds"><b>故事 · 6 幕入门</b>解锁猫屋/咖啡、烧烤、望远镜奇遇与足汤合影。<br><b>心愿与奇遇</b>楼下攒分买其余楼层，摆家具挖 5 层隐藏奇遇。</p>'+    '<small>'+credits+'6 幕故事不扣积分，也不要求先完成工作。</small><div class="startNoteActions">'+    '<button type="button" class="startNotePrimary" data-start-note="story">'+(begun?'继续故事':'打开故事')+'</button>'+    '<button type="button" data-start-note="'+(inPanel?'work':'connect')+'">'+(inPanel?'回工作室':'本机连接')+'</button>'+    '<button type="button" data-start-note="rest">逛逛庭院</button></div>'
 }
 function startNoteAction(action){
   if(action==='dismiss'){startNoteManual=false;mark('tour');hideHint();document.querySelector('[data-onboarding-start]')?.remove();return}
   if(action==='story'){startNoteManual=false;hideHint();window.StoryCampaign?.open?.();return}
   if(action==='connect'){invoke('sources');schedule();return}
   if(action==='work'||action==='rest'){invoke('close');if(action==='rest')invoke('duplexView','rest');schedule()}
 }
 function restoreStartNote(){
   close(false);window.StudioGuide?.close();window.StoryCampaign?.close?.();
   if(currentSim())invoke('replay');
   invoke('close');startNoteManual=true;sync()
 }
 function connectionStartNote(host){
   if(!startNoteWanted())return false;
   let card=host.querySelector('[data-onboarding-start]');
   if(!card){card=document.createElement('section');card.className='connectionStartNote';card.dataset.onboardingStart='connection';
     card.addEventListener('click',e=>{const b=e.target.closest('[data-start-note]');if(b)startNoteAction(b.dataset.startNote)});
     const anchor=host.querySelector('.panelTitle');if(anchor)anchor.after(card);else host.prepend(card)
   }
   const html=startNoteMarkup(true);if(card.innerHTML!==html)card.innerHTML=html;
   return true
 }
 function showStartNote(){
   if(!startNoteWanted()){hideHint();return}
   const html=startNoteMarkup();if(hintKey!==html){hintKey=html;hint.innerHTML=html}
   hint.hidden=false
 }
 hint.addEventListener('click',e=>{const b=e.target.closest('[data-start-note]');if(b)startNoteAction(b.dataset.startNote)});

 function recommend(){
   if(!live.online?.length&&!live.rows?.length)return 'connect';
   if(deliveries.length)return 'delivery';
   if(plan.meetings.length&&!seen.has('meeting'))return 'meeting';
   if(live.book.credits>=10&&!seen.has('shop'))return 'shop';
   return order.find(id=>!seen.has(id))||'connect'
 }
 function lockHome(lock){
   if(lock&&!blocked.length){
     blocked=[...document.body.children].filter(el=>el!==root&&!['SCRIPT','STYLE'].includes(el.tagName)).map(el=>[el,el.inert]);
     blocked.forEach(([el])=>{el.inert=true})
   }else if(!lock){blocked.forEach(([el,value])=>{el.inert=value});blocked=[]}
 }
 function welcomeMarkup(){
   return '<div class="welcomeHeading"><span>霓虹工作室</span><button type="button" data-onboard-close aria-label="关闭欢迎">×</button></div><h1 id="learningTitle">这里陪你做事，<br>也陪你歇一会儿。</h1><p>连接常用的工作应用，可以看到员工的工作进度；也可以先在庭院逛逛。</p><div class="welcomeActions"><button type="button" class="onboardPrimary" data-welcome="work">连接工作应用</button><button type="button" data-welcome="wander">先逛逛</button></div><small>基础环境已经可用。音乐由你决定何时播放。</small>';
 }
 function preference(choice){
   firstRoute=choice;
   if(window.StoryCampaign?.preference)window.StoryCampaign.preference(choice);
   else if(native())native().postMessage({action:'storyAction',value:JSON.stringify({op:'preference',choice})});
 }
 function start(id){
   if(typeof ready==='undefined'||!ready&&native()){manualPending=id==='welcome'?'welcome':lessons[id]?id:'home';return}
   merge();window.StoryCampaign?.close?.();window.StudioGuide?.close();window.chatPictures?.close();close(false);
   opener=document.activeElement;
   active={id:lessons[id]?id:lastLesson||recommend(),mode:id==='welcome'?'welcome':lessons[id]?'tour':'home',opened:false,existingUrgent:!!urgent()};
   hideHint();paintKey='';root.hidden=false;draw();(['home','welcome'].includes(active.mode)?home:card).focus({preventScroll:true})
 }
 function showHome(id=active?.id||recommend()){
   close(false);start();active.id=lessons[id]?id:recommend();paintKey='';draw();home.focus({preventScroll:true})
 }
 function close(record=true){
   if(!active)return;
   if(imageViewer.open)imageViewer.close();
   if(record){mark('welcome');if(active.mode==='welcome')preference('close')}
   lastLesson=active.id;
   const owned=demo;demo=null;active=null;root.hidden=true;spot.hidden=true;paintKey='';lockHome(false);
   document.body.classList.remove('onboardingPractice','onboardingTour');
   if(owned&&currentSim()===owned)invoke('replay');
   if(owned&&priorView)invoke('duplexView',priorView);
   priorView='';
   const returnTo=opener?.isConnected&&opener.tagName!=='BODY'&&visible(opener)?opener:document.querySelector('#duplexMenu > summary');
   returnTo?.focus({preventScroll:true});
 }
 function next(){
   if(!active||active.mode!=='tour')return;
   mark('welcome');mark(active.id);completed.add(active.id);
   showHome(active.id)
 }
 function openPlace(id,context){
   const l=lessons[id];if(!l)return;
   if(currentSim())invoke('replay');
   invoke('close');
   if(id==='expand'&&context?.room)invoke('studio',context.room);
   else if(id==='delivery'&&deliveries.length)invoke('delivery',deliveries[0].key);
   else if(id==='handoff'&&live.book.parcels.length)invoke('filesRoom',live.book.parcels[0].studio);
   else if(id==='handoff'&&people.some(p=>!p.parent&&p.state==='working'))invoke('person',people.find(p=>!p.parent&&p.state==='working').key);
   else invoke(l.route,l.key||'');
 }
 function openFromTour(){
   if(!active||active.mode!=='tour')return;
   const id=active.id;mark('welcome');openPlace(id);
   active.opened=true;paintKey='';draw();card.focus({preventScroll:true})
 }
 function practice(id){
   if(!['shop','expand','meeting','delivery','handoff'].includes(id)||typeof ready==='undefined'||!ready&&native())return;
   window.StoryCampaign?.close?.();window.StudioGuide?.close();window.chatPictures?.close();close(false);
   mark('welcome');hideHint();opener=document.activeElement;priorView=window.Duplex?.mode||'both';
   if(currentSim())invoke('replay');
   invoke('close');
   if(id==='shop'){
     invoke('duplexDemo');sim.book.credits=10;sim.book.parcels=[];sim.rows=[];render();
     invoke('floorShop','garden');invoke('floorPick','garden/1');
   }else if(id==='expand'){
     invoke('deskDemo');invoke('studio','play');
   }else if(id==='meeting'){
     invoke('discussionDemo','gemini');clearTimeout(replayTimer);
     sim.discussionLines=[
       '活动方案已经整理好了，预算保持不变。请帮我检查执行时还有哪些遗漏。',
       '建议补充每个时间节点的负责人，并为室外环节准备雨天方案。',
       '这两点很有帮助。预算不增加，雨天方案怎样安排更合适？',
       '可以把室外环节平移到现有室内空间，提前确定切换时间，不必新增采购。',
       '采纳负责人清单和雨天预案，保持预算不变。下一步整理活动当天的执行清单。'
     ];
     sim.names.play='活动筹备';sim.rows[0].discussion.topic='活动方案还遗漏了什么？';
     sim.rows[0].discussion.messages[0].text=sim.discussionLines[0];
     sim.rows[0].step='请同事复核活动方案';render();
   }else if(id==='handoff'){
     invoke('handoffDemo');
     sim.book.parcels[0].sampleTitle='活动方案 · 复核后的版本';
     sim.book.parcels[0].sampleText='活动方案已完成复核。沿用已确认的预算，补充活动当天的分工、时间节点与检查清单。';
     sim.handoffNote='请把已复核的活动方案整理成执行清单，写清负责人和时间节点，保持预算不变。';
     sim.names.play='活动筹备';
     sim.rows=sim.rows.filter(row=>row.studio==='play'&&['art','script'].includes(row.id));
     for(const row of sim.rows){row.state='done';row.step=row.id==='art'?'活动方案复核完成':'等候下一项任务';row.sampleTopic=row.id==='script'?'执行清单整理':'活动筹备';row.sampleTitle=row.id==='art'?'活动方案已复核':'执行清单整理';delete row.taskFocus}
     sim.book.parcels=sim.book.parcels.filter(doc=>doc.id==='art'||doc.key==='script/old');
     for(const doc of sim.book.parcels){doc.read=true;doc.sampleFilenames=[];doc.sampleTopic=doc.id==='script'?'执行清单整理':'活动筹备';if(doc.id==='script'){doc.sampleTitle='活动执行清单 · 上一版';doc.sampleText='已整理场地、人员和时间安排，下一版补充负责人和雨天预案。'}}
     sim.onboardingHandoff=true;sim.handoffStep=0;invoke('close');render();invoke('filesRoom','play');

   }else{
     invoke('replay');while(sim.n<4){invoke('next');clearTimeout(replayTimer)}invoke('delivery','lead/lead');
   }
   demo=currentSim();active={id,mode:'practice',opened:false,existingUrgent:!!urgent()};document.body.classList.add('onboardingPractice');
   root.hidden=false;paintKey='';draw();card.focus({preventScroll:true});
 }
 function practiceState(){
   if(!demo||currentSim()!==demo)return null;
   const id=active.id;
   if(id==='shop'){
     const done=!!Furniture.layout(demo.book,'garden')[1];
     return {stage:done?1:0,done,target:done?'#panel .placeScene':'#panel [data-do="floorBuy"][data-key="garden/1"]',title:done?'盆栽已摆上，模拟余额变成 0':'亲手买下第一份盆栽',text:done?'你刚才用 10 模拟积分完成了购买。真实积分和庭院都保持原样。':'右侧是实际商店。先看试摆效果，再点高亮的「买下并摆放」。',tip:'真实使用时，攒够标价积分再买；试摆本身不扣分。'}
   }
   if(id==='expand'){
     const done=deskCapacity(demo.book,'play')>=8,quote=panel==='quote';
     return {stage:done?2:quote?1:0,done,target:done?'#project':quote?'#panel [data-do="confirmDesks"]':'#panel [data-do="quote"]',title:done?'从 4 席扩到 8 席':quote?'核对席位与积分，再确认':'6 位同事，4 个专属工位',text:done?'共享区的同事现在可以搬回项目工位了。这次只花了模拟积分。':quote?'这一页写明增加 4 席、消耗 20 模拟积分。点「确认解锁」看看结果。':'另外两位在免费共享区工作。点「解锁第 2 区」，看看扩建需要什么。',tip:done?'以后可以免费收起或展开已解锁的工区。':'工位满不会卡住任务，不想扩建可以一直用共享区。'}
   }
   if(id==='delivery'){
     const done=demo.book.parcels.some(p=>p.key==='lead/lead'&&p.read);
     return {stage:done?1:0,done,target:done?'footer [data-do="mail"]':'#panel [data-do="archive"]',title:done?'交付已进收件箱':'读完结果，试着完成并归档',text:done?'以后在收件箱重看这份成果；员工现在可以下班了。':'点击高亮的「完成并归档」。只是关闭详情不会归档，也不会让员工下班。',tip:'这份结果是示范内容，不会操作真实任务。'}
   }
   if(id==='handoff'){
     const receipt=demo.fileReceipts?.[0],done=receipt?.state==='claimed';
     const stage=done?8:receipt?(panel==='handoff'?7:6):demo.handoffStep||0;
     const states=[
       ['#panel [data-do="handoffStart"][data-key="'+demo.book.parcels[0].key+'"]','先找到要交出去的成果','这里是项目档案室。找到「活动方案 · 复核后的版本」，点旁边的「交接」。','真实入口：收件箱 → 项目档案室 → 交接；正在工作的主员工也有「交给同事」。'],
       ['#fileTo','先确认交给谁继续','点「请选择接手人」，看看有哪些同事可以接着做。','看对话主题与最近工作，不只看员工名字。'],
       ['#panel [data-do="pickRecipient"][data-key="script"]','选择整理执行清单的同事','点高亮的「执行清单整理」对话，把这份方案交给他。','真实使用也可以新建对话；对方正忙时，先备单，避免打断。'],
       ['#fileNote','先写清楚，下一位要做什么','这里已准备好示例：把复核后的活动方案整理成执行清单，保持预算不变。你也可以改写。','交接要带着明确的下一步和完成标准。'],
       ['#fileText','检查带给接手人的材料','这里是随附资料。读一遍，可以删掉无关文字，再交给同事。','接手人只会拿到这些材料，不会自动继承整段对话。'],
       ['#panel [data-do="handoffPut"]','准备好了，模拟投递一次','接手人、下一步和材料都已核对。点击「模拟投递」，把交接单放到对方桌上。','真实使用可选立即开工或备单；立即开工还需要确认。'],
       ['#handoffSlip [data-do="filesRoom"]','已送到桌上，接着看回执','点「查看回执」，确认这份交接单当前是什么状态。','待领取表示交接已备好，接手人还没有读取。'],
       ['#panel [data-do="handoffClaim"]','让接手人领取这份任务','点「模拟领取」，看看回执从待领取变成已领取。','实际备单后，在目标对话粘贴领取指令。待领取的单据可以撤回。'],
       ['#panel .fileReceipts, #panel','交接已领取，下一步有了着落','你完成了“找到成果 → 选接手人 → 写要求 → 核对材料 → 投递 → 查回执”。','已领取不等于已经开工，仍要查看目标对话；原任务不会自动停止。']
     ][stage];
     return {stage,done,target:states[0],title:states[1],text:states[2],tip:states[3],advance:stage===3||stage===4}
   }
   const done=demo.n>=4;
   return {stage:demo.n,done,target:done?'#panel .messages, #panel':'#panel [data-do="next"]',title:done?'最终决定仍由主员工做':'旁听一轮「提问 → 意见 → 取舍」',text:done?'同事给建议，主员工结合任务决定采纳什么。真实跨平台讨论需要先启用项目。':'点右侧「下一句」，看主员工怎样提问、同事怎样复核。这里不会向任何模型发问。',tip:'旁听助手分工无需开通跨平台邀请。真实邀请可能消耗账号额度。'}
 }
 function homeMarkup(){
   const l=lessons[active.id],c=chapter(active.id),ci=chapters.indexOf(c),advanced=ci===2;
   const finished=completed.has(active.id);
   const nav=chapters.map((group,i)=>`<section><h3><span>${String(i+1).padStart(2,'0')}</span>${esc(group.title)}</h3>${group.ids.map(id=>`<button type="button" data-onboard-lesson="${id}" ${id===active.id?'aria-current="step"':''}><span class="learningDot">${seen.has(id)?'✓':String(group.ids.indexOf(id)+1)}</span><span>${esc(lessons[id].name)}</span><span class="learningNavArrow">›</span></button>`).join('')}</section>`).join('');
   const flow=`<ol class="learningFlow">${l.flow.map((x,i)=>`<li><span>${String(i+1).padStart(2,'0')}</span><strong>${esc(x[0])}</strong><p>${esc(x[1])}</p></li>`).join('')}</ol>`;
   return `<header class="learningTop"><div class="learningBrand"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19V5h4l8 14h4V5M4 19h4V5m8 14V5h4"/></svg><span>霓虹工作室 <i>/</i> 使用指南</span></div><button type="button" data-onboard-close aria-label="关闭使用指南">×</button></header>
   <div class="learningLayout"><nav class="learningNav" aria-label="功能分类"><p class="learningNavIntro">随时查阅，不必依次完成</p>${nav}<button type="button" class="learningHelp" data-onboard-help="start">查找全部功能 <span>↗</span></button><button type="button" class="learningHelp" data-onboard-start-note>重新查看起步便笺 <span>↗</span></button><button type="button" class="learningHelp" data-onboard-story>生活故事与当前进度 <span>↗</span></button></nav>
   <div class="learningMain"><div class="learningScroll"><div class="learningEyebrow"><span>${esc(c.title)}</span><span>${esc(l.duration)}${seen.has(active.id)?' · 已了解':''}</span></div><h1 id="learningTitle">${esc(l.title)}</h1><p class="learningLead">${esc(l.text)}</p>
   <div class="learningWhen"><span>${advanced?'一个使用场景':'什么时候用'}</span><p>${esc(l.when)}</p></div>
   ${advanced?`<div class="learningAdvanced"><div class="learningScenario"><span>${active.id==='meeting'?'一起判断':'换人继续'}</span><strong>${active.id==='meeting'?'一份活动方案，听一听第二种判断':'把讨论结论，变成下一位的起点'}</strong></div>${flow}<div class="learningCompare">${l.compare.map(x=>`<div><strong>${esc(x[0])}</strong><p>${esc(x[1])}</p></div>`).join('')}</div></div>`:
   `<button type="button" class="learningPreview" data-onboard-image="${active.id}" aria-label="放大${esc(l.name)}示范截图"><img src="guide-${l.image}.png" alt="${esc(l.name)}的标注操作截图"><span>查看操作截图 ↗</span></button>${flow}`}
   ${active.id==='meeting'?'<div class="learningSetup"><strong>在自己的项目里用起来</strong><p>① 会议室 → 自动邀请，安装项目连接器　② 保存参与范围　③ 保持工作室运行，主会话被识别后，在下一轮说「请用霓虹工作室复核」。</p><small>已有任务监控无需这些设置；高级协作才需要项目授权。新识别的会话先建立基线。</small></div>':''}
   <p class="learningFootnote">${esc(l.tip)}</p></div>
   ${finished?`<div class="learningContinue"><span>✓ ${l.practice?'练习已完成':'已了解此项'}</span><button type="button" data-onboard-close>回到工作室 →</button></div>`:''}
   <footer class="learningActions"><div><button type="button" class="onboardPrimary" ${l.practice?`data-onboard-practice="${active.id}"`:`data-onboard-begin="${active.id}"`}>${l.practice?({delivery:'模拟查收成果',shop:'试买一份盆栽',expand:'试着扩建一次',meeting:'旁听一场示范',handoff:'试一次任务交接'})[active.id]:'带我找到入口'} <span>→</span></button><small>${l.practice?'使用示例任务，可随时退出':'在你的工作室中高亮位置'}</small></div><button type="button" class="learningSecondary" ${l.practice?`data-onboard-begin="${active.id}"`:`data-onboard-help="${l.help}"`}>${l.practice?'找到实际入口':'阅读详细说明'}</button>${advanced?`<button type="button" class="learningTextAction" data-onboard-help="${l.help}">完整说明 ↗</button>`:''}</footer></div></div>`
 }
 function tourState(){
   if(!active?.opened)return null;
   const id=active.id;
   if(id==='connect')return {text:panel==='sourceDetail'?'这里显示本机任务的读取状态。已有 Agent 无需重新接入；回到原应用继续工作，主员工和助手会自动出现。':'选择你使用的 AI 平台，查看本机任务读取状态。打开工作室后会自动监控已有任务。',target:'#panel .panelTitle'};
   if(id==='meeting'){
     if(['sources','sourceDetail','sourceAdd'].includes(panel))return {text:'需要跨平台讨论时，在平台详情展开「高级操作」，检查讨论模型或插件。完成后回到会议室的「自动邀请」，为你的项目开启协作。',target:'#panel .panelTitle'};
     if(panel==='invites')return {text:'选择项目，安装高级连接器并保存协作范围。保持工作室运行，主会话被识别后，在下一轮明确要求用工作室复核。',tip:'先明确安装高级连接器，再选择本项目参与范围并保存授权；基础监控不需要这两步。',target:'#panel [data-do="installProjectConnector"]'};
     return {text:'「会议动态」用来旁听分工和讨论。要让其他平台参与复核，点「自动邀请」，继续设置项目范围。',target:'#panel [data-do="invites"]'};
   }
   if(id==='handoff'){
     if(!live.book.parcels.length&&!people.some(p=>!p.parent&&p.state==='working'))return {text:'现在还没有任务或交付可交接。先连接 AI 并完成一项任务，归档后从「收件箱 → 项目档案室 → 交接」开始。',tip:'想先弄懂流程，可以点下面「先用示例练习」，完整走一遍选人、投递和领取。',target:'#panel .panelTitle',empty:true};
     return {text:panel==='mail'?'点「项目档案室」，找到要交接的成果，再点它旁边的「交接」。':'选一份交付，点「交接」；正在工作的主员工也有「交给同事」。核对接手对话、下一步与材料后，再选择开工方式。',target:panel==='mail'?'#panel [data-do="filesRoom"]':document.querySelector('#panel [data-do="handoffStart"]')?'#panel [data-do="handoffStart"]':'#panel .panelTitle'};
   }
   return null
 }
 function draw(){
   if(!active)return;
   const l=lessons[active.id],p=active.mode==='practice'?practiceState():null,isHome=['home','welcome'].includes(active.mode);
   if(active.mode==='practice'&&!p){close(false);return}
   const t=active.mode==='tour'?tourState():null;
   const key=[active.id,active.mode,active.opened,p?.stage,active.mode==='tour'?panel:'',t?.empty,completed.has(active.id)].join('/');
   root.dataset.step=active.id;root.dataset.mode=active.mode;root.dataset.done=String(!!p?.done);
   home.hidden=!isHome;card.hidden=isHome;lockHome(isHome);
   document.body.classList.toggle('onboardingTour',active.mode==='tour'&&active.opened&&!!panel);
   if(isHome){spot.hidden=true;if(key!==paintKey){paintKey=key;home.innerHTML=active.mode==='welcome'?welcomeMarkup():homeMarkup()}return}
   const c=chapter(active.id),i=c.ids.indexOf(active.id);
   if(key!==paintKey){
     paintKey=key;
     card.innerHTML=`<div class="onboardHeading"><button type="button" data-onboard-home aria-label="返回学习路线">← ${p?'退出练习':'学习路线'}</button><span>${p?'模拟练习':c.title+' · '+(i+1)+' / '+c.ids.length}</span><button type="button" data-onboard-close aria-label="关闭使用指南">×</button></div>`+
       `<div class="onboardProgress" aria-hidden="true">${(p?Array.from({length:active.id==='handoff'?9:active.id==='meeting'?5:active.id==='expand'?3:2}):c.ids).map((_,n)=>`<i class="${n<=(p?p.stage:i)?'filled':''}"></i>`).join('')}</div>`+
       `<h2 id="onboardingTitle">${esc(p?.title||l.title)}</h2><p>${esc(p?.text||t?.text||l.text)}</p>`+
       `<small class="onboardTip">${esc(p?.tip||t?.tip||l.tip)}</small>`+
       (active.opened&&!p?'<div class="onboardLocated">入口已打开，可以继续操作</div>':'')+
       `<div class="onboardActions">${p?(p.done?'<button type="button" class="onboardPrimary" data-onboard-finish>完成练习，回到路线 →</button>':p.advance?'<button type="button" class="onboardPrimary" data-onboard-advance>核对好了，继续 →</button>':'<span class="onboardInstruction"><i></i> 点击高亮位置，试着操作一次</span>'):
         (!active.opened?`<button type="button" class="onboardPrimary" data-onboard-open>${esc(l.label)} →</button>`:'')+(t?.empty?'<button type="button" data-onboard-begin="connect">先连接并开工 →</button>':'')+`<button type="button" data-onboard-next>已了解，回到指南</button>`}</div>`+
       (!p?`<div class="onboardBottom">${l.image?`<button type="button" data-onboard-image="${active.id}">查看截图 ↗</button>`:`<button type="button" data-onboard-help="${l.help}">详细说明 ↗</button>`}${l.practice?`<button type="button" data-onboard-practice="${active.id}">先用示例练习</button>`:''}</div>`:'');
   }
   if(p||t)target(p)?.scrollIntoView({block:'nearest',inline:'nearest'});
   position(p);
 }
 function target(p){
   if(!active||['home','welcome'].includes(active.mode))return null;
   let selector=p?.target||tourState()?.target||(active.opened?'#panel .panelTitle':lessons[active.id].target);
   if(!p&&active.opened&&!visible(document.querySelector('#panel'))){
     selector=active.id==='meeting'&&document.querySelector('#duplexMenu').open?'#zones [data-do="meetings"]':active.id==='rest'?'#floorTools [data-do="breakHub"]':lessons[active.id].target;
   }
   return [...document.querySelectorAll(selector)].find(visible)
 }
 function position(p=active?.mode==='practice'?practiceState():null){
   if(!active||['home','welcome'].includes(active.mode))return;
   const el=target(p),box=el?.getBoundingClientRect();
   const split=active.mode==='practice'||document.body.classList.contains('onboardingTour');
   const width=Math.min(split&&innerWidth<=760?235:320,innerWidth-24);card.style.width=width+'px';
   card.style.maxHeight=Math.max(180,innerHeight-34)+'px';
   const panelBox=visible(document.querySelector('#panel'))?document.querySelector('#panel').getBoundingClientRect():null;
   let left=box&&box.left>innerWidth*.55?Math.max(14,box.left-width-22):Math.min(innerWidth-width-14,(box?.left||20));
   if(split)left=14;
   else if(active.opened&&panelBox)left=Math.max(14,panelBox.left-width-20);
   const height=Math.min(card.scrollHeight,innerHeight-34);
   let top=box&&box.bottom<innerHeight*.4?box.bottom+18:box&&box.top>innerHeight*.6?box.top-height-18:Math.max(70,(innerHeight-height)/2);
   if(split)top=innerHeight-height-84;
   card.style.left=Math.max(12,Math.min(left,innerWidth-width-12))+'px';card.style.top=Math.max(14,Math.min(top,innerHeight-height-14))+'px';
   spot.hidden=!box;
   if(box)Object.assign(spot.style,{left:Math.max(2,box.left-5)+'px',top:Math.max(2,box.top-5)+'px',width:Math.min(innerWidth-4,box.width+10)+'px',height:box.height+10+'px'});
 }
 // Advice is attached to the page the user chose, never queued as global lessons.
 function inlineHint(){
   const host=document.querySelector('#panel');
   if(!host||currentSim()||active||storyOpen())return;
   if(['sources','sourceDetail','sourceAdd'].includes(panel)&&connectionStartNote(host))return;
   let id='',text='';
   if(panel==='letter'&&host.querySelector('[data-do="archive"]')){id='delivery';text='需要修改可以继续追问；确认完成后归档，以后可从历史记录中查看。'}
   else if(['sources','sourceDetail','sourceAdd'].includes(panel)){id='connect';text='已有 Agent 的任务会自动显示，可以先查看读取状态，也可以直接去庭院休息。'}
   else if(panel==='shop'){id='shop';text='先预览，确认购买才扣积分。标明“故事解锁”的专属设施需完成对应主线，其余内容靠交付攒分购买。'}
   else if(['studio','quote'].includes(panel)&&host.querySelector('[data-do="quote"],[data-do="confirmDesks"]')){id='expand';text='专属座位满了仍可使用免费共享工位，任务继续；扩建按需要选择。'}
   else if(['conferenceList','invites'].includes(panel)){id='meeting';text='旁听助手分工与启用跨平台复核是两回事。邀请资格和项目范围仍由你设置，剧情不会代为开启。'}
   else if(panel==='breakHub'){id='rest';text='生活伙伴可以直接邀请；真实员工需收好交付并空闲。未拥有的场所可通过故事或商店取得。'}
   const key=id+'/'+panel+'/'+(id==='delivery'?(typeof selected==='string'?selected:''):'');
   if(!id){inlineContext=null;return}
   if(seen.has(id)&&inlineContext!==key)return;
   if(host.querySelector('[data-onboarding-inline]'))return;
   const note=document.createElement('p');note.className='onboardingInline';note.dataset.onboardingInline=id;note.textContent=text;
   const anchor=host.querySelector('.panelTitle');
   if(anchor)anchor.after(note);else host.prepend(note);
   inlineContext=key;mark(id)
 }
 function sync(){
   if(syncing||dispatching||typeof ready==='undefined'||!ready&&native())return;
   syncing=true;
   try{
     merge();
     if(manualPending){const id=manualPending;manualPending='';start(id);return}
     if(storyOpen()){startNoteManual=false;if(active?.mode==='welcome')close(false);hideHint();return}
     if(urgent()&&!active?.existingUrgent){if(active)close(false);hideHint();return}
     if(active){
       if(window.StudioGuide?.isOpen||document.body.classList.contains('quickRequest'))close(false);else draw();
       hideHint();return
     }
     inlineHint();
     if(!panel)inlineContext=null;
     if(currentSim()||panel||loungeOpen||window.StudioGuide?.isOpen||window.SocialLife?.open||window.StudioGallery?.open||document.body.classList.contains('quickRequest')){hideHint();return}
     if(!seen.has('welcome')){start('welcome');return}
     showStartNote();
   }finally{syncing=false}
 }
 function schedule(){if(!queued){queued=true;requestAnimationFrame(()=>{queued=false;sync()})}}
 function handle(action,key=''){
   if(dispatching)return false;
   if(action==='onboarding'){if(key==='start-note')restoreStartNote();else start(key||undefined);return true}
   if(action==='onboardPractice'){practice(key);return true}
   if(!demo)return false;
   if(action==='guide'||action==='reviewLive'||action==='replay'){close(false);return action==='replay'}
   if(currentSim()!==demo){close(false);return false}
   const stage=active.id==='handoff'?practiceState().stage:-1;
   const handoffAction=[['handoffStart',demo.book.parcels[0]?.key],['fileChoose',''],['pickRecipient','script'],null,null,['handoffPut',''],['filesRoom','play'],['handoffClaim',demo.fileReceipts?.[0]?.ticket]][stage];
   const allowed=active.id==='handoff'?!!handoffAction&&action===handoffAction[0]&&key===handoffAction[1]:active.id==='shop'?action==='floorBuy'&&key==='garden/1':active.id==='expand'?(action==='quote'&&key==='play'||action==='confirmDesks'&&key==='play/4'):active.id==='meeting'?action==='next':action==='archive'&&key==='lead/lead';
   if(!allowed)return true;
   if(active.id==='handoff'&&stage<3)demo.handoffStep++;
   schedule();return false
 }
 root.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.hasAttribute('data-onboard-image-close')){imageViewer.close();return}
   if(b.dataset.welcome){const choice=b.dataset.welcome;mark('welcome');close(false);preference(choice);invoke(choice==='work'?'sources':'duplexView',choice==='work'?'':'rest');return}
   if(b.hasAttribute('data-onboard-start-note')){restoreStartNote();return}
   if(b.hasAttribute('data-onboard-story')){close();window.StoryCampaign?.open?.();return}
   if(b.hasAttribute('data-onboard-close')){close();return}
   if(b.hasAttribute('data-onboard-home')){showHome();return}
   if(b.hasAttribute('data-onboard-finish')){mark(active.id);completed.add(active.id);showHome();return}
   if(b.hasAttribute('data-onboard-advance')){demo.handoffStep++;paintKey='';draw();return}
   if(b.dataset.onboardLesson){active.id=b.dataset.onboardLesson;paintKey='';draw();return}
   if(b.dataset.onboardBegin){mark('welcome');start(b.dataset.onboardBegin);return}
   if(b.dataset.onboardHelp){close();window.StudioGuide?.open(b.dataset.onboardHelp);return}
   if(b.hasAttribute('data-onboard-next'))next();
   else if(b.hasAttribute('data-onboard-open'))openFromTour();
   else if(b.dataset.onboardPractice)practice(b.dataset.onboardPractice);
   else if(b.dataset.onboardImage){imageViewer.querySelector('img').src='guide-'+lessons[b.dataset.onboardImage].image+'.png';imageViewer.showModal()}
 });
 document.addEventListener('click',e=>{
   if(demo&&!root.contains(e.target)){
     const el=target(practiceState());if(!el?.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();return}
   }
   if(active?.mode==='tour'&&!root.contains(e.target)&&!hint.contains(e.target)){
     const el=target();if(el?.contains(e.target)||active.opened&&e.target.closest('#panel')){active.opened=true;paintKey=''}else close(false)
   }
   if(demo&&active?.id==='meeting')setTimeout(()=>clearTimeout(replayTimer),0);
   schedule()
 },true);
 window.addEventListener('keydown',e=>{
   if(!active||window.StudioGuide?.isOpen||e.isComposing)return;
   if(imageViewer.open){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();imageViewer.close()}return}
   if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();if(['home','welcome'].includes(active.mode))close();else showHome();return}
   if(['home','welcome'].includes(active.mode)){
     if(e.key==='Tab'){
       const list=[...home.querySelectorAll('button')].filter(visible),i=list.indexOf(document.activeElement);
       if(i===-1||(!e.shiftKey&&i===list.length-1)||(e.shiftKey&&i===0)){e.preventDefault();e.stopImmediatePropagation();list[e.shiftKey?list.length-1:0]?.focus()}
     }else e.stopImmediatePropagation();
     return
   }
   if(!demo)return;
   const el=target(practiceState());
   if(e.key==='Tab'){
     const list=[...card.querySelectorAll('button')];if(el?.matches('button,input,textarea,select')&&!el.disabled)list.push(el);
     const i=list.indexOf(document.activeElement),n=(i+(e.shiftKey?-1:1)+list.length)%list.length;
     e.preventDefault();e.stopImmediatePropagation();list[n]?.focus();return
   }
   if(!root.contains(e.target)&&e.target!==el){e.preventDefault();e.stopImmediatePropagation()}
 },true);
 window.addEventListener('resize',()=>{if(active)position()});
 // Forms and receipts repaint asynchronously; keep the cue attached to the actual field.
 const panelElement=document.querySelector('#panel');
 if(panelElement)new MutationObserver(()=>{if(!active||!['home','welcome'].includes(active.mode))schedule()}).observe(panelElement,{childList:true,subtree:true});
 const slipElement=document.querySelector('#handoffSlip');
 if(slipElement)new MutationObserver(()=>{if(demo)schedule()}).observe(slipElement,{attributes:true,childList:true});
 document.addEventListener('scroll',()=>{if(active&&active.mode!=='home')position()},true);
 return {start,close,practice,sync,handle,get isOpen(){return !!active},get isPracticing(){return !!demo},get target(){return active?target(active.mode==='practice'?practiceState():null):null}};
})();
