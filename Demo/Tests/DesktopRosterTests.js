'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const app=vm.createContext({window:{},Ambience:require('../Web/ambience')});
for(const file of ['floor','deskStatus','desktopRoster'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web',file+'.js'),'utf8'),app);
app.DeskStatus=app.window.DeskStatus;
const roster=(rows=[],mini=false,requests=[])=>app.desktopRoster({
  book:{parcels:[
    {id:'old',key:'old/2',studio:'b'},{id:'old',key:'old/1',studio:'b'},
    {id:'busy',key:'busy/1',studio:'a'},{id:'seen',key:'seen/1',read:true}
  ],themes:{a:4,b:3},lamps:['a'],roomNames:{a:'画室',b:'工坊'},recent:['a','b']},
  rows,names:{a:'/private/demo/项目 A'}
},mini,()=>({name:'小桃',style:4}),requests);
const lead={id:'busy',studio:'a',source:'codex',turn:'2',state:'working',step:'SECRET',parent:''};
const ask={id:'ask',studio:'a',source:'codex',turn:'3',state:'waiting',waitingKind:'input',parent:'busy'};
const review={...ask,id:'approve',studio:'b',waitingKind:'approval',parent:''};
const city=roster([lead,ask,review]);
const a=city.rooms.find(r=>r.title==='项目 A'),b=city.rooms.find(r=>r.title==='工坊');
assert.equal(a.style,4);assert.equal(a.lamp,true);assert.equal(b.style,3);
assert.equal(a.team[0].label,'等回答');assert.equal(a.team[0].key,'ask/3');
assert.equal(b.team[0].label,'待审批');assert.equal(b.team[0].key,'approve/3');
assert.equal(b.team[1].state,'delivery');assert.equal(b.team[1].key,'old/2');
assert.equal(a.team[1].label,'处理中');
assert.equal(a.team[0].say,undefined);
assert.equal(a.team[1].say,'我还在忙呀');
const focus=roster([{...lead,step:'更新文件',taskFocus:{subject:'气泡',intent:'tune'}}]);
const bubble=focus.rooms.flatMap(r=>r.team).find(p=>p.state==='working');
assert.equal(bubble.say,'我在给大家换新气泡啦');
assert.equal(bubble.brief,'我在换新气泡');
assert(!('taskFocus' in bubble));
assert.equal(roster([{...lead,step:'查看了目录'}]).rooms.flatMap(r=>r.team).find(p=>p.state==='working').say,'我翻了翻目录');
assert.doesNotMatch(JSON.stringify(city),/SECRET|private|old\/1|busy\/1|seen\/1/);
for(const mini of [true,false]){
  const rows=Array.from({length:13},(_,i)=>({...ask,id:'child'+i}));
  const {rooms}=roster([lead,...rows],mini);
  assert(rooms.every(r=>r.team.length<=(mini?2:4)));
  assert.equal(new Set(rooms.flatMap(r=>r.team.map(p=>p.key))).size,15);
  const meeting=roster([lead],mini,[{leadID:'busy',turn:'2',host:'codex'}]);
  assert.equal(meeting.rooms[0].team[0].state,'meeting');
  const resumed=roster([lead],mini);
  const actor=resumed.rooms.flatMap(r=>r.team).find(p=>p.key==='busy/2');
  assert.equal(actor.state,'working');
  assert.equal(actor.slot,4);
}
console.log('PASS live project titles, styles, task actions, follow-ups, delivery grouping, invitations and overflow');
{
 const book={recent:['a','b','c','d'],desks:{a:8},roomNames:{a:'A',b:'B',c:'C',d:'D'},parcels:[]};
 const idle=()=>Array.from(app.desktopRoster({book,rows:[]},false,()=>({}),[]).rooms,r=>r.title).sort();
 assert.deepEqual(idle(),['A','A','B','C']);
 book.deskSelection={a:4};
 assert.deepEqual(idle(),['A','B','C','D'])
}
console.log('PASS desktop idle paging counts selected wings');

{
  const prefs=Object.freeze({weather:'rain',cute:true});
  app.live={rows:[],book:{parcels:[]},prefs};
  app.sim={book:{life:{backdrop:'orbit'}}};
  app.meetingStrategy={requests:()=>[]};
  const snapshot=app.window.studioDesktopSnapshot;
  assert.equal(snapshot(false).prefs.backdrop,'city');
  const owned=app.Ambience.backdrops.slice(1).map(scene=>scene.id);
  for(const backdrop of [...owned,app.Ambience.defaultBackdrop]){
    app.live.book.life={backdrop,owned};
    assert.deepEqual({...snapshot(false).prefs},{...prefs,backdrop});
    assert.deepEqual({...snapshot(true).prefs},prefs);
  }
}
console.log('PASS idle city follows the saved roof only, with legacy fallback and unchanged mini preferences');

const worker=(id,studio=id)=>({id,studio,source:'codex',turn:'1',state:'working'});
const approval=(id,studio=id)=>({...worker(id,studio),state:'waiting',waitingKind:'approval'});
const parcel=(id,studio=id)=>({id,studio,key:id+'/1',source:'codex'});
const scenario=({rows=[],parcels=[],requests=[],roomNames={},recent=[]}={},mini=true)=>
  JSON.parse(JSON.stringify(app.desktopRoster({book:{parcels,roomNames,recent},rows},mini,p=>({name:p.id,style:0}),requests)));
const actors=s=>s.rooms.flatMap(r=>r.team);
const routing=s=>s.rooms.map(r=>[r.title,r.wing,r.priority,r.team.map(p=>[p.key,p.attention,p.priority])]);

for(const mini of [true,false]){
  // A worker-heavy roster occupies several pages. Approvals and unread
  // deliveries must outrank all those offices, even if they arrived last.
  const rows=Array.from({length:7},(_,i)=>worker('working-'+i));
  rows.push(approval('approval-b'),approval('approval-a'));
  const parcels=[parcel('done-b'),parcel('done-a'),{...parcel('read'),read:true}];
  const result=scenario({rows,parcels},mini);
  assert(result.rooms.length>3);
  assert.deepEqual(result.rooms.slice(0,4).map(r=>r.priority),[0,0,2,2]);
  assert.deepEqual(actors(result).filter(p=>p.attention==='approval').map(p=>p.key),['approval-a/1','approval-b/1']);
  assert(actors(result).filter(p=>p.attention==='delivery').every(p=>p.label==='待查收'));
  assert(!actors(result).some(p=>p.key==='read/1'));
  assert.equal(new Set(actors(result).map(p=>p.key)).size,11,'sorting preserves all employee task keys');
  assert.deepEqual(routing(scenario({rows:[...rows].reverse(),parcels:[...parcels].reverse()},mini)),routing(result),
    'equivalent refreshes do not reshuffle tied offices or employees');

  // Split a large office only after its employees are prioritized. This is
  // the case where an approval used to share a later page with busy staff.
  const mixedRows=Array.from({length:7},(_,i)=>worker('worker-'+i,'large'));
  mixedRows.push({...worker('question','large'),state:'waiting',waitingKind:'input'},approval('approval-z','large'),approval('approval-a','large'));
  const mixedParcels=[parcel('done-c','large'),parcel('done-b','large'),parcel('done-a','large')];
  const mixed=scenario({rows:mixedRows,parcels:mixedParcels},mini);
  const team=actors(mixed);
  assert.deepEqual(team.slice(0,2).map(p=>p.attention),['approval','approval']);
  assert.deepEqual(team.map(p=>p.priority),[0,0,1,2,2,2,3,3,3,3,3,3,3]);
  assert(mixed.rooms.every(r=>r.team.length<=(mini?2:4)));
  assert.equal(new Set(team.map(p=>p.key)).size,13);
  assert.deepEqual(routing(scenario({rows:[...mixedRows].reverse(),parcels:[...mixedParcels].reverse()},mini)),routing(mixed));
}
console.log('PASS approvals and deliveries lead multi-page offices and split wings, with stable employee routing');

{
  // Event identity includes the attention type, not merely alert count or
  // task key: input -> approval on the same turn remains a fresh priority.
  const base=Array.from({length:5},(_,i)=>worker('busy-'+i));
  const input={...worker('same-task','answers'),state:'waiting',waitingKind:'input'};
  const initial=scenario({rows:[...base,input]});
  const escalated=scenario({rows:[...base,{...input,waitingKind:'approval'}]});
  assert.equal(actors(initial)[0].key,actors(escalated)[0].key);
  assert.equal(actors(initial)[0].attention,'input');
  assert.equal(actors(escalated)[0].attention,'approval');
  assert.equal(escalated.rooms[0].priority,0);
  const replaced=scenario({rows:[...base,approval('replacement','answers')]});
  assert.equal(actors(replaced).filter(p=>p.attention).length,1);
  assert.equal(actors(replaced)[0].key,'replacement/1');
  assert(!actors(replaced).some(p=>p.key==='same-task/1'));

  const running=scenario({rows:[...base,worker('finishing','finished')]});
  const finished=scenario({rows:base,parcels:[parcel('finishing','finished')]});
  assert.equal(actors(running).find(p=>p.key==='finishing/1').attention,'');
  assert.equal(actors(finished)[0].key,'finishing/1');
  assert.equal(actors(finished)[0].attention,'delivery');
  assert.equal(finished.rooms[0].priority,2);
  const read=scenario({rows:base,parcels:[{...parcel('finishing','finished'),read:true}]});
  assert(!actors(read).some(p=>p.key==='finishing/1'));
  assert.equal(read.rooms[0].priority,3,'read deliveries release their priority');
  const restarted=scenario({rows:[...base,{...worker('finishing','finished'),turn:'2'}],parcels:[parcel('finishing','finished')]});
  assert(!actors(restarted).some(p=>p.state==='delivery'),'a new working turn suppresses its stale receipt');
}
{
  const result=scenario({rows:[worker('working','shared'),{...worker('confirm','shared'),state:'waiting'},
    {...worker('input','shared'),state:'waiting',waitingKind:'input'},approval('approval','shared')],
    requests:[{leadID:'working',turn:'1',host:'codex'}],parcels:[parcel('done','shared')]});
  assert.deepEqual(actors(result).map(p=>p.attention),['approval','confirm','input','meeting','delivery']);
  assert.deepEqual(actors(result).map(p=>p.priority),[0,1,1,1,2]);
  const empty=scenario({recent:['empty']});
  assert(empty.rooms.every(r=>r.priority===4));
  const alsoInvited=scenario({rows:[approval('approval','shared')],
    requests:[{leadID:'approval',turn:'1',host:'codex'}]});
  assert.equal(actors(alsoInvited).length,1,'a pending invitation cannot duplicate the waiting employee');
  assert.equal(actors(alsoInvited)[0].attention,'approval');
}
console.log('PASS typed attention transitions, same-count replacements, completed/read tasks and meeting confirmation priority');
