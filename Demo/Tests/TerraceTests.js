'use strict';
const assert=require('node:assert/strict');
const FreePlan=require('../Web/freePlan');
const Deck=require('../Web/roofDeck');

const all={terrace:true,garden:true,cat:true,grill:true,scope:true};
const sets={1:1,2:1,3:1};
const stock={...sets};
for(let i=4;i<=13;i++)stock[i]=i-3;
const make=(positions={},pieces=stock,leisure=all,order=Deck.original)=>
  FreePlan.make('garden',order,positions,pieces,leisure);
const extras=Object.keys(Deck.fixtures(sets,all)).filter(Deck.storage);
const stored=Object.fromEntries(extras.map(id=>[id,[300,300,4]]));
const xy=p=>p.slice(0,2);

// Follow the actual corners used by walkers. A seated employee can finish
// inside the bench itself, so check the route to its accessible edge.
function route(nav,start,end){
  const via=nav.shortest(start,end);
  assert(via?.length,'No route from '+start+' to '+end);
  let previous=start;
  for(const point of via){
    assert(nav.open(point)&&nav.clear(previous,point),'Blocked segment '+previous+' to '+point);
    previous=point
  }
  assert.deepEqual(xy(previous),xy(end));
  const finish=Deck.walk(start,via,1);
  assert(FreePlan.distance([finish.x,finish.y],end)<1e-6);
  return via
}
function reachable(plan){
  assert.deepEqual(plan.errors,[]);
  assert(plan.nav.open(plan.entry));
  for(const [id,seats] of Object.entries(plan.seats)){
    for(const seat of seats){
      const end=plan.nav.edge(seat,id);
      assert(end,id+' has no accessible edge');
      route(plan.nav,plan.entry,end)
    }
  }
}

{
  let count=0;
  for(const a of Deck.original)for(const b of Deck.original){
    if(a===b)continue;
    const order=[a,b,Deck.original.find(id=>id!==a&&id!==b)];
    const plan=make({},stock,all,order);
    reachable(plan);
    assert.equal(plan.rects.length,41);
    assert.equal(Object.keys(plan.points).length,41);
    assert.deepEqual(order.map(id=>plan.points[id]),[[104,269],[416,181],[743,303]]);
    assert.deepEqual(plan.entry,xy(Deck.station(plan,'gate')));
    for(let i=4;i<=13;i++)assert.deepEqual(plan.points['p'+i],plan.locations[i-4]);
    count++
  }
  assert.equal(count,6);
  console.log('PASS all six legacy terrace orders with 41 individual footprints and accessible activity stations')
}

{
  for(const [item,position] of [['pot2',[226,198]],['gate',[743,234]],['arch',[104,226]]]){
    const saved={scope:position};
    const book={decor:{positions:{garden:saved}},leisure:all,social:{rooms:['roof']}};
    const view=FreePlan.read(book,'garden',sets);
    const plan=FreePlan.build(view);
    reachable(plan);
    assert.deepEqual(plan.points.scope,position);
    assert.notDeepEqual(plan.points[item],plan.defaults[item]);
    assert.deepEqual(saved,{scope:position});
    assert.deepEqual(FreePlan.read(book,'garden',sets).positions,view.positions);
    assert(make(saved,sets).errors.length,'Editing must still flag footprint collisions')
  }
  console.log('PASS legacy custom locations preserved when a new ornament would occupy the same space')
}

{
  const bare={leisure:{},social:{rooms:[]},decor:{positions:{garden:{pond:[120,317],gate:[33,233],p4:[640,191]}}}};
  assert.deepEqual(Object.keys(FreePlan.build(FreePlan.read(bare,'garden',{})).points),['bench']);
  const old={leisure:{scope:true},social:{rooms:[]},
    decor:{deck:['scope','grill','bench'],positions:{garden:{bench:[109,180],scope:[601,170],p4:[32,324]}}}};
  const snapshot=JSON.stringify(old);
  const plan=FreePlan.build(FreePlan.read(old,'garden',{4:1}));
  reachable(plan);
  assert.deepEqual(plan.points,old.decor.positions.garden);
  assert.equal(plan.turns.scope,0);
  assert.equal(plan.turns.bench,0);
  assert.equal(JSON.stringify(old),snapshot);
  assert.deepEqual(FreePlan.order({decor:{deck:['bench','bench','scope']}},'garden'),Deck.original);
  console.log('PASS saved two-coordinate anchors, malformed order fallback and filtering of locked fixtures')
}

