'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {entries,skyAt}=require('../Web/collection');

// Old receipts still identify their thread and turn even without a serialized key.
const old={id:'lead',turn:'one',studio:'a',at:12.5,read:true,assistants:8};
const receipt=(studio,key,at)=>({studio,key,at,read:false});
const book={themes:{a:1,b:3},roomNames:{a:'设计',b:'设计'},recent:['b'],
 parcels:[receipt('a','lead/two',30),receipt('a','lead/one',20),
   receipt('b','other/one',15),old,receipt('a','lead/one',18)]};
const original=JSON.stringify(book);
const initial=entries(book);
assert.deepEqual(initial,[
 {studio:'a',type:0,level:1,color:'#FF90DD',count:2,firstAt:12.5,next:3},
 {studio:'b',type:1,level:1,color:'#A9A2FF',count:1,firstAt:15,next:3}
]);
assert.equal(JSON.stringify(book),original);
assert.deepEqual(entries({...book,parcels:book.parcels.map(p=>({...p,read:!p.read}))}),initial);
const providers=entries({parcels:[
 {...old,source:'codex'}, {...old,source:'cindy',id:'cindy:lead'},
 {...old,source:'cindy',key:'cindy:lead/one',read:false}
]});
assert.equal(providers.length,1);
assert.equal(providers[0].count,2);
assert.deepEqual(entries(),[]);
assert.deepEqual(entries({themes:{a:0},recent:['a']}),[]);
assert.deepEqual(entries({parcels:[
 null,{},receipt('','1',1),receipt('  ','2',2),receipt(3,'3',3),receipt(null,'4',4),
 receipt('a','  ',5),receipt('a','6',NaN),{studio:'b',at:1,id:'incomplete'},
 {...old,parent:'another'},{...old,state:'failed'},{...old,state:'aborted'}
]}),[]);
const levels={parcels:[]};
for(let n=1;n<=9;n++){
 levels.parcels.unshift(receipt('work','thread/'+n,n));
 const [item]=entries(levels);
 assert.equal(item.level,n<3?1:n<7?2:3);
 assert.equal(item.next,n<3?3:n<7?7:null);
 assert.equal(item.count,n);
 assert.equal(item.firstAt,1)
}

// Every new set starts at 0. Even same-second additions leave older pieces intact.
const shelves={parcels:[],themes:{p0:-1,p1:99}};
for(let i=0;i<14;i++){
 const before=entries(shelves);
 shelves.parcels.unshift(receipt('p'+i,'id/'+i,10+Math.floor(i/3)));
 const all=entries(shelves);
 assert.deepEqual(all.slice(0,i),before);
 assert.equal(all[i].studio,'p'+i);
 assert.equal(all[i].type,i%6);
 assert.match(all[i].color,/^#[0-9A-F]{6}$/)
}
console.log('PASS collection migration, distinct main deliveries, star thresholds, stable acquisition order and batches');

const local=(hour,minute=0)=>new Date(2026,11,17,hour,minute);
for(const [hour,phase] of [[0,'night'],[4,'night'],[5,'dawn'],[7,'dawn'],[8,'day'],
 [16,'day'],[17,'sunset'],[18,'sunset'],[19,'night'],[23,'night']]){
 assert.equal(skyAt(local(hour)).phase,phase);
 assert.equal(skyAt(local(hour,59)).phase,phase)
}
for(const phase of ['dawn','day','sunset','night','auto']){
 assert.deepEqual(skyAt(local(12),phase),{phase:'day',weather:'clear'})
}
assert.deepEqual(skyAt(local(17),'snow'),{phase:'sunset',weather:'snow'});
assert.deepEqual(skyAt(new Date(NaN)),{phase:'night',weather:'clear'});
assert.deepEqual(skyAt(null,'bad'),{phase:'night',weather:'clear'});
assert.deepEqual(skyAt({getTime:123},'snow'),{phase:'night',weather:'snow'});

// A season or clock change must never grant, reset or reroll a selection.
for(let day=1;day<=365;day++)for(let hour=0;hour<24;hour+=3){
 const date=new Date(2026,0,day,hour);
 assert.equal(skyAt(date).weather,'clear');
 for(const weather of ['clear','rain','snow'])assert.equal(skyAt(date,weather).weather,weather)
}

// Test the same global interface and project colors used inside WebKit.
const browser=vm.createContext({window:{}});
for(const file of ['floor','collection']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web/'+file+'.js'),'utf8'),browser)
}
const api=browser.window.StudioCollection;
assert.equal(JSON.stringify(api.entries(book)),JSON.stringify(initial));
assert.equal(JSON.stringify(api.skyAt(local(9))),JSON.stringify(skyAt(local(9))));
console.log('PASS local phase boundaries, no manual time override, weather held across seasons and browser API');
