'use strict';
window.StudioGuide=(()=>{
 const {groups,topics}=window.StudioGuideContent;
 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 const normalize=s=>String(s??'').toLowerCase().replace(/[^\p{L}\p{N}⌘]+/gu,' ').trim();
 const byID=new Map(topics.map(t=>[t.id,t]));
 const visuals={connect:['connect','connect'],missing:['connect','connect'],delivery:['delivery','delivery'],shop:['shop','shop'],rooms:['expand','expand'],meeting:['meeting','meeting'],collaboration:['meeting','meeting'],'meeting-rules':['meeting','meeting'],leisure:['rest','rest']};
 const practices=new Set(['delivery','shop','expand','meeting','handoff']);
 const demos=new Set(['replay','discussionDemo','handoffDemo','briefDemo','duplexLife']);
 const routes=new Set(['sources','crew','mail','studios','shop','meetings','invites','meetingModels','usage','settings','breakHub','freeOpen','social','cabinet','sky','lounge','story',...demos]);
 const icon=(name)=>{
   const paths={book:'M4 4h6a3 3 0 0 1 3 3v14a4 4 0 0 0-3-2H4z M20 4h-4a3 3 0 0 0-3 3v14a4 4 0 0 1 3-2h4z',search:'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',close:'M6 6l12 12M18 6 6 18',arrow:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',play:'m9 5 11 7-11 7z',image:'M4 4h16v16H4z M4 16l5-5 4 4 3-3 4 4 M8 8h.01',chevron:'m9 5 7 7-7 7',menu:'M5 6h14M5 12h14M5 18h14',check:'m5 12 4 4L19 6',location:'M12 21s7-6 7-12A7 7 0 0 0 5 9c0 6 7 12 7 12z M12 6v6 M9 9h6'};
   return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]?'<path d="'+paths[name]+'"/>':''}</svg>`
 };
 const root=document.createElement('section');
 root.id='studioGuide';root.hidden=true;root.dataset.catalog='false';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-labelledby','guideTitle');
 root.innerHTML=`<div class="guideShell">
  <div class="guideTop"><span class="guideMark" aria-hidden="true">${icon('book')}</span><h1 id="guideTitle">帮助中心</h1><span class="guideTopCaption">找到入口，也弄懂用途</span><span class="spacer"></span><button type="button" data-guide-tour>${icon('back')}<span>操作指南</span></button><button type="button" class="guideClose" data-guide-close aria-label="关闭帮助中心" title="关闭 · Esc">${icon('close')}</button></div>
  <div class="guideToolbar"><button type="button" data-guide-catalog aria-expanded="false" aria-controls="guideSidebar">${icon('menu')}目录</button><label class="guideSearchBox" for="guideSearch">${icon('search')}<input id="guideSearch" type="search" placeholder="搜索功能，或描述你的问题" aria-label="搜索帮助中心" autocomplete="off"><button type="button" data-guide-clear aria-label="清空搜索" hidden>${icon('close')}</button></label><p id="guideCount" role="status" aria-live="polite"></p></div>
  <div class="guideLayout"><aside class="guideSidebar" id="guideSidebar"><div id="guideNav"></div><p class="guideSidebarNote">随时从「更多」回到帮助中心</p></aside><article id="guideArticle" tabindex="-1"></article></div>
 </div>`;
 document.body.append(root);
 const viewer=document.createElement('dialog');viewer.id='guideImageViewer';
 viewer.innerHTML=`<button type="button" data-guide-image-close aria-label="收起示范截图">${icon('close')}</button><img alt="带点击位置标记的操作示范截图"><p>操作示意 · 模拟数据 · 按 Esc 返回</p>`;root.append(viewer);
 viewer.addEventListener('cancel',e=>{e.preventDefault();viewer.close()});
 const input=root.querySelector('#guideSearch'),nav=root.querySelector('#guideNav'),article=root.querySelector('#guideArticle');
 let current='start',query='',opener=null,blocked=[],seen=false,composing=false;
 function remember(){
   if(seen)return;
   seen=true;
   if(window.webkit?.messageHandlers?.office)window.webkit.messageHandlers.office.postMessage({action:'guideSeen',value:''});
   else try{localStorage.setItem('neon.guideSeen','1')}catch{}
 }
 const searchIndex=topics.map(t=>({
   topic:t,title:normalize(t.title),keywords:normalize(t.keywords).split(' '),
   text:normalize([t.title,t.keywords,t.summary,...t.steps,t.note,t.when,t.outcome,t.goLabel,t.scenario?.title,t.scenario?.text,
     ...(t.flow||[]).map(s=>s.label+' '+s.description),...(t.modes||[]).map(s=>s.title+' '+s.description)].join(' '))
 }));
 function search(term){
   const words=normalize(term).split(' ').filter(Boolean);
   if(!words.length)return [];
   // Match English prefixes at word boundaries (cat, cats), and Chinese anywhere in a phrase.
   const has=(text,word,exact=false)=>/^[a-z0-9]/.test(word)?(' '+text+' ').includes(' '+word+(exact?' ':'')):text.includes(word);
   const ranked=[];
   for(const {topic,title,keywords,text} of searchIndex){
     if(!words.every(word=>has(text,word)))continue;
     const score=words.reduce((sum,word)=>sum+(keywords.includes(word)?2:0)+(has(title,word,true)?1:0),0);
     ranked.push({topic,score});
   }
   return ranked.sort((a,b)=>b.score-a.score).map(r=>r.topic)
 }
 function catalog(open){root.dataset.catalog=String(open);root.querySelector('[data-guide-catalog]').setAttribute('aria-expanded',String(open))}
 function topicButton(t,result=false){
   return `<button type="button" data-guide-topic="${esc(t.id)}" ${t.id===current?'aria-current="page"':''}><span>${esc(t.title)}</span>${result?'<small>'+esc(t.group)+'</small>':''}</button>`
 }
 function renderNav(){
   const searching=!!query.trim(),results=searching?search(query):topics;
   root.querySelector('[data-guide-clear]').hidden=!query;
   root.querySelector('#guideCount').textContent=!searching?topics.length+' 篇使用说明':results.length===1?'1 个结果':results.length+' 个结果';
   nav.innerHTML=searching?(results.length?results.map(t=>topicButton(t,true)).join(''):'<div class="guideNoResults"><b>暂时没找到</b><p>试试「连接」「怎么回答」或「交接」。</p><button type="button" data-guide-clear>查看全部说明</button></div>'):
     groups.map((g,i)=>`<section><h2><span>${String(i+1).padStart(2,'0')}</span>${esc(g)}</h2>${topics.filter(t=>t.group===g).map(t=>topicButton(t)).join('')}</section>`).join('')
 }
 function renderActions(t,visual){
   const lesson=visual?.[1]||(t.id==='handoff'?'handoff':'');
   const canPractice=practices.has(lesson),preview=t.go&&demos.has(t.go),replay=typeof sim!=='undefined'&&!!sim;
   let primary='',secondary='';
   if(t.id==='start')primary=`<button type="button" class="guidePrimary" data-guide-tour>${icon('arrow')}按需查看操作指南</button>`;
   else if(canPractice)primary=`<button type="button" class="guidePrimary" data-guide-practice="${lesson}">${icon('play')}${lesson==='meeting'?'旁听一场示范':lesson==='handoff'?'试一次任务交接':'跟着操作一次'}</button>`;
   else if(visual)primary=`<button type="button" class="guidePrimary" data-guide-spot="${lesson}">${icon('location')}在界面中找到入口</button>`;
   if(t.go){
     const button=`<button type="button" class="${primary?'guideSecondary':'guidePrimary'}" data-guide-go="${t.go}">${esc(t.goLabel)}${icon('arrow')}</button>`;
     if(primary)secondary=button;else primary=button;
   }
   if(!primary)return '';
   const detail=canPractice?'模拟体验，可随时退出；不会操作真实任务':preview?'模拟任务与积分，可随时返回实况':replay?'打开入口时会先退出当前回放':'先找到入口，再选择你的下一步';
   return `<div class="guideAction"><div class="guideActionButtons">${primary}${secondary}</div><small>${detail}</small></div>`
 }
 function renderArticle(focus=false){
   const t=byID.get(current)||topics[0];current=t.id;
   const visual=visuals[t.id],advanced=!!t.flow?.length;
   const flow=advanced?t.flow:t.id==='start'?[{label:'安顿下来',description:'连接工作应用，或先逛庭院'},{label:'按自己的节奏使用',description:'基础功能已可用，指南按需查阅'},{label:'第一次共同休息',description:'主动打开便笺，开始生活故事'}]:null;
   article.innerHTML=`<div class="guideArticleHead"><div class="guideEyebrow"><span>${esc(t.stage||t.group)}</span><span class="guideReadType">${advanced?'进阶功能说明':'使用说明'}</span></div><h2>${esc(t.title)}</h2><p>${esc(t.summary)}</p></div>`+
     (advanced?renderActions(t,visual):'')+
     (t.when?`<div class="guideContext"><span>什么时候用</span><p>${esc(t.when)}</p></div>`:'')+
     (flow?`<ol class="guideFlow" aria-label="${advanced?'工作流程':'第一次使用路径'}">${flow.map((s,i)=>`<li><span class="guideFlowNumber">${String(i+1).padStart(2,'0')}</span><h3>${esc(s.label)}</h3><p>${esc(s.description)}</p></li>`).join('')}</ol>`:'')+
     (t.outcome?`<div class="guideOutcome">${icon('check')}<p>${esc(t.outcome)}</p></div>`:'')+
     (!advanced?renderActions(t,visual):'')+
     (t.scenario?`<section class="guideScenario"><span class="guideSectionLabel">用一个例子理解</span><h3>${esc(t.scenario.title)}</h3><p>${esc(t.scenario.text)}</p></section>`:'')+
     (t.modes?.length?`<div class="guideModes">${t.modes.map((m,i)=>`<section><span class="guideModeIndex">${String(i+1).padStart(2,'0')}</span><h3>${esc(m.title)}</h3><p>${esc(m.description)}</p></section>`).join('')}</div>`:'')+
     (visual?`<details class="guideVisualDetail"><summary>${icon('image')}<span>看一张标注截图<small>点击位置已用编号标出</small></span>${icon('chevron')}</summary><figure class="guideFigure"><button type="button" data-guide-image="${visual[0]}" aria-label="放大操作截图"><img src="guide-${visual[0]}.png" alt="${esc(t.title)}的示范界面，编号框标出点击位置"><span>放大查看 ${icon('arrow')}</span></button><figcaption>操作示意 · 模拟数据</figcaption></figure></details>`:'')+
     `<details class="guideLongRead"><summary><span class="guideStepsSymbol">${String(t.steps.length).padStart(2,'0')}</span><span>详细操作步骤<small>从入口到完成，按顺序操作</small></span>${icon('chevron')}</summary><ol class="guideSteps">${t.steps.map((s,i)=>`<li><span aria-hidden="true">${String(i+1).padStart(2,'0')}</span><p>${esc(s)}</p></li>`).join('')}</ol></details>`+
     (t.note?`<aside class="guideNote"><b>${advanced?'开始前了解':'使用提示'}</b><p>${esc(t.note)}</p></aside>`:'')+
     `<section class="guideRelated"><h3>继续了解</h3><div>${(t.related||[]).map(id=>byID.get(id)).filter(Boolean).map(r=>`<button type="button" data-guide-topic="${esc(r.id)}">${esc(r.title)}${icon('arrow')}</button>`).join('')}</div></section>`;
   article.scrollTop=0;
   if(focus)article.focus({preventScroll:true})
 }
 function open(id){
   window.StudioOnboarding?.close();window.StoryCampaign?.close?.();window.chatPictures?.close();
   const already=!root.hidden;
   if(id&&byID.has(id)){current=id;query='';input.value=''}
   if(!already){
     opener=document.activeElement;root.hidden=false;catalog(false);
     blocked=[...document.body.children].filter(el=>el!==root&&!['SCRIPT','STYLE'].includes(el.tagName)).map(el=>[el,el.inert]);
     blocked.forEach(([el])=>{el.inert=true})
   }
   remember();renderNav();renderArticle();
   (id?article:input).focus({preventScroll:true});window.StudioOnboarding?.sync();
 }
 function close(){
   if(root.hidden)return;
   if(viewer.open)viewer.close();root.hidden=true;
   blocked.forEach(([el,value])=>{el.inert=value});blocked=[];
   const entry=document.querySelector('#guideButton');
   const target=opener?.isConnected&&opener.tagName!=='BODY'&&opener.getClientRects().length?opener:entry?.getClientRects().length?entry:document.querySelector('#duplexMenu > summary');
   target?.focus({preventScroll:true});
 }
 function go(action){
   if(!routes.has(action))return;
   close();
   // Navigation and isolated demonstrations only. Opening help never dispatches a task.
   if(typeof sim!=='undefined'&&sim)window.act('replay');
   window.act('close');window.act(action);
   requestAnimationFrame(()=>{
     const target=document.querySelector('#panel:not([hidden]) button, #loungeBar:not([hidden]) button, #galleryDock:not([hidden]) button')||document.querySelector(demos.has(action)?'#replay':'#guideButton');
     (target?.getClientRects().length?target:document.querySelector('#duplexMenu > summary'))?.focus({preventScroll:true})
   })
 }
 function onSearch(){if(composing)return;query=input.value;renderNav();if(query.trim())catalog(true)}
 input.addEventListener('input',onSearch);
 input.addEventListener('compositionstart',()=>{composing=true});input.addEventListener('compositionend',()=>{composing=false;onSearch()});
 root.addEventListener('click',e=>{
   const button=e.target.closest('button');if(!button)return;
   if(button.hasAttribute('data-guide-close'))close();
   else if(button.hasAttribute('data-guide-image-close'))viewer.close();
   else if(button.dataset.guideImage){viewer.querySelector('img').src='guide-'+button.dataset.guideImage+'.png';viewer.showModal()}
   else if(button.hasAttribute('data-guide-tour')){close();window.StudioOnboarding?.start()}
   else if(button.hasAttribute('data-guide-catalog'))catalog(root.dataset.catalog!=='true');
   else if(button.dataset.guideSpot){close();window.StudioOnboarding?.start(button.dataset.guideSpot)}
   else if(button.dataset.guidePractice){close();window.StudioOnboarding?.practice(button.dataset.guidePractice)}
   else if(button.hasAttribute('data-guide-clear')){query='';input.value='';renderNav();input.focus()}
   else if(button.dataset.guideTopic){current=button.dataset.guideTopic;catalog(false);renderNav();renderArticle(true)}
   else if(button.dataset.guideGo)go(button.dataset.guideGo)
 });
 window.addEventListener('keydown',e=>{
   if(root.hidden)return;
   e.stopImmediatePropagation();if(e.isComposing)return;
   if(e.key==='Escape'){e.preventDefault();if(viewer.open)viewer.close();else close();return}
   if(viewer.open)return;
   if(e.key==='Tab'){
     const focusable=[...root.querySelectorAll('button,input,summary,[tabindex="0"]')].filter(el=>!el.disabled&&el.getClientRects().length);
     const first=focusable[0],last=focusable.at(-1),active=document.activeElement;
     if(e.shiftKey&&(active===first||!focusable.includes(active))){e.preventDefault();last?.focus()}
     else if(!e.shiftKey&&(active===last||!root.contains(active))){e.preventDefault();first?.focus()}
   }
 },true);
 return {open,close,get isOpen(){return !root.hidden}};
})();
