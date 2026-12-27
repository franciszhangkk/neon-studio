'use strict';
const assert=require('node:assert/strict');
const {FloorPlan}=require('../Web/floor');
const OfficeMotion=require('../Web/motion');

function employee(studio,id,source='codex',parent=''){
  id=(source==='codex'?'':source+':')+studio+'-'+id;
  return {studio,id,parent,source,state:'working',turn:'1',key:id+'/1'}
}
function workers(studio,n){
  return Array.from({length:n},(_,i)=>({
    ...employee(studio,i,['codex','cindy','antigravity'][i%3]),
    state:i%7===6?'waiting':'working'
  }))
}
function discussion(studio,id,n,source){
  const lead=employee(studio,id,source);
  return [lead,...Array.from({length:n-1},(_,i)=>employee(studio,id+'-'+i,source,lead.id))]
}
const done=p=>({...p,state:'done',unread:!p.parent});
const active=p=>p.state==='working'||p.state==='waiting';
const sorted=ids=>[...ids].sort();

// Independently translate plans into physical feet. A column number alone
// cannot distinguish upstairs desks from the facilities below the corridor.
function destination(p){
  if(p.meetingIndex>=0){
    const n=p.meetingSeat;
    return ['meeting',418*p.meetingIndex+(n%2?331:87),941+[402,285,519,636][n>>1]]
  }
  const shared=p.sharedIndex>=0,slot=shared?p.sharedSeat:p.deskSlot;
  const col=shared?p.sharedIndex:p.roomIndex;
  return [shared?'shared':'desk',418*col+(slot%2?299:119),(shared?941:0)+(slot<2?474:625)]
}

