const assert=require('node:assert/strict');
const OfficeMotion=require('../Web/motion.js');
const {FloorPlan}=require('../Web/floor.js');
const employee=(id,roomIndex=0,studio='A',parent='')=>({
  id,key:id+'/1',roomIndex,studio,parent,state:'working'
});
const boss=(i,rooms)=>({
  id:'manager:'+i,key:'manager:'+i,manager:true,providerIndex:i,
  routeRooms:rooms,roomIndex:rooms[0],state:'working'
});
const main=employee('lead');
const helper=i=>employee('helper'+i,0,'A','lead');
const team=[main,helper(1),helper(2),helper(3),helper(4)];
const done={...main,state:'done',unread:true};
const m=new OfficeMotion();
const poses=new Set(),effects=new Set();
function step(seconds,watch=()=>{},columns=[]){
  const width=418*Math.max(4,...columns.map(i=>i+1));
  for(let n=0;n<seconds*40;n++){
    m.tick(.025);
    const occupied=new Set();
    for(const a of m.people.values()){
      assert(Number.isFinite(a.x*a.y*a.cycle));
      assert(a.x>=0&&a.x<=width&&a.y>=474&&a.y<=941+636);
      if(!a.released){
        const seat=a.roomIndex+':'+a.slot;
        assert(!a.p.manager&&a.roomIndex>=0&&a.slot>=0&&a.slot<4);
        assert(!occupied.has(seat),'double-booked '+seat);
        occupied.add(seat);
      }
      if(a.meetingIndex>=0){
        const seat='meeting:'+a.meetingIndex+':'+a.meetingSeat;
        assert(!a.p.manager&&a.slot===-1&&a.released&&a.meetingSeat>=0&&a.meetingSeat<8);
        assert(!occupied.has(seat),'double-booked '+seat);
        occupied.add(seat);
      }
      if(a.sharedIndex>=0){
        const seat='shared:'+a.sharedIndex+':'+a.sharedSeat;
        assert(!a.p.manager&&a.slot===-1&&a.released&&a.sharedSeat>=0&&a.sharedSeat<4);
        assert(!occupied.has(seat),'double-booked '+seat);
        occupied.add(seat);
      }
      assert((!a.released)+(a.meetingIndex>=0)+(a.sharedIndex>=0)<=1,'duplicate booking');
      if(a.y<708.99||a.y>996.01){
        const lower=a.y>996,x=a.x%418,y=a.y-(lower?941:0);
        const desk=Math.abs(x-209)<.01||x>=118.99&&x<=299.01&&[474,625].some(h=>Math.abs(y-h)<.01);
        const lane=Math.min(Math.abs(x-43),Math.abs(x-375))<.01;
        const seating=[285,402,519,636].some(h=>Math.abs(y-h)<.01)&&
          ((x>=42.99&&x<=87.01)||(x>=330.99&&x<=375.01));
        assert(desk||lower&&(lane||seating),'crossed a desk or table');
      }else if(a.y>709.01&&a.y<995.99){
        const lift=a.x>=144.99&&a.x<278.01&&(Math.abs(a.y-894)<.01||Math.abs(a.x-145)<.01);
        assert(a.p.manager&&a.y<=713.01||lift||Math.abs(a.x-278)<.01,'left the connector');
      }
      poses.add(a.pose);
      if(a.fx)effects.add(a.fx.fx);
      watch(a);
    }
  }
}
// A request can arrive before first paint, in the elevator, or while changing rooms.
for(const [source,waitingKind] of [['cindy','approval'],['codex','input'],['cindy','input'],['antigravity',undefined]])
for(const arrival of [null,0,.43,2.3]){
  const office=new OfficeMotion();
  const row={...main,source,deskSlot:1};
  const pending={...row,state:'waiting',waitingKind};
  if(arrival!==null){office.sync([row]);office.tick(arrival)}
  office.sync([pending]);
  const actor=office.people.get(row.id);
  function raised(station){
    assert(actor.visible&&!actor.inside&&actor.doorStep==null);
    assert.equal(actor.station,station);
    assert.equal(actor.pose,'wait');
    assert.equal(actor.path.length,0);
    assert.deepEqual({x:actor.x,y:actor.y,dir:actor.dir},office.destinationSeat(actor));
  }
  raised('desk');
  office.sync([{...pending,meetingIndex:0,meetingSeat:1}]);
  raised('meeting');
  const shared={...row,sharedIndex:2,sharedSeat:3};
  office.sync([shared]);office.tick(.5);
  office.sync([{...pending,sharedIndex:2,sharedSeat:3}]);
  raised('shared');
  office.sync([shared]);office.tick(12);
  assert.equal(actor.pose,'sit');
  assert.equal(actor.station,'shared');
}
// Three simultaneous projects, including multiple rows per room and overflow.
const second=employee('second',1,'B'),third=employee('third',2,'C');
const staff=[...team,second,third];
m.sync(staff);
step(.2);assert(m.lift>0&&m.lift<1);
step(17);
assert.equal(m.people.size,6);
assert(!m.people.has('helper4'));
for(const a of m.people.values()){
  assert.equal(a.pose,'sit');
  assert.deepEqual([a.x,a.y],[418*a.p.roomIndex+[119,299][a.slot%2],a.slot<2?474:625]);
}
const changed=staff.map(p=>p.id==='helper1'?{...p,state:'done'}:p);
m.sync(changed);step(13);
assert(!m.people.has('helper1'));
assert.equal(m.people.get('helper4').slot,1);
assert.equal(m.people.get('helper4').pose,'sit');
assert(effects.has('pass'));
// Losing a project room retires the actor without dropping the unread result.
const replacement=employee('replacement',0,'D');
const displacedResult={...done,roomIndex:-1};
m.sync([displacedResult,replacement,second,third]);
assert.equal(m.people.get('replacement').slot,0);
assert.equal(m.people.get('lead').station,'exit');
for(let n=0;n<16;n++){
  step(1);
  m.sync([displacedResult,replacement,second,third]);
}
assert.equal(m.people.get('replacement').station,'desk');
assert(!m.people.has('lead'));
assert(displacedResult.unread);
for(const pose of ['walk','walkUp','walkDown','settle','hold','deliver','sit'])assert(poses.has(pose),pose);

