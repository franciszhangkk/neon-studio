'use strict';
// World units are independent of window size, Retina scale and camera mode.
// A station's origin is the floor under it. Art may extend above its footprint.
const FreePlan=(()=>{
 const node=typeof module==='object';
 const Deck=node?require('./roofDeck'):RoofDeck,Room=node?require('./roomPlan'):RoomPlan;
 const bounds={garden:Deck.area,indoor:[6,112,744,331]};
 const sites=[[-10,313],[163,322],[336,397],[510,397],[658,388],[837,388],[285,176],[557,177],[246,399],[594,401]];
 // Half width, back and front edges relative to anchor, minimum safe X
 // margin (including hands/companions) and grab height.
 const shapes={
   pond:[209,-73,73,210,85],gate:[82,-18,4,95,184],arch:[104,-11,2,119,211],
   roofTea:[47,-21,2,50,59],pot:[34,-10,2,43,111],bed:[51,-11,3,56,52],
   lamp:[17,-8,2,21,43],string:[116,-4,0,117,153],vine:[53,-7,2,67,167],
   bench:[101,-24,3,108,74],scope:[36,-29,-8,88,105],grill:[46,-22,4,88,75],
   sofa:[75,-67,22,102,191],tree:[100,-37,5,115,161],rug:[94,-28,18,115,78],
   brew:[65,-78,-48,103,198],table:[104,-44,3,119,201],pastry:[101,-52,6,116,201],
   arcade:[109,-40,-11,119,157],screen:[102,-81,-53,117,201],handheld:[101,-35,4,115,150],
   bath:[117,-25,34,123,86],tea:[107,-36,5,121,88],soak:[115,-22,26,122,89]
 };
 // Width and depth are projected onto the floor; height stays upright.
 // Tall cabinets and shallow tables have different side silhouettes.
 const sideShapes={
   sofa:[56,-54,40,73,173],tree:[70,-54,43,85,171],rug:[62,-48,47,77,66],
   brew:[49,-66,10,88,198],table:[70,-55,44,84,132],pastry:[70,-60,41,86,200],
   arcade:[68,-68,32,88,202],screen:[65,-70,14,81,209],handheld:[70,-54,42,86,175],
   bath:[77,-58,57,85,108],tea:[70,-50,43,84,100],soak:[75,-55,55,84,111]
 };
 const small=id=>/^p\d+$/.test(id);
 const shape=(room,id,turn=0)=>{
   if(room!=='garden')return turn%2?sideShapes[id]||[12,-12,3,21,47]:shapes[id]||[15,-10,1,21,47];
   const kind=Deck.kind(id),base=shapes[kind==='tea'?'roofTea':kind]||[21,-12,2,28,70];
   if(!(turn%2))return base;
   if(kind==='pond')return [119,-104,104,120,109];
   if(['pot','lamp','p','vine'].includes(kind))return base;
   const depth=Math.round(base[0]*.43),half=Math.max(17,base[2]-base[1]);
   return [half,-depth,depth,half+6,base[4]+depth]
 };
 const same=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1];
 const key=o=>JSON.stringify(Object.entries(o||{}).sort(([a],[b])=>a.localeCompare(b)));
 const box=(id,l,t,r,b)=>({id,l,t,r,b});
 const overlaps=(a,b,gap=0)=>a.l<b.r+gap&&b.l<a.r+gap&&a.t<b.b+gap&&b.t<a.b+gap;
 const inside=([x,y],r)=>x>r.l&&x<r.r&&y>r.t&&y<r.b;
 const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 // Slab intersection, including corner contacts. Nodes are a fraction of
 // a pixel outside the padded obstacles so diagonals cannot cut a corner.
 function crosses(a,b,r){
   let min=0,max=1;
   for(let i=0;i<2;i++){
     const low=i?r.t:r.l,high=i?r.b:r.r,d=b[i]-a[i];
     if(!d){if(a[i]<low||a[i]>high)return false;continue}
     const u=(low-a[i])/d,v=(high-a[i])/d;
     min=Math.max(min,Math.min(u,v));max=Math.min(max,Math.max(u,v));
     if(min>max)return false
   }
   return true
 }
 function navigator(area,solids,foot=12){
   const [left,top,right,bottom]=area;
   const walls=solids.map(r=>box(r.id,r.l-foot,r.t-foot*.65,r.r+foot,r.b+foot*.65));
   const allowed=([x,y])=>x>=left&&x<=right&&y>=top&&y<=bottom;
   const clear=(a,b)=>!walls.some(w=>crosses(a,b,w));
   const open=p=>allowed(p)&&clear(p,p);
   const nodes=[];
   for(const w of walls)for(const x of [w.l-.5,w.r+.5])for(const y of [w.t-.5,w.b+.5]){
     if(open([x,y]))nodes.push([x,y])
   }
   const links=nodes.map(()=>[]),cache=new Map();
   for(let i=0;i<nodes.length;i++)for(let j=0;j<i;j++)if(clear(nodes[i],nodes[j])){
     const d=distance(nodes[i],nodes[j]);links[i].push([j,d]);links[j].push([i,d])
   }
   // A seated actor stands at the nearest clear edge. Reserve the front
   // edge for chairs, perches and pools to avoid entering from behind.
   function edge(p,owner){
     if(open(p))return p;
     const x=Math.min(right,Math.max(left,p[0])),y=Math.min(bottom,Math.max(top,p[1]));
     if(open([x,y]))return [x,y];
     const candidates=[];
     for(const w of walls){
       if(!crosses([x,y],[x,y],w))continue;
       if(owner===w.id&&open([x,w.b+1]))return [x,w.b+1];
       candidates.push([x,w.b+1],[x,w.t-1],[w.l-1,y],[w.r+1,y])
     }
     return candidates.filter(open).sort((a,b)=>distance(p,a)-distance(p,b))[0]||null
   }
   function shortest(a,b){
     if(!a||!b||!open(a)||!open(b))return null;
     if(clear(a,b))return [b];
     const id=a.slice(0,2).join()+'>'+b.slice(0,2).join();
     if(cache.has(id))return cache.get(id);
     const cost=nodes.map(p=>clear(a,p)?distance(a,p):Infinity),prev=nodes.map(()=>-1),seen=new Set();
     let last=-1,best=Infinity;
     while(true){
       let i=-1;
       for(let j=0;j<nodes.length;j++)if(!seen.has(j)&&cost[j]<best&&(i<0||cost[j]<cost[i]))i=j;
       if(i<0)break;
       seen.add(i);
       const d=cost[i]+distance(nodes[i],b);
       if(d<best&&clear(nodes[i],b)){best=d;last=i}
       for(const [j,len] of links[i])if(cost[i]+len<cost[j]){cost[j]=cost[i]+len;prev[j]=i}
     }
     if(last<0)return null;
     const path=[b];
     for(let i=last;i>=0;i=prev[i])path.unshift(nodes[i]);
     if(cache.size>96)cache.clear();
     cache.set(id,path);return path
   }
   function route(start,end,owner,fromOwner){
     const a=edge(start,fromOwner),b=edge(end,owner);
     const via=shortest(a,b);
     if(!via)return null;
     return [...(same(a,start)?[]:[a]),...via,...(same(b,end)?[]:[end])]
   }
   return {walls,nodes,edge,open,clear,shortest,route}
 }
 function limits(room,id,turn=0){
   const roof=room==='garden',[l,t,r,b]=bounds[roof?'garden':'indoor'];
   const [half,back,front,margin,h]=shape(room,id,turn);
   if(roof)return [l+half,Math.max(t-back,h-8),r-half,b-Math.max(0,front)];
   const inset=Math.min(margin,119); // Include both outside presets at 125 and 625.
   return [l+inset,Math.max(134,h-48,t-back-26),r-inset,b-Math.max(16,front+13)]
 }
 function home(room,order,pieces,leisure){
   const roof=room==='garden',points={};
   for(let i=0;i<order.length;i++){
     const id=order[i];
     if(roof&&id!=='bench'&&!leisure[id]||id==='arcade'&&!pieces[2])continue;
     points[id]=roof?[[104,269],[416,181],[743,303]][i]:[125+i*250,212]
   }
   for(const [id,n] of Object.entries(pieces))if(+id>3&&n>0){
     const pos=(roof?sites:Room.sitesFor(room))[n-1];
     if(pos)points['p'+id]=pos
   }
   if(roof)Object.assign(points,Deck.fixtures(pieces,leisure));
   return points
 }
 const actions={bench:['chat','chat'],scope:['scope','look'],grill:['grill','picnic'],
   sofa:['read'],tree:['observe','observe'],rug:['cat','yarn'],brew:['brew'],table:['cafe','cafe'],
   pastry:['cake','cafe'],arcade:['arcade','arcade'],screen:['games','games'],handheld:['handheld','handheld'],
   bath:['spa','spa'],tea:['onsenTea','onsenTea'],soak:['soak','soak']};
 function terrace(order,positions,pieces,leisure){
   const room='garden',plan=Deck.layout(order),points={},turns={},rects=[],boxes={},errors=[],seats={},locations=sites.slice();
   const defaults=home(room,order,pieces,leisure);
   const issue=(id,other,message)=>errors.push({id,other,message});
   const stored=[];
   for(const [id,base] of Object.entries(defaults)){
     const raw=positions[id],valid=Array.isArray(raw)&&[2,3].includes(raw.length)&&raw.every(Number.isSafeInteger);
     const [x,y,rotation=0]=valid?raw:base;
     const turn=turns[id]=rotation;
     points[id]=[x,y];
     if(rotation===4&&Deck.storage(id)){stored.push(id);continue}
     const [half,back,front]=shape(room,id,turn);
     const [l,t,r,b]=limits(room,id,turn);
     // Older saves allowed the back of the scope to extend past the rail.
     const legacy=!turn&&['scope','bench','grill'].includes(id)&&y>=137;
     if(raw&&(!valid||turn<0||turn>3||x<l||x>r||!legacy&&y<t||y>b))issue(id,null,'请把占地移回天台范围内');
     if(small(id))locations[pieces[id.slice(1)]-1]=[x,y];
     else plan[id]={x,y:y-(id==='scope'?12:0),index:x<280?0:x>555?2:1,turn};
     const rect=box(id,x-half,y+back,x+half,y+front);
     for(const other of rects)if(overlaps(rect,other,1)){
       issue(id,other.id,'与'+(Deck.label(other.id)||({bench:'长椅',grill:'烧烤架',scope:'望远镜'})[other.id]||'摆件')+'占地重叠')
     }
     rects.push(rect);boxes[id]=rect
   }
   const nav=navigator(Deck.area,rects),pets=navigator(Deck.area,rects,8);
   Object.assign(plan,{nav,pets,points,locations,rects,boxes,defaults,errors,seats,room,turns,stored,dy:{},custom:!!Object.keys(positions).length});
   const door=plan.gate&&Deck.station(plan,'gate');
   plan.entry=door?.slice(0,2)||nav.edge([863,403])||[863,403];
   if(!nav.open(plan.entry)||plan.gate&&!door)issue('gate',null,'请给庭院门留一个出入口');
   plan.flower=['pot3','pot2','pot4','pot1'].find(id=>boxes[id]);
   for(const id of ['bench','scope','grill','pond',plan.flower]){
     if(!id||!boxes[id])continue;
     seats[id]=[0,1].map(i=>id==='bench'?Deck.seat(plan,['chat','chat'],i,1):Deck.station(plan,id,i));
     if(seats[id].some(p=>!p||!nav.shortest(plan.entry,nav.edge(p,id)))){
       issue(id,null,'请留出一条员工能走到的路');
       seats[id]=seats[id].map(p=>p||[...plan.entry,1])
     }
   }
   return plan
 }
 function make(room,order,positions={},pieces={},leisure={}){
   if(room==='garden')return terrace(order,positions,pieces,leisure);
   const area=bounds.indoor;
   const entry=[742,328],defaults=home(room,order,pieces,leisure);
   const plan=Room.layout(order);
   const points={},turns={},rects=[],seats={},errors=[],dy={},locations=Room.sitesFor(room).slice();
   const issue=(id,other,message)=>errors.push({id,other,message});
   for(const [id,base] of Object.entries(defaults)){
     const raw=positions[id],custom=raw!=null;
     const valid=Array.isArray(raw)&&[2,3].includes(raw.length)&&raw.every(Number.isSafeInteger)&&
       (raw.length===2||raw[2]>=0&&raw[2]<=3);
     const [x,y,turn=0]=valid?raw:base;
     const p=points[id]=[x,y];
     turns[id]=turn;
     const [half,back,front]=shape(room,id,turn);
     const [l,t,r,b]=limits(room,id,turn);
     const shelf=small(id)&&base[1]<130&&same(p,base);
     if(custom&&(!valid||!shelf&&(x<l||x>r||y<t||y>b)))issue(id,null,'请把家具放在地板范围内');
     if(small(id)){
       locations[pieces[id.slice(1)]-1]=p;
       // The old fixed wall shelves remain decorative until moved down.
       if(shelf)continue
     }else{plan[id]=x;dy[id]=y-212}
     const rect=box(id,x-half,y+back,x+half,y+front);
     for(const other of rects){
       if(!custom&&!positions[other.id])continue;
       if(overlaps(rect,other,4))issue(id,other.id,'家具占地重叠，请留一点间隔')
     }
     rects.push(rect)
   }
   plan.dy=dy;plan.custom=Object.keys(positions).length>0;
   const nav=navigator(area,rects.filter(r=>r.id!=='rug'));
   const pets=navigator(area,rects.filter(r=>r.id!=='rug'),8);
   Object.assign(plan,{nav,pets,entry,points,turns,locations,rects,defaults,errors,seats,room});
   if(!nav.open(entry))issue('entry',null,'请留出电梯入口');
   for(const id in points){
     if(small(id))continue;
     const zone=['tree','pastry','handheld','tea','soak'].includes(id)?'window':'main';
     seats[id]=actions[id].map((_,i)=>Room.seat(plan,room,zone,actions[id],i));
     for(const p of seats[id]){
       const wall=nav.walls.find(w=>w.id!==id&&inside(p,w));
       if(wall&&(positions[id]||positions[wall.id]))issue(id,wall.id,'请给员工留出互动位置');
       if(!nav.shortest(entry,nav.edge(p,id)))issue(id,null,'员工无法从电梯走到这里')
     }
   }
   if(room==='cat')for(const spot of ['tree','sofa','basket','rug']){
     const id=spot==='basket'?'sofa':spot;
     const [x,y]=Room.catSpot(plan,spot);
     const ground=y+(spot==='tree'?95:spot==='sofa'?64:0);
     if(!pets.shortest(entry,pets.edge([x,ground],id)))issue(id,null,'猫咪到不了这里，请留出走道')
   }
   return plan
 }
 const order=(book,room)=>room==='garden'?Deck.order(book):Room.order(book,room);
 // A newly unlocked ornament can inherit a spot occupied by a saved
 // piece. Rehome only those implicit decorations, keeping the player's
 // coordinates and every other default fixed. Do this on load/preview,
 // never mid-drag (the editor must show real collisions).
 function fitDecor(base,positions){
   if(!Object.keys(positions).length||Object.values(positions).some(p=>!Array.isArray(p)))return;
   const fixed=[],pending=[];
   function footprint(id,[x,y,turn=0]){
     const [w,t,b]=shape('garden',id,turn);
     return box(id,x-w,y+t,x+w,y+b)
   }
   const blocked=r=>fixed.some(other=>overlaps(r,other,1));
   for(const id of Object.keys(base)){
     if(positions[id]?.[2]===4)continue;
     if(positions[id]||!Deck.label(id)||id==='pond')fixed.push(footprint(id,positions[id]||base[id]))
   }
   for(const [id,xy] of Object.entries(base)){
     if(positions[id]||!Deck.label(id)||id==='pond')continue;
     const r=footprint(id,xy);
     if(blocked(r))pending.push(id);else fixed.push(r)
   }
   for(const id of pending){
     const [x,y]=base[id],[l,t,r,b]=limits('garden',id);
     let nearest,best=Infinity;
     // Search the edges of the occupied rectangles as well as the rail.
     const [w,back,front]=shape('garden',id);
     const xs=[x,l,r],ys=[y,t,b];
     for(const a of fixed){
       xs.push(a.l-w-6,a.r+w+6);ys.push(a.t-front-16,a.b-back+16)
     }
     for(const u of xs)for(const v of ys){
       if(u<l||u>r||v<t||v>b)continue;
       const d=(u-x)**2+(v-y)**2;
       if(d<best&&!blocked(footprint(id,[u,v]))){best=d;nearest=[u,v]}
     }
     if(nearest){positions[id]=nearest;fixed.push(footprint(id,nearest))}
     else if(Deck.storage(id))positions[id]=[x,y,4]
   }
 }
 function read(book,room,pieces){
   const saved=book.decor?.positions?.[room]||{};
   const list=order(book,room),l=room==='garden'?{...book.leisure,terrace:!!book.social?.rooms?.includes('roof')}:book.leisure||{};
   const base=home(room,list,pieces,l),positions={};
   for(const id in base)if(Object.hasOwn(saved,id))positions[id]=saved[id];
   if(room==='garden')fitDecor(base,positions);
   return {room,order:list,positions,pieces,leisure:l}
 }
 function build(v){return make(v.room,v.order,v.positions,v.pieces,v.leisure)}
 return {order,limits,shape,small,make,home,read,build,fitDecor,navigator,crosses,distance,key,same,sites}
})();
if(typeof module==='object')module.exports=FreePlan;
