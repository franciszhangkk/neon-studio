'use strict';
const assert=require('node:assert/strict');
const OfficeMotion=require('../Web/motion');
const {FloorPlan,platforms}=require('../Web/floor');
const {BreakRoom}=require('../Web/leisure');
const sources=Object.keys(platforms);
const floor=new FloorPlan();
const book={recent:['a','b','c'],desks:{},leisure:{cat:true,garden:true},parcels:[],credits:88};
const model={book,online:sources};
const motion=new OfficeMotion(),lounge=new BreakRoom(false);
const boss=source=>motion.people.get('manager:'+source);
let plan;
function sync(rows=[],quick=false){
  plan=floor.compose(model,rows);
  lounge.column=plan.commons.length-1;
  lounge.items=book.leisure;
  motion.sync([...rows,...plan.leaders],-1,quick);
  assert.equal(plan.leaders.length,sources.length);
  assert(plan.rooms.every(r=>r.index+r.span<=plan.leaderColumn));
  if(lounge.built)assert(plan.leaderColumn<lounge.column);
  for(const id of sources){
    const a=boss(id);
    assert(a.visible&&!a.inside&&!a.retiring&&a.released);
    assert.equal(a.slot,-1);assert.equal(a.meetingSeat,-1);assert.equal(a.sharedSeat,-1)
  }
}
function advance(seconds,blocked=false){
  for(let i=0;i<Math.round(seconds*20);i++){
    motion.tick(.05);
    motion.breaks(lounge,blocked);
    const visitors=[...motion.people.values()].filter(a=>a.station==='outing');
    assert.equal(visitors.length,motion.outings.size);
    const spots=new Set();
    for(const a of visitors){
      const v=motion.outings.get(a),key=v.spot.x+','+v.spot.y;
      assert(!spots.has(key),'Supervisors have distinct foot marks');
      spots.add(key);
      for(const b of visitors)if(a!==b&&motion.outings.get(b).kind===v.kind)
        assert(v.buddy===b&&motion.outings.get(b).buddy===a,'Only partners may share an amenity')
    }
    assert(actorsFinite())
  }
}
function actorsFinite(){
  return [...motion.people.values()].every(a=>Number.isFinite(a.x)&&Number.isFinite(a.y))
}
const task=(source,state='working')=>({source,studio:'a',id:source,key:source+'/1',turn:'1',state,style:0});
const start=JSON.stringify(book);
sync();
assert.equal(plan.managers.length,0);
assert.equal(plan.shared.length,0);
const seats=sources.map(id=>boss(id).x);
assert.equal(new Set(seats).size,sources.length);
for(const id of sources){
  assert.equal(boss(id).station,'home');
  assert.equal(Math.floor(boss(id).x/418),plan.leaderColumn)
}
advance(14.2);
const anti=boss('antigravity');
assert.equal(motion.outings.get(anti).actor,anti);
assert.equal(motion.outings.get(anti).kind,'arcade');
assert(anti.path.length);
for(let i=0;i<6;i++){sync();advance(1)}
assert.equal(boss('antigravity'),anti);
assert(motion.outings.get(anti).u>0);
assert(!motion.takeBreak(boss('cindy'),lounge));
const before=[anti.x,anti.y];
sync([task('antigravity','waiting')]);
assert.equal(motion.outings.size,0);
assert.equal(anti.station,'patrol');
assert.deepEqual([anti.x,anti.y],before,'No teleport when a visitor gets work');
assert.equal(plan.managers.length,1);
assert.equal(boss('cindy').station,'home');
advance(8);
assert.equal(anti.y,713);
assert.equal(anti.destination,0);
sync([{...task('antigravity','done'),unread:true}]);
assert.equal(plan.managers.length,0);
assert.equal(anti.station,'home');
advance(1);sync([task('antigravity')]);advance(.5);
assert.equal(anti.station,'patrol');
sync([],true);advance(.1);
assert.deepEqual(sources.map(id=>boss(id).x),seats);
assert.equal(JSON.stringify(book),start);
console.log('PASS idle suite, automatic arcade visit, repeated polls, immediate recall, follow-up and unchanged ledger');