// Three independent supervisors share the corridor; none of them reserves a seat.
m.reset();
const bosses=[boss(0,[0,1]),boss(1,[0]),boss(2,[0])];
m.sync([...team,...bosses]);
step(3);
for(let i=0;i<3;i++){
  const a=m.people.get('manager:'+i);
  assert.equal(a.station,'patrol');assert.equal(a.slot,-1);
  assert.deepEqual([a.x,a.y],[[59,159,259,359][i],713]);
}
step(8);
assert(m.people.get('manager:0').x>418);
m.sync([...team,boss(0,[2]),boss(1,[0])]);
step(14);
assert(m.people.get('manager:0').x>836);
assert(!m.people.has('manager:2'));
assert.equal([...m.people.values()].filter(a=>a.station==='desk').length,4);
assert(!m.people.has('helper4'));

// Give the three managers different starting points on a shared, expanded floor.
m.reset();m.sync([0,1,2].map(i=>boss(i,[0,1,2,3,4])),-1,true);
step(.2);
assert.deepEqual([...m.people.values()].map(a=>a.destination),[0,1,2]);

// Out-of-phase short patrols must never cover each other's labels.
m.reset();m.sync([0,1,2].map(i=>boss(i,[0])));
step(20,a=>{
  for(const other of m.people.values()){
    if(other!==a)assert(Math.abs(other.x-a.x)>=95);
  }
});

