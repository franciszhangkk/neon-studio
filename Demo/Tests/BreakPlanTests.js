'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const BreakPlan=require('../Web/breakPlan');
const {BreakRoom,hobbyFor}=require('../Web/leisure');

const staff=['a','b','c','d'].map((id,style)=>({id,source:'codex',style,name:id,hobby:hobbyFor({id})}));
const [a,b,c,d]=staff;
const parcel=(id,turn='1',read=false)=>({id,turn,key:id+'/'+turn,read,source:'codex'});
const book=()=>({parcels:[],looks:{a:0,b:1,c:2,d:3},leisure:{},social:{rooms:[],bonds:[]}});
const edge=(a,b,points)=>({a:'employee:'+a,b:'employee:'+b,points,today:[]});
const ids=plan=>plan.trip?.guests.map(p=>p.id);
const near=(x,y)=>assert(Math.abs(x-y)<1e-8,x+' != '+y);

// Mix an old archive, a job with two outstanding turns, a fresh map actor,
// and every decorative lounge character. Both ledger and scene must agree.
{
 const p=new BreakPlan(()=>0),lounge=new BreakRoom(false),ledger=book();
 ledger.parcels=[parcel('a','2'),parcel('a'),parcel('b','1',true)];
 const actors=new Map([['a',{p:a}]]);
 const sync=()=>{
   lounge.sync(ledger,[],3,'live',id=>staff.find(v=>v.id===id));
   p.sync(ledger,lounge.available(actors))
 };
 sync();assert.equal(p.tick(7.9),null);assert.deepEqual(p.queue,[]);
 assert(!p.invite('a')&&!p.invite('')&&!p.invite(undefined)&&!p.invite('cast:codex:3'));
 ledger.parcels[1].read=true;sync();assert.deepEqual(p.queue,[]);
 ledger.parcels[0].read=true;sync();assert.deepEqual(p.queue,['a']);
 assert.equal(p.tick(10),null,'Still walking out');
 actors.clear();sync();assert.equal(p.tick(0).phase,'up');assert.deepEqual(ids(p),['a']);
 assert.equal(p.trip.activity,'rest');assert.equal(p.trip.room,'garden');assert(p.trip.auto);
 p.tick(1.05);near(p.trip.u,.5);sync();p.tick(1.05);
 const first=p.passenger('a');
 assert.equal(first.phase,'rest');assert.equal(p.car.guests[0].id,'b');
 p.tick(89.9);assert.equal(first.duration,90);p.tick(.11);assert.equal(first.phase,'down');
 p.tick(2.1);assert(!p.passenger('a'));assert.deepEqual(ids(p),['b']);
 for(const r of ledger.parcels)r.read=false;
 sync();
 for(const r of ledger.parcels)r.read=true;
 sync();assert.deepEqual(p.queue,[],'Repeated poll or stale acknowledgment');
 assert(p.cooldown.has('a'));assert(!p.ready('a'));
}
console.log('PASS real departures, pending groups, no decorative guests, once per archive and phase timing');

// The four hobbies are computed by the actual game. A change of pace can
// only use a purchased destination. Paid rooftop and koi pond are separate.
{
 const p=new BreakPlan(),ledger=book();
 p.pauseAmbient=true;
 ledger.parcels=staff.map(s=>parcel(s.id,'1',true));
 p.sync(ledger,staff);
 for(const k of ['cat','cafe','games','spa','roof','__proto__'])assert(!p.invite('a',k));
 assert.deepEqual(p.suggest('b'),{room:'garden',activity:'rest'});
 ledger.social.rooms=['roof'];p.sync(ledger,staff);
 assert.deepEqual(p.suggest('b'),{room:'garden',activity:'roof'});
 ledger.social.rooms.push('games','cafe','spa');
 ledger.leisure={cat:true,garden:true};p.sync(ledger,staff);
 assert.deepEqual(staff.map(s=>p.suggest(s.id)),[
   {room:'cat',activity:'cat'},{room:'garden',activity:'feed'},
   {room:'games',activity:'arcade'},{room:'cafe',activity:'ramen'}
 ]);
 const route=[];
 for(let i=2;i<8;i++){
   ledger.parcels.unshift(parcel('b',String(i)));p.sync(ledger,staff);
   ledger.parcels[0].read=true;p.sync(ledger,staff);
   assert.equal(p.tick(2.5,true).phase,'rest');route.push(p.trip.activity);
   p.sync(ledger,staff);assert.equal(p.trip.activity,route.at(-1));
   p.down();assert.equal(p.tick(0,true),null)
 }
 assert.deepEqual(route,['feed','feed','spa','feed','feed','roof']);
 assert(p.invite('a','cat'));ledger.leisure.cat=false;p.sync(ledger,staff);
 assert.equal(p.trip,null);
 ledger.social.rooms=[];p.sync(ledger,staff);assert.equal(p.suggest('c').activity,'feed');
 assert(p.invite('b'));ledger.leisure.garden=false;p.sync(ledger,staff);
 assert.equal(p.trip.activity,'rest')
}
console.log('PASS hobby routes, fallback, scenic rotation, independent unlocks and reduced motion');

