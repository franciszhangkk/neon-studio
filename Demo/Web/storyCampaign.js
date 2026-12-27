'use strict';
window.StoryCampaign=(()=>{
 const catalog=window.StoryCatalog;
 const root=document.createElement('section');root.id='storyCampaign';root.hidden=true;
 root.setAttribute('role','region');root.setAttribute('aria-label','工作室的故事');
 root.setAttribute('tabindex','-1');
 document.body.append(root);
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const button=(action,label,key='',primary=false,off=false)=>'<button type="button" data-story="'+action+'" data-key="'+esc(key)+'" class="'+(primary?'storyPrimary':'storySecondary')+'"'+(off?' disabled':'')+'>'+label+'</button>';
 const advanceButton=({action,label,key='',off=false})=>'<button type="button" data-story="'+action+'" data-key="'+esc(key)+'" class="storyPrimary storyAdvance" aria-keyshortcuts="Enter"'+(off||pending||photoPending?' disabled':'')+'><span>'+esc(pending||photoPending?'正在保存…':label)+'</span><kbd aria-hidden="true">↵</kbd></button>';
 let opened=false,booted=false,pending=null,timer=null,error='',note='',paintKey='',finished=0,replay=null,vignette=null,sceneDeferred=false;
 let readSnapshots=new Map(),observed=false,recommend=false,photoPending=null,queuedPreference='',bootstrapRetry=false;
 let performanceKey='',lineIndex=0,sceneRoom='',sceneTogether=false,lastFrame=0;
 let selectedChoice='',choiceStep='',enterHeld=false;
 let speechKey='',speechSize='',speechPosition=null,speechFallback=false,speechMeasure=null,speechElement=null;
 const liveState=()=>typeof live!=='undefined'?live:null;
 const state=()=>liveState()?.book?.story||{};
 const actualBook=()=>liveState()?.book||{};
 const native=()=>window.webkit?.messageHandlers?.office;
 const busyUI=()=>typeof panel!=='undefined'&&!!panel||!!window.StudioGuide?.isOpen||
  !!document.querySelector('#studioOnboarding:not([hidden])')||
  /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||'');
 const urgent=()=>liveState()?.rows?.some(p=>p.state==='waiting')||liveState()?.discussionStatus?.confirmations?.length;
 const roomNames={garden:'屋顶庭院',cat:'猫屋',cafe:'咖啡厅',games:'游戏厅',spa:'温泉足汤'};
 const pairIDs=new Set(['story:che','story:man']);
 const photo=()=>actualBook().polaroids?.findLast(p=>p.manual===true&&p.room==='spa'&&pairIDs.has(p.a?.id)&&pairIDs.has(p.b?.id)&&p.a.id!==p.b.id);
 function deferredRecord(s=state(),chapter=s.chapter){
  const choice=s.choices?.[chapter+':3']||s.choices?.[chapter+':2']||'';
  const match=/^deferred_(garden|cat|cafe|games|spa|none)$/.exec(choice);
  return match?{room:match[1]==='none'?'':match[1],together:match[1]!=='none'}:null
 }
 const deferredChoice=()=> 'deferred_'+(sceneTogether&&roomNames[sceneRoom]?sceneRoom:'none');
 function gardenReady(){
  const pieces=actualBook().decor?.layout?.garden||{};
  return pieces[4]>0&&pieces[6]>0
 }
 function request(q){
  if(pending){if(q.op==='preference')queuedPreference=q.choice;return false}
  if(!native()){error='请在 Mac 应用中继续故事。浏览器里的模拟流程不会改动真实存档。';draw();return false}
  if(typeof sim!=='undefined'&&sim){error='当前是隔离试玩。回到实况后可以开始或继续自己的故事。';draw();return false}
  error='';pending={...q,revision:liveState()?.storyReceipt?.revision||0};
  native().postMessage({action:'storyAction',value:JSON.stringify(q)});
  clearTimeout(timer);timer=setTimeout(()=>{
   if(!pending)return;bootstrapRetry=pending.op==='bootstrap';if(pending.op==='complete')finished=0;
   pending=null;error='还没有收到保存确认。当前内容会保留，可以再试一次。';draw()
  },8000);draw();return true
 }
 function preference(choice){
  if(!['work','wander','close'].includes(choice))return;
  if(!state().initialized&&!pending){queuedPreference=choice;booted=true;request({op:'bootstrap'});return}
  request({op:'preference',choice})
 }
 function open(){
  if(typeof sim!=='undefined'&&sim){
   opened=true;error='当前是隔离试玩。先回到实况，再打开自己的故事。';draw();return
  }
  window.StudioGuide?.close();window.StudioOnboarding?.close?.();
  if(typeof panel!=='undefined'&&panel)window.act('close');
  opened=true;finished=0;replay=null;vignette=null;error='';note='';paintKey='';recommend=false;sceneDeferred=false;sceneRoom='';sceneTogether=false;
  const s=state();
  if(!s.initialized&&!pending){booted=false;bootstrapRetry=false}
  if(s.chapter){
   const room=s.step<2?(window.StoryDirection?.describe(s.chapter,s.step||0,s).room||'garden'):catalog.room(s.chapter,s);
   window.Duplex?.reveal(room);
   const deferred=s.step===4?deferredRecord(s):null;
   if(deferred){
    sceneDeferred=true;sceneRoom=deferred.room;sceneTogether=deferred.together;
    window.Duplex?.reveal(sceneRoom||'garden');
   }else if(s.step>=3){
    const result=window.AfterHours?.storyInvite(room,catalog.activity(s.chapter,s),{fallback:true});
    sceneDeferred=s.step===3&&(!result?.ok||!!result?.fallback);
    sceneRoom=result?.room||'';
    sceneTogether=!!result?.ok;
    if(result?.ok&&result.fallback)note='这里正在使用，我们先到'+roomNames[result.room]+'接着聊。';
    else if(!result?.ok)note='现在场地不方便相聚，我们先从上次的便笺接着读。场所与邀约都已保留。'
   }
  }
  selectedChoice='';choiceStep='';sync();focusAdvance()
 }
 function close(){
  opened=false;replay=null;vignette=null;root.hidden=true;photoPending=null;
  window.StoryStage?.clear();
  window.AfterHours?.storyHold(false);paintKey='';refreshEntry()
 }
 const totalChapters=()=>catalog.chapters.length;
 function refreshEntry(){
  const b=document.getElementById('storyButton');if(!b)return;
  const s=state(),n=s.completed||0;
  const freshVignette=n>=totalChapters()&&(window.StoryVignettes?.unreadCount?.(actualBook())||0)>0;
  b.textContent=s.chapter?'继续故事':n>=totalChapters()?'故事回顾':'故事';
  b.classList.toggle('storyNews',(recommend||freshVignette)&&!opened);
  b.title=freshVignette?'故事回顾 · 有新的楼上微剧场小日常':recommend?'故事 · 楼上有张留给你的便利贴':s.chapter?'故事 · 从上次停下的地方继续':'故事 · 6 幕工作室成长日常，解锁专属生活设施';
  b.setAttribute('aria-label',b.title)
 }
 function observe(){
  const rows=actualBook().parcels||[],next=new Map();
  for(const p of rows){
   const key=p.key||p.id+'/'+p.turn;next.set(key,!!p.read);
   if(observed&&p.read&&readSnapshots.get(key)===false&&!state().noticeShown&&!state().chapter&&!(state().completed>0))recommend=true
  }
  observed=true;readSnapshots=next
 }
 function sync(){
  if(typeof ready==='undefined'||!ready||typeof sim!=='undefined'&&sim){if(opened)draw();return}
  if(!state().initialized&&!booted&&!pending){booted=true;request({op:'bootstrap'})}
  const receipt=liveState()?.storyReceipt;
  if(pending&&receipt&&receipt.revision>pending.revision){
   clearTimeout(timer);const was=pending;pending=null;
   if(!['updated','unchanged'].includes(receipt.status)){
    error=receipt.message||'这一步还没有保存，请检查当前状态后重试。';
    if(was.op==='bootstrap')bootstrapRetry=true;
    if(was.op==='complete')finished=0
   }else{
    error='';if(was.op==='bootstrap')bootstrapRetry=false;
    if(was.op==='complete')note='';
    if(was.op==='begin'||was.op==='advance'){
     const s=state();if(s.chapter&&s.step>=2)window.Duplex?.reveal(catalog.room(s.chapter,s))
    }
   }
   if(queuedPreference){const choice=queuedPreference;queuedPreference='';request({op:'preference',choice})}
  }
  observe();
  if(recommend&&!state().noticeShown&&!opened&&!pending&&!busyUI()&&!urgent())request({op:'notice'});
  if(state().chapter||state().completed>0)recommend=false;
  if(state().chapter===4&&error==='花盆和风车都已经拥有。先把两件物品摆回庭院，就能发现这一页。'){
   const pieces=actualBook().decor?.layout?.garden||{};
   if(pieces[4]>0&&pieces[6]>0)error=''
  }
  if(photoPending&&photo()?.id===photoPending){photoPending=null;note='合影已经入柜啦，可以收下这一幕了。'}
  window.AfterHours?.storyHold(opened&&!replay&&!!state().chapter);
  refreshEntry();draw()
 }
 function performance(s){
  if(vignette){
   const desc=window.StoryVignettes?.describe(vignette);
   if(desc){
    const key='vignette:'+desc.key;
    if(key!==performanceKey){performanceKey=key;lineIndex=0}
    lineIndex=Math.max(0,Math.min(lineIndex,Math.max(0,desc.lines.length-1)));
    return desc
   }
  }
  const displayStep=!replay&&s.chapter===6&&s.step===4&&!photo()?3:s.step||0;
  const desc=window.StoryDirection?.describe(s.chapter,displayStep,s,actualBook())||{
   key:s.chapter+':'+s.step,room:catalog.room(s.chapter,s),mode:'shared',cast:['澈','满'],
   lines:catalog.lines(s.chapter,s.step||0,s,actualBook()).map(([who,text])=>({who,text,cast:['澈','满']}))
  };
  const saved=deferredRecord(s);
  const deferred=replay?saved:sceneDeferred?{room:sceneRoom,together:sceneTogether}:null;
  if(deferred&&s.step>=3&&s.chapter<4){
   desc.room=deferred.room||'garden';desc.mode='quiet';desc.prop='none';
   const lines=s.step===3?
    [['满','那边正好有人占着，咱们先记账，空出来再补上！'],['澈','行，摸鱼也要讲先来后到。']]:deferred.together?
    [['满','虽然换了地儿，但躲在楼上偷个懒也挺爽。'],['澈','原计划还记着呢，下次补回来。']]:
    [['满','今天场地太火了，约好的事咱们先挂墙上。'],['澈','行，等腾出空位了直接开张。']];
   desc.lines=lines.map(([who,text])=>({who,text,cast:['澈','满'],focus:who,action:'talk',prop:'none',
    blocking:{澈:{action:who==='澈'?'talk':'listen',spot:'left'},满:{action:who==='满'?'talk':'listen',spot:'right'}}}));
  }
  const key=(replay?'replay:':'live:')+desc.key+':'+desc.room;
  if(key!==performanceKey){performanceKey=key;lineIndex=0}
  lineIndex=Math.max(0,Math.min(lineIndex,Math.max(0,desc.lines.length-1)));
  return desc
 }
 function performanceState(){return replay?{...state(),chapter:replay.chapter,step:replay.step}:finished&&!state().chapter?{...state(),chapter:finished,step:4}:state()}
 function atLastLine(){
  if(vignette)return lineIndex>=(performance({})?.lines?.length||1)-1;
  const s=performanceState();if(!s.chapter)return true;
  return lineIndex>=performance(s).lines.length-1
 }
 function vignetteView(){
  const desc=performance({});if(!desc)return index();
  const line=desc.lines[lineIndex]||{who:'旁白',text:''};
  const speaker=catalog.speakers[line.who]?.name||'此刻',hasNext=lineIndex<desc.lines.length-1;
  return '<div class="storyTop"><div><span>楼上微剧场 · '+esc(desc.tag||'日常彩蛋')+'</span><h2>'+esc(desc.title)+'</h2></div>'+button('close','收起')+'</div>'+
   '<div class="storySet"><canvas class="storyStageCanvas" role="img" aria-label="'+esc((roomNames[desc.room]||'工作室')+'里的'+desc.title)+'"></canvas>'+
   '<div class="storySceneLabel">'+esc(roomNames[desc.room]||'工作室')+'</div>'+button('settle','略过动作')+
   '<svg class="storySpeechTail" aria-hidden="true"><path></path></svg><div class="storySubtitle storySpeechBubble" aria-live="polite" aria-atomic="true"><b data-speaker="'+esc(line.who)+'">'+esc(speaker)+'</b><p>'+esc(line.text)+'</p></div></div>'+
   '<div class="storySceneFooter"><div class="storyContext">'+(hasNext?'':'<p class="storySmall">微剧场小日常不改动存档或奖励，随时可以在故事簿重温。</p>')+'</div>'+
   '<div class="storyControlBar">'+button('linePrev','上一句','',false,!lineIndex)+
   '<span class="storyLineCount">'+(lineIndex+1)+' / '+desc.lines.length+'</span>'+
   advanceButton(hasNext?{action:'lineNext',label:'下一句'}:{action:'index',label:'回到故事簿'})+'</div></div>'
 }
 function sceneView(s,context,primary,completed=false){
  const c=catalog.get(s.chapter),desc=performance(s);
  if(completed)lineIndex=desc.lines.length-1;
  const line=desc.lines[lineIndex]||{who:'旁白',text:''};
  const speaker=catalog.speakers[line.who]?.name||'此刻',hasNext=!completed&&lineIndex<desc.lines.length-1;
  const modeNames={visit:'来访',solo:'独处',shared:'相聚',quiet:'安静片刻',detail:'小小发现'};
  const backAction=replay&&lineIndex===0?'replayPrev':'linePrev';
  const backOff=completed||(!lineIndex&&!(replay&&s.step>0));
  return '<div class="storyTop"><div><span>'+(replay?'故事回顾':completed?'这一幕收工啦':'工作室日常 · 主线')+' · '+esc(modeNames[desc.mode]||'日常')+'</span><h2>第 '+c.id+' 幕'+(completed?'完成':'')+' · '+esc(c.title)+'</h2></div>'+button('close','收起')+'</div>'+
   '<div class="storySet"><canvas class="storyStageCanvas" role="img" aria-label="'+esc((roomNames[desc.room]||'工作室')+'里的'+c.title)+'"></canvas>'+
   '<div class="storySceneLabel">'+esc(roomNames[desc.room]||'工作室')+'</div>'+button('settle','略过动作')+
   '<svg class="storySpeechTail" aria-hidden="true"><path></path></svg><div class="storySubtitle storySpeechBubble" aria-live="polite" aria-atomic="true"><b data-speaker="'+esc(line.who)+'">'+esc(speaker)+'</b><p>'+esc(line.text)+'</p></div></div>'+
   '<div class="storySceneFooter"><div class="storyContext">'+(hasNext?'':context)+
   (error?'<p class="storyError" role="alert">'+esc(error)+'</p>':'')+
   (note?'<p class="storyNote" role="status">'+esc(note)+'</p>':'')+'</div>'+
   '<div class="storyControlBar">'+button(backAction,backAction==='replayPrev'?'上一段':'上一句','',false,backOff)+
   '<span class="storyLineCount">'+(completed?'本章完成':(lineIndex+1)+' / '+desc.lines.length)+'</span>'+
   advanceButton(hasNext?{action:'lineNext',label:'下一句'}:primary)+'</div></div>'
 }
 function frame(title,body,caption=''){
  return '<div class="storyTop"><div><span>故事 · 主线</span><h2>'+esc(title)+'</h2>'+(caption?'<p>'+esc(caption)+'</p>':'')+'</div>'+button('close','稍后')+'</div>'+body+
   (error?'<p class="storyError" role="alert">'+esc(error)+'</p>':'')+
   (bootstrapRetry&&!state().initialized?button('retryBootstrap','重试保存基础音乐','',false,!!pending):'')+
   (note?'<p class="storyNote" role="status">'+esc(note)+'</p>':'')+
   (pending?'<p class="storySaving" role="status">正在保存…</p>':'')
 }
 function index(){
  const s=state(),b=actualBook(),n=Math.min(s.completed||0,totalChapters()),doneAll=n>=totalChapters();
  const intro=n===0?'<div class="storyLetter"><b>小满留下的便利贴</b><p>紧急通知：楼上空着太浪费了，我起草了《摸鱼角建设提案》。别怕，真不是加班，请你上来拍个板。</p></div>':
   '<p class="storyIntro">'+(doneAll?'6 幕成长故事都收工啦！楼上微剧场已开启，继续冲刺工作室星级、成就奖杯与全层家具奇遇吧。':'上一幕已经收工。逛商店添置喜欢的楼层、完成今日手账或楼下交付，就能开启下一幕。')+'</p>';
  const rows=catalog.chapters.filter(c=>c.id<=n+1).map(c=>{
   const done=c.id<=n,next=c.id===n+1,gate=next?catalog.unlock(c.id,b):null;
   const locked=next&&!gate.ok;
   return '<div class="storyChapter '+(done?'done':locked?'locked':next?'next':'later')+'"><span>'+String(c.id).padStart(2,'0')+'</span><div><b>'+esc(c.title)+'</b><small>'+
    esc(done?'已完成 · 可重温':locked?'待解锁：'+gate.summary+'（已累计 '+gate.progress+' / '+gate.target+' 分）':next?c.caption:'之后的故事')+'</small></div>'+
    (done?button('replay','重温',c.id):locked?button('shop','去商店',gate.shopRoom):next?advanceButton({action:'begin',label:n?'开启下一幕':'上楼看看',key:c.id}):'<span class="storyLater">未展开</span>')+'</div>'
  }).join('');
  const growth=window.StudioGrowth?.cardMarkup?.(b)||'';
  const vignettes=doneAll?(window.StoryVignettes?.available?.(b)||[]):[];
  const vignetteBlock=vignettes.length?'<div class="storyVignettes"><h3>楼上微剧场 · 条件触发小日常</h3>'+
   vignettes.map(v=>'<div class="storyChapter '+(v.seen?'done':'next')+'"><span>✦</span><div><b>'+esc(v.title)+'</b><small>'+esc(v.tag+(v.seen?' · 已看过':' · 新触发'))+'</small></div>'+
    button('vignette',v.seen?'重温':'看这段',v.id,!v.seen)+'</div>').join('')+'</div>':'';
  return frame(doneAll?'楼上总算像个窝了':'工作室楼上日常',growth+'<p class="storyIntro">6 幕经营成长小日常，串联楼层布置、天台烧烤、望远镜奇遇、雨夜游戏与足汤合影；商店常规楼层与收集随时可自由解锁。</p>'+intro+'<div class="storyChapters">'+rows+'</div>'+vignetteBlock+'<div class="storyTools">'+button('wishes','去看看今日手账与心愿')+(doneAll?button('receipt','生成今日收工小票'):'')+'</div>')
 }
 function completeView(){
  const c=catalog.get(finished);if(!c)return index();
  const deferred=deferredRecord(state(),finished),last=c.id>=totalChapters();
  const nextGate=!last?catalog.unlock(c.id+1,actualBook()):null;
  return sceneView(performanceState(),(deferred?'<p class="storyIntro">这次先记在账上。设施已经解锁，稍后可以从「下班」再叫大家上来。</p>':'')+
   '<div class="storyLetter"><p>'+esc(c.next)+'</p></div><div class="storyTools">'+
   (last?button('album','看看合影')+button('wishes','去挖奇遇与心愿'):button('index','查看故事簿')+(nextGate&&!nextGate.ok?button('shop','去商店看看',nextGate.shopRoom):''))+
   '<span class="storySmall">'+(last?'其余楼层、心愿和 4 个家具奇遇等你用积分慢慢解锁。':nextGate&&!nextGate.ok?'下一幕解锁条件：'+nextGate.summary+'（已累计 '+nextGate.progress+' / '+nextGate.target+' 分）':'下一幕已解锁，随时可以开场。')+'</span></div>',{action:'close',label:'先在这里待会儿'},true)
 }
 function activeView(s){
  const c=catalog.get(s.chapter),step=s.step||0;if(!c)return index();
  let body='',primary={action:step===4?'complete':'advance',label:step===4?(sceneDeferred?'先把约定记账':'收工，记下这幕'):'继续'};
  if(c.id===4&&step===4)body+='<p class="storyOwned">已收录首条奇遇 · 雏菊书签（奇遇簿还有 4 个等你挖）</p><div class="storyTools">'+button('decorate','查看庭院布置')+button('tales','翻开奇遇簿')+'</div>';
  if(step===1){
   body+='<div class="storyChoices" role="group" aria-label="拍板决定">'+c.choices.map(([id,label,sub])=>
    '<button type="button" data-story="selectChoice" data-key="'+esc(id)+'" class="storySecondary" aria-pressed="'+(selectedChoice===id)+'"'+(pending?' disabled':'')+'><b>'+esc(label)+'</b><small>'+esc(sub)+'</small></button>').join('')+'</div>'+
    '<p class="storySmall">'+(selectedChoice?'拍板了？确认后马上开干。':'选一个方案，再点确认。')+' · 本幕解锁：'+esc(c.reward)+'</p>';
   primary={action:'choose',label:'就这么定了',key:selectedChoice,off:!selectedChoice}
  }else if(step===2){
   const label=({1:'就这么开张',2:'叫小满来验收',3:'开烤，顺便折纸飞机',4:'去庭院看看风车',5:'抄起手柄来一局',6:'一起去泡泡脚'})[c.id];
   const tools=button('decorate',c.id===4?'摆好花盆和风车':'顺手挪挪家具');
   body+='<div class="storyOwned">已解锁：'+esc(c.id===1?(s.firstRoom==='cat'?'猫屋、年糕与彩虹毛线':'咖啡厅与小雏菊'):c.reward)+'</div><div class="storyTools">'+tools+
    (c.id===4&&!gardenReady()?'<span class="storySmall">花盆和风车已经发给你了，摆回庭院就能触发奇遇。</span>':'')+'</div>';
   primary={action:'invite',label}
  }else if(step===3){
   if(c.id===6){
    primary=photo()?{action:'advance',label:'收下这张合影'}:{action:'photo',label:'按快门合影'};
    if(photo())body+='<div class="storyPhotoReview"><canvas class="storyPhoto" width="500" height="500" aria-label="已保存的工作室合影"></canvas><div><p class="storySmall">合影已入柜。</p>'+button('photo','重拍一张','',false,!!photoPending)+'</div></div>'
   }else{
    const label=sceneDeferred&&c.id<4?'先把约定记账':({1:'摸会儿鱼再走',2:'收下装修补贴',3:'把第一串递过去',4:'轻轻拨一下风车',5:'打完这局放松一下'})[c.id]||'继续';
    body+='<div class="storyTools">'+(sceneDeferred&&c.id<4?button('retryInvite','再试一次邀约'):'')+
     (c.id===3?button('plane','放飞纸飞机'):c.id===4?button('decorate','摆回花盆和风车'):'')+'</div>';
    primary={action:'experience',label}
   }
  }else if(c.id===6&&step===4&&!photo()){
   body+='<p class="storySmall">还差一张亲手按快门的足汤合影，拍好入柜就能收工。</p>';
   primary={action:'photo',label:'补拍这张合影'}
  }
  return sceneView(s,body,primary)
 }
 function replayView(){
  const s=performanceState();
  return sceneView(s,'<p class="storySmall">重温只阅读已完成故事，不重复发奖或改变场所。</p>',
   {action:s.step===4?'index':'replayNext',label:s.step===4?'回到故事簿':'下一段'})
 }
 function focusAdvance(){(root.querySelector('.storyAdvance:not(:disabled)')||root).focus({preventScroll:true})}
 function draw(){
  const toolOpen=typeof panel!=='undefined'&&!!panel;
  root.hidden=!opened||toolOpen;
  if(root.hidden){paintKey='';return}
  const s=state();
  const currentChoice=s.chapter+':'+s.step;
  if(choiceStep!==currentChoice){choiceStep=currentChoice;selectedChoice=''}
  if(s.chapter||replay||finished||vignette)performance(performanceState());
  const playing=!!(s.chapter||replay||finished||vignette)&&!!native()&&!(typeof sim!=='undefined'&&sim);
  root.classList.toggle('performing',playing);
  const b=actualBook();
  const key=JSON.stringify([s,opened,finished,replay,vignette,error,note,sceneDeferred,!!pending,!!photoPending,photo()?.id,lineIndex,selectedChoice,
   b.credits,(b.parcels||[]).length,b.leisure,b.social?.rooms,playing?[b.life,b.decor]:null]);
  if(key===paintKey)return;paintKey=key;
  const active=document.activeElement,hadFocus=root.contains?.(active);
  const focused=hadFocus&&active?.dataset?.story,focusedKey=active?.dataset?.key;
  const wasPrimary=!!active?.classList?.contains('storyAdvance');
  if(typeof sim!=='undefined'&&sim){
   root.innerHTML=frame('先回到自己的工作室','<p class="storyIntro">隔离试玩不会写入真实故事与奖励。</p><div class="storyActions">'+button('live','回到实况','',true)+'</div>');return
  }
  root.innerHTML=!native()?frame('工作室的故事','<p class="storyIntro">请在 Mac 应用中开启或继续故事。这个浏览器页面是独立预览。</p>'):
   vignette?vignetteView():replay?replayView():finished&&!s.chapter?completeView():s.chapter?activeView(s):index();
  const stage=root.querySelector('.storyStageCanvas');
  if(stage){
   const desc=performance(performanceState());
   prepareSpeech();
   window.StoryStage?.mount(stage,desc,actualBook(),{sky:window.StudioGallery?.sky,reduced:reducedMotion()});
   window.StoryStage?.cue(lineIndex);
   window.StoryStage?.frame(lastFrame,liveState()?.prefs?.cute!==false,reducedMotion());
   placeSpeech();
  }else window.StoryStage?.clear();
  const canvas=root.querySelector('.storyPhoto');if(canvas&&photo())window.Polaroids?.render(canvas,photo())
  if(error)root.querySelector('.storyError')?.scrollIntoView?.({block:'nearest'});
  if(hadFocus){
   const next=!wasPrimary&&focused?[...root.querySelectorAll('[data-story]')].find(el=>el.dataset.story===focused&&el.dataset.key===focusedKey&&!el.disabled):null;
   if(next)next.focus({preventScroll:true});else focusAdvance()
  }
 }
 function reducedMotion(){return !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches}
 function prepareSpeech(){
  const set=root.querySelector('.storySet');if(!set)return;
  const key=performanceKey+':'+lineIndex,size=set.clientWidth+':'+set.clientHeight;
  if(speechKey!==key||speechSize!==size){
   speechKey=key;speechSize=size;speechPosition=null;speechFallback=false;speechMeasure=null
  }
  root.dataset.speech=speechFallback?'subtitle':'bubble';
 }
 function placeSpeech(){
  const set=root.querySelector('.storySet'),caption=root.querySelector('.storySubtitle');
  if(!set||!caption)return;
  if(speechElement!==caption){speechElement=caption;speechMeasure=null}
  prepareSpeech();
  const stage=window.StoryStage?.snapshot(),line=caption.querySelector('p');
  if(!stage)return;
  let result;
  if(!speechFallback){
   if(!speechMeasure){
    const box=set.getBoundingClientRect();
    const obstacles=[...set.querySelectorAll('.storySceneLabel,[data-story=settle]')].map(el=>{
     const r=el.getBoundingClientRect();return {left:r.left-box.left,top:r.top-box.top,right:r.right-box.left,bottom:r.bottom-box.top}
    });
    const lineHeight=parseFloat(getComputedStyle(line).lineHeight)||23;
    speechMeasure={bubbleWidth:caption.offsetWidth,bubbleHeight:caption.offsetHeight,lineCount:Math.round(line.offsetHeight/lineHeight),obstacles}
   }
   result=window.StorySpeech?.layout({width:set.clientWidth,height:stage.height,speaker:caption.querySelector('b').dataset.speaker,
    heads:stage.heads,...speechMeasure,previous:speechPosition});
   speechFallback=result?.mode!=='bubble';
  }
  if(speechFallback){
   root.dataset.speech='subtitle';caption.style.removeProperty('left');caption.style.removeProperty('top');
   // Reserve a separate caption band so narration never covers the actors.
   const height=caption.offsetHeight,old=set.style.getPropertyValue('--caption-height');
   set.style.setProperty('--caption-height',height+'px');
   if(old!==height+'px')window.StoryStage?.frame(lastFrame,liveState()?.prefs?.cute!==false,reducedMotion());
   speechPosition=null;
  }else{
   root.dataset.speech='bubble';speechPosition=result;
   caption.style.left=result.x+'px';caption.style.top=result.y+'px';
   const tail=set.querySelector('.storySpeechTail path');
   tail.setAttribute('d','M '+(result.tailX-6)+' '+(result.tailY-1)+' L '+result.tailTipX+' '+result.tailTipY+' L '+(result.tailX+6)+' '+(result.tailY-1)+' Z');
  }
 }
 function animateFrame(t,cute){
  lastFrame=t;
  if(!opened||root.hidden)return;
  prepareSpeech();
  window.StoryStage?.frame(t,cute,reducedMotion());
  placeSpeech();
 }
 function advance(choice){const s=state();request({op:'advance',chapter:s.chapter,step:s.step,...(choice?{choice}:{})})}
 function invite(retry=false){
  const s=state(),room=catalog.room(s.chapter,s),activity=catalog.activity(s.chapter,s);
  if(s.chapter===4&&!gardenReady()){
   error='花盆和风车都已经拥有。先把两件物品摆回庭院，就能发现这一页。';draw();return
  }
  const result=window.AfterHours?.storyInvite(room,activity,{fallback:true});
  sceneDeferred=!result?.ok||!!result?.fallback;
  sceneRoom=result?.room||'';
  sceneTogether=!!result?.ok;
  if(result?.ok){note=result.fallback?'这里正在使用，我们先到'+roomNames[result.room]+'接着聊。':'';
   error='';if(retry){performanceKey='';draw()}else advance(sceneDeferred&&s.chapter<4?deferredChoice():undefined);return}
  if(result?.reason==='occupied-or-activity'){
   note='当前场地正在使用，或相关家具已收纳。这次先把约定记下，之后仍可邀请。';
   if(retry)draw();else advance(sceneDeferred&&s.chapter<4?deferredChoice():undefined);return
  }
  error='暂时无法邀请。已解锁的内容会保留；可以先收起故事，之后再继续。';draw()
 }
 function experience(){
  const s=state(),id=s.chapter;
  if(id===4){
   const pieces=actualBook().decor?.layout?.garden||{};
   if(!(pieces[4]>0&&pieces[6]>0)){error='花盆和风车都已经拥有。先把两件物品摆回庭院，就能发现这一页。';draw();return}
   if(!window.Pastimes?.storyEncounter('garden',{finish:true})){error='这一页还没有准备好，请确认花盆和风车已保存到庭院。';draw();return}
  }
  advance(id<4?(sceneDeferred?deferredChoice():deferredRecord(s)?'fulfilled':undefined):undefined)
 }
 function doPhoto(){
  const shot=window.AfterHours?.storyPortrait('spa');
  if(!shot?.ok){error='还没能拍下合影。请稍后重试，已获得的足汤与故事进度会保留。';draw();return}
  photoPending=shot.shot.id;note='快门已按下，正在保存这张照片。';error='';paintKey='';draw();
  window.StoryStage?.flash();
  setTimeout(()=>{if(photoPending===shot.shot.id){photoPending=null;note='如果照片尚未入柜，可以重新拍摄。';draw()}},8000)
 }
 function dispatch(action,key){
  if(action==='close'){close();return}
  if(action==='settle'){window.StoryStage?.settle();window.StoryStage?.frame(lastFrame,liveState()?.prefs?.cute!==false,reducedMotion());placeSpeech();return}
  if(action==='lineNext'||action==='linePrev'){
   if(!vignette&&!performanceState().chapter)return;
   const desc=performance(performanceState());
   const next=Math.max(0,Math.min(desc.lines.length-1,lineIndex+(action==='lineNext'?1:-1)));
   if(next!==lineIndex)window.StudioSFX?.play('page');
   lineIndex=next;
   draw();return
  }
  if(action==='index'){finished=0;replay=null;vignette=null;note='';error='';draw();refreshEntry();return}
  if(action==='vignette'){vignette=key;lineIndex=0;performanceKey='';window.StoryVignettes?.markSeen?.(key);window.StudioSFX?.play('page');draw();refreshEntry();return}
  if(action==='receipt'){close();window.act('receipt');return}
  if(action==='replay'){replay={chapter:Number(key),step:0};draw();return}
  if(action==='replayNext'||action==='replayPrev'){if(replay)replay.step=Math.max(0,Math.min(4,replay.step+(action==='replayNext'?1:-1)));draw();return}
  if(action==='live'){close();window.act('replay');open();return}
  if(pending||photoPending)return;
  if(replay)return;
  if(['advance','selectChoice','choose','invite','experience','complete','photo'].includes(action)&&!atLastLine())return;
  switch(action){
   case 'begin':{
    const id=Number(key),gate=catalog.unlock(id,actualBook());
    if(!gate.ok){error='尚未满足第 '+id+' 幕解锁条件：'+gate.summary;draw();return}
    finished=0;note='';sceneDeferred=false;request({op:'begin',chapter:id});break
   }
   case 'shop':close();window.act('floorShop',key||'garden');break;
   case 'advance':if(state().chapter===6&&state().step===3&&!photo())return;advance();break;
   case 'selectChoice':
    if(state().step===1&&catalog.get(state().chapter)?.choices.some(c=>c[0]===key)){selectedChoice=key;window.StudioSFX?.play('page');draw()}
    break;
   case 'choose':if(key&&key===selectedChoice&&state().step===1){window.StudioSFX?.play('choice');advance(key)}break;
   case 'invite':window.StudioSFX?.play('choice');invite();break;
   case 'retryInvite':invite(true);break;
   case 'experience':window.StudioSFX?.play('page');experience();break;
   case 'complete':if(state().chapter===6&&!photo())return;window.StudioSFX?.play('purr');finished=state().chapter;request({op:'complete',chapter:state().chapter,step:4});break;
   case 'decorate':window.FreeEditor?.open(catalog.room(state().chapter,state()));draw();break;
   case 'album':close();window.act('cabinet');break;
   case 'wishes':close();window.act('pastimes','wish');break;
   case 'tales':close();window.act('pastimes','tales');break;
   case 'plane':{
    const result=window.AfterHours?.storyMoment('plane',{settle:true});
    note=result?.ok?'纸飞机起飞了！以后在「下班」里也能随时扔。':'纸飞机已随好友关系解锁，两位伙伴同层休息时就能互扔。';draw();
    if(result?.ok){window.StudioSFX?.play('plane');window.StoryStage?.playMoment('plane')}break
   }
   case 'retryBootstrap':booted=true;request({op:'bootstrap'});break;
   case 'photo':window.StudioSFX?.play('shutter');doPhoto();break
  }
 }
 root.addEventListener('click',e=>{
  const b=e.target.closest('[data-story]');if(!b||b.disabled)return;
  dispatch(b.dataset.story,b.dataset.key);
  if(b.dataset.story==='selectChoice')focusAdvance()
 });
 const editable=el=>!!el?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"]');
 window.addEventListener('keydown',e=>{
  if(!opened||root.hidden||busyUI()||e.isComposing||e.keyCode===229||e.metaKey||e.ctrlKey||e.altKey||e.shiftKey||editable(e.target)||editable(document.activeElement))return;
  const target=document.activeElement,control=target?.closest?.('button,a,[role="button"]');
  if(control&&!root.contains(control))return;
  if(e.key==='Enter'){
   if(e.repeat||enterHeld){e.preventDefault();e.stopPropagation();return}
   enterHeld=true;
   // Explicitly focused tools keep their native keyboard action.
   if(control&&control.dataset.story!=='selectChoice'&&!control.classList.contains('storyAdvance'))return;
   e.preventDefault();e.stopPropagation();
   if(pending||photoPending)return;
   if(control?.dataset.story==='selectChoice'&&selectedChoice!==control.dataset.key){
    dispatch('selectChoice',control.dataset.key);focusAdvance();return
   }
   const primary=root.querySelector('.storyAdvance');
   if(primary&&!primary.disabled)dispatch(primary.dataset.story,primary.dataset.key);
   return
  }
  if(!root.classList.contains('performing')||!root.contains(target)||pending||photoPending||e.repeat)return;
  if(control?.dataset.story==='selectChoice'&&['ArrowRight','ArrowLeft','ArrowDown','ArrowUp'].includes(e.key)){
   const choices=[...root.querySelectorAll('[data-story="selectChoice"]')],at=choices.indexOf(control);
   const next=choices[(at+(['ArrowLeft','ArrowUp'].includes(e.key)?-1:1)+choices.length)%choices.length];
   e.preventDefault();e.stopPropagation();dispatch('selectChoice',next.dataset.key);
   [...root.querySelectorAll('[data-story="selectChoice"]')].find(el=>el.dataset.key===next.dataset.key)?.focus({preventScroll:true});return
  }
  if(e.key==='ArrowRight'&&!atLastLine()){e.preventDefault();dispatch('lineNext')}
  if(e.key==='ArrowLeft'&&lineIndex>0&&!finished){e.preventDefault();dispatch('linePrev')}
 },true);
 window.addEventListener('keyup',e=>{if(e.key==='Enter')enterHeld=false},true);
 window.addEventListener('blur',()=>{enterHeld=false});
 function handle(action){
  if(action==='story'){open();return true}
  if(action==='close'&&opened&&!root.hidden){close();return true}
  if(opened)queueMicrotask(sync);
  return false
 }
 return {open,close,sync,preference,handle,frame:animateFrame,isOpen:()=>opened&&!root.hidden,isActive:()=>opened,
  // Pure content helpers remain in StoryCatalog; live mutation always uses the native bridge.
  get current(){return {...state()}}};
})();