// Parallel completions stay in their exact seats. An old timeout of zero
// must not remove them, even as the input list gets reordered.
m.reset();
const simultaneous=[main,second,third,{...replacement,roomIndex:3}];
const results=simultaneous.map(p=>({...p,state:'done',unread:true}));
m.sync(simultaneous,8,true);step(.1);
const anchors=new Map([...m.people].map(([id,a])=>[id,[a.x,a.y,a.slot]]));
m.sync([...results].reverse(),0);
step(16);
assert.equal(m.people.size,4);
for(const a of m.people.values()){
  assert.deepEqual([a.x,a.y,a.slot],anchors.get(a.p.id));
  assert.deepEqual([a.station,a.pose,a.path.length],['desk','sit',0]);
  assert(a.p.unread&&!a.released);
}
assert(!effects.has('deposit'));

// No detour or teleport when the task finishes before the lift opens.
m.reset();m.sync([main]);step(.1);
const employeeRef=m.people.get('lead');
const path=employeeRef.path,elapsed=employeeRef.elapsed;
m.sync([done],0);
assert.equal(employeeRef.path,path);
assert.equal(employeeRef.elapsed,elapsed);
step(10,a=>assert(!a.pose.startsWith('deliver')));
assert.deepEqual([employeeRef.station,employeeRef.pose,employeeRef.x,employeeRef.y],['desk','sit',119,474]);
// A follow-up changes the key, not the position or the actor.
m.sync([{...main,key:'lead/2'}]);
assert.equal(m.people.get('lead'),employeeRef);
assert.deepEqual([employeeRef.key,employeeRef.path.length,employeeRef.x,employeeRef.y],['lead/2',0,119,474]);
m.sync([{...done,key:'lead/2'}],1);step(8);
assert.equal(employeeRef.station,'desk');
m.sync([{...done,key:'lead/2',unread:false}]);
assert.equal(employeeRef.station,'exit');
step(12);
assert.equal(m.people.size,0);

// Waiting, interrupted, room eviction, and reduced animation.
m.reset();m.sync([main,{...helper(1),state:'activity'}],8,true);step(.1);
assert.equal(m.people.size,1,'weak activity signal reserved a seat');
m.sync([{...main,state:'waiting'}],8,true);step(.1);
assert.equal(m.people.get('lead').pose,'wait');
m.sync([{...main,state:'aborted'}],8,true);step(.1);
assert.equal(m.people.size,0);
m.sync([{...main,roomIndex:-1}],8,true);step(.1);
assert.equal(m.people.size,0);
m.sync([main,boss(0,[0])],8,true);step(.1);
m.sync([done],-1,true);step(.1);
assert.deepEqual([m.people.get('lead').station,m.people.get('lead').pose],['desk','sit']);
m.sync([{...done,unread:false}],8,true);step(.1);
assert.equal(m.people.size,0);
const quiet=new OfficeMotion(true);
quiet.sync([main]);quiet.tick(.1);
const seated=quiet.people.get('lead');
quiet.sync([done],0);quiet.tick(500);
assert.equal(quiet.people.get('lead'),seated);
assert.deepEqual([seated.station,seated.pose,seated.path.length],['desk','sit',0]);
quiet.sync([{...done,unread:false}]);quiet.tick(.1);
assert.equal(quiet.people.size,0);