{
 const p=new BreakPlan(()=>0),ledger=book();
 p.pauseAmbient=true;
 ledger.parcels=[parcel('a'),...staff.slice(1).map(s=>parcel(s.id,'1',true))];
 ledger.social.bonds=[edge('a','b',2),edge('c','a',3),edge('a','d',5),
   {a:'employee:a',b:'cast:codex:4',points:5}];
 ledger.social.rooms=['games'];
 p.sync(ledger,staff);assert.equal(p.friend('a'),null);
 ledger.parcels[0].read=true;p.sync(ledger,staff);
 assert.equal(p.friend('a').id,'d');
 p.sync(ledger,staff,new Set(['d']));assert.equal(p.friend('a').id,'c');
 p.tick(0);
 assert.deepEqual(ids(p),['a','c']);assert.equal(p.trip.activity,'arcade','Friend has an unlocked favorite');
 assert(p.trip.friends&&p.trip.points===3);
 assert(!p.join('b')&&!p.move('garden'));
 p.sync(ledger,staff,['a']);assert.deepEqual(ids(p),['c']);
 assert(!p.trip.friends&&p.trip.points===0);p.tick(2.1);
 p.sync(ledger,staff,['a','c']);assert.equal(p.trip,null);
 p.sync(ledger,[a,b]);assert.equal(p.friend('a'),null,'Two points are insufficient');
 assert(p.invite('a'));assert.deepEqual(ids(p),['a'],'Manual invitation defaults to solo');
 assert(!p.join('a')&&!p.join('c')&&p.join('b'));
 assert(!p.trip.friends&&p.trip.points===2);
 ledger.social.bonds[0].points++;p.sync(ledger,[a,b]);assert(p.trip.friends);
 p.tick(2.1);assert(p.move('games'));assert(p.move('garden'));assert.equal(p.trip.activity,'chat');
 assert(!p.move('cat')&&!p.move('cafe'));assert.deepEqual(ids(p),['a','b']);
 ledger.parcels.unshift(parcel('b','2'));p.sync(ledger,[a,b]);
 assert.deepEqual(ids(p),['a']);assert.equal(p.trip.activity,'rest');
 assert.equal(p.trip.duration,120);p.tick(120);assert(!p.join('b')&&!p.down());
 p.tick(2.1);assert.equal(p.trip,null);
 assert(!p.invite('a','garden','a')&&!p.invite('a','garden','b'));
 p.sync(ledger,[a,c]);assert(p.invite('a','garden','c'));p.tick(.7);
 assert(p.down());near(p.trip.u,2/3);assert.equal(p.tick(.7),null)
}
console.log('PASS strongest eligible friend, manual invitation, movement, relationship changes and individual recall');

{
 const p=new BreakPlan(()=>0),ledger=book();
 ledger.parcels=staff.map(v=>parcel(v.id));p.sync(ledger,[]);
 for(const r of ledger.parcels)r.read=true;
 p.sync(ledger,[b,c,d],['d']);assert.deepEqual(p.queue,['a','b','c']);
 p.tick(0);assert.deepEqual(ids(p),['b'],'Walking employee should not hold up the line');
 p.sync(ledger,staff,['c']);assert.deepEqual(p.queue,['a']);
 p.tick(2.1+1);assert.deepEqual(ids(p),['a']);near(p.trip.elapsed,1);
 assert.equal(p.passenger('b').phase,'rest');assert.equal(p.groups('garden').length,2);
 ledger.decor={auto:false};p.sync(ledger,staff);assert.deepEqual(ids(p),['a']);
 ledger.parcels.unshift(parcel('d','2'));p.sync(ledger,staff);
 ledger.parcels[0].read=true;p.sync(ledger,staff);
 p.tick(200);assert.equal(p.trip,null);assert(p.invite('d'));
 p.tick(100);ledger.decor.auto=true;p.sync(ledger,staff);assert.equal(p.tick(7),null);
 ledger.parcels.unshift(parcel('d','3'));p.sync(ledger,staff);
 ledger.parcels[0].read=true;p.sync(ledger,staff);
 assert(p.invite('d'));assert.deepEqual(p.queue,[]);
 const snapshot=JSON.stringify(ledger),live=p.trip;
 const context={window:{},WalkSocial:require('../Web/walkSocial'),RoofDeck:require('../Web/roofDeck'),RoomPlan:require('../Web/roomPlan'),FreePlan:require('../Web/freePlan')};
 vm.runInNewContext(fs.readFileSync(require.resolve('../Web/breakPlan'),'utf8'),context);
 const demo=new context.window.BreakPlan();
 demo.sync(ledger,staff);demo.invite('c');demo.tick(5);
 assert.equal(p.trip,live);assert.deepEqual(ids(p),['d']);assert.equal(p.trip.elapsed,0);
 p.tick(95);p.sync(ledger,staff);p.tick(3);assert(!p.passenger('d'));assert.equal(p.trip?.reason,'idle');
 assert.equal(JSON.stringify(ledger),snapshot)
}
console.log('PASS queue, switch, manual precedence, script export, isolated clocks and unchanged ledger');

