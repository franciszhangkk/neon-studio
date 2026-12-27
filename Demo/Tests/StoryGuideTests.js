'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../Web/onboarding.js'),'utf8');
function boot({seen=[],storyOpen=false,storyActive=storyOpen,simulated=false}={}){
 const nodes=new Map(),events={},writes=[],actions=[],preferences=[],storage=new Map();
 let document;
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.hidden=false;this.dataset={};this.style={};this.attrs={};this.listeners={};this.children=[];this.inert=false;this.isConnected=true;this.scrollHeight=200;this.html='';this.classList={toggle(){},add(){},remove(){},contains(){return false}}}
  set id(v){this._id=v;nodes.set('#'+v,this)}get id(){return this._id}
  set innerHTML(v){this.html=v;this.children=[]}get innerHTML(){return this.html}
  setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}hasAttribute(k){return Object.hasOwn(this.attrs,k)}
  append(...children){for(const c of children){c.parent=this;this.children.push(c)}}prepend(c){c.parent=this;this.children.unshift(c)}
  after(c){this.parent?.append(c)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this)}
  addEventListener(k,v){this.listeners[k]=v}
  querySelector(q){
   if(q.startsWith('#')){if(!nodes.has(q)){const n=new Element();n.id=q.slice(1)}return nodes.get(q)}
   if(q==='[data-onboarding-start]')return this.children.find(c=>c.dataset.onboardingStart)||null;
   if(q==='[data-onboarding-inline]')return this.children.find(c=>c.dataset.onboardingInline)||null;
   if(q==='.panelTitle')return this.title||null;
   if(q.includes('[data-do="archive"]'))return this.archive||null;
   if(q.includes('[data-do="quote"]'))return this.quote||null;
   if(q==='img')return new Element('img');return null;
  }
  querySelectorAll(q){const node=this.querySelector(q);return node?[node]:[]}
  getClientRects(){return this.hidden?[]:[{}]}getBoundingClientRect(){return {left:20,right:360,top:60,bottom:300,width:340,height:240}}
  focus(){document.activeElement=this}scrollIntoView(){}matches(){return false}contains(el){return el===this||this.children.includes(el)}close(){this.open=false}
 }
 const body=new Element('body'),panelNode=new Element();panelNode.id='panel';panelNode.title=new Element('h2');panelNode.title.parent=panelNode;body.append(panelNode);
 const slip=new Element();slip.id='handoffSlip';body.append(slip);
 document={body,activeElement:body,createElement:t=>new Element(t),querySelector:q=>{
  if(q==='[data-onboarding-start]')return panelNode.querySelector(q);
  if(q.startsWith('#panel '))return panelNode.querySelector(q.slice(7));return nodes.get(q)||null;
 },querySelectorAll(q){const n=this.querySelector(q);return n?[n]:[]},addEventListener(k,f){events['document:'+k]=f}};
 const s={document,live:{prefs:{onboarding:{seen}},book:{credits:90,parcels:[],story:{welcome:false},decor:{layout:{}},lamps:[]},online:[],rows:[],discussionStatus:{confirmations:[]}},ready:true,loungeOpen:false,sim:simulated?{}:null,panel:'',selected:'a/1',people:[],deliveries:[],plan:{meetings:[],rooms:[]},render(){},innerWidth:1000,innerHeight:700,clearTimeout(){},setTimeout(){},requestAnimationFrame(f){f()},MutationObserver:class{observe(){}},getComputedStyle:()=>({visibility:'visible'}),localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},replayTimer:null,Duplex:{mode:'both'},DeskStatus:{},Furniture:{layout:()=>({})}};
 s.window=s;s.addEventListener=(k,f)=>{events['window:'+k]=f};s.webkit={messageHandlers:{office:{postMessage:m=>writes.push(m)}}};
 s.StoryCampaign={isOpen:()=>storyOpen,isActive:()=>storyActive,preference:choice=>{preferences.push(choice);s.live.book.story.welcome=true},close(){storyOpen=false;storyActive=false},open(){storyOpen=true;storyActive=true}};
 s.act=(action,key='')=>{
  actions.push([action,key]);
  if(action==='sources')s.panel='sources';
  if(action==='close')s.panel='';
  if(action==='replay')s.sim=s.sim?null:{n:0,book:{parcels:[{key:'lead/lead',read:false}]}};
  if(action==='next')s.sim.n++;
  if(action==='delivery'){s.panel='sample';panelNode.archive=new Element('button')}
 };
 vm.runInNewContext(source,s,{filename:'onboarding.js'});
 const api=s.StudioOnboarding;
 function click(attrs={}){const b=new Element('button');for(const [key,value] of Object.entries(attrs)){if(key==='welcome')b.dataset.welcome=value;else b.setAttribute(key,value)}b.closest=()=>b;nodes.get('#studioOnboarding').listeners.click({target:b})}
 function note(action,host=nodes.get('#onboardingHint')){const b=new Element('button');b.dataset.startNote=action;b.closest=()=>b;host.listeners.click({target:b})}
 return {s,api,nodes,panelNode,writes,actions,preferences,click,note,events,setStoryOpen(v){storyOpen=v;storyActive=v}};
}
{
 const t=boot();t.api.sync();assert(t.api.isOpen);assert.equal(t.nodes.get('#studioOnboarding').dataset.mode,'welcome');
 assert.match(t.nodes.get('#onboardingHome').innerHTML,/连接工作应用/);assert.doesNotMatch(t.nodes.get('#onboardingHome').innerHTML,/learningLayout|下一课/);
 t.click({welcome:'wander'});assert.equal(t.api.isOpen,false);assert.deepEqual(t.preferences,['wander']);assert.deepEqual(t.actions.at(-1),['duplexView','rest']);
 t.api.sync();assert(!t.nodes.get('#onboardingHint').hidden);assert.match(t.nodes.get('#onboardingHint').innerHTML,/打开故事/);t.note('dismiss');
 t.s.live.book.credits=100;t.s.live.book.parcels=[{read:true}];t.s.plan.meetings=[{}];t.s.plan.rooms=[{capacity:4,seated:[1,2,3,4]}];
 for(let i=0;i<5;i++)t.api.sync();assert.equal(t.api.isOpen,false);assert(t.nodes.get('#onboardingHint').hidden);
 assert(!t.writes.some(m=>m.action==='onboardingSeen'&&m.value==='connect'));
 console.log('PASS skippable welcome, immediate optional start note, dismissal and no queued connection/shop/meeting/rest prompts');
}
{
 const t=boot();t.api.sync();t.click({welcome:'work'});assert.deepEqual(t.preferences,['work']);assert.equal(t.s.panel,'sources');assert(!t.api.isOpen);
 t.api.sync();const card=t.panelNode.querySelector('[data-onboarding-start]');assert(card);assert.match(card.innerHTML,/还没有检测到/);
 assert(!t.writes.some(m=>m.action==='onboardingSeen'&&m.value==='connect'),'Opening a connection page is not a completed connection');
 t.s.live.online=['codex'];t.api.sync();assert.match(card.innerHTML,/已检测到 1 个工作应用/);
 t.s.live.disabledSources=['codex'];t.api.sync();assert.match(card.innerHTML,/还没有检测到/);
 t.s.live.disabledSources=[];t.note('work',card);t.api.sync();assert.equal(t.s.panel,'');assert(!t.nodes.get('#onboardingHint').hidden);
 t.note('story');t.api.sync();assert(t.nodes.get('#onboardingHint').hidden);
 t.setStoryOpen(false);t.s.live.book.story.chapter=1;t.api.sync();assert(t.nodes.get('#onboardingHint').hidden);
 const u=boot();u.api.sync();u.events['window:keydown']({key:'Escape',preventDefault(){},stopImmediatePropagation(){}});assert(!u.api.isOpen);assert.deepEqual(u.preferences,['close']);u.api.sync();assert(!u.api.isOpen);
 console.log('PASS connection card tracks actual state, resumes after closing, yields to story and stops once the chapter begins; Escape remains optional');
}
{
 const t=boot({seen:['welcome']});t.s.panel='letter';t.panelNode.archive={};t.api.sync();
 assert.equal(t.panelNode.children.filter(x=>x.dataset.onboardingInline==='delivery').length,1);assert(t.writes.some(m=>m.value==='delivery'));assert(!t.writes.some(m=>m.action==='storyAction'));
 t.api.sync();assert.equal(t.panelNode.children.length,1);t.s.panel='';t.api.sync();t.s.panel='letter';t.s.selected='a/2';t.panelNode.children=[];t.api.sync();assert.equal(t.panelNode.children.length,0);
 const u=boot({seen:['welcome'],simulated:true});u.s.panel='letter';u.panelNode.archive={};u.api.sync();assert.equal(u.panelNode.children.length,0);assert.equal(u.writes.length,0);
 const v=boot({seen:['welcome'],storyOpen:true});v.s.panel='letter';v.panelNode.archive={};v.api.sync();assert.equal(v.panelNode.children.length,0);
 const w=boot({seen:['welcome'],storyActive:true});w.s.panel='letter';w.panelNode.archive={};w.api.sync();assert.equal(w.panelNode.children.length,0);assert.equal(w.writes.length,0);
 const x=boot();x.s.live.book.story.welcome=true;x.api.sync();assert(!x.api.isOpen);assert.equal(x.writes.length,0);
 console.log('PASS delivery advice appears once in real result view, not simulation or active story');
}
{
 const t=boot({seen:['welcome']});t.api.start('shop');assert(t.api.isOpen);t.api.close();t.api.start();
 const html=t.nodes.get('#onboardingHome').innerHTML;assert.match(html,/重新查看起步便笺/);assert.match(html,/空间与生活/);assert.match(html,/生活故事与当前进度/);assert.doesNotMatch(html,/第 \d 章|下一课：/);
 t.api.close();t.s.live.rows=[{state:'waiting'}];t.api.sync();assert(!t.api.isOpen);assert(t.nodes.get('#onboardingHint').hidden);
 const before=JSON.stringify(t.s.live.book);t.s.live.rows=[];t.api.practice('delivery');assert(t.api.isPracticing);assert.equal(t.api.handle('expandDesks','anything'),true);assert.equal(t.api.handle('archive','lead/lead'),false);t.api.close();assert.equal(t.s.sim,null);assert.equal(JSON.stringify(t.s.live.book),before);
 console.log('PASS manual guide remains available, isolated practice unchanged, urgent work not hidden by new teaching');
}
{
 const s={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../Web/guideContent.js'),'utf8'),s);
 const {groups,topics}=s.window.StudioGuideContent;const ids=new Set(topics.map(t=>t.id));assert.equal(ids.size,topics.length);assert(ids.has('story'));assert(ids.has('story-save'));assert(ids.has('story-people'));
 for(const t of topics){assert(groups.includes(t.group));assert(t.steps.length);for(const id of t.related||[])assert(ids.has(id),id)}
 const consumer=fs.readFileSync(require.resolve('../Web/userGuide.js'),'utf8');assert.match(consumer,/'lounge','story',\.\.\.demos/);
 const catalog=require('../Web/storyCatalog.js');const story=topics.find(t=>t.id==='story');
 for(const chapter of catalog.chapters)assert(story.steps.some(step=>step.includes(chapter.title)),chapter.title);
 const manualPath=require.resolve('../../文档/霓虹工作室 · 使用指南.md');
 const manual=fs.readFileSync(manualPath,'utf8');for(const t of topics)assert(manual.includes(t.title),t.title);assert.doesNotMatch(manual,/尚未实现|本方案|待开发|仅为设计/);
 const screenshots=[...manual.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)];
 assert(screenshots.length>0);
 for(const [,src] of screenshots)assert(fs.existsSync(path.resolve(path.dirname(manualPath),src)),src);
 console.log('PASS story guide topics, all eight chapter titles, exported manual and navigable story route');
}

