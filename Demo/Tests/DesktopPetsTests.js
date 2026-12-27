'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web/desktopPets.js'),'utf8'),app);
const {create,routeFor,geometryKey}=app.window.DesktopPets;
const layout=(vertical=false,count=3,roomWidth=250)=>{
  const top=80,gap=12,rh=roomWidth*425/418;
  const rooms=Array.from({length:count},(_,i)=>({rect:[16+(vertical?0:i*roomWidth),top+(vertical?i*(rh+gap):0),roomWidth,rh]}));
  const width=32+roomWidth*(vertical?1:count),height=130+(vertical?count*rh+(count-1)*gap:rh);
  return {width,height,rooms,controlY:height-44,pet:[width/2-35,12.5,70,55]};
};
const copy=value=>JSON.parse(JSON.stringify(value));
const reverseKeys=value=>Array.isArray(value)?value.map(reverseKeys):value&&typeof value==='object'
  ?Object.fromEntries(Object.entries(value).reverse().map(([key,item])=>[key,reverseKeys(item)])):value;
function verifySnapshot(s,l){
  const [x,y,w,h]=s.rect;
  assert(s.rect.every(Number.isFinite));
  assert(w>0&&h>0&&x>=0&&y>=0&&x+w<=l.width+.001&&y+h<=l.controlY+.001,'body stays inside scene and above shortcuts');
  assert.equal(s.zones.length,4);
  assert.deepEqual([...s.zones.map(z=>z.part)].sort(),['back','head','paw','tail']);
  for(const z of s.zones){
    const [a,b,c,d]=z.rect;
    assert(z.rect.every(Number.isFinite)&&c>0&&d>0);
    assert(a>=0&&b>=0&&a+c<=w+.001&&b+d<=h+.001,'native hit regions stay in their body frame');
    assert.equal(z.shape,'ellipse');
  }
  const head=s.zones.find(z=>z.part==='head').rect,back=s.zones.find(z=>z.part==='back').rect;
  assert(Math.sign(head[0]+head[2]/2-back[0]-back[2]/2)===s.facing,'head/back mirror with the actual pose');
  assert(s.zones.reduce((sum,z)=>sum+Math.PI*z.rect[2]*z.rect[3]/4,0)<w*h*.65,'transparent margin never becomes a full rectangular hotspot');
}
// Cross-floor and cross-desk travel must remain continuous in both layouts,
// and include every floor instead of resetting the cat at each roster update.
for(const vertical of [false,true])for(const count of [1,2,3])for(const width of [95,200,270]){
  const l=layout(vertical,count,width),p=create(),regions=new Set(),rooms=new Set(),directions=new Set();
  p.configure(l,vertical?'vertical':'horizontal');
  const nodes=routeFor(l,vertical?'vertical':'horizontal');
  assert(nodes.some(n=>n.region==='roof')&&nodes.some(n=>n.region==='desk'));
  let previous=null;
  for(let now=0;now<=600000;now+=100){
    const s=p.step(now,{playing:true});verifySnapshot(s,l);
    regions.add(s.region);if(s.room>=0)rooms.add(s.room);directions.add(s.facing);
    if(previous){
      assert(Math.hypot(s.rect[0]-previous.rect[0],s.rect[1]-previous.rect[1])<14,'route never teleports between stations');
    }
    previous=s;
  }
  assert.equal(rooms.size,count,'all visible rooms get a visit');
  for(const region of ['roof','desk','corridor','stairs'])assert(regions.has(region),region+' is reachable');
  assert.equal(directions.size,2,'cat walks in both directions');
}
// Four body parts have different feedback; scene context also changes it.
const labels=new Set();
for(const part of ['head','back','paw','tail']){
  const p=create();p.configure(layout());p.step(0,{playing:true});
  assert(p.input({type:'down',part},0));
  const s=p.sample();assert.equal(s.kind,part);assert(s.held);labels.add(s.label);
  const fixed=copy(s.rect);
  for(let t=100;t<=8000;t+=100)assert.deepEqual(copy(p.step(t,{playing:true}).rect),fixed,'touch stops roaming for as long as the pointer is held');
  assert(p.input({type:'up',part},8000));assert(!p.sample().held);
  for(let t=8100;t<=12000;t+=100)p.step(t,{playing:true});
  assert.equal(p.sample().kind,'idle','release finishes feedback and resumes the routine');
}
assert.equal(labels.size,4);
const contextual=create();contextual.configure(layout());contextual.step(0,{playing:true});contextual.input({type:'down',part:'head'},0);
const roofReply=contextual.sample().label;contextual.input({type:'cancel'},0);
let deskAt=0;
for(let t=100;t<90000;t+=100){if(contextual.step(t,{playing:true}).region==='desk'){deskAt=t;break;}}
assert(deskAt>0);contextual.input({type:'down',part:'head'},deskAt);
assert.notEqual(contextual.sample().label,roofReply,'desk and roof give different contextual feedback');
// Rubbing uses event distance increments, stays local, and needs no opt-in timer.
const rub=create();rub.configure(layout(true));rub.step(0,{playing:true});
assert.equal(rub.input({type:'down',part:'unknown'},0),false);
rub.input({type:'down',part:'back'},0);
rub.input({type:'drag',distance:2},30);rub.input({type:'drag',distance:4},60);
assert.equal(rub.sample().kind,'knead');assert.equal(rub.sample().rub,6);
rub.input({type:'drag',distance:NaN},70);assert.equal(rub.sample().rub,6);
rub.input({type:'up'},90);assert.equal(rub.sample().kind,'knead');assert(!rub.sample().held);
rub.input({type:'cancel'},100);assert.equal(rub.sample().kind,'idle');assert(!rub.sample().held);
assert.equal(rub.input({type:'drag',distance:50},110),false);
// Identical roster/layout refreshes preserve the cat's current journey.
const p=create(),l=layout(true);p.configure(l,'vertical');
for(let t=0;t<=18000;t+=100)p.step(t,{playing:true});
const before=copy(p.sample().rect);p.configure(copy(l),'vertical');assert.deepEqual(copy(p.sample().rect),before);
assert.equal(geometryKey(reverseKeys(l),'vertical'),geometryKey(l,'vertical'));
p.configure(reverseKeys(l),'vertical');assert.deepEqual(copy(p.sample().rect),before,'dictionary key order cannot reset the route');
// Rebuild the AppKit-style dictionaries every two seconds while roster-only
// values change. Roaming and a held rub must match an uninterrupted journey.
const refreshed=create(),uninterrupted=create(),visited=new Set();
for(const actor of [refreshed,uninterrupted])actor.configure(l,'vertical');
let movedAt=null,resumed=false,releasedAt=null;
for(let now=0;now<=30000;now+=100){
  if(now%2000===0){
    const next={...copy(l),rosterTick:now,rooms:l.rooms.map((room,i)=>({...copy(room),
      title:[now+i,0,100],seats:[{foot:[now,i],bubble:[i,now]}],team:[{state:now%4000?'working':'waiting'}]}))};
    refreshed.configure(now%4000?reverseKeys(next):next,'vertical');
  }
  for(const actor of [refreshed,uninterrupted]){
    actor.step(now,{playing:true});
    if(now===16000)assert(actor.input({type:'down',part:'back'},now));
    if(now===16100)assert(actor.input({type:'drag',distance:8},now));
    if(now===20000)assert(actor.input({type:'up'},now));
  }
  const s=refreshed.sample();
  assert.deepEqual(copy(s),copy(uninterrupted.sample()),'roster refresh preserves the complete movement and touch state');
  visited.add(s.region);
  if(movedAt===null&&s.moving)movedAt=now;
  if(now===18000){assert(s.held);assert.equal(s.kind,'knead');assert.equal(s.rub,8);}
  if(now===20000){assert(!s.held);assert.equal(s.kind,'knead');releasedAt=copy(s.rect);}
  if(now>24000&&s.moving&&JSON.stringify(s.rect)!==JSON.stringify(releasedAt))resumed=true;
}
assert(movedAt!==null&&movedAt<=4000,'regular roster updates do not restart the roof wait');
assert(visited.has('desk'),'regular roster updates still allow desk visits');
assert(resumed,'release finishes the rub and resumes roaming despite roster updates');
// Actual geometry changes still invalidate the route and its hit bounds.
for(const change of [next=>next.width++,next=>next.height++,next=>next.controlY++,
  next=>next.pet[0]++,next=>next.rooms[0].rect[1]++]){
  const next=copy(l);change(next);
  assert.notEqual(geometryKey(next,'vertical'),geometryKey(l,'vertical'));
}
assert.notEqual(geometryKey(l,'horizontal'),geometryKey(l,'vertical'));
const shifted=copy(l);shifted.rooms[0].rect[1]+=10;
refreshed.configure(shifted,'vertical');assert.equal(refreshed.sample().region,'roof');
assert(p.find(18000));assert.deepEqual(copy(p.sample().rect),before,'find me calls out at the current position');
assert.equal(p.sample().kind,'find');assert.equal(p.sample().remaining,3000);
for(let t=18100;t<=20800;t+=100)assert.deepEqual(copy(p.step(t,{playing:true}).rect),before);
p.step(21000,{playing:true});assert.equal(p.sample().kind,'idle');
// A hidden scene freezes progress. On resuming, even a huge wall clock gap
// cannot skip floors or leave a held reaction running in an invisible window.
p.input({type:'down',part:'head'},21100);p.step(21200,{playing:false});
const frozen=copy(p.sample());p.step(900000,{playing:false});assert.deepEqual(copy(p.sample().rect),frozen.rect);assert.equal(p.sample().remaining,frozen.remaining);
p.input({type:'cancel'},900010);assert(!p.sample().held);p.step(999000,{playing:true});assert.deepEqual(copy(p.sample().rect),frozen.rect);
const reduced=create();reduced.configure(l,'vertical');reduced.step(0,{playing:true,reduced:true});
const still=copy(reduced.sample().rect);reduced.step(60000,{playing:true,reduced:true});assert.deepEqual(copy(reduced.sample().rect),still);
reduced.input({type:'down',part:'head'},60000);reduced.input({type:'up'},60000);assert(reduced.sample().remaining>0);
reduced.step(61700,{playing:true,reduced:true});assert.equal(reduced.sample().kind,'idle','one scheduled reduced-motion deadline can end the response');
reduced.reset();assert(!reduced.sample().held&&reduced.sample().kind==='idle');
// Feed snapshots through the actual draw contract with a finite canvas proxy.
let kittenCalls=0;
app.CatLounge={kitten(ctx,t,pose){
  kittenCalls++;
  for(const key of ['x','y','hop','swipe','sleep','stride','right','snuggle','bat','crouch'])assert(Number.isFinite(pose[key]),key);
}};
const context=new Proxy({}, {get(target,key){
  if(key==='measureText')return text=>({width:text.length*10});
  if(key in target)return target[key];
  return (...args)=>{for(const value of args)if(typeof value==='number')assert(Number.isFinite(value),key)};
},set(target,key,value){target[key]=value;return true}});
for(const part of ['head','back','paw','tail'])for(const reduce of [false,true]){
  const actor=create();actor.configure(layout());actor.step(0,{playing:true,reduced:reduce});actor.input({type:'down',part},0);
  for(const now of [0,350,900,1800,2500])app.window.DesktopPets.draw(context,now/1000,actor.step(now,{playing:true,reduced:reduce}));
}
assert.equal(kittenCalls,40);
console.log('PASS roaming paths across 18 layouts, stable geometry across roster refreshes, body hit geometry, four touch parts, contextual feedback, continuous rubbing, pause/resume, find, reduced motion and finite drawing');

