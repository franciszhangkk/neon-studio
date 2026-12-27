'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict');
const context=vm.createContext({});
context.window=context;
for(const name of ['floor','koiGarden','leisure']){
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web/'+name+'.js'),'utf8'),context);
}
const BreakRoom=vm.runInContext('BreakRoom',context);
const makePlan=()=>vm.runInContext('new FloorPlan()',context);
const actors=new Map();
const book={leisure:{cat:true,garden:true,style:'wisteria',days:15},themes:{p:1},recent:['p'],
 parcels:[{id:'a',read:true,source:'codex'},{id:'b',read:false,source:'codex'}]};
const lookup=id=>({style:0,name:id});
const room=new BreakRoom(false);
const row={source:'codex',studio:'p',turn:'main',style:0,parent:''};
const plan=makePlan();
function update(rows){
  const model=plan.compose({book,names:{}},rows);
  const index=model.commons.length-1;
  assert(model.rooms.every(r=>r.index+r.span<=index));
  room.sync(book,rows,index,'live',lookup)
}
const advance=(s,watch)=>{for(let i=0;i<Math.round(s*20);i++)room.tick(.05,actors,watch)};
update([]);
assert.equal(room.left,1254);
assert(room.start('cat',actors));
advance(1);
assert.equal(room.visit.person.id,'a');
assert.equal(room.visit.y,620);
const working={...row,id:'a',state:'working'};
update([working]);
assert.equal(room.visit,null,'back to work');
assert.equal(working.deskSlot,0);
const waiting={...row,id:'a',state:'waiting',waitingKind:'approval'};
const pending={...row,id:'b',style:1,state:'done',unread:true};
update([waiting,pending]);
assert(room.pool.every(p=>!p.id&&!(p.source==='codex'&&p.style<2)));
assert(room.start('feed',actors));
advance(3);
assert.equal(room.visit.y,417);
const u=room.visit.u,x=room.visit.x;
book.desks={p:16};
update([waiting,pending]);
advance(.1);
// The four project bays are followed by the leaders' room and the lounge.
assert.equal(room.left,418*5);
assert.equal(room.visit.x-x,2*418);
assert(room.visit.u>u);
assert.equal(room.hit(x,417),null);
assert.equal(room.hit(x+2*418,340)[1],'feed');
assert.equal(room.hit(x+2*418,520)[1],'cat');
assert.equal(room.hit(1516,804)[1],'arcade');
assert.equal(room.hit(844,828)[1],'ramen');
assert.equal(waiting.deskSlot,0);
assert.equal(pending.deskSlot,1);
assert.equal(actors.size,0);
advance(8);
assert.equal(room.visit,null);
advance(25);
assert(room.visit,'Ambient break should start');
const quiet=new BreakRoom(true);
quiet.sync(book,[],3,'live',lookup);
for(let i=0;i<100;i++)quiet.tick(.1,actors);
assert.equal(quiet.visit,null);
assert(quiet.start('cat',actors));
quiet.tick(.1,actors);assert.equal(quiet.visit.u,.4);
quiet.reset();
quiet.sync({leisure:{cat:true},parcels:[]},[],3,'live',lookup);
assert(!quiet.start('feed',actors));
assert.equal(quiet.hit(1510,183)[0],'leisureShop');
assert.equal(quiet.hit(1510,510)[1],'cat');
const occupied=Object.keys(vm.runInContext('platforms',context)).flatMap(source=>
 Array.from({length:5},(_,style)=>({source,style,id:source+style,state:'working'})));
