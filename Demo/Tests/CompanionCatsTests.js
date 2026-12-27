'use strict';
const assert=require('node:assert/strict');
const cats=require('../Web/companionCats');
const deck=require('../Web/roofDeck');
const free=require('../Web/freePlan');
const traffic=require('../Web/footTraffic');
const BreakPlan=require('../Web/breakPlan');

const leisure={cat:true,catName:'年年',terrace:true,garden:true,scope:true,grill:true};
const roof=['orange','cream','tabby'],work=['tux','snowball','smoke'],owned=[...roof,...work,'calico','lihua','maine','cindy'];
const book={leisure,life:{owned,roof,work}};
assert.deepEqual(cats.groups({leisure}),{roof:['orange'],work:[]});
assert.deepEqual(cats.groups({leisure,life:{owned:['snow'],roof:[],work:[]}}),{roof:['orange'],work:[]});
assert.deepEqual(cats.groups({leisure:{cat:false},life:book.life}),{roof:[],work:[]});
assert.deepEqual(cats.groups({leisure,life:{owned,roof:[],work:[]}}),{roof:[],work:[]});
assert.deepEqual(cats.groups({leisure,life:{owned,roof:['missing','orange',...roof,'calico'],work:[...roof,...work,'calico']}}),{roof,work});
assert.equal(cats.name('orange',leisure),'年年');
assert.equal(new Set(owned.map(id=>cats.name(id,leisure))).size,10);
assert.equal(cats.name('cindy',leisure),'cindy');
assert.equal(cats.name('lihua',leisure),'皮蛋');
assert.equal(cats.name('maine',leisure),'雪糕');
console.log('PASS original cat name, unlock gating, storage, three per floor and no duplicates');

function frame(plan,time,extras={}){
 const queue=[],anchors={};
 cats.roof(null,time,{book,queue,floorClock:time,...extras},plan,anchors,(x,y)=>({x,y}),leisure);
 return queue
}
const pieces={1:1,2:1,3:1};
for(const positions of [{},{pond:[395,285,1],bench:[17,274,1],pot3:[582,215,2]}]){
 const plan=free.make('garden',deck.original,positions,pieces,leisure);
 assert.deepEqual(plan.errors,[]);
 assert.equal(frame(plan,3,{editFree:true}).length,0);
 const moved=new Set();
 let prev;
 for(let i=0;i<600;i++){
   const time=i/12;
   const poses=frame(plan,time);
   assert.deepEqual(poses.map(v=>v.coat),roof);
   traffic.resolve(plan,poses,time);
   for(const p of poses){
     assert(plan.pets.open([p.x,p.y]),'Cat stepped on a solid fixture');
     if(prev){
       const q=prev.find(q=>q.id===p.id);
       const step=Math.hypot(q.x-p.x,q.y-p.y);
       if(step>.1)moved.add(p.coat);
       assert(step<18,'Cat jumped to a different path')
     }
     for(const q of poses)if(q!==p)assert(Math.hypot(q.x-p.x,q.y-p.y)>40,'Cat overlap')
   }
   prev=poses
 }
 assert.equal(moved.size,3);
 assert.deepEqual(frame(plan,33,{reduced:true}).map(p=>[p.x,p.y]),frame(plan,8,{reduced:true}).map(p=>[p.x,p.y]));
 const rests=new Map([['pet:roof:orange',.5]]);
 const coords=q=>q.map(p=>[p.x,p.y]);
 const earlier=coords(frame(plan,4.4)),later=coords(frame(plan,4.9)),held=coords(frame(plan,4.9,{roofRestByCat:rests}));
 assert.deepEqual(held[0],earlier[0]);assert.notDeepEqual(held[0],later[0]);
 assert.deepEqual(held.slice(1),later.slice(1));
}
{
 const s=new BreakPlan();
 s.arrange(.25,false,new Map([['garden',{kind:'pet',b:{id:'pet:roof:smoke'},amount:.25}]]));
 assert.deepEqual([...s.roofRestByCat],[['pet:roof:smoke',.25]]);
}
console.log('PASS three separate walks around original and rotated fixtures, reduced motion and one cat pausing');

const oldLounge=global.CatLounge;
try{
 const coats=[],calls=[];
 global.CatLounge={kitten(_g,_t,p){coats.push(p.coat)},heart(){calls.push('heart')}};
 const g=new Proxy({},{get:(_,k)=>k==='measureText'?()=>({width:22}):()=>{}});
 for(const id of owned)cats.portrait({width:90,height:91,getContext:()=>g},id);
 assert.deepEqual(coats,owned);
 const office=new cats.Office();
 office.sync(book,true);
 office.paint(g,3,2,[],false,.05);
 assert.equal(office.last.length,3);
 for(const cat of office.last)assert.equal(office.hit(cat.x,cat.y-25),cat.coat);
 const id=office.last[1].coat;office.pat(id,3);
 office.paint(g,3.6,2,[],false,.05);
 assert(calls.length);
 const plan=free.make('garden',deck.original,{},pieces,leisure);
 const anchors={},fx={book,queue:[],pats:{tabby:.4}};
 cats.roof(g,2,fx,plan,anchors,(x,y)=>({x,y}),leisure);
 for(const cat of fx.queue)cat.paint();
 for(const [i,k] of ['pet','pet1','pet2'].entries()){
   assert.equal(anchors[k].id,roof[i]);
   assert.equal(anchors[k].x,fx.queue[i].x)
 }
 office.sync({...book,life:{owned,roof,work:[]}},false);
 assert(!office.last.length&&!office.pats.size);
 const newcomers=['maine','lihua'];
 const scales=[];
 const ctx=new Proxy({scale(x){scales.push(x)}},{get:(o,k)=>o[k]||(()=>{})});
 office.sync({leisure,life:{owned,roof:[],work:newcomers}},true);
 office.paint(ctx,0,2,[],true,.05);
 assert.deepEqual(scales,[.74*1.15,.74]);
 assert.equal(office.hit(209,458-57),'maine');
 assert.equal(office.hit(627,458-57),undefined);
 assert.equal(office.hit(627,458-30),'lihua');
 const arrivals={book:{leisure,life:{owned,roof:newcomers,work:[]}},queue:[]};
 cats.roof(ctx,4,arrivals,plan,anchors,(x,y)=>({x,y}),leisure);
 for(const cat of arrivals.queue)cat.paint();
 assert.deepEqual(scales.slice(2),[.94*1.15,.94]);
 assert(anchors.pet.reach>anchors.pet1.reach);
}finally{global.CatLounge=oldLounge}
console.log('PASS ten portraits, Maine Coon size, independent pet gestures, click targets and transfer cleanup');

{
 const previous=global.window;
 try{
   global.window={};
   require('../Web/catLounge');
   const colors=new Set();
   const g=new Proxy({fillRect(...args){
     assert(args.every(Number.isFinite));
     colors.add(this.fillStyle)
   }},{get:(obj,key)=>obj[key]??(()=>{})});
   for(const right of [0,1])for(const sleep of [0,1]){
     colors.clear();
     window.CatLounge.kitten(g,2.35,{coat:'cindy',x:0,y:0,right,sleep,hop:0,stride:1-sleep,swipe:0});
     assert(colors.has('#222129')&&colors.has('#fffef6'));
     assert.equal(colors.has('#ed1647'),!sleep);
     assert.equal(colors.has('#e6e7ef'),!sleep)
   }
 }finally{global.window=previous}
}
console.log('PASS cindy coat, eyes, collar and silver bell in both directions');
