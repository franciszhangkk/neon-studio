'use strict';
const assert=require('node:assert/strict');
const FreePlan=require('../Web/freePlan');
const RoomPlan=require('../Web/roomPlan');
const BreakPlan=require('../Web/breakPlan');

const rooms=Object.keys(RoomPlan.defaults);
const fixtures={1:1,2:1,3:1};
const full={...fixtures};
for(let id=4;id<=11;id++)full[id]=id-3;
const make=(room,positions={},items=fixtures)=>FreePlan.make(room,RoomPlan.defaults[room],positions,items);
const near=(a,b)=>assert(FreePlan.distance(a,b)<1e-6,'Expected '+a+' near '+b);

function route(nav,entry,spot,id){
  const edge=nav.edge(spot,id);
  const via=nav.shortest(entry,edge);
  assert(via?.length,'Missing approach to '+id);
  let from=entry;
  for(const to of via){
    assert(nav.open(to)&&nav.clear(from,to),'Unclear segment to '+id);
    from=to
  }
  near(from,edge)
}
function usable(plan){
  assert.deepEqual(plan.errors,[],plan.room+' '+JSON.stringify(plan.errors));
  assert(plan.nav.open(plan.entry));
  for(const [id,seats] of Object.entries(plan.seats)){
    if(seats.length===2)assert(FreePlan.distance(...seats)>40,'Guests overlap at '+id);
    for(const seat of seats){
      assert([1,-1].includes(seat[2]));
      assert(FreePlan.distance(seat,plan.points[id])<110,'Detached seat at '+id);
      route(plan.nav,plan.entry,seat,id)
    }
  }
}

{
  let count=0;
  for(const room of rooms){
    const home=FreePlan.home(room,RoomPlan.defaults[room],full,{});
    assert.equal(Object.keys(home).length,11);
    usable(make(room,{},full));
    // Rotate one object in place with every other item still installed.
    // Putting the whole room on its side would miss individual collisions.
    for(const [id,anchor] of Object.entries(home)){
      for(let turn=0;turn<4;turn++){
        const positions={[id]:[...anchor,turn]};
        const plan=make(room,positions,full);
        usable(plan);
        assert.deepEqual(plan.points[id],anchor);
        assert.equal(plan.turns[id],turn);
        assert.deepEqual(positions[id],[...anchor,turn]);
        if(FreePlan.small(id)){
          assert.deepEqual(plan.locations[full[id.slice(1)]-1],anchor);
          const onWall=anchor[1]<112;
          assert.equal(plan.rects.some(r=>r.id===id),!onWall);
          assert.equal(plan.nav.walls.some(r=>r.id===id),!onWall)
        }
        count++
      }
    }
  }
  assert.equal(count,176);
  console.log('PASS all 44 indoor fixtures and ornaments at four angles, including original wall shelves')
}

{
  for(const room of rooms){
    const base=make(room,{},{});usable(base);
    assert(!Object.keys(base.points).some(FreePlan.small));
    if(room==='games')assert(!base.points.arcade);
    const order=RoomPlan.defaults[room];
    const positions=Object.fromEntries(order.map((id,i)=>[id,[125+i*250,221]]));
    const legacy=make(room,positions);
    usable(legacy);
    const turned=[0,1,2,3].map(turn=>{
      const draft=Object.fromEntries(order.map(id=>[id,[...positions[id],turn]]));
      const book={decor:{positions:{[room]:draft}}};
      const plan=FreePlan.build(FreePlan.read(book,room,fixtures));
      usable(plan);
      assert.deepEqual(plan.points,positions);
      return plan
    });
    assert.deepEqual(legacy.rects,turned[0].rects);
    assert.deepEqual(legacy.seats,turned[0].seats);
    for(const id of order){
      const widths=turned.map(p=>{
        const r=p.rects.find(r=>r.id===id);
        return r.r-r.l
      });
      assert.notEqual(widths[0],widths[1],id+' has no side footprint');
      assert.equal(widths[0],widths[2]);
      assert.equal(widths[1],widths[3]);
      for(const turn of [0,1]){
        const a=turned[turn].seats[id][0],b=turned[turn+2].seats[id][0];
        assert.equal(a[2],-b[2]);
        assert.equal(a[0]+b[0],2*positions[id][0])
      }
    }
  }
  console.log('PASS sparse rooms, legacy coordinates, lateral footprints and mirrored employee positions')
}