// Paper-ball play stays on the cat's current platform, then returns to the
// exact route cursor it interrupted. Neither paper nor feedback adds a zone.
for(const vertical of [false,true])for(const count of [1,2,3])for(const width of [95,200,270]){
  const l=layout(vertical,count,width),cat=create(),direction=vertical?'vertical':'horizontal';
  cat.configure(l,direction);cat.step(0,{playing:true});
  const start=copy(cat.sample().rect),kinds=new Set();
  assert(cat.throwBall(0));assert(!cat.throwBall(0),'repeated throws are coalesced');
  let previous=cat.sample(),returned=false,roamed=false;
  for(let now=50;now<=16000;now+=50){
    if(now%2000===0)cat.configure(reverseKeys({...copy(l),rosterTick:now}),direction);
    const s=cat.step(now,{playing:true});verifySnapshot(s,l);kinds.add(s.kind);
    assert(Math.hypot(s.rect[0]-previous.rect[0],s.rect[1]-previous.rect[1])<13,'play and resume never teleport');
    if(s.ball){
      assert.equal(s.zones.length,4,'the ball has no native hit zone');
      assert(s.ball.x>=s.ball.radius&&s.ball.x+s.ball.radius<=l.width);
      assert(s.ball.y>=s.ball.radius&&s.ball.y+s.ball.radius<=l.controlY);
      assert.equal(s.rect[1],start[1],'a throw cannot cross a roof or floor');
      app.window.DesktopPets.draw(context,now/1000,s);
    }
    if(previous.playKind==='return'&&!s.playKind){returned=true;assert.deepEqual(copy(s.rect),start);}
    if(returned&&s.moving)roamed=true;
    previous=s;
  }
  assert(kinds.has('pounce')&&kinds.has('hug'),'the cat visibly pounces and holds the paper ball');
  assert(returned&&roamed,'the cat returns and resumes its route');
  let deskNow=16000;
  while(deskNow<120000){
    const s=cat.step(deskNow,{playing:true});
    if(s.region==='desk'&&!s.moving&&s.kind==='idle')break;
    deskNow+=50;
  }
  assert(deskNow<120000);assert(cat.throwBall(deskNow));
  const deskStart=cat.sample(),deskRoom=deskStart.room;
  let deskFinished=false;
  for(let now=deskNow+50;now<deskNow+10000;now+=50){
    const s=cat.step(now,{playing:true});verifySnapshot(s,l);
    assert.equal(s.room,deskRoom,'playing stays in the same office');
    assert.equal(s.rect[1],deskStart.rect[1],'desk play stays on its current floor');
    if(!s.playKind){deskFinished=true;break;}
  }
  assert(deskFinished,'desk play returns to its interrupted station');
}

