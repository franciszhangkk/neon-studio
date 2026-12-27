'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web/desktopOffice.js'),'utf8'),app);
const {create,drawCue}=app.window.DesktopOffice;
const copy=x=>JSON.parse(JSON.stringify(x));
function fixture(vertical=false){
  const width=250,height=width*425/418,top=80;
  return {mini:true,playing:true,interacting:true,officeEpoch:3,petEpoch:1,orientation:vertical?'vertical':'horizontal',prefs:{cute:true},
    miniLayout:{width:vertical?282:782,height:vertical?130+3*height+24:130+height,
      rooms:Array.from({length:3},(_,i)=>{const x=16+(vertical?0:i*width),y=top+(vertical?i*(height+12):0);
        return {rect:[x,y,width,height],seats:[.292,.708].map(r=>({foot:[x+width*r,y+height*.809]}))};})},
    rooms:Array.from({length:3},(_,i)=>({title:'room '+i,team:[{name:'A',state:'working',slot:0},{name:'B',state:'delivery',slot:1}]}))};
}
function desk(scene,room=0,seat=0){
  const [x,y]=scene.miniLayout.rooms[room].seats[seat].foot;
  return {region:'desk',room,kind:'idle',moving:false,held:false,ball:null,rect:[x-35,y-45,70,55],anchor:[35,45]};
}
for(const vertical of [false,true]){
  const office=create(),scene=fixture(vertical),original=copy(scene);
  office.configure(scene);office.step(0,null);
  assert(office.input({type:'greet',room:0,epoch:3},0));
  assert.equal(office.sample().activeGreeting.seat,0);
  for(let n=0;n<20;n++)assert.equal(office.input({type:'greet',room:0,epoch:3},n),false,'rapid taps coalesce');
  assert.equal(office.sample().counts.greetings,1);
  let s=office.step(1000,null);assert(s.activeGreeting.progress>0&&s.activeGreeting.progress<1);
  const changed=copy(scene);changed.rooms[0].team[0].say='ordinary text refresh';
  assert.equal(office.configure(changed),false);assert(office.sample().activeGreeting,'text refresh preserves greeting');
  office.step(2300,null);assert.equal(office.sample().activeGreeting,null);
  assert(office.input({type:'greet',room:0,epoch:3},2400));
  s=office.sample();assert.equal(s.activeGreeting.seat,1,'repeated greeting visits the second occupied seat');assert.equal(s.activeGreeting.kind,'sip');
  assert.deepEqual(copy(scene),original,'cosmetic gestures never mutate input or task state');
  office.step(5000,null);
  assert.equal(office.input({type:'greet',room:0,epoch:2},5100),false,'stale page event rejected');
  assert.equal(office.input({type:'greet',room:-1,epoch:3},5100),false);
  assert.equal(office.input({type:'greet',room:NaN,epoch:3},5100),false);
  assert.equal(office.input({type:'waiting',room:0,epoch:3},5100),false,'task action cannot enter cosmetic channel');
  const empty=copy(scene);empty.rooms[1].team=[];office.configure(empty);
  assert.equal(office.input({type:'greet',room:1,epoch:3},5200),false,'vacant office does not greet');
  let calls=0;
  assert(office.input({type:'ball',epoch:3},5300,()=>{calls++;return true;}));
  assert.equal(office.input({type:'ball',epoch:3},5400,()=>false),false);
  assert.equal(calls,1);assert.equal(office.sample().counts.balls,1,'only accepted paper-ball play counts');
  const old=copy(office.sample());
  const page=copy(scene);page.officeEpoch++;assert(office.configure(page));
  assert.equal(office.sample().activeGreeting,null);assert.equal(office.sample().counts.greetings,0);
  assert.equal(office.input({type:'greet',room:0,epoch:3},5500),false,'queued former-page events cannot greet new staff');
  assert(old.counts.greetings>0);
}
// Pause and reduced motion use the same clock as the scene, without timers.
const quiet=create(),qs=fixture();quiet.configure(qs);quiet.step(0,null);quiet.input({type:'greet',room:0,epoch:3},0);
quiet.step(500,null);const before=quiet.sample().remaining;
qs.playing=false;quiet.configure(qs);quiet.step(510,null,{playing:false});quiet.step(100000,null,{playing:false});
assert.equal(quiet.sample().remaining,before,'hidden scene does not age a gesture');
assert.equal(quiet.input({type:'greet',room:1,epoch:3},100001),false);
qs.playing=true;quiet.configure(qs);quiet.step(200000,null,{reduced:true});assert.equal(quiet.sample().remaining,before);
assert.equal(quiet.sample().activeGreeting.progress,.5,'reduced motion holds a calm pose');
quiet.step(202000,null,{reduced:true});assert.equal(quiet.sample().activeGreeting,null,'one reduced-motion deadline ends the gesture');
// Auto encounters require an occupied nearby desk and never interrupt touch,
// locomotion, paper-ball play or another visible response.
for(const vertical of [false,true]){
  const office=create(),scene=fixture(vertical);office.configure(scene);office.step(0,null);
  let accepted=0;const accept=()=>{accepted++;return true;};
  for(const patch of [{moving:true},{held:true},{ball:{x:1,y:2}},{kind:'head'},{region:'stairs'},{room:8}]){
    office.step(2000,{...desk(scene),...patch},{onEncounter:accept});assert.equal(accepted,0);
  }
  const far=desk(scene);far.rect[0]+=150;office.step(2100,far,{onEncounter:accept});assert.equal(accepted,0);
  office.step(2200,desk(scene),{reduced:true,onEncounter:accept});assert.equal(accepted,0);
  office.step(2300,desk(scene),{onEncounter:()=>false});assert.equal(office.sample().encounter,null,'cat owns final availability');
  office.step(2400,desk(scene),{onEncounter:accept});
  assert.equal(accepted,1);assert.equal(office.sample().encounter.seat,0);
  for(let now=2500;now<17000;now+=500)office.step(now,desk(scene),{onEncounter:accept});
  assert.equal(accepted,1,'lingering cat does not retrigger every frame');
  office.step(18000,desk(scene,0,1),{onEncounter:accept});
  assert.equal(accepted,2);assert.equal(office.sample().encounter.seat,1,'nearest real employee responds');
  const page=copy(scene);page.officeEpoch++;page.rooms[0].team=[];office.configure(page);office.step(20000,null);
  office.step(22000,desk(page),{onEncounter:accept});assert.equal(accepted,2,'empty seats cannot pet the cat');
  const next=copy(scene);next.petEpoch++;assert(office.configure(next));assert.equal(office.sample().encounter,null,'space/sleep epoch clears old encounter');
}
// Feedback drawing has no hidden hit region or non-finite canvas geometry.
let draws=0;const ctx=new Proxy({globalAlpha:1},{get(target,key){
  if(key==='measureText')return text=>({width:text.length*8});
  if(key in target)return target[key];
  return (...args)=>{draws++;for(const v of args)if(typeof v==='number')assert(Number.isFinite(v),key);};
},set(target,key,value){target[key]=value;return true;}});
for(const vertical of [false,true])for(const kind of ['hello','sip','pet'])for(const progress of [0,.4,1])
  drawCue(ctx,{seat:0,kind,progress},fixture(vertical).miniLayout.rooms[0]);
assert(draws>0);
console.log('PASS office greetings and repeated-click coalescing, staff rotation, immutable tasks, epoch cleanup, shared pause/reduced clock, occupied-desk cat encounters, cooldown and finite passive feedback');
