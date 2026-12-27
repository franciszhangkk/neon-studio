'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const catalogSource=fs.readFileSync(require.resolve('../Web/storyCatalog.js'),'utf8');
const directionSource=fs.readFileSync(require.resolve('../Web/storyDirection.js'),'utf8');
const campaignSource=fs.readFileSync(require.resolve('../Web/storyCampaign.js'),'utf8');
const baseStory=()=>({version:1,initialized:true,welcome:true,route:'wander',enrolled:false,noticeShown:false,completed:0,chapter:0,step:0,firstRoom:'',choices:{},actors:[]});
function boot({story={},parcels=[],native=true,simulated=false}={}){
 const stages=[],nodes=new Map(),writes=[],holds=[],invitations=[],reveals=[],actions=[],pastimes=[],timers=new Map(),windowEvents={},documentEvents={};
 let timerID=0,document,inviteResult={ok:true},photoResult={ok:true,shot:{id:'saved-story-shot'}};
 class Element {
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.hidden=false;this.dataset={};this.attrs={};this.listeners={};this.children=[];this.html='';this.textContent='';this.disabled=false;this.classes=new Set();this.classList={toggle:(k,on)=>on?this.classes.add(k):this.classes.delete(k),contains:k=>this.classes.has(k)};}
  set id(v){this._id=v;nodes.set(v,this)}get id(){return this._id}
  set innerHTML(v){this.html=v}get innerHTML(){return this.html}
  setAttribute(k,v){this.attrs[k]=String(v)}
  getAttribute(k){return this.attrs[k]??null}
  append(c){this.children.push(c);c.parent=this}
  addEventListener(k,fn){this.listeners[k]=fn}
  matches(q){return q.split(',').some(part=>{
   part=part.trim().split(/\s+/).at(-1);
   if(part.includes(':not(:disabled)')&&this.disabled)return false;
   part=part.replace(':not(:disabled)','');
   if([...part.matchAll(/:not\(([^)]+)\)/g)].some(m=>this.matches(m[1])))return false;
   part=part.replace(/:not\([^)]+\)/g,'');
   const tag=/^[A-Za-z]+/.exec(part)?.[0];if(tag&&this.tagName!==tag.toUpperCase())return false;
   if([...part.matchAll(/\.([\w-]+)/g)].some(m=>!this.classes.has(m[1])))return false;
   for(const m of part.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g)){
    const value=m[1].startsWith('data-')?this.dataset[m[1].slice(5)]:this.attrs[m[1]];
    if(value===undefined||m[2]!==undefined&&value!==m[2])return false;
   }
   return true
  })}
  closest(q){return this.matches(q)?this:this.parent?.closest(q)||null}
  contains(el){return el===this||!!el&&this.contains(el.parent)}
  querySelectorAll(q){return [...this.html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(m=>{
   const el=new Element('button');el.parent=this;el.disabled=/\bdisabled\b/.test(m[1]);el.textContent=m[2].replace(/<[^>]+>/g,'');
   for(const a of m[1].matchAll(/([\w-]+)="([^"]*)"/g)){el.attrs[a[1]]=a[2];if(a[1].startsWith('data-'))el.dataset[a[1].slice(5)]=a[2]}
   el.classes=new Set((el.attrs.class||'').split(' '));return el
  }).filter(el=>el.matches(q))}
  querySelector(q){if(q==='.storyStageCanvas'&&this.html.includes('class="storyStageCanvas"'))return new Element('canvas');if(q==='.storyPhoto'&&this.html.includes('class="storyPhoto"'))return new Element('canvas');return this.querySelectorAll(q)[0]||null}
  focus(){document.activeElement=this}
  click(){if(!this.disabled)this.parent?.listeners.click?.({target:this})}
 }
 const body=new Element('body'),entry=new Element('button');entry.id='storyButton';body.append(entry);
 const coach=new Element('section');coach.id='studioOnboarding';coach.hidden=true;
 document={body,activeElement:body,createElement:t=>new Element(t),getElementById:id=>nodes.get(id)||null,querySelector:q=>q==='#studioOnboarding:not([hidden])'&&!coach.hidden?coach:null,addEventListener:(k,fn)=>{documentEvents[k]=fn}};
 const s={document,live:{book:{story:{...baseStory(),...story},parcels,polaroids:[],decor:{layout:{garden:{}}}},rows:[],discussionStatus:{confirmations:[]},storyReceipt:{revision:0}},ready:true,sim:simulated?{}:null,panel:'',setTimeout:fn=>{const id=++timerID;timers.set(id,fn);return id},clearTimeout:id=>timers.delete(id),queueMicrotask:fn=>fn(),portraits(){},renderPanel(){},avatar:p=>'<i>'+p.name+'</i>'};
 s.window=s;s.addEventListener=(k,fn)=>{windowEvents[k]=fn};
 if(native)s.webkit={messageHandlers:{office:{postMessage:m=>writes.push(JSON.parse(JSON.stringify(m)))}}};
 s.AfterHours={storyHold:value=>holds.push(value),storyInvite:(room,activity,options)=>{invitations.push({room,activity,options});return {...inviteResult}},storyPortrait:()=>photoResult,storyMoment:()=>({ok:true})};
 s.Duplex={reveal:room=>reveals.push(room)};
 s.StudioGuide={isOpen:false,close(){this.isOpen=false}};s.StudioOnboarding={close:()=>{coach.hidden=true}};
 s.FreeEditor={open:room=>{actions.push(['editor',room]);s.panel='editor'}};
 s.Pastimes={sync:()=>pastimes.push(['sync']),action:(...args)=>pastimes.push(args),storyEncounter:(room,options)=>{pastimes.push(['encounter',room,options]);return {title:'风写的那一页',gift:'雏菊书签'}}};
 s.StoryStage={mount:(c,d,b,o)=>stages.push(['mount',d,b,o]),cue:i=>stages.push(['cue',i]),frame:(...args)=>stages.push(['frame',...args]),settle:()=>stages.push(['settle']),flash:()=>stages.push(['flash']),playMoment:kind=>stages.push(['moment',kind]),clear:()=>stages.push(['clear'])};
 s.Polaroids={render:()=>{}};
 s.act=(action,key)=>{actions.push([action,key]);if(action==='close')s.panel='';else if(action==='replay')s.sim=null;else s.panel=action};
 vm.runInNewContext(catalogSource,s,{filename:'storyCatalog.js'});
 vm.runInNewContext(directionSource,s,{filename:'storyDirection.js'});
 vm.runInNewContext(campaignSource,s,{filename:'storyCampaign.js'});
 const api=s.StoryCampaign,root=nodes.get('storyCampaign');
 function rawClick(action,key=''){
  const button=root.querySelector('[data-story="'+action+'"][data-key="'+key+'"]');
  assert(button,'Missing visible story action '+action+' '+key);button.click();
 }
 function staleClick(action,key=''){const button=new Element('button');button.dataset={story:action,key};button.parent=root;root.listeners.click({target:button})}
 function read(){
  const pages=[root.html];
  for(let guard=0;root.html.includes('data-story="lineNext"')&&guard<12;guard++){rawClick('lineNext');pages.push(root.html)}
  assert(!root.html.includes('data-story="lineNext"'),'Dialogue cannot finish');return pages.join('\n');
 }
 function click(action,key=''){if(!['lineNext','linePrev','settle','close','replay','live'].includes(action))read();if(action==='choose')rawClick('selectChoice',key);rawClick(action,key)}
 function key(type,key='Enter',options={}){
  const event={type,key,target:document.activeElement,defaultPrevented:false,preventDefault(){this.defaultPrevented=true},stopPropagation(){this.propagationStopped=true},...options};
  if(root.contains(event.target))root.listeners[type]?.(event);
  documentEvents[type]?.(event);windowEvents[type]?.(event);return event
 }
 function press(keyName='Enter',options={}){const event=key('keydown',keyName,options);key('keyup',keyName,options);return event}
 function commands(){return writes.filter(m=>m.action==='storyAction').map(m=>JSON.parse(m.value))}
 function acknowledge(status='updated',patch={},message=''){
  const q=commands().at(-1);assert(q,'No story request to acknowledge');
  s.live.book.story={...s.live.book.story,...patch};
  s.live.storyReceipt={revision:s.live.storyReceipt.revision+1,op:q.op,chapter:q.chapter||0,step:q.step||0,status,message};
  api.sync();
 }
 function advanceTo(step,choice){const prior=s.live.book.story;acknowledge('updated',{step,...(choice?{choices:{...prior.choices,[prior.chapter+':'+prior.step]:choice}}:{})})}
 function pendingTimers(){return [...timers.keys()]}
 function timeout(id=pendingTimers().at(-1)){const fn=timers.get(id);assert(fn);timers.delete(id);fn()}
 return {s,api,root,stages,entry,coach,writes,commands,holds,invitations,reveals,actions,pastimes,click,rawClick,staleClick,read,key,press,acknowledge,advanceTo,timeout,pendingTimers,setInvite:r=>{inviteResult=r},setPhoto:r=>{photoResult=r}};
}
function active(chapter,step,extra={}){return boot({story:{completed:chapter-1,chapter,step,enrolled:true,firstRoom:'cat',...extra}})}
function stagedLines(t){return t.stages.filter(x=>x[0]==='mount').at(-1)?.[1].lines.map(x=>x.text).join(' ')||''}
{
 const c=require('../Web/storyCatalog.js');
 assert.equal(c.chapters.length,6);
 assert.deepEqual(c.chapters.map(x=>x.id),[1,2,3,4,5,6]);
 for(const chapter of c.chapters){assert.equal(chapter.beats.length,5);assert.equal(new Set(chapter.choices.map(x=>x[0])).size,chapter.choices.length);for(const lines of chapter.beats){assert(lines.length);for(const [who,text] of lines){assert(c.speakers[who]);assert(text.length)}}}
 assert.equal(c.room(1,{firstRoom:'cafe'}),'cafe');
 assert.equal(c.room(3,{choices:{'3:1':'save'}}),'garden');
 assert.equal(c.activity(3,{choices:{'3:1':'share'}}),'grill');
 assert.equal(c.activity(6,{choices:{'6:1':'quiet'}}),'spa');
 assert.match(c.lines(1,3,{firstRoom:'cat'}).flat().join(' '),/直奔你去了/);
 assert.match(c.lines(1,3,{firstRoom:'cafe'}).flat().join(' '),/撤回/);
 assert.match(c.lines(3,3,{choices:{'3:1':'save'}}).flat().join(' '),/保温/);
 console.log('PASS complete six-act catalog, native-compatible steps, meaningful room branches and act:step choices');
}
{
 const t=boot({story:{initialized:false,welcome:false}});t.api.sync();
 assert.deepEqual(t.commands(),[{op:'bootstrap'}]);
 t.api.preference('wander');assert.equal(t.commands().length,1);
 assert.equal(t.api.current.welcome,false);assert.equal(t.api.current.initialized,false);
 t.acknowledge('updated',{initialized:true});
 assert.deepEqual(t.commands().at(-1),{op:'preference',choice:'wander'});
 assert.equal(t.api.current.welcome,false);
 t.acknowledge('updated',{welcome:true,route:'wander'});t.api.sync();
 assert.equal(t.commands().length,2);assert.equal(t.api.current.route,'wander');
 console.log('PASS bootstrap and welcome preference serialize without losing the user choice or optimistic state');
}
{
 const t=boot();t.api.sync();t.api.open();assert.equal(t.api.isOpen(),true);assert.equal(t.commands().length,0);
 assert.match(t.root.html,/小满留下的便利贴/);t.click('begin','1');
 assert.equal(t.api.current.chapter,0);assert.doesNotMatch(t.root.html,/已解锁：/);assert.match(t.root.html,/正在保存/);
 t.acknowledge('updated',{chapter:1,step:0,enrolled:true});
 assert.equal(t.api.current.chapter,1);t.click('advance');assert.equal(t.api.current.step,0);t.advanceTo(1);t.read();
 assert.match(t.root.html,/先弄个猫屋/);assert.match(t.root.html,/先搭咖啡角/);
 for(const branch of ['cat','cafe']){
  const u=active(1,1,{firstRoom:''});u.api.open();u.click('choose',branch);
  assert.deepEqual(u.commands().at(-1),{op:'advance',chapter:1,step:1,choice:branch});
  assert.doesNotMatch(u.root.html,/已解锁：/);
  u.acknowledge('updated',{step:2,firstRoom:branch,choices:{'1:1':branch}});
  u.read();assert.match(u.root.html,/已解锁：/);assert.equal(u.reveals.at(-1),branch);
  const count=u.commands().length;u.click('invite');
  assert.equal(u.actions.filter(x=>x[0]==='editor').length,0);
  assert.equal(u.invitations.at(-1).room,branch);assert.equal(u.commands().length,count+1);
  assert.equal(u.api.current.step,2);u.advanceTo(3);
  assert.match(u.read(),branch==='cat'?/直奔你去了/:/撤回/);
 }
 console.log('PASS no-task manual entry, five saved beats, actual acknowledgements before grants and default-layout invitations for both branches');
}
{
 const t=boot({parcels:[{key:'old/1',read:true}]});t.api.sync();assert.equal(t.commands().length,0);assert(!t.entry.classes.has('storyNews'));
 t.s.live.book.parcels.push({key:'new/1',read:false});t.api.sync();
 t.s.panel='result';t.s.live.book.parcels[1].read=true;t.api.sync();assert.equal(t.commands().length,0);
 t.s.live.rows=[{state:'waiting'}];t.s.panel='';t.api.sync();assert.equal(t.commands().length,0);
 t.s.live.rows=[];t.api.sync();assert.deepEqual(t.commands().at(-1),{op:'notice'});assert.equal(t.root.hidden,true);
 t.acknowledge('updated',{noticeShown:true});assert(t.entry.classes.has('storyNews'));t.api.sync();assert.equal(t.commands().length,1);
 t.api.open();t.api.close();t.api.sync();assert.equal(t.commands().length,1);assert(!t.entry.classes.has('storyNews'));
 const u=boot({simulated:true});u.api.sync();assert.equal(u.commands().length,0);u.s.live.book.parcels=[{key:'sim/1',read:true}];u.api.sync();u.s.sim=null;u.api.sync();assert.equal(u.commands().length,0);
 const v=boot({story:{completed:1,enrolled:true},parcels:[{key:'x/1',read:false}]});v.api.sync();v.s.live.book.parcels[0].read=true;v.api.sync();assert.equal(v.commands().length,0);
 console.log('PASS only newly observed real archive recommends once; old history, simulation and completed stories do not, with active/urgent UI deferral');
}
{
 const t=active(3,2,{choices:{'3:1':'share'}});t.api.open();t.setInvite({ok:false,reason:'not-enrolled'});t.click('invite');
 assert.equal(t.commands().length,0);assert.equal(t.api.current.step,2);assert.match(t.root.html,/暂时无法邀请/);
 t.setInvite({ok:true});t.click('invite');assert.equal(t.invitations.at(-1).activity,'grill');t.advanceTo(3);
 t.api.close();assert.equal(t.holds.at(-1),false);assert(t.root.hidden);
 t.api.open();assert.equal(t.api.current.step,3);assert.equal(t.holds.at(-1),true);
 console.log('PASS invitation failure preserves progress and scene close releases hold while resuming the saved beat');
}
{
 const t=active(4,3);t.s.live.book.decor.layout.garden={4:1,6:0};t.api.open();t.click('experience');
 assert.equal(t.commands().length,0);assert.equal(t.api.current.step,3);assert.match(t.root.html,/摆回庭院/);assert.equal(t.pastimes.length,0);
 t.s.live.book.decor.layout.garden[6]=2;t.api.sync();assert.doesNotMatch(t.root.html,/先把两件物品摆回庭院/,'Restoring the placed recipe clears the stale error');t.click('experience');
 assert.deepEqual(t.commands().at(-1),{op:'advance',chapter:4,step:3});
 assert(t.pastimes.some(x=>x[0]==='encounter'&&x[1]==='garden'&&x[2].finish===true));assert.equal(t.api.current.step,3);
 assert.match(t.root.html,/class="storyStageCanvas"/);assert(!t.pastimes.some(x=>x[0]==='wishEnd'),'No hidden panel navigation or synthetic clicks');
 t.advanceTo(4);t.read();assert.match(t.root.html,/雏菊书签/);t.click('complete');assert.equal(t.api.current.completed,3);assert.doesNotMatch(t.root.html,/第 4 幕完成/);
 t.acknowledge('updated',{completed:4,chapter:0,step:0});assert.match(t.root.html,/第 4 幕完成/);
 console.log('PASS stored encounter component blocks story action; actual placed recipe and committed completion are required');
}
{
 const t=active(6,3);t.api.open();t.read();const before=t.commands().length;t.staleClick('advance');assert.equal(t.commands().length,before);
 t.click('photo');assert.match(t.root.html,/正在保存这张照片/);assert.equal(t.commands().length,before);
 t.staleClick('advance');assert.equal(t.commands().length,before);assert.doesNotMatch(t.root.html,/class="storyPhoto"/);
 t.s.live.book.polaroids.push({id:'saved-story-shot',room:'spa',manual:true,a:{id:'story:che'},b:{id:'story:man'}});t.api.sync();
 assert.match(t.root.html,/合影已经入柜/);assert.match(t.root.html,/class="storyPhoto"/);t.click('advance');
 assert.deepEqual(t.commands().at(-1),{op:'advance',chapter:6,step:3});t.advanceTo(4);t.click('complete');
 assert.doesNotMatch(t.root.html,/第 6 幕完成/);t.acknowledge('saveFailed',{},'磁盘暂时不能保存');
 assert.equal(t.api.current.chapter,6);assert.equal(t.api.current.step,4);assert.match(t.root.html,/磁盘暂时不能保存/);assert.doesNotMatch(t.root.html,/第 6 幕完成/);
 t.click('complete');t.acknowledge('updated',{completed:6,chapter:0,step:0});assert.match(t.root.html,/第 6 幕完成/);
 assert.equal(t.holds.at(-1),false);
 console.log('PASS shutter is not a saved photo; photograph acknowledgement gates progress and failed completion stays retryable');
}
{
 const t=active(1,1,{firstRoom:''});t.api.open();t.click('choose','cat');t.acknowledge('saveFailed',{},'没有保存');
 assert.equal(t.api.current.step,1);assert.equal(t.api.current.firstRoom,'');assert.doesNotMatch(t.root.html,/已解锁：/);assert.match(t.root.html,/没有保存/);
 t.click('choose','cafe');assert.equal(t.commands().at(-1).choice,'cafe');t.timeout();assert.equal(t.api.current.step,1);assert.match(t.root.html,/还没有收到保存确认/);assert.doesNotMatch(t.root.html,/已解锁：/);
 t.click('choose','cafe');t.acknowledge('updated',{step:2,firstRoom:'cafe',choices:{'1:1':'cafe'}});t.read();assert.match(t.root.html,/已解锁：咖啡厅/);
 const u=boot({story:{completed:4,enrolled:true,firstRoom:'cat',choices:{'1:1':'cat'}}});u.api.open();const data=JSON.stringify(u.s.live.book);
 u.click('replay','1');for(let i=0;i<4;i++)u.click('replayNext');u.read();assert.match(u.root.html,/重温只阅读/);u.click('index');
 assert.equal(u.commands().length,0);assert.equal(JSON.stringify(u.s.live.book),data);assert.equal(u.invitations.length,0);
 console.log('PASS failed or timed-out grants never display success; retries work and completed-act replay never awards or mutates');
}
{
 const t=boot({native:false});t.api.open();assert.match(t.root.html,/Mac 应用/);assert.equal(t.writes.length,0);
 const u=boot({simulated:true});u.api.open();assert.match(u.root.html,/隔离试玩/);assert.equal(u.writes.length,0);u.click('live');assert.equal(u.s.sim,null);assert(u.api.isOpen());
 console.log('PASS preview and simulation cannot write live campaign state');
}
{
 const t=boot({story:{initialized:false,welcome:false}});t.api.sync();t.acknowledge('saveFailed',{},'基础音乐未保存');
 t.api.sync();assert.equal(t.commands().length,1,'A failed bootstrap must not retry continuously on refresh');
 t.api.open();assert.deepEqual(t.commands().at(-1),{op:'bootstrap'});assert.equal(t.commands().length,2);
 t.acknowledge('updated',{initialized:true});assert.doesNotMatch(t.root.html,/基础音乐未保存/);
 const u=boot({story:{initialized:false,welcome:false}});u.api.sync();u.timeout();u.api.open();
 assert.deepEqual(u.commands().at(-1),{op:'bootstrap'});u.acknowledge('saveFailed',{},'稍后重试');
 assert.match(u.root.html,/重试保存基础音乐/);u.click('retryBootstrap');u.acknowledge('updated',{initialized:true});
 assert.doesNotMatch(u.root.html,/重试保存基础音乐/);
 const v=boot({story:{initialized:false,welcome:false}});v.api.sync();v.acknowledge('saveFailed');v.api.preference('work');
 assert.deepEqual(v.commands().at(-1),{op:'bootstrap'});v.acknowledge('updated',{initialized:true});
 assert.deepEqual(v.commands().at(-1),{op:'preference',choice:'work'});v.acknowledge('updated',{welcome:true,route:'work'});
 assert.equal(v.api.current.route,'work');
 console.log('PASS failed bootstrap waits for explicit retry; open, welcome preference and retry control restore free music without refresh loops');
}
{
 const t=active(3,3,{choices:{'3:1':'share'}});t.api.open();
 assert.equal(t.invitations.length,1);assert.equal(t.invitations[0].room,'garden');
 assert.equal(t.commands().length,0,'Restoring a scene must not advance its saved beat');
 t.api.sync();assert.equal(t.invitations.length,1,'Refresh must not repeatedly re-seat the pair');
 let moment;
 t.s.AfterHours.storyMoment=(kind,options)=>{moment={kind,options};return {ok:true}};
 t.click('plane');assert.equal(moment.kind,'plane');assert.equal(moment.options.settle,true);assert.equal(moment.options.instant,undefined);
 assert.match(t.root.html,/纸飞机起飞了/);assert.equal(t.commands().length,0);
 t.api.close();assert.equal(t.holds.at(-1),false);t.api.open();assert.equal(t.invitations.length,2);
 const u=active(3,4);u.setInvite({ok:false,reason:'occupied-or-activity'});u.api.open();
 assert.match(u.root.html,/先从上次的便笺接着读/);assert.equal(u.api.current.step,4);assert.equal(u.commands().length,0);
 console.log('PASS explicit resume restores the saved scene once, busy space preserves progress, paper plane keeps its performance and close releases hold');
}

