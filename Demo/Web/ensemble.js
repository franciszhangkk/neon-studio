// Original Q cast. A pose is a single painted cel, never a warped illustration.

(() => {
 'use strict';
 const classic = window.drawCrew;
 const rows={codex:0,antigravity:1,cindy:2,deepseek:3};
 const teams=['codex','anti','cindy','deep'];
 const textures={};
 const loaded=Object.keys(crewRects).map(async key=>{
   const sheet=new Image();
   sheet.src=key+'.png';
   await sheet.decode();
   const [w,h]=crewSheetSize[key];
   if(sheet.naturalWidth!==w||sheet.naturalHeight!==h)throw Error('Unexpected sprite sheet: '+key);
   textures[key]=sheet;
 });
 let ready=false;
 window.crewReady=Promise.all(loaded).then(()=>{
   ready=true;
   window.dispatchEvent(new Event('cast-loaded'));
   return true;
 }).catch(error=>{
   console.error(error);
   return false;
 });
 const phase=(v,n)=>Math.floor((v-Math.floor(v))*n);
 const isStride=/^(walk|deliver)(Up|Down)?$/;
 function cel(row,slot,manager,pose,t,cycle){
   const beat=phase(Number.isFinite(cycle)?cycle:t*1.8,8);
   const blink=t>0&&((t+.35*row)%3.6>3.33);
   if(manager){
     if(pose==='dance'){
       if(row===3)return ['whale',[0,3,4,2,1,5,4,1][beat],1];
       return ['leads',row*4+[0,2,2,1,0,3,3,1][beat],1]
     }
     if(row===3)return ['whale',isStride.test(pose)?[3,4,5,4][beat>>1]:pose==='wait'?2:blink?1:0,1];
     if(isStride.test(pose))return ['patrol',row*4+(beat>>1),1];
     return ['leads',row*4+(blink?1:0),1];
   }
   const front=teams[row]+'Move',desk=teams[row]+'Desk';
   // Each conversation owns one column across both sheets, including handoffs.
   if(pose==='sit'||pose==='settle'&&cycle>=.55)return [desk,slot+(blink?5:0),-1];
   if(pose==='wait')return [front,slot+5,-1];
   if(pose==='walkUp'||pose==='deliverUp')return [desk,slot+10+5*(beat>>2),1];
   if(isStride.test(pose))return [front,slot+10+(beat%4<2?0:5),1];
   return [front,slot,-1];
 }
 function parcel(c,x,t){
   const y=-36+Math.round(Math.sin(t*5));
   c.fillStyle='#201633';c.fillRect(x-1,y-1,27,19);
   c.fillStyle='#ffc563';c.fillRect(x,y,25,17);
   c.fillStyle='#fff4cf';c.fillRect(x+1,y+1,23,13);
   for(let i=0;i<6;i++){
     c.fillStyle='#c6734c';c.fillRect(x+2*i,y+i+1,3,2);c.fillRect(x+22-2*i,y+i+1,3,2)
   }
   c.fillStyle='#ee5377';c.fillRect(x+10,y+6,5,5);
 }
  function sparkle(c,x,y,color){
   c.fillStyle=color;
   c.fillRect(x-1,y-5,3,11);c.fillRect(x-5,y-1,11,3);
   c.fillRect(x-2,y-2,5,5);
   c.fillStyle='#fffce0';c.fillRect(x-1,y-1,3,3);
 }
 function flash(c,row,t){
   // A different small cue for each leader: status glint, comet or heart.
   const u=((t+.72*row)%3.6)/3.6;
   if(u<.71||t===0)return;
   const y=-83-Math.floor((u-.71)*46);
   c.save();
   c.globalAlpha=Math.min(1,(u-.71)*16,(1-u)*24);
   if(row===2){
     c.fillStyle='#ff6294';c.fillRect(30,y,5,3);c.fillRect(37,y,5,3);
     c.fillRect(29,y+3,14,4);c.fillRect(31,y+7,10,2);c.fillRect(33,y+9,6,2);c.fillRect(35,y+11,2,2);
     c.fillStyle='#ffd2dc';c.fillRect(31,y+2,3,2);
   }else{
     sparkle(c,36,y,row?'#ffd554':'#71ffff');
     if(row)sparkle(c,45,y+8,'#e687ff')
   }
   c.restore();
 }
 // Height always means crown to sole, including headgear. A fixed hip pivot
 // keeps tablet, tail, raised arm and dangling ponytail from pulling a foot sideways.
 window.drawCrew = function(ctx,x,y,h,slot,pose,t=0,dir=1,cycle,provider='codex',manager=false,cute=true){
   if(!cute&&window.WorkArt&&(pose==='hello'||pose==='pet')){
     const row=rows[provider]??0;
     return window.WorkArt.draw(ctx,x,y,h,slot%3,pose,t,dir,cycle,row,teams[row],textures,classic)
   }
   if(pose==='chair'||!cute)return classic(ctx,x,y,h,slot%3,pose,t,dir,cycle,provider,manager,false);
   if(!ready)return;
   const row=rows[provider]??0;
   if(!manager&&window.WorkArt?.poses.has(pose)){
     window.WorkArt.draw(ctx,x,y,h,slot,pose,t,dir,cycle,row,teams[row],textures);
     return
   }
   const tick=t>0?t+(manager?0:slot*.47+row*.29):0;
   const [sheet,col,facing]=cel(row,slot,manager,pose,tick,cycle);
   const [sx,sy,sw,sh,hip,sole,size]=crewRects[sheet][col];
   const walking=isStride.test(pose), hover=manager&&row===1;
   const step=phase(Number.isFinite(cycle)?cycle:tick*1.8,8);
   const lift=hover?Math.round(5+2*Math.sin(tick*3.6)):
     walking?[0,1,3,2,0,1,3,2][step]:
     pose==='settle'?Math.round(Math.sin(Math.PI*cycle)*3):
     pose==='wait'?Math.max(0,Math.round(4*Math.sin(tick*6))):
     pose==='idle'&&tick>0?Math.round((1+Math.sin(tick*3))*.6):0;
   ctx.save();
   ctx.translate(x,y);
   ctx.scale((dir<0?-1:1)*facing*h/100,h/100);
   if(hover){
     ctx.save();
     ctx.strokeStyle='#52f6ff';ctx.lineWidth=1.8;ctx.shadowColor='#19dfff';ctx.shadowBlur=5;
     ctx.beginPath();ctx.ellipse(0,-1,23,4,0,0,2*Math.PI);ctx.stroke();
     ctx.fillStyle='#b8ffff';ctx.fillRect(-9,3,18,2);
     ctx.restore()
   }
   ctx.translate(0,-lift);
   // Downsample dense cels as a whole. Keep their hand-drawn pixel contours
   // sharp when examining the characters at maximum zoom.
   ctx.imageSmoothingEnabled=h<size;
   if(ctx.imageSmoothingEnabled)ctx.imageSmoothingQuality='high';
   const k=100/size;
   ctx.drawImage(textures[sheet],sx,sy,sw,sh,-hip*k,-sole*k,sw*k,sh*k);
   if(manager&&!walking)flash(ctx,row,tick);
   if(!manager){
     if(pose==='hold')parcel(ctx,-22,tick);
     if(pose==='deliver'||pose==='deliverDown')parcel(ctx,3,tick);
     if(pose==='sit'&&tick>0){
       // Animated key lights between the two seated expressions.
       const pulse=phase(tick/1.17,9);
       ctx.fillStyle=['#7aeaff','#7cffda','#ffaf9e','#9fbaff'][row];
       for(let i=0;i<3;i++)if((pulse+i)%3)ctx.fillRect(-9+i*3,-20,2,1)
     }
   }
   ctx.restore();
 };
})();
