'use strict';
// One draft per editor session. Nothing is sent to the ledger until Save.
window.FreeEditor=(()=>{
 const floors={garden:'RF 庭院',cat:'2F 猫屋',cafe:'3F 咖啡厅',games:'4F 游戏厅',spa:'5F 足汤'};
 let state=null,pending=null,frame=0;
 const active=()=>panel==='freeLayout';
 const button=(a,k,s,style='',off=false)=>btn('free'+a,s,k,style,off);
 const raw=(b,r)=>b.decor?.positions?.[r]||{};
 const changed=s=>FreePlan.key(s.draft)!==FreePlan.key(s.before);
 const same=(a,b)=>FreePlan.key(a)===FreePlan.key(b);
 function label(id){
   const {room,pieces}=state;
   if(FreePlan.small(id))return FloorShop.title(room,Number(id.slice(1)));
   if(room==='garden')return RoofDeck.label(id)||FloorShop.title(id);
   if(!pieces[RoomPlan.fixtures[id]])return ({sofa:'猫窝',tree:'窗边坐垫',pastry:'茶座'})[id]||RoomPlan.names[id];
   return RoomPlan.names[id]
 }
 function open(room,item){
   const b=data().book;
   if(!Object.hasOwn(floors,room)||pending)return;
   if(!FloorShop.owns(b,room)){act('floorShop',room);return}
   const pieces={...Furniture.layout(b,room)},view=FreePlan.read(b,room,pieces);
   const before=raw(b,room),plan=FreePlan.build(view);
   state={...view,source:sim,before,plan,draft:{...view.positions},past:[],future:[],routes:false,
     id:Object.hasOwn(plan.points,item)?item:Object.keys(plan.points)[0]};
   loungeOpen=false;panel='freeLayout';renderPanel()
 }
 function markup(){
   const {room,plan,id}=state,b=data().book;
   const deck=room==='garden';
   return '<div class="freeCanvas'+(deck?' wideRoof':'')+'">'+
     '<div class="freeFloors">'+Object.entries(floors).map(([k,title])=>button('Floor',k,title+(FloorShop.owns(b,k)?'':icon('lock')),room===k?'chosen':'')).join('')+'</div>'+
     '<div class="freeViewport"><canvas tabindex="0" aria-label="拖动家具，按 R 转向，方向键微调"></canvas>'+
       '<div class="freeTools">'+button('Undo','','↶ 撤销')+button('Redo','','↷ 重做')+button('Reset','','恢复布局')+'</div>'+
       button('Routes','','显示路线','freeRoute')+
     '</div><div class="freeShelf">'+(deck?'<select class="freeList" aria-label="选择天台物品">'+Object.keys(plan.points).map(k=>'<option value="'+k+'">'+label(k)+'</option>').join('')+'</select>':'')+
     '<div class="freeItems">'+Object.keys(plan.points).map(k=>button('Pick',k,label(k),k===id?'chosen':'')).join('')+'</div></div>'+
     '<div class="freeBottom"><div aria-live="polite"><strong></strong><span></span><p></p></div>'+
       (deck?button('Stow','','收起','freeStore'):'')+button('Turn','','↻ 转向','freeStore')+
       button('Store','',icon('shop')+' 商店','freeStore')+button('Save','','保存布置','primary')+'</div></div>'
 }
 function update(){
   const s=state,root=$('.freeCanvas');if(!root)return;
   const el=k=>root.querySelector('[data-do=free'+k+']');
   const p=s.plan.points[s.id],err=s.plan.errors[0],stored=s.plan.stored?.includes(s.id);
   if(s.room==='garden'){
     const list=root.querySelector('.freeList');
     list.value=s.id;
     for(const o of list.options){
       const title=(s.plan.stored.includes(o.value)?'收纳 · ':'')+label(o.value);
       if(o.text!==title)o.text=title
     }
     el('Stow').hidden=!RoofDeck.storage(s.id);
     el('Stow').textContent=stored?'摆回':'收起';
     el('Stow').disabled=list.disabled=!!pending
   }
   el('Turn').textContent='↻ 转向 '+(stored?'':(s.plan.turns[s.id]*90)+'°');
   el('Turn').title='顺时针转 90° · 快捷键 R';
   el('Turn').disabled=!!stored||!!pending;
   const disable=(k,off)=>{el(k).disabled=!!pending||off};
   disable('Undo',!s.past.length);disable('Redo',!s.future.length);
   disable('Reset',!Object.keys(s.draft).length);
   disable('Save',!changed(s)||!!err);disable('Store',false);
   el('Save').textContent=pending?'保存中…':changed(s)?'保存布置':'已保存';
   el('Routes').textContent=s.routes?'隐藏路线':'显示路线';
   el('Routes').classList.toggle('on',s.routes);
   el('Routes').setAttribute('aria-pressed',String(s.routes));
   for(const b of root.querySelectorAll('[data-do=freePick]')){
     const active=b.dataset.key===s.id;
     b.classList.toggle('stowed',!!s.plan.stored?.includes(b.dataset.key));
     b.classList.toggle('chosen',active);b.setAttribute('aria-pressed',String(active))
   }
   const row=root.querySelector('.freeBottom');
   row.classList.toggle('invalid',!!err);
   row.querySelector('strong').textContent=label(s.id);
   row.querySelector('span').textContent='X '+p[0]+'   Y '+p[1];
   row.querySelector('p').textContent=err?(s.plan.points[err.id]?label(err.id)+' · ':'')+err.message:s.notice||(stored?'已收起，点击地板重新放置。':'')||
     (changed(s)?'可以继续移动其他家具，保存后生效。':'拖动或点地板放置，按 R 转向，方向键微调。')
 }
 function choose(id){
   if(!state.plan.points[id])return;
   state.id=id;state.notice='';update();
   const el=$('.freeItems .chosen');
   if(el){
     const shelf=el.parentElement;
     if(el.offsetLeft<shelf.scrollLeft)shelf.scrollLeft=el.offsetLeft;
     if(el.offsetLeft+el.offsetWidth>shelf.scrollLeft+shelf.clientWidth)shelf.scrollLeft=el.offsetLeft+el.offsetWidth-shelf.clientWidth
   }
 }
 function set(draft){
   state.draft=draft;state.notice='';
   state.plan=FreePlan.build({...state,positions:draft});update()
 }
 function push(from){
   if(same(from,state.draft))return;
   state.past.push(from);if(state.past.length>80)state.past.shift();
   state.future.length=0;update()
 }
 function put(id,x,y,turn=state.plan.turns?.[id]%4||0,inPlace=false){
   const [l,t,r,b]=FreePlan.limits(state.room,id,turn);
   // Turns keep the anchor (including a wall shelf) fixed. An invalid
   // orientation can be turned again or dragged clear before saving.
   const point=inPlace?[x,y]:[Math.round(Math.min(r,Math.max(l,x))),Math.round(Math.min(b,Math.max(t,y)))];
   if(FreePlan.same(point,state.plan.points[id])&&turn===(state.plan.turns?.[id]||0))return;
   const next={...state.draft,[id]:turn?[...point,turn]:point};
   if(!turn&&FreePlan.same(point,state.plan.defaults[id]))delete next[id];
   set(next)
 }
 function overlay(g,world,time){
   const {id,plan,room,routes}=state;
   const [x,y]=plan.points[id],bad=plan.errors.length>0;
   const color=bad?'#ff827c':'#70ffdf';
   const {k}=world;
   g.save();g.scale(k,k);g.translate(world.x,world.y);
   if(room==='garden'){
     const [l,t,r,b]=RoofDeck.area;
     g.fillStyle='#06122880';g.fillRect(l-4096,t,4096,b-t);g.fillRect(r,t,4096,b-t);
     g.strokeStyle='#aafbee96';g.lineWidth=2/k;g.setLineDash([10/k,10/k]);g.strokeRect(l,t,r-l,b-t);g.setLineDash([]);
     if(plan.stored.includes(id)){g.restore();return}
   }
   g.lineWidth=3.5/k;g.lineJoin='round';g.lineCap='round';
   for(const r of plan.rects){
     const selected=r.id===id,conflict=plan.errors.some(e=>e.id===r.id||e.other===r.id);
     if(!selected&&!conflict)continue;
     g.beginPath();g.roundRect(r.l,r.t,r.r-r.l,r.b-r.t,7);
     g.fillStyle=(conflict?'#fd504b':color)+'44';g.fill();
     g.strokeStyle=conflict?'#ff827c':color;g.stroke()
   }
   const circle=(a,b,r,fill)=>{g.beginPath();g.arc(a,b,r,0,Math.PI*2);g.fillStyle=fill;g.fill()};
   if(routes){
     const seats=plan.seats[id]||[];
     const nav=plan.nav,goal=seats[0]&&nav.edge(seats[0],id);
     const via=goal&&nav.shortest(plan.entry,goal);
     if(via){
       g.beginPath();g.moveTo(...plan.entry);for(const p of via)g.lineTo(p[0],p[1]);
       g.strokeStyle='#07162cbb';g.lineWidth=8/k;g.stroke();
       g.setLineDash([12/k,10/k]);g.lineDashOffset=-time*22/k;
       g.strokeStyle=color;g.lineWidth=4/k;g.stroke();g.setLineDash([]);
       circle(...plan.entry,7,'#9fffe7');
       for(const seat of seats){
         const p=nav.edge(seat,id);if(!p)continue;
         circle(p[0],p[1],12,'#0b2137');
         for(const d of [-1,1]){g.beginPath();g.ellipse(p[0]+4*d,p[1]+d*2,2.6,5,0,0,Math.PI*2);g.fillStyle=color;g.fill()}
       }
     }
   }
   const h=FreePlan.shape(room,id,plan.turns?.[id])[4],v=id==='pond'?y:y-Math.min(h*.55,54);
   circle(x,v,15,'#081932de');circle(x,v,13,color);
   if(room!=='garden'){
     g.save();g.translate(x,v);g.rotate(plan.turns[id]*Math.PI/2);
     g.beginPath();g.moveTo(-6,12);g.lineTo(0,20);g.lineTo(6,12);
     g.fillStyle=color;g.fill();g.restore()
   }
   g.strokeStyle='#10213a';g.lineWidth=2;
   for(const d of [-1,1])for(const e of [-1,1]){
     g.beginPath();g.moveTo(x+4*d,v+8*e);g.lineTo(x+8*d,v+8*e);g.lineTo(x+8*d,v+4*e);g.stroke()
   }
   g.restore()
 }
 function paint(){
   const c=$('.freeViewport canvas'),s=state;
   if(!c)return;
   const g=c.getContext('2d'),reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   let world,last=-Infinity,drag;
   const list=$('.freeList');
   if(list)list.onchange=()=>{choose(list.value);c.focus({preventScroll:true})};
   const shelf=$('.freeItems');
   shelf.onwheel=e=>{
     if(!e.deltaX&&shelf.scrollWidth>shelf.clientWidth){e.preventDefault();shelf.scrollLeft+=e.deltaY}
   };
   function show(time){
     if(!c.isConnected||!active()||s!==state)return;
     const w=2*c.clientWidth,h=2*c.clientHeight;
     if(w&&h&&(time-last>=(drag?15:50)||w!==c.width||h!==c.height)){
       if(w!==c.width||h!==c.height){c.width=w;c.height=h}
       last=time;
       const t=reduced?0:time/1000;
       const a=Rooftop.draw(g,w,h,t,s.room,StudioGallery.sky,s.leisure,
         {book:data().book,selected:s.id,pieces:s.pieces,lanterns:FloorShop.owns(data().book,'roof'),reduced,editFree:true,layout:s.plan,catClock:4});
       world=a.world;overlay(g,world,t)
     }
     frame=requestAnimationFrame(show)
   }
   function point(e){
     const area=c.getBoundingClientRect();
     return [(e.clientX-area.left)*2/world.k-world.x,(e.clientY-area.top)*2/world.k-world.y]
   }
   function hit([x,y]){
     let best=null,score=Infinity;
     for(const [id,[a,b]] of Object.entries(s.plan.points)){
       if(s.plan.stored?.includes(id))continue;
       const [w,,front,,h]=FreePlan.shape(s.room,id,s.plan.turns?.[id]);
       if(Math.abs(x-a)>w+10||y>b+Math.max(front,22)||y<b-h)continue;
       const d=Math.hypot(x-a,y-b+(id==='pond'?0:Math.min(h*.55,54)))-(FreePlan.small(id)?30:0)-(id===s.id?12:0);
       if(d<score){score=d;best=id}
     }
     return best
   }
   c.onpointerdown=e=>{
     if(pending||drag||e.button||!world)return;
     const [x,y]=point(e),item=hit([x,y]);
     if(item)choose(item);
     const [a,b]=s.plan.points[s.id];
     drag={pointer:e.pointerId,from:s.draft,dx:item?x-a:0,dy:item?y-b:0,px:x,py:y,empty:!item};
     c.setPointerCapture(e.pointerId);c.classList.add('moving');c.focus({preventScroll:true});
     if(!item)put(s.id,x,y)
   };
   c.onpointermove=e=>{
     if(!world||pending)return;
     const [x,y]=point(e);
     if(!drag){c.style.cursor=hit([x,y])?'grab':'crosshair';return}
     if(e.pointerId!==drag.pointer)return;
     if(drag.empty||Math.hypot(x-drag.px,y-drag.py)>2){drag.moved=true;put(s.id,x-drag.dx,y-drag.dy)}
   };
   c.onpointerup=e=>{
     if(!drag||drag.pointer!==e.pointerId)return;
     const [x,y]=point(e);
     if(drag.empty||drag.moved)put(s.id,x-drag.dx,y-drag.dy);
     push(drag.from);drag=null;c.classList.remove('moving')
   };
   c.onpointercancel=c.onlostpointercapture=e=>{
     if(!drag||drag.pointer!==e.pointerId)return;
     set(drag.from);drag=null;c.classList.remove('moving')
   };
   const keydown=e=>{
     if(e.target===list)return;
     if(!pending&&!drag&&(e.code==='KeyR'||e.key.toLowerCase()==='r')&&!e.metaKey&&!e.ctrlKey&&!e.altKey){
       e.preventDefault();e.stopPropagation();if(!e.repeat)action('freeTurn');return
     }
     const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key];
     if(!d||pending||drag)return;
     e.preventDefault();e.stopPropagation();
     const [x,y]=s.plan.points[s.id],n=e.shiftKey?10:1,before=s.draft;
     put(s.id,x+n*d[0],y+n*d[1]);push(before)
   };
   c.closest('.freeCanvas').addEventListener('keydown',keydown,true);
   cancelAnimationFrame(frame);show(performance.now());choose(s.id);
   c.focus({preventScroll:true})
 }
 function save(){
   const s=state,b=data().book;
   if(!changed(s)||s.plan.errors.length||s.source!==sim||(!sim&&!bridge))return;
   const q={room:s.room,order:s.order,inventory:s.pieces,before:s.before,after:s.draft};
   if(!same(raw(b,q.room),q.before)||!same(Furniture.layout(b,q.room),q.inventory)||FreePlan.order(b,q.room).join()!==q.order.join()){
     toast('这层的布置已更新，请重新打开');return
   }
   pending={q,source:sim,book:b};update();
   if(!sim){send('placeFreely',JSON.stringify(q));return}
   (b.decor.positions??={})[q.room]=q.after;render()
 }
 function settle(b){
   if(!pending)return;
   if(pending.source!==sim){pending=null;return}
   if(!sim&&pending.book===b)return;
   const {q}=pending;pending=null;
   if(!same(raw(b,q.room),q.after)){if(active()){state.notice='保存未完成，请重新打开';update()}return}
   if(active()){
     panel='';Duplex.reveal(q.room);
     toast(AfterHours.roomWaiting(q.room)?'布置已保存，当前互动结束后移动':'已保存布置 · 未扣积分')
   }
 }
 function action(a,k){
   if(a==='freeOpen'){open(k||Duplex.room);return true}
   if(a==='freeArrange'){
     const [room,id]=k.includes('/')?k.split('/'):['garden',k];
     open(room,id);return true
   }
   if(!a.startsWith('free')||!active())return false;
   if(pending)return true;
   const s=state;
   switch(a){
     case 'freeFloor':case 'freeStore':
       if(changed(s)){toast('请先保存，或撤销本层修改');break}
       if(a==='freeFloor')open(k);else act('floorShop',s.room);
       break;
     case 'freePick':choose(k);$('.freeViewport canvas')?.focus({preventScroll:true});break;
     case 'freeTurn':case 'freeStow':{
       const before=s.draft,turn=s.plan.turns[s.id],[x,y]=s.plan.points[s.id];
       if(a==='freeTurn'&&turn!==4)put(s.id,x,y,(turn+1)%4,s.room!=='garden');
       if(a==='freeStow'&&s.room==='garden'&&RoofDeck.storage(s.id))put(s.id,x,y,turn===4?0:4);
       push(before);$('.freeViewport canvas')?.focus({preventScroll:true});break
     }
     case 'freeRoutes':s.routes=!s.routes;update();break;
     case 'freeUndo':case 'freeRedo':{
       const back=a==='freeUndo',from=back?s.past:s.future,to=back?s.future:s.past;
       if(from.length){to.push(s.draft);set(from.pop())}break
     }
     case 'freeReset':{const old=s.draft;set({});push(old);break}
     case 'freeSave':save();break;
     default:return false
   }
   return true
 }
 return {action,markup,settle,paint,open}
})();