// A guest wearing a provider's uniform is not that provider's local employee.
sync([task('codex'),{...task('cindy'),parent:'codex',guest:'cindy'}]);
assert.deepEqual(plan.managers.map(p=>p.source),['codex']);
assert.equal(boss('cindy').p.state,'idle');
sync([],true);advance(.1);sync();
const cindy=boss('cindy');
// Inspect the new home coordinates before another ambient dance can start.
// Automatic dances and expansion during a dance are exercised separately.
motion.partyAt=motion.visitAt=Infinity;
assert(motion.takeBreak(cindy,lounge));
assert.equal(motion.outings.get(cindy).kind,'cat');
advance(7);
assert(motion.outings.get(cindy).u>0);
book.desks.a=12;
sync();
advance(.1);
assert.equal(motion.outings.get(cindy).spot.x,lounge.place('cat').x);
advance(24);
assert.equal(cindy.station,'home');
assert.equal(plan.zoneCount,4); // Idle expansion replaces the oldest neighbor.
assert.equal(cindy.x,seats[2]+418);
book.desks.a=4;
sync();
assert.equal(cindy.x,seats[2]);
book.leisure={};
sync();
assert(motion.takeBreak(cindy,lounge));
assert(['ramen','arcade'].includes(motion.outings.get(cindy).kind));
advance(.7);advance(.1,true);
assert.equal(motion.outings.size,0);
advance(8,true);
assert.equal(cindy.station,'home');
model.online=sources.filter(s=>s!=='cindy');
sync();
assert.equal(cindy.p.state,'unknown');
assert(!motion.takeBreak(cindy,lounge));
model.online=sources;
sync();
const quiet=new OfficeMotion(true);
quiet.sync(plan.leaders);quiet.tick(60);quiet.breaks(lounge);
assert(!quiet.outings.size,'Reduced motion disables ambient outings');
assert(quiet.takeBreak(quiet.people.get('manager:codex'),lounge));
quiet.tick(.1);quiet.breaks(lounge);
assert.equal(quiet.people.get('manager:codex').x,lounge.place('ramen').x);
quiet.tick(9);quiet.breaks(lounge);quiet.tick(.1);
assert.equal(quiet.outings.size,0);
assert.equal(quiet.people.get('manager:codex').x,seats[0]);
console.log('PASS visitors, expansion, locked amenities, manual interruption, unavailable sources and reduced motion');

// No employee has to be present for the rotation. All unlocked destinations
// eventually participate, and a visitor can be recalled on any leg.
book.leisure={cat:true,garden:true};
motion.reset();sync();
const seen=new Set(),places=new Set();
for(let j=0;j<350;j++){
  if(j%2===0)sync();
  advance(1);
  assert(new Set([...motion.outings.values()].map(v=>v.kind)).size<=1,'Automatic outings stay staggered');
  for(const v of motion.outings.values())if(v.start!=null){
    seen.add(v.actor.p.source);places.add(v.kind)
  }
}
assert.equal(seen.size,sources.length);
assert.deepEqual(places,new Set(['cat','arcade','ramen','feed']));
for(const id of sources){
  for(const t of [.2,2.6,3.5,4.8,8,13,16]){
    motion.reset();sync();
    const a=boss(id);
    assert(motion.takeBreak(a,lounge));
    advance(t);
    sync([task(id)]);
    assert.equal(motion.outings.size,0);
    advance(10,true);
    assert.equal(boss(id),a);
    assert.equal(a.station,'patrol');
    assert.equal(a.y,713);
    assert.equal(a.destination,0)
  }
}
console.log('PASS independent rotation, all facilities, recall during departure, play and return');

// Manual requests bypass the ambient timer, including on an employee's
// break, during a return walk and while another supervisor is already out.
const click=(id,opts={})=>motion.takeBreak(boss(id),lounge,{manual:true,...opts});
motion.reset();sync();
advance(14.5);
const outing=motion.outings.get(boss('antigravity'));
assert(outing);
assert(click('cindy'));
assert.equal(motion.outings.get(boss('cindy')).kind,'cat');
assert.equal(motion.outings.get(boss('antigravity')),outing);
assert(click('antigravity'));
assert.equal(motion.outings.get(boss('antigravity')),outing,'Repeating a click follows the same trip');
assert(click('deepseek'));
assert(click('codex'));
advance(9);
assert.equal(motion.outings.size,4);
assert([...motion.outings.values()].every(v=>v.start!=null));
sync([task('cindy')]);
assert(!click('cindy'));
assert.equal(motion.outings.size,3);
sync();
assert(click('cindy'),'Return from patrol is interruptible');
advance(2);
assert.equal(boss('cindy').station,'outing');
motion.reset();book.leisure={};sync();
lounge.visit={kind:'arcade'};
assert(click('antigravity'));
assert.equal(motion.outings.get(boss('antigravity')).kind,'ramen');
advance(1);
assert(click('cindy'));
assert.equal(boss('antigravity').station,'home','Only the oldest outing gives way at capacity');
assert.equal(motion.outings.get(boss('cindy')).kind,'ramen');
assert.equal(lounge.visit.kind,'arcade');
advance(1);
const pos=[boss('antigravity').x,boss('antigravity').y];
lounge.visit=null;
assert(click('antigravity'),'Return walk can turn around immediately');
assert.deepEqual([boss('antigravity').x,boss('antigravity').y],pos);
assert.equal(motion.outings.size,2);
advance(3);
motion.reset();sync();
assert(click('codex',{dinerBusy:true}));
motion.tick(.1);motion.breaks(lounge,false,true);
assert.equal(motion.outings.get(boss('codex')).kind,'arcade','Friends using the diner leave the arcade available');
console.log('PASS manual clicks during automatic and employee breaks, simultaneous destinations, repeat click, capacity and return');

