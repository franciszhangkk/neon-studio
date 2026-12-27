'use strict';
// One column spans both the project and the company facilities below.
// The original four desks stay aligned with the office art in every wing.
function paintOfficeColumn(mapArt,index,room,facility,last){
 const c=document.createElement('canvas');c.width=418;c.height=1641;
 const g=c.getContext('2d'),style=room?.style;
 const bounds=[[0,439],[439,388],[827,430],[1257,415]];
 const [sx,sw]=bounds[style>=3?0:style??(last?3:index%3)];
 g.drawImage(mapArt,(index%4)*418,0,418,667,0,0,418,667);
 g.drawImage(mapArt,sx,118,sw,549,0,118,418,549);
 g.drawImage(mapArt,Math.min(index,3)*418,667,418,274,0,667,418,274);
 if(index>=4)drawAnnexLobby(g,mapArt,index);
 if(!room){
   g.fillStyle=last?'#04122b32':'#041127d9';g.fillRect(0,118,418,549)
 }else{
   if(style>=3)drawExtraRoom(g,mapArt,style);
   if(room.span>1)paintWing(g,mapArt,room,index-room.index)
 }
 g.save();g.translate(0,941);
 drawCommons(g,mapArt,index,facility.conference,!!facility.team.length);
 if(facility.reserved){
   g.drawImage(mapArt,1257,118,415,549,0,118,418,549);
   g.fillStyle='#040f2675';g.fillRect(0,118,418,549)
 }
 g.restore();
 return c
}

function paintWing(g,mapArt,r,wing){
 const color=designs[r.style].accent;
 const rect=(x,y,w,h,t)=>{g.fillStyle=t;g.fillRect(x,y,w,h)};
 const light=(x,y,w,h,t)=>{
   g.save();g.shadowBlur=9;g.shadowColor=t;
   rect(x,y,w,h,t);rect(x+1,y,w-2,1,'#fbffffb0');g.restore()
 };
 // A shared light rail links all four-seat blocks of the same project.
 const left=wing===0?17:0,right=wing===r.span-1?401:418;
 rect(left,145,right-left,7,'#101227');light(left,146,right-left,3,color);
 if(!wing)return;
 // The extension keeps the same desks but opens onto the night skyline.
 rect(31,157,356,134,'#070c20');
 rect(34,160,350,127,'#465975');rect(37,162,344,123,'#0b1427');
 g.drawImage(mapArt,(wing%4)*418,0,418,110,43,168,332,107);
 rect(43,168,332,107,color+'1d');
 for(const x of [43,122,289,369]){
   rect(x,164,7,119,'#0b1224');rect(x+2,170,2,106,'#4e5c7e')
 }
 for(let y=171;y<274;y+=5)rect(45,y,326,1,'#07102252');
 rect(35,280,348,6,'#182038');light(45,281,328,2,color);
 for(const x of [53,316]){
   rect(x,254,48,26,'#090e24');rect(x+2,256,44,22,'#28425d');
   for(let j=0;j<6;j++){
     const h=4+((j*13+x+wing*11)%15);
     rect(x+5+j*7,276-h,3,h,j%2?color:'#c6edff')
   }
 }
 rect(149,255,120,23,'#060f25ef');rect(155,267,108,2,'#23364f');
 for(let i=0;i<4;i++)light(159+i*27,264,19,4,color);
}

// Rain-lit neighbouring towers fill the side margins in the complete floor view.
function paintSideCity(c,w,h,x,t,sky){
 if(x<1)return;
 if(!paintSideCity.towers){
   const sky=document.createElement('canvas');sky.width=620;sky.height=960;
   const g=sky.getContext('2d'),colors=['#3998cd','#966afa','#4bd2cc','#df6aba'];
   let seed=42;const next=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
   const block=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
   const fog=g.createLinearGradient(0,0,0,960);
   fog.addColorStop(0,'#0e1731');fog.addColorStop(.44,'#2b3667');fog.addColorStop(1,'#081126');
   block(0,0,620,960,fog);
   for(let layer=0;layer<3;layer++){
     for(let x=0;x<620;){
       const y=50+layer*173+next(280),b=56+next(65)+layer*20;
       const ink=['#182445','#101936','#0a1126'][layer],color=colors[next(4)];
       block(x,y,b,960,ink);block(x+7,y-16,b*.48,16,ink);
       block(x+9,y-16,18,2,color);block(x+26,y-59,3,47,ink);
       block(x+26,y-59,3,3,'#ff668f');
       for(let j=y+14;j<941;j+=11)for(let i=x+8;i<x+b-10;i+=8){
         if(next(7)<3)block(i,j,4,5,color+'62')
       }
       block(x+b-8,y,8,960,'#060c1c');block(x+b-10,y,2,40+next(146),color+'90');
       x+=b+next(20)
     }
   }
   block(0,0,620,960,'#02091975');
   paintSideCity.towers=sky
 }
 c.save();
 for(const sign of [1,-1]){
   c.save();if(sign===-1){c.translate(w,0);c.scale(-1,1)}
   c.beginPath();c.rect(0,0,x,h);c.clip();
   c.drawImage(paintSideCity.towers,x-Math.max(x,h*.68),0,Math.max(x,h*.68),h);
   const edge=c.createLinearGradient(x-55,0,x,0);edge.addColorStop(0,'#030b1a00');edge.addColorStop(1,'#020715d8');
   c.fillStyle=edge;c.fillRect(x-55,0,55,h);
   if(sky){
     const light=c.createLinearGradient(0,0,0,h);
     light.addColorStop(0,({night:'#29357142',day:'#72caff95',sunset:'#fd685d89',dawn:'#ffaaa780'})[sky.phase]);
     light.addColorStop(1,'#040c1b00');
     c.fillStyle=light;c.fillRect(0,0,x,h);
     WindowCity.precipitation(c,t,sky,x,h)
   }
   c.restore()
 }
 c.restore()
}