const chase=create();chase.configure(layout(true),'vertical');chase.step(0,{playing:true});chase.throwBall(0);
for(let now=50;now<=950;now+=50)chase.step(now,{playing:true});
const chaseAt=copy(chase.sample().rect);
chase.cancelPlay(950);
assert.deepEqual(copy(chase.sample().rect),chaseAt,'cancelling play does not teleport');
assert.equal(chase.sample().ball,null,'page changes remove the old ball immediately');
let previousChase=chaseAt;
for(let now=1000;now<=4000;now+=50){
  const s=chase.step(now,{playing:true});assert.equal(s.ball,null);
  assert(Math.hypot(s.rect[0]-previousChase[0],s.rect[1]-previousChase[1])<13);
  previousChase=copy(s.rect);
}
assert.equal(chase.sample().playKind,'');

const heldGame=create();heldGame.configure(layout());heldGame.step(0,{playing:true});heldGame.throwBall(0);
for(let now=50;now<=1000;now+=50)heldGame.step(now,{playing:true});
assert(heldGame.input({type:'down',part:'back'},1000));
const heldPosition=copy(heldGame.sample().rect);
assert.equal(heldGame.sample().ball,null,'touch takes precedence over the paper ball');
assert(!heldGame.throwBall(1000),'a paper-ball click cannot interrupt a held touch');
heldGame.input({type:'drag',distance:9},1100);
for(let now=1200;now<=5000;now+=100)assert.deepEqual(copy(heldGame.step(now,{playing:true}).rect),heldPosition);
assert.equal(heldGame.sample().kind,'knead');heldGame.input({type:'up'},5000);
let beforeHeld=heldGame.sample();
for(let now=5100;now<=10000;now+=100){
  const s=heldGame.step(now,{playing:true});assert(Math.hypot(s.rect[0]-beforeHeld.rect[0],s.rect[1]-beforeHeld.rect[1])<13);beforeHeld=s;
}
assert.equal(heldGame.sample().playKind,'');

