'use strict';
// Each print is rendered from a fixed frame of the same animation used on the
// map. Only the name and delivery dates are saved, never screenshots or text.
const catJournal=(()=>{
 let editing=false,printedSky;
 const snapshots=new Map();
 function print(c){
   const kind=c.dataset.print,story=catStory(kind);
   if(!snapshots.has(kind)){
     const shot=document.createElement('canvas');
     shot.width=418;shot.height=287;
     CatLounge.draw(shot.getContext('2d'),kind==='home'?11:1,{kind,u:.42},story.day,3,printedSky);
     snapshots.set(kind,shot)
   }
   const crops={home:[218,127,178,105],yarn:[77,130,205,122],perch:[234,0,180,107],friend:[83,104,279,165]};
   c.getContext('2d').drawImage(snapshots.get(kind),...crops[kind],0,0,c.width,c.height)
 }
 function markup(dock,l){
   if(editing&&dock.querySelector('#catNameInput'))return;
   const days=l.catDays||0,name=escapeText(l.catName||'年糕');
   const next=catStories.find(s=>s.day>days);
   const chosen=catStory(loungeFocus)||catStories[0];
   const count=catStories.filter(s=>s.day<=days).length;
   const milestones=catStories.map(s=>btn('catDay',s.day?s.day+' 天':'入住',String(s.day),s.day===days?'active':'')).join('');
   const cards=catStories.map(s=>{
     const locked=s.day>days;
     const state=locked?' locked':chosen===s?' playing':'';
     const image=locked?'<span class="lockedPrint">'+icon('lock')+'第 '+s.day+' 天</span>':
      '<canvas width="226" height="134" data-print="'+s.kind+'"></canvas>';
     return btn('catMoment',image+'<strong>'+s.title+'</strong>',s.kind,'memoryCard'+state,locked)
   }).join('');
   const label=editing?'<div class="nameEditor"><input id="catNameInput" value="'+name+'" aria-label="猫咪名字，最多八个字" autocomplete="off">'+
      btn('saveCatName','保存','','link')+btn('cancelCatName','取消','','link')+'</div>':
      '<div class="catIdentity"><strong>'+name+'</strong>'+btn('renameCat','改名','','link')+'</div>';
   const summary=next?'再有 '+(next.day-days)+' 个交付日，解锁「'+next.title+'」':'奶牛猫也在猫窝安家了';
   const body='<div class="flex journalTop">'+btn('lounge','‹ 休息区','','link')+'<h2>猫咪日记</h2><span>'+count+' / 4</span></div>'+
     label+'<div class="catCount">累计交付 '+days+' 天'+(sim?.loungeDemo?' · 模拟进度':'')+'</div>'+
     (sim?.loungeDemo?'<div class="tabs" aria-label="模拟猫窝交付天数">'+milestones+'</div>':'')+
     '<div class="catCards">'+cards+'</div><p class="journalNote" aria-live="polite">'+chosen.note+'</p>'+
     '<div class="journalEnd">'+summary+'</div>';
   if(dock.dataset.content===body&&printedSky===StudioGallery.sky)return;
   if(printedSky!==StudioGallery.sky){snapshots.clear();printedSky=StudioGallery.sky}
   dock.dataset.content=body;dock.innerHTML=body;
   dock.querySelectorAll('canvas[data-print]').forEach(print)
 }
 function show(key=''){
   const l=data().book.leisure;
   if(!l.cat)return openLeisureShop();
   const days=l.catDays||0;
   const story=key?catStory(key):catStories.filter(s=>s.day<=days).at(-1);
   if(!story||story.day>days)return;
   editing=false;showLounge(story.kind)
 }
 function day(key){
   const story=catStories.find(s=>String(s.day)===key);
   if(!sim?.loungeDemo||!sim.book.leisure.cat||!story)return;
   sim.book.leisure.catDays=story.day;
   render();show(story.kind)
 }
 function edit(open){
   if(!loungeOpen||!catStory(loungeFocus)||!data().book.leisure.cat)return;
   editing=open;loungeControls();
   if(open){const input=$('#catNameInput');input.focus();input.select()}
 }
 function save(){
   const input=$('#catNameInput');
   if(!input||!editing||!loungeOpen||!data().book.leisure.cat)return;
   const name=input.value.trim();
   const chars=Array.from(new Intl.Segmenter('zh',{granularity:'grapheme'}).segment(name));
   // Mirror StudioBook.renameCat in the offline demo, including joined emoji.
   const invalid=({segment:s})=>{
     if(/^[\p{M}\p{Cf}]/u.test(s))return true;
     const text=/^\p{Emoji}/u.test(s)&&!s.endsWith('\u200D')?s.replaceAll('\u200D',''):s;
     return /[<>&"'`\u2800\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/u.test(text.replace(/\p{Variation_Selector}/gu,''))
   };
   if(!name||chars.length>8||chars.some(invalid)){
     toast('请使用 1 至 8 个字，可包含表情');input.focus();return
   }
   if(sim)sim.book.leisure.catName=name;
   else if(name!==live.book.leisure.catName)send('catName',name);
   edit(false)
 }
 return {markup,show,day,edit,save,leave(){editing=false}}
})();
