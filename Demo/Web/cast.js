'use strict';

// Reuse the desk choreography without borrowing actors from the live floor.
// Keep this clock across the panel redraws caused by incoming status updates.
let galleryWork;
function workingCast(teams,seconds){
  if(!galleryWork||seconds<galleryWork.time){
    const actors=teams.flatMap((source,i)=>Array.from({length:5},(_,slot)=>({
      p:{id:'cast-'+slot,source,state:'working'},pose:'sit',x:i*418,station:'desk'
    })));
    galleryWork={actors,clock:new WorkRhythm(),time:seconds}
  }
  const {actors,clock,time}=galleryWork;
  clock.tick(actors,Math.min(.15,seconds-time),true,seconds===0);
  galleryWork.time=seconds;
  return actors.map(a=>clock.get(a))
}

// One row per platform. The preview uses the same outfit indices and stride
// clock as the office, without the supervisors or any live task overlays.
function renderCastFrame(pose='idle', t=0) {
  const canvas=document.querySelector('#castAll');
  if(!canvas)return;
  const width=1540,height=1040,rowHeight=260,feet=226;
  const teams=['codex','antigravity','cindy','deepseek'];
  const positions=[368,626,884,1142,1400];
  if(canvas.width!==width)canvas.width=width;
  if(canvas.height!==height)canvas.height=height;

  // Keep the gradient and the glowing pads on a separate backing surface.
  // Both canvases are released when the gallery closes.
  if(!canvas.castStage){
    const stage=document.createElement('canvas');
    stage.width=width;stage.height=height;
    const g=stage.getContext('2d');
    const disc=(x,y,rx,ry,fill)=>{
      g.fillStyle=fill;
      g.beginPath();g.ellipse(x,y,rx,ry,0,0,2*Math.PI);g.fill();
    };
    const line=(color,weight,...points)=>{
      g.strokeStyle=color;g.lineWidth=weight;g.beginPath();
      g.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
      g.stroke();
    };
    g.lineJoin='round';g.lineCap='round';
    g.fillStyle='#080f20';g.fillRect(0,0,width,height);
    for(const [row,source] of teams.entries()){
      const {title,color}=platforms[source];
      g.save();
      g.translate(0,row*rowHeight);
      const wash=g.createLinearGradient(0,0,width,0);
      wash.addColorStop(0,color+'24');wash.addColorStop(.18,color+'0b');
      wash.addColorStop(1,color+'04');
      g.fillStyle=wash;g.fillRect(0,0,width,rowHeight);
      if(row)line('#394865',2,0,0,width,0);
      line(color+'32',2,238,36,238,224);
      g.save();
      g.shadowColor=color;g.shadowBlur=12;
      line(color,5,16,56,16,204);
      g.restore();

      // Small identifying motifs leave the software names at a readable size.
      g.save();g.translate(126,95);
      if(source==='codex'){
        line(color,6,-17,-15,-35,0,-17,15);
        line(color,6,17,-15,35,0,17,15);
        line('#e4f6ff',5,7,-24,-7,24);
      }else if(source==='antigravity'){
        disc(0,0,19,19,color);
        g.beginPath();g.strokeStyle=color;g.lineWidth=4;
        g.ellipse(0,0,37,10,-.4,0,2*Math.PI);g.stroke();
        line('#d1fff3',4,26,-26,26,-17);
        line('#d1fff3',4,21,-21,31,-21);
      }else if(source==='deepseek'){
        disc(-6,4,26,18,color);
        line(color,6,16,4,28,-4,38,-16,28,-4,20,-20);
        disc(-18,0,3,3,'#16225d');
        line('#e4f6ff',4,-12,-19,-18,-26,-24,-25);
        line('#e4f6ff',4,-9,-20,-5,-28,1,-29);
      }else{
        line(color,5,-27,7,-25,-22,-10,-12,10,-12,25,-22,27,7,18,19,-18,19,-27,7);
        line('#ffe6e7',4,-10,0,-10,5);
        line('#ffe6e7',4,10,0,10,5);
        line(color,3,-3,8,0,10,3,8);
      }
      g.restore();
      g.textAlign='center';g.textBaseline='middle';
      g.font='bold 35px -apple-system, BlinkMacSystemFont, sans-serif';
      g.fillStyle=color;g.fillText(title,126,160,202);

      for(const x of positions){
        const light=g.createRadialGradient(x,feet-72,0,x,feet-72,145);
        light.addColorStop(0,color+'28');light.addColorStop(1,color+'00');
        g.fillStyle=light;g.fillRect(x-129,4,258,rowHeight-8);
        disc(x,feet+5,106,16,'#050a18');
        disc(x,feet+2,105,15,color+'79');
        disc(x,feet,105,14,'#111e34');
        disc(x,feet,98,11,color+'26');
        disc(x,feet-1,71,10,'#04091fcc');
        g.save();g.shadowColor=color;g.shadowBlur=8;
        g.beginPath();g.strokeStyle=color;g.lineWidth=3;
        g.ellipse(x,feet+1,104,15,0,.29*Math.PI,.71*Math.PI);g.stroke();
        g.restore();
        for(const side of [-1,1]){
          g.fillStyle=color;g.fillRect(x+side*91-3,feet-1,6,3);
        }
      }
      g.restore();
    }
    canvas.castStage=stage;
  }

  const ctx=canvas.getContext('2d');
  ctx.drawImage(canvas.castStage,0,0);
  const seconds=Number.isFinite(t)?Math.max(0,t):0;
  const actions=pose==='sit'?workingCast(teams,seconds):null;
  for(const [row,source] of teams.entries()){
    for(const [slot,x] of positions.entries()){
      // Five distinct phases per row, so a team doesn't march in lockstep.
      const cycle=(seconds*1.5+slot*.21+row*.13)%1;
      const work=actions?.[row*5+slot];
      drawCrew(ctx,x,row*rowHeight+feet,210,slot,work?.pose??pose,
        seconds===0?0:(work?.time??seconds),-1,work?.progress??cycle,source,false,true);
    }
  }
}