const diary=new BreakRoom(false);
const catBook={leisure:{cat:true,catDays:0},parcels:[],credits:10};
const stage=days=>{
 catBook.leisure.catDays=days;
 diary.sync(catBook,occupied,3,'live',lookup)
};
for(const [days,kind,locked] of [[0,'home','yarn'],[1,'yarn','perch'],[3,'perch','friend'],[7,'friend']]){
 stage(days);
 assert.equal(diary.pool.length,0);
 if(locked)assert(!diary.start(locked,actors));
 assert(diary.start(kind,actors));
 diary.tick(2.52,actors,kind);
 assert.equal(diary.visit.u,.42);
 assert.equal(diary.visit.person,undefined);
 diary.sync(catBook,occupied,4,'live',lookup);
 assert.equal(diary.place(kind).x,4*418+209);
 assert.equal(diary.visit.kind,kind);
 assert.equal(diary.visit.u,.42)
}
stage(1);
assert.equal(diary.visit,null);
diary.tick(4,actors);
assert.equal(diary.visit.kind,'yarn');
assert.equal(catBook.credits,10);
quiet.sync(catBook,occupied,3,'live',lookup);
assert(quiet.start('yarn',actors));
quiet.tick(7,actors,'yarn');
assert.equal(quiet.visit.u,.42);
console.log('PASS cat diary milestones, replay, all staff busy and reduced motion');
console.log('PASS visits, in-flight expansion, working and waiting staff, unread results, hit areas and reduced motion');

{
 const pond=new BreakRoom(false);
 const species=context.KoiGarden.species;
 assert.deepEqual(Array.from(species,s=>s.day),[0,3,7,10,15]);
 const record={leisure:{garden:true,style:'wisteria',days:0},credits:10,parcels:[]};
 for(const days of [0,2,3,6,7,9,10,14,15]){
   record.leisure.days=days;
   pond.sync(record,occupied,3,'live',lookup);
   for(const {id,day} of species){
     const guide={fish:id};
     assert.equal(pond.present('koi',actors,guide),day<=days);
     if(day>days)continue;
     pond.tick(2.52,actors,'koi',guide);
     assert.equal(pond.visit.fish,id);
     assert.equal(pond.visit.u,.42);
     assert.equal(pond.visit.person,undefined);
     assert(!pond.present('feed',actors,guide))
   }
 }
 record.leisure.style='sakura';
 pond.sync(record,[],4,'live',lookup);
 const guide={fish:'moon',person:pond.available(actors).find(p=>p.hobby==='feed')};
 assert(pond.present('feed',actors,guide));
 pond.tick(4.2,actors,'feed',guide);
 assert.equal(pond.visit.fish,'moon');
 assert.equal(pond.visit.person,guide.person);
 assert(!pond.present('koi',actors,{fish:'missing'}));
 assert.equal(pond.visit.person,guide.person);
 assert.equal(record.credits,10);
 const reducedPond=new BreakRoom(true);
 reducedPond.sync(record,occupied,3,'live',lookup);
 assert(reducedPond.present('koi',actors,{fish:'gold'}));
 reducedPond.tick(10,actors,'koi',{fish:'gold'});
 assert.equal(reducedPond.visit.u,.42);
 console.log('PASS koi unlock gates, unattended viewing, feeding, style changes and reduced motion')
}