// The jukebox only borrows off-duty supervisors in the room. It never
// owns a roster entry, a chair on the work floor, or an employee outing.
motion.reset();lounge.visit=null;sync();
const original=JSON.stringify(book);
const corners=sources.map(id=>[boss(id).x,boss(id).y]);
assert.equal(new Set(corners.map(pos=>pos[1])).size,2);
assert.equal(new Set(corners.map(pos=>pos[0])).size,4);
advance(4.5);
assert.equal(motion.record.index,0);
const started=motion.record.start;
for(let i=0;i<15;i++){sync();advance(.1)}
assert.equal(motion.record.start,started);
assert(sources.every(id=>boss(id).station==='dance'&&!boss(id).path.length));
assert.equal(new Set(sources.map(id=>[boss(id).x,boss(id).y].join('/'))).size,4);
motion.playRecord(true,'manager:cindy');
assert.equal(motion.record.index,1);
assert.equal(motion.danceLead,boss('cindy'));
const point=[boss('cindy').x,boss('cindy').y];
sync([task('cindy','waiting')]);
assert.deepEqual([boss('cindy').x,boss('cindy').y],point);
assert.equal(boss('cindy').station,'patrol');
assert.notEqual(motion.danceLead,boss('cindy'));
assert(click('antigravity'));
advance(.4);
assert.equal(motion.outings.get(boss('antigravity')).kind,'arcade');
motion.playRecord();
assert.equal(motion.record.index,2);
assert.equal(motion.record.lineup.length,2);
assert.equal(boss('antigravity').station,'outing');
assert.equal(boss('cindy').station,'patrol');
advance(2);
assert.equal(motion.danceLead,boss('deepseek'));
motion.stopRecord();advance(.3);
motion.playRecord();advance(1.6);
assert.equal(boss('codex').station,'dance','Can restart before performers are back in their corners');
advance(8);
assert.equal(motion.record,null);
assert.equal(boss('codex').station,'home');
assert.deepEqual([boss('deepseek').x,boss('deepseek').y],corners[3]);
assert.equal(JSON.stringify(book),original);

motion.reset();sync();
motion.playRecord();advance(.3);
book.desks.a=12;sync();advance(2);
for(const id of sources){
  const a=boss(id);
  assert.deepEqual([a.x,a.y],Object.values(motion.homeSpot(a,true)));
}
motion.stopRecord();advance(2);
for(const id of sources){
  const a=boss(id);
  assert.deepEqual([a.x,a.y],Object.values(motion.homeSpot(a)));
}
quiet.reset();quiet.sync(plan.leaders);quiet.tick(80);quiet.breaks(lounge);
assert.equal(quiet.record,null);
quiet.playRecord();quiet.tick(.1);
assert.equal(quiet.danceLead.p.source,'codex');
quiet.tick(5);assert.equal(quiet.danceLead.p.source,'codex');
quiet.tick(5);assert.equal(quiet.record,null);
model.online=sources.filter(s=>s==='codex');
motion.reset();sync();advance(5);
assert.equal(motion.record,null,'No automatic dance with only one supervisor');
motion.playRecord();
assert.deepEqual(motion.record.lineup,['manager:codex']);
console.log('PASS solo and group dance, leader relay, skipping records, polling, expansion, interruption, quiet mode and isolation');

