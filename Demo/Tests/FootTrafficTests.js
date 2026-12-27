'use strict';
const assert=require('node:assert/strict');
const traffic=require('../Web/footTraffic');
const plan=require('../Web/freePlan');
const Motion=require('../Web/motion');
const BreakPlan=require('../Web/breakPlan');

const east=[[0,200],[650,200]],west=east.slice().reverse();
const north=[[325,400],[325,0]],south=north.slice().reverse();
function play(routes,{nav,cat=-1,rate=30,reverse=false}={}){
 const floor={},frames=[];
 for(let n=0;n<=4*rate;n++){
   const time=n/rate;
   const poses=routes.map((points,i)=>({
     id:String(i),nav,pet:i===cat,
     ...(points.length===1?{x:points[0][0],y:points[0][1]}:{leg:{points,duration:4,age:time}})
   }));
   traffic.resolve(floor,reverse?poses.slice().reverse():poses,time);
   const row=poses.map(p=>[p.x,p.y]);
   for(let i=0;i<poses.length;i++){
     if(!n)assert.deepEqual(row[i],routes[i][0]);
     if(n===4*rate)assert.deepEqual(row[i],routes[i].at(-1));
     if(nav&&n)assert(nav.open(row[i])&&nav.clear(frames.at(-1)[i],row[i]),'cut through a wall');
     for(let j=0;j<i;j++){
       const pet=i===cat||j===cat,x=poses[i].x-poses[j].x,y=poses[i].y-poses[j].y;
       assert(Math.hypot(x/(pet?56:64),y/(pet?44:52))>=.97,'collision at '+time+' between '+i+' and '+j)
     }
   }
   frames.push(row)
 }
 return frames
}
{
 const a=play([east,west]),b=play([east,west],{rate:60,reverse:true});
 assert.deepEqual(a,b.filter((_,i)=>!(i%2)));
 assert(a[60][0][1]>220&&a[60][1][1]<180);
 assert(a.every(([p,q])=>p[1]>=200&&q[1]<=200),'walkers changed passing sides');
 play([east,south]);play([east,west,north]);play([east,west,north,south]);
 play([east,[[320,200]]]);
 console.log('PASS swept head-on, stationary and four-way encounters, stable side and frame rate')
}
{
 const path=play([east,west],{cat:1});
 assert(path.every(([p])=>p[1]===200),'employee was pushed off course by cat');
 assert(Math.abs(path[60][1][1]-200)>43);
 play([east,[[170,200],[470,200]]],{cat:1});
 play([east,south,west],{cat:2});
 const behind=play([east,[[0,270],[650,270]]]);
 assert(behind.every(([a,b])=>a[1]===200&&b[1]===270));
 console.log('PASS feline right of way, overtaking and an independent unobstructed route')
}
{
 const neck=plan.navigator([-5,90,655,310],[
   {l:240,r:410,t:80,b:182},{l:240,r:410,t:218,b:320}
 ],10);
 const pass=play([east,west],{nav:neck});
 assert(pass.some(([a,b])=>Math.abs(a[0]-b[0])<12&&(a[0]<230||a[0]>420)));
 const edge=plan.navigator([-5,200,655,300],[]);
 play([east,west],{nav:edge});
 // When the room is physically too small, a bounded fallback still
 // respects solid geometry and completes rather than waiting forever.
 const blocked=plan.navigator([-5,199,655,201],[]),floor={};
 for(let n=0;n<=60;n++){
   const poses=[east,west].map((points,id)=>({id,leg:{points,age:n/15,duration:4},nav:blocked}));
   traffic.resolve(floor,poses,n/15);
   assert(poses.every(p=>blocked.open([p.x,p.y])));
   if(n===60)assert.deepEqual(poses.map(p=>p.x),[650,0])
 }
 console.log('PASS single-file corridor, constrained room edges and finite fallback')
}
{
 const office=new Motion();
 const actors=[0,1].map(i=>({p:{id:String(i)},x:i?850:200,y:709,path:[],elapsed:0}));
 actors.forEach((a,i)=>office.walk(a,i?200:850,709));
 const tick=actors[0].path[0].seconds/80;
 for(let j=0;j<=80;j++){
   office.clock=j*tick;
   for(const a of actors){
     const s=a.path[0];a.elapsed=office.clock;
     a.x=s.fromX+s.vx*Motion.progress(s,a.elapsed)
   }
   const feet=office.passing(actors,traffic),[a,b]=actors.map(v=>feet.get(v));
   if(j===40)assert(Math.abs(a.y-b.y)>50);
   assert(actors.every(v=>v.y===709));
   assert([a,b].every(v=>Math.abs(v.y-709)<=32))
 }
 office.quick=true;assert.equal(office.passing(actors,traffic).size,0);
 console.log('PASS 1F pass stays inside the hall without altering desk routing or quick mode')
}
{
 const b=new BreakPlan(()=>0);
 const ids=['x','y','z'],staff=ids.map(id=>({id}));
 const book={leisure:{cat:true},decor:{auto:false,levels:{cat:3}},parcels:ids.map(id=>({id,read:true}))};
 b.sync(book,staff);
 assert(b.invite('x','cat','y'));b.tick(4);
 assert(b.invite('z','cat'));b.tick(4);
 const pair=b.at('cat');assert(b.change(pair,'read'));b.tick(2);
 assert(b.change(pair,'yarn'));b.tick(2);
 assert.deepEqual(pair.actions,['yarn','read']);
 assert(!b.startMeeting('cat','yarn'),'the ball was thrown before arrival');
 b.tick(1.3);assert(b.startMeeting('cat','yarn'));
 b.sync(book,staff.slice(1));assert(!b.meeting('cat')&&!b.passenger('x'));
 assert(!b.choices(pair).some(v=>v[0]==='yarn'));
 console.log('PASS activity exchange, interrupted play, no stale partner after recall')
}