// Each project keeps its workstations while multiple teams meet down the
// corridor. The first table holds a full eight, more than a studio can seat.
const meeting=(p,meetingIndex,meetingSeat)=>({...p,meetingIndex,meetingSeat});
const table=[main,...Array.from({length:7},(_,i)=>helper(i+1))].map((p,i)=>meeting(p,4,i));
const otherTable=[second,employee('other',1,'B','second')].map((p,i)=>meeting(p,5,i));
const solo=Array.from({length:4},(_,i)=>employee('solo'+i));
const meetingStep=(seconds,watch)=>step(seconds,watch,[4,5]);
m.reset();m.sync([main],8,true);step(.1);
const lead=m.people.get('lead');
m.sync([...solo,...table,...otherTable],8,true);
assert.equal(m.people.get('solo0').slot,0);
assert(lead.released);
meetingStep(.1);
assert.equal(m.people.get('lead'),lead);
assert.equal(m.people.size,14);
for(const p of [...table,...otherTable]){
  const a=m.people.get(p.id),seat=m.meetingSeat(p.meetingIndex,p.meetingSeat);
  assert.deepEqual([a.x,a.y,a.dir],[seat.x,seat.y,seat.dir]);
  assert.deepEqual([a.roomIndex,a.station,a.pose],[p.roomIndex,'meeting','sit']);
}
const waiting=table.map((p,i)=>i===1?{...p,state:'waiting'}:p);
m.sync([...waiting,...solo,...otherTable]);
const assistant=m.people.get('helper1');
assert.equal(assistant.pose,'wait');
assert.equal(assistant.path.length,0);
m.sync([...table,...solo,...otherTable]);
assert.equal(assistant.pose,'sit');
// Re-order a pair of assigned seats. Both are released before either is booked.
m.sync([...table.map((p,i)=>meeting(p,4,i===2?3:i===3?2:i)),...solo,...otherTable],8,true);
meetingStep(.1);
assert.equal(m.people.get('helper2').meetingSeat,3);
assert.equal(m.people.get('helper3').meetingSeat,2);

// An assistant returns a result across a live table. The last participant
// later returns to an ordinary desk even when the old room is reused.
const finished=i=>({...helper(i),state:'done',meetingIndex:-1,meetingSeat:-1});
m.reset();m.sync(table.slice(0,3),8,true);meetingStep(.1);
m.sync([finished(1),table[2],table[0]]);
let passed=false;
meetingStep(2,a=>{
  if(a.fx?.fx==='pass'){
    passed=true;
    assert.deepEqual([a.fx.toX,a.fx.toY],[4*418+87,941+402-43]);
  }
});
assert(passed);
const reused=otherTable.map(p=>({...p,meetingIndex:4}));
const displaced=[finished(2),main,...reused];
m.sync(displaced);
assert.equal(m.people.get('lead').slot,0);
assert.equal(m.people.get('helper2').station,'transfer');
passed=false;
for(let i=0;i<34;i++){
  meetingStep(1,a=>{
    if(a.fx?.fx==='pass'){
      passed=true;
      assert.deepEqual([a.fx.toX,a.fx.toY],[119,431]);
      assert.equal(m.people.get('lead').station,'desk');
    }
  });
  m.sync(displaced);
}
assert(passed);
assert.equal(m.people.get('lead').pose,'sit');
assert(!m.people.has('helper2'));
assert.equal(m.people.get('other').station,'meeting');

// A meeting may begin in the lift. Completion, follow-up and acknowledgement
// must all use the same seat while the room remains reserved.
m.reset();m.sync([main]);step(.12);
const original=m.people.get('lead');
const entering=original.path[0];
m.sync(table.slice(0,2));
assert.equal(original.path[0],entering);
meetingStep(21);
assert.equal(original.station,'meeting');
const atTable=meeting(done,4,0);
m.sync([atTable,finished(1)],0);
passed=false;
meetingStep(26,a=>{
  if(a.fx?.fx==='pass')passed=true;
  if(a===original)assert.deepEqual([a.x,a.y,a.station,a.pose],[4*418+87,941+402,'meeting','sit']);
});
assert(passed);
const follow=[{...table[0],key:'lead/2'},table[1]];
m.sync(follow);
assert.equal(m.people.get('lead'),original);
assert.deepEqual([original.x,original.y,original.key,original.path.length],[4*418+87,941+402,'lead/2',0]);
meetingStep(21);
assert.equal(original.station,'meeting');
assert.equal(original.pose,'sit');
m.sync([{...atTable,key:'lead/2'}],-1,true);meetingStep(.1);
assert.equal(original.pose,'sit');
assert.equal(original.station,'meeting');
m.sync([{...atTable,key:'lead/2',unread:false}],-1,true);meetingStep(.1);
assert(!m.people.has('lead'));