// Let the real scheduler run with the first and last possible random draws.
for(const high of [false,true]){
 const p=new BreakPlan(()=>high?.999999:0),ledger=book();
 ledger.parcels=[parcel('a','1',true)];p.sync(ledger,[a]);
 assert.equal(p.tick(7.99),null);assert.equal(p.tick(.01).reason,'idle');
 near(p.nextOuting,high?68:38);
 p.tick(2.1);assert.equal(p.trip.duration,high?180:90);
 p.tick(p.trip.duration);assert.equal(p.trip.phase,'down');
 p.tick(2.1);near(p.cooldown.get('a')-p.clock,high?300:180);
 p.tick(high?299:179);assert(!p.trip);p.tick(62);assert(p.trip);
 assert.equal(p.duration({friends:true}),high?240:120)
}
console.log('PASS automatic first visit, stagger interval, single and friend durations and cooldown');

{
 const ledger=book(),p=new BreakPlan(()=>0);p.pauseAmbient=true;
 ledger.parcels=staff.map(v=>parcel(v.id,'1',true));ledger.leisure={cat:true};
 ledger.social.rooms=['cafe','games'];ledger.decor={levels:{}};p.sync(ledger,staff);
 assert(p.invite('a','garden','b'));assert(!p.invite('c','games'));
 p.tick(0,true);assert(!p.change(p.trip,'water'));assert(!p.change(p.trip,'grill'));
 Object.assign(ledger.leisure,{garden:true,scope:true,grill:true});
 Object.assign(ledger.decor.levels,{garden:1,cat:1,games:1});p.sync(ledger,staff);
 const roof=p.at('garden');
 assert(!p.change(roof,'scope'));p.night=true;assert(p.change(roof,'scope'));
 p.night=false;p.tick(.1);assert(!roof.actions.includes('scope'));
 assert(p.change(roof,'grill'));assert.deepEqual(roof.actions,['grill','picnic']);
 assert(p.change(roof,'water'));assert.deepEqual(roof.actions,['water','feed']);
 assert(p.invite('c','garden'));p.tick(0,true);
 const games=p.passenger('c');assert.notEqual(games.zone,roof.zone);
 assert(!p.change(games,'water'));assert(p.move('games',games));
 assert(!p.change(games,'arcade'));ledger.decor.levels.games=2;p.sync(ledger,staff);
 assert(p.change(games,'arcade'));assert(!p.join('b',games));
 ledger.decor.layout={games:{1:1,2:0,3:1,5:2},garden:{1:0,3:1},cat:{2:1}};
 p.sync(ledger,staff);
 assert(!games.actions.includes('arcade')&&!p.change(games,'arcade'));
 assert(!p.change(roof,'water'));
 ledger.decor.layout.games={2:1};ledger.decor.layout.garden={1:1};ledger.decor.layout.cat={1:1};
 p.sync(ledger,staff);assert(p.change(games,'arcade'));assert(p.change(roof,'water'));
 assert(p.invite('d','cat'));p.tick(0,true);const cat=p.at('cat');
 assert(p.change(cat,'nap'));p.tick(16);
 assert.deepEqual(cat.actions,['cat']);assert.deepEqual(games.actions,['games']);
 assert(roof.elapsed>=16&&games.elapsed>=16&&cat.elapsed>=16);
 assert(p.change(cat,'read'));assert(p.move('cafe',cat));assert(p.change(cat,'brew'));
 assert(!p.change(cat,'serve'));p.sync(ledger,staff,['a']);
 assert.deepEqual(roof.guests.map(p=>p.id),['b']);assert(!p.change(roof,'grill'));
 assert(p.down(roof));assert(p.down(cat));assert(cat.leaving);
 p.tick(2.1);assert(!p.at('garden'));assert.equal(p.car,cat);
 p.tick(2.1);assert.deepEqual(p.trips,[games]);
}
console.log('PASS purchase, night and companion gates, simultaneous scenes, individual recall, queued elevator');

{
 const crew='baefdhcgi'.split('').map(id=>({id,hobby:hobbyFor({id})}));
 const ledger=book();ledger.leisure={cat:true,garden:true,scope:true,grill:true};
 ledger.social.rooms=['roof','cafe','games','spa'];
 ledger.parcels=crew.map(v=>parcel(v.id,'1',true));
 ledger.social.bonds=[0,2,4,6].map(i=>edge(crew[i].id,crew[i+1].id,3));
 let calls=0;const p=new BreakPlan(()=>calls++%2?.84:.15);
 p.sync(ledger,crew);p.tick(148);
 assert.equal(p.trips.length,5);assert.equal(p.trips.flatMap(t=>t.guests).length,9);
 const snapshot=JSON.stringify(ledger);
 for(let i=0;i<1800;i++){
   if(i%10===0)p.sync(ledger,crew,i%50===0?['b']:[]);
   p.tick(1);
   const ids=p.trips.flatMap(t=>t.guests.map(v=>v.id));
   assert.equal(ids.length,new Set(ids).size);
   assert.equal(p.trips.length,new Set(p.trips.map(t=>t.room+'/'+t.zone)).size);
   assert(p.trips.filter(t=>t.phase!=='rest').length<=1);
   for(const t of p.trips)assert.equal(t.actions.length,t.guests.length)
 }
 assert.equal(JSON.stringify(ledger),snapshot);
 assert(crew.every(v=>p.visits.get(v.id)>1));
}
console.log('PASS thirty minutes on five floors with nine employees and recurring recalls')

