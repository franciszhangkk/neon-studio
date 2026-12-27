(() => {
'use strict';
const W=1672,H=941,unit=418,fullHeight=1641;
const fitZoom=()=>Math.min(W/world,H/fullHeight);
let cute=true,showMeetingBrief=true,world=W,rooms=[],meetings=[],plates=[],roomArt=[],floorStamp='';
let floorCommons=[],commons=[],socialWing=false,bays=[],zone='original';
let leaderColumn=-1,leaderView=false,following=null;
const zones=document.querySelector('#zones');
const mapArt=new Image();
mapArt.onload=()=>{floorStamp='';composeArt();window.scene?.tiles()};
mapArt.src='floor.png';
const map=document.querySelector('#map'),ctx=map.getContext('2d'),overlay=document.querySelector('#overlay');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const motion=new OfficeMotion(reduced), actors=motion.people;
let feet=new Map();
const work=new WorkRhythm();
const lounge=new BreakRoom(reduced);
const officeCats=window.CompanionCats&&new CompanionCats.Office();
let watch='',guide=null;
const archive=new ArchiveAnimation(document.querySelector('#archiveFx'),reduced);
let mode='', paused=false, zoom=1, dx=0,dy=0, scale=1, x0=0,y0=0, width=0,height=0,dpr=1, camera=null;
let pointer=null, hover=null, last=0, overview=false;
const nav=document.querySelector('#pan'),[west,east]=nav.children;

const clamp=(v,l,h)=>Math.max(l,Math.min(v,h));
let split=false,splitView=null,workHidden=false;
let walk=null;
// The receipt is a sibling of both floors, anchored to the bottom of the
// viewport. Leave a clear strip for it even before its first layout.
const handoffView=()=>walk.view(width,height-Math.min(64,height*.36));
const clearLabel=(x,y,half,above,below)=>!walk||walk.clearLabel(
  x-half,y-above,x+half,y+below,{x0,y0,scale,width,height:height-64});
function stopHandoff(restoreFloor=false){
  if(!walk)return;
  const previous=walk.previousFloor;
  walk=null;
  if(restoreFloor&&previous&&window.Duplex?.mode==='work'&&!panel&&!StudioGallery.open&&!SocialLife.open){
    window.Duplex.action('duplexView',previous)
  }
  layout()
}
function handoff(request){
  if(paused||SocialLife.open||StudioGallery.open)return false;
  const next=FolderWalk.create(request,motion,rooms,floorCommons,reduced);
  if(!next)return false;
  // Only expand a hidden or very short floor, or a view that would show
  // the same employee twice (on the terrace and at a desk).
  const duplex=window.Duplex;
  next.previousFloor=walk?.previousFloor;
  if(duplex&&(duplex.mode==='rest'||duplex.split&&(height<210||duplex.guests.some(p=>next.has(p.id))))){
    next.previousFloor=duplex.mode;
    duplex.full()
  }
  if(workHidden)return false;
  hover=pointer=null;
  walk=next;
  layout();
  return true
}
// Frame the long window and both desk rows together. On short displays keep
// at least the first row readable. Manual zoom and panning still take priority.
const workHeight=764;
const deskScale=()=>Math.min(width/(3*unit),height/510,Math.max(height/workHeight,.49));
function layout(reset=false){
  if(socialWing!==SocialLife.open)refreshCommons();
  const b=map.getBoundingClientRect();
  const next=!!window.Duplex?.split,changing=split!==next;
  const reframe=changing||workHidden||reset===true||width!==b.width||height!==b.height;
  if(changing){
    pointer=hover=camera=null;
    stopFollowing();
    watch='';guide=null;
    overview=false;zone='original';zoom=1;dx=dy=0;
    split=next
  }
  workHidden=!b.width||!b.height;
  if(changing||workHidden||SocialLife.open||StudioGallery.open)walk=null;
  if(workHidden)return;
  width=b.width; height=b.height; dpr=Math.min(2,devicePixelRatio||1);
  if(map.width!==Math.round(width*dpr)||map.height!==Math.round(height*dpr)){
    map.width=Math.round(width*dpr);map.height=Math.round(height*dpr);
  }
  const base=Math.min(width/W,height/H);
  const social=SocialLife.focus();
  const target=social||watch&&lounge.place(watch);
  const suite=leaderView&&!target;
  if(split&&reframe&&!target&&!suite&&!camera){
    const view=reset===true?null:splitView;
    overview=view?.overview??false;
    zone=view?.zone??'original';
    zoom=overview?fitZoom():deskScale()*(view?.factor??1)/base;
    dx=(W/2-(view?.left??0))*base*zoom-width/2;
    dy=(H/2-(view?.y??Math.min(workHeight/2,height/(2*base*zoom))))*base*zoom;
  }
  if(social){
    const rail=Math.min(width*.36,345);
    scale=Math.min(height/314,(width-rail)/452,base*3.8);
    zoom=scale/base;
    dx=(W/2-social.x)*scale+rail/2;
    dy=(H/2-social.y)*scale;
  }else if(suite){
    const rail=!panel?0:Math.min(372,width*.45+24);
    const buddy=motion.outings.get(following)?.buddy;
    const x=buddy?(following.x+buddy.x)/2:following?.x??(leaderColumn+.5)*unit;
    const y=buddy?(following.y+buddy.y)/2-66:following?following.y-66:392;
    scale=Math.min((width-rail)/Math.max(468,buddy?Math.abs(buddy.x-following.x)+180:0),height/(following?448:635),base*3.8);
    zoom=scale/base;
    dx=(W/2-x)*scale+rail/2;
    dy=(H/2-y)*scale
  }else if(target){
    const inRoom=target.y<667;
    const close=target.solo||guide;
    const available=width-(close?Math.min(width*.36,322):Math.min(width*.33,258));
    const span=close?(inRoom?354:386):inRoom?660:488;
    scale=Math.min(height/span,available/(inRoom?456:540),base*3.8);
    zoom=scale/base;
    dx=W*scale/2-(inRoom?lounge.left+209:target.x)*scale+(width-available)/2;
    const center=watch==='koi'?268:watch==='feed'?283:520;
    dy=(H/2-(inRoom?(close?center:414):820))*scale;
  }
  zoom=Math.max(fitZoom(),zoom);
  scale=base*zoom;
  const mx=(W*scale-width)/2,my=(H*scale-height)/2;
  if(!target&&!suite)dx=world*scale<=width ? (W-world)*scale/2 : clamp(dx,-mx-(world-W)*scale,mx);
  dy=fullHeight*scale<=height ? (H-fullHeight)*scale/2 : clamp(dy,-my-(fullHeight-H)*scale,my);
  x0=(width-W*scale)/2+dx;y0=(height-H*scale)/2+dy;
  if(split&&!camera&&!target&&!suite){
    splitView={left:-x0/scale,center:(width/2-x0)/scale,y:(height/2-y0)/scale,factor:scale/deskScale(),zone,overview};
  }
  if(walk)({x0,y0,scale}=handoffView());
  positionPlates();
  const lower=(height/2-y0)/scale>=H;
  const center=commons[Math.floor((width/2-x0)/scale/unit)];
  const section=social?'social':target?'lounge':suite?'leaders':zoom<=fitZoom()+.001?'fit':!lower?'original':center&&!center.reserved?(center.conference?'meetings':'shared'):zone;
  for(const el of zones.children)el.classList.toggle('current',el.dataset.do===section);
  overlay.classList.toggle('compact',scale<.58);
  overlay.classList.toggle('tiny',scale<.37);
  // Keep the current magnification when new studios are added. Point to the
  // nearest hidden area without covering desk alerts or the top-right tools.
  const edge=unit*scale;
  const before=Math.max(0,Math.ceil((-x0-2)/edge));
  const after=Math.max(0,Math.ceil((x0+world*scale-width-2)/edge));
  nav.hidden=!!walk||!!target||suite||!(before||after);
  if(!nav.hidden){
    west.hidden=!before;east.hidden=!after;
    west.textContent='‹  左侧 '+before+' 区';
    east.textContent='右侧 '+after+' 区  ›';
  }
}
new ResizeObserver(layout).observe(map);layout();
function stopFollowing(){leaderView=false;following=null}
function rescale(z,px=width/2,py=height/2){
  if(SocialLife.open)return;
  stopHandoff();
  stopFollowing();
  watch='';
  overview=false;
  const n=clamp(z,fitZoom(),3.8);
  dx=(dx+width/2-px)*n/zoom + px-width/2;
  dy=(dy+height/2-py)*n/zoom + py-height/2;
  zoom=n;layout();
}
function point(e){
  const b=map.getBoundingClientRect();
  return [(e.clientX-b.x-x0)/scale,(e.clientY-b.y-y0)/scale]
}
function hit(e){
  const [x,y]=point(e);
  if(SocialLife.open){const space=SocialLife.hit(x,y);if(space)return space}
  let found=null;
  for(const a of actors.values()){
    const pos=feet.get(a)||a;
    if(a.visible&&!a.inside&&!upstairs(a)&&Math.abs(pos.x-x)<55&&y>=pos.y-(a.p.manager?120:hasMonitor(a)?126:110)&&y<pos.y+6&&(!found||pos.y>=(feet.get(found)||found).y))found=a;
  }
  if(found)return [found.p.manager?'manager':found.p.unread?'delivery':'person',found.key];
  const cat=officeCats?.hit(x,y);
  if(cat)return ['petOfficeCat',cat];
  if(x>=291&&x<493&&y>=673&&y<808)return ['cabinet'];
  if(x>=0&&x<world&&y>=0&&y<103)return ['sky'];
  if(y>=115&&y<667&&Math.floor(x/unit)===leaderColumn){
    if(y>213&&y<360&&Math.abs(x%unit-209)<60)return ['playRecord'];
    return ['leaders']
  }
  const amenity=lounge.hit(x,y);if(amenity)return amenity;
  if(y>H+115&&y<H+667){
    const f=commons[Math.floor(x/unit)];
    if(f&&!f.reserved)return [f.lead?'conference':'common',f.id]
  }
  if(x>497&&x<659&&y>754&&y<890)return ['mail'];
  if(x>1125&&x<1420&&y>750&&y<900)return ['shop'];
  if(y>115&&y<305){
    const room=bays[Math.floor(x/unit)]?.room;
    if(room)return ['studio',room.id];
  }
  return null
}
map.onpointerdown=e=>{
  if(e.button)return;
  if(walk){stopHandoff();return}
  pointer={x:e.clientX,y:e.clientY,dx,dy,drag:false};
  map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
  if(pointer){
    const x=e.clientX-pointer.x,y=e.clientY-pointer.y;
    if(!pointer.drag && Math.hypot(x,y)<4)return;
    pointer.drag=true;overview=false;watch='';stopFollowing();
    if(zoom===fitZoom()){rescale(1,pointer.x-map.getBoundingClientRect().x,pointer.y-map.getBoundingClientRect().y);pointer.dx=dx;pointer.dy=dy}
    dx=pointer.dx+x;dy=pointer.dy+y;layout();
    map.style.cursor='grabbing';
  }else{
    const h=hit(e);hover=h?.[1]||null; map.style.cursor=h?'pointer':'grab'
  }
};
map.onpointerup=e=>{
  const click=pointer&&!pointer.drag;
  pointer=null;map.style.cursor='grab';
  if(click){
    const h=hit(e);
    if(h?.[0]==='petOfficeCat')officeCats.pat(h[1],last/1000);
    else if(h)window.act(...h);
    else window.act('close')
  }
};
map.onpointercancel=()=>pointer=null;
map.onpointerleave=()=>hover=null;
map.ondblclick=e=>{const b=map.getBoundingClientRect();if(!hit(e))rescale(zoom>1.25?fitZoom():1.85,e.clientX-b.x,e.clientY-b.y)};
map.addEventListener("wheel",e=>{
  e.preventDefault();const b=map.getBoundingClientRect();
  rescale(zoom*Math.exp(-e.deltaY*(e.ctrlKey?.012:.0025)),e.clientX-b.x,e.clientY-b.y);
},{passive:false});
let initZoom;
map.addEventListener("gesturestart",e=>{e.preventDefault();initZoom=zoom});
map.addEventListener("gesturechange",e=>{e.preventDefault();rescale(initZoom*e.scale)});
function glow(c,x,y,r,rgba){
  const gr=c.createRadialGradient(x,y,0,x,y,r);
  gr.addColorStop(0,rgba);gr.addColorStop(1,'rgba(255,142,45,0)');
  c.fillStyle=gr;c.fillRect(x-r,y-r,r*2,r*2);
}
function drawLamp(c,x,y,k,on=true) {
 c.save();c.translate(x,y);c.scale(k,k);
 if(on) {glow(c,0,-49,105,'rgba(255,160,44,.58)');glow(c,0,-3,62,'rgba(255,168,44,.52)')}
 const r=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 r(-23,-7,46,9,'#160f21');r(-18,-10,36,10,'#64364a');r(-16,-9,32,4,'#f7944b');
 r(-6,-53,12,45,'#291934');r(-3,-53,6,45,'#d76b34');r(-3,-47,3,35,'#ffbd46');
 r(-11,-80,22,13,'#362232');r(-7,-77,14,11,'#ffa142');
 r(-21,-72,42,9,'#512036');r(-26,-64,52,10,'#512036');r(-31,-54,62,12,'#512036');
 r(-17,-69,34,9,'#ff8d2d');r(-22,-62,44,10,'#ffa532');r(-26,-55,52,9,'#ffd75c');
 r(-13,-65,6,12,'#ffe785');r(-27,-49,54,4,'#fffba9');r(-9,-45,18,6,'#fffbd2');
 c.restore();
}
function positionPlates(){
 for(const {index,el,lower} of plates){
   const x=x0+(index+.5)*unit*scale;
   let y=y0+((lower?H:0)+127)*scale;
   // Reserve a clear strip for the floor badge and expand control.
   if(split&&y>=-45&&y<55)y=55;
   el.hidden=!clearLabel(x,y,(unit-20)*scale/2,20,el.classList.contains('hasBrief')?122:20);
   el.style.left=x+'px';
   el.style.top=y+'px';
   el.style.maxWidth=Math.floor((unit-20)*scale)+'px';
   if(el.classList.contains('hasBrief')){
     // Stay inside the wall display at normal meeting zoom. Zoomed out,
     // allow a wider, single-line caption while staying within this room.
     const board=Math.min((unit-40)*scale,Math.max(224,236*scale));
     el.style.setProperty('--board',Math.floor(board)+'px');
     el.classList.toggle('shortBoard',scale<.86)
   }
 }
}
function makePlate(index,lower,action,id,title,detail,tint,brief){
 const el=document.createElement(action?'button':'span');
 el.className='plate'+(lower?' downstairs':'')+(action?'':' unlit');
 el.style.setProperty('--tint',tint);
 if(action){el.dataset.do=action;el.dataset.key=id}
 el.title=[title,detail].filter(Boolean).join(' · ');
 const name=document.createElement('strong');name.textContent=title;
 el.append(name);
 if(detail){const count=document.createElement('small');count.textContent=detail;el.append(count)}
 if(brief){
   el.classList.add('hasBrief');
   const board=document.createElement('span'),topic=document.createElement('b');
   board.className='meetingBrief';board.dataset.kind=brief.kind;
   if(brief.authored)board.dataset.authored='true';
   topic.textContent=brief.topic;board.append(topic);
   if(brief.excerpt){
     const line=document.createElement('span'),by=document.createElement('em');
     by.textContent=briefByline(brief);line.append(by,document.createTextNode(brief.excerpt));board.append(line)
   }
   el.append(board);
   el.title=[title,brief.topic,briefByline(brief),brief.excerpt].filter(Boolean).join(' · ');
   el.setAttribute('aria-label',el.title+'，查看会议记录')
 }
 plates.push({index,lower,el});overlay.append(el)
}
function composeArt(){
 if(!mapArt.naturalWidth||!commons.length)return;
 const briefs=commons.map(r=>showMeetingBrief&&r.conference&&(r.review||r.team.some(p=>p.guest))?
   meetingBrief(r.lead?.discussion):null);
 const stamp=JSON.stringify([leaderColumn,lounge.items,SocialLife.rooms,rooms.map(r=>[r.id,r.index,r.capacity,r.style,r.lamp,r.title,r.seated.length,r.discussing,r.shared.length,r.ready.length]),
   commons.map(r=>[r.id,r.title,r.team.length,r.review,r.lead?.discussion?.state]),briefs]);
 if(stamp===floorStamp)return;
 floorStamp=stamp;
 for(const p of plates)p.el.remove();
 plates=[];bays=[];
 for(let i=0;i<commons.length;i++){
   const r=rooms.find(r=>r.index<=i&&i<r.index+r.span),f=commons[i];
   const wing=r?i-r.index:0,last=i===lounge.column;
   if(i===leaderColumn){
     makePlate(i,false,'leaders','','领导工作室','','#ffca83')
   }else if(f.social){
     makePlate(i,false,'socialRoom',f.social[0],SocialLife.title(f.social[0]),f.social[1]?SocialLife.title(f.social[1]):'可扩建','#ffa7cb')
   }else if(r){
     const occupied=r.seated.length+'/'+r.capacity+' 席';
     const hint=r.shared.length?' · '+r.shared.length+' 共享':r.ready.length?' · '+r.ready.length+' 待查收':r.discussing?' · '+r.discussing+' 讨论':'';
     makePlate(i,false,'studio',r.id,(i>=residentZones?'临时 · ':'')+r.title,wing?'工位 '+(wing*4+1)+'–'+(wing*4+4):occupied+hint,designs[r.style].accent)
   }else if(last&&lounge.built){
     const v=lounge.items;
     makePlate(i,false,'lounge','','休息区',v.garden?(v.style==='sakura'?'樱花夜祭':'月下紫藤')+' · '+v.days+' 天':(v.catName||'年糕')+' · '+(v.catDays||0)+' 天','#ffca83')
   }else makePlate(i,false,'','',last?'待扩建':'空置','','#8291a8');
   const visitor=f.team.find(p=>p.guest);
   const detail=visitor?'旁听 · '+(f.lead?.discussion?.guests?.length>1?'三方讨论':software(visitor).title):
     f.lead?f.review?'待查收':f.lead.name+' · '+f.team.length+' 人':f.conference?'空闲':f.team.length+' / 4';
   if(f.reserved)makePlate(i,true,'','','预留区','','#96a9c9');
   else makePlate(i,true,f.lead?'conference':'common',f.id,f.name,detail,f.conference?'#c5acff':'#6dffcf',briefs[i]);
   const key=[r?.style,wing,r?.span,wing===0&&r?.lamp,f.conference,!!f.team.length,last].join('/');
   bays.push({room:r,facility:f,wing,key,last});
   if(roomArt[i]?.key!==key)roomArt[i]=null
 }
 roomArt.length=bays.length;
 positionPlates()
}
// Render only columns that enter the viewport, including during a drag.
function column(index){
 if(!roomArt[index]){
   const {key,room,wing,facility,last}=bays[index];
   const art=paintOfficeColumn(mapArt,index,room,facility,last);
   if(!wing&&room?.lamp)drawLamp(art.getContext('2d'),173,405,.62);
   roomArt[index]={key,art}
 }
 return roomArt[index].art
}
// A retained seat can have unconfirmed status after a lost plugin heartbeat.
const hasMonitor=a=>!paused&&(a.station==='desk'||a.station==='shared')&&
 (busy(a.p)||a.p.state==='unknown'||a.p.state==='activity');
function refreshCommons(){
 // Friend-room sets only exist for the dedicated close-up. The underlying
 // plan, its last lounge column and its seating indices never move.
 socialWing=SocialLife.open;
 commons=socialWing?SocialLife.extend(floorCommons):floorCommons;
 world=unit*Math.max(4,commons.length);
 if(overview)zoom=fitZoom();
 composeArt()
}
function updateBays(reset){
 if(reset){overview=false;dx=dy=0;zoom=1;zone='original';splitView=null}
 refreshCommons();
 zones.querySelector('[data-do=meetings]').textContent='会议室'+(meetings.length?' · '+meetings.length:'');
 const extras=commons.reduce((n,f)=>n+(f.conference?0:f.team.length),0);
 zones.querySelector('[data-do=shared]').textContent='共享工位'+(extras?' · '+extras:'');
 layout(reset)
}
// The lounge casts one visitor per outfit. The elevator needs identities,
// including co-workers who happen to use the same sprite.
let offDuty=[],onDuty=new Set();
function sync(list,book,source,offline,prefs,plan){
 cute=prefs?.cute!==false;
 showMeetingBrief=prefs?.taskSpeech!==false&&!offline;
 paused=offline;
 const switching=source!==mode;
 if(switching)walk=null;
 if(switching||paused)RecordPlayer.silence();
 archive.sync(book.parcels,actors,switching);
 if(switching){motion.reset();lounge.reset();watch='';guide=null;overlay.replaceChildren();mode=source;floorStamp='';camera=null;stopFollowing()}
 if(switching&&source==='leaders')motion.visitAt=2.3;
 leaderColumn=plan.leaderColumn;
 rooms=plan.rooms;meetings=plan.meetings;floorCommons=plan.commons;
 lounge.sync(book,list,plan.commons.length-1,source,employee);
 officeCats?.sync(book,switching);
 offDuty=[];
 onDuty=new Set();
 if(source==='live'||source==='duplex'){
   for(const p of list)if(busy(p)||p.unread||p.state==='activity'||p.state==='unknown'){
     onDuty.add(p.id);
     if(p.parent)onDuty.add(p.parent)
   }
   const seen=new Set(onDuty);
   for(const p of book.parcels)if(!p.read)seen.add(p.id);
   for(const p of book.parcels){
     if(!p.id||seen.has(p.id))continue;
     seen.add(p.id);
     offDuty.push({id:p.id,source:p.source||'codex',...employee(p.id),hobby:hobbyFor(p)})
   }
 }
 updateBays(switching);
 motion.sync([...list,...plan.leaders],-1,!!prefs?.quick);
 if(walk&&(paused||!walk.current(motion,rooms,floorCommons)))stopHandoff(true);
}
function elevator(){
 const f=motion.lift;
 if(!f)return;
 const v=f*f*(3-2*f),half=Math.round(60*v);
 ctx.save();
 ctx.beginPath();ctx.rect(145-half,767,2*half,106);ctx.clip();
 ctx.fillStyle='#090e21';ctx.fillRect(75,763,141,120);
 for(let i=0;i<5;i++){
   ctx.fillStyle=i%2?'#162337':'#1b2a41';ctx.fillRect(85+i*25,766,24,94)
 }
 ctx.fillStyle='#455678';ctx.fillRect(85,829,124,5);
 ctx.fillStyle='#f3aa66';ctx.fillRect(85,829,124,2);
 ctx.fillStyle='#52566c';ctx.fillRect(85,850,124,30);
 ctx.fillStyle='#ffb45e';ctx.fillRect(99,768,91,4);
 ctx.fillStyle='#fffcca';ctx.fillRect(99,769,91,2);
 ctx.restore();
}
function showDelivery(a){
 const fx=a.fx;
 if(!fx||fx.u<.36)return;
 const mix=(fx.u-.36)/.64,x=a.x+22*a.dir,y=a.y-39;
 const mx=x+(fx.toX-x)*mix,my=y+(fx.toY-y)*mix-Math.sin(mix*Math.PI)*42;
 ctx.save();
 ctx.globalAlpha=Math.min(1,(1-mix)*6);
 ctx.shadowColor='#18d8fe';ctx.shadowBlur=11;
 ctx.fillStyle='#0e99ba';ctx.fillRect(mx-18,my-12,36,24);
 ctx.fillStyle='#caffff';ctx.fillRect(mx-14,my-9,28,18);
 ctx.strokeStyle='#00aacf';ctx.lineWidth=3;
 ctx.beginPath();ctx.moveTo(mx-14,my-8);ctx.lineTo(mx,my+2);ctx.lineTo(mx+14,my-8);
 ctx.stroke();ctx.restore()
}
// A single clickable name tag owns the work bubble. Only refresh its
// contents when the action, identity or available space actually changes.
function workBubble(a,action){
 const l=a.label,p=a.p;
 // Two neighbouring seats have 180 map pixels between their centres.
 // Reserve the name and tail first. Never cut a Chinese sentence in half.
 const room=Math.floor(180*scale)-4, letters=p.name.length+action.say.length;
 const size=room>=11*letters+33?'full':room>=10*letters+16?'slim':
   action.brief&&room>=10*(p.name.length+action.brief.length)+16?'brief':
   room>=10*(p.name.length+action.text.length)+18?'short':'mini';
 const spoken=size==='full'||size==='slim';
 if(a.bubblePerson!==p||a.bubbleStep!==p.step||a.bubbleAt!==p.at||a.bubbleAction!==action||a.bubbleName!==p.name){
   l.title='';
   l.dataset.history=DeskStatus.history(p);
   l.dataset.say=action.say;
   l.setAttribute('aria-label',p.name+'，'+action.say+'，'+l.dataset.history.replaceAll('\n','，')+'，查看任务详情');
   a.bubblePerson=p;a.bubbleStep=p.step;a.bubbleAt=p.at
 }
 l.classList.toggle('tracking',hover===a.key);
 const x=x0+a.x*scale;
 l.style.setProperty('--shift',Math.round(clamp(x,72,width-72)-x)+'px');
 l.classList.toggle('traceBelow',y0+(a.y-128)*scale<(spoken?115:137));
 if(a.bubbleAction===action&&a.bubbleSize===size&&a.bubbleName===p.name)return;
 a.bubbleAction=action;a.bubbleSize=size;a.bubbleName=p.name;
 l.dataset.size=size;
 const face=document.createElement('i'),name=document.createElement('span'),text=document.createElement('span');
 face.className='workFace';face.setAttribute('aria-hidden','true');
 name.textContent=p.name;
 text.className='workText';text.textContent=spoken?action.say:size==='brief'?action.brief:size==='mini'?action.short:action.text;
 l.replaceChildren(face,name,text);
}
function label(a,pos){
 if(!a.label){
   const l=document.createElement('button');
   l.className='label';overlay.append(l);a.label=l;
 }
 const l=a.label,p=a.p,alert=p.unread||p.state==='waiting';
 const active=!a.caption&&!a.retiring&&!a.path.length&&hasMonitor(a)&&DeskStatus.action(p);
 const bossName=scale<.76&&p.source==='antigravity'?'Anti':scale<.58&&p.source==='deepseek'?'Deep':p.name;
 const caption=paused?'待确认':a.caption||(p.manager?bossName:p.unread?p.name+' · 查收':p.state==='waiting'?p.name+' · '+waitingLabel(p):
   hover===a.key&&hasMonitor(a)?p.name+' · '+DeskStatus.label(p):p.name);
 const seated=a.station==='meeting';
 l.hidden=!a.visible||a.inside||a.retiring&&p.unread||(!alert&&(scale<.34||seated&&p.parent)&&hover!==a.key)||(!a.caption&&a.path.length>0&&(!p.manager||a.station!=='patrol')&&!alert)||pos.y*scale+y0<0;
 if(l.hidden)return;
 const offset=a.station==='home'&&p.providerIndex%2?43:6;
 const x=Math.round(x0+pos.x*scale);
 const y=Math.round(y0+(pos.y+(p.manager?offset:seated?-96:hasMonitor(a)?-128:-113))*scale);
 // Use the tag's maximum pitch rather than forcing a DOM layout per actor.
 if(walk&&!clearLabel(x,y,active?Math.min(118,Math.max(52,90*scale+8)):caption.length*7+23,active?24:32,5)){
   l.hidden=true;return
 }
 l.classList.toggle('alert',alert&&!a.caption);
 l.classList.toggle('boss',!!p.manager);
 l.classList.toggle('resting',a.station==='home');
 l.classList.toggle('received',!!p.unread&&!a.caption);
 l.classList.toggle('working',!!active);
 l.dataset.key=p.key;
 l.dataset.do=p.manager?'manager':p.unread?'delivery':'person';
 const ready=p.unread&&!a.caption&&!paused;
 if(active)workBubble(a,active);
 else{
   const hint=p.manager?p.name+' · '+managerActivity(p):'';
   if(l.title!==hint)l.title=hint;
   if(a.bubbleAction||l.textContent!==(ready?'!':'')+caption){
     if(a.bubbleAction){
       a.bubblePerson=a.bubbleAction=null;
       l.removeAttribute('aria-label');delete l.dataset.size;delete l.dataset.history;delete l.dataset.say;
       l.classList.remove('tracking','traceBelow');l.style.removeProperty('--shift')
     }
     l.replaceChildren();
     if(ready){const mark=document.createElement('b');mark.textContent='!';l.append(mark)}
     if(!alert&&!a.caption)l.append(document.createElement('em'));
     l.append(caption)
   }
 }
 l.style.setProperty('--accent',alert?'#ffce65':p.color);
 l.style.left=x+'px';
 l.style.top=y+'px'
}
function drawPerson(a,t){
 const pos=feet.get(a)||a;
 const pose=a.fx&&a.fx.u>.38?'idle':a.pose;
 const resting=a.station==='home'&&!a.path.length;
 const visiting=a.station==='visiting'&&!a.path.length;
 const trip=motion.outings.get(a),visit=trip?.start!=null?trip:null;
 const door=a.doorStep;
 // The car is recessed behind the threshold. Keep the whole sprite below
 // the lintel while it is inside, easing into floor scale on the step out.
 const dancing=a.station==='dance'&&!a.path.length;
 const normal=resting&&a.p.providerIndex%2?105:resting||visiting||a.station==='dance'?96:a.p.manager?112:a.station==='meeting'?94:106;
 const h=a.inside?82:door!=null?82+(normal-82)*door:normal;
 ctx.save();
 if(a.inside){
   const half=60*motion.lift;
   ctx.beginPath();ctx.rect(145-half,766,half*2,114);ctx.clip();ctx.globalAlpha=.78
 }
 if(hover===a.key&&!a.inside){
   ctx.beginPath();ctx.ellipse(pos.x,pos.y-4,43,10,0,0,7);ctx.strokeStyle=a.p.color;ctx.lineWidth=3;ctx.stroke()
 }
 const cycle=a.pose==='settle'?a.settle:a.cycle;
 if(!a.inside&&cute&&!resting&&!dancing){
   ctx.fillStyle='#050b2099';
   ctx.beginPath();ctx.ellipse(pos.x,pos.y-1,h*.33,h*.062,0,0,Math.PI*2);ctx.fill()
 }
 const floating=!cute&&a.p.manager&&a.p.source==='antigravity'&&!a.inside;
 if(floating){
   ctx.save();
   ctx.strokeStyle='#78fffa';ctx.lineWidth=2;
   ctx.beginPath();ctx.ellipse(pos.x,pos.y-3,27,5,0,0,2*Math.PI);ctx.stroke();ctx.restore();
 }
 const floatY=floating?(9+(reduced?0:Math.sin(t*3)*3)):0;
 const action=paused?null:work.get(a);
 const time=(reduced||a.p.unread&&pose==='sit')?0:(action?.time??t);
 if(visit?.kind==='arcade'&&(!visit.buddy||visit.slot===1))drawArcade(ctx,visit.u);
 if(a.p.manager&&a.p.state==='unknown')ctx.globalAlpha=.52;
 if(dancing)LeaderRoom.dancer(ctx,a,h,time,cute,motion.record,reduced?3:motion.beat,a===motion.danceLead);
 else{
   const nod=visiting&&!reduced?Math.round(4*Math.max(0,Math.sin(motion.visit.age*6))):0;
   if(pos.gesture)drawCrew(ctx,pos.x,pos.y,h,a.p.style,pos.gesture,time,pos.dir,pos.gestureTime,a.p.source,false,cute);
   else {
     const flair=pose==='sit'&&hasMonitor(a)&&!a.retiring&&!a.path.length&&window.WorkFlair?.style(a.p,DeskStatus.action(a.p));
     const base=action?.pose??pose;
     drawCrew(ctx,pos.x,pos.y-floatY-nod,h,a.p.style,flair?WorkFlair.pose(flair,base,cute):base,time,a.dir,action?.progress??cycle,a.p.source,a.p.manager,cute);
     if(flair)WorkFlair.draw(ctx,pos.x,pos.y,h,flair,time)
   }
 }
 if(visit){
   if(visit.kind==='ramen'){
     ctx.save();ctx.translate(a.x,a.y);ctx.scale(a.dir,1);drawSupper(ctx,visit.u,0,0);ctx.restore()
   }
   if(visit.buddy)LeaderRoom.together(ctx,visit,time);
   else drawHobbyReaction(ctx,{...visit,x:a.x,y:a.y},reduced)
 }
 ctx.restore();
 showDelivery(a);
 label(a,pos)
}
// Reserve the rooftop visitor for break activities without changing the
// motion controller's roster (which also handles newly arriving work).
function breakActors(){
 const guests=window.Duplex?.guests;
 if(!guests?.length)return actors;
 const occupied=new Map(actors);
 for(const p of guests)if(!occupied.has(p.id))occupied.set(p.id,p);
 return occupied
}
function upstairs(a){
 return !a.p.manager&&!a.p.unread&&!busy(a.p)&&window.AfterHours?.present(a.p.id)
}
function frame(ms){
 requestAnimationFrame(frame);
 // studio.js and the remaining scene modules load after this script.
 if(document.readyState==="loading"||document.hidden||ms-last < (reduced?100:walk||actors.size||lounge.visit||StudioGallery.open||SocialLife.active?28:65))return;
 const dt=Math.min((ms-last)/1000,.13);last=ms;
 const t=ms/1000;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 StudioGallery.advance(dt,reduced);
 window.Pastimes?.frame(reduced?0:t,cute);
 window.StoryCampaign?.frame(reduced?0:t,cute);
 window.Duplex?.frame(dt,reduced?0:t,StudioGallery.sky,cute,reduced);
 if(walk){
   if(StudioGallery.open||SocialLife.open||workHidden||split&&window.Duplex.guests.some(p=>walk.has(p.id)))stopHandoff();
   else if(!walk.tick(dt))stopHandoff(true);
   else{
     const view=handoffView();
     if(x0!==view.x0||y0!==view.y0||scale!==view.scale){
       ({x0,y0,scale}=view);positionPlates()
     }
   }
 }
 if(StudioGallery.open||workHidden){
   if(!paused)motion.tick(dt);
   if(!workHidden)StudioGallery.atrium(ctx,reduced?0:t,width,height);
   return
 }
 if(!paused){
   motion.tick(dt*(mode==='capacity'?2.1:mode==='replay'?1.6:1));
   const meeting=motion.visit;
   // Keep the partner on the invitation button available while choosing.
   motion.breaks(lounge,!!watch||SocialLife.open,SocialLife.active,{
     dinerBusy:SocialLife.dinerBusy,choosing:typeof panel!=='undefined'&&panel==='manager'&&
       !!document.querySelector('.leaderFriends:hover,.leaderFriends:focus-within')
   });
   if(meeting?.invite&&(meeting.manual||mode==='leaders')&&leaderView&&!following&&panel==='leaders'&&
      motion.outings.get(meeting.guest)?.buddy===meeting.host)following=meeting.guest;
 }
 if(following){
   if(!following.path.length&&following.station==='patrol')stopFollowing();
   else if(following.station==='home'&&!following.path.length)following=null;
   layout()
 }
 if(typeof panel!=='undefined'&&(panel==='leaders'||panel==='manager'))updateLeaders();
 drawCityMargins(ctx,width,height,y0,scale);
 paintSideCity(ctx,width,height,Math.max(x0,width-x0-world*scale),reduced?0:t,StudioGallery.sky);
 ctx.setTransform(dpr*scale,0,0,dpr*scale,dpr*x0,dpr*y0);
 const start=Math.max(0,Math.floor(-x0/(unit*scale)));
 const end=Math.min(bays.length,Math.ceil((width-x0)/(unit*scale)));
 for(let i=start;i<end;i++)ctx.drawImage(column(i),unit*i,0);
 const before=lounge.visit,occupied=breakActors();
 // Finish existing ambient visits alongside manual outings. Do not start
 // another ambient visit until the supervisors have released their spots.
 if(motion.outings.size&&!watch&&!SocialLife.active&&!lounge.visit)lounge.clock+=dt;
 else if(!SocialLife.tick(dt,lounge,occupied,reduced,watch))lounge.tick(dt,occupied,watch,guide);
 if(watch&&!guide&&!catStory(watch)&&lounge.visit&&before!==lounge.visit){
   watch=catStory(lounge.visit.kind)?'cat':lounge.visit.kind;
   loungeFocus=watch;
   loungeControls()
 }
 const breakTime=reduced?0:lounge.clock;
 const roomVisible=start<=leaderColumn&&end>leaderColumn&&y0+667*scale>0&&y0+118*scale<height;
 if(roomVisible)LeaderRoom.draw(ctx,breakTime,leaderColumn,StudioGallery.sky,motion.record,reduced?3:motion.beat);
 if(end>lounge.column&&y0+667*scale>0&&y0+155*scale<height){
   // Keep the cat diary and its guest scenes, but do not spawn copies
   // in the legacy side bay alongside cats assigned to work desks.
   if(officeCats&&typeof lounge.catLevel==='object')
     lounge.catLevel.empty=!watch&&!lounge.demo&&!catStory(lounge.visit?.kind)&&lounge.visit?.kind!=='cat'&&
       ![...motion.outings.values()].some(v=>v.kind==='cat'&&v.start!=null);
   lounge.drawRoom(ctx,breakTime,motion.outings.values())
 }
 StudioGallery.office(ctx,reduced?0:t,start,end,bays,scale,y0,height,x0,width);
 SocialLife.draw(ctx,reduced?0:t,StudioGallery.sky,cute,start,socialWing?end:0);
 elevator();
 const present=[...actors.values()].filter(a=>{
   if(upstairs(a)){if(a.label)a.label.hidden=true;return false}
   return a.visible
 });
 if(!paused)work.tick(present,dt,motion.quick,reduced);
 const visible=walk?present.filter(a=>{
   if(!walk.has(a.p.id))return true;
   if(a.label)a.label.hidden=true;
   return false
 }):present;
 for(let index=start;index<end;index++){
   const {room,facility}=bays[index];
   for(const lower of [false,true]){
     if(lower?facility.conference||facility.reserved:!room)continue;
     const base=lower?H:0;
     if(y0+(base+625)*scale<0||y0+(base+355)*scale>height)continue;
     for(let slot=0;slot<4;slot++){
       const a=visible.find(a=>lower?a.sharedIndex===index&&a.sharedSeat===slot:
         a.roomIndex===index&&a.slot===slot&&!a.released);
       const x=unit*index+(slot%2?299:119),y=base+(slot<2?474:625);
       if(a&&a.station===(lower?'shared':'desk')&&hasMonitor(a))DeskStatus.draw(ctx,a,reduced?0:t);
       if(!a||(!['sit','settle'].includes(a.pose)&&!(cute&&a.pose==='wait')))drawCrew(ctx,x,y,96,0,'chair',t)
     }
   }
 }
 if(!walk?.has(lounge.visit?.person?.id))lounge.drawVisitor(ctx,breakTime,cute);
 feet=motion.passing(visible,FootTraffic,!paused&&!walk&&window.AfterHours?.enabled?AfterHours.points:null);
 if(officeCats){
   if(walk||watch||SocialLife.open)officeCats.last=[];
   else if(officeCats.ids.length)
     officeCats.paint(ctx,t,Math.max(1,leaderColumn),visible.map(a=>feet.get(a)||a),reduced,dt)
 }
 const sorted=visible.sort((a,b)=>(feet.get(a)||a).y-(feet.get(b)||b).y);
 let cabinetDrawn=false;
 const drawCabinet=()=>{if(!cabinetDrawn){cabinetDrawn=true;StudioGallery.cabinet?.(ctx,reduced?0:t,start,scale,y0,height)}};
 for(const a of sorted){
   if((feet.get(a)||a).y>=808)drawCabinet();
   drawPerson(a,paused?0:t);
 }
 drawCabinet();
 if(roomVisible)LeaderRoom.foreground(ctx,breakTime,leaderColumn,visible,motion.visit);
 walk?.draw(ctx,cute,scale);
 archive.draw(dt,map,scale,x0,y0,dpr);
}

requestAnimationFrame(frame);
const shortName=a=>a.p.source==='antigravity'?'Anti':a.p.name;
function managerActivity(p){
 const a=actors.get(p.id);
 if(p.state==='unknown')return '连接待确认';
 if(p.state==='working')return '巡视 '+p.projectRooms.length+' 间工作室';
 const trip=motion.outings.get(a);
 if(trip?.buddy)return '和 '+shortName(trip.buddy)+(a.path.length?' 去':' ')+hobbyName(trip.kind);
 if(trip)return (a.path.length?'去':'正在')+hobbyName(trip.kind);
 const v=motion.visit;
 if(v&&(a===v.guest||a===v.host)){
   const peer=shortName(a===v.guest?v.host:v.guest);
   if(v.invite&&v.age>=5)return '约 '+peer+' 出门';
   if(a===v.guest){
     if(a.path.length)return '去找 '+peer;
     return v.host.p.source==='antigravity'?'听 Anti 弹琴':'和 '+peer+' '+LeaderRoom.visitName(v.host)
   }
   if(!v.guest.path.length)return p.source==='antigravity'?'弹琴给 '+peer+' 听':'和 '+peer+' 一起玩'
 }
 if(a?.station==='dance')return a.path.length?'走向舞池':a===motion.danceLead?'正在领舞':LeaderRoom.danceName(motion.record.index);
 return a?.path.length?'返回领导工作室':a?LeaderRoom.activity(a):'在领导工作室休息'
}
function updateLeaders(){
 RecordPlayer.update(motion);
 const invite=document.querySelector('#panel [data-do=leadDance]');
 if(invite)invite.hidden=!motion.inSuite(actors.get(invite.dataset.key));
 const social=document.querySelector('#panel .leaderFriends');
 if(social){
   const guest=actors.get(social.dataset.guest),pair=guest&&motion.roomPair(guest);
   social.hidden=!pair;
   if(pair){
     const name=shortName(pair.host),[meet,walk]=social.children;
     const label='找 '+name+' '+LeaderRoom.visitName(pair.host);
     if(meet.textContent!==label){
       meet.textContent=label;walk.textContent='约 '+name+' 出门'
     }
     walk.hidden=!motion.pairOptions(lounge,SocialLife.dinerBusy).length
   }
 }
 for(const el of document.querySelectorAll('#panel [data-activity]')){
   const a=actors.get(el.dataset.activity);
   if(!a)continue;
   const status=managerActivity(a.p);
   if(el.textContent!==status)el.textContent=status
 }
 for(const el of document.querySelectorAll('#panel [data-do=stroll]')){
   const a=actors.get(el.dataset.key);
   const text=motion.outings.has(a)?'跟去看看':'出去逛逛';
   if(el.textContent!==text)el.textContent=text;
 }
}
const thumbnails=new Map();
window.scene={sync,drawLamp,managerActivity,updateLeaders,handoff,handoffActive:()=>!!walk,
 meetLeader(key,invite){
   const guest=actors.get(key);
   if(paused||!guest||!motion.startVisit(motion.roomPair(guest),invite,true)){
     toast('等两位主管都有空时再约吧');return
   }
   act('leaders')
 },
 recordAction(action,key){
   if(paused){toast('正在重新连接工作室');return}
   if(action==='leadDance'&&!motion.inSuite(actors.get(key))){toast('等主管回到房间再邀请吧');return}
   RecordPlayer.action(action,motion,key);
   updateLeaders()
 },
 duplexLayout(){layout()},
 duplexWork(){
   if(workHidden||!width||!height)return;
   watch='';guide=null;camera=null;stopFollowing();overview=false;
   const center=splitView?.left>1?splitView.center:unit*1.5;
   const s=Math.min(width/(unit*2),height/workHeight);
   zoom=s/Math.min(width/W,height/H);
   dx=(W/2-center)*s;dy=(H/2-workHeight/2)*s;layout()
 },
 duplexRoster(){return offDuty.filter(p=>!actors.has(p.id))},
 get duplexBlocked(){return onDuty},
 stroll(key){
   stopHandoff();
   const a=actors.get(key);
   if(paused||!motion.takeBreak(a,lounge,{manual:true,dinerBusy:SocialLife.dinerBusy}))return false;
   camera=null;overview=false;watch='';guide=null;leaderView=true;following=a;layout();
   return true
 },
 socialFocus(){
   stopHandoff();
   stopFollowing();
   camera=null;overview=false;watch='';guide=null;
   lounge.visit=null;lounge.delay=6;layout()
 },
 loungeRoster(){return lounge.available(breakActors())},
 loungeView(kind,play,selection=null){
   stopHandoff();
   stopFollowing();
   if(!lounge.place(kind))return false;
   if(play&&selection&&!lounge.present(kind,breakActors(),selection))return false;
   camera=null;overview=false;watch=kind;guide=selection;layout();
   if(!play){lounge.visit=null;return true}
   return !!guide||lounge.start(kind,breakActors())
 },
 tiles(){
   if(!mapArt.naturalWidth)return;
   for(const tile of document.querySelectorAll('.tile.t3,.tile.t4')){
     const style=tile.classList.contains('t3')?3:4;
     if(!thumbnails.has(style)){
       const c=document.createElement('canvas');c.width=unit;c.height=667;
       const g=c.getContext('2d');
       g.drawImage(mapArt,0,118,439,549,0,118,unit,549);
       drawExtraRoom(g,mapArt,style);
       thumbnails.set(style,c)
     }
     const t=document.createElement('canvas');t.width=104;t.height=84;
     t.getContext('2d').drawImage(thumbnails.get(style),33,145,352,284,0,0,t.width,t.height);
     tile.replaceChildren(t)
   }
 },
 roomOnRight(id){
   const f=commons.find(r=>r.id===id);
   return f&&x0+(f.index+.5)*unit*scale>width/2
 },
 onRight(key){
   const a=[...actors.values()].find(r=>r.key===key&&r.visible);
   return a&&x0+a.x*scale>width*.5
 },
 zoom(action){
   stopHandoff();
   watch='';stopFollowing();
   if(action==='leaders'){
     leaderView=true;overview=false;camera=null;layout();return
   }
   if(['fit','original','shared','meetings'].includes(action)){
     zone=action;camera=null;
     overview=action==='fit';zoom=overview?fitZoom():1;dx=dy=0;layout(action==='original');
     if(action==='shared'||action==='meetings'){
       zoom=4/3;layout();
       const lower=commons.filter(r=>r.conference===(action==='meetings'));
       const f=lower.find(r=>r.team.length)||lower[0];
       if(f){
         dx=(W/2-(f.index+.5)*unit)*scale;
         dy=height/2-(fullHeight-H/2)*scale;layout()
       }
     }
   }else if(action==='west'||action==='east'){
     overview=false;
     dx+=(action==='west'?1:-1)*Math.min(width*.86,unit*scale*2);
     layout()
   }else rescale(zoom*(action==='plus'?1.25:.8))
 },
 showRoom(id){
   stopHandoff();
   watch='';stopFollowing();
   const upper=rooms.find(r=>r.id===id),r=upper||commons.find(r=>r.id===id);if(!r)return;
   zone=upper?'original':r.conference?'meetings':'shared';
   const span=r.span??1;
   overview=false;zoom=span>1?Math.min(1.36,4/Math.min(span,4)):upper?1.45:4/3;layout();
   dx=(W/2-(r.index+span/2)*unit)*scale;
   dy=upper?(H/2-390)*scale:height/2-(fullHeight-H/2)*scale;layout()
 },
 restore(){
   if(leaderView&&!following&&panel!=='leaders'&&panel!=='manager'){stopFollowing();layout()}
   if(camera){({zoom,dx,dy,overview,watch}=camera);if(overview)zoom=fitZoom();layout();camera=null}
 },
 locate(key){
   stopHandoff();
   const a=[...actors.values()].find(r=>r.key===key);if(!a||!a.visible)return false;
   if(!camera)camera={zoom,dx,dy,overview,watch};
   watch='';stopFollowing();
   overview=false;
   let left=a.x>W*.6;
   if(width<870||zoom!==1||world>W||a.y>H||dy!==0){
     zoom=Math.max(zoom,1.7);layout();
     dx=width*(left?.73:.27)-a.x*scale-(width-W*scale)/2;
     dy=height*.52-(a.y-54)*scale-(height-H*scale)/2;layout()
   }
   return left
 }};
})();