{
 const {hobbyFor,hobbyName}=context;
 const hobbies=['cat','feed','arcade','ramen'];
 assert.deepEqual(hobbies.map(hobbyName),['逗猫','喂鱼','玩街机','吃拉面']);
 const recurring={id:'cindy:thread-01',source:'cindy',style:1};
 assert.equal(hobbyFor(recurring),hobbyFor({...recurring,style:2,name:'改名',turn:'new'}));
 const demo=new BreakRoom(false),empty=new Map();
 const demoBook={leisure:{cat:true,garden:true},parcels:[]};
 const leads=['codex','antigravity','cindy'].map((source,style)=>({source,style,id:source,state:'working'}));
 demo.sync(demoBook,leads,3,'lounge',lookup);
 const offDuty=demo.available(empty);
 assert.equal(offDuty.length,occupied.length-leads.length);
 assert.equal(new Set(offDuty.map(p=>p.name)).size,offDuty.length);
 for(const p of offDuty){
   assert(!p.id && /^[\u4e00-\u9fff]+$/.test(p.name) && !['小澈','阿泽','小葵'].includes(p.name));
   assert(!leads.some(l=>l.source===p.source&&l.style===p.style));
   assert.equal(hobbyFor({source:p.source,style:p.style}),p.hobby)
 }
 demo.sync(demoBook,leads,3,'lounge',lookup);
 assert.deepEqual(demo.available(empty),offDuty);
 for(const kind of hobbies){
   assert(demo.start(kind,empty));
   const first=demo.visit.person;
   assert.equal(first.hobby,kind);
   assert(demo.start(kind,empty));
   assert.notEqual(demo.visit.person.name,first.name,'Rotate between fans of the same activity');
   assert(demo.start(kind,empty,{source:first.source,style:first.style}));
   assert.equal(demo.visit.person.name,first.name)
 }
 const active=demo.visit.person;
 const outgoing=new Map([['finishing',{p:{id:'finishing',source:active.source,style:active.style},retiring:true}]]);
 assert(!demo.available(outgoing).includes(active));
 assert(!demo.start('cat',outgoing,active),'Never substitute a different visitor');
 demo.tick(.01,outgoing);
 assert.equal(demo.visit,null,'A matching actor must take precedence immediately');
 assert(!demo.start('cat',empty,{...active,id:'stale'}));

 const liveRoom=new BreakRoom(false);
 const history={leisure:{cat:true,garden:true,days:0,catDays:0},credits:40,
   looks:{b:1,a:0,c:2,d:3,e:4},parcels:['b','a','a','c','d','e'].map(id=>({id,read:true,source:'codex'}))};
 history.parcels.push({id:'e',read:false,source:'codex'});
 const original=JSON.stringify(history);
 const staff=id=>({style:history.looks[id],name:'员工'+id});
 liveRoom.sync(history,[],3,'live',staff);
 const roster=liveRoom.available(empty);
 assert.deepEqual(Array.from(roster.filter(p=>p.id),p=>p.id),['b','a','c','d']);
 assert(!roster.some(p=>p.source==='codex'&&p.style===4),'A hidden unread turn still owns the look');
 assert.equal(new Set(roster.map(p=>p.source+'/'+p.style)).size,roster.length);
 const requested=roster[1],leaving=new Map([[requested.id,{}]]);
 assert.equal(requested.name,'员工a');
 assert(!liveRoom.start('cat',leaving,requested));
 assert(!liveRoom.start('cat',empty,{source:requested.source,style:requested.style}));
 assert(!liveRoom.start('cat',empty,{...requested,source:'antigravity'}));
 assert(!liveRoom.start('cat',empty,{...requested,style:4}));
 assert(liveRoom.start('ramen',empty,{...requested,name:'伪造'}));
 assert.equal(liveRoom.visit.person.name,'员工a');
 const previous=liveRoom.visit;
 assert(!liveRoom.start('feed',empty,{...requested,id:'stale'}));
 assert.equal(liveRoom.visit,previous);
 liveRoom.sync(history,[{...requested,state:'waiting',waitingKind:'question'}],3,'live',staff);
 assert.equal(liveRoom.visit,null);
 assert(!liveRoom.start('ramen',empty,requested));
 liveRoom.reset();liveRoom.sync(history,[],3,'live',staff);
 const rotation=[];
 for(let i=0;i<1400&&rotation.length<4;i++){
   const before=liveRoom.visit;
   liveRoom.tick(.1,empty);
   const v=liveRoom.visit;
   if(!v||v===before)continue;
   assert(v.person.id && v.person.hobby===v.kind);
   rotation.push(v.kind)
 }
 assert.equal(rotation[0],roster[0].hobby);
 assert.deepEqual(new Set(rotation),new Set(hobbies));
 assert.equal(JSON.stringify(history),original);

 // Inspect the caption layer on a mock canvas without opening the app.
 const still=new BreakRoom(true);
 still.sync(demoBook,leads,3,'lounge',lookup);
 const spoken=[];
 const canvas=new Proxy({fillText:text=>spoken.push(text),measureText:text=>({width:text.length*15})},
   {get:(target,key)=>target[key]??(()=>{})});
 context.drawCrew=()=>{};
 const reactions=vm.runInContext('hobbyReaction',context);
 for(const kind of hobbies){
   const line=reactions[kind][0];
   for(const likes of [true,false]){
     const target=offDuty.find(p=>(p.hobby===kind)===likes);
     assert(still.start(kind,empty,target));
     still.tick(.1,empty,kind);
     spoken.length=0;still.drawVisitor(canvas,0,false);
     assert(spoken.includes(target.name));
     assert.equal(spoken.includes(line),likes)
   }
 }
 delete context.drawCrew;
 console.log('PASS stable hobbies, named visits, actor and unread exclusions, ambient rotation and favorite reactions')
}

