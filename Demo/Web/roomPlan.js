'use strict';
// Room identities stay attached to furniture. The two independent party
// reservations (main/window) are never indexed by the order of the pads.
const RoomPlan=(()=>{
 const deck=typeof module==='object'?require('./roofDeck'):RoofDeck;
 const defaults={cat:['sofa','rug','tree'],cafe:['brew','table','pastry'],
   games:['arcade','screen','handheld'],spa:['bath','tea','soak']};
 const names={sofa:'阅读沙发',rug:'毛线地毯',tree:'猫爬架',brew:'咖啡吧台',table:'双人圆桌',pastry:'甜点橱窗',
   arcade:'复古街机',screen:'对战大屏',handheld:'掌机座椅',bath:'温泉石池',tea:'茶歇桌',soak:'木桶小汤池'};
 const fixtures={sofa:1,tree:2,pastry:1,arcade:2};
 const pads=['左侧','中央','右侧'];
 const sites=[[32,253],[718,253],[249,108],[501,108],[247,261],[503,261],[31,98],[719,98]];
 // Keep the floor ornaments in front of the deep rims of both pools.
 const spaSites=sites.map(([x,y])=>[x,y<130?y:288]);
 const sitesFor=room=>room==='spa'?spaSites:sites;
 function order(book,room){
   const v=book.decor?.interiors?.[room],original=defaults[room];
   return Array.isArray(v)&&v.length===3&&original.every(id=>v.includes(id))?v:original
 }
 function layout(order){
   return Object.fromEntries(order.map((item,i)=>[item,i*250+125]))
 }
 function target(room,zone,action){
   const side=zone==='window';
   if(room==='cat')return side?'tree':['nap','read'].includes(action)?'sofa':'rug';
   if(room==='cafe')return side?'pastry':action==='brew'?'brew':'table';
   if(room==='games')return side?'handheld':action==='arcade'?'arcade':'screen';
   return side?action==='onsenTea'?'tea':'soak':'bath'
 }
 function seat(plan,room,zone,actions,i){
   const key=target(room,zone,actions[i]),x=plan[key],dir=i?-1:1;
   // A lone yarn player keeps the same end of the rug when the pair
   // trade the book and the ball. This gives both a real destination.
   const single=key==='rug'&&actions.some(a=>a==='read'||a==='nap');
   const turn=plan.turns?.[key]||0,order=single?-1:dir;
   const [u,v,d]=turn%2?sideSeat(key,order):seatOffset(key,0,order);
   const mirror=turn>=2?-1:1;
   return [x+mirror*u,v+(plan.dy?.[key]||0),mirror*d]
 }
 // Rotating a pair of seats puts one further back on the floor. Keep
 // their heads separated in the projection and both facing the prop.
 function sideSeat(key,dir){
   switch(key){
     case 'sofa':return [-21,187,-1];
     case 'brew':return [-55,204,1];
     case 'arcade':return dir===1?[-52,180,1]:[-4,236,1];
     case 'bath':case 'soak':return [-32*dir,213-32*dir,dir];
     case 'rug':return [-41*dir,212-32*dir,dir];
     default:return [-39*dir,212-30*dir,dir]
   }
 }
 function seatOffset(key,x,dir){
   switch(key){
     case 'tree':return [x-dir*75,214,dir];
     case 'sofa':return [x-16,175,1];
     case 'rug':return [x-dir*81,216,dir];
     case 'brew':return [x+59,175,-1];
     case 'table':return [x-dir*76,214,dir];
     case 'arcade':return [x-dir*41,207,-dir];
     case 'bath':case 'soak':return [x-dir*57,214,dir];
     default:return [x-dir*65,212,dir]
   }
 }
 // Perches and the resident kitten's basket use the same projection as
 // the furniture. Leave vertical height out of the horizontal mirror.
 const catOffsets={tree:[-20,110],sofa:[32,156],rug:[0,224],basket:[55,229]};
 const sideOffsets={tree:[14,112],sofa:[12,157],rug:[0,224],basket:[-29,239]};
 function catSpot(plan,id){
   const key=id==='basket'?'sofa':id,turn=plan.turns?.[key]||0;
   const [x,y]=(turn%2?sideOffsets:catOffsets)[id];
   return [plan[key]+(turn>=2?-x:x),y+(plan.dy?.[key]||0)]
 }
 function origin(h){
   // Give excess height to the view above the furniture.
   return (h-280)*.76
 }
 function path(start,end,i=0){
   if(start[0]===end[0])return [end];
   // Pass in separate lanes in front of the baths and chairs.
   const y=(start[0]<end[0]?255:226)+i*6;
   return [[start[0],y],[end[0],y],end]
 }
 // The kitten comes down before crossing the aisle and jumps only on
 // the last leg. The same path works for a stationary and a moved perch.
 function catPose(plan,mask,clock,move=null){
   const tracks=['rug',mask&2?'tree':'rug',mask&1?'sofa':'rug'];
   const time=clock%24,i=Math.floor(time/8);
   const to=tracks[i],from=tracks[(i+2)%3];
   const a=move?move.start:catSpot(plan,from),b=catSpot(plan,to);
   const f=Math.min(1,move?move.age/move.duration:(time%8)/2.6);
   const u=Math.min(1,Math.max(0,(f-.16)/.58));
   const leap=Math.max(0,(f-.74)/.26),drop=Math.min(1,f/.16);
   const moving=(a[0]!==b[0]||a[1]!==b[1])&&f<1;
   let leg;
   let x=a[0]+(b[0]-a[0])*u;
   let y=moving?a[1]+(231-a[1])*drop+(b[1]-231)*leap:b[1];
   let right=+(b[0]>a[0]),foot=[b[0],b[1]+(to==='tree'?95:to==='sofa'?64:0)];
   if(moving&&plan.pets){
     const nav=plan.pets;
     const ground=([x,y],id)=>[x,y+(id==='tree'?95:id==='sofa'?64:0)];
     const start=nav.edge(move?move.ground||a:ground(a,from),move?null:from);
     const end=nav.edge(ground(b,to),to);
     const route=nav.shortest(start,end);
     if(route){
       const step=deck.walk(start,route,u);
       x=step.x+(a[0]-start[0])*(1-drop)+(b[0]-end[0])*leap;
       y=step.y+(a[1]-start[1])*(1-drop)+(b[1]-end[1])*leap;
       right=+(step.dir>0);foot=[step.x,step.y];
       // Only the ground leg can yield. Landing and takeoff are anchored
       // to the perch, not to a projected point on the floor.
       if(u>0&&u<1)leg={points:[start,...route],age:u*2.6*.58,duration:2.6*.58,token:to}
     }
   }
   const hop=moving?4*(drop*(1-drop)*.33+leap*(1-leap)):0;
   return {x,y,hop,stride:moving?1:0,swipe:0,sleep:!moving&&to==='sofa'?1:0,
     foot,leg,right:moving?right:0,shelf:+(!moving&&to==='tree'),to}
 }
 return {defaults,names,fixtures,pads,sites,sitesFor,order,layout,origin,target,seat,path,catSpot,catPose}
})();
if(typeof module==='object')module.exports=RoomPlan;