// Restore at an available seat without replaying entry. Invalid rooms, read
// results, failed tasks and finished assistants do not take a chair.
m.reset();
m.sync([atTable,finished(1),{...second,state:'done',unread:true},
  {...third,state:'done',unread:false},{...replacement,state:'failed',unread:true},
  {...employee('lost',-1),state:'done',unread:true}]);
assert.equal(m.people.size,2);
assert.equal(m.people.get('lead').station,'meeting');
assert.deepEqual([m.people.get('second').station,m.people.get('second').x],['desk',537]);
meetingStep(2,a=>assert(a.visible&&!a.inside&&!a.path.length));
assert.equal(m.lift,0);

// A crowded project keeps active work ahead of unread results, independent
// of record order. Restoring another result must not displace a seated one.
const parcels=solo.map(p=>({...p,state:'done',unread:true}));
m.reset();m.sync(parcels);
assert.equal(m.people.size,4);
m.sync([done,...parcels]);
assert(!m.people.has('lead'));
m.sync([...parcels,main]);
assert.equal(m.people.get('lead').slot,3);
assert(m.people.get('solo3').retiring);
step(14);
assert.equal(m.people.size,4);
assert.equal(m.people.get('lead').station,'desk');
m.sync([...parcels,{...main,state:'waiting'}]);
assert.equal(m.people.get('lead').pose,'wait');
m.sync(parcels,-1,true);step(.1);
assert.equal(m.people.size,4);
assert.deepEqual([m.people.get('solo3').station,m.people.get('solo3').slot],['desk',3]);
m.reset();m.sync([...parcels,...solo.map(p=>({...p,id:'live'+p.id}))],0,true);step(.1);
assert.equal(m.people.size,4);
for(const a of m.people.values())assert.equal(a.p.state,'working');

// A quick entrance should not delay the next animated arrival.
m.reset();m.sync([main],-1,true);step(.1);
m.sync([done],-1,true);step(.1);
const incumbent=m.people.get('lead');
assert.deepEqual([incumbent.station,incumbent.pose],['desk','sit']);
m.sync([{...main,key:'lead/2'},second]);
assert.equal(incumbent.path.length,0);
assert(m.people.get('second').path[0].gate);
step(15);
assert.equal(m.people.get('lead'),incumbent);
assert.equal(incumbent.station,'desk');

// A meeting directly below a supervisor never draws them off the upper hall.
m.reset();m.sync([...table,boss(0,[4]),boss(1,[4]),boss(2,[4])],-1,true);
meetingStep(.1,a=>{
  if(a.p.manager){
    assert.equal(a.y,713);
    assert(a.released);
    assert.equal(a.station,'patrol');
  }
});

// Close a meeting while the departing helper is still turning. Even when
// that helper vanishes from the feed, the pending pass follows the lead.
m.reset();m.sync(table.slice(0,3),-1,true);meetingStep(.1);
m.sync([finished(1),table[0],table[2]]);
meetingStep(.1);
m.sync([main]);
passed=false;
meetingStep(30,a=>{
  if(a.fx?.fx==='pass'){
    passed=true;
    assert.deepEqual([a.fx.toX,a.fx.toY],[119,431]);
  }
});
assert(passed);

// Cancelling an in-flight meeting passes through the entrance of the
// physical room, even before the employee has settled into the chair.
m.reset();m.sync([main],8,true);step(.1);
m.sync(table.slice(0,2));
const inTransit=m.people.get('lead');
for(let i=0;i<120&&!(inTransit.x>4*418&&inTransit.y>1170);i++)meetingStep(.2);
assert(inTransit.x>4*418&&inTransit.y>1170);
m.sync([main]);
meetingStep(20);
assert.equal(inTransit.station,'desk');
assert.deepEqual([inTransit.x,inTransit.y],[119,474]);