// Test the social wing with a real BreakRoom pool. Settle a visit through
// the frame clock so an interruption cannot award an early or stale heart.
{
  const socialRoom=new BreakRoom(false),staff=new Map();
  // Budget for spa 180 + games 150 + cafe 60 + roof 90. This fixture checks
  // duplicate purchases and room boundaries after all four purchases succeed.
  const sample={book:{credits:480,parcels:[],leisure:{}}};
  const dock={dataset:{},querySelectorAll:()=>[]};
  let current;
  Object.assign(context,{
    panel:'',loungeOpen:false,sim:sample,scene:{zoom(){},loungeRoster:()=>socialRoom.available(staff),socialFocus(){}},
    $:()=>dock,StudioGallery:{action(){},sky:{phase:'night',weather:'clear'}},
    data:()=>sample,render(){},renderPanel(){},renderTutorial(){},portraits(){},
    PairArt:{draw(c,t,v){current=v}},btn:()=>'',icon:()=>'',avatar:()=>'',escapeText:v=>v
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web/social.js'),'utf8'),context);
  const life=context.SocialLife,act=life.action;
  socialRoom.sync(sample.book,[],3,'lounge',lookup);
  life.sync(sample);
  const advance=(s,reduced=false)=>{
    for(let i=0;i<Math.round(s*20);i++)life.tick(.05,socialRoom,staff,reduced,'')
  };
  function onScreen(){
    current=null;
    life.draw({save(){},translate(){},restore(){}},0,{},true,0,4);
    return current
  }
  const {social}=sample.book;
  act('social');advance(2.5);
  assert.equal(social.bonds.length,0,'Looking at a pair alone must not change the ledger');
  act('hangout','meal');advance(1.5);
  const employee=onScreen().duo[0];
  staff.set('busy',{p:employee});
  advance(1.1);
  assert.equal(onScreen(),null);
  assert.equal(social.bonds.length,0,'Interrupted by work');
  staff.clear();
  for(const k of ['chat','meal','chat','cheer']){act('hangout',k);advance(2.5,true);assert.equal(onScreen().u,.52)}
  assert.equal(social.bonds[0].points,3);
  act('fit');advance(11,true);
  assert.equal(onScreen(),null,'No unsolicited animation with reduced motion');
  advance(11);
  assert.equal(onScreen().award,false,'Good friends meet on their own');
  advance(3);assert.equal(social.bonds[0].points,3);
  const commons=Array.from({length:4},(_,index)=>({index}));
  for(const [i,k] of ['spa','games','cafe','roof'].entries()){
    act('socialRoom',k);
    assert.equal(life.extend(commons).length,4+Math.ceil(i/2),'Preview is free and temporary');
    act('buildRoom',k);act('buildRoom',k);
    const expanded=life.extend(commons);
    assert.equal(commons.length,4);
    assert.equal(expanded.length,5+Math.floor(i/2));
    assert(expanded[4].reserved&&expanded[4].team.length===0);
    assert.equal(life.hit(418*(4+Math.floor(i/2))+50,210+i%2*259)[1],k)
  }
  assert.equal(sample.book.credits,0);
  assert.equal(life.extend([...commons,{},{}])[6].social[0],'spa','Work expansion moves the social wing');
  assert.equal(life.hit(4*418+30,250),null);
  assert.equal(life.hit(6*418+30,250)[1],'spa');
  console.log('PASS social interruptions, reduced motion, passive meetings, duplicate purchases and moving room boundaries')
}
