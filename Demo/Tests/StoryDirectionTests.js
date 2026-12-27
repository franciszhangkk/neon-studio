'use strict';
const assert=require('node:assert/strict');
const catalog=require('../Web/storyCatalog');
const director=require('../Web/storyDirection');
const rooms=new Set(['garden','cat','cafe','games','spa']);
const modes=new Set(),counts=new Set(),signature=new Map();
const baseline={firstRoom:'cat',choices:{}};
let cues=0;
for(const firstRoom of ['cat','cafe'])for(const chapter of catalog.chapters)for(const [choice] of chapter.choices){
 const state={firstRoom,choices:{[chapter.id+':1']:choice}},before=JSON.stringify(state);
 for(let step=0;step<5;step++){
  const scene=director.describe(chapter.id,step,state);
  assert(scene&&rooms.has(scene.room));assert(scene.key);modes.add(scene.mode);
  assert.deepEqual(scene,director.describe(chapter.id,step,state),'Deterministic resume');
  assert.deepEqual(scene.lines.map(({who,text})=>[who,text]),catalog.lines(chapter.id,step,state),'Preserve story and reward facts');
  for(const line of scene.lines){
   cues++;counts.add(line.cast.length);
   assert.equal(new Set(line.cast).size,line.cast.length,'No duplicate actor');
   assert(director.actions.includes(line.action),line.action);
   assert(director.props.includes(line.prop),line.prop);
   if(line.who!=='旁白')assert(line.cast.includes(line.who),'Offstage speaker '+chapter.id+':'+step+' '+line.who);
   for(const who of line.cast){assert(catalog.speakers[who]?.name,'Unknown story actor');assert(line.blocking[who]);assert(director.actions.includes(line.blocking[who].action));}
  }
  assert.deepEqual(scene.ending.cast,scene.lines.at(-1).cast);
  assert.deepEqual(director.cue(chapter.id,step,state,999),scene.lines.at(-1));
  assert.deepEqual(director.cue(chapter.id,step,state,-2),scene.lines[0]);
  if(step<2){
   assert.equal(scene.room,'garden','No locked room before native grant');
  }
 }
 assert.equal(JSON.stringify(state),before,'Director cannot mutate saved state');
 signature.set(chapter.id,Array.from({length:5},(_,step)=>director.describe(chapter.id,step,state)).map(s=>s.mode+':'+s.lines.map(l=>l.action+'/'+l.cast.length).join(',')).join('|'));
}
assert.deepEqual([...counts].sort(),[0,1,2]);assert(modes.size>=4);assert.equal(new Set(signature.values()).size,6,'Acts have distinct staging');
console.log('PASS all six acts and both branches preserve text, ownership order, visible speakers and independent cue snapshots ('+cues+' cues)');
{
 const bbq=director.describe(3,0,baseline);
 assert.equal(bbq.lines[0].cast.length,1);assert(bbq.lines.some(l=>l.cast.length===2),'Partner visibly joins');
 const wind=director.describe(4,3,baseline);assert(wind.lines.some(l=>l.cast.length===0&&l.focus==='prop'),'Wind act has a true object shot');
 assert(director.describe(1,3,baseline).lines.some(l=>Object.values(l.blocking).some(p=>p.action==='pet')));
 assert(director.describe(1,3,{firstRoom:'cafe'}).lines.some(l=>Object.values(l.blocking).some(p=>p.action==='sip')));
 assert(director.describe(6,3,baseline).lines.some(l=>l.action==='photo'));
 console.log('PASS solitude, arrival, object detail and actual cat/cafe/bbq/wind/photo actions follow act content');
}
for(const args of [[0,0],[7,0],[1,-1],[1,5],[1.2,1],[1,NaN]])assert.equal(director.describe(...args),null);
console.log('PASS invalid act beats cannot create an unintended performance');