const desk=(p,roomIndex,deskSlot)=>({...p,roomIndex,deskSlot,sharedIndex:-1,meetingIndex:-1});
const shared=(p,sharedIndex,sharedSeat)=>({...p,sharedIndex,sharedSeat,deskSlot:-1,meetingIndex:-1});
const point=a=>[a.x,a.y];
const pathPoints=a=>a.path.filter(s=>s.length).map(point);

// One column can hold a private desk and a shared desk with the same local
// position. They stay independent when both pairs swap at the same time.
const upperA=desk(main,2,1),upperB=desk(helper(1),2,2);
const lowerA=shared(second,2,1),lowerB=shared(third,2,2);
m.reset();m.sync([upperA,upperB,lowerA,lowerB,boss(1,[2])],-1,true);step(.1);
const upstairs=m.people.get('lead'),downstairs=m.people.get('second');
assert.deepEqual(point(upstairs),[1135,474]);
assert.deepEqual(point(downstairs),[1135,1415]);
assert.deepEqual([downstairs.station,downstairs.slot,downstairs.released],['shared',-1,true]);
const swapped=[shared(third,2,1),desk(main,2,2),desk(helper(1),2,1),shared(second,2,2)];
m.sync(swapped);
assert.deepEqual(pathPoints(downstairs),[[1045,1415],[1045,1566],[955,1566]]);
assert.deepEqual(pathPoints(upstairs),[[1045,474],[1045,625],[955,625]]);
step(5);
assert.deepEqual(point(upstairs),[955,625]);
assert.deepEqual(point(downstairs),[955,1566]);
assert.equal(downstairs.sharedSeat,2);
assert.equal(upstairs.slot,2);
m.sync([{...swapped[3],state:'waiting',roomIndex:3}]);
assert.equal(downstairs.pose,'wait');
assert.equal(downstairs.path.length,0,'upper expansion moved an unrelated shared chair');
const held={...swapped[3],state:'done',unread:true};
m.sync([held]);step(14);
assert.deepEqual([downstairs.station,downstairs.pose,...point(downstairs)],['shared','sit',955,1566]);
m.sync([{...swapped[3],key:'second/2'}]);
assert.equal(m.people.get('second'),downstairs);
assert.equal(downstairs.path.length,0);
m.sync([shared(third,2,2),{...held,key:'second/2',unread:false}]);
assert.equal(downstairs.sharedSeat,-1);
assert.equal(m.people.get('third').sharedSeat,2);
step(15);
assert(!m.people.has('second'));
assert.equal(m.people.get('third').station,'shared');

// A lower booking is valid on its own. An explicitly unassigned desk is
// not a request for an automatic chair in the project.
m.reset();m.sync([shared({...main,roomIndex:-1},2,3),desk(second,1,-1),
  shared(third,2,4),meeting(helper(1),1,8)],-1,true);step(.1);
assert.deepEqual([...m.people.keys()],['lead']);
assert.deepEqual(point(m.people.get('lead')),[1135,1566]);
m.sync([meeting(main,0,0)],-1,true);step(.1);
assert.deepEqual(point(m.people.get('lead')),[87,1343]);
assert.equal(m.people.get('lead').sharedIndex,-1);

// The room at x=0 is a project above and a table below. A person leaves
// through the middle aisle, passes the elevator and enters from the north.
m.reset();m.sync([desk(main,0,0)],-1,true);step(.1);
const crossing=m.people.get('lead');
m.sync([meeting(main,0,0),meeting(helper(1),0,1),boss(0,[0])]);
assert.deepEqual(pathPoints(crossing),[[209,474],[209,709],[278,709],[278,996],
  [43,996],[43,1343],[87,1343]]);
