'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const catalog=require('../Web/storyCatalog'),direction=require('../Web/storyDirection');
const source=fs.readFileSync(require.resolve('../Web/storyStage.js'),'utf8');
const copy=x=>JSON.parse(JSON.stringify(x));
function visibleHeads(snapshot,label){
 for(const actor of snapshot.cast){
  const h=snapshot.heads[actor];assert(h,'Cast head missing: '+actor);
  assert([h.left,h.top,h.right,h.bottom].every(Number.isFinite),'Invalid cast head: '+actor);
  assert(h.left>=-1&&h.top>=-1&&h.right<=snapshot.width+1&&h.bottom<=snapshot.height+1,'Cast face outside scene: '+label+' '+actor+' '+JSON.stringify(h));
 }
}
function boot(){
 const paints=[],sent=[],photos=[];
 const context=()=>new Proxy({createLinearGradient:()=>({addColorStop(){}}),measureText:text=>({width:String(text).length*8})},{get:(o,k)=>o[k]||(()=>{})});
 const canvas=()=>({width:800,height:360,clientWidth:800,clientHeight:360,attrs:{},setAttribute(k,v){this.attrs[k]=v},getContext:context});
 const plan={table:375,bench:{x:418,y:269},pond:{x:425,y:282},scope:{x:620,y:245}};
 const s={console,Map,Set,Math,JSON,Number,Object,Array,document:{createElement:canvas},devicePixelRatio:2,
  StoryCatalog:catalog,StudioGallery:{sky:{phase:'day',weather:'clear',backdrop:'city'}},
  Polaroids:{render:(canvas,photo)=>photos.push(photo.id)},
  Furniture:{layout:(b,room)=>b.decor.layout[room]||{},sprite(){}},
  FreePlan:{read:(book,room,pieces)=>({room,pieces}),build:()=>plan},
  RoofDeck:{seat:(plan,kinds,index)=>[320+index*160,269,index?-1:1],order:()=>[]},
  RoomPlan:{seat:(plan,room,zone,kinds,index)=>[280+index*190,250,index?-1:1],order:()=>[]},
  webkit:{messageHandlers:{office:{postMessage:m=>sent.push(m)}}},
  Rooftop:{draw(g,w,h,t,room,sky,leisure,fx){
   const actors=fx.groups.flatMap(x=>x.visitors),anchors={};
   for(const [i,actor] of actors.entries()){
    const p={x:0,y:0};fx.performance.pose(actor.id,p,plan);
    // Renderer anchors are CSS coordinates; canonical floor positions must
    // scale with this fixture canvas before the story camera can frame them.
    anchors['guest'+i]={x:p.x*w/800,y:p.y*h/360,reach:90*Math.min(w/800,h/360)};
   }
   fx.performance.paint(g,t,{oval(){},bar(){},halo(){},heart(){}});
   paints.push({actors,room,t,fx});return anchors;
  }}
 };
 s.window=s;vm.runInNewContext(source,s,{filename:'storyStage.js'});
 return {s,api:s.StoryStage,canvas:canvas(),paints,sent,photos};
}
const book={credits:0,story:{chapter:3,step:0},decor:{layout:{garden:{1:1}}},leisure:{},life:{backdrop:'city'},social:{rooms:[]}};
{
 const t=boot(),before=JSON.stringify(book),scene=direction.describe(3,0,{firstRoom:'cat'});
 t.api.mount(t.canvas,scene,book,{reduced:false});t.api.frame(0,true,false);
 assert.deepEqual(copy(t.api.snapshot().cast),['满']);assert.equal(t.paints.at(-1).actors.length,1);
 t.api.cue(1);t.api.settle();t.api.frame(.1,true,false);
 const snap=t.api.snapshot();assert.equal(snap.cast.length,2);assert.equal(snap.line,1);assert(snap.settled&&snap.rendered);
 assert.equal(t.paints.at(-1).actors.length,2);
 for(const p of Object.values(snap.actors)){assert(Number.isFinite(p.x)&&Number.isFinite(p.y));assert.equal(p.walking,false)}
 assert.equal(JSON.stringify(book),before);assert.equal(t.sent.length,0,'Rendering cannot send reward or invitation requests');
 t.api.cue(0);assert.equal(t.api.snapshot().cast.length,1);assert.equal(t.api.snapshot().line,0);
 t.api.clear();assert.equal(t.api.snapshot().active,false);assert.equal(t.api.snapshot().rendered,false);
 console.log('PASS actor arrival/removal, explicit settle and view cleanup never mutate or send the ledger');
}
{
 const t=boot(),scene=direction.describe(4,3,{});
 t.api.mount(t.canvas,scene,book,{reduced:true});t.api.frame(15,true,true);
 const snap=t.api.snapshot();assert.equal(snap.cast.length,0);assert.equal(t.paints.at(-1).actors.length,0);assert.equal(snap.focus,'prop');assert(snap.settled);
 assert.equal(t.paints.at(-1).fx.allowVisit,false,'Ambient visitors cannot hijack a chapter');
 t.canvas.clientWidth=600;t.canvas.clientHeight=190;t.api.frame(16,true,true);
 assert.equal(t.api.snapshot().width,600);assert.equal(t.api.snapshot().height,190);
 assert.equal(t.canvas.width,1200);assert.equal(t.canvas.height,380);
 console.log('PASS empty object shot, reduced motion and responsive device-pixel canvas');
}
{
 const t=boot(),scene={key:'future-ensemble',room:'garden',mode:'shared',cast:['满','澈','访客'],actors:{访客:{name:'来访伙伴',source:'cindy',style:2}},
  lines:[{who:'访客',text:'这边还有位置。',cast:['满','澈','访客'],action:'wave',prop:'notes',blocking:{}}]};
 t.api.mount(t.canvas,scene,book,{reduced:true});t.api.frame(0,true,true);
 assert.equal(t.api.snapshot().cast.length,3);assert.equal(t.paints.at(-1).actors.length,3);assert.equal(t.paints.at(-1).actors[2].name,'来访伙伴');
 assert.equal(Object.keys(t.api.snapshot().actors).length,3);
 assert.equal(t.sent.length,0);
 console.log('PASS renderer accepts an explicit future ensemble without a mandatory two-person template');
}
{
 const a=boot(),b=boot(),scene=direction.describe(3,3,{choices:{'3:1':'save'}});
 a.api.mount(a.canvas,scene,book,{reduced:false});a.api.cue(2);a.api.settle();a.api.frame(0,true,false);
 b.api.mount(b.canvas,scene,book,{reduced:true});b.api.cue(2);b.api.frame(10,true,true);
 for(const who of a.api.snapshot().cast){
  const pa=a.api.snapshot().actors[who],pb=b.api.snapshot().actors[who];
  assert.equal(pa.x,pb.x);assert.equal(pa.y,pb.y);assert.equal(pa.action,pb.action);
 }
 assert.equal(a.api.snapshot().line,2);assert.equal(b.api.snapshot().line,2);
 a.api.clear();a.api.mount(a.canvas,scene,book,{reduced:false});a.api.cue(2,{instant:true});a.api.frame(50,true,false);
 assert.equal(a.api.snapshot().line,2);assert.equal(a.sent.length,0);
 console.log('PASS skipping, reduced motion and direct resume reach the same final blocking without replaying actions');
}

