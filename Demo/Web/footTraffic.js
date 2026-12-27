'use strict';
// Predict a complete pass, then keep that choice until another walker joins.
// Times are in seconds on the floor's own clock. Coordinates are foot positions,
// never camera pixels. Interaction deadlines and endpoints stay fixed.
const FootTraffic=(()=>{
 const floors=new WeakMap();
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
 const clamp=x=>Math.max(0,Math.min(1,x));
 const smooth=x=>x*x*(3-2*x);
 const mix=(a,b,u)=>a+u*(b-a);
 // Each point carries x, y, time and distance. Insert the actual route corners
 // so interpolation can never shortcut an obstacle, even on a slow frame.
 function trace(leg,start){
   const {points,duration,ease}=leg,steps=[];
   let length=0;
   for(let i=1;i<points.length;i++)length+=dist(points[i-1],points[i]);
   let d=0;
   function time(s){
     if(!ease||!s||s>=1)return start+duration*s;
     let l=0,h=1;
     for(let i=0;i<17;i++){const m=(l+h)/2;if(ease(m)<s)l=m;else h=m}
     return start+duration*(h+l)/2
   }
   steps.push([...points[0].slice(0,2),start,0]);
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i],len=dist(a,b);
     if(!len)continue;
     const n=Math.ceil(len/9);
     for(let j=1;j<=n;j++){
       const u=j/n,s=d+len*u;
       steps.push([mix(a[0],b[0],u),mix(a[1],b[1],u),time(s/length),s])
     }
     d+=len
   }
   return steps
 }
 function sample(path,t){
   if(t<=path[0][2])return path[0];
   if(t>=path.at(-1)[2])return path.at(-1);
   let l=0,h=path.length-1;
   while(h-l>1){const m=(l+h)>>1;if(path[m][2]<t)l=m;else h=m}
   const a=path[l],b=path[h],u=(t-a[2])/(b[2]-a[2]);
   return [mix(a[0],b[0],u),mix(a[1],b[1],u),t,mix(a[3],b[3],u)]
 }
 // Closest approach on each pair of overlapping time intervals. Compress
 // depth less than width: people can pass behind one another in perspective.
 function approach(a,b,now){
   const A=a.path,B=b.path;
   const width=a.width+b.width,depth=a.depth+b.depth;
   let i=0,j=0,t=now,best=Infinity,at=now;
   // Companions share a threshold until the second one leaves the lift.
   if(a.entry&&b.entry)t=Math.max(t,A[0][2],B[0][2])+.025;
   let p=sample(A,t),q=sample(B,t);
   while(true){
     while(i<A.length&&A[i][2]<=t)i++;
     while(j<B.length&&B[j][2]<=t)j++;
     const end=Math.min(A[i]?.[2]??Infinity,B[j]?.[2]??Infinity);
     if(!Number.isFinite(end))break;
     const r=A[i]?.[2]===end?A[i]:sample(A,end),s=B[j]?.[2]===end?B[j]:sample(B,end);
     const x=(p[0]-q[0])/width,y=(p[1]-q[1])/depth;
     const dx=(r[0]-s[0])/width-x,dy=(r[1]-s[1])/depth-y;
     const u=clamp(-(dx*x+dy*y)/(dx*dx+dy*dy||1));
     const d=(x+u*dx)**2+(y+u*dy)**2;
     if(d<best){best=d;at=mix(t,end,u)}
     p=r;q=s;t=end
   }
   return {a,b,at,gap:Math.sqrt(best)}
 }
 function normal(a,b,t){
   const velocity=m=>{
     const u=sample(m.path,t-.13),v=sample(m.path,t+.13);
     return [v[0]-u[0],v[1]-u[1]]
   };
   const [x,y]=velocity(a),[u,v]=velocity(b);
   const dx=x-u,dy=y-v,n=Math.hypot(dx,dy)||1;
   return [-dy/n,dx/n]
 }
 function detour(actor,now,at,dx,dy,wide=false,spanLimit=Infinity){
   const {path,nav}=actor;
   const center=sample(path,at)[3],end=path.at(-1)[3],start=sample(path,now)[3];
   const span=Math.min(spanLimit,Math.max(110,Math.hypot(dx,dy)*2.1));
   let left=wide?start:Math.max(start,center-span),right=wide?end:Math.min(end,center+span);
   // The first and last edges can be the actor sitting down or standing
   // up inside the footprint of their own sofa. Keep those edges fixed.
   if(nav){
     let i=0,j=path.length-1;
     while(i<j&&!nav.open(path[i]))i++;
     while(j>i&&!nav.open(path[j]))j--;
     left=Math.max(left,path[i][3]);right=Math.min(right,path[j][3])
   }
   if(right-left<20)return;
   const ramp=Math.min(span,wide?94:Infinity,(right-left)/2);
   const result=path.slice();
   let changed=false;
   for(let i=1;i<path.length-1;i++){
     const p=path[i];
     if(p[3]<=left||p[3]>=right)continue;
     const f=smooth(clamp(Math.min(p[3]-left,right-p[3])/ramp));
     const q=[p[0]+dx*f,p[1]+dy*f,p[2],p[3]];
     if(nav&&!nav.open(q))return;
     result[i]=q;changed=true
   }
   if(!changed)return;
   for(let i=1;i<path.length;i++){
     if(result[i-1]===path[i-1]&&result[i]===path[i])continue;
     if(dist(result[i-1],result[i])>(path[i][3]-path[i-1][3])*1.65)return;
     if(nav&&!nav.clear(result[i-1],result[i]))return
   }
   return result
 }
 // Slow down before the crossing, then ease back up to meet the original
 // arrival time. A single clock for both directions prevents mutual waiting.
 function yieldPath(actor,now,at,amount){
   const {path}=actor;
   const start=Math.max(now,path[0][2]),end=path.at(-1)[2];
   if(at-start<.05||end-at<.05)return;
   const delay=Math.max(-(at-start)*.47,Math.min(amount,(end-at)*.47));
   return path.map(p=>{
     if(p[2]<=start||p[2]>=end)return p;
     const u=p[2]<at?(p[2]-start)/(at-start):(end-p[2])/(end-at);
     return [p[0],p[1],p[2]+delay*smooth(u),p[3]]
   })
 }
 function solve(actors,now){
   const pairs=[];
   for(let i=0;i<actors.length;i++)for(let j=0;j<i;j++){
     const a=actors[i],b=actors[j];
     if((a.path.length>1||b.path.length>1)&&approach(a,b,now).gap<4)pairs.push([a,b])
   }
   // Resolve the worst encounter first. Never improve a pair by pushing
   // one of its members into a third actor.
   const penalty=gap=>Math.max(0,1-gap)**2;
   for(let round=0;round<3;round++){
     let changed=false;
     const near=pairs.map(([a,b])=>approach(a,b,now)).filter(c=>c.gap<.99).sort((a,b)=>a.gap-b.gap);
     for(const pair of near){
       const {a,b,at,gap}=approach(pair.a,pair.b,now);
       if(gap>=.99)continue;
       const [nx,ny]=normal(a,b,at);
       const radius=1/Math.hypot(nx/(a.width+b.width),ny/(a.depth+b.depth));
       const originalA=a.path,originalB=b.path;
       const neighbours=pairs.filter(([u,v])=>u===a||v===a||u===b||v===b);
       const original=neighbours.map(([u,v])=>u===a&&v===b?0:penalty(approach(u,v,now).gap));
       const score=()=>neighbours.reduce((n,[u,v],i)=>n+Math.max(0,penalty(approach(u,v,now).gap)-original[i]),0);
       let loss=score(),best;
       function consider(pa,pb,cost){
         if(!pa&&!pb)return;
         a.path=pa||originalA;b.path=pb||originalB;
         const value=score()+cost*.002;
         if(value<loss-1e-6){loss=value;best=[a.path,b.path]}
         a.path=originalA;b.path=originalB
       }
       const mobile=v=>v.path.length>1&&v.path.at(-1)[2]>at&&!(v.until>now);
       const both=mobile(a)&&mobile(b),pet=a.pet!==b.pet;
       const shares=both&&!pet?[.5,.35,.65,1,0]:[mobile(a)&&(!mobile(b)||a.pet)?1:0];
       if(Number.isFinite(radius))for(const sign of [1,-1]){
         for(const share of shares){
           const amount=sign*radius*(1.18-gap);
           const side=(v,k)=>k?detour(v,now,at,nx*amount*k,ny*amount*k):null;
           const pa=side(a,share),pb=side(b,share-1);
           consider(pa,pb,both&&!pet?1+Math.abs(.5-share):1)
         }
       }
       // Two walkers may share an aisle for several seconds. In that
       // case sidestep along the whole common stretch, rather than
       // oscillate around a sequence of short-lived collision points.
       for(const actor of [a,b]){
         if(loss<=.003||!mobile(actor)||pet&&!actor.pet&&both||!both&&!actor.pet)continue;
         const [x,y]=normal(actor,{path:[actor.path[0]]},at);
         const width=1/Math.hypot(x/(a.width+b.width),y/(a.depth+b.depth));
         if(!Number.isFinite(width))continue;
         for(const scale of [1.12,-1.12,1.8,-1.8]){
           const path=detour(actor,now,at,x*width*scale,y*width*scale,true);
           consider(actor===a?path:null,actor===b?path:null,2+Math.abs(scale))
         }
       }
       for(const actor of [a,b]){
         if(loss<=.003||!mobile(actor)||pet&&!actor.pet&&both||actor.yielded)continue;
         for(const delay of [.23,.46]){
           const path=yieldPath(actor,now,at,delay);
           consider(actor===a?path:null,actor===b?path:null,1.7+delay)
         }
       }
       // No room at the predicted meeting point? Shift the pass to the
       // mouth of the corridor. Delay one walker and advance the other
       // together, then re-check the entire new turn against the walls.
       if(loss>.05&&both&&!a.yielded&&!b.yielded&&Number.isFinite(radius)){
         const span=Math.min(at-now,a.path.at(-1)[2]-at,b.path.at(-1)[2]-at);
         for(const scale of [.24,-.24,.44,-.44,.64,-.64]){
           const delta=span*scale;
           const pa=yieldPath(a,now,at-delta,delta),pb=yieldPath(b,now,at+delta,-delta);
           if(!pa||!pb)continue;
           const left={...a,path:pa},right={...b,path:pb};
           const meet=approach(left,right,now).at;
           for(const sign of [1,-1]){
             const d=radius*sign*.59;
             const u=detour(left,now,meet,nx*d,ny*d,false,78),v=detour(right,now,meet,-nx*d,-ny*d,false,78);
             if(u&&v)consider(u,v,5)
           }
         }
       }
       // A long, constrained strip may have no full-width passing place.
       // Use the available clearance on each side without clipping a wall.
       if(loss>.03&&Number.isFinite(radius)){
         for(const sign of [1,-1]){
           const fit=(actor,k)=>{
             if(!mobile(actor))return;
             for(const f of [.8,.6,.4,.2]){
               const d=radius*sign*k*f,side=detour(actor,now,at,nx*d,ny*d);
               if(side)return side
             }
           };
           consider(fit(a,1),fit(b,-1),6)
         }
       }
       if(best){
         [a.path,b.path]=best;
         if(a.path.some((p,i)=>p[2]!==originalA[i][2]))a.yielded=true;
         if(b.path.some((p,i)=>p[2]!==originalB[i][2]))b.yielded=true;
         changed=true
       }
     }
     if(!changed)break
   }
 }
 // A frame collects real render poses. Reservations belong to this layout
 // only, and expire on departure, task recall, route changes or a clock reset.
 function resolve(floor,poses,now){
   const previous=floors.get(floor),next=new Map();
   let joined=false;
   for(const p of poses){
     const leg=p.leg,old=previous?.get(p.id);
     let actor=old;
     if(leg){
       const start=now-leg.age;
       const held=old?.until>now&&Math.abs(leg.age-old.heldAge)<.005;
       if(!old?.leg||!held&&Math.abs(old.start-start)>.005||old.leg.token!==leg.token||
          dist(old.leg.points.at(-1),leg.points.at(-1))>1){
         const path=trace(leg,start);
         actor={path,base:path,start,leg,entry:leg.entry,nav:p.nav};
         joined=true
       }
     }else{
       const point=p.foot||[p.x,p.y];
       if(!old||old.leg||dist(old.path[0],point)>1){
         actor={path:[[point[0],point[1],now,0]]};
         if(!old||!old.leg)joined=true
       }
     }
     actor.pet=!!p.pet;
     actor.width=p.pet?24:32;actor.depth=p.pet?18:26;
     next.set(p.id,actor)
   }
   floors.set(floor,next);
   if(joined&&poses.length>1){
     const all=[...next.entries()].sort(([a],[b])=>a<b?-1:1).map(([,v])=>v);
     solve(all,now)
   }
   for(const p of poses){
     if(!p.leg)continue;
     const actor=next.get(p.id);
     if(actor.path===actor.base&&Number.isFinite(p.x))continue;
     const [x,y,,distance]=sample(actor.path,now);
     p.x=x;p.y=y;
     if(actor.yielded||actor.rebased){
       const dx=sample(actor.path,now+.04)[0]-sample(actor.path,now-.04)[0];
       if(Math.abs(dx)>2){
         if(p.right!=null)p.right=+(dx>0);
         else p.dir=Math.sign(dx)
       }
       if(p.stride!=null&&!p.pet)p.stride=(p.leg.back?actor.path.at(-1)[3]-distance:distance)/64
     }
   }
 }
 // Insert the stop into the existing, already steered route. Other
 // walkers can still plan around both participants while they pause.
 function hold(floor,ids,now,duration,contact){
   const actors=floors.get(floor);
   if(!actors)return;
   let rejoined=false;
   for(const id of ids){
     const a=actors.get(id);
     if(!a?.leg)continue;
     const here=sample(a.path,now),goal=a.path.at(-1);
     // A cat that made a detour can keep walking from the employee's
     // feet. Rejoin its destination instead of retracing the approach.
     const via=contact&&a.pet&&a.nav?.shortest(contact,goal);
     if(via&&goal[2]>now+.2){
       const rest=trace({points:[contact,...via],duration:goal[2]-now},now+duration);
       a.path=[[...contact,now,0],...rest];
       rejoined=a.rebased=true
     }else{
       a.path=[[here[0],here[1],now,here[3]],[here[0],here[1],now+duration,here[3]],
         ...a.path.filter(p=>p[2]>now).map(([x,y,t,d])=>[x,y,t+duration,d])]
     }
     a.heldAge=now-a.start;a.start+=duration;a.until=now+duration
   }
   solve([...actors.values()],now);
   return rejoined
 }
 function ahead(floor,id,now,dt=.14){
   const a=floors.get(floor)?.get(id);
   return a&&sample(a.path,now+dt)
 }
 return {resolve,hold,ahead}
})();
if(typeof module==='object')module.exports=FootTraffic;
