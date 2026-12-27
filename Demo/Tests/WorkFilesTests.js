'use strict';
const assert=require('node:assert/strict');
const WorkFiles=require('../Web/workFiles.js');

const row=(id,turn,at,extra={})=>({id,turn,at,key:id+'/'+turn,studio:'play',source:'codex',...extra});
const pinned=row('p','old',1,{archiveLabel:'首版 · 人设'});
const current=row('p','now',10,{state:'working',taskFocus:{subject:'气泡'}});
const latest=row('p','turn2',8);
const peer=row('b','other',7,{source:'cindy',state:'waiting'});
const unlabeled=row('a','turn',2);
const unavailable=row('gone','turn',4);
const excluded=[
 row('other','turn',8,{studio:'film'}),row('guest','turn',10,{guest:true}),
 row('sub','turn',9,{parent:'p'}),row('temp','turn',11,{temporary:true})
];
const active=[current,peer,...excluded];
const archive=[latest,pinned,unlabeled,unavailable,...excluded];
const metadata=new Map([
 [current.key,{title:'调整气泡',unavailable:true}],
 [latest.key,{title:'小窗遮挡',topic:'角色设定',excerpt:'小窗里气泡挡住名字。',filenames:['UI-01.png']}],
 [pinned.key,{title:'角色设定',excerpt:'最早的设计。'}],
 [peer.key,{title:'角色设定',unavailable:true}],
 [unlabeled.key,{title:'',topic:'',excerpt:'',unavailable:false}],
 [unavailable.key,{unavailable:true}]
]);
const index=new WorkFiles('play',active,archive,metadata);
assert.deepEqual(index.documents,[latest,unavailable,unlabeled,pinned]);
assert.deepEqual(index.archive,[pinned,latest,unavailable,unlabeled]);
assert.deepEqual([...index.workers.keys()],['p','b','gone','a']);
assert.equal(index.profile('other'),null);
const moved=new WorkFiles('play',[row('m','new',10,{studio:'film'})],[row('m','old',1)]);
assert.equal(moved.documents.length,1);
assert.equal(moved.profile('m'),null);
assert.equal(index.profile('b').status,'waiting');
assert.equal(index.profile('p').status,'working');
assert.equal(index.profile('gone').status,'unknown');
assert.equal(index.profile('p').title,index.profile('b').title);
assert.equal(index.profile('p').now,'正在做 · 调整气泡');
assert.equal(index.profile('p').excerpt,'上次 · 小窗遮挡');
assert.deepEqual(index.profile('p').docs,[latest,pinned]);
assert.equal(index.description(pinned).title,pinned.archiveLabel);
assert.equal(index.description(unlabeled).title,'暂无可用摘要');
assert.equal(index.description(unavailable).title,'点开查看交付');
assert.equal(index.description(latest).files,'UI-01.png');
assert.equal(WorkFiles.matches('Ｕｉ-０１.png  小窗',Object.values(index.description(latest))),true);
assert.equal(WorkFiles.matches('UI-01.png 人设',Object.values(index.description(latest))),false);
assert.equal(WorkFiles.materialKey('doc',latest),'doc/p/turn2');
assert.notEqual(WorkFiles.materialKey('meeting',latest),WorkFiles.materialKey('doc',latest));
assert.equal(new WorkFiles('',active,archive).documents.length,0);
assert.equal(new WorkFiles('film',active,archive).workers.size,1);
const restricted=new WorkFiles('play',[current],[],new Map([[current.key,{unavailable:true}]]));
assert.equal(restricted.profile('p').title,'未命名对话');
assert.equal(restricted.profile('p').now,'');
// The index must not sort the original arrays or mutate the live ledger.
assert.equal(archive[0],latest);
assert.equal(archive[1],pinned);
assert.deepEqual(Object.keys(latest),['id','turn','at','key','studio','source']);
console.log('PASS project scope, recent work vs. pinned archives, missing/duplicate topics, file search and multi-select keys');