function session(book){
  const floor=new FloorPlan(),motion=new OfficeMotion();
  return roster=>{
    const data=JSON.stringify(book);
    const people=roster.map(p=>({...p}));
    const plan=floor.compose({book},people);
    assert.equal(JSON.stringify(book),data,'planning changed a purchased capacity');
    const rooms=new Map(plan.rooms.map(r=>[r.id,r]));
    const columns=new Set(),positions=new Map(),local=new Map(),members=new Set();
    assert.equal(rooms.size,plan.rooms.length);
    for(const r of plan.rooms){
      assert.equal(r.unlocked*4,book.desks?.[r.id]??4);
      assert.equal(r.selected*4,book.deskSelection?.[r.id]??r.unlocked*4);
      assert(r.span>=1&&r.span<=r.selected&&r.selected<=r.unlocked);
      assert.equal(r.span,r.capacity/4);
      for(let i=r.index;i<r.index+r.span;i++){
        assert(!columns.has(i),'overlapping studios at column '+i);columns.add(i)
      }
      assert(r.seated.length<=r.capacity);
      assert.equal(r.discussing,r.team.filter(p=>p.meetingIndex>=0).length);
      const workers=r.team.filter(p=>p.meetingIndex<0);
      assert.equal(r.seated.filter(active).length,Math.min(r.capacity,workers.length))
    }
    assert.equal(plan.zoneCount,columns.size);
    const required=plan.rooms.reduce((count,r)=>count+(r.team.length?
      Math.min(r.selected,Math.max(1,Math.ceil((r.team.length-r.discussing)/4))):0),0);
    assert.equal(plan.overflow,Math.max(0,required-4));
    assert(plan.zoneCount<=Math.max(4,required));
    if(plan.overflow)assert.equal(plan.zoneCount,required);
    assert(plan.commons.length>=4);
    for(const [i,facility] of plan.commons.entries()){
      assert.equal(facility.index,i);
      assert.equal(facility.conference,i<2||(i>=4&&i%2===0));
      assert(facility.team.length<=(facility.conference?8:4));
      assert.equal(plan.meetings.includes(facility),facility.conference&&facility.team.length>0);
      for(const p of facility.team){
        assert(!members.has(p.id),'duplicate lower-floor assignment '+p.id);
        members.add(p.id);
        assert.equal(facility.conference?p.meetingIndex:p.sharedIndex,i)
        if(facility.conference){
          assert.equal(p.parent||p.id,facility.lead.id);
          assert.equal(p.source,facility.lead.source);
          assert.equal(p.studio,facility.studio)
        }
      }
    }
    const seated=new Map();
    for(const p of people){
      const r=rooms.get(p.studio);
      const visible=active(p)||(r&&p.unread&&!p.parent&&p.state==='done');
      const assigned=[p.deskSlot,p.meetingSeat,p.sharedSeat].filter(n=>n>=0);
      assert.equal(assigned.length,visible?1:0,'seat count for '+p.id);
      if(!visible)continue;
      assert(r&&p.roomIndex>=r.index&&p.roomIndex<r.index+r.span,'wrong project column '+p.id);
      assert.equal(p.meetingIndex>=0,p.meetingSeat>=0);
      assert.equal(p.sharedIndex>=0,p.sharedSeat>=0);
      assert(p.meetingSeat<8&&p.sharedSeat<4&&p.deskSlot<4);
      if(p.deskSlot>=0){
        assert(r.seated.includes(p));
        local.set(p.id,4*(p.roomIndex-r.index)+p.deskSlot)
      }else{
        assert(members.has(p.id));
        if(p.sharedIndex>=0)assert(r.shared.includes(p)&&plan.shared.includes(p))
      }
      const [station,x,y]=destination(p),spot=x+','+y;
      assert(!seated.has(spot),p.id+' shares '+spot+' with '+seated.get(spot));
      for(const [,u,v] of positions.values()){
        assert(Math.abs(u-x)>=110||Math.abs(v-y)>=106,'seated sprites touch at '+spot)
      }
      seated.set(spot,p.id);positions.set(p.id,[station,x,y])
    }
    // Keep one motion instance across reshuffles, including simultaneous
    // release and reuse of a desk, meeting chair or lower shared seat.
    motion.sync([...people,...plan.managers],-1,true);
    motion.tick(.1);motion.tick(.1);
    assert.deepEqual(sorted(motion.people.keys()),sorted([...positions.keys(),...plan.managers.map(m=>m.id)]));
    const occupied=new Set();
    for(const [id,a] of motion.people){
      assert(a.visible&&!a.inside&&!a.retiring&&!a.path.length,'unsettled '+id);
      assert(Number.isFinite(a.x+a.y+a.cycle));
      const spot=Math.round(a.x)+','+Math.round(a.y);
      assert(!occupied.has(spot),'quick mode overlapped at '+spot);occupied.add(spot);
      if(a.p.manager){assert.equal(a.station,'patrol');continue}
      assert.equal(a.roomIndex,a.p.roomIndex,'stale studio column '+id);
      assert.deepEqual([a.station,Math.round(a.x),Math.round(a.y)],positions.get(id),id);
      assert.equal(a.pose,a.p.state==='waiting'?'wait':'sit')
    }
    return {plan,rooms,positions,local}
  }
}