// The hosts stay at their instruments, using existing people and ledger.
// A visit can turn into a paired trip but a guest is never a duplicate.
book.desks.a=4;book.leisure={cat:true,garden:true};model.online=sources;
const beforeVisit=JSON.stringify(book);
function beginVisit(invite=true){
  motion.reset();sync();
  const pair=motion.roomPair();
  assert.equal(pair.guest.p.source,'cindy');
  assert.equal(pair.host.p.source,'antigravity');
  assert(motion.startVisit(pair,invite));
  return pair
}
{
  const {guest,host}=beginVisit(false),from=guest.x;
  advance(.4);assert(guest.x<from&&guest.path.length);
  for(let i=0;i<10;i++){sync();advance(.4)}
  assert.equal(guest.station,'visiting');
  assert.equal(host.station,'home');
  assert.equal(guest.dir,-host.dir);
  assert(Math.abs(guest.y-host.y)<20);
  assert(!motion.record);
  advance(7);
  assert(!motion.visit&&!motion.outings.size);
  assert.equal(guest.station,'home');
  assert.equal(guest.x,from)
}
{
  motion.reset();sync();
  const first=motion.visitAt;
  advance(first+3);
  assert(motion.visit,'An automatic visit should start without a click');
  assert.equal(motion.visit.guest.p.source,'cindy');
  assert.equal(motion.visit.host.p.source,'antigravity');
  advance(8);
  assert.equal(motion.outings.size,2);
}
for(const [j,kind] of ['cat','ramen','feed','arcade'].entries()){
  const {host,guest}=beginVisit();
  motion.pairTrip=j;
  motion.partyAt=Infinity;
  advance(2.4);
  assert(motion.visit.age>0);
  for(let i=0;i<16;i++){sync();advance(1)}
  const left=motion.outings.get(host),right=motion.outings.get(guest);
  assert.equal(left.kind,kind);assert.equal(right.kind,kind);
  assert(left.buddy===guest&&right.buddy===host);
  assert.equal(left.start,right.start);
  assert(left.u>0&&right.u>0);
  assert(guest.x-host.x>95);
  assert.equal(host.y,guest.y);
  assert.equal(guest.dir,-host.dir);
  assert(click('cindy'));assert.equal(right.start,left.start);
  // The guest returns to the far sofa, even from the dining counter.
  advance(19);
  assert.equal(motion.outings.size,0);
  assert(!guest.path.length&&!host.path.length);
  assert.equal(guest.station,'home');assert.equal(host.station,'home')
}
for(const time of [.3,3,8,10.3,12,16,18]){
  for(const id of ['cindy','antigravity']){
    const {guest,host}=beginVisit();
    advance(time);
    const active=boss(id),peer=active===guest?host:guest;
    const from=[active.x,active.y],trip=motion.outings.get(peer);
    sync([task(id,'waiting')]);
    assert.deepEqual([active.x,active.y],from);
    assert.equal(active.station,'patrol');
    assert(!motion.visit);
    if(trip){
      assert(motion.outings.get(peer)===trip&&!trip.buddy);
    }else assert.equal(peer.station,'home');
    advance(8);assert.equal(active.y,713);
  }
}
{
  const {guest,host}=beginVisit();
  advance(1);
  book.desks.a=12;sync();advance(2);
  assert(Math.abs(guest.x-host.x)<158&&guest.dir===-host.dir);
  motion.playRecord();advance(2);
  assert(!motion.visit&&guest.station==='dance'&&host.station==='dance');
  book.desks.a=4;
}
{
  const {guest,host}=beginVisit();
  advance(2);assert(click('antigravity'));assert(!motion.visit);
  assert.equal(guest.station,'home');assert.equal(host.station,'outing');
  assert(click('cindy'));assert.equal(motion.outings.size,2);
}
{
  const {host,guest}=beginVisit();
  lounge.visit={kind:'cat'};
  advance(11);
  assert.equal(motion.outings.get(guest).kind,'ramen');
  assert.equal(lounge.visit.kind,'cat');
  assert.equal(motion.outings.get(host).kind,'ramen');
  lounge.visit=null;
}
motion.reset();sync();
quiet.reset();quiet.sync(plan.leaders);quiet.tick(100);quiet.breaks(lounge);
assert(!quiet.visit&&!quiet.outings.size);
model.online=['cindy'];
motion.reset();sync();advance(65);
assert(!motion.visit&&!motion.roomPair());
assert.equal(JSON.stringify(book),beforeVisit);
console.log('PASS automatic and manual visits, two-person travel to four amenities, polling, recall, quiet mode and existing guests');