{
 const t=boot({seen:['welcome','tour']});t.api.handle('onboarding','start-note');
 assert(!t.api.isOpen);assert(!t.nodes.get('#onboardingHint').hidden);
 assert.doesNotMatch(t.nodes.get('#onboardingHint').innerHTML,/20 启动金币已到账/);
 t.s.live.book.story.starterCredits=20;t.api.sync();assert.match(t.nodes.get('#onboardingHint').innerHTML,/20 启动金币已到账/);
 t.s.live.rows=[{state:'waiting'}];t.api.sync();assert(t.nodes.get('#onboardingHint').hidden);
 t.s.live.rows=[];t.api.sync();assert(!t.nodes.get('#onboardingHint').hidden);
 t.note('dismiss');t.api.sync();assert(t.nodes.get('#onboardingHint').hidden);
 t.api.handle('onboarding','start-note');t.setStoryOpen(true);t.api.sync();t.setStoryOpen(false);t.s.live.book.story.chapter=1;t.api.sync();assert(t.nodes.get('#onboardingHint').hidden,'Entering story through another route ends a restored start note');
 const u=boot();u.api.sync();u.click({'data-onboard-close':''});u.api.sync();assert(u.nodes.get('#onboardingHint').hidden);
 console.log('PASS start note can be restored from guide, reports only real starter grant, yields to approvals and respects closed welcome');
}
