'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const DeskStatus=require('../Web/deskStatus');
function load(name,scope){
  scope.window=scope;
  vm.runInNewContext(fs.readFileSync(require.resolve('../Web/'+name),'utf8'),scope,{filename:name})
}
const api={};
load('workFlair',api);
const flair=api.WorkFlair;
const classify=(step,extra={})=>{
  const p=Object.freeze({state:'working',step,...extra});
  return flair.style(p,DeskStatus.action(p))
};
const examples={'读取了文件':'search','检索资料':'search','编译了代码':'code','查看了图片':'art',
 '处理了音视频':'film','校对运镜':'film','运行单元测试':'test','整理调研笔记':'write','加入协作':'team'};
for(const [step,expected] of Object.entries(examples)){
  assert.equal(classify(step),expected);
  for(const flag of [{state:'waiting'},{state:'done'},{state:'unknown'},{manager:true},{unread:true}])assert.equal(classify(step,flag),'');
  for(const pose of ['sip','swivel','walk','hello','pet','wait'])assert.equal(flair.pose(expected,pose,true),pose);
  assert.equal(flair.pose(expected,'sit',false),'sit');
  const frame=t=>{
    const commands=[];
    const g=new Proxy({},{set:(o,k,v)=>{commands.push([k,v]);return true},get:(_,k)=>(...args)=>{assert(args.every(Number.isFinite));commands.push([k,...args])}});
    flair.draw(g,150,190,106,expected,t);return commands
  };
  assert.deepEqual(frame(0),frame(0));
  assert.notDeepEqual(frame(0),frame(0.55))
}
assert.equal(classify('分析任务',{taskFocus:{intent:'cut',subject:'视频'}}),'film');
assert.equal(classify('运行测试',{taskFocus:{intent:'cut',subject:'视频'}}),'test');
assert.equal(classify('分析任务',{title:'视频',log:[{step:'执行测试'}]}),'');
console.log('PASS seven work styles, alerts and gestures, reduced motion and no transcript inference');

