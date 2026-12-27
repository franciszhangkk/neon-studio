'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto').webcrypto;
const BreakPlan=require('../Web/breakPlan');
const a='story:che',b='story:man';
const actors=book=>BreakPlan.storyRoster(book);
const employee=id=>({id,name:id,source:'codex',style:2,hobby:'cat',state:'idle'});
const parcel=id=>({id,key:id+'/1',read:true});
const edge=points=>({a:'employee:'+a,b:'employee:'+b,points,today:[]});
const book=()=>({parcels:[],story:{enrolled:true},leisure:{cat:true,garden:true,scope:true,grill:true},
 social:{rooms:['cafe','games','spa','roof'],bonds:[]},decor:{auto:false,layout:{cat:{1:1},cafe:{1:1},games:{2:1},garden:{1:1}}}});

// Residency is precise and separate from archives: ordinary staff still need actual eligibility.
{
 const ledger=book(),p=new BreakPlan(()=>0),real=employee('real'),impostor={...employee('story:other'),story:true};
 const baseline=JSON.stringify(ledger);
 p.sync(ledger,[...actors(ledger),real,impostor]);
 assert.deepEqual([...p.idle.keys()],[a,b]);
 assert(p.invite(a,'cat',b));p.tick(0,true);
 assert.equal(p.trip.guests.length,2);assert.equal(p.trip.phase,'rest');
 assert.equal(JSON.stringify(ledger),baseline,'Roster must not invent archived deliveries or write the ledger');
 ledger.story.enrolled=false;p.sync(ledger,[...actors({story:{enrolled:true}}),real]);
 assert.equal(p.trips.length,0);assert.equal(p.idle.size,0);
 ledger.story.enrolled=true;ledger.parcels=[parcel('real')];
 p.sync(ledger,[...actors(ledger),real],[a]);
 assert(!p.idle.has(a));assert(p.idle.has(b)&&p.idle.has('real'));
}
console.log('PASS exact enrolled identities, no fake archives, blocked actors and existing employee rules');

// A player can decorate for ten minutes without racing a resident departure timer.
{
 const ledger=book(),p=new BreakPlan(()=>0),ordinary=employee('ordinary');
 ledger.parcels=[parcel(ordinary.id)];p.sync(ledger,[...actors(ledger),ordinary]);
 assert(p.invite(ordinary.id,'games'));p.tick(0,true);
 p.holdStory(true);const t=p.placeStoryPair('cat','read');assert(t);
 p.tick(600,true);
 assert.equal(p.passenger(a),t);assert.equal(t.actions[0],'read');assert(!t.leaving);
 assert(!p.passenger(ordinary.id),'Holding a chapter must not hold ordinary employees');
 assert(!p.moment('cat'),'No automatic friendship scene can hijack a held story');
 p.holdStory(false);p.tick(89,true);assert.equal(p.passenger(a),t);
 p.tick(1.1,true);assert(!p.passenger(a),'Releasing a chapter restores a full ordinary rest duration');
}
console.log('PASS long optional editing, isolated resident hold and normal scheduling after release');

// Fully occupied rooms keep their employees, their seats and the residents' previous arrangement.
{
 const ledger=book(),p=new BreakPlan(()=>0),staff=['r1','r2'].map(employee);
 ledger.parcels=staff.map(v=>parcel(v.id));p.sync(ledger,[...actors(ledger),...staff]);
 p.holdStory(true);const t=p.placeStoryPair('garden','tea');
 for(const s of staff){assert(p.invite(s.id,'cafe'));p.tick(0,true)}
 const before=p.trips.map(t=>({id:t.id,room:t.room,zone:t.zone,guests:t.guests.map(p=>p.id)}));
 assert.equal(p.placeStoryPair('cafe','brew'),null);
 assert.deepEqual(p.trips.map(t=>({id:t.id,room:t.room,zone:t.zone,guests:t.guests.map(p=>p.id)})),before);
 assert.equal(p.passenger(a),t);
 // A story request does not wait for another floor's elevator.
 assert(p.down(p.passenger('r1')));const car=p.car;
 const moved=p.placeStoryPair('cat','read');assert(moved&&moved.phase==='rest');assert.equal(p.car,car);
}
console.log('PASS occupied-room atomic failure and shared lift independence');

// Pulling a resident out of a manual mixed outing never recalls their real colleague.
{
 const ledger=book(),p=new BreakPlan(()=>0),real=employee('real');ledger.parcels=[parcel('real')];
 p.sync(ledger,[...actors(ledger),real]);assert(p.invite(a,'cafe','real'));p.tick(0,true);
 const ordinary=p.passenger('real');assert(p.placeStoryPair('cat','read'));
 assert.equal(p.passenger('real'),ordinary);assert.deepEqual(ordinary.guests.map(v=>v.id),['real']);
 assert.equal(ordinary.phase,'rest');assert.equal(ordinary.actions.length,1);
}
console.log('PASS detach only story residents from mixed outings');

