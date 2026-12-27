'use strict';
(() => {
 // In the app use the same accents as the project doorplates. The fallback
 // keeps the model usable on its own, without loading the scene renderer.
 const accents=typeof designs==='undefined'
   ?['#60E5FF','#FF90DD','#FFCE72','#A9A2FF','#FF9676']
   :designs.map(d=>d.accent.toUpperCase());
 const text=value=>typeof value==='string'?value.trim():'';

 function entries(book){
   const receipts=book?.parcels;
   if(!Array.isArray(receipts))return [];
   const unique=new Map();
   // The native ledger prepends deliveries. Reading backwards preserves
   // acquisition order when another project arrives in the same second.
   for(let i=receipts.length-1;i>=0;i--){
     const p=receipts[i],studio=text(p?.studio);
     if(!studio||!Number.isFinite(p.at)||p.parent||p.state&&p.state!=='done')continue;
     const key=text(p.key)||(text(p.id)&&text(p.turn)&&p.id+'/'+p.turn);
     if(!key)continue;
     const prior=unique.get(key);
     if(!prior||p.at<prior.at)unique.set(key,{studio,at:p.at})
   }
   const projects=new Map();
   for(const {studio,at} of unique.values()){
     const item=projects.get(studio);
     if(!item)projects.set(studio,{studio,count:1,firstAt:at});
     else{
       item.count++;
       item.firstAt=Math.min(item.firstAt,at)
     }
   }
   return [...projects.values()].sort((a,b)=>a.firstAt-b.firstAt).map(({studio,count,firstAt},index)=>{
     const theme=book.themes?.[studio];
     const color=Number.isInteger(theme)&&accents[theme]||accents[0];
     const level=count>=7?3:count>=3?2:1;
     return {studio,type:index%6,level,color,count,firstAt,next:level===3?null:level===2?7:3}
   })
 }

 // Daylight belongs to the local clock. Weather comes from the active
 // book, with clear skies until the player chooses another forecast.
 function skyAt(date=new Date(),weather='clear'){
   const valid=Object.prototype.toString.call(date)==='[object Date]'&&Number.isFinite(date.getTime());
   const hour=valid?date.getHours():0;
   const phase=hour<5||hour>=19?'night':hour<8?'dawn':hour<17?'day':'sunset';
   return {phase,weather:weather==='rain'||weather==='snow'?weather:'clear'}
 }

 const api={entries,skyAt};
 if(typeof window==='object')window.StudioCollection=api;
 if(typeof module==='object')module.exports=api
})();
