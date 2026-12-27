'use strict';

// This gallery belongs to a single open transcript. The native bridge resolves
// opaque IDs from that transcript, never paths passed by the DOM.
window.chatPictures=(()=>{
 let key='',token=null,items=[],observer,box,active='',scale=1,x=0,y=0,drag=null;
 const thumbnails=new Map(),waiting=new Set();
 const selector='#panel .chatPicture, #panel .chatVideo';
 const all=()=>Array.from(document.querySelectorAll(selector));
 const idFor=el=>el.dataset.picture||el.dataset.video;
 let ids=new Set();
 const post=(action,id='',large=false)=>bridge?.postMessage({action,token,value:id,large});
 const inBox=s=>box.querySelector(s);
 function clear(){
   if(box?.open)close();
   observer?.disconnect();items=[];ids.clear();thumbnails.clear();waiting.clear();
   key='';token=null
 }
 function draw(el,record){
   const frame=el.querySelector('.pictureFrame'),info=el.querySelector('small');
   if(!record.src){
     el.classList.add('missing');
     frame.textContent=el.dataset.video?'视频暂不可用':'图片暂不可用';
     info.textContent='重新加载';
     el.setAttribute('aria-label','重新加载 · '+el.querySelector('.pictureInfo span').textContent);
     return
   }
   const img=document.createElement('img');
   img.alt=el.querySelector('.pictureInfo span').textContent;
   img.draggable=false;
   img.src=record.src;
   frame.replaceChildren(img);
   if(el.dataset.video){
     const seconds=Math.max(0,Math.round(record.seconds));
     const pad=n=>String(n).padStart(2,'0');
     const badge=document.createElement('span');
     badge.className='videoTime';
     badge.textContent=(seconds>=3600?Math.floor(seconds/3600)+':':'')+pad(Math.floor(seconds/60)%60)+':'+pad(seconds%60);
     frame.append(badge);
     el.classList.add('videoReady');
     info.textContent=record.w+' × '+record.h+'  ·  播放';
     el.title='播放视频 · '+img.alt;
     el.setAttribute('aria-label',el.title);
     return
   }
   info.textContent=record.w+' × '+record.h+'  ↗';
   el.title='放大查看 · '+record.w+' × '+record.h
 }
 function load(el){
   const id=idFor(el);
   if(thumbnails.has(id)){draw(el,thumbnails.get(id));return}
   if(!waiting.has(id)&&ids.has(id)){
     waiting.add(id);
     post(el.dataset.video?'videoPoster':'conversationPicture',id)
   }
 }
 function mount(chat,reading){
   observer?.disconnect();
   if(key&&key!==reading?.key)clear();
   if(!chat||!reading?.body||reading.pictureToken!==reading.token)return;
   const buttons=all();
   if(!buttons.length){if(box?.open)close();return}
   if(token!==reading.token){
     key=reading.key;token=reading.token;
     thumbnails.clear();waiting.clear()
   }
   ids=new Set(buttons.map(idFor));
   items=Array.from(new Set(buttons.map(b=>b.dataset.picture).filter(Boolean)));
   if(active&&!items.includes(active))close();
   if(box?.open&&box.dataset.token!==String(token)){
     box.dataset.token=String(token);
     post('conversationPicture',active,true)
   }
   observer=new IntersectionObserver(entries=>{
     for(const e of entries)if(e.isIntersecting&&e.target.isConnected){
       observer.unobserve(e.target);load(e.target)
     }
   },{root:chat,rootMargin:'180px 0px'});
   for(const el of buttons){
     if(thumbnails.has(idFor(el)))load(el);
     else observer.observe(el)
   }
 }
 function receive(record){
   if(record.token!==token||!ids.has(record.id))return;
   if(record.src&&!/^data:image\/(?:png|jpeg);base64,/.test(record.src))return;
   if(record.large){
     if(active!==record.id||!box?.open)return;
     if(record.src)inBox('img').src=record.src;
     inBox('.pictureSize').textContent=record.src?record.w+' × '+record.h:'暂时只能查看缩略图';
     return
   }
   waiting.delete(record.id);
   thumbnails.set(record.id,record);
   if(thumbnails.size>12)thumbnails.delete(thumbnails.keys().next().value);
   for(const b of all())if(idFor(b)===record.id)draw(b,record);
   if(active===record.id&&box?.open&&!inBox('img').hasAttribute('src')&&record.src)inBox('img').src=record.src
 }
 function pose(){
   const stage=inBox('.pictureStage'),img=inBox('img');
   const dx=Math.max(0,(img.width*scale-stage.clientWidth)/2);
   const dy=Math.max(0,(img.height*scale-stage.clientHeight)/2);
   x=Math.max(-dx,Math.min(dx,x)); y=Math.max(-dy,Math.min(dy,y));
   img.style.transform='translate('+x+'px,'+y+'px) scale('+scale+')';
   stage.classList.toggle('zoomed',scale>1);
   inBox('[data-photo=zoom]').textContent=Math.round(scale*100)+'%';
   inBox('[data-photo=out]').disabled=scale<=1;
   inBox('[data-photo=in]').disabled=scale>=6
 }
 function zoom(next,px=0,py=0){
   next=Math.min(6,Math.max(1,next));
   x=px-(px-x)*next/scale;y=py-(py-y)*next/scale;
   scale=next;pose()
 }
 function close(){
   active='';drag=null;
   if(box){box.close();inBox('img').removeAttribute('src')}
 }
 function show(id){
   if(!items.includes(id))return;
   if(!box)create();
   const button=all().find(b=>b.dataset.picture===id);
   active=id;scale=1;x=y=0;
   const low=thumbnails.get(id),img=inBox('img');
   img.removeAttribute('src');
   if(low?.src)img.src=low.src;
   img.alt=button.querySelector('.pictureInfo span').textContent;
   inBox('.pictureTitle').textContent=img.alt;
   inBox('.pictureSize').textContent='载入大图…';
   inBox('.picturePage').textContent=(items.indexOf(id)+1)+' / '+items.length;
   for(const b of box.querySelectorAll('.pictureStep'))b.hidden=items.length<2;
   box.dataset.token=String(token);
   if(!box.open)box.showModal();
   pose();post('conversationPicture',id,true)
 }
 function step(delta){
   for(let n=1;n<=items.length;n++){
     const id=items[(items.indexOf(active)+delta*n+items.length)%items.length];
     if(thumbnails.get(id)?.src!==''){show(id);return}
   }
 }
 function create(){
   box=document.createElement('dialog');box.id='pictureViewer';
   box.setAttribute('aria-label','图片预览');
   const tool=(key,title,content,extra='')=>'<button type="button" class="'+extra+'" data-photo="'+key+
     '" aria-label="'+title+'" title="'+title+'">'+content+'</button>';
   box.innerHTML='<div class="pictureBar"><span class="pictureTitle"></span><span class="pictureSize"></span>'+
     tool('close','关闭预览 · Esc',icon('close'))+'</div>'+
     '<div class="pictureStage"><img draggable="false" alt=""></div>'+
     '<div class="pictureControls">'+tool('prev','上一张','‹','pictureStep')+
     '<span class="picturePage"></span>'+tool('next','下一张','›','pictureStep')+
     '<i></i>'+tool('out','缩小',icon('minus'))+tool('zoom','适应窗口','100%')+tool('in','放大',icon('plus'))+'</div>';
   document.body.append(box);
   const stage=inBox('.pictureStage'),img=inBox('img');
   img.addEventListener('load',pose);
   box.addEventListener('cancel',e=>{e.preventDefault();close()});
   box.addEventListener('click',e=>{
     const cmd=e.target.closest('[data-photo]')?.dataset.photo;
     if(e.target===box||e.target===stage||cmd==='close')close();
     else if(cmd==='in')zoom(scale*1.4);
     else if(cmd==='out')zoom(scale/1.4);
     else if(cmd==='zoom')zoom(1);
     else if(cmd==='prev'||cmd==='next')step(cmd==='next'?1:-1)
   });
   document.addEventListener('keydown',e=>{
     if(!box.open)return;
     e.stopImmediatePropagation();
     if(e.key==='Escape'){e.preventDefault();close()}
     else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowRight'?1:-1)}
     else if(e.key==='+'||e.key==='=')zoom(scale*1.4);
     else if(e.key==='-')zoom(scale/1.4);
     else if(e.key==='0')zoom(1)
   },true);
   stage.addEventListener('wheel',e=>{
     e.preventDefault();
     const rect=stage.getBoundingClientRect();
     zoom(scale*Math.exp(-e.deltaY*.008),e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2)
   },{passive:false});
   img.ondblclick=()=>zoom(scale>1?1:2);
   img.onpointerdown=e=>{
     if(scale<=1)return;
     drag={x:e.clientX-x,y:e.clientY-y};img.setPointerCapture(e.pointerId)
   };
   img.onpointermove=e=>{if(drag){x=e.clientX-drag.x;y=e.clientY-drag.y;pose()}};
   img.onlostpointercapture=()=>{drag=null};
   window.addEventListener('resize',()=>{if(box.open)pose()})
 }
 document.addEventListener('click',e=>{
   const button=e.target.closest(selector);
   if(!button)return;
   const id=idFor(button);
   if(!ids.has(id))return;
   if(button.classList.contains('missing')){
     thumbnails.delete(id);button.classList.remove('missing');
     button.querySelector('.pictureFrame').textContent='正在重新加载…';load(button)
   }else if(button.dataset.video)post('playVideo',id);
   else if(thumbnails.get(id)?.src)show(id)
 });
 return {mount,clear,receive,close}
})();
window.closeStudioVideo=()=>send('closeVideo');
