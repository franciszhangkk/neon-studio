'use strict';
// This catalogue has no authority to spend real points. Native saves are
// acknowledged by the next book snapshot. Rehearsals have a separate book.
window.LifeShop=(()=>{
 const tabs={cats:'猫咪伙伴',weather:'天气',backdrop:'工作室远景',music:'工作音乐'};
 const {backdrops,defaultBackdrop,musicAlbums,musicTracks}=Ambience;
 const catalog={
   cats:['orange','tux','cream','smoke','calico','snowball','tabby','lihua','maine','cindy'],
   weather:['clear','rain','snow'],backdrop:backdrops.map(scene=>scene.id),music:musicTracks.map(track=>track.id)
 };
 const names={clear:'晴空',rain:'细雨',snow:'飘雪',...Object.fromEntries(backdrops.map(s=>[s.id,s.name])),
   ...Object.fromEntries(musicTracks.map(t=>[t.id,t.name]))};
 const traits={orange:'喜欢跟着人',tux:'慢热的小绅士',cream:'爱打瞌睡',smoke:'巡视小队长',calico:'什么都好奇',snowball:'安静陪伴',tabby:'精力充沛',
   lihua:'爱巡逻的狸花猫',maine:'大个子灰缅因',cindy:'戴银铃的大眼黑猫',
   ...Object.fromEntries(musicTracks.map(t=>[t.id,t.trait]))};
 const prices={tux:40,cream:60,smoke:80,calico:110,snowball:140,tabby:180,lihua:200,maine:220,cindy:240,rain:30,snow:60,
   ...Object.fromEntries(backdrops.filter(s=>s.price>0).map(s=>[s.id,s.price])),
   ...Object.fromEntries(musicTracks.map(t=>[t.id,t.price]))};
 let tab='cats',pending=null,source,trial='',volume=.28,frame,session=0;
 try{const n=localStorage.getItem('studioMusicVolume');if(n!==null&&Number.isFinite(+n))volume=Math.min(1,Math.max(0,+n))}catch{}
 const title=(b,id)=>names[id]||CompanionCats.name(id,b.leisure);
 const active=()=>panel==='shop'&&shopTab==='life';
 function state(b){
   const cat=!!b.leisure?.cat;
   const s={weather:'clear',music:'',owned:[],work:[],roof:[],prices,...b.life,backdrop:Ambience.selectedBackdrop(b.life)};
   if(cat&&!s.owned.includes('orange')){
     s.owned=[...s.owned,'orange'];s.roof=['orange',...s.roof].slice(0,3)
   }
   return s
 }
 const owned=(s,id)=>id==='clear'||id===defaultBackdrop||s.owned.includes(id);
 const place=(s,id)=>s.roof.includes(id)?'roof':s.work.includes(id)?'work':'store';
 function albumsFor(s){
   const byId=new Map(musicAlbums.map(a=>[a.id,a]));
   return musicAlbums.map(album=>{
     const ownedCount=album.tracks.filter(t=>owned(s,t.id)).length;
     const req=album.requires?byId.get(album.requires):null;
     const unlocked=!req||req.tracks.length>0&&req.tracks.every(t=>owned(s,t.id));
     const complete=album.tracks.length>0&&ownedCount===album.tracks.length;
     return {...album,ownedCount,total:album.tracks.length,unlocked,complete}
   })
 }
 function musicTrackLocked(s,id){
   const album=albumsFor(s).find(a=>a.tracks.some(t=>t.id===id));
   return !!album&&!album.unlocked
 }
 function demo(b){
   b.credits=1200;
   b.life={owned:['orange','cream','calico','tux','smoke','snowball','rain','sea','lofi'],
     roof:['orange','smoke','calico'],work:['cream','tux','snowball'],weather:'clear',backdrop:'sea',music:'',prices};
   b.decor.layout={};
   for(const k in b.decor.levels)b.decor.layout[k]={1:1,2:1,3:1};
   Object.assign(b.decor.layout.garden,{4:1,5:2,6:7,9:6});
 }
 function open(k){
   if(sim?.worldDemo)$('#toast').hidden=true;
   if(Object.hasOwn(catalog,k))tab=k;
   loungeOpen=false;panel='shop';shopTab='life';renderPanel()
 }
 function request(op,id){
   const b=data().book,s=state(b);
   if(!active()||pending||!sim&&!bridge)return;
   const q={op,id};
   if(op==='buy'){
     const price=s.prices[id];
     if(!Object.hasOwn(prices,id)||owned(s,id)||!Number.isSafeInteger(price)||price<=0||b.credits<price||
       catalog.cats.includes(id)&&!b.leisure?.cat||musicTrackLocked(s,id))return;
     q.price=price
   }else{
     if(!owned(s,id))return;
     if(['roof','work','store'].includes(op)){
       if(!catalog.cats.includes(id)||place(s,id)===op)return;
       if(op!=='store'&&s[op].length>=3)return toast('这里已经有 3 只猫，先收回一只吧')
     }else if(!catalog[op]?.includes(id)||s[op]===id)return
   }
   pending={q,source:sim};
   if(!sim){
     send('lifeChange',JSON.stringify(q));
     pending.timer=setTimeout(()=>{
       if(pending?.q!==q)return;
       pending=null;toast('未收到保存确认，请查看当前收藏');if(active())renderPanel(true)
     },5000);
     renderPanel(true);return
   }
   if(op==='buy'){b.credits-=q.price;s.owned=[...s.owned,id]}
   else if(['roof','work','store'].includes(op)){
     for(const k of ['roof','work'])s[k]=s[k].filter(v=>v!==id);
     if(op!=='store')s[op].push(id)
   }else s[op]=id;
   b.life=s;render()
 }
 function stop(){
   session++;trial='';Ambience.stop()
 }
 function settle(b){
   if(source!==sim){
     source=sim;clearTimeout(pending?.timer);pending=null;stop()
   }
   if(!pending)return;
   const s=state(b),{op,id}=pending.q;
   const done=op==='buy'?owned(s,id):['roof','work','store'].includes(op)?place(s,id)===op:s[op]===id;
   if(!done)return;
   clearTimeout(pending.timer);pending=null;
   if(op==='buy'){
     if(trial===id)stop();
     const a1=albumsFor(s).find(a=>a.id==='album1');
     const unlockedNext=a1?.tracks.some(t=>t.id===id)&&a1.complete;
     toast(unlockedNext?'已解锁「'+title(b,id)+'」· 专辑二《像素假日 Vol.2》已开放选购！':'已解锁「'+title(b,id)+'」')
   }
   else if(op!=='music')toast(title(b,id)+({roof:'来到天台',work:'来到工区',store:'回去休息了'}[op]||' · 已启用'))
 }
 function sync(){
   if(trial&&(!active()||tab!=='music'))stop()
 }
 function updateAudio(){
   const id=Ambience.playing,button=$('#lifeAudio');
   if(!id)trial='';
   if(button){
     button.classList.toggle('playing',!!id);
     button.title=id?names[id]+' · 打开播放控制':'工作音乐';
     button.setAttribute('aria-label',button.title)
   }
   for(const node of document.querySelectorAll('[data-do=lifeListen]')){
     const now=node.dataset.key===id;
     node.textContent=now?(trial?'停止试听':'停止'):node.dataset.preview?'试听 12 秒':'播放';
     node.closest('article').classList.toggle('playing',now)
   }
 }
 window.addEventListener('ambiencechange',updateAudio);
 async function listen(id){
   if(!active()||tab!=='music'||!catalog.music.includes(id)||pending)return;
   if(id===Ambience.playing){stop();return}
   const s=state(data().book),preview=!owned(s,id);
   trial=preview?id:'';
   Ambience.volume(volume);
   const order=++session,player=Ambience.play(id,preview);
   updateAudio();
   if(!preview&&s.music!==id)request('music',id);
   const ok=await player;
   if(order!==session)return;
   if(!ok){
     if(!Ambience.playing&&active()&&tab==='music')toast('音乐暂时无法播放，请再试一次');
     return
   }
 }
 function markup(b){
   const s=state(b),list=catalog[tab],cat=tab==='cats',audio=tab==='music';
   const desktopCats=new Set(b.desktopCats||['orange']);
   const have=list.filter(id=>owned(s,id)||cat&&desktopCats.has(id)).length;
   const buy=id=>{
     const cost=s.prices[id],missing=cost-b.credits;
     return btn('lifeBuy',missing>0?'还差 '+missing+' 分':cost+' 分解锁',id,'lifeBuy',!!pending||missing>0)
   };
   const albumList=audio?albumsFor(s):[];
   const album2Ready=albumList.find(a=>a.id==='album2')?.unlocked;
   const sub=cat?'天台 '+s.roof.length+'/3　工区 '+s.work.length+'/3　·　换区免费':
    audio?(album2Ready?'专辑二已解锁 · 全曲库共 10 首无缝循环母带，启动保持安静':'集齐专辑一 5 首后解锁专辑二选购 · 未解锁曲目支持试听 12 秒'):tab==='weather'?'天气由你选择，昼夜跟随本机时间':
    sim?'试玩期间各楼层同步，退出后恢复':'天台、工区、休息室与像素城市同步换景';
   const sfxMuted=!!window.StudioSFX?.muted;
   const toolbar=audio?'<label class="lifeVolume">音量<input aria-label="音乐音量" type="range" min="0" max="100" value="'+Math.round(volume*100)+'"><output>'+Math.round(volume*100)+'%</output></label>'+
     btn('lifeSfx',sfxMuted?'提示音：关':'提示音：开','','lifeLink'):
     tab==='backdrop'?btn('lifeView','看天台 ›','garden','lifeLink'):cat?btn('lifeView','看同屏 ›','both','lifeLink'):'';
   const renderTrack=(track,index,albumUnlocked)=>{
     const id=track.id,unlocked=owned(s,id),current=unlocked&&id===s.music;
     const name=escapeText(title(b,id));
     const no=String(index+1).padStart(2,'0');
     const media='<div class="record '+id+'"><i></i></div>';
     const buttons=btn('lifeListen','播放',id,'lifeSmall',!!pending).replace('<button ',unlocked?'<button ':'<button data-preview="yes" ')+
       (unlocked?'':albumUnlocked?buy(id):'<span class="albumLockedTag">需先集齐专辑一</span>');
     return '<article data-id="'+id+'" class="'+(current?'equipped':'')+(!albumUnlocked&&!unlocked?' trackLocked':'')+'">'+media+'<section><div><strong><span class="trackNo">'+no+'</span>'+name+'</strong>'+
       '<small>'+traits[id]+(current?' · 上次选择':'')+'</small></div><div class="lifeBtns">'+buttons+'</div></section></article>'
   };
   const tiles=audio?albumList.map(album=>{
     const prev=album.requires?albumList.find(a=>a.id===album.requires):null;
     const cur=prev?prev.ownedCount:0,tot=prev?prev.total:5;
     const pct=tot?Math.round(cur/tot*100):0;
     if(album.comingSoon){
       return '<div class="musicAlbum comingSoon'+(album.unlocked?' ready':'')+'" data-album="'+album.id+'">'+
         '<div class="musicAlbumHead"><div><strong>'+(album.unlocked?'✨ '+escapeText(album.title):'🔒 '+escapeText(album.title))+'</strong>'+
         '<small>'+escapeText(album.subtitle)+'</small></div>'+
         '<span class="albumPill'+(album.unlocked?' done':'')+'">'+(album.unlocked?'资格已就绪':'专辑一 '+cur+' / '+tot)+'</span></div>'+
         (album.unlocked?'':'<div class="albumBar"><i style="width:'+pct+'%"></i></div>')+'</div>'
     }
     const headTitle=(!album.unlocked?'🔒 ':album.requires?'✨ ':'')+escapeText(album.title);
     const headSub=!album.unlocked?'集齐专辑一全部 '+tot+' 首曲目后解锁选购（可提前试听 12 秒）':escapeText(album.subtitle);
     const pillText=!album.unlocked?'需集齐专辑一 '+cur+' / '+tot:
       album.complete?'✓ 已集齐 '+album.ownedCount+' / '+album.total:'已解锁 '+album.ownedCount+' / '+album.total;
     return '<div class="musicAlbum'+(!album.unlocked?' locked':album.requires?' unlockedBonus':'')+'" data-album="'+album.id+'">'+
       '<div class="musicAlbumHead"><div><strong>'+headTitle+'</strong><small>'+headSub+'</small></div>'+
       '<span class="albumPill'+(album.complete?' done':!album.unlocked?' lock':'')+'">'+pillText+'</span>'+
       (!album.unlocked?'<div class="albumBar"><i style="width:'+pct+'%"></i></div>':'')+'</div>'+
       '<div class="musicTrackList">'+album.tracks.map((track,idx)=>renderTrack(track,idx,album.unlocked)).join('')+'</div></div>'
   }).join(''):list.map(id=>{
     const unlocked=owned(s,id),current=unlocked&&(cat?place(s,id)!=='store':id===s[tab]);
     const name=escapeText(title(b,id));
     let buttons='',media='';
     if(cat){
       media='<canvas data-coat="'+id+'" width="136" height="124"></canvas>';
       if(!b.leisure?.cat)buttons=id==='orange'?'<small>默认赠送的桌面伙伴</small>'+btn('floorShop','解锁猫窝与天台互动 ›','cat','lifeBuy'):'<small>需猫窝</small>';
       else if(!unlocked)buttons=buy(id);
       else{
         const where=place(s,id);
         for(const [k,v] of [['roof','天台'],['work','工区'],['store','收回']]){
           if(k==='store'&&k===where)continue;
           const full=k!==where&&s[k]?.length>=3;
           buttons+=btn('lifeMove',v+(full?'满':''),k+'/'+id,k===where?'lifeOn':'lifeSmall',k===where||!!pending||full)
         }
       }
     }else{
       media='<canvas width="460" height="170" data-land="'+id+'"></canvas>';
       buttons=unlocked?btn('lifeSelect',current?'使用中':'使用',id,current?'lifeOn':'lifeSmall',!!pending||current):buy(id)
     }
     return '<article data-id="'+id+'" class="'+(current?'equipped':'')+'">'+media+'<section><div><strong>'+name+'</strong>'+
        (cat?'<small>'+traits[id]+'</small>':'')+'</div><div class="lifeBtns">'+buttons+'</div></section></article>'
   }).join('');
   return '<div class="lifePanel" data-tab="'+tab+'"><div class="lifeTabs">'+Object.entries(tabs).map(([key,v])=>
     btn('lifeTab',v,key,key===tab?'selected':'')).join('')+
     '<b class="lifeCoins">'+icon('coin')+(sim?'模拟 ':'')+b.credits+'</b></div>'+
     '<div class="lifeHelp"><b>收藏 '+have+' / '+list.length+'</b><span>'+sub+'</span>'+toolbar+'</div>'+
     '<div class="lifeTiles">'+tiles+'</div></div>'
 }
 function paint(b){
   const root=$('.lifePanel');
   if(!root)return;
   for(const c of root.querySelectorAll('[data-coat]'))CompanionCats.portrait(c,c.dataset.coat);
   const range=root.querySelector('input');
   if(range)range.oninput=()=>{
     volume=Number(range.value)/100;range.nextElementSibling.textContent=range.value+'%';
     Ambience.volume(volume);try{localStorage.setItem('studioMusicVolume',String(volume))}catch{}
   };
   updateAudio();
   const landscapes=[...root.querySelectorAll('[data-land]')];
   cancelAnimationFrame(frame);
   if(!landscapes.length)return;
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   let last=-Infinity;
   function draw(time){
     if(!root.isConnected)return;
     if(time-last>90){
       last=time;
       for(const c of landscapes){
         const weather=tab==='weather',id=c.dataset.land;
         const sky={...StudioGallery.sky,weather:weather?id:'clear'};
         const g=c.getContext('2d');g.imageSmoothingEnabled=false;
         Ambience.backdrop(g,c.width,c.height,reduced?0:time/1000,sky,weather?sky.backdrop:id)
       }
     }
     if(!reduced)frame=requestAnimationFrame(draw)
   }
   draw(performance.now())
 }
 function action(a,k){
   if(a==='lifeOpen'){open(k);return true}
   if(!active()||!a.startsWith('life'))return false;
   if(a==='lifeTab')open(k);
   if(a==='lifeBuy'&&catalog[tab].includes(k))request('buy',k);
   if(a==='lifeSelect'&&['weather','backdrop'].includes(tab))request(tab,k);
   if(a==='lifeMove'&&tab==='cats'){
     const [op,id]=k.split('/');
     if(['roof','work','store'].includes(op))request(op,id)
   }
   if(a==='lifeListen')listen(k);
   if(a==='lifeSfx'){
     const off=window.StudioSFX?.toggle?.();
     if(!off)window.StudioSFX?.play('choice');
     renderPanel(true)
   }
   if(a==='lifeView'){
     act('duplexReturn','garden');
     if(k==='garden')act('duplexView','rest')
   }
   return true
 }
 return {open,markup,paint,action,settle,sync,demo}
})();
