'use strict';
// Coordinates are CSS pixels in the scene. This module only chooses a safe
// reading position; it never measures text, changes font size or advances it.
const StorySpeech=(()=>{
 const finite=n=>typeof n==='number'&&Number.isFinite(n);
 const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
 function rectangle(r){
  if(!r)return null;
  const left=finite(r.left)?r.left:r.x,top=finite(r.top)?r.top:r.y;
  const right=finite(r.right)?r.right:finite(left)&&finite(r.width)?left+r.width:NaN;
  const bottom=finite(r.bottom)?r.bottom:finite(top)&&finite(r.height)?top+r.height:NaN;
  return [left,top,right,bottom].every(finite)&&right>left&&bottom>top?{left,top,right,bottom}:null
 }
 const expand=(r,p)=>({left:r.left-p,top:r.top-p,right:r.right+p,bottom:r.bottom+p});
 const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
 function crosses(ax,ay,bx,by,r){
  // Clip the tail segment against a protected rectangle, including its edge.
  let lo=0,hi=1;
  for(const [a,d,min,max] of [[ax,bx-ax,r.left,r.right],[ay,by-ay,r.top,r.bottom]]){
   if(Math.abs(d)<.001){if(a<min||a>max)return false;continue}
   let near=(min-a)/d,far=(max-a)/d;if(near>far)[near,far]=[far,near];
   lo=Math.max(lo,near);hi=Math.min(hi,far);if(lo>hi)return false
  }
  return true
 }
 function layout(input={}){
  const {width:w,height:h,speaker,heads={},bubbleWidth:bw,bubbleHeight:bh,previous}=input;
  const fallback=reason=>({mode:'subtitle',speaker:speaker||'',reason});
  if(![w,h,bw,bh].every(finite)||w<=0||h<=0||bw<=0||bh<=0)return fallback('unmeasured');
  if(!speaker||speaker==='旁白'||!heads[speaker])return fallback('narration');
  // The caller must measure at its normal readable font. Long speech moves
  // to the subtitle band instead of shrinking or hiding part of the sentence.
  if(input.lineCount>2||bh>112)return fallback('long-text');
  if(bw>w-24||bh>h-48||w<300||h<150)return fallback('small-scene');
  const head=rectangle(heads[speaker]);if(!head)return fallback('missing-head');
  const headX=finite(heads[speaker].x)?heads[speaker].x:(head.left+head.right)/2;
  if(headX<8||headX>w-8||head.top<0||head.top>h)return fallback('offscreen-speaker');
  const faces=Object.entries(heads).map(([key,value])=>({key,rect:rectangle(value)})).filter(v=>v.rect);
  const obstacles=(input.obstacles||[]).map(rectangle).filter(Boolean);
  const blocked=[...faces.map(v=>expand(v.rect,7)),...obstacles.map(r=>expand(r,5))];
  const tipX=headX,tipY=head.top-5;
  function candidate(x,y){
   if(![x,y].every(finite))return null;
   const box={left:x,top:y,right:x+bw,bottom:y+bh};
   if(x<12||y<12||box.right>w-12||box.bottom>h-12||box.bottom>tipY-8)return null;
   if(blocked.some(r=>overlaps(box,r)))return null;
   const inset=Math.min(18,bw*.25),tailX=clamp(tipX,x+inset,x+bw-inset),tailY=box.bottom;
   if(Math.abs(tipX-tailX)>Math.min(72,bw*.28)||tipY-tailY>96)return null;
   if(faces.some(v=>crosses(tailX,tailY,tipX,tipY,expand(v.rect,3)))||obstacles.some(r=>crosses(tailX,tailY,tipX,tipY,expand(r,3))))return null;
   return {mode:'bubble',speaker,x,y,width:bw,height:bh,tailX,tailY,tailTipX:tipX,tailTipY:tipY}
  }
  if(previous?.mode==='bubble'&&previous.speaker===speaker&&Math.abs(previous.width-bw)<1&&Math.abs(previous.height-bh)<1){
   const stable=candidate(previous.x,previous.y);if(stable)return stable
  }
  const idealX=clamp(headX-bw/2,12,w-bw-12),idealY=head.top-bh-18;
  const xs=[idealX,clamp(headX-bw*.3,12,w-bw-12),clamp(headX-bw*.7,12,w-bw-12),12,w-bw-12];
  const candidates=[];
  for(const x of new Set(xs)){
   const blockers=blocked.filter(r=>r.left<x+bw&&r.right>x);
   const ys=[idealY,...blockers.map(r=>Math.min(idealY,r.top-bh-6))];
   for(const y of new Set(ys)){
    const result=candidate(x,y);if(result)candidates.push(result)
   }
  }
  candidates.sort((a,b)=>(Math.abs(a.x-idealX)+Math.abs(a.y-idealY)*1.3)-(Math.abs(b.x-idealX)+Math.abs(b.y-idealY)*1.3));
  return candidates[0]||fallback('no-clear-space')
 }
 return {layout};
})();
if(typeof module==='object')module.exports=StorySpeech;
else window.StorySpeech=StorySpeech;