// Recreate the page with just the four saved fields. A real browser session
// and a rehearsal must never share writes or depend on localStorage.
const writes=[];
function boot(playMemory,layout){
  const button={dataset:{},classList:{toggle(){}}};
  const b={credits:20,parcels:[],leisure:{},social:{rooms:[]},decor:{layout}};
  const s={live:{prefs:{playMemory},book:b},sim:null,people:[],ready:true,bridge:true,data:()=>s.sim||s.live,
    send:(name,value)=>writes.push([name,value]),$:()=>button,toast:()=>{},panel:'',loungeOpen:false,renderPanel(){},
    escapeText:x=>x,btn:(a,text)=>text,avatar:()=>'',breakCast:{codex:Array.from({length:5},()=>['小满'])}};
  for(const file of ['furniture','floorShop','pastimes'])load(file,s);
  s.Pastimes.sync();
  const act=s.Pastimes.action;
  const page=(tab='wish')=>{act('pastimes',tab);return s.Pastimes.markup(s.data().book)};
  return {s,b,act,page}
}
{
 const {s,act,b,page}=boot('',{garden:{4:1,6:0},cafe:{1:1,6:1}});
 assert.equal(writes.length,0);
 page();act('wishPin','cafe');
 assert.equal(writes.length,0,'Story-locked room cannot be pinned before Act 1 choice');
 act('wishPin','pond');
 assert.deepEqual(writes.at(-1),['playMemory','pond.0.0.0']);
 assert.match(page(),/20 \/ 120 积分/);assert.match(page(),/还差 100 分/);
 b.story={firstRoom:'cat'};
 act('wishPin','cafe');
 assert.deepEqual(writes.at(-1),['playMemory','cafe.0.0.0']);
 assert.match(page(),/20 \/ 60 积分/);assert.match(page(),/还差 40 分/);
 b.decor.layout.garden[6]=2;s.Pastimes.sync();s.Pastimes.sync();
 assert.equal(writes.length,3);
 assert.deepEqual(writes.at(-1),['playMemory','cafe.0.1.0']);
 page('tales');act('wishPage','garden');act('wishEnd','garden');
 assert.deepEqual(writes.at(-1),['playMemory','cafe.0.1.1']);
 assert.equal(b.credits,20)
}
{
 const {s,act,b,page}=boot(writes.at(-1)[1],{});
 b.story={firstRoom:'cat'};
 assert.match(page(),/20 \/ 60 积分/);assert.match(page('tales'),/雏菊书签/);
 b.credits=60;assert.doesNotMatch(page(),/收下回信/);
 b.social.rooms.push('cafe');s.Pastimes.sync();assert.match(page(),/收下回信/);
 act('wishClear');assert.deepEqual(writes.at(-1),['playMemory','.0.1.1']);
 const n=writes.length;
 s.sim={book:{...b,decor:{layout:{games:{2:1,5:2}}},social:{rooms:['games']}}};
 s.Pastimes.sync();page();act('wishPin','pond');page('tales');act('wishPage','games');act('wishEnd','games');
 assert.equal(writes.length,n);s.sim=null;s.Pastimes.sync();assert.match(page('tales'),/1 \/ 5/)
}
console.log('PASS discovery requires placement, recall after restart, live credits untouched and no demo writes');
{
 const {s,b,page}=boot('',{garden:{4:1,6:0}}),start=writes.length;
 assert.equal(s.Pastimes.storyEncounter('garden',{finish:true}),null);
 assert.equal(writes.length,start);
 b.decor.layout.garden[6]=2;
 const tale=s.Pastimes.storyEncounter('garden');
 assert.match(tale.start,/风车停了/);assert.match(tale.end,/花瓣打着旋/);
 assert.deepEqual(writes.at(-1),['playMemory','.0.1.0']);
 const discovered=writes.length;
 s.Pastimes.storyEncounter('garden');assert.equal(writes.length,discovered);
 s.Pastimes.storyEncounter('garden',{finish:true});
 assert.deepEqual(writes.at(-1),['playMemory','.0.1.1']);
 const finished=writes.length;
 s.Pastimes.storyEncounter('garden',{finish:true});assert.equal(writes.length,finished);
 b.decor.layout.garden[6]=0;
 assert.equal(s.Pastimes.storyEncounter('garden',{finish:true}),null);
 assert.match(page('tales'),/雏菊书签/);assert.equal(b.credits,20);
}
console.log('PASS inline campaign encounter requires placed recipe and explicit reading, keeps ending and never repeats the write');
{
 const {s,b,page}=boot('',{}),faces=[];
 s.people=[{id:'only-worker',source:'codex',state:'working'}];b.badges={'only-worker':0};
 s.employee=()=>{throw Error('A real employee must not be assigned an authored wish')};
 s.hobbyFor=()=>{throw Error('A real employee hobby must not assign a wish')};
 s.avatar=p=>{faces.push({...p});return ''};
 const onlyWorker=page(),names=html=>[...html.matchAll(/<strong>(.*?)<\/strong>/g)].map(m=>m[1]);
 assert.equal(names(onlyWorker).filter(n=>n==='小澈').length,4);
 assert.equal(names(onlyWorker).filter(n=>n==='小满').length,4);
 assert.equal((onlyWorker.match(/class="wishRole">故事伙伴/g)||[]).length,8);
 assert.match(onlyWorker,/楼下攒分养成 · 5 层家具奇遇/);
 assert.match(onlyWorker,/故事第 3 幕专属解锁（商店不售）/);assert.match(onlyWorker,/120 积分/);
 s.people=[];b.badges={};assert.deepEqual(names(page()),names(onlyWorker));
 s.people=[{id:'new-a',source:'cindy'},{id:'new-b',source:'antigravity'}];b.badges={'new-a':8,'new-b':9};
 assert.deepEqual(names(page()),names(onlyWorker));
 const story=require('../Web/storyCatalog');
 for(const p of faces){
  const expected=p.name==='小澈'?story.speakers['澈']:story.speakers['满'];
  assert.equal(p.source,expected.source);assert.equal(p.style,expected.style);assert.equal(p.name,expected.name)
 }
}
console.log('PASS eight authored wishes keep four stable voices each, match story identities and never impersonate the real roster');
{
 const {s,b,act,page}=boot('cafe.99.1.1',{}),opened=page();
 assert.match(opened,/我们的共同目标/);assert.match(opened,/小满/);
 assert.match(opened,/故事第 1 幕专属解锁/);
 b.story={firstRoom:'cat'};
 assert.match(page(),/20 \/ 60 积分/);assert.match(page(),/去商店/);
 assert.match(page('tales'),/雏菊书签/);
 const before=writes.length;
 b.social.rooms.push('cafe');s.Pastimes.sync();
 assert.match(page(),/收下回信/);assert.equal(b.credits,20);
 act('wishClear');assert.deepEqual(writes.at(-1),['playMemory','.0.1.1']);
 assert.equal(writes.length,before+1);
 let closed=0;s.StoryCampaign={close:()=>{closed++},isActive:()=>true};
 page();assert.equal(closed,1);
}
console.log('PASS legacy target and discoveries survive voice migration; story grants fulfill wishes without payment and wish navigation pauses the story');