{
 // All six arrive without an invitation. Keep only the roof open to verify
 // the second and third departures when no other floor can accept guests.
 const crew='bajklmno'.split('').map(id=>({id,hobby:'feed'}));
 const ledger=book(),p=new BreakPlan(()=>0);
 ledger.leisure={garden:true,grill:true,scope:true};ledger.decor={levels:{garden:1}};
 ledger.social.bonds=[edge('b','a',4),edge('j','k',5),edge('l','m',3)];
 ledger.parcels=crew.map(v=>parcel(v.id,'1',true));
 p.sync(ledger,crew);p.tick(71);
 const [pond,grill,bench]=p.groups('garden');
 assert.deepEqual(p.trips.map(t=>t.zone),['pond','patio','bench']);
 assert.deepEqual(p.trips.map(t=>t.guests.length),[2,2,2]);
 assert(p.trips.every(t=>t.phase==='rest'&&t.reason==='idle'));
 assert(!p.available('garden'));assert(!p.invite('n','garden'));
 assert(p.change(pond,'feed')&&p.change(grill,'grill')&&p.change(bench,'chat'));
 assert(!p.change(pond,'grill')&&!p.change(grill,'feed')&&!p.change(bench,'water'));
 const old=grill.elapsed;
 p.sync(ledger,crew,['b']);
 assert.deepEqual(pond.guests.map(v=>v.id),['a']);assert.equal(pond.zone,'pond');
 assert(p.join('n',pond));assert.equal(pond.zone,'pond');
 assert(p.down(bench));p.tick(2.1);near(grill.elapsed,old+2.1);
 assert(p.invite('o','garden'));p.tick(0,true);
 assert.equal(p.passenger('o').zone,'bench');assert.equal(p.passenger('k'),grill);
 p.sync(ledger,crew,['j']);
 assert.equal(p.passenger('k').zone,'patio');assert.equal(p.passenger('k').actions[0],'roast');
 assert(!p.change(grill,'grill'));assert(p.change(grill,'breeze'));
 assert(p.down(pond));p.tick(0,true);assert(p.change(bench,'feed')===false);
 assert(p.change(grill,'feed'));assert.equal(grill.zone,'pond');assert(p.available('garden'))
}
console.log('PASS three automatic rooftop parties, local recall, release, rejoin and occupied activity rejection');

{
 // Fill all 11 areas with pairs, then send all of them home together.
 const crew=Array.from({length:24},(_,i)=>({id:'many-'+i,hobby:'feed'}));
 const ledger=book(),p=new BreakPlan(()=>.5);
 ledger.leisure={cat:true,garden:true,grill:true,scope:true};
 ledger.social.rooms=['roof','games','cafe','spa'];ledger.decor={auto:false,levels:{cat:1,garden:1,cafe:1,games:2}};
 ledger.parcels=crew.map(v=>parcel(v.id,'1',true));p.sync(ledger,crew);
 let cursor=0;
 for(const room of ['garden','cat','games','cafe','spa']){
   for(let i=0;i<(room==='garden'?3:2);i++){
     assert(p.invite(crew[cursor++].id,room,crew[cursor++].id));p.tick(0,true)
   }
   assert.equal(p.available(room),false);assert(!p.invite(crew[22].id,room));
   assert.equal(new Set(p.groups(room).map(t=>t.zone)).size,p.groups(room).length)
 }
 assert.equal(p.trips.flatMap(t=>t.guests).length,22);
 assert(!p.invite(crew[22].id));
 for(let i=0;i<60;i++){
   p.night=i%12<6;p.tick(1);p.sync(ledger,crew);
   assert.equal(p.trips.length,11);
   for(const t of p.trips){
     assert.equal(t.actions.length,2);
     assert(p.night||!t.actions.includes('scope'));
     assert(p.choices(t).some(o=>o.join()===t.actions.join()))
   }
 }
 for(const t of p.trips)assert(p.down(t));
 p.tick(0,true);assert(!p.trip);assert.equal(p.cooldown.size,22)
}
console.log('PASS 22 distinct guests, 11 full areas, time-of-day transitions and ordered returns')

