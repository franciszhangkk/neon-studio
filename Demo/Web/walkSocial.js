'use strict';
// Walking encounters borrow two actual walkers. The floor clocks, the
// employee IDs and the route tokens, not a timer in the UI, own a stop.
const WalkSocial=(()=>{
 const traffic=typeof module==='object'?require('./footTraffic'):FootTraffic;
 const clamp=v=>Math.min(1,Math.max(0,v));
 const smooth=v=>{v=clamp(v);return v*v*(3-2*v)};
 const pulse=(u,a,b,c,d)=>smooth((u-a)/(b-a))-smooth((u-c)/(d-c));
 const point=p=>[p.x,p.y];
 const dist=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
 const clear=(nav,a,b)=>!nav||nav.open(a)&&nav.open(b)&&nav.clear(a,b);
 const member=p=>({id:p.id,who:p.who,x:p.x,y:p.y,owner:p.owner,task:p.task,token:p.owner?.actions||p.leg?.token});
 class Visits{
   constructor(){
     this.active=new Map();
     this.until=new Map()
   }
   get(room){return this.active.get(room)}
   interrupt(owner){
     for(const [room,e] of this.active)if(e.a.owner===owner||e.b.owner===owner)this.active.delete(room)
   }
   // Return the exact paused fraction of the current step, including the
   // last partial frame. A changed owner or route invalidates a stop.
   advance(dt,reduced,valid){
     const held=new Map();
     for(const [room,e] of this.active){
       if(reduced||!valid(e)){this.active.delete(room);continue}
       const amount=Math.min(dt,e.duration-e.age);
       held.set(room,{...e,amount});
       e.age+=amount;
       if(e.age>=e.duration-1e-8)this.active.delete(room)
     }
     return held
   }
   start(room,plan,now,a,b,target,exit){
     const kind=b.pet?'pet':'hello',duration=b.pet?2.85:1.85;
     const e={kind,duration,age:0,a:member(a),b:member(b),target,exit,plan};
     this.active.set(room,e);
     for(const [key,end] of this.until)if(end<=now)this.until.delete(key);
     for(const v of [a,b])this.until.set(v.id,now+duration+3);
     this.until.set(JSON.stringify([a.id,b.id].sort()),now+duration+42);
     e.rejoined=traffic.hold(plan,[a.id,b.id],now,duration,exit);
     return e
   }
   find(room,plan,poses,now,points,likes){
     const ready=p=>!(this.until.get(p.id)>now);
     const pair=(a,b)=>!(this.until.get(JSON.stringify([a.id,b.id].sort()))>now);
     const free=p=>!plan.entry||Math.hypot(p.x-plan.entry[0],p.y-plan.entry[1])>105;
     const crew=poses.filter(p=>p.who&&p.leg&&p.leg.age>.045&&p.leg.duration-p.leg.age>.09&&ready(p)&&free(p)&&
       (!p.nav||p.nav.open(point(p))));
     if(!crew.length)return;
     const space=(a,b,x,y,delay=0)=>!poses.some(p=>{
       if(p===a||p===b)return false;
       if(!p.leg||!delay){
         if(Math.hypot(p.x-x,p.y-y)<(p.pet?51:64))return true;
         if(!p.leg)return false
       }
       // Leave the next stretch of a busy path free, including the
       // space above the pair that will carry a line of dialogue.
       for(let dt=delay||.12;dt<delay+1.65;dt+=.12){
         const q=traffic.ahead(plan,p.id,now,dt);
         if(q&&Math.hypot(q[0]-x,(q[1]-y)*.86)<64)return true
       }
       return false
     });
     for(let i=0;i<crew.length;i++)for(let j=i+1;j<crew.length;j++){
       const a=crew[i],b=crew[j],d=dist(a,b);
       if(d<80||d>141||Math.abs(a.x-b.x)<74||Math.abs(a.y-b.y)>61||!pair(a,b)||points(a.who,b.who)<3)continue;
       const u=traffic.ahead(plan,a.id,now),v=traffic.ahead(plan,b.id,now);
       if(!u||!v||(u[0]-a.x)*(b.x-a.x)<=0||(v[0]-b.x)*(a.x-b.x)<=0)continue;
       if(Math.hypot(u[0]-v[0],u[1]-v[1])>=d||!clear(plan.nav,point(a),point(b)))continue;
       if(!space(a,b,a.x,a.y)||!space(a,b,b.x,b.y))continue;
       return this.start(room,plan,now,a,b)
     }
     // Cats decide who to approach. Never pull a napping cat out of a
     // basket, off its perch or out of the middle of a jump.
     const cats=poses.filter(p=>p.pet&&p.awake&&ready(p)&&free(p));
     let choice;
     for(const a of crew){
       const rank=likes(a.who);
       if(!rank)continue;
       for(const b of cats){
         const d=dist(a,b),dir=Math.sign(b.x-a.x);
         if(!pair(a,b)||d<58||d>139||Math.abs(b.x-a.x)<46||Math.abs(b.y-a.y)>85)continue;
         const u=traffic.ahead(plan,a.id,now),v=traffic.ahead(plan,b.id,now);
         if(!u||!v||Math.hypot(u[0]-v[0],u[1]-v[1])>=d)continue;
         const target=[a.x+dir*46,a.y+19];
         if(!clear(b.nav,point(b),target)||!clear(b.nav,point(a),target)||
            !clear(b.nav,target,[target[0]-dir*11,target[1]+3]))continue;
         if(!space(a,b,...target)||!space(a,b,a.x,a.y))continue;
         // Step around the foot before both walkers resume. A stationary
         // cat (or a narrow aisle) uses its original spot instead.
         const side=[a.x+dir*12,a.y+64];
         const exit=b.leg&&clear(b.nav,target,side)&&space(a,b,...side,2.1)?side:null;
         const score=rank*150-d;
         if(!choice||choice.score<score)choice={a,b,target,exit,score}
       }
     }
     if(choice)return this.start(room,plan,now,choice.a,choice.b,choice.target,choice.exit)
   }
   pose(room,plan,poses,now,points,likes,allow=true){
     const e=this.get(room)||(allow&&this.find(room,plan,poses,now,points,likes));
     if(!e)return;
     const a=poses.find(p=>p.id===e.a.id),b=poses.find(p=>p.id===e.b.id);
     if(!a||!b||e.plan!==plan){this.active.delete(room);return}
     const dir=Math.sign(e.b.x-e.a.x),u=clamp(e.age/e.duration);
     a.x=e.a.x;a.y=e.a.y;a.dir=dir;
     if(e.kind==='hello'){
       b.x=e.b.x;b.y=e.b.y;b.dir=-dir;
       a.gesture='hello';b.gesture='hello';
       a.gestureTime=clamp(u/.78);b.gestureTime=clamp((u-.2)/.8)
     }else{
       const walk=e.rejoined?smooth(u/.245):pulse(u,0,.245,.78,1),rub=pulse(u,.22,.33,.67,.78);
       const nuzzle=rub*(.5-.5*Math.cos((u-.21)*Math.PI*8));
       b.x=e.b.x+(e.target[0]-e.b.x)*walk-dir*10*nuzzle;
       b.y=e.b.y+(e.target[1]-e.b.y)*walk+2*nuzzle;
       if(e.rejoined){
         const leave=smooth((u-.78)/.22);
         b.x+=leave*(e.exit[0]-e.target[0]);
         b.y+=leave*(e.exit[1]-e.target[1])
       }
       b.right=+(u<.78||e.rejoined?dir<0:dir>0);b.stride=+(u<.245||u>.78);
       b.snuggle=rub;b.crouch=.46*nuzzle;b.tilt=dir*.06*nuzzle;
       b.gesture='rub';b.gestureTime=u;
       a.gesture='pet';a.gestureTime=u
     }
     return e
   }
 }
 return Visits
})();
if(typeof module==='object')module.exports=WalkSocial;
