'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const WorkRhythm=require('../Web/workRhythm');
function worker(id,station='desk',x=119){
  return {p:{id,state:'working',source:'codex'},key:id+'/1',station,pose:'sit',x,dir:1}
}
const clock=new WorkRhythm();
const office=[worker('one'),worker('two','desk',299),worker('three')];
const shared=worker('shared','shared',1100);
const table=Array.from({length:8},(_,i)=>({...worker('guest'+i,'meeting',i%2?331:87),dir:i%2?-1:1}));
const all=[...office,shared,...table];
const poses=all.map(()=>new Set());
let lastTurn=-100;
for(let frame=0;frame<3600;frame++){
  const before=all.map(a=>clock.get(a)?.pose);
  if(frame%20===0)for(const a of all)a.p={...a.p,step:'sample'+frame};
  clock.tick(all,.1,true);
  assert.equal(new Set(office.map(a=>clock.get(a).pose)).size,3);
  for(const [i,a] of all.entries()){
    const s=clock.get(a);
    poses[i].add(s.pose);
    assert.equal(a.pose,'sit');
    assert(s.progress>=0&&s.progress<=1);
    if(frame&&before[i]!==s.pose){
      if(s.pose==='desktop'||before[i]==='desktop')assert([s.pose,before[i]].includes('swivel'));
      if(i<3&&before[i]!=='swivel'){
        assert(frame-lastTurn>=8,'two neighbours started together');
        lastTurn=frame
      }
    }
    if(a.station==='meeting')assert(!['desktop','swivel'].includes(s.pose))
  }
}
for(const [i,a] of all.entries()){
  for(const pose of (a.station==='meeting'?['laptop','notes','think']:['laptop','notes','think','swivel','desktop'])){
    assert(poses[i].has(pose),a.p.id+' missed '+pose)
  }
}
assert(poses.some(p=>p.has('sip')));
// A walking arrival must finish sitting down. Snapshot updates must not
// restart that first pose, even when a new data object arrives every frame.
const walkIn=new WorkRhythm();
const arrivals=office.map(a=>worker(a.p.id));
walkIn.tick(arrivals,0);
assert(arrivals.every(a=>walkIn.get(a).pose==='laptop'));
for(let i=0;i<100;i++){
  for(const a of arrivals)a.p={...a.p,step:'step '+i};
  walkIn.tick(arrivals,.1)
}
assert.equal(new Set(arrivals.map(a=>walkIn.get(a).pose)).size,3);
const resumed=arrivals[0];
resumed.p.state='waiting';walkIn.tick(arrivals,.1);
assert.equal(walkIn.get(resumed),undefined);
resumed.p.state='working';walkIn.tick(arrivals,.1);
assert.equal(walkIn.get(resumed).pose,'laptop');
const idle=new WorkRhythm();
idle.tick(all,.1,true,true);
const view=()=>all.map(a=>[idle.get(a).pose,idle.get(a).time,idle.get(a).progress]);
const still=view();
for(let i=0;i<60;i++)idle.tick(all,.1,true,true);
assert.deepEqual(still,view());
assert(!still.some(([pose])=>pose==='swivel'));
for(const changes of [{state:'waiting'},{state:'done',unread:true},{state:'unknown'},{manager:true}]){
  const a=worker('stop');
  clock.tick([a],.1);assert(clock.get(a));
  Object.assign(a.p,changes);
  clock.tick([a],.1);assert.equal(clock.get(a),undefined)
}
for(const changes of [{station:'transfer'},{pose:'settle'},{retiring:true},{pose:'walkUp'}]){
  const a=worker('stop');
  clock.tick([a],.1);Object.assign(a,changes);
  clock.tick([a],.1);assert.equal(clock.get(a),undefined)
}
console.log('PASS six minutes at desks, shared seats and meetings, staggered changes, polling, alerts, reduced motion');

const context={window:{dispatchEvent(){}},console,Event,Image:class{
  async decode(){
    const bytes=fs.readFileSync(require.resolve('../Web/'+this.src));
    this.naturalWidth=bytes.readUInt32BE(16);this.naturalHeight=bytes.readUInt32BE(20)
  }
}};
vm.createContext(context);
for(const file of ['atlas','ensemble','workArt','workRhythm','cast']){
  vm.runInContext(fs.readFileSync(require.resolve('../Web/'+file+'.js'),'utf8'),context)
}
async function art(){
  const {WorkArt,drawCrew,crewReady}=context.window;
  assert(await crewReady);
  const atlas=vm.runInContext('crewRects',context);
  let depth=0,draws=0,slot,team;
  const ctx={save(){depth++},restore(){depth--;assert(depth>=0)},
    drawImage(img,x,y,w,h,...dest){
      const sheet=img.src.slice(0,-4);
      assert(sheet.startsWith(team));
      assert(dest.every(Number.isFinite));
      assert(w>0&&h>0&&x+w<=img.naturalWidth&&y+h<=img.naturalHeight);
      assert(atlas[sheet].some(([u,v,width,height],i)=>i%5===slot&&u===x&&width===w&&y>=v&&y+h<=v+height+.001));
      assert(Math.abs(w/h-dest[2]/dest[3])<.00001);
      draws++
    }};
  for(const key of 'scale translate rotate rect roundRect beginPath ellipse clip fillRect moveTo lineTo stroke fill quadraticCurveTo'.split(' ')){
    ctx[key]=(...args)=>assert(args.every(Number.isFinite),key)
  }
  const teams=['codex','antigravity','cindy','deepseek'];
  for(const source of teams){
    team=source==='antigravity'?'anti':source==='deepseek'?'deep':source;
    for(slot=0;slot<5;slot++)for(const pose of WorkArt.poses)for(let n=0;n<=20;n++){
      const before=draws;
      drawCrew(ctx,119,474,106,slot,pose,n*.2,n%2?1:-1,n/20,source,false,true);
      assert(draws>before);assert.equal(depth,0)
    }
  }
  const cast=vm.runInContext('workingCast',context);
  const gallery=t=>cast(teams,t).map(s=>s.pose);
  const first=gallery(0);
  assert.equal(first.length,teams.length*5);assert(new Set(first).size>=3);
  for(let i=1;i<60;i++)gallery(i/10);
  assert.notDeepEqual(first,gallery(6));assert.deepEqual(first,gallery(0));
  console.log('PASS '+first.length+' identities × '+WorkArt.poses.size+' gestures × 21 samples, sprite bounds, aspect ratio and gallery')
}
art().catch(e=>{console.error(e);process.exitCode=1});