// Invite real employees through the elevator. The areas remain reserved
// while a member borrows a neighbour's spot for an interaction.
function neighbours(amenities={garden:true,grill:true}){
 const crew='bajklmno'.split('').map(id=>({id,hobby:'feed'})),ledger=book(),p=new BreakPlan(()=>0);
 ledger.leisure=amenities;ledger.decor={auto:false};
 ledger.parcels=crew.map(v=>parcel(v.id,'1',true));
 p.sync(ledger,crew);
 for(const [id,pal] of ['ba','jk','lm'].slice(0,amenities.garden?3:2)){
   assert(p.invite(id,'garden',pal));p.tick(0,true)
 }
 return {crew,ledger,p}
}
{
 const {crew,ledger,p}=neighbours(),snapshot=JSON.stringify(ledger);
 const [pond,grill,bench]=p.groups('garden');
 assert(!p.startMeeting('garden','skewers'));
 p.tick(4);
 const event=p.meeting('garden');
 assert.equal(event.kind,'skewers');assert.equal(event.host,'j');
 assert.deepEqual(event.guests,['l','m']);assert.equal(event.guest,'m');
 assert(!p.startMeeting('garden','fish'));assert(!p.invite('n','garden'));
 p.sync(ledger,crew.map(person=>({...person})));
 assert.equal(p.meeting('garden'),event);
 p.tick(event.duration);
 assert(!p.meeting('garden'));near(grill.elapsed,14.5);near(bench.elapsed,14.5);
 assert(p.startMeeting('garden','fish'));
 p.tick(3);
 assert.equal(p.meeting('garden').host,'b');
 p.sync(ledger,crew,['j']); // An unrelated barbecue guest is called back.
 assert.equal(p.meeting('garden').guest,'m');
 p.sync(ledger,crew,['j','l']);
 assert(!p.meeting('garden'));assert.deepEqual(bench.guests.map(v=>v.id),['m']);
 assert.equal(p.passenger('b'),pond);assert.equal(p.passenger('k'),grill);
 assert.equal(JSON.stringify(ledger),snapshot);
 p.tick(1);assert(p.startMeeting('garden','fish'));
 assert(p.down(bench));assert(!p.meeting('garden'));
 p.tick(0,true);assert(p.startMeeting('garden','fish'));
 assert.equal(p.meeting('garden').target,'patio');
 assert(p.change(pond,'feed'));assert(!p.meeting('garden'));
 p.tick(2);grill.duration=grill.elapsed+9;
 assert(!p.startMeeting('garden','fish'),'Not enough time to walk back');
 p.tick(12,true);assert(!p.passenger('k'));assert(!p.meeting('garden'))
}
{
 const {p}=neighbours({});
 p.tick(4);assert.equal(p.meeting('garden')?.kind,'hello');
 assert(!p.meeting('cat'));p.tick(6);
 assert(!p.startMeeting('garden','skewers')&&!p.startMeeting('garden','fish'));
 assert(!p.meeting('garden'),'Automatic encounters need a quiet interval')
}
console.log('PASS shared skewers, koi visits, ordinary greetings, recalls, seat reservations and deadlines');

{
 const {p,crew,ledger}=neighbours();
 ledger.leisure.cat=true;ledger.social.rooms=['games','cafe','spa'];
 ledger.decor.levels={cat:1};
 const indoor={cat:'yarn',cafe:'coffee',games:'match',spa:'toast'};
 const other=Array.from({length:8},(_,i)=>({id:'room-'+i,hobby:'feed'}));
 ledger.parcels.push(...other.map(v=>parcel(v.id,'1',true)));
 p.sync(ledger,[...crew,...other]);
 for(const room of Object.keys(indoor)){
   for(let i=0;i<2;i++){assert(p.invite(other.shift().id,room));p.tick(0,true)}
 }
 p.tick(4);assert.equal(p.meeting('garden').kind,'skewers');
 for(const [room,kind] of Object.entries(indoor))assert.equal(p.meeting(room).kind,kind);
 assert(p.change(p.at('cat'),'nap'));p.tick(1.5);
 assert(!p.startMeeting('cat','yarn'));
 assert(p.down(p.at('cafe')));assert(!p.meeting('cafe'));
 assert(p.meeting('games')&&p.meeting('spa')&&p.meeting('garden'));
 p.tick(10);assert.equal(p.encounters.size,0)
}
console.log('PASS independent interactions on all five floors, quiet naps and early departures')

