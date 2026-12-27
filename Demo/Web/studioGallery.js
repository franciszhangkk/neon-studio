'use strict';
// The display uses the same receipts on the floor and in the close-up. The
// rehearsal owns a separate ledger. The clock always comes from this Mac.
window.StudioGallery=(()=>{
 const phases={dawn:'晨曦',day:'白昼',sunset:'黄昏',night:'夜晚'};
 const weather={clear:'晴',rain:'雨',snow:'雪'};
 const phaseTint={dawn:'#ffaaa7',day:'#ffe5a4',sunset:'#ff9359',night:'#769afe'};
 const size=6;
 let open=false,entries=[],current=0,tracked='',source=null;
 let forecast='clear',backdrop,sky=null,prior=null,mix=1,due=0,flash=0;
 let album=false,achTab=false,achIndex=0,detail=false,selectedPhoto='';
 const photos=()=>Polaroids.pictures();
 const photoIndex=()=>{
   const list=photos(),index=list.findIndex(p=>p.id===selectedPhoto);
   return index<0?0:list.length-1-index
 };
 function pickPhoto(i,zoom){
   const p=photos()[photos().length-1-i];
   if(!p)return;
   album=true;detail=zoom;selectedPhoto=p.id;
   if(open)controls()
 }
 function selectAlbum(value){
   achTab=false;album=value;detail=false;selectedPhoto=photos().at(-1)?.id||'';controls()
 }
 function selectAchievements(){
   achTab=true;album=false;detail=false;
   const slots=window.StudioGrowth?.cabinetSlots?.(data().book)||[];
   const readyIdx=slots.findIndex(s=>s.claimable);
   if(readyIdx>=0)achIndex=readyIdx;
   controls()
 }
 function selectAch(i){
   achIndex=((Number(i)||0)%size+size)%size;
   flash=1;
   window.StudioSFX?.play?.('page');
   controls()
 }
 function sparkle(){flash=1}
 function refreshPhotos(){
   if(!open)return;
   if(album&&!detail&&photoIndex()<=size)selectedPhoto=photos().at(-1)?.id||'';
   controls()
 }
 function caption(p){
   return escapeText(p.a.name)+' × '+escapeText(p.b.name)
 }
 function photoControls(title){
   const dock=$('#galleryDock'),shelf=$('#caseSlots'),viewer=$('#printViewer');
   const list=photos(),total=list.length;
   if(!list.some(p=>p.id===selectedPhoto)){selectedPhoto=list.at(-1)?.id||'';detail=false}
   const i=total?photoIndex():0,shot=list[total-i-1],pg=Math.floor(i/size);
   const pages=Math.max(1,Math.ceil(total/size));
   const group=list.slice(Math.max(0,total-(pg+1)*size),total-pg*size).reverse();
   const num=n=>String(n).padStart(3,'0');
   let body=title;
   if(!shot){
     body+='<div class="emptyCase"><b>等第一张合影</b><p>两位同事达到五心后，在同一层休息时可以拍立得合影。快门响起后，照片会自动放进这里。</p></div>';
     if(!sim)body+=btn('photoDemo',icon('play')+' 试玩拍立得相册','','galleryPlay')
   }else{
     const d=String(shot.day),time=new Date(shot.at*1000);
     const stamp=d.slice(0,4)+' · '+d.slice(4,6)+' · '+d.slice(6)+'　'+String(time.getHours()).padStart(2,'0')+':'+String(time.getMinutes()).padStart(2,'0');
     body+='<div class="printInfo"><div class="printNo">Nº '+num(total-i)+'<span aria-label="五心">♥ ♥ ♥ ♥ ♥</span></div>'+
       '<strong>'+caption(shot)+'</strong><time>'+stamp+'</time>'+
       '<div class="printPlace">'+Polaroids.rooms[shot.room]+'<span>'+Polaroids.phases[shot.phase]+' · '+Polaroids.weathers[shot.weather]+'</span></div></div>';
     if(detail){
       body+='<div class="caseNav">'+btn('flipPhoto','‹ 上一张','-1','',!i)+'<span>'+(i+1)+' / '+total+'</span>'+
         btn('flipPhoto','下一张 ›','1','',i+1===total)+'</div>'+btn('photoGrid','回到全部合影','','galleryPlay')+
         btn('deletePhoto','删除这张合影',shot.id,'galleryDanger')
     }else{
       body+='<div class="caseNav">'+btn('photoPage','‹ 上一柜',String(pg-1),'',!pg)+'<span>'+(pg+1)+' / '+pages+'</span>'+
         btn('photoPage','下一柜 ›',String(pg+1),'',pg+1>=pages)+'</div>'+
         btn('viewPhoto','放大看这张',shot.id,'galleryPlay')+
         btn('deletePhoto','删除这张合影',shot.id,'galleryDanger')
     }
   }
   body+='<p class="albumHint">'+(sim?'试玩相册 · 不影响正式收藏':detail?'左右方向键翻看 · Esc 返回':'点一张拍立得放大查看')+'</p>';
   const signature=JSON.stringify([body,selectedPhoto,group.map(v=>v.id)]);
   if(dock.dataset.content===signature)return;
   dock.dataset.content=signature;dock.innerHTML=body;
   shelf.hidden=detail;viewer.hidden=!detail;
   if(detail){
     viewer.innerHTML=btn('photoGrid','<canvas width="744" height="648"></canvas>','','largePrint',false,'收起合影，回到相册');
     Polaroids.render(viewer.querySelector('canvas'),shot)
   }else{
     shelf.innerHTML=group.map((p,j)=>btn('viewPhoto','<canvas width="372" height="324"></canvas>',p.id,
       'shelfPrint'+(p.id===selectedPhoto?' chosen':''),false,'合影 '+(total-pg*size-j)+' '+p.a.name+'和'+p.b.name+'，点击放大')).join('');
     shelf.querySelectorAll('canvas').forEach((canvas,j)=>Polaroids.render(canvas,group[j]))
   }
 }
 document.addEventListener('keydown',e=>{
   if(!open||!album||!detail||e.isComposing||e.altKey||e.metaKey||e.ctrlKey)return;
   if(!['ArrowLeft','ArrowRight','Escape'].includes(e.key))return;
   e.preventDefault();e.stopImmediatePropagation();
   if(e.key==='Escape'){detail=false;controls()}
   else pickPhoto(photoIndex()+(e.key==='ArrowLeft'?-1:1),true)
 },true);
 window.addEventListener('cast-loaded',()=>{
   if(open&&album){$('#galleryDock').dataset.content='';controls()}
 });
 const page=()=>Math.floor(current/size);
 const slice=()=>entries.slice(page()*size,(page()+1)*size);
 const itemAt=index=>TrophyCabinet.items[entries[index].type];
 const project=e=>escapeText(roomName(data(),e.studio));
 const skyMark=()=>{
   const art={
     sun:'M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0',
     moon:'M20 15A9 9 0 0 1 9 3a9.4 9.4 0 1 0 11 12ZM17 3v5m-2.5-2.5h5',
     rain:'M5 15a4.5 4.5 0 0 1-.1-9 6 6 0 0 1 11.4 2A4 4 0 0 1 20 15M9 14l-2 5m7-5-3 8m8-8-2 5',
     snow:'M12 1v22M3 7l18 10M3 17 21 7M9 3l3 3 3-3M9 21l3-3 3 3M3 10l4-1-1-4M18 19l-1-4 4-1M3 14l4 1-1 4M18 5l-1 4 4 1'
   };
   const kind=sky.weather==='clear'?sky.phase==='night'?'moon':'sun':sky.weather;
   return '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+art[kind]+'"/></svg>'
 };
 function updateSky(){
   const date=new Date(),next=StudioCollection.skyAt(date,forecast);
   due=date.getTime()+15000-date.getTime()%15000;
   next.backdrop=backdrop;
   if(next.phase===sky?.phase&&next.weather===sky.weather&&next.backdrop===sky.backdrop)return;
   // Switch all windows on the same frame. Only daylight and weather fade.
   prior=sky?.backdrop===next.backdrop?sky:null;sky=next;mix=prior?0:1;
   const button=$('#skyButton'),label=phases[sky.phase]+' · '+weather[sky.weather];
   button.innerHTML=skyMark()+'<span>'+label+'</span>';
   button.title=label+' · 昼夜跟随本机时间，点击选择天气';
   button.setAttribute('aria-label',button.title);
   button.style.color=sky.weather==='snow'?'#cfedff':sky.weather==='rain'?'#85d8ff':sky.phase==='night'?'#c3c1ff':phaseTint[sky.phase];
   if(open)controls()
 }
 function sync(d){
   const life=d.book.life,choice=life?.weather;
   backdrop=Ambience.selectedBackdrop(life);
   forecast=Object.hasOwn(weather,choice)&&Array.isArray(life.owned)&&life.owned.includes(choice)?choice:'clear';
   const next=StudioCollection.entries(d.book);
   // Live feeds replace the model object on each poll. Keep the selected
   // project even when completed receipts arrive out of timestamp order.
   if(source!==sim){current=0;tracked='';album=false;achTab=false;detail=false;selectedPhoto=''}
   const index=next.findIndex(e=>e.studio===tracked);
   current=index>=0?index:Math.max(0,Math.min(current,next.length-1));
   entries=next;tracked=entries[current]?.studio||'';
   source=sim;
   updateSky();
   if(open)controls()
 }
 function reward(book){
   const old=new Map(entries.map(e=>[e.studio,e.level]));
   const change=StudioCollection.entries(book).find(e=>(old.get(e.studio)||0)<e.level);
   if(!change)return '';
   const name=TrophyCabinet.items[change.type].name;
   return change.level===1?'收藏柜新增「'+name+'」':name+' 升到 '+change.level+' 星'
 }
 function controls(){
   if(!open)return;
   const settings='<div class="skyLabel"><b>'+phases[sky.phase]+' · '+weather[sky.weather]+'</b><span>昼夜跟随本机时间</span></div>'+
     '<div class="skyChoices">'+btn('sky','选择天气 ›','','active')+'</div>';
   const dock=$('#galleryDock'),e=entries[current],item=e&&itemAt(current);
   const n=Math.max(1,Math.ceil(entries.length/size)),p=page();
   const newAch=window.StudioGrowth?.unclaimedTrophyCount?.(data().book)||0;
   const title='<div class="caseTitle"><h2>办公室收藏柜</h2><span class="spacer"></span>'+btn('original',icon('close'),'','exitSky',false,'关闭收藏柜')+'</div>'+
     '<div class="caseTabs">'+btn('caseTab','纪念品 '+entries.length,'trophies',!album&&!achTab?'chosen':'')+
     btn('caseTab','拍立得 '+photos().length,'prints',album?'chosen':'')+
     btn('caseTab','成就'+(newAch?' ✦'+newAch:''),'achievements',achTab?'chosen':'')+'</div>';
   if(album){photoControls(title);return}
   if(achTab){
     $('#printViewer').hidden=true;$('#caseSlots').hidden=false;
     const slots=window.StudioGrowth?.cabinetSlots?.(data().book)||[];
     const body=title+(window.StudioGrowth?.trophyDetailMarkup?.(data().book,achIndex)||'');
     const sig=JSON.stringify([body,achIndex,slots.map(s=>[s.level,s.readyStars])]);
     if(dock.dataset.content===sig)return;
     dock.dataset.content=sig;dock.innerHTML=body;
     const canvas=dock.querySelector('canvas');
     if(canvas&&slots[achIndex])TrophyCabinet.portrait(canvas.getContext('2d'),1,slots[achIndex]);
     $('#caseSlots').innerHTML=slots.map((slot,i)=>{
       const state=slot.level>0?slot.level+' 星':(slot.claimable?'可点亮':'未点亮');
       const label=slot.name+'（'+slot.subtitle+'）· '+state;
       return '<button data-do="exhibitAch" data-key="'+i+'" class="achSlot'+(slot.claimable?' claimable':'')+'" aria-label="'+label+'" aria-pressed="'+(i===achIndex)+'" title="'+label+'"></button>'
     }).join('');
     return
   }
   $('#printViewer').hidden=true;$('#caseSlots').hidden=false;
   const slotInfo=e?'<div class="relic"><canvas width="96" height="80"></canvas><div><strong>'+item.name+'</strong>'+
      '<span class="caseStars" aria-label="'+e.level+' 星">'+'★'.repeat(e.level)+'<i>'+'★'.repeat(3-e.level)+'</i></span></div></div>'+
      '<h3 title="'+project(e)+'">'+project(e)+'</h3><p class="relicNote">'+item.note+'</p>'+
      '<div class="relicProgress"><span>已交付 '+e.count+' 次</span><span>'+(e.next?'再交付 '+(e.next-e.count)+' 次升星':'已集齐三星')+'</span></div>'+
      '<div class="relicLine"><i style="width:'+Math.min(100,e.count/(e.next||7)*100)+'%"></i></div>':
      '<div class="emptyCase"><b>等第一件纪念品</b><p>项目首次交付后，纪念品会自动入柜。交付满 3 次和 7 次还会升星。</p></div>';
   const nav='<div class="caseNav">'+btn('casePage','‹ 上一柜',String(p-1),'',!p)+'<span>'+(p+1)+' / '+n+'</span>'+
      btn('casePage','下一柜 ›',String(p+1),'',p+1>=n)+'</div>';
   const cta=sim?.galleryDemo?btn('galleryDeliver','模拟交付 +1','','galleryPlay'):
      btn('cabinetDemo',icon('play')+'免费试玩收藏柜','','galleryPlay');
   const body=title+slotInfo+nav+settings+cta;
   if(dock.dataset.content===body)return;
   dock.dataset.content=body;dock.innerHTML=body;
   if(e)TrophyCabinet.portrait(dock.querySelector('canvas').getContext('2d'),1,e);
   $('#caseSlots').innerHTML=slice().map((slot,i)=>{
     const id=p*size+i;
     const label=project(slot)+' · '+itemAt(id).name+' · '+slot.level+' 星';
     return '<button data-do="exhibit" data-key="'+id+'" aria-label="'+label+'" aria-pressed="'+(id===current)+'" title="'+label+'"></button>'
   }).join('')
 }
 function select(i){
   if(!entries[i])return;
   current=i;tracked=entries[i].studio;flash=1;controls()
 }
 function show(value){
   open=value;
   $('#view').classList.toggle('exhibiting',open);
   $('#caseSlots').hidden=$('#galleryDock').hidden=!open;
   if(!open){$('#printViewer').hidden=true;$('#galleryDock').dataset.content='';album=false;achTab=false;detail=false;selectedPhoto=''}
   $('#skyDock').hidden=true;
   if(open){
     panel='';loungeOpen=false;scene.zoom('original');renderPanel();
     controls()
   }
   renderTutorial()
 }
 function demo(withPhotos=false){
   loungeDemo();
   sim.galleryDemo=true;sim.followed=true;
   const names=['星港计划','珊瑚观测站','夜航短片','森光书房','像素游戏厅','轨道实验室','星河邮局','海风小岛'];
   const now=Date.now()/1000;
   for(const [i,count] of [2,7,4,1,3,9,1,2].entries()){
     const studio='display'+i;sim.names[studio]=names[i];sim.book.themes[studio]=i%5;
     for(let j=0;j<count;j++)receipt(studio,now-(9-i)*86400+j*600)
   }
   sim.book.polaroids=Polaroids.samples();
   sim.book.metrics={maxDailyTokens:2_400_000,maxTaskDurationSec:1200,hasNightDelivery:true,nightDeliveries:6,claimedTrophies:['tok_1','del_1','del_2','tower_1']};
   render();select(0);show(true);
   if(withPhotos)selectAlbum(true)
 }
 function receipt(studio,at){
   const id='model-'+studio,turn='r'+sim.book.parcels.length;
   sim.book.parcels.unshift({studio,id,turn,key:id+'/'+turn,read:true,source:'codex',at,assistants:0});
   sim.book.credits+=10
 }
 function action(name,key){
   switch(name){
   case 'cabinet':show(true);return true;
   case 'cabinetDemo':demo(new URLSearchParams(location.search).get('album')==='1');return true;
   case 'photoDemo':demo(true);return true;
   case 'caseTab':if(open){if(key==='achievements')selectAchievements();else selectAlbum(key==='prints')}return true;
   case 'photoPage':if(open&&album)pickPhoto(Number(key)*size,false);return true;
   case 'flipPhoto':if(open&&album&&detail)pickPhoto(photoIndex()+Number(key),true);return true;
   case 'photoGrid':if(open&&album){detail=false;controls()}return true;
   case 'deletePhoto':
     if(open&&album&&key){
       if(sim){
         sim.book.polaroids=(sim.book.polaroids||[]).filter(p=>p.id!==key);
         detail=false;controls();toast('已删除这张试玩合影')
       }else{send('deletePhoto',key);detail=false;toast('正在删除这张合影')}
     }
     return true;
   case 'viewPhoto':{
     const index=photos().findIndex(v=>v.id===key);
     if(index>=0){
       if(!open)show(true);
       pickPhoto(photos().length-1-index,true)
     }
     return true
   }
   case 'casePage':if(open)select(Number(key)*size);return true;
   case 'exhibit':if(open)select(Number(key));return true;
   case 'exhibitAch':if(open&&achTab)selectAch(Number(key));return true;
   case 'galleryDeliver':
     if(open&&sim?.galleryDemo&&entries[current]){
       const before=entries[current].level;
       receipt(entries[current].studio,Date.now()/1000);render();flash=1;
       toast(entries[current].level>before?'纪念品升到 '+entries[current].level+' 星！':'模拟交付完成　+10 积分')
     }
     return true;
   case 'sky':
     if(open)show(false);
     if(window.LifeShop)LifeShop.open('weather');
     else toast('请在完整工作室里选择天气');
     return true
   }
   if(open)show(false);
   return false
 }
 function advance(dt,reduced){
   if(Date.now()>=due||Date.now()<due-15000)updateSky();
   mix=reduced?1:Math.min(1,mix+dt*1.55);
   if(mix===1)prior=null;
   flash=reduced?0:Math.max(0,flash-dt)
 }
 function view(g,t,w,h,x,place){
   if(prior)Ambience.backdrop(g,w,h,t,prior,prior.backdrop,x,place);
   g.save();
   if(prior)g.globalAlpha*=mix*mix*(3-2*mix);
   Ambience.backdrop(g,w,h,t,sky,sky.backdrop,x,place);
   g.restore()
 }
 function gradient(g,y,h,...colors){
   const p=g.createLinearGradient(0,y,0,y+h);
   colors.forEach((c,i)=>p.addColorStop(i/(colors.length-1),c));return p
 }
 function glow(g,x,y,w,h,color){
   g.save();g.translate(x,y);g.scale(w,h);
   const r=g.createRadialGradient(0,0,0,0,0,1);
   r.addColorStop(0,color);r.addColorStop(1,color.slice(0,7)+'00');
   g.fillStyle=r;g.fillRect(-1,-1,2,2);g.restore()
 }
 function office(g,t,start,end,bays,scale,y0,height,x0,width){
   const left=start*418,w=(end-start)*418;
   if(!w)return;
   g.save();
   if(y0+107*scale>0&&y0<height){
     const above=Math.max(0,y0/scale);
     // Compose a single panorama across the visible glass, even when the
     // camera is between columns. Keep the landmark clear of the nearest bar.
     const origin=-x0/scale,span=width/scale;
     g.save();g.translate(origin,-above);
     view(g,t,span,103+above,origin,x=>{
       const delta=(x+origin-27)/139,dist=(delta-Math.round(delta))*139;
       return Math.abs(dist)<18?x+(dist<0?-18:18)-dist:x
     });
     g.restore();
     for(let x=left+24;x<left+w;x+=139){
       g.fillStyle='#061328';g.fillRect(x,0,7,105);
       g.fillStyle='#70caff88';g.fillRect(x+4,0,1,103)
     }
     g.fillStyle='#b2eaff77';g.fillRect(left,102,w,1)
   }
   // Extension wings have a second inset strip, above the instrument panel.
   for(let i=start;i<end;i++)if(bays[i].wing&&y0+254*scale>0&&y0+168*scale<height){
     g.save();g.translate(i*418+43,168);
     view(g,t,332,86,i*418+43);
     for(const x of [0,79,246,326]){
       g.fillStyle='#0e162a';g.fillRect(x,0,7,86);
       g.fillStyle='#6280a2';g.fillRect(x+2,0,1,86)
     }
     g.restore()
   }
   // Cast daylight from the windows onto walls and polished floors.
   for(const env of prior?[prior,sky]:[sky]){
     g.save();g.globalAlpha=env===sky?mix:1-mix;
     const clear=env.weather==='clear',dark=env.phase==='night';
     const hue=clear?phaseTint[env.phase]:env.weather==='rain'?'#6096de':'#bce5ff';
     const strength=dark?'1e':clear?'59':'37';
     for(const y of [104,1045]){
       if(y0+(y+810)*scale<0||y0+y*scale>height)continue;
       g.fillStyle=gradient(g,y,640,hue+strength,hue+'13',hue+'04',hue+'10');
       g.fillRect(left,y,w,640);
       if(!dark&&clear){
         const slope=env.phase==='sunset'?-158:env.phase==='dawn'?177:50;
         g.fillStyle=gradient(g,y,560,hue+'23',hue+'0f',hue+'00');
         for(let i=start;i<end;i++){
           const x=i*418+130;
           for(const d of [0,108]){
             g.beginPath();g.moveTo(x+d,y);g.lineTo(x+d+86,y);
             g.lineTo(x+d+125+slope,y+560);g.lineTo(x+d+slope,y+560);g.fill()
           }
         }
       }
     }
     for(let i=start;i<end;i++){
       if(!bays[i].room)continue;
       if(dark||!clear)for(const x of [120,304])for(const y of [333,482])
         glow(g,i*418+x,y,78,53,dark?'#ffb1403b':'#ffb05830');
       glow(g,i*418+206,680,180,34,hue+'2e')
     }
     g.restore()
   }
   g.restore()
 }
 function cabinet(g,t,start,scale,y0,height){
   // Depth-sorted trophy cabinet in the lobby (base y = 808): actors walking
   // along the upper corridor (y ~ 709-713) pass physically behind it.
   if(start<2&&y0+809*scale>0&&y0+674*scale<height){
     g.save();
     g.translate(291,673);g.scale(202/480,202/480);
     g.fillStyle='#130e22';g.fillRect(0,0,480,320);
     TrophyCabinet.draw(g,t,slice(),entries.length?current%size:-1,true);
     g.restore()
   }
 }
 function atrium(g,t,w,h){
   const dock=Math.min(w*.32,316),room=w-dock;
   const width=Math.min(room*.78,h*.94),cw=width/480;
   const center=dock+room/2,x=Math.round(center-width/2),y=Math.round(h*.906-320*cw);
   const sill=Math.round(h*.66),cool=sky.weather==='clear'?phaseTint[sky.phase]:'#8fcef2';
   const r=(a,b,c,d,col)=>{g.fillStyle=col;g.fillRect(a,b,c,d)};
   g.save();g.imageSmoothingEnabled=false;
   // The moon clears the upper edge of the display. Wider screens expose
   // more skyline instead of stretching the stars and train.
   view(g,t,w,sill,sill*1.23-center,x=>Math.max(x,dock+room*.1));
   const pane=Math.max(115,width*.45);
   for(let mid=center-6.5*pane;mid<w;mid+=pane){
     const a=Math.floor(mid);
     r(a-6,0,12,sill,'#081126');r(a-4,0,8,sill,'#243254');r(a-1,0,5,sill,'#101c37');
     r(a+5,0,1,sill,cool+'88');r(a-4,0,1,sill,'#adcaec7e')
   }
   r(0,0,w,10,'#09142a');r(0,9,w,3,'#445672');r(0,12,w,2,cool+'a1');
   r(0,sill-9,w,14,'#091226');r(0,sill-8,w,3,'#6581a3');
   r(0,sill-2,w,3,cool);r(0,sill+5,w,h-sill,gradient(g,sill,h-sill,'#3c4361','#212d4b','#11162c','#293250'));
   for(let i=0;i<6;i++){
     const v=sill+6+Math.round((h-sill)*(i/6)**1.6);
     r(0,v,w,2,'#060d22');r(0,v+2,w,1,'#99c3ef40')
   }
   g.lineWidth=2;g.strokeStyle='#091428a0';
   for(let i=-8;i<=8;i++){
     g.beginPath();g.moveTo(center+i*w*.071,sill+6);g.lineTo(center+i*w*.12,h);g.stroke()
   }
   for(const sign of [-1,1]){
     const u=center+sign*width*.57;
     glow(g,u,sill+5,width*.17,h*.11,cool+'74');
     glow(g,u,h*.827,width*.092,h*.04,'#080d22cc');
     g.save();g.translate(u,h*.83);g.scale(cw,cw);
     r(-14,-9,28,10,'#0b0c20');r(-12,-7,24,4,'#ac793e');
     r(-10,-65,20,57,'#111429');r(-7,-61,14,49,'#e59553');
     r(-5,-60,10,46,'#fff3bd');r(-13,-67,26,5,'#221a2f');
     r(-11,-66,22,2,'#ffd281');r(-2,-73,4,6,'#ffb954');
     glow(g,0,-40,34,63,'#ffb03d99');glow(g,0,16,18,56,'#ffaf446e');g.restore()
   }
   glow(g,center,h*.913,width*.68,h*.09,'#060912fb');
   g.translate(x,y);g.scale(cw,cw);
   glow(g,240,314,310,46,'#ff872646');
   const achSlots=achTab?(window.StudioGrowth?.cabinetSlots?.(data().book)||[]):null;
   const cabinetList=achTab?achSlots:album?[]:slice();
   const selectedSlot=achTab?achIndex:album||!entries.length?-1:current%size;
   TrophyCabinet.draw(g,t,cabinetList,selectedSlot);
   if(!album&&flash&&(achTab||entries.length)){
     const idx=achTab?achIndex:current%size;
     const px=[86,240,394][idx%3],py=idx<3?85:233;
     for(let j=0;j<15;j++){
       const a=j*2.4,d=28+55*(1-flash);
       const sx=Math.round(px+d*Math.cos(a)),sy=Math.round(py+d*Math.sin(a)-18*(1-flash));
       g.globalAlpha=flash;r(sx-3,sy,7,2,'#ffd069');r(sx,sy-3,2,7,'#fffbee')
     }
   }
   g.restore();
   const box=$('#caseSlots'),stamp=[x,y,width].join('/');
   if(box.dataset.location!==stamp){
     box.dataset.location=stamp;
     $('#printViewer').style.left=dock+'px';
     Object.assign(box.style,{left:x+'px',top:y+'px',width:width+'px',height:320*cw+'px'})
   }
 }
 return {get open(){return open},get sky(){return sky},sync,action,advance,office,cabinet,atrium,reward,refreshPhotos,sparkle}
})();