step(14,a=>{if(a.p.manager)assert.equal(a.y,713)});
assert.equal(crossing.station,'meeting');
// A transfer changes target while in progress. The completed assistant
// has disappeared from the feed when the lead moves to a shared desk.
m.sync([desk(main,0,3),finished(1)]);
const runner=m.people.get('helper1');
assert.equal(runner.station,'transfer');
step(3.1);
assert(runner.y>996&&runner.y<1343);
m.sync([shared(main,2,3)]);
let passes=0;
for(let i=0;i<26;i++){
  step(1,a=>{
    if(a.fx?.fx==='pass'){
      passes++;
      assert.deepEqual([a.fx.toX,a.fx.toY],[1135,1566-43]);
      assert.equal(crossing.station,'shared');
    }
  });
  m.sync([shared(main,2,3)]);
}
assert(passes>0&&passes<=27,'handoff repeated or was lost');
assert(!m.people.has('helper1'));
assert.equal(crossing.sharedSeat,3);

// Buy another block of desks precisely while the fifth worker is walking
// down the shared aisle. The next project also moves one column over.
const plan=new FloorPlan(),model={book:{desks:{A:4}}};
const workers=[...solo,main,second].map(p=>({...p,source:'codex',turn:'1'}));
function updateFloor(){
  const people=workers.map(p=>({...p}));
  const floor=plan.compose(model,people);
  m.sync([...people,...floor.managers]);
}
m.reset();updateFloor();
const fifth=m.people.get('lead'),neighbor=m.people.get('second');
assert.deepEqual([fifth.sharedIndex,fifth.sharedSeat],[2,0]);
assert.equal(neighbor.roomIndex,1);
for(let n=0;n<100&&fifth.y<1120;n++)step(.2);
assert(fifth.y>1119&&fifth.y<1415&&fifth.x===1045);
const atPurchase=point(fifth);
model.book.desks.A=8;
updateFloor();
assert.equal(m.people.get('lead'),fifth);
assert.equal(m.people.get('second'),neighbor);
assert.deepEqual(point(fifth),atPurchase);
assert.deepEqual([fifth.sharedIndex,fifth.sharedSeat,fifth.slot,fifth.roomIndex],[-1,-1,0,1]);
assert.deepEqual(pathPoints(fifth),[[1045,996],[278,996],[278,709],[627,709],[627,474],[537,474]]);
for(let i=0;i<20;i++){
  step(1);
  updateFloor();
}
assert.deepEqual([fifth.station,...point(fifth)],['desk',537,474]);
assert.deepEqual([neighbor.station,...point(neighbor)],['desk',955,474]);
assert.equal(m.people.size,workers.length+1);

// Redirect in the middle of the connector, without walking to the wrong
// end first. A quick-mode close releases every kind of reservation.
m.sync([shared(main,3,0)]);
for(let i=0;i<65&&fifth.y<818;i++)step(.15);
assert(fifth.y>=818&&fifth.y<996&&fifth.x===278);
m.sync([desk(main,1,1)]);
assert.deepEqual(pathPoints(fifth)[0],[278,709]);
step(8);
assert.deepEqual(point(fifth),[717,474]);
m.sync([desk(main,1,1),shared(second,2,2),meeting(third,1,7)],-1,true);step(.1);
assert.equal(m.people.get('third').station,'meeting');
m.sync([],-1,true);step(.1);
assert.equal(m.people.size,0);

// Departing through the lift and immediately returning must never create
// a diagonal shortcut through the door, including for the supervisor.
m.reset();m.sync([main,boss(0,[0])],-1,true);step(.1);
m.sync([]);
for(let i=0;i<100&&!(m.people.get('manager:0')?.x<265&&m.people.get('manager:0')?.y===894);i++)step(.05);
const returning=m.people.get('manager:0');
assert(returning&&returning.retiring);
m.sync([boss(0,[0])]);step(1);
m.sync([]);step(9);
assert.equal(m.people.size,0);
console.log('PASS G3 fixed desks, patrol, two floors, shared seats, live expansion, 8-seat meetings, handoffs, delivery, follow-up and fast mode');
