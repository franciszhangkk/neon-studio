const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const OfficeMotion=require('../Web/motion.js');
const FolderWalk=require('../Web/folderWalk.js');
const from={id:'a',style:1,source:'codex',name:'甲'},to={id:'b',style:3,source:'cindy',name:'乙'};
const request={from,to,studio:'s'};
const rooms=[{id:'s',index:1,span:2}];
const commons=[0,1,2,3].map(index=>({index,conference:index<2,team:[]}));
const row=(p,deskSlot,props={})=>({...p,key:p.id+'/1',turn:'1',state:'waiting',roomIndex:1,studio:'s',deskSlot,...props});
const office=new OfficeMotion();
const create=()=>FolderWalk.create(request,office,rooms,commons);
const valid=w=>w.current(office,rooms,commons);
const point=p=>[p.x,p.y];
function checkTrip(w){
  const poses=new Set(),before=JSON.stringify([...office.people]);
  for(const s of w.path)assert(s.vx===0||s.vy===0);
  do{
    poses.add(w.pose);
    for(const [width,height] of [[352,142],[800,380],[1500,900]]){
      const {x0,y0,scale}=w.view(width,height);
      for(const p of w.pass>=0&&w.pass<1.62?[w,w.desk]:[w]){
        assert((p.x-46)*scale+x0>=0&&(p.x+46)*scale+x0<=width);
        assert((p.y-108)*scale+y0>=0&&(p.y+40)*scale+y0<=height);
      }
    }
    assert(w.y<=709.001||w.y>=995.999||w.x===office.connector);
  }while(w.tick(.016));
  assert(poses.has('idle')&&poses.size>1);
  assert.deepEqual(point(w),[w.path[0].fromX,w.path[0].fromY]);
  assert.equal(before,JSON.stringify([...office.people]));
}
assert.equal(FolderWalk.create({...request,to:from},office,rooms,commons),null);
const archived=create();
assert.equal(archived.y,office.upperHall);
assert.deepEqual(point(archived.desk),[537,474]);
assert.equal(office.people.size,0);
checkTrip(archived);
office.sync([row(from,0),row(to,1)]);
assert(!valid(archived));
const same=create();
assert.deepEqual(point(same),point(office.people.get('a')));
assert.deepEqual(point(same.desk),point(office.people.get('b')));
assert.deepEqual(point(same.end),[627,474]);
checkTrip(same);
// A bubble over the next row used to cover the recipient's name, and a
// label in the neighbouring room was sliced by the right edge of the map.
const camera={x0:266-418*1.885,y0:-602,scale:1.885,width:1320,height:678};
assert(!same.clearLabel(425,301,552,338,camera));
assert(!same.clearLabel(1205,22,1378,55,camera));
assert(!same.clearLabel(1220,115,1304,148,camera));
assert(same.clearLabel(741,22,919,55,camera));
office.sync([row(from,0,{step:'查找文件'}),row(to,1)]);
assert(valid(same));
office.sync([row(from,0),row(to,1,{turn:'2'})]);
assert(!valid(same));
office.sync([row(from,0),row(to,3,{roomIndex:2})]);
const other=create();
assert(other.path.some(s=>s.y===709&&Math.abs(s.vx)===418));
checkTrip(other);
office.sync([row(from,0),row(to,-1,{meetingIndex:0,meetingSeat:0})]);
const meeting=create();
assert(meeting.path.some(s=>s.x===278&&s.fromY===709&&s.y===996));
assert.equal(meeting.end.x,43);
checkTrip(meeting);
office.reset();
office.sync(Array.from({length:8},(_,i)=>row({id:'other'+i},i%4,{roomIndex:i<4?1:2})));
const overflow=create();
assert.equal(overflow.vacancy.sharedIndex,2);
assert.equal(overflow.y,office.lowerHall);
checkTrip(overflow);
office.sync([...office.list,row({id:'taken'},-1,{sharedIndex:2,sharedSeat:0})]);
assert(!valid(overflow));
const still=FolderWalk.create(request,office,rooms,commons,true);
const pose=[still.x,still.y,still.pose,still.pass,still.alpha];
assert(still.tick(.8));
assert.deepEqual([still.x,still.y,still.pose,still.pass,still.alpha],pose);
assert(!still.tick(1));