// Growing the left studio shifts its neighbors without changing their
// studio-relative workstation. The lower row independently absorbs overflow.
{
  const book={desks:{},themes:{a:4,b:3,c:2},lamps:['a'],roomNames:{a:'设计',b:'设计'}},run=session(book);
  assert.equal(run([]).plan.commons.length,4);
  const a=workers('a',12),b=workers('b',9),c=workers('c',5),all=[...a,...b,...c];
  let snapshot=run(all);
  assert.notEqual(snapshot.rooms.get('a').title,snapshot.rooms.get('b').title);
  assert.equal(snapshot.plan.shared.length,14);
  assert.deepEqual(run([...all].reverse()).positions,snapshot.positions);
  for(const [id,size,overflow] of [['a',8,10],['a',12,6],['b',8,2],['b',12,1],['c',8,0]]){
    book.desks[id]=size;
    const next=run(all);
    assert.equal(next.plan.shared.length,overflow);
    for(const [worker,seat] of snapshot.local)assert.equal(next.local.get(worker),seat);
    snapshot=next
  }
  assert.deepEqual(snapshot.plan.rooms.map(r=>r.index),[0,3,6]);
  book.recent=['c','b','a'];
  const idle=run([]);
  assert.deepEqual([...idle.rooms.keys()].sort(),['b','c']);
  assert.equal(idle.rooms.get('c').span,2);
  assert.equal(idle.rooms.get('b').span,2);
  book.recent=['d','c','b'];
  const d=workers('d',6);
  const swapped=run([...d,done(a[0])]);
  assert(!swapped.rooms.has('a'));
  assert(!swapped.positions.has(a[0].id));
  assert.deepEqual(swapped.plan.rooms.map(r=>r.index),[0,2,3]);
  const back=run([...all,...d]);
  assert.equal(back.rooms.size,4);assert.equal(back.rooms.get('a').capacity,12);
  assert.equal(back.rooms.get('a').style,4);assert(back.rooms.get('a').lamp);
  assert.equal(run([]).positions.size,0)
}

// Review in place, then give live work priority. The fifth person keeps a
// shared seat until a follow-up starts, even when new workstations open.
{
  const book={desks:{}},run=session(book);
  const team=workers('a',6),first=run(team.slice(0,5));
  const held=[done(team[0]),...team.slice(1,4),done(team[4])];
  assert.deepEqual(run(held).positions,first.positions);
  const busy=[...held,team[5]],overflow=run(busy);
  assert.equal(overflow.plan.shared.length,2);
  assert.deepEqual(overflow.positions.get(team[4].id),first.positions.get(team[4].id));
  book.desks.a=8;
  assert.deepEqual(run(busy).positions,overflow.positions);
  const follow={...team[4],turn:'2',key:team[4].id+'/2'};
  assert.equal(run([...team.slice(0,4),follow,team[5]]).plan.shared.length,0)
}

// Seven occupied tables alongside 16 shared bays. Closing rooms on either
// level must not evict workers in unrelated facilities.
{
  const book={desks:{a:12,b:8}},run=session(book);
  const work=[...workers('a',36),...workers('b',28),...workers('c',24)];
  const groups=[discussion('a','one',18,'codex'),discussion('a','two',7,'codex'),
                discussion('b','three',6,'antigravity'),discussion('c','four',9,'cindy')];
  const list=[...work,...groups.flat()],full=run(list);
  assert.equal(full.positions.size,128);assert.equal(full.plan.shared.length,64);
  assert.deepEqual(full.plan.meetings.map(m=>m.index),[0,1,4,6,8,10,12]);
  assert.deepEqual(run([...list].reverse()).positions,full.positions);
  const fewer=run([...work,...groups[0]]);
  assert.equal(fewer.plan.meetings.length,3);
  for(const p of work)assert.deepEqual(fewer.positions.get(p.id),full.positions.get(p.id));
  const review=run([...work,...groups[0].map(done)]);
  assert.equal(review.plan.meetings.length,1);assert(review.plan.meetings[0].review);
  const id=groups[0][0].id;
  assert.deepEqual(review.positions.get(id),full.positions.get(id));
  assert.equal(run(work).plan.meetings.length,0);
  assert.equal(run([]).plan.commons.length,4)
}