const Visits=require('../Web/walkSocial');
function oncoming(floor,now,pet=false){
 const poses=[east,west].map((points,i)=>({
   id:String(i),who:pet&&i?null:String(i),pet:pet&&i===1,awake:true,
   nav:floor.nav,leg:{points,duration:4,age:1.62}
 }));
 traffic.resolve(floor,poses,now);
 return poses
}
{
 const road=new Visits(),floor={};
 const wave=(at,hearts=3)=>road.pose('cat',floor,oncoming(floor,at),at,()=>hearts,()=>0);
 assert(!wave(2,2));
 floor.entry=[265,200];assert(!wave(3));delete floor.entry;
 floor.nav={open:()=>true,clear:()=>false};assert(!wave(4));delete floor.nav;
 const hello=wave(5);assert.equal(hello.kind,'hello');
 assert.equal(road.advance(1,false,()=>true).get('cat').amount,1);
 assert.equal(road.advance(1,false,()=>true).get('cat').amount,hello.duration-1);
 assert(!road.get('cat'));assert(!wave(16),'Same pair repeated immediately');
 assert(wave(50));road.advance(.1,true,()=>true);assert(!road.get('cat'));
 console.log('PASS friendship threshold, clear sight, elevator, exact pause, pair cooldown, reduced motion')
}
{
 const road=new Visits(),floor={nav:plan.navigator([-5,90,655,310],[])};
 const [a,b]=oncoming(floor,2,true);
 const pet=(likes=2)=>road.pose('cat',floor,[a,b],2,()=>3,()=>likes);
 assert(!pet(0));
 b.awake=false;assert(!pet());b.awake=true;
 const e=pet();assert(e.rejoined&&e.kind==='pet');
 road.advance(1.2,false,()=>true);pet();
 assert.equal(a.gesture,'pet');assert.equal(b.gesture,'rub');
 assert(Math.abs(a.x-b.x)<48&&b.snuggle>.9);
 road.advance(e.duration-1.2,false,()=>true);
 for(let j=0;j<=100;j++){
   const age=1.62+(4-1.62)*j/100;
   for(const p of [a,b])p.leg.age=age;
   traffic.resolve(floor,[a,b],2+e.duration+age-1.62);
   assert(Math.hypot((a.x-b.x)/56,(a.y-b.y)/44)>.94,'Crowded feet on resuming');
 }
 assert(Math.abs(a.x-650)<1e-6&&Math.abs(b.x)<1e-6);
 console.log('PASS sleeping cat, preference, nuzzle, walking out of a cuddle and original destinations')
}
{
 const office=new Motion();
 const walkers=[0,1].map(i=>({p:{id:String(i)},x:i?850:200,y:709,path:[],elapsed:0,cycle:0}));
 walkers.forEach((a,i)=>{office.people.set(a.p.id,a);office.walk(a,i?200:850,709)});
 const [a,b]=walkers;
 for(let i=0;i<40&&!office.road?.get('office');i++){
   office.tick(.04);office.passing(walkers,traffic,()=>3)
 }
 assert(office.road.get('office'));
 const start=a.x;office.tick(.4);assert.equal(a.x,start);
 b.path[0]={...b.path[0],pose:'deliver'};
 office.tick(.08);const pose=office.passing(walkers,traffic,()=>3).get(a);
 assert(!office.road.get('office'));assert(a.x>start&&pose.x>start);
 console.log('PASS 1F friends wave and a new assignment immediately releases both walkers')
}