const stairGame=create();stairGame.configure(layout(true),'vertical');
let stairTime=0;
for(let now=0;now<30000;now+=50){if(stairGame.step(now,{playing:true}).region==='stairs'){stairTime=now;break;}}
assert(stairTime>0);assert(stairGame.throwBall(stairTime));
assert.equal(stairGame.sample().playKind,'waiting');assert.equal(stairGame.sample().ball,null);
let landed=false;
for(let now=stairTime+50;now<stairTime+15000;now+=50){
  const s=stairGame.step(now,{playing:true});
  if(s.ball){assert.notEqual(s.region,'stairs','the cat must land before chasing a ball');landed=true;break;}
}
assert(landed,'a stair throw starts after landing');

const pausedGame=create();pausedGame.configure(layout());pausedGame.step(0,{playing:true});pausedGame.throwBall(0);
pausedGame.step(100,{playing:true});pausedGame.step(200,{playing:false});
const pausedBall=copy(pausedGame.sample().ball),pausedRect=copy(pausedGame.sample().rect);
assert(!pausedGame.throwBall(300));pausedGame.step(900000,{playing:false});
assert.deepEqual(copy(pausedGame.sample().ball),pausedBall);assert.deepEqual(copy(pausedGame.sample().rect),pausedRect);
pausedGame.step(999000,{playing:true});assert.deepEqual(copy(pausedGame.sample().ball),pausedBall);