{
 const {p,crew,ledger}=neighbours(),played=[];
 p.onPlay=(...event)=>played.push(event);
 const [pond,patio,bench]=p.groups('garden');
 p.tick(4);p.tick(10);
 assert(p.meeting('garden'));assert.deepEqual(played,[['b','a','feed','garden']]);
 p.tick(.5);
 assert.deepEqual(played.slice(1),[['j','m','meal','garden'],['j','l','meal','garden']]);
 assert(p.startMeeting('garden','fish'));p.tick(4);
 p.sync(ledger,crew,['b']);p.tick(5);
 assert.equal(played.filter(row=>row[0]==='b').length,1,'Recalled feeder earned a heart');
 assert.equal(pond.guests[0].id,'a');
 assert(!p.startMoment('j','m','plane'));
 ledger.social.bonds.push(edge('m','j',3));
 assert(!p.startMoment('m','j','photo'));assert(!p.startMoment('m','k','plane'));
 assert(p.startMoment('j','m','plane',true));assert(!p.startMeeting('garden','skewers'));
 const before=played.length,seat=bench.zone,time=patio.elapsed;
 p.tick(3.7);assert(!p.moment('garden'));assert.equal(bench.zone,seat);near(patio.elapsed,time+3.7);
 assert.equal(played.length,before);
 ledger.social.bonds[0].points=5;
 assert(p.startMoment('m','j','photo'));p.tick(.8);
 p.sync(ledger,crew,['m']);assert(!p.moment('garden'));
 assert(!p.startMoment('m','j','photo'));assert.equal(played.length,before)
}
{
 const {p}=neighbours(),played=[];
 p.onPlay=(...event)=>played.push(event);
 p.tick(4);p.change(p.passenger('j'),'grill');p.tick(2);
 assert(p.startMeeting('garden','fish'));p.tick(9.1);
 assert.deepEqual(played.filter(row=>row[0]==='b'),[['b','m','feed','garden'],['b','l','feed','garden']]);
 p.down(p.passenger('m'));p.tick(0,true);
 assert(p.startMeeting('garden','fish'));p.tick(9);
 assert.deepEqual(played.filter(row=>row[0]==='b').at(-1),['b','j','feed','garden']);
 assert(!played.some(([a,b])=>a==='b'&&b==='k'))
}
console.log('PASS real participants only, interrupted encounters, two friendship thresholds and non-scoring replays')

for(const [points,want] of [[2,undefined],[3,'plane'],[4,'plane'],[5,'photo']]){
 const p=new BreakPlan(()=>0),ledger=book();
 ledger.parcels=[parcel('a','1',true),parcel('b','1',true)];
 ledger.social.bonds=[edge('a','b',points)];
 p.sync(ledger,[a,b]);assert(p.invite('a','garden','b'));p.tick(0,true);
 p.tick(39);assert(!p.moment('garden'));
 p.tick(1);assert.equal(p.moment('garden')?.kind,want);
 for(let i=0;i<48;i++){p.tick(1);if(i>=5)assert(!p.moment('garden'))}
 assert.equal(ledger.social.bonds[0].points,points)
}
console.log('PASS established friends and partners play at most one automatic signature per outing')

{
 const {p,ledger}=neighbours();
 ledger.social.bonds.push(edge('m','j',5));p.pauseAmbient=true;
 const prints=[];p.onPhoto=m=>prints.push([m.host,m.guest,m.room,m.manual]);
 p.tick(2);assert(p.startMoment('j','m','photo'));p.tick(.6);
 assert(p.change(p.passenger('m'),'tea'));p.tick(2);assert.deepEqual(prints,[]);
 assert(p.startMoment('m','j','photo',false,true));p.tick(.72);p.tick(6);
 assert.deepEqual(prints,[['m','j','garden',true]]);
 assert(p.startMoment('j','m','plane'));p.tick(5,true);assert.equal(prints.length,1);
 assert(p.startMoment('j','m','photo',true));p.tick(5,true);
 assert.deepEqual(prints.at(-1),['j','m','garden',false]);assert.equal(prints.length,2)
}
console.log('PASS one shutter per manual or automatic photograph, no print before flash or from a paper plane')

// Permute all three pads while real groups are in the middle of a rest.
{
 const deck=require('../Web/roofDeck');
 const {crew,ledger,p}=neighbours({garden:true,grill:true,scope:true});
 const [pond,grill,bench]=p.groups('garden');
 p.night=true;p.pauseAmbient=true;p.tick(2);
 assert(p.change(pond,'scope'));p.tick(2);
 const occupied=p.trips.map(t=>t.guests.map(v=>v.id).join());
 const dirs=new Set(),layouts=new Set();
 for(const [item,dest] of [['bench',2],['bench',3],['scope',2],['scope',3],['grill',2],['grill',3]]){
   const before=p.deck;
   layouts.add(before.join());
   const q=deck.swap(before,item,dest);
   ledger.decor.deck=q;
   p.sync(ledger,crew);
   const moved=p.trips.filter(t=>t.relocation);
   assert.equal(moved.length,2);
   const times=moved.map(t=>t.since);
   assert(!p.startMeeting('garden','skewers'));
   assert(!p.change(moved[0],'feed'));
   p.tick(1);p.sync(ledger,crew.map(v=>({...v})));
   for(const [i,t] of moved.entries()){
     near(t.relocation.age,1);near(t.since,times[i]);
     for(const w of [928,1320,2100]){
       const old=deck.layout(before,w),next=deck.layout(q,w);
       for(let n=0;n<2;n++){
         const from=deck.seat(old,t.actions,n,.4),to=deck.seat(next,t.actions,n,.4);
         const route=deck.path(from,to,to[0]>from[0]?1:-1);
         for(let h=0;h<=80;h++){
           const {x,y}=deck.walk(from,route,h/80);
           assert(Number.isFinite(x+y));
           assert(!(x>241&&x<608&&y>217&&y<343),'crossed pond '+[item,dest,x,y]);
           if(h===80){near(x,to[0]);near(y,to[1])}
         }
       }
     }
   }
   p.tick(1.7);
   assert(p.trips.every(t=>!t.relocation));
   assert.deepEqual(p.trips.map(t=>t.guests.map(v=>v.id).join()),occupied);
   assert.equal(p.passenger('j'),grill);assert.equal(p.passenger('l'),bench);
   dirs.add(deck.handoff(deck.layout(p.deck))[2])
 }
 assert.equal(layouts.size,6);assert.equal(dirs.size,2);
 assert(p.startMeeting('garden','skewers'));p.tick(2);
 const serving=p.meeting('garden'),before=p.deck;
 ledger.decor.deck=['grill','scope','bench'];p.sync(ledger,crew);
 assert.equal(p.meeting('garden'),serving);assert.deepEqual(p.deck,before);
 ledger.decor.deck=['bench','grill','scope'];p.sync(ledger,crew);
 p.tick(8.8);
 assert(!p.meeting('garden'));assert.deepEqual(p.deck,ledger.decor.deck);
 assert(grill.relocation&&pond.relocation&&!bench.relocation);
 p.sync(ledger,crew,['j']);
 assert(!p.passenger('j')&&p.passenger('k')===grill);
 assert(!grill.relocation&&pond.relocation);
 p.tick(.1,true);assert(!pond.relocation);
 ledger.decor.deck=deck.original;p.sync(ledger,crew);
 p.tick(0,true);assert(p.trips.every(t=>!t.relocation));
 assert.deepEqual(p.deck,deck.original)
}
console.log('PASS six rooftop layouts, walk lanes, mid-delivery changes, immediate recall and reduced motion')