// Exercise the public scene lifecycle with the actual movement controller
// and a recording canvas. No assets, network or user state are needed.
const noop=()=>{},draws=[],ink=[];
const ctx=new Proxy({globalAlpha:1,measureText:()=>({width:15}),
  fillRect(){ink.push(this.fillStyle)}},{get:(o,k)=>o[k]??noop});
const element=()=>({children:[],style:{setProperty:noop},classList:{toggle:noop,contains:()=>false},
  dataset:{},getContext:()=>ctx,getBoundingClientRect:()=>({width:530,height:240}),
  addEventListener:noop,append:noop,remove:noop,replaceChildren:noop,querySelector:element});
const map=element(),pan={...element(),children:[element(),element()]};
let frame;
const app={OfficeMotion,devicePixelRatio:1,panel:'',employee:noop,
  document:{querySelector:k=>k==='#map'?map:k==='#pan'?pan:element(),createElement:element,hidden:false},
  requestAnimationFrame:f=>frame=f,matchMedia:()=>({matches:false}),Image:class{},ResizeObserver:class{observe(){}},
  WorkRhythm:class{tick(){} get(){}},BreakRoom:class{sync(){} reset(){} tick(){} drawVisitor(){}},
  ArchiveAnimation:class{sync(){} draw(){}},StudioGallery:{advance:noop,office:noop},
  SocialLife:{open:false,focus:noop,tick:noop,draw:noop},RecordPlayer:{silence:noop},
  drawCrew:(...args)=>draws.push(args),drawCityMargins:noop,paintSideCity:noop,busy:()=>true,
  DeskStatus:{action:noop},waitingLabel:noop};
app.window=app;
vm.runInNewContext(['folderWalk','footTraffic','walkSocial','scene'].map(name=>
  fs.readFileSync(require.resolve('../Web/'+name+'.js'),'utf8')).join('\n;'),app);
const {scene}=app;
const sync=(source='live',turn='1',offline=false)=>scene.sync([row(from,0),row(to,1,{turn})],
  {parcels:[]},source,offline,{}, {rooms,commons,meetings:[],leaders:[],leaderColumn:3});
sync();
assert(scene.handoff(request));
frame(120);
assert.equal(draws.length,2);
assert(ink.includes('#ffc43a'));
sync();
assert(scene.handoffActive());
sync('live','2');
assert(!scene.handoffActive());
assert(scene.handoff(request));
sync('replay');
assert(!scene.handoffActive());
assert(scene.handoff(request));
map.onpointerdown({button:0});
assert(!scene.handoffActive());
assert(scene.handoff(request));
for(let i=2;i<=60;i++)frame(i*120);
assert(!scene.handoffActive());
draws.length=0;
frame(7400);
assert.equal(draws.length,2);
assert(draws.every(a=>a[5]==='wait'));
// A participant already on the other floor must never be visible twice.
app.Duplex={mode:'both',guests:[from],frame:noop,get split(){return this.mode==='both'},
  full(){this.mode='work';scene.duplexLayout()},
  action(action,mode){assert.equal(action,'duplexView');this.mode=mode;scene.duplexLayout()}};
scene.duplexLayout();
assert(scene.handoff(request));
assert.equal(app.Duplex.mode,'work');
for(let i=1;i<=60;i++)frame(7400+i*120);
assert(!scene.handoffActive());
assert.equal(app.Duplex.mode,'both');
app.Duplex.guests=[];
assert(scene.handoff(request));
assert.equal(app.Duplex.mode,'both');
app.Duplex.full();
assert(!scene.handoffActive());
sync('replay','1',true);
assert(!scene.handoff(request));
console.log('Folder handoff paths, framing, task isolation, reduced motion and scene lifecycle passed.');