const quietGame=create();quietGame.configure(layout(true),'vertical');quietGame.step(0,{playing:true,reduced:true});
const quietStart=copy(quietGame.sample().rect);assert(quietGame.throwBall(0));
assert.equal(quietGame.sample().kind,'hug');assert(quietGame.sample().ball);
quietGame.step(1600,{playing:true,reduced:true});assert.deepEqual(copy(quietGame.sample().rect),quietStart);
assert.equal(quietGame.sample().ball,null);assert.equal(quietGame.sample().playKind,'');
const changingMotion=create();changingMotion.configure(layout());changingMotion.step(0,{playing:true});changingMotion.throwBall(0);
for(let now=50;now<=1000;now+=50)changingMotion.step(now,{playing:true});
const beforeQuiet=copy(changingMotion.sample().rect);
changingMotion.step(1050,{playing:true,reduced:true});
assert.equal(changingMotion.sample().ball,null);
assert.deepEqual(copy(changingMotion.sample().rect),beforeQuiet,'enabling reduced motion stops a running chase in place');
changingMotion.step(8000,{playing:true,reduced:true});assert.deepEqual(copy(changingMotion.sample().rect),beforeQuiet);
let quietPrevious=beforeQuiet;
for(let now=8050;now<=12000;now+=50){
  const s=changingMotion.step(now,{playing:true,reduced:false});
  assert(Math.hypot(s.rect[0]-quietPrevious[0],s.rect[1]-quietPrevious[1])<13);quietPrevious=copy(s.rect);
}
assert.equal(changingMotion.sample().playKind,'');

const socialCat=create();socialCat.configure(layout());socialCat.step(0,{playing:true});
assert(!socialCat.social(0),'roof play cannot trigger an employee encounter');
let socialAt=0;
for(let now=50;now<90000;now+=50){const s=socialCat.step(now,{playing:true});if(s.region==='desk'&&!s.moving){socialAt=now;break;}}
assert(socialAt>0);assert(socialCat.social(socialAt));
assert(!socialCat.social(socialAt));assert(!socialCat.throwBall(socialAt));
const socialPosition=copy(socialCat.sample().rect);
assert.equal(socialCat.sample().kind,'social');assert(!socialCat.sample().held);
for(let now=socialAt+50;now<socialAt+2100;now+=50){
  const s=socialCat.step(now,{playing:true});assert.deepEqual(copy(s.rect),socialPosition);
  app.window.DesktopPets.draw(context,now/1000,s);
}
socialCat.cancelPlay(socialAt+2100);assert.equal(socialCat.sample().kind,'idle');
console.log('PASS paper-ball chase/pounce/return across 18 layouts, current-floor bounds, coalescing, route refresh, touch priority, cancellation, stair landing, pause/reduced motion and employee social response');
