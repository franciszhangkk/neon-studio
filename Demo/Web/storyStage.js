'use strict';
// A performance is a view of a saved chapter, never an owner of progress.
// Each cue is a complete cast/blocking snapshot, so reopening and skipping
// can arrive at the same picture without replaying purchases or invitations.
window.StoryStage=(()=>{
 const clamp=v=>Math.max(0,Math.min(1,v)),mix=(a,b,u)=>a+(b-a)*u;
 const ease=v=>{v=clamp(v);return v*v*(3-2*v)};
 const ids={澈:'story:che',满:'story:man'};
 const rooms={garden:'屋顶庭院',cat:'猫屋',cafe:'咖啡厅',games:'游戏厅',spa:'温泉足汤'};
 const actions={arrive:'empty',wave:'empty',talk:'empty',listen:'empty',read:'read',offerBook:'empty',offerCake:'empty',
   feed:'feed',water:'water',game:'games',offerSkewer:'empty',saveSeat:'empty',lookWindow:'empty',windBookmark:'empty',
   photo:'empty',rest:'empty',pet:'cat',sip:'cafe',foldPlane:'empty',point:'empty',write:'empty'};
 const objects={offerBook:'book',offerCake:'cake',offerSkewer:'skewer',foldPlane:'paperPlane',write:'notes',saveSeat:'plate'};
 let canvas=null,buffer=null,descriptor=null,book=null,options={},line=0,elapsed=0,lastTime=null,forced=false;
 let anchors={},heads={},sourceHeads={},bodies={},positions=new Map(),previous=new Map(),camera=null,layout=null,pieces={},layoutKey='';
 let width=0,height=0,rendered=false,flashAt=-Infinity,moment=null,labels=[],photoCanvas=null,photoID='';
 const current=()=>descriptor?.lines?.[line]||descriptor?.opening||descriptor||{};
 const cast=()=>Array.from(new Set(current().cast??descriptor?.cast??[]));
 const direction=key=>current().blocking?.[key]||current().pose?.[key]||{};
 const action=key=>direction(key).action||direction(key).gesture||(current().who===key?current().action:'listen')||'listen';
 const motion=()=>!!options.reduced||forced;
 const progress=()=>motion()?1:ease(elapsed/.85);
 function actor(key){
   const info=window.StoryCatalog?.speakers?.[key]||descriptor?.actors?.[key]||{};
   return {id:info.id||ids[key]||'story:'+key,name:info.name||key,source:info.source||'codex',style:info.style||0,story:true,key}
 }
 function prepare(){
   const room=descriptor?.room||'garden';
   const key=JSON.stringify([room,book?.decor,book?.leisure,book?.life]);
   if(layoutKey===key)return;
   pieces=window.Furniture?.layout(book||{},room)||{};
   layout=typeof FreePlan!=='undefined'?FreePlan.build(FreePlan.read(book||{},room,pieces)):null;
   layoutKey=key
 }
 function mount(element,description,ledger,settings={}){
   const same=descriptor?.key===description?.key;
   canvas=element;descriptor=description;book=ledger||{};options={...options,...settings};
   if(!buffer)buffer=document.createElement('canvas');
   prepare();
   if(!same){line=0;elapsed=0;lastTime=null;forced=false;positions=new Map();previous=new Map();camera=null;rendered=false;flashAt=-Infinity;moment=null}
   canvas?.setAttribute('role','img');
   canvas?.setAttribute('aria-label',(rooms[descriptor?.room]||'生活场景')+'中的故事演出');
   return snapshot()
 }
 function cue(index,settings={}){
   const next=Math.max(0,Math.min(Number(index)||0,Math.max(0,(descriptor?.lines?.length||1)-1)));
   if(next!==line){previous=new Map(positions);line=next;elapsed=0;lastTime=null;forced=false;rendered=false;moment=null}
   if(settings.instant)settle();
   return snapshot()
 }
 function settle(){forced=true;elapsed=2;return snapshot()}
 function clear(){canvas=null;descriptor=null;book=null;positions.clear();previous.clear();anchors={};heads={};sourceHeads={};bodies={};labels=[];camera=null;lastTime=null;rendered=false;flashAt=-Infinity;moment=null}
 // Only the explicit shutter control may request this effect. A photo cue
 // merely poses the residents; it must never pretend a picture was saved.
 function flash(){flashAt=lastTime??0}
 function playMoment(kind,settings={}){
   if(kind!=='plane'||!canvas||cast().length<2)return false;
   const keys=cast();moment={kind,age:0,from:settings.from||(keys.includes('澈')?'澈':keys[0]),to:settings.to||(keys.includes('满')?'满':keys[1])};
   return true
 }
 function clearGardenSpot(plan,point,others){
   if(!plan.points||!plan.nav||typeof FreePlan==='undefined'||!FreePlan.shape)return point;
   // A walkable tile can still sit behind the tall drawing of a flower gate.
   // Keep authored performances on a nearby clear tile instead of relying on
   // the live room's translucent-obstacle treatment to reveal their faces.
   const tall=Object.entries(plan.points).flatMap(([id,[x,y]])=>{
     const turn=plan.turns?.[id]||0,shape=FreePlan.shape('garden',id,turn);
     return turn!==4&&shape[4]>=90?[{x,y,half:shape[0],height:shape[4]}]:[]
   });
   const covers=([x,y],item)=>y<item.y&&y-38>item.y-item.height&&Math.abs(x-item.x)<item.half+38;
   const blocked=tall.filter(item=>covers(point,item));if(!blocked.length)return point;
   const [x,y,dir]=point,candidates=[];
   for(const item of blocked)candidates.push([x,item.y+16],[item.x-item.half-42,y],[item.x+item.half+42,y]);
   for(const dx of [0,-44,44,-88,88])for(const dy of [28,56,84])candidates.push([x+dx,y+dy]);
   candidates.sort((a,b)=>Math.hypot(a[0]-x,a[1]-y)-Math.hypot(b[0]-x,b[1]-y));
   const safe=candidates.find(p=>gardenSourceVisible(p)&&plan.nav.open(p)&&!tall.some(item=>covers(p,item))&&
     others.every(q=>Math.hypot(q[0]-p[0],q[1]-p[1])>=64)&&(!plan.entry||plan.nav.shortest(plan.entry,p)));
   return safe?[...safe,dir]:point
 }
 function gardenSourceVisible([x,y]){
   const w=canvas?.clientWidth||width||800,h=canvas?.clientHeight||height||360;
   const k=Math.min(w/928,h/418),left=(w/k-836)/2,floor=h/k-418;
   return (left+x-60)*k>=4&&(left+x+60)*k<=w-4&&(floor+y-118)*k>=4&&(floor+y+28)*k<=h-4
 }
 function slotPoint(key,index,plan){
   const room=descriptor.room,keys=cast(),spec=direction(key),spot=spec.spot||spec.slot||(index===0?'left':index===1?'right':'center');
   const a=action(key),kind=actions[a]||a;
   const side=spot==='window',zone=room==='garden'?['feed','water','scope'].includes(kind)?'pond':kind==='grill'?'patio':'bench':side?'window':'main';
   const kinds=keys.map(k=>actions[action(k)]||'chat');
   const prop=current().prop||descriptor.prop;
   let site;
   if(room==='garden')site=RoofDeck.seat(plan,kinds,index,1);
   else site=RoomPlan.seat(plan,room,zone,kinds,index);
   let [x,y,dir]=site;
   if(room!=='garden'&&spot==='center'){
     x=plan.table??plan.rug??plan.screen??plan.bath??375;y=252
   }
   if(room==='garden'&&spot==='center'){x=plan.bench?.x??418;y=(plan.bench?.y??269)+18}
   // More than two residents may stand along a foreground lane. Furniture
   // capacities remain a concern of the real outing planner, not this view.
   if(index>1){x+=(index-1)*88;y+=25}
   if(side&&room==='garden'){x=plan.bench?.x??104;y=(plan.bench?.y??269)-18}
   if(spot==='prop'&&room==='garden'){
     if(prop==='fish'&&plan.pond){x=plan.pond.x-143+index*60;y=plan.pond.y+63;dir=1}
     else if(prop==='telescope'&&plan.scope){x=plan.scope.x-70+index*145;y=plan.scope.y+14;dir=index?-1:1}
     else if(['windmill','bookmark','notes'].includes(prop)){x=355+index*112;y=357;dir=index?-1:1}
   }
   if(Number.isFinite(spec.facing))dir=spec.facing;
   else if(spec.facing==='left')dir=-1;
   else if(spec.facing==='right')dir=1;
   let seating=keys.length<3&&!['arrive','wave','point','pet','feed','water','offerBook','offerCake','offerSkewer','saveSeat','foldPlane','write'].includes(a)&&
     (room==='spa'||room==='cafe'&&spot!=='center'||room==='cat'&&a==='read'||room==='garden'&&zone==='bench');
   // A reading sofa has one authored seat. A listener stands alongside it;
   // two authored poses must never collapse to the same physical point.
   if(index&&room==='cat'&&kind==='read'&&kinds.slice(0,index).includes('read')){x+=84*index;y+=24;seating=false}
   // Free placement can put the bench on the extended live terrace, outside
   // this smaller source canvas. Camera panning cannot recover clipped art.
   // Use a standing lane for the whole cast without moving saved furniture.
   if(room==='garden'){
     const seats=keys.map((_,i)=>RoofDeck.seat(plan,kinds,i,1));
     if(!gardenSourceVisible([x,y])||seats.some(p=>!gardenSourceVisible(p))){
       x=418+(index-(keys.length-1)/2)*120;y=378;seating=false;
     }
   }
   if(room==='garden'&&!seating){
     const others=keys.map((_,i)=>i!==index?RoofDeck.seat(plan,kinds,i,1):null).filter(Boolean);
     [x,y,dir]=clearGardenSpot(plan,[x,y,dir],others)
   }
   return {x,y,dir,kind,seated:seating}
 }
 function pose(id,p,plan){
   const keys=cast(),index=keys.findIndex(k=>actor(k).id===id);if(index<0)return;
   const key=keys[index],spec=direction(key),a=action(key),end=slotPoint(key,index,plan);
   const resident=line===0&&descriptor.opening?.cast?.includes(key)&&!spec.enter&&a!=='arrive';
   const old=previous.get(key)||(resident?end:null),u=progress();
   const entry=spec.enter||a==='arrive'||!old;
   const start=old||{x:end.x+(index%2?135:-135),y:end.y+12};
   const route=plan.nav?.route([start.x,start.y],[end.x,end.y]);
   const sample=route?.length&&typeof RoofDeck!=='undefined'?RoofDeck.walk([start.x,start.y],route,u):null;
   p.x=sample?.x??mix(start.x,end.x,u);p.y=sample?.y??mix(start.y,end.y,u);p.dir=end.dir;
   p.kind=end.kind;p.walking=u<1&&(entry||Math.abs(start.x-end.x)>5||Math.abs(start.y-end.y)>5);
   if(a==='read'&&(current().prop||descriptor.prop)==='photo')p.kind='empty';
   p.stride=elapsed*2.7;p.seated=end.seated&&!p.walking;p.wave=false;p.leg=null;
   if(p.walking)p.dir=end.x>=start.x?1:-1;
   else{
     p.wave=['wave','talk','point','offerBook','offerCake','offerSkewer'].includes(a);
     p.gesture='hello';p.gestureTime=p.wave?(motion()?.35:.25+Math.sin(tick()*3)*.1):0;
     if(a==='pet'){p.gesture='pet';p.gestureTime=motion()?.65:.35+clamp(elapsed/2)*.5;p.seated=false}
   }
   positions.set(key,{x:p.x,y:p.y,dir:p.dir,kind:p.kind,action:a,walking:p.walking});
 }
 function tick(){return lastTime??0}
 function object(g,name,x,y,t,scale=1){
   g.save();g.translate(x,y);g.scale(scale,scale);
   const r=(a,b,w,h,color)=>{g.fillStyle=color;g.fillRect(a,b,w,h)};
   if(name==='photo'){
     const pair=new Set(['story:che','story:man']);
     const saved=book?.polaroids?.findLast(p=>p.manual===true&&p.room==='spa'&&pair.has(p.a?.id)&&pair.has(p.b?.id)&&p.a.id!==p.b.id);
     if(saved&&window.Polaroids?.render){
       if(photoID!==saved.id){photoCanvas=document.createElement('canvas');photoCanvas.width=500;photoCanvas.height=500;Polaroids.render(photoCanvas,saved);photoID=saved.id}
       g.drawImage(photoCanvas,-25,-47,50,50)
     }
   }else if(['book','cake','cup'].includes(name))Furniture.sprite(g,{book:'books',cake:'cake',cup:'cup'}[name],0,0,1.1,t);
   else if(name==='skewer'){
     r(-24,-2,49,3,'#f1bd77');for(let i=0;i<3;i++){r(-17+i*14,-8,10,13,'#6b3440');r(-16+i*14,-7,8,10,'#e38e4d');r(-14+i*14,-6,5,2,'#ffd183')}
   }else if(name==='paperPlane'){
     g.fillStyle='#fff0c7';g.beginPath();g.moveTo(-24,-13);g.lineTo(29,0);g.lineTo(-17,13);g.lineTo(-8,0);g.closePath();g.fill();
     g.strokeStyle='#a29baf';g.lineWidth=2;g.beginPath();g.moveTo(-24,-13);g.lineTo(-8,0);g.lineTo(29,0);g.stroke()
   }else if(['notes','bookmark','plate','camera','photo'].includes(name)){
     if(name==='camera'){r(-21,-21,42,27,'#181f3c');r(-17,-24,12,5,'#c9dbe4');r(-9,-18,18,18,'#8ee9df');r(-6,-15,12,12,'#253351')}
     else if(name==='plate'){g.fillStyle='#efddbf';g.beginPath();g.ellipse(0,-2,25,7,0,0,Math.PI*2);g.fill();object(g,'skewer',0,-7,t,.75)}
     else{
       r(-20,-30,40,33,'#30304c');r(-18,-28,36,29,'#fff2cc');
       if(name==='photo'){r(-14,-25,28,20,'#657aa4');r(-10,-19,8,9,'#9c71cf');r(3,-19,8,9,'#ef97ac')}
       else if(name==='bookmark'){
         for(const [a,b] of [[-4,-18],[2,-18],[-4,-12],[2,-12]])r(a,b,6,6,'#fff');r(-1,-15,6,6,'#e5c768');r(0,-9,2,10,'#75ac81')
       }else for(let i=0;i<3;i++)r(-12,-20+i*6,20-i*3,2,'#9c8c9a')
     }
   }
   g.restore()
 }
 function paint(g,t,art){
   const c=current(),keys=cast(),spoken=keys.includes(c.who)?c.who:null;
   for(const key of keys){
     const p=positions.get(key);if(!p||p.walking)continue;
     const a=action(key),prop=a==='read'&&(c.prop||descriptor.prop)==='photo'?'photo':objects[a];
     if(prop){
       let x=p.x+p.dir*35,y=p.y-42;
       const other=positions.get(keys.find(k=>k!==key));
       if(other&&['offerBook','offerCake','offerSkewer'].includes(a)){
         const u=motion()?1:clamp((elapsed-.45)/1.05);
         // Pass at chest height and on the receiving side of the body. The
         // former shoulder-height arc put cake and skewers over the eyes.
         x=mix(p.x+p.dir*40,other.x+other.dir*40,u);y=mix(p.y-22,other.y-22,u)-Math.sin(u*Math.PI)*6
       }
       if(a==='saveSeat'){x+=p.dir*25;y=mix(y,p.y-18,motion()?1:clamp(elapsed));}
       object(g,a==='foldPlane'&&!motion()&&elapsed<.6?'notes':prop,x,y,t,1.2)
     }
     if(key===spoken){
       art.oval(g,p.x,p.y+7,38,5,'#71f5d93f');
       const wave=motion()?0:Math.sin(t*3.6)*2.5;
       const ex=Math.round(p.x),ey=Math.round(p.y-114+wave);
       if(['pet','photo','offerSkewer','saveSeat'].includes(a)){
         art.heart(g,ex,ey+3,1.05)
       }else if(['wave','point','foldPlane'].includes(a)){
         art.bar(g,ex-9,ey-9,18,13,'#122742e8');art.bar(g,ex-8,ey-8,16,11,'#1e3b5e');
         art.bar(g,ex-1,ey-6,2,5,'#ffe28a');art.bar(g,ex-1,ey,2,2,'#ffe28a')
       }else{
         art.bar(g,ex-11,ey-9,22,13,'#10253de8');art.bar(g,ex-10,ey-8,20,11,'#193954');
         const dot=motion()?1:Math.floor(t*4)%3;
         for(let i=0;i<3;i++)art.bar(g,ex-6+i*5,ey-3+(i===dot?-1:0),2,2,i===dot?'#8efff0':'#65f4dd99')
       }
     }
   }
   if(moment?.kind==='plane'){
     const from=positions.get(moment.from),to=positions.get(moment.to);
     if(from&&to){
       const u=motion()?1:clamp(moment.age/1.7),x=mix(from.x,to.x,u),y=mix(from.y-54,to.y-44,u)-Math.sin(u*Math.PI)*92;
       g.save();g.translate(x,y);g.rotate((to.x<from.x?Math.PI:0)+Math.sin(u*Math.PI*2)*.2);object(g,'paperPlane',0,0,t,1.05);g.restore();
       if(u===1)art.heart(g,to.x,to.y-107,1.4)
     }
   }
 }
 function framed(g,w,h,base,scale){
   const keys=cast(),focus=current().focus||descriptor.focus;
   let targets=focus==='prop'?[]:keys.filter(k=>focus===k);
   // Frame all present people so listening and reacting remain visible.
   if(keys.length)targets=keys;
   const points=targets.map(k=>base['guest'+keys.indexOf(k)]).filter(Boolean);
   const xs=points.map(p=>p.x),ys=points.map(p=>p.y-Math.max(0,p.reach)*.42);
   let cx=xs.length?(Math.min(...xs)+Math.max(...xs))/2:w/2;
   let cy=ys.length?(Math.min(...ys)+Math.max(...ys))/2:h*.57;
   let zoom=descriptor.room==='garden'?1.5:1.22;
   if(points.length>2)zoom=1.05;
   if(xs.length>1)zoom=Math.min(zoom,(w-100)/(Math.max(...xs)-Math.min(...xs)+130));
   zoom=Math.max(1,zoom);cx=Math.max(w/(2*zoom),Math.min(w-w/(2*zoom),cx));cy=Math.max(h/(2*zoom),Math.min(h-h/(2*zoom),cy));
   const target={x:cx,y:cy,zoom};
   if(!camera||motion())camera=target;
   else{camera.x=mix(camera.x,target.x,.12);camera.y=mix(camera.y,target.y,.12);camera.zoom=mix(camera.zoom,target.zoom,.12)}
   const transform=p=>({x:(p.x-camera.x)*camera.zoom+w/2,y:(p.y-camera.y)*camera.zoom+h/2,reach:p.reach*camera.zoom,
     radius:(p.radius||Math.abs(p.reach)*.45)*camera.zoom,above:!!p.above});
   const headBounds=a=>{
     const radius=a.radius||Math.abs(a.reach)*.45,bodyHeight=Math.max(30,radius/.45),top=a.above?a.y+5:a.y-a.reach-bodyHeight*.12;
     const halfWidth=Math.max(14,radius*1.08),headHeight=Math.max(20,bodyHeight*.62);
     return {x:a.x,y:top,left:a.x-halfWidth,top,right:a.x+halfWidth,bottom:top+headHeight,width:halfWidth*2,height:headHeight}
   };
   // Fit after interpolation as well as at the destination. A seated reader
   // can have a higher head than the feet-based camera estimate predicts.
   for(let attempt=0;attempt<3&&points.length;attempt++){
     const faces=points.map(p=>headBounds(transform(p))),left=Math.min(...faces.map(p=>p.left)),right=Math.max(...faces.map(p=>p.right)),
       top=Math.min(...faces.map(p=>p.top)),bottom=Math.max(...faces.map(p=>p.bottom));
     const fit=Math.min(1,(w-12)/(right-left),(h-12)/(bottom-top));
     if(fit<.999){camera.zoom*=fit;continue}
     camera.x+=(left<6?left-6:right>w-6?right-(w-6):0)/camera.zoom;
     camera.y+=(top<6?top-6:bottom>h-6?bottom-(h-6):0)/camera.zoom;
     break
   }
   g.save();g.translate(w/2,h/2);g.scale(camera.zoom,camera.zoom);g.translate(-camera.x,-camera.y);
   g.drawImage(buffer,0,0,w*scale,h*scale,0,0,w,h);g.restore();
   anchors={};keys.forEach((key,i)=>{if(base['guest'+i])anchors[key]=transform(base['guest'+i])});
   // Rooftop normally exposes a name/hit anchor at the feet (or above a
   // rotated sofa). Derive conservative head bounds in the same final camera
   // coordinates so speech can protect every face, including listeners.
   heads={};sourceHeads={};bodies={};
   keys.forEach((key,i)=>{
     const a=base['guest'+i];if(!a)return;
     sourceHeads[key]=headBounds(a)
   });
   for(const [key,a] of Object.entries(anchors)){
     const bodyHeight=Math.max(30,a.radius/.45),top=a.above?a.y+5:a.y-a.reach-bodyHeight*.12;
     const bottom=a.above?top+bodyHeight:a.y-12*camera.zoom;
     heads[key]=headBounds(a);
     bodies[key]={left:heads[key].left,top,right:heads[key].right,bottom:Math.max(heads[key].bottom,bottom)}
   }
 }
 function detail(g,w,h,t){
   if(cast().length||descriptor.mode!=='detail')return;
   const c=current(),prop=c.prop||descriptor.prop;
   if(!['windmill','bookmark','notes','book','photo','paperPlane','skewer','plate','cake','cup','camera'].includes(prop))return;
   // An explicit foreground insert, not a second set of objects floating in
   // the live garden. The wooden tabletop gives every object a clear support.
   g.save();g.fillStyle='#0b162be8';g.fillRect(0,0,w,h);
   const board=g.createLinearGradient(0,h*.48,0,h);board.addColorStop(0,'#a66e56');board.addColorStop(1,'#5a3841');
   g.fillStyle=board;g.beginPath();g.moveTo(w*.12,h*.46);g.lineTo(w*.88,h*.46);g.lineTo(w,h);g.lineTo(0,h);g.closePath();g.fill();g.save();g.clip();
   g.strokeStyle='#e2a47777';g.lineWidth=2;
   for(let i=0;i<7;i++){const y=h*(.49+i*.078);g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}g.restore();
   g.fillStyle='#22182b';g.fillRect(0,h-9,w,9);
   const x=w*.5,y=h*.77,s=Math.min(w/570,h/250,1.7);
   g.translate(x,y);g.scale(s,s);
   const openBook=(bx,by,size)=>{
     g.save();g.translate(bx,by);g.scale(size,size);
     g.fillStyle='#27243d';g.fillRect(-48,-29,96,37);
     for(const d of [-1,1]){
       g.fillStyle='#fff1ca';g.fillRect(d<0?-46:2,-28,44,33);
       g.fillStyle='#c8b18f';for(let i=0;i<4;i++)g.fillRect(d<0?-39:9,-20+i*5,29-i*2,1.5)
     }
     g.fillStyle='#a88977';g.fillRect(-1,-28,2,34);g.restore()
   };
   if(prop==='windmill'){
     const u=motion()?1:clamp(elapsed/1.8);
     const clue=descriptor.chapter===3&&descriptor.step===3;
     Furniture.sprite(g,'wheel',-119,0,3.2,clue?0:t);
     Furniture.sprite(g,'daisy',-47,15,2.4,t);
     openBook(91,7,1.45);
     if(clue){
       // This is the clue before the real interaction: the flower waits on
       // the stopped blade. Only the acknowledged ending lets it fall.
       const px=-119,py=-84+(motion()?0:Math.sin(t*2)*(1-u)*2);
       g.fillStyle='#fff9e8';g.fillRect(px-9,py-3,19,7);g.fillRect(px-3,py-9,7,19);g.fillStyle='#f4cd62';g.fillRect(px-3,py-3,7,7)
     }
   }else if(prop==='bookmark'){
     openBook(0,7,2.35);
     const u=motion()?1:ease(elapsed/1.3),px=-20+Math.sin(u*Math.PI)*40,py=-14-90*(1-u);
     g.fillStyle='#fff9e8';g.fillRect(px-12,py-4,25,9);g.fillRect(px-4,py-12,9,25);g.fillStyle='#edc95d';g.fillRect(px-4,py-4,9,9)
   }else if(prop==='book')openBook(0,4,2.6);
   else object(g,prop,0,0,t,3.4);
   g.restore()
 }
 function names(g,w,h){
   const active=current().who;
   g.font='600 12px -apple-system, BlinkMacSystemFont, sans-serif';g.textAlign='center';g.textBaseline='middle';
   labels=Object.entries(anchors).map(([key,a])=>{
     const text=actor(key).name,width=Math.min(102,Math.max(52,(g.measureText(text)?.width||text.length*12)+20));
     return {key,text,width,height:24,x:Math.max(width/2+5,Math.min(w-width/2-5,a.x)),
       y:Math.max(16,Math.min(h-17,a.y+(a.reach<0?-a.reach:0)+9)),active:key===active,anchor:a}
   }).sort((a,b)=>a.x-b.x);
   for(let i=1;i<labels.length;i++){
     const a=labels[i-1],b=labels[i],gap=(a.width+b.width)/2+6;
     if(Math.abs(a.y-b.y)<26&&b.x-a.x<gap)b.x=a.x+gap
   }
   if(labels.length){
     const end=labels.at(-1),shift=Math.max(0,end.x+end.width/2+5-w);
     for(const label of labels)label.x-=shift;
   }
   for(const label of labels){
     const {x,y,width,text,active,anchor}=label;
     if(Math.abs(x-anchor.x)>10){g.strokeStyle='#c0d8e966';g.lineWidth=1;g.beginPath();g.moveTo(anchor.x,Math.max(8,Math.min(h-30,anchor.y)));g.lineTo(x,y-10);g.stroke()}
     g.fillStyle=active?'#0a4a49f2':'#111c30dd';g.strokeStyle=active?'#71f5d9':'#6e819d80';g.lineWidth=active?1.5:1;
     g.beginPath();g.roundRect(x-width/2,y-12,width,24,8);g.fill();g.stroke();
     g.fillStyle=active?'#bffff0':'#bdc9da';g.fillText(text,x,y+.5)
   }
 }
 function frame(time,cute=options.cute??true,reduced=options.reduced??false){
   if(!canvas||!descriptor||!book||!window.Rooftop)return;
   options={...options,cute,reduced:!!reduced};
   const t=Number.isFinite(time)?time:0;
   if(lastTime!==null){const dt=Math.max(0,Math.min(.1,t-lastTime));elapsed+=dt;if(moment){moment.age+=dt;if(moment.age>3)moment=null}}lastTime=t;
   const w=canvas.clientWidth||width||800,h=canvas.clientHeight||height||360;
   if(!(w>0&&h>0))return;
   width=w;height=h;
   const ratio=Math.min(window.devicePixelRatio||1,2),pw=Math.round(w*ratio),ph=Math.round(h*ratio);
   if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
   if(buffer.width!==pw||buffer.height!==ph){buffer.width=pw;buffer.height=ph;camera=null}
   const b=buffer.getContext('2d'),g=canvas.getContext('2d');
   b.setTransform(ratio,0,0,ratio,0,0);b.clearRect(0,0,w,h);g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);
   const keys=cast(),visitors=keys.map(actor),kinds=keys.map(k=>actions[action(k)]||'chat');
   const group={zone:'main',visitors,arrive:1,since:3,actions:kinds,activity:kinds[0]||'chat',offset:0};
   if(descriptor.room==='garden')group.zone=['feed','water'].includes(kinds[0])?'pond':'bench';
   const sky=window.StudioGallery?.sky||options.sky||{phase:'night',weather:'clear',backdrop:Ambience.selectedBackdrop(book.life)};
   const base=Rooftop.draw(b,w,h,motion()?0:t,descriptor.room,sky,book.leisure||{},
     {groups:keys.length?[group]:[],cute,reduced:!!options.reduced,performance:{pose,paint},detail:true,
       book,pieces,layout,deck:typeof RoofDeck!=='undefined'?RoofDeck.order(book):undefined,
       interior:descriptor.room!=='garden'&&typeof RoomPlan!=='undefined'?RoomPlan.order(book,descriptor.room):undefined,
       lanterns:(book.social?.rooms||[]).includes('roof'),floorClock:t,catClock:t,allowVisit:false});
   framed(g,w,h,base,ratio);
   detail(g,w,h,t);
   const shade=g.createLinearGradient(0,0,0,h);shade.addColorStop(0,'#08101f10');shade.addColorStop(.7,'#08101f00');shade.addColorStop(1,'#08101f50');g.fillStyle=shade;g.fillRect(0,0,w,h);
   names(g,w,h);
   if(!options.reduced&&t>=flashAt&&t-flashAt<.22){g.fillStyle='#fff6df'+Math.round(150*(1-(t-flashAt)/.22)).toString(16).padStart(2,'0');g.fillRect(0,0,w,h)}
   rendered=true;
 }
 function snapshot(){
   const c=current();return {key:descriptor?.key||'',line,cast:cast(),active:!!canvas,speaker:c.who||'',action:c.action||'',
     mode:descriptor?.mode||'',room:descriptor?.room||'',settled:forced||!!options.reduced||elapsed>=1.5,
     focus:c.focus||descriptor?.focus||'',anchors:{...anchors},heads:Object.fromEntries(Object.entries(heads).map(([key,value])=>[key,{...value}])),
     sourceHeads:Object.fromEntries(Object.entries(sourceHeads).map(([key,value])=>[key,{...value}])),
     bodies:Object.fromEntries(Object.entries(bodies).map(([key,value])=>[key,{...value}])),labels:labels.map(({anchor,...label})=>({...label})),width,height,rendered,
     moment:moment?{...moment}:null,
     actors:Object.fromEntries([...positions].filter(([key])=>cast().includes(key)).map(([k,p])=>[k,{...p}]))}
 }
 return {mount,cue,frame,settle,clear,flash,playMoment,snapshot};
})();
