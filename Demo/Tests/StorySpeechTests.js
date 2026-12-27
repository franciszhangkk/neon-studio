'use strict';
const assert=require('node:assert/strict');
const {layout}=require('../Web/storySpeech.js');
const head=(x,y,width=62,height=64)=>({x,y,left:x-width/2,top:y,right:x+width/2,bottom:y+height,width,height});
const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
const box=r=>({left:r.x,top:r.y,right:r.x+r.width,bottom:r.y+r.height});
function safe(input,result=layout(input)){
 assert(['bubble','subtitle'].includes(result.mode),'Unknown caption mode');
 if(result.mode==='subtitle')return result;
 for(const key of ['x','y','width','height','tailX','tailY','tailTipX','tailTipY'])assert(Number.isFinite(result[key]),'Nonfinite bubble geometry '+key);
 const b=box(result);
 assert(b.left>=0&&b.top>=0&&b.right<=input.width&&b.bottom<=input.height,'Bubble clips the scene');
 for(const face of Object.values(input.heads||{}))assert(!overlaps(b,face),'Bubble covers a face');
 for(const obstacle of input.obstacles||[])assert(!overlaps(b,obstacle.left===undefined?box(obstacle):obstacle),'Bubble covers a control');
 const who=input.heads[input.speaker];
 assert.equal(result.tailTipX,who.x,'Tail points at the wrong person');
 assert(result.tailTipY<=who.top&&result.tailTipY>=who.top-12,'Tail does not terminate over the head');
 assert(result.tailY<=result.tailTipY,'Tail points away from the actor');
 assert(result.tailX>=b.left&&result.tailX<=b.right,'Tail begins outside the bubble');
 return result;
}
const spacious={width:800,height:400,speaker:'澈',heads:{澈:head(260,220),满:head(550,218)},bubbleWidth:250,bubbleHeight:76};
{
 const result=safe(spacious);assert.equal(result.mode,'bubble');
 assert.equal(safe({...spacious,speaker:'满'}).mode,'bubble');
 assert.equal(safe({...spacious,speaker:'旁白'}).mode,'subtitle');
 assert.equal(safe({...spacious,speaker:'未入场'}).mode,'subtitle');
 assert.equal(safe({...spacious,heads:{澈:head(260,220),满:head(550,218),客人:head(410,200)}}).mode,'bubble');
 console.log('PASS overhead dialogue identifies the speaker and protects the full cast; narration has an explicit subtitle fallback');
}
{
 for(const patch of [{width:270},{height:140},{bubbleWidth:790},{bubbleHeight:113},{lineCount:3},{bubbleWidth:NaN},{height:Infinity},{bubbleHeight:0},{heads:{澈:head(-10,200)}},{heads:{澈:head(100,-5)}}])assert.equal(safe({...spacious,...patch}).mode,'subtitle');
 assert.equal(safe({...spacious,height:200,heads:{澈:head(260,70)}}).mode,'subtitle','A short scene must not put a bubble over a face');
 console.log('PASS small windows, long text, unmeasured and offscreen actors use readable subtitles instead of clipping or shrinking');
}
{
 const obstacles=[{left:12,top:12,right:175,bottom:47},{x:650,y:12,width:138,height:40}];
 safe({...spacious,obstacles});
 const blocked={...spacious,obstacles:[{left:0,top:0,right:800,bottom:210}]};
 assert.equal(safe(blocked).mode,'subtitle','A fully obstructed upper stage must not cover controls');
 console.log('PASS room labels and skip controls remain unobscured; occupied space falls back to subtitles');
}
{
 const previous=safe(spacious);
 const moved={...spacious,heads:{...spacious.heads,澈:head(264,221)},previous};
 const next=safe(moved);
 assert.equal(next.mode,'bubble');assert.equal(next.x,previous.x);assert.equal(next.y,previous.y);
 assert.notEqual(next.tailTipX,previous.tailTipX,'Tail failed to follow the small actor motion');
 const far=safe({...spacious,heads:{...spacious.heads,澈:head(690,220)},previous});
 assert(far.mode==='subtitle'||far.x!==previous.x,'A stale bubble remained over a different actor');
 console.log('PASS subtle animation keeps the text stable while its tail follows the speaker; large movement cannot reuse an unsafe placement');
}
{
 let seed=0x74b31e;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32};
 let bubbles=0,subtitles=0;
 for(let i=0;i<512;i++){
  const width=350+random()*850,height=140+random()*500,heads={};
  for(let actor=0;actor<1+i%3;actor++)heads['actor'+actor]=head(25+random()*(width-50),15+random()*(height-80),42+random()*55,45+random()*65);
  const input={width,height,speaker:'actor0',heads,bubbleWidth:140+random()*230,bubbleHeight:36+random()*100,obstacles:[{left:12,top:10,right:130,bottom:42},{left:width-110,top:10,right:width-12,bottom:45}]};
  const result=safe(input);if(result.mode==='bubble')bubbles++;else subtitles++;
 }
 assert(bubbles>30&&subtitles>30,'Fuzz fixtures did not exercise both rendering modes');
 console.log('PASS 512 deterministic scene geometries keep every produced bubble inside the stage and clear of faces and controls');
}