{
  const masks=['rug','tree','sofa'];
  const plans=[0,1,2,3].map(turn=>make('cat',{sofa:[130,220,turn],tree:[608,225,turn],rug:[378,228,turn]}));
  for(const p of plans){
    usable(p);
    for(const [index,key] of masks.entries()){
      const at=index*8;
      const arrived=RoomPlan.catPose(p,3,at+4);
      assert.equal(arrived.to,key);
      near([arrived.x,arrived.y],RoomPlan.catSpot(p,key));
      const walking=RoomPlan.catPose(p,3,at+1.2);
      assert(walking.leg&&p.pets.open(walking.foot),'No clear cat walk to '+key);
      const corners=walking.leg.points;
      for(let i=1;i<corners.length;i++)assert(p.pets.clear(corners[i-1],corners[i]))
    }
    route(p.pets,p.entry,RoomPlan.catSpot(p,'basket'),'sofa');
    assert.equal(RoomPlan.catPose(p,0,12).to,'rug')
  }
  for(const id of ['tree','sofa','basket']){
    const spots=plans.map(p=>RoomPlan.catSpot(p,id));
    assert.equal(new Set(spots.map(p=>p.join())).size,4,id+' stayed at an old anchor')
  }
  console.log('PASS redirected kitten walks, perch and cushion landings, basket rotation and locked perches')
}

{
  const layout=turn=>make('spa',{bath:[125,212,turn],tea:[297,212,turn]});
  assert(layout(0).errors.some(e=>e.id==='tea'&&e.other==='bath'));
  usable(layout(1));
  for(const value of [[125,212,-1],[125,212,4],[125,212,1.5],[125,212,'1'],[125,212,2,0],[-4,212,1]]){
    assert(make('cat',{sofa:value}).errors.some(e=>e.id==='sofa'))
  }
  assert(make('games',{p6:[501,108,1]},full).errors.length,'Moved to an unassigned shelf');
  const floor=make('games',{p6:[350,290,1]},full);
  usable(floor);
  assert(floor.nav.walls.some(w=>w.id==='p6'));
  const stale={decor:{positions:{games:{arcade:[120,220,1],p4:[300,255,2],screen:[375,212,1]}}}};
  assert.deepEqual(FreePlan.read(stale,'games',{}).positions,{screen:[375,212,1]});
  console.log('PASS blocked front, clear side, malformed rotations, shelf-to-floor collision and ownership filtering')
}

{
  // A turn in place changes the approach even when the XY anchor stays put.
  const planner=new BreakPlan(()=>0),people=['one','two'].map(id=>({id}));
  const book={leisure:{cat:true},parcels:people.map(({id})=>({id,read:true})),
    decor:{auto:false,layout:{cat:fixtures},positions:{}}};
  planner.sync(book,people);
  assert(planner.invite('one','cat','two'));planner.tick(5);
  const group=planner.at('cat');
  assert(planner.change(group,'read'));planner.tick(2);
  const before=planner.plans.cat;
  book.decor.positions.cat={sofa:[...before.points.sofa,2]};
  planner.sync(book,people);
  assert.equal(group.relocation?.layout,before);
  assert(planner.catMove);
  assert.equal(planner.plans.cat.turns.sofa,2);
  planner.tick(.5);planner.sync(book,people);
  assert.equal(group.relocation.age,.5);
  planner.tick(3);
  assert(!group.relocation&&!planner.catMove);
  assert.deepEqual(group.actions,['read','yarn']);
  console.log('PASS turning in place reroutes a reading employee and cat once, preserving the activity through polls')
}