// Every order must lead to the same reservable actions, even across a
// second edit, a cross-party delivery, or a change on another floor.
{
 const rooms=require('../Web/roomPlan'),deck=require('../Web/roofDeck');
 const ledger=book(),p=new BreakPlan(()=>0),ids=Object.keys(rooms.defaults);
 const people=Array.from({length:16},(_,i)=>({id:'inside-'+i,hobby:'feed'}));
 ledger.leisure.cat=true;ledger.social.rooms=['games','cafe','spa'];
 ledger.decor={auto:false,levels:{cat:3,cafe:3,games:3,spa:3},interiors:{}};
 ledger.parcels=people.map(v=>parcel(v.id,'1',true));
 p.sync(ledger,people);p.pauseAmbient=true;
 let j=0;
 for(const room of ids){
   for(let i=0;i<2;i++){
     assert(p.invite(people[j++].id,room,people[j++].id));p.tick(0,true)
   }
   assert(p.change(p.at(room),{cat:'read',cafe:'brew',games:'arcade',spa:'spa'}[room]))
 }
 p.tick(2);
 const visitors=p.trips.map(t=>t.guests.map(v=>v.id).join());
 const seen=new Set();
 for(const [index,to] of [[0,2],[1,3],[0,2],[1,3],[0,2],[1,3]]){
   const before={...p.interiors};
   for(const room of ids){
     const v=before[room];
     seen.add(room+v.join());
     ledger.decor.interiors[room]=deck.swap(v,v[index],to)
   }
   p.sync(ledger,people);
   p.tick(.8);p.sync(ledger,people);
   for(const t of p.trips){
     const a=rooms.layout(before[t.room]),b=rooms.layout(p.interiors[t.room]);
     let moved=false;
     for(let i=0;i<2;i++){
       const start=rooms.seat(a,t.room,t.zone,t.actions,i),end=rooms.seat(b,t.room,t.zone,t.actions,i);
       if(start[0]!==end[0])moved=true;
       const via=rooms.path(start,end,i);
       for(let u=0;u<=20;u++){
         const {x,y}=deck.walk(start,via,u/20);
         assert(x>0&&x<750&&y>0&&y<280);
         if(u===20){near(x,end[0]);near(y,end[1])}
       }
     }
     assert.equal(!!t.relocation,moved);
     if(moved){near(t.relocation.age,.8);assert.deepEqual(t.relocation.before,before[t.room])}
   }
   const plan=rooms.layout(p.interiors.cat);
   const cat=rooms.catPose(plan,3,p.catClock,p.catMove);
   assert(Number.isFinite(cat.x+cat.y));
   p.tick(2);
   assert(!p.catMove&&!p.trips.some(t=>t.relocation));
   assert.deepEqual(p.trips.map(t=>t.guests.map(v=>v.id).join()),visitors);
   near(rooms.catPose(plan,3,12).x,plan.tree-20);
   near(rooms.catPose(plan,3,20).x,plan.sofa+32);
   assert.equal(rooms.catPose(plan,0,12).to,'rug')
 }
 assert.equal(seen.size,24);
 assert(p.startMeeting('cafe','coffee'));
 const coffee=p.meeting('cafe'),old=p.interiors.cafe;
 assert.equal(coffee.host,p.at('cafe').guests[0].id);
 ledger.decor.interiors.cafe=['pastry','table','brew'];
 ledger.decor.interiors.games=['screen','arcade','handheld'];
 p.sync(ledger,people);
 assert.equal(p.meeting('cafe'),coffee);assert.deepEqual(p.interiors.cafe,old);
 assert.deepEqual(p.interiors.games,ledger.decor.interiors.games);
 p.tick(7.7);
 assert.deepEqual(p.interiors.cafe,ledger.decor.interiors.cafe);
 assert(p.at('cafe').relocation);
 ledger.decor.interiors.cafe=['table','pastry','brew'];p.sync(ledger,people);
 assert.equal(p.interiors.cafe[0],'pastry');
 p.tick(.1,true);
 assert(!p.at('cafe').relocation);assert.equal(p.interiors.cafe[0],'table');
 ledger.decor.interiors.cafe=['brew','brew','table'];p.sync(ledger,people);p.tick(0,true);
 assert.deepEqual(p.interiors.cafe,rooms.defaults.cafe)
}
console.log('PASS 24 room layouts, two parties per floor, cat perches, queued swaps and independent coffee handoff')