{
  const blank=make(stored,sets);
  reachable(blank);
  assert.equal(extras.length,26);
  assert.deepEqual(new Set(blank.stored),new Set(extras));
  assert.deepEqual(Object.keys(blank.boxes).sort(),['bench','gate','grill','pond','scope']);
  assert(!blank.flower);
  for(const id of extras)assert(!blank.nav.walls.some(r=>r.id===id));
  const draft={...stored,pot4:[1120,308,1]};
  const book={leisure:{...all,terrace:false},social:{rooms:['roof']},decor:{positions:{garden:draft}}};
  const restored=FreePlan.build(FreePlan.read(book,'garden',sets));
  reachable(restored);
  assert.equal(restored.flower,'pot4');
  assert.equal(restored.turns.pot4,1);
  assert.deepEqual(Deck.seat(restored,['water'],0,1),restored.seats.pot4[0]);
  assert(restored.seats.pot4[0][0]>1000);
  for(const id of ['pond','gate','bench','scope','grill']){
    assert(!Deck.storage(id));
    assert(make({...stored,[id]:[550,280,4]},sets).errors.some(e=>e.id===id))
  }
  console.log('PASS all 26 accessories stored together, removal of collision boxes and restored watering target')
}

{
  const plans=[];
  for(let turn=0;turn<4;turn++){
    const plan=make({...stored,bench:[-246,256,turn],gate:[8,251,turn],pond:[355,271,turn],
      scope:[688,248,turn],grill:[956,278,turn],pot3:[1043,363,turn]},sets);
    reachable(plan);
    assert.deepEqual(plan.entry,xy(Deck.station(plan,'gate')));
    assert(FreePlan.distance(plan.entry,plan.points.gate)<100);
    assert(!plan.nav.open(plan.points.pond)&&!plan.pets.open(plan.points.pond));
    for(const [id,actions] of [['bench',['chat','chat']],['pond',['feed','watch']],
      ['scope',['scope','look']],['grill',['grill','picnic']]]){
      const seats=actions.map((_,i)=>Deck.seat(plan,actions,i,1));
      assert.deepEqual(seats,plan.seats[id]);
      assert(!FreePlan.same(seats[0],seats[1]),'Duplicated guest position at '+id);
      assert.equal(plan.turns[id],turn);
      for(const p of seats)assert(FreePlan.distance(p,plan.points[id])<(id==='pond'?240:100))
    }
    for(const nav of [plan.nav,plan.pets]){
      const end=plan.seats.grill[0],via=route(nav,plan.entry,end);
      assert(!nav.clear(plan.entry,end)&&via.length>1,'A route cut through the relocated pond');
      for(let frame=0;frame<=80;frame++){
        const p=Deck.walk(plan.entry,via,frame/80);
        assert(nav.open([p.x,p.y]))
      }
    }
    plans.push(plan)
  }
  for(const id of ['bench','scope','grill','pond']){
    const [a,b,c,d]=plans.map(p=>p.boxes[id]);
    assert.notEqual(a.r-a.l,b.r-b.l);
    assert.deepEqual(a,c);
    assert.deepEqual(b,d)
  }
  assert.notDeepEqual(plans[0].seats.scope[0],plans[2].seats.scope[0]);
  assert.notDeepEqual(plans[1].seats.grill[0],plans[3].seats.grill[0]);
  console.log('PASS four orientations, relocated pond and gate, matching employee seats, safe human and cat paths')
}

{
  for(let turn=0;turn<4;turn++){
    const [left,top,right,bottom]=FreePlan.limits('garden','bench',turn);
    assert(left<0&&right>900);
    for(const [x,y] of [[left,top],[left,bottom],[right,top],[right,bottom]]){
      const plan=make({bench:[x,y,turn]}, {}, {});
      reachable(plan);
      const r=plan.boxes.bench;
      assert.equal(x===left?r.l:r.r,x===left?Deck.area[0]:Deck.area[2]);
      const outside=x===left?x-1:x+1;
      assert(make({bench:[outside,y,turn]}, {}, {}).errors.some(e=>e.id==='bench'))
    }
  }
  const overlap=turn=>make({bench:[191,265],grill:[327,265,turn]}, {}, {grill:true});
  assert(overlap(0).errors.some(e=>e.id==='grill'&&e.other==='bench'));
  reachable(overlap(1));
  const gap=y=>make({...stored,gate:[820,310],pond:[422,275,1],bench:[20,290],
      lamp1:[421,154],lamp2:[422,y]}, {2:1}, {garden:true,terrace:true});
  const blocked=gap(399);
  assert(!blocked.errors.some(e=>e.other),'Unexpected direct overlap');
  assert(blocked.errors.some(e=>e.id==='bench'),'An isolated bench was accepted');
  reachable(gap(394));
  console.log('PASS both wings at every turn, rotation-dependent collisions and a narrow route reopening around a pond')
}
