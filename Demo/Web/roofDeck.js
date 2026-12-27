'use strict';
// These are physical pads, independent of the party reservations in BreakPlan.
// Even an unowned item has a default pad. A swap never changes ownership.
const RoofDeck=(()=>{
 const original=Object.freeze(['bench','scope','grill']);
 const names=['西侧木台','北侧池畔','东侧露台'];
 const isItem=id=>original.includes(id);
 function order(book){
   const v=book.decor?.deck;
   return Array.isArray(v)&&v.length===3&&original.every(id=>v.includes(id))?v:original
 }
 function swap(before,id,to){
   const next=before.slice(),i=before.indexOf(id);
   if(i>=0&&Number.isInteger(to)&&to>=1&&to<=3)[next[i],next[to-1]]=[before[to-1],before[i]];
   return next
 }
 function layout(deck=original,width=928){
   const east=Math.min(1034,743+Math.max(0,width-928)*.33);
   const pads=[[104,269],[416,181],[east,303]];
   const result={pads,east};
   for(let i=0;i<3;i++){
     const [x,y]=pads[i],item=deck[i];
     result[item]={x,y:y-(item==='scope'?12:0),index:i}
   }
   return result
 }
 // Coordinates refer to the wooden floor, including both wings. An anchor
 // stays on the ground when the corresponding upright art turns.
 const area=[-382,146,1218,407];
 const groups={
   terrace:{gate:[[743,234]],arch:[[104,226]],tea:[[-282,242],[-128,297],[958,244],[1123,292]]},
   1:{pot:[[-69,210],[226,198],[631,177],[889,192]],
      bed:[[-273,364],[-171,382],[86,386],[950,376],[1104,365],[1167,199]]},
   2:{lamp:[[-198,210],[-86,366],[194,367],[656,331],[918,337],[1133,384]],
      string:[[-177,167],[136,153],[792,160]]},
   3:{vine:[[-308,182],[1145,164]]}
 };
 const titles={gate:'庭院门',arch:'灯笼花亭',tea:'露天茶座',pot:'花箱',bed:'花丛',
   lamp:'石灯',string:'暖光灯串',vine:'紫藤架',pond:'锦鲤池'};
 const kind=id=>id.replace(/\d+$/,'');
 const label=id=>titles[kind(id)]&&titles[kind(id)]+(id.slice(kind(id).length)||'');
 const storage=id=>!!label(id)&&!['gate','pond'].includes(id);
 function fixtures(pieces,leisure){
   const result={};
   if(leisure.garden)result.pond=[425,282];
   for(const [key,items] of Object.entries(groups)){
     if(!(key==='terrace'?leisure.terrace:pieces[key]))continue;
     for(const [name,list] of Object.entries(items))list.forEach((p,i)=>result[name+(list.length>1?i+1:'')]=p)
   }
   return result
 }
 // Pick the nearest accessible interaction point, preferring the actual
 // working side. A tight placement need not reserve a whole extra tile.
 function station(plan,id,i=0){
   const [x,y]=plan.points[id],turn=plan.turns[id]||0;
   const r=plan.boxes[id],dx=r.r-x+22,top=r.t-19,bottom=r.b+18;
   const end=i?-1:1,side=turn%2?end:-end;
   const choices=id==='pond'?[[x+side*dx,y],[x+side*dx*.66,bottom],[x+side*dx*.66,top],[x-side*dx,y],[x,bottom]]:
     [[x-end*dx,y],[x+end*dx*.5,bottom],[x+end*dx,y],[x-end*dx*.5,top]];
   if(id==='pond'&&!turn)choices.unshift([x+end*-168,y+89]);
   if(id==='scope'||id==='grill'){
     const d=turn>=2?-1:1;
     choices.unshift(turn%2?[x-end*16,end*d===1?bottom:top]:[x-76*end*d,y+(id==='scope'?2:0)])
   }
   if(id==='gate'){
     const exits=[[x,bottom],[x-dx,y],[x,top],[x+dx,y]];
     choices.unshift(exits[turn]||exits[0],...exits)
   }
   if(id.startsWith('pot'))choices.unshift([x-49,y+28],[x+49,y+28]);
   const first=i?station(plan,id,0):null;
   if(first)for(const d of [-1,1]){
     choices.push([x+d*dx,top],[x+d*dx,bottom],[x+d*dx,y-64],[x+d*dx,y+64],
       [x+64*d,top-12],[x+64*d,bottom+12])
   }
   const reachable=p=>(!first||Math.hypot(first[0]-p[0],first[1]-p[1])>=54)&&plan.nav.open(p)&&
     (!plan.entry||plan.nav.shortest(plan.entry,p));
   let best=choices.find(reachable);
   if(!best){
     // The front can be against a wall. Walk the remaining perimeter
     // before giving up, keeping two friends at distinct stopping points.
     const rim=[];
     for(const gap of [0,22,46]){
       for(let u=r.l-gap;u<=r.r+gap;u+=14)rim.push([u,r.b+11+gap],[u,r.t-11-gap]);
       for(let v=r.t-gap;v<=r.b+gap;v+=12)rim.push([r.l-16-gap,v],[r.r+16+gap,v])
     }
     best=rim.find(reachable)
   }
   if(!best)return null;
   return [best[0],best[1],best[0]>x?-1:1]
 }
 function seat(plan,actions,i,k){
   if(plan.turns){
     const action=actions[i],duo=actions.length===2;
     const spot=id=>plan.seats[id]?.[i]||plan.seats[id]?.[0];
     if((action==='feed'||action==='watch')&&spot('pond'))return spot('pond');
     if(['scope','admire'].includes(action)||action==='look'&&actions.includes('scope')){
       if(spot('scope'))return spot('scope')
     }
     if(['water','flowers','look'].includes(action)&&plan.flower)return spot(plan.flower);
     if(['grill','roast','taste','picnic','breeze'].includes(action)&&spot('grill'))return spot('grill');
     if(['rest','chat','roof','tea'].includes(action)){
       const {x,y}=plan.bench,turn=plan.turns.bench||0;
       const d=(i?-1:1)*(turn>=2?-1:1);
       if(turn%2)return [x+(turn===1?-5:5),y-(duo?d*24:0)-9,turn===1?-1:1];
       return [x-(duo?d*Math.min(71,Math.max(57,24/k)):0),y-18,d]
     }
   }
   const a=actions[i],duo=actions.length===2;
   const face=i?-1:1;
   const {bench,grill,scope}=plan;
   if(plan.nav&&['feed','watch','water','flowers','look'].includes(a)&&
       !(a==='look'&&(actions.includes('scope')||actions.includes('admire')))){
     const target=a==='feed'||a==='watch'?[236,371]:[scope.index===1?494:569,187];
     const spot=plan.nav.edge(target)||target;
     return [...spot,1]
   }
   switch(a){
     case 'feed':case 'watch':return [247,353,1];
     case 'water':case 'flowers':return [scope.index===1?494:569,187,1];
     case 'look':
       if(!actions.includes('scope')&&!actions.includes('admire'))return [scope.index===1?494:569,187,1];
       return [scope.x+77,scope.y+14,-1];
     case 'scope':case 'admire':return [scope.x-76,scope.y+14,1];
     case 'grill':case 'roast':case 'taste':return [grill.x-76,grill.y,1];
     case 'picnic':return [grill.x+76,grill.y,-1];
     case 'breeze':return [grill.x-76*face,grill.y,face]
   }
   const spread=duo?Math.min(71,Math.max(57,24/k)):0;
   return [bench.x-face*spread,bench.y-18,face]
 }
 // Project both ends onto the same walkway around the pond. Keep the last
 // short turn down to the feeding spot on the outside of the stone rim.
 function path(start,end,lane=0){
   // On a full-width exchange, eastbound colleagues take the front walk,
   // leaving the rear lane to westbound colleagues. Clear both corners.
   if(lane>0&&start[0]<220&&start[1]>220&&end[0]>=650&&end[1]>220){
     return [[start[0],337],[195,383],[609,383],[end[0],341],end]
   }
   const edge=lane===0?192:lane>0?174:142;
   const arm=([x,y])=>{
     if(y<=edge)return [];
     if(y>320&&x>215&&x<300)return [[190,348],[190,edge]];
     if(x<220||x>=650)return [[x,edge]];
     return []
   };
   const left=arm(start),right=arm(end);
   if(!left.length&&!right.length||start[0]===end[0]&&start[1]===end[1])return [end];
   return [...left,...right.reverse(),end]
 }
 function walk(start,via,u,back=false){
   const points=[start,...via];
   const lengths=via.map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]));
   const total=lengths.reduce((s,v)=>s+v,0);
   const distance=total*Math.max(0,Math.min(1,u));
   let left=distance;
   for(let j=0;j<via.length;j++){
     const length=lengths[j];
     if(j<via.length-1&&(left>length||!length)){left-=length;continue}
     const [x,y]=points[j],[xx,yy]=via[j],f=Math.min(1,left/(length||1));
     const face=(xx===x?via.at(-1)[0]<start[0]:xx<x)?-1:1;
     return {x:x+(xx-x)*f,y:y+(yy-y)*f,dir:back?-face:face,stride:distance/64}
   }
 }
 function handoff(plan){
   const {bench:b,grill:g}=plan,dir=g.x>b.x?-1:1;
   // The courier approaches whichever end of the bench faces the grill.
   if(plan.custom&&plan.nav){
     const point=plan.nav.edge([b.x-dir*134,b.y+2])||plan.nav.edge([b.x,b.y],'bench');
     if(point)return [...point,dir]
   }
   const x=b.index===0?230:b.index===2?Math.max(661,b.x-144):b.x-dir*145;
   return [x,b.index===2?236:b.index===0?203:189,dir]
 }
 return {original,names,isItem,order,swap,layout,seat,path,walk,handoff,area,fixtures,kind,label,storage,station}
})();
if(typeof module==='object')module.exports=RoofDeck;