{
 const t=boot(),ledger=copy(book),scene=direction.describe(6,4,{});
 t.api.mount(t.canvas,scene,ledger,{reduced:true});t.api.frame(0,true,true);
 assert.equal(t.photos.length,0,'An ending cannot invent a saved photo');
 ledger.polaroids=[{id:'unrelated',room:'spa',manual:true,a:{id:'ordinary:a'},b:{id:'ordinary:b'}},
  {id:'automatic',room:'spa',manual:false,a:{id:'story:che'},b:{id:'story:man'}},
  {id:'another-room',room:'cafe',manual:true,a:{id:'story:che'},b:{id:'story:man'}}];t.api.frame(.1,true,true);assert.equal(t.photos.length,0);
 ledger.polaroids.push({id:'confirmed',room:'spa',manual:true,a:{id:'story:che'},b:{id:'story:man'}});t.api.frame(.2,true,true);assert.deepEqual(t.photos,['confirmed']);
 const before=JSON.stringify(ledger);assert(t.api.playMoment('plane'));t.api.frame(.3,true,true);
 assert.equal(t.api.snapshot().moment.kind,'plane');assert.equal(JSON.stringify(ledger),before);assert.equal(t.sent.length,0);
 for(const count of [0,1,3]){
  const cast=['满','澈','访客'].slice(0,count);
  t.api.mount(t.canvas,{key:'labels-'+count,room:'garden',mode:'shared',cast,lines:[{who:cast[0]||'旁白',cast,action:'talk',prop:'notes',blocking:{}}]},ledger,{reduced:true});
  t.canvas.clientWidth=600;t.canvas.clientHeight=190;t.api.frame(1,true,true);
  const labels=t.api.snapshot().labels;assert.equal(labels.length,count);
  for(const label of labels){assert(label.x-label.width/2>=0);assert(label.x+label.width/2<=600);assert(label.y-12>=0);assert(label.y+12<=190)}
 }
 console.log('PASS only actual saved photos render; visible paper planes stay read-only and 0/1/3 actor labels remain inside the canvas');
}
{
 let checks=0;
 for(const [width,height] of [[800,360],[600,190]])for(const chapter of catalog.chapters)for(const [choice] of chapter.choices){
  const t=boot();t.canvas.clientWidth=width;t.canvas.clientHeight=height;
  const state={firstRoom:'cat',choices:{[chapter.id+':1']:choice}};
  for(let step=0;step<=4;step++){
   const scene=direction.describe(chapter.id,step,state);t.api.mount(t.canvas,scene,book,{reduced:true});
   for(let line=0;line<scene.lines.length;line++){
    t.api.cue(line,{instant:true});t.api.frame(checks++/10,true,true);visibleHeads(t.api.snapshot(),[width,height,chapter.id,step,choice,line].join(':'));
   }
  }
 }
 console.log('PASS every actor head remains inside wide and compact scenes across all chapters, choices and cues ('+checks+' checks), independent of subtitle fallback');
}
{
 // Source-canvas visibility matters: a camera-adjusted anchor can be valid
 // even when the actual actor has already been clipped from the buffer.
 for(const [width,height] of [[1000,540],[600,190]])for(const benchX of [-230,1060]){
  const t=boot();t.canvas.clientWidth=width;t.canvas.clientHeight=height;
  t.s.RoofDeck.seat=(plan,kinds,i)=>[benchX+(i?71:-71),281,i?-1:1];
  const before=JSON.stringify(book),scene=direction.describe(5,0,{});
  t.api.mount(t.canvas,scene,book,{reduced:true});
  for(let line=0;line<scene.lines.length;line++){
   t.api.cue(line,{instant:true});t.api.frame(line,true,true);
   const snap=t.api.snapshot(),k=Math.min(width/928,height/418),left=(width/k-836)/2,floor=height/k-418;
   assert.equal(Object.keys(snap.actors).length,2);
   for(const p of Object.values(snap.actors)){
    assert((left+p.x-60)*k>=4&&(left+p.x+60)*k<=width-4,'Actor clipped horizontally in source canvas');
    assert((floor+p.y-118)*k>=4&&(floor+p.y+28)*k<=height-4,'Actor clipped vertically in source canvas');
   }
   visibleHeads(snap,'extended terrace');
  }
  assert.equal(JSON.stringify(book),before,'Performance moved saved furniture');
 }
 console.log('PASS extended terrace bench uses visible story blocking before camera cropping without changing saved furniture');
}