{
 for(const result of [{ok:false,reason:'occupied-or-activity'},{ok:true,fallback:true,room:'cafe'}]){
  const t=active(3,2,{choices:{'3:1':'share'}});t.api.open();t.setInvite(result);t.click('invite');t.advanceTo(3);
  assert.match(t.root.html,/先记账/);assert.doesNotMatch(t.root.html,/SOP 作废/);
  assert.equal(t.api.current.step,3);assert.equal(t.commands().length,1);
 }
 const t=active(4,3);t.s.live.book.decor.layout.garden={4:1,6:2};t.s.Pastimes.storyEncounter=()=>null;t.api.open();t.click('experience');
 assert.equal(t.commands().length,0);assert.match(t.root.html,/这一页还没有准备好/);
 console.log('PASS full or alternate spaces use honest deferred dialogue; an unready real encounter cannot advance');
}

{
 const t=active(3,0),before=JSON.stringify(t.s.live.book);t.api.open();
 assert.match(t.root.html,/class="storyStageCanvas"/);assert.doesNotMatch(t.root.html,/class="storyLine /);
 assert.doesNotMatch(t.root.html,/data-story="advance"/,'Native advance is unavailable before listening');
 assert.equal(t.stages.filter(x=>x[0]==='mount').at(-1)[1].lines[0].cast.length,1);
 for(let i=0;i<100;i++)t.api.frame(i*10,true);
 assert.equal(t.commands().length,0,'Watching for arbitrary time cannot advance story');
 t.rawClick('settle');assert(t.stages.some(x=>x[0]==='settle'));assert.equal(t.commands().length,0);
 t.rawClick('lineNext');assert.match(t.root.html,/data-speaker="澈"/);assert.equal(t.stages.filter(x=>x[0]==='cue').at(-1)[1],1);
 t.rawClick('linePrev');assert.match(t.root.html,/data-speaker="满"/);assert.equal(t.commands().length,0);
 t.root.focus();assert(t.press('ArrowRight').defaultPrevented);assert.match(t.root.html,/data-speaker="澈"/);
 assert(t.press('ArrowLeft').defaultPrevented);assert.match(t.root.html,/data-speaker="满"/);assert.equal(t.commands().length,0);
 for(let i=0;i<3;i++){t.api.close();assert.equal(t.holds.at(-1),false);t.api.open();}
 assert.equal(JSON.stringify(t.s.live.book),before);assert.equal(t.commands().length,0);
 t.click('advance');assert.equal(t.commands().length,1);assert.equal(t.api.current.step,0,'Only receipt can commit the beat');
 console.log('PASS scene captions, cast entrance, frame time, skip, rewind and repeated reopen never advance or reward an act');
}
{
 for(let chapter=1;chapter<=6;chapter++)for(let step=0;step<=4;step++){
  const t=active(chapter,step);
  if(chapter===6&&step===4)t.s.live.book.polaroids=[{id:'saved-story-shot',room:'spa',manual:true,a:{id:'story:che'},b:{id:'story:man'}}];
  t.api.open();assert.equal(t.root.querySelectorAll('.storyAdvance').length,1,'Opening lacks a unique advance action');
  t.read();const primary=t.root.querySelectorAll('.storyAdvance');assert.equal(primary.length,1,'Node has multiple or missing advance actions');
  const expected=['advance','choose','invite',chapter===6?'photo':'experience','complete'][step];
  assert.equal(primary[0].dataset.story,expected,'Wrong primary action for act '+chapter+' step '+step);
  if(step===1){assert(primary[0].disabled,'Branch has a default confirmation');assert.equal(t.root.querySelectorAll('[data-story="selectChoice"]').length,2)}
 }
 console.log('PASS every act keeps one primary continuation action, with local branch cards and explicit confirmation');
}
{
 const t=active(3,0);t.api.open();assert.notEqual(t.s.document.activeElement.dataset.story,'close','Opening story focuses its close button');t.s.document.body.focus();
 const opening=t.root.html;
 for(const options of [{repeat:true},{isComposing:true},{keyCode:229},{ctrlKey:true},{metaKey:true},{altKey:true}]){
  t.press('Enter',options);assert.equal(t.root.html,opening,'Modified, held or composing Enter advanced the dialogue');
 }
 assert(t.key('keydown').defaultPrevented);const second=t.root.html;assert.notEqual(second,opening,'Enter outside the card did not advance');
 t.key('keydown','Enter',{repeat:true});t.key('keydown');assert.equal(t.root.html,second,'Holding Enter skipped another line');t.key('keyup');
 t.s.document.body.focus();for(let guard=0;t.root.querySelector('[data-story="lineNext"]')&&guard<12;guard++)t.press();
 assert.equal(t.commands().length,0,'Reading dialogue wrote progress');
 t.s.document.body.focus();t.key('keydown');assert.equal(t.commands().length,1);
 t.key('keydown','Enter',{repeat:true});assert.equal(t.commands().length,1,'Held Enter repeated a native write');
 t.advanceTo(1);const chosen=t.root.html;t.key('keydown');assert.equal(t.root.html,chosen,'Saved response unlocked a held Enter');t.key('keyup');
 t.read();assert.equal(t.root.querySelectorAll('.storyAdvance').length,1);assert(t.root.querySelector('.storyAdvance').disabled);
 t.s.document.body.focus();t.press();assert.equal(t.commands().length,1,'Enter chose an unselected branch');
 t.rawClick('selectChoice','share');assert.equal(t.commands().length,1,'Selecting a branch wrote progress');
 assert.equal(t.root.querySelector('.storyAdvance').dataset.story,'choose');assert.equal(t.root.querySelector('.storyAdvance').dataset.key,'share');
 assert.equal(t.root.querySelectorAll('[data-story="selectChoice"][aria-pressed="true"]').length,1,'Branch selection is not announced');
 t.s.document.body.focus();t.press();assert.equal(t.commands().length,2);assert.equal(t.commands().at(-1).choice,'share');
 t.press();assert.equal(t.commands().length,2,'Pending confirmation accepted another Enter');
 console.log('PASS one global Enter advances each line/action once, never selects a default branch, and waits for native confirmation');
}
{
 const t=active(2,0);t.api.open();const opening=t.root.html;
 for(const tag of ['input','textarea','select']){
  const input=t.s.document.createElement(tag);t.root.append(input);input.focus();t.press();assert.equal(t.root.html,opening,'Typing in '+tag+' advanced the story');
 }
 const editable=t.s.document.createElement('div');editable.setAttribute('contenteditable','true');editable.isContentEditable=true;t.root.append(editable);editable.focus();t.press();assert.equal(t.root.html,opening,'Editing text advanced the story');
 t.s.document.body.focus();t.s.panel='sources';t.press();assert.equal(t.root.html,opening,'Connection panel Enter advanced story');t.s.panel='';
 t.s.StudioGuide.isOpen=true;t.press();assert.equal(t.root.html,opening,'Guide Enter advanced story');t.s.StudioGuide.isOpen=false;
 t.rawClick('lineNext');const second=t.root.html,previous=t.root.querySelector('[data-story="linePrev"]');previous.focus();
 assert.equal(t.press().defaultPrevented,false,'Secondary control lost its normal Enter action');assert.equal(t.root.html,second,'Focused back button Enter advanced instead');
 previous.click();assert.match(t.root.html,/data-speaker="满"/,'Back control no longer rewinds');
 t.api.close();const closed=t.root.html;t.s.document.body.focus();t.press();assert.equal(t.root.html,closed);assert.equal(t.commands().length,0);
 console.log('PASS Enter preserves input, IME, secondary controls, other panels and closed-story keyboard behavior');
}
{
 const t=active(2,0);t.api.open();t.click('advance');
 const close=t.root.querySelector('[data-story="close"]');close.focus();
 assert.equal(t.press().defaultPrevented,false,'Pending save steals Enter from an explicitly focused close button');
 assert.equal(t.api.isOpen(),true,'Key handler invoked a secondary control as well as its native action');
 close.click();assert.equal(t.api.isOpen(),false);t.advanceTo(1);assert.equal(t.api.isOpen(),false,'Late receipt reopened a dismissed pending scene');
 const u=active(2,4);u.api.open();u.click('complete');u.timeout();
 assert.equal(u.api.current.chapter,2);assert.match(u.root.html,/还没有收到保存确认/);
 u.root.focus();assert(u.press('ArrowLeft').defaultPrevented,'Timed-out completion blocks keyboard rewind');
 assert(u.root.querySelector('[data-story="lineNext"]'),'Timed-out completion could not return to the previous line');
 assert.equal(u.commands().length,1,'Rewinding retried completion without confirmation');
 console.log('PASS saving preserves explicitly focused secondary actions; a completion timeout restores keyboard review without an extra write');
}
{
 const t=active(4,3);t.api.open();
 const desc=t.stages.filter(x=>x[0]==='mount').at(-1)[1];assert.equal(desc.lines[0].cast.length,0);
 assert.match(t.root.html,/data-speaker="旁白"/);assert.doesNotMatch(t.root.html,/data-story="experience"/);
 t.rawClick('lineNext');assert.match(t.root.html,/data-speaker="满"/);assert.equal(t.commands().length,0);
 t.read();assert.match(t.root.html,/data-story="experience"/);
 console.log('PASS an object-led act shows its empty shot before returning to the speaking actor and interaction');
}
{
 for(let chapter=1;chapter<=2;chapter++)for(const result of [{ok:false,reason:'occupied-or-activity'},{ok:true,fallback:true,room:'cafe'}]){
  const t=active(chapter,2);t.api.open();t.setInvite(result);t.click('invite');
  const choice=result.ok?'deferred_cafe':'deferred_none';
  assert.equal(t.commands().at(-1).choice,choice,'Unavailable activity must be recorded, not implicitly fulfilled');
  t.advanceTo(3,choice);assert.match(t.read(),/先记账/);
  t.api.close();t.api.open();assert.match(stagedLines(t),/先记账/);
  t.click('experience');assert.equal(t.commands().at(-1).choice,choice);t.advanceTo(4,choice);
  assert.match(stagedLines(t),result.ok?/换了地儿/:/先挂墙上/);
  const invited=t.invitations.length;t.api.close();t.setInvite({ok:true});t.api.open();
  assert.equal(t.invitations.length,invited,'Reopening an ending must not silently perform its deferred activity');
  assert.match(t.read(),result.ok?/换了地儿/:/先挂墙上/);
  t.click('complete');t.acknowledge('updated',{chapter:0,step:0,completed:chapter});assert.match(t.root.html,/这次先记在账上/);
  t.click('index');t.click('replay',String(chapter));for(let i=0;i<4;i++)t.click('replayNext');
  assert.match(t.read(),result.ok?/换了地儿/:/先挂墙上/,'Replay rewrote a deferred invitation as a fulfilled date');
 }
 console.log('PASS deferred activities retain honest endings across saves, close/reopen, completion and replay');
}
{
 const t=active(3,2,{choices:{'3:1':'share'}});t.api.open();t.setInvite({ok:false,reason:'occupied-or-activity'});t.click('invite');t.advanceTo(3,'deferred_none');
 t.read();const writes=t.commands().length;t.setInvite({ok:true});t.click('retryInvite');
 assert.equal(t.commands().length,writes,'Retrying a room must not reward or advance the story');
 assert.equal(t.api.current.step,3);assert.doesNotMatch(t.read(),/先记账/);
 t.click('experience');assert.equal(t.commands().at(-1).choice,'fulfilled');t.advanceTo(4,'fulfilled');
 assert.doesNotMatch(t.read(),/先挂墙上|换了地儿/);
 t.api.close();t.api.open();assert.doesNotMatch(t.read(),/先挂墙上|换了地儿/);
 console.log('PASS retrying a freed room performs the activity before its saved fulfilment replaces the earlier deferred record');
}
{
 const t=active(4,2);t.api.open();t.click('invite');
 assert.equal(t.invitations.length,0,'A stored recipe cannot start a pretend discovery');
 assert.equal(t.commands().length,0);assert.equal(t.api.current.step,2);assert.match(t.root.html,/摆回庭院/);
 t.s.live.book.decor.layout.garden={4:1,6:2};t.api.sync();t.click('invite');
 assert.equal(t.invitations.length,1);assert.equal(t.commands().at(-1).step,2);
 console.log('PASS actual placement gates discovery before invitation');
}
{
 const t=boot({story:{completed:6,enrolled:true,firstRoom:'cat'}});t.api.open();t.click('replay','2');
 const before=JSON.stringify(t.s.live.book),writes=t.writes.length;
 for(const action of ['photo','experience','invite','retryInvite','plane','decorate','begin','complete']){
  t.root.listeners.click({target:{closest:()=>({dataset:{story:action,key:'1'},disabled:false})}});
 }
 assert.equal(t.writes.length,writes);assert.equal(JSON.stringify(t.s.live.book),before);
 assert.equal(t.invitations.length,0);assert.equal(t.actions.length,0);
 const u=active(1,1,{firstRoom:''});u.api.open();u.click('choose','cat');u.api.close();
 u.acknowledge('updated',{step:2,firstRoom:'cat',choices:{'1:1':'cat'}});
 assert(u.root.hidden,'An arriving save receipt reopened a dismissed story');
 u.api.open();u.read();assert.match(u.root.html,/已解锁：猫屋/);assert.equal(u.commands().length,1);
 console.log('PASS replay rejects stale live actions, and a choice receipt received while closed is resumed once without reopening or regranting');
}
{
 const t=active(6,3);
 t.s.live.book.polaroids=[
  {id:'auto-games',room:'games',manual:false,a:{id:'story:che'},b:{id:'story:man'}},
  {id:'auto-spa',room:'spa',manual:false,a:{id:'story:che'},b:{id:'story:man'}},
  {id:'manual-cafe',room:'cafe',manual:true,a:{id:'story:che'},b:{id:'story:man'}}
 ];t.api.open();t.read();t.staleClick('advance');
 assert.equal(t.commands().length,0,'An earlier or automatic pair photo was mistaken for the ending');
 assert.doesNotMatch(t.root.html,/class="storyPhoto"/);assert.match(t.root.html,/按快门合影/);
 const u=active(6,4);u.s.live.book.polaroids=t.s.live.book.polaroids;u.api.open();u.read();u.staleClick('complete');
 assert.equal(u.commands().length,0,'Legacy step four must still require the intended actual photograph');
 assert.match(u.root.html,/data-story="photo"/,'A legacy ending has no way to take its missing photograph');
 u.click('photo');u.s.live.book.polaroids.push({id:'saved-story-shot',room:'spa',manual:true,a:{id:'story:che'},b:{id:'story:man'}});u.api.sync();
 u.click('complete');assert.equal(u.commands().at(-1).op,'complete');
 console.log('PASS automatic or other-room photos cannot finish act six; an older ending can recover by taking its actual spa photograph');
}
{
 for(const firstRoom of ['cat','cafe'])for(let chapter=1;chapter<=6;chapter++)for(const step of [0,1]){
  const t=active(chapter,step,{firstRoom});t.api.open();t.api.close();t.api.open();
  const room=t.s.StoryDirection.describe(chapter,step,t.api.current).room;
  assert.equal(t.reveals.at(-1),room,'Before-grant reopen navigated to a future locked room');
  assert.equal(t.commands().length,0);assert.equal(t.api.current.step,step);
 }
 console.log('PASS all before-grant openings and choices resume inside already-owned scene rooms without unlocking rewards or exposing a shop');
}
{
 const t=boot({story:{completed:2,enrolled:true,firstRoom:'cat'}});
 t.s.live.book.credits=10;t.s.live.book.activeDays=2;t.s.live.book.leisure={cat:true};t.s.live.book.social={rooms:[]};
 t.api.open();
 assert.match(t.root.html,/待解锁：解锁咖啡厅且累计 2 个活跃日/);
 assert.doesNotMatch(t.root.html,/data-story="begin"/);
 assert.match(t.root.html,/data-story="shop"/);
 t.staleClick('begin','3');assert.equal(t.commands().length,0,'Locked act sent a begin write');
 t.s.live.book.social.rooms=['cafe'];t.api.sync();
 assert.match(t.root.html,/data-story="begin"/);
 t.click('begin','3');assert.deepEqual(t.commands().at(-1),{op:'begin',chapter:3});
 console.log('PASS locked next act displays clear unlock condition and shop jump, blocks begin while locked, and unlocks live once satisfied');
}