// Reject corner cuts and gaps that only a cat can squeeze through.
{
 const free=require('../Web/freePlan'),rooms=require('../Web/roomPlan');
 const gap=[{id:'a',l:44,r:56,t:0,b:43},{id:'b',l:44,r:56,t:57,b:100}];
 const start=[20,50],end=[80,50];
 assert.equal(free.navigator([0,0,100,100],gap,12).shortest(start,end),null);
 assert.deepEqual(free.navigator([0,0,100,100],gap,8).shortest(start,end),[end]);
 assert(free.crosses([0,10],[10,0],{l:5,t:5,r:10,b:10}));
 const layouts={"cat":{"sofa":[536,181],"rug":[368,275],"tree":[157,287]},"cafe":{"table":[328,179],"brew":[207,294],"pastry":[590,223],"p4":[365,253]},"games":{"arcade":[273,294],"handheld":[530,268],"screen":[406,168]},"spa":{"bath":[338,276],"tea":[336,168],"soak":[601,211]},"garden":{"bench":[722,383],"scope":[458,167],"grill":[116,180]}};
 for(const [room,positions] of Object.entries(layouts)){
   const order=rooms.defaults[room]||['bench','scope','grill'];
   const p=free.make(room,order,positions,{1:1,2:1,3:1,4:1,5:2},{grill:true,scope:true,cat:true,garden:true});
   assert.deepEqual(p.errors,[]);
   for(const [id,seats] of Object.entries(p.seats))for(const seat of seats){
     let from=p.entry;
     const path=p.nav.shortest(from,p.nav.edge(seat,id));assert(path);
     for(const point of path){
       assert(p.nav.clear(from,point),room+'/'+id);from=point
     }
   }
   if(room==='garden'){
     const path=p.nav.shortest([819,303],[192,180]);assert(path?.length>1);
     assert(free.make(room,order,{grill:[420,280]},{},{grill:true,garden:true}).errors.length)
   }
   if(room==='cat'){
     const cat=rooms.catPose(p,3,12);assert.equal(cat.x,p.tree-20);assert.equal(cat.y,110+p.dy.tree);
     assert(free.make(room,order,{tree:[125,212]},{1:1,2:1}).errors.length)
   }
 }
}
console.log('PASS obstacle corners, blocked gaps, cat clearance, routes to every seat, pond and perch')

{
 const s=new BreakPlan(()=>0),data=book();
 data.leisure.cat=true;data.decor={auto:false,levels:{cat:3}};
 data.parcels=staff.map(p=>parcel(p.id,'1',true));
 const people=staff.map(p=>({...p,hobby:p===a?'cat':'feed'}));
 data.social.bonds=[{...edge('b','c',2),today:['cat']}];
 s.sync(data,people);
 assert(s.catPreference('a')>s.catPreference('b')&&s.catPreference('c')>0&&!s.catPreference('d'));
 data.social.bonds[0].today=[];s.sync(data,people);
 assert(!s.catPreference('c')&&s.catPreference('a'));
 assert(s.invite('a','cat','b'));s.tick(4);
 assert(s.invite('c','garden'));s.tick(4);
 const t=s.at('cat'),roof=s.at('garden'),before=t.since,other=roof.since;
 const p={id:'staff:a',who:'a',owner:t,x:130,y:204};
 s.road.start('cat',s.plans.cat,s.clock,p,{id:'pet:tux',pet:true,x:247,y:204},[176,223]);
 const time=s.catClock;
 s.catMove={age:0,tuxAge:0,duration:2.6};
 s.tick(.5);
 near(s.catMove.tuxAge,0);near(s.catMove.age,.5);near(s.catClock,time+.5);
 near(roof.since,other+.5);near(t.since,before);near(t.walkLead.get('b'),.5);
 s.sync(data,people.map(p=>({...p})));assert(s.road.get('cat'));
 s.sync(data,people,['a']);assert(!s.road.get('cat')&&!s.passenger('a'));
 s.tick(3);assert(!s.catMove&&!t.walkLead&&s.at('cat')===t);
 console.log('PASS daily cat preference, separate pet and floor clocks, roster refresh and work recall')
}