// The original DeepSeek lineup stays first. Each portrait uses the same
// characters, nicknames and foot anchors as the office and break room.
const portraitSquads={
 deepseek:'深海小队',codex:'机械小队',antigravity:'浮空小队',cindy:'黑猫小队'
};
function teamPortraitsMarkup(){
 return Object.entries(portraitSquads).map(([source,squad])=>{
   const {title,role}=platforms[source];
   const names=[role,...breakCast[source].map(([name])=>name)].join('、');
   return `<canvas id="${source}Team" data-team="${source}" width="1430" height="494" role="img" aria-label="${title} ${squad}，${names}"></canvas>`
 }).join('')
}
function drawTeamPortrait(canvas){
 const source=canvas.dataset.team,{title,role}=platforms[source];
 const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
 g.save();
 g.textAlign='left';
 const wash=g.createLinearGradient(0,0,w,h);
 wash.addColorStop(0,'#172658');wash.addColorStop(.52,'#0d1737');wash.addColorStop(1,'#1c3153');
 g.fillStyle=wash;g.fillRect(0,0,w,h);
 g.fillStyle='#73cfff';g.fillRect(50,47,7,40);
 g.font='bold 40px -apple-system,sans-serif';g.fillStyle='#f4f8ff';
 g.fillText(title,76,83);
 const subtitleX=Math.max(318,76+g.measureText(title).width+30);
 g.font='bold 26px -apple-system,sans-serif';g.fillStyle='#94cffb';
 g.fillText('霓虹工作室   /   '+portraitSquads[source],subtitleX,81);
 for(let i=0;i<58;i++){
   const x=(i*619)%w,y=115+(i*i*47)%264;
   g.beginPath();g.strokeStyle='#78d8ff47';g.lineWidth=2;g.arc(x,y,2+i%7,0,Math.PI*2);g.stroke();
 }
 g.fillStyle='#09122c';g.fillRect(0,382,w,h-382);
 const team=[role,...breakCast[source].map(([name])=>name)];
 team.forEach((name,i)=>{
   const x=i?242+i*211:175,color=i?'#86ceff':'#ffcf67';
   g.fillStyle='#4777be65';g.beginPath();g.ellipse(x,380,i?85:127,16,0,0,Math.PI*2);g.fill();
   g.strokeStyle=color;g.lineWidth=3;g.stroke();
   drawCrew(g,x,380,i?215:270,Math.max(0,i-1),i===3?'wait':'idle',0,i?-1:1,0,source,!i,true);
   g.textAlign='center';g.fillStyle=color;g.font='bold 29px -apple-system,sans-serif';g.fillText(name,x,453);
 });
 g.restore();
}