// Ownership and actual placement still decide activities. A daytime chapter cannot fake night.
{
 const ledger=book(),p=new BreakPlan(()=>0);ledger.decor.layout.cat[1]=0;
 p.sync(ledger,actors(ledger));assert.equal(p.placeStoryPair('cat','read'),null);
 assert.equal(p.placeStoryPair('garden','scope'),null);assert.equal(p.night,false);
 ledger.decor.layout.cat[1]=1;p.sync(ledger,actors(ledger));assert(p.placeStoryPair('cat','read'));
 const cake=p.placeStoryPair('cafe','cake');assert(cake);assert.equal(cake.zone,'window');
 assert.equal(p.placeStoryPair('spa','made-up-action'),null);assert.equal(p.passenger(a),cake);
 p.night=true;assert(p.placeStoryPair('garden','scope'));
}
console.log('PASS placed furniture, window activities, invalid requests and real daylight conditions');

// Exercise the public bridge-facing interface with real Polaroids.capture, without app or real saves.
{
 const ledger=book(),sent=[],reveals=[],ordinary=employee('ordinary');
 ledger.parcels=[parcel(ordinary.id)];
 const ctx={window:{},BreakPlan,sim:null,panel:'',scene:{duplexRoster:()=>[ordinary],duplexBlocked:[]},
  Duplex:{reveal:r=>reveals.push(r)},renderPanel:()=>{},StudioGallery:{sky:{phase:'day',weather:'clear'},refreshPhotos:()=>{}},
  send:(op,value)=>sent.push({op,value}),data:()=>({book:ledger}),crypto,Date,console};
 vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(require.resolve('../Web/polaroids'),'utf8'),ctx);ctx.Polaroids=ctx.window.Polaroids;
 vm.runInContext(fs.readFileSync(require.resolve('../Web/afterHours'),'utf8'),ctx);
 const api=ctx.window.AfterHours;api.sync({book:ledger});api.roster();
 assert.equal(api.storyState().enrolled,true);api.storyHold(true);
 assert(api.storyInvite('cat','read').ok);assert.equal(api.storyState().room,'cat');
 assert.equal(api.storyPortrait('spa').ok,false);assert.equal(sent.length,0,'Five hearts are still required');
 ledger.social.bonds=[edge(5)];api.sync({book:ledger});api.roster();
 const portrait=api.storyPortrait('spa');assert(portrait.ok&&portrait.pending);
 const shot=JSON.parse(sent.find(v=>v.op==='collectPhoto').value);
 assert.equal(shot.room,'spa');assert.equal(shot.a.id,a);assert.equal(shot.b.id,b);assert.equal(shot.manual,true);
 assert.equal(ledger.polaroids,undefined,'Only native confirmation may add a real photo');
 const original=sent.length;
 assert(api.storyMoment('photo',{instant:true}).ok);assert.equal(sent.length,original+1);
 api.tick(.8,true,{phase:'day',weather:'clear'});assert.equal(sent.length,original+1,'Skipping must not fire the shutter twice');
 assert(api.storyMoment('plane',{instant:true}).ok);assert.equal(sent.length,original+1);
 // A visible paper plane can start immediately without moving another party or holding the chapter open.
 api.start(ordinary.id,'games');api.tick(0,true,{phase:'day',weather:'clear'});
 const other=api.at('games'),otherBefore=JSON.stringify(other),pair=api.at('cat');
 pair.elapsed=0;pair.since=0;pair.previous=['yarn','read'];pair.transition=3.2;
 const plane=api.storyMoment('plane',{settle:true});
 assert(plane.ok);assert.equal(JSON.stringify(other),otherBefore,'Settling residents must not advance ordinary staff');
 const animation=api.moment('cat');assert(animation&&animation.kind==='plane');assert.equal(animation.age,0);
 assert.equal(sent.length,original+1,'Starting a plane never creates a photo or a relationship reward');
 api.tick(1,false,{phase:'day',weather:'clear'});assert.equal(api.moment('cat'),animation);assert.equal(animation.age,1);
 assert.equal(api.storyHold(false),false,'The chapter may finish while the plane is still visible');
 assert.equal(api.moment('cat'),animation);api.tick(3,true,{phase:'day',weather:'clear'});
 assert.equal(api.moment('cat'),undefined);assert.equal(sent.length,original+1);
 ledger.story.enrolled=false;api.sync({book:ledger});
 assert.equal(api.storyPortrait('spa').ok,false);assert.equal(api.storyInvite('cat').ok,false);
 assert.equal(api.storyState().paired,false);
}
console.log('PASS public invite/hold/state/portrait, native photo acknowledgment, skipped shutter and visible nonblocking paper plane');