// Vary upper and lower demand independently. Projects disappear and
// re-enter while surviving coworkers retain their studio-relative seats.
{
  const projects=['a','b','c','d','e','f','g'];
  const book={desks:{b:8,c:12,e:8,g:12}},run=session(book);
  let previous;
  for(let t=0;t<72;t++){
    const ids=Array.from({length:1+(t*5)%7},(_,i)=>projects[(t+i)%7]);
    book.recent=[ids[0],projects[(t+6)%7],projects[(t+5)%7]];
    const staff=ids.flatMap((id,j)=>{
      const n=1+((t*7+j*13)%19);
      const discussionSize=1+((t*11+j*5)%13);
      return [...workers(id,n),...discussion(id,'planning',discussionSize,'codex')]
    });
    const next=run(t%2===0?staff:staff.reverse());
    if(previous){
      for(const [id,seat] of previous.local){
        const studio=staff.find(p=>p.id===id)?.studio;
        if(next.local.has(id)&&seat<next.rooms.get(studio).capacity)
          assert.equal(next.local.get(id),seat,'reallocated '+id+' at '+t)
      }
    }
    previous=next
  }
  run([])
}

console.log('PASS 4→8→12 desks, 72 roster changes, stable seats, review and follow-up, 128 staff, 7 tables and quick motion');

// Keep four physical wings, not four project names. A selected second
// wing may temporarily fold but a paid entitlement must never be lost.
{
  const book={recent:['a','b','c','d'],desks:{a:8},deskSelection:{},credits:20};
  const run=session(book),a=workers('a',6),b=workers('b',1),c=workers('c',1),d=workers('d',1);
  const spans=s=>Object.fromEntries(s.plan.rooms.map(r=>[r.id,r.span]));
  assert.deepEqual(spans(run([])),{a:2,b:1,c:1});
  const full=run([...a,...b,...c]);
  assert.equal(full.plan.zoneCount,4);
  const waiting=d.map(p=>({...p,state:'waiting'}));
  const five=run([...a,...b,...c,...waiting]);
  assert.equal(five.plan.overflow,1);
  assert.deepEqual(spans(five),{a:2,b:1,c:1,d:1});
  const folded=run([a[0],...b,...c,...waiting]);
  assert.deepEqual(spans(folded),{a:1,b:1,c:1,d:1});
  assert.equal(folded.rooms.get('a').selected,2);
  assert.equal(folded.plan.overflow,0);
  assert.deepEqual(spans(run([a[0],...b,...c])),{a:2,b:1,c:1});
  const meeting=run([...discussion('a','guests',9,'codex'),...b,...c,...d]);
  assert.equal(meeting.plan.zoneCount,4);
  assert.equal(meeting.rooms.get('a').discussing,9);
  assert.equal(meeting.plan.meetings.length,2);
  run([...a,...b,...c]);
  book.deskSelection.a=4;
  const small=run([...a].reverse().concat(b,c));
  assert.equal(small.plan.shared.length,2);
  assert.deepEqual(spans(small),{a:1,b:1,c:1,d:1});
  for(const p of a.slice(0,4))assert.equal(small.local.get(p.id),full.local.get(p.id));
  assert.equal(book.desks.a,8);
  assert.equal(book.credits,20);
  delete book.deskSelection.a;
  assert.equal(run([...a,...b,...c]).plan.shared.length,0);
  book.recent=['d','b','c','a'];
  assert.deepEqual(spans(run([])),{a:1,b:1,c:1,d:1});
  const delivered=run([...a,...b,...c,...d.map(done)]);
  assert.equal(delivered.plan.zoneCount,4);
  assert.equal(delivered.plan.overflow,0);
  assert(!delivered.rooms.has('d'));
  assert.deepEqual(spans(run([])),{a:1,b:1,c:1,d:1});
  assert.equal(book.credits,20)
}
{
  const book={recent:['a','b','c','d'],desks:{a:24},deskSelection:{a:20}},run=session(book);
  assert.equal(run([]).plan.zoneCount,4);
  const peak=run(workers('a',23));
  assert.equal(peak.plan.overflow,1);
  assert.equal(peak.plan.shared.length,3);
  assert.equal(run([]).rooms.get('a').capacity,16);
  assert.equal(book.deskSelection.a,20);
  assert.equal(book.desks.a,24)
}
console.log('PASS physical zones, recent fallback, priority for waiting and meeting, shrink and restore, 4 → 5 → 4');
