// One continuous, world-anchored window. The weather preview, office strip and
// tall gallery share the same skyline, train and particle clock.
'use strict';
window.WindowCity=(()=>{
 const {sin,cos,floor,round,PI}=Math;
 const mod=(a,n)=>a-n*floor(a/n);
 const palettes={
   dawn:{
     sky:['#504ea0','#a68bda','#ff9caa','#ffe899'],cloud:'#8461a7',rim:'#ffdbb0',
     mountain:'#ae719b',ridge:'#865e8c',ice:'#fff2de',halo:'#ffb861',sun:'#fffbd4',
     towers:['#a47798','#66568a','#323966','#1c254d'],glass:'#ffb288'
   },
   day:{
     sky:['#1766c2','#45ace5','#8edffa','#ffecca'],cloud:'#95d1f0',rim:'#fffdf0',
     mountain:'#79acd9',ridge:'#557fba',ice:'#f2fdff',halo:'#ffe9aa',sun:'#ffffef',
     towers:['#7babc8','#447cb4','#285284','#1a2d59'],glass:'#94eeff'
   },
   sunset:{
     sky:['#372576','#9e3e9c','#fc586f','#ffbc57'],cloud:'#8b357a',rim:'#ffac55',
     mountain:'#9e4771',ridge:'#64356e',ice:'#ffab7b',halo:'#ff7923',sun:'#fff0ac',
     towers:['#97446d','#592e6a','#352452','#151935'],glass:'#ff805e'
   },
   night:{
     sky:['#060b2a','#11236b','#2746a8','#9063cb'],cloud:'#1c2463',rim:'#6371d1',
     mountain:'#393777',ridge:'#28265e',ice:'#888cee',halo:'#45ccff',sun:'#e4faff',
     towers:['#2b3978','#172353','#0c163d','#070e2b'],glass:'#3a9bff'
   }
 };
 function surface(w,h){
   const c=document.createElement('canvas');c.width=w;c.height=h;return c
 }
 function random(seed){
   return n=>floor(((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296*n)
 }
 // Compose at a fixed pixel density. At the default office height pixels map
 // 1:1. For a large window maintain the skyline's silhouette and scale up.
 const H=104,W=1672,track=84;
 const colors=['#21eaff','#ff4ad9','#7c8cff','#ffa157','#64ffda','#409bff'];
 function build(phase,weather){
   const p=palettes[phase]||palettes.night;
   const night=phase==='night',day=phase==='day',rain=weather==='rain',snow=weather==='snow';
   // One pixel of bleed prevents a translucent seam when an extra-wide
   // window meets the next tile at a fractional device pixel.
   const landscape=surface(W+1,H),front=surface(W,H),cars=surface(266,37);
   let g=landscape.getContext('2d'),rand=random(37);
   const rect=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
   function ramp(y,h,...colors){
     const gr=g.createLinearGradient(0,y,0,y+h);
     colors.forEach((c,i)=>gr.addColorStop(i/(colors.length-1),c));
     return gr
   }
   function light(x,y,w,h,col){
     g.save();g.translate(x,y);g.scale(w,h);
     const gr=g.createRadialGradient(0,0,0,0,0,1);
     gr.addColorStop(0,col);gr.addColorStop(1,col.slice(0,7)+'00');
     rect(-1,-1,2,2,gr);g.restore()
   }
   function disk(x,y,r,c){
     for(let j=-r;j<=r;j++){
       const u=round(Math.sqrt(r*r-j*j));
       rect(x-u,y+j,2*u+1,1,c)
     }
   }
   function cloud(x,y,w,h,shade,rim){
     // Stair-stepped shelves catch the light at the top and trail off
     // into thinner wind-blown bands towards the east.
     for(let n=0;n<w;n+=2){
       const q=n/w,v=Math.max(1,round(h*sin(PI*q)*(.72+.19*sin(q*15)+.15*cos(q*29))));
       rect(x+n,y-v,2,v,shade);rect(x+n,y-v,2,1,rim)
     }
     for(let j=0;j<7;j++)rect(x+rand(w),y+rand(4),2+rand(1+w*.45),1,j%3?shade:rim)
   }
   const sunX=128,sunY={day:19,dawn:34,sunset:33,night:22}[phase]||22;
   function sky(){
     rect(0,0,W,H,ramp(0,57,...p.sky));
     if(night||phase==='dawn'){
       for(let i=0;i<360;i++){
         const x=rand(W),y=rand(43);
         rect(x,y,1,1,rand(3)?'#dfefff85':'#eaffff');
         if(!rand(13)){
           rect(x-1,y,3,1,'#fff6ff99');rect(x,y-1,1,3,'#ecfaff99');
           light(x,y,5,5,'#98d5ff77')
         }
       }
     }
     rand=random(27);
     for(let i=0;i<62;i++){
       const x=rand(W-94),y=12+rand(34);
       if(Math.abs(x-sunX)<62)continue;
       cloud(x,y,16+rand(54),1+rand(day?8:5),p.cloud+'96',p.rim+(night?'68':'c0'))
     }
     light(sunX,sunY,92,66,p.halo+'d4');
     light(sunX,sunY,29,29,p.halo+'ed');
     const r=night?11:day?9:13;
     disk(sunX,sunY,r,p.sun);
     if(night){
       for(const [x,y,n] of [[-4,3,3],[2,-6,2],[6,1,2],[-1,-3,1]])disk(sunX+x,sunY+y,n,'#6cd7f638')
     }else if(!day){
       for(let i=2;i<=12;i+=3)rect(sunX-14,sunY+i,32,1,p.halo+'ae')
     }
     for(let j=0;j<11;j++)rect(sunX-54+rand(88),sunY+6+rand(16),9+rand(34),1,p.rim+'92');
     if(rain||snow){
       rect(0,0,W,67,snow?'#e4eeff38':night?'#070f2f61':'#18365f88');
       for(let i=0;i<43;i++)cloud(rand(W-130),rand(37),46+rand(70),6+rand(19),
         snow?'#aed4f46b':'#29396991',snow?'#effaff99':'#729bd74d');
       rect(0,0,W,49,ramp(0,49,snow?'#8395c46e':'#0c173b88','#1a416d00'))
       light(sunX,sunY,26,26,p.halo+'60')
     }
     // Two broken ridgelines, each with its own peak spacing and daylight.
     rand=random(3);
     for(let layer=0;layer<2;layer++){
       for(let x=0;x<W;x++){
         const y=round(47+layer*9+6*sin(x*.049+layer)+3*sin(x*.147)+rand(3));
         rect(x,y,1,H-y,layer?p.ridge:p.mountain)
       }
       if(!layer)for(const center of [178,499,816,1168,1503]){
         for(let dx=-45;dx<=45;dx++){
           const d=Math.abs(dx),y=round(27+d*.62+rand(2)),h=round(9-d*.31+3*sin(dx*.84)+rand(3));
           rect(center+dx,y,1,58-y,dx<0?p.mountain:p.ridge);
           if(h>0)rect(center+dx,y,1,h,dx<2?p.ice:p.ice+'a7')
         }
       }
     }
     rect(0,31,W,38,ramp(31,38,p.sky[3]+'00',p.sky[3]+'68'))
   }
   // A tiny set of neon signs on the more prominent buildings.
   function sign(x,y,c,n){
     const icons=[
       ['0100010','1111111','1000001','1010101','1000001','0111110'],
       ['0011000','0110000','1111110','0011100','0110000','0100000'],
       ['0110110','1111111','1111111','0111110','0011100','0001000'],
       ['0011100','0100010','1100011','1111111','0111110','0010100']
     ];
     light(x+5,y+7,19,24,c+'bc');
     rect(x-1,y-1,13,21,'#0a1132');
     rect(x,y,11,19,c);rect(x+1,y+1,9,17,c+'44');
     rect(x+1,y+1,9,17,'#210a43bd');
     icons[n%4].forEach((s,j)=>{
       for(let i=0;i<s.length;i++)if(s[i]==='1')rect(x+2+i,y+3+j,1,1,'#fff1f7')
     });
     rect(x+2,y+11,7,1,c);rect(x+2,y+13,4,1,c);rect(x+2,y+15,6,1,c)
   }
   function tower(x,y,w,z,i){
     const c=colors[rand(colors.length)],wall=p.towers[z],shade=night?'#04091f':'#101c48';
     const side=Math.max(2,floor(w*.27)),a=x+w-side,near=z>=2;
     if(near){
       rect(x+2,y-4,w-6,6,wall);rect(x+3,y-4,w-9,1,p.glass+'90');
       const pole=i%4===0?14:6;
       rect(a-2,y-pole,1,pole,wall);rect(a-2,y-pole,1,2,'#ff677b');
       light(a-2,y-pole,4,4,'#ff36597a');
       if(i%3===1){
         rect(x+4,y-9,4,8,wall);
         rect(x+4,y-8,1,6,c)
       }
     }
     rect(x,y,w,H-y,wall);
     rect(a,y,side,H-y,shade+'8c');
     rect(x,y,w,1,snow?'#f0fbff':p.glass+'bf');
     if(z>0){
       rect(x,y+1,w,H-y,ramp(y,H-y,p.glass+'40',c+'0a',shade+'77'));
       rect(x+1,y+2,1,H-y,p.glass+'56');
       rect(a-1,y+1,1,H-y,shade+'6b')
     }
     const step=near?4:3;
     for(let v=y+3;v<H;v+=step){
       if(near)rect(x+1,v+2,w-1,1,shade+'be');
       for(let u=x+2;u<x+w-2;u+=step){
         const on=rand(10)<(day?2:night?6:4);
         const col=on?(rand(5)?c:'#ffe7aa'):p.glass;
         rect(u,v,near?2:1,near?2:1,col+(on?(u>=a?'86':'db'):rand(2)?'23':'52'))
       }
     }
     if(!near)return;
     if(i%3!==2){
       light(x+1,y+19,10,34,c+'82');
       rect(x+1,y+1,1,10+rand(46),c);
       rect(x+2,y+1,1,11,c+'92');rect(x+1,y,w-3,1,c)
     }
     if(i%3===0&&y<79)sign(x+3,y+6,c,i);
     if(i%4===1){
       for(let j=0;j<3;j++)rect(a-5,y+3+j*3,side+2,1,c);
       light(a,y+7,13,11,c+'96')
     }
     if(snow)rect(x+1,y-4,w-4,1,'#effdff');
   }
   function city(){
     for(let z=0;z<3;z++){
       rand=random(830+17*z);
       for(let x=0,i=0;x<W;i++){
         const w=4+z*4+rand(6+z*7);
         const valley=Math.abs(x+w/2-143)<76;
         let y=[38,32,18][z]+rand([22,36,58][z]);
         if(valley)y=Math.max(y,49+z*8+rand(9));
         if(z===2&&i%6===1&&!valley)y=12+rand(19);
         tower(x,y,w,z,i);
         x+=w+rand(2+z*z*4)
       }
       if(z===0)rect(0,36,W,55,ramp(36,55,p.sky[3]+'00',p.sky[3]+'60'));
       if(z===1)rect(0,30,W,71,ramp(30,71,'#6688ff00',p.glass+'4e'))
     }
     // A split crown and skybridge frame the valley behind the train.
     for(const [x,y] of [[57,36],[76,28]]){
       rect(x+2,y-2,9,4,p.towers[2]);
       rect(x+4,y-8,1,8,p.towers[2]);rect(x+4,y-9,1,2,'#fa366b');
       rect(x,y,12,83-y,p.towers[2]);
       for(let v=y+4;v<78;v+=4){
         rect(x+2,v,8,2,p.glass+'55');rect(x+rand(6)+2,v,2,1,'#f0ffff')
       }
       rect(x,y+1,12,1,'#5feaff');rect(x,y+2,1,37,'#53dfff');
       light(x,y+15,6,29,'#2db4ff88')
     }
     rect(69,42,7,5,p.towers[2]);rect(69,43,7,1,'#6cf6ff');
     sign(59,42,'#ff42cf',2);
     // Cool hazy street light between hot neon signs.
     for(let x=8;x<W;x+=49)light(x,91,38,46,colors[rand(6)]+(night?'79':'43'));
     if(rain||snow)rect(0,12,W,H,ramp(12,H,'#607ead00',snow?'#aac9f582':'#27448258'))
     if(night){
       const rnd=random(29);
       g.save();g.globalCompositeOperation='lighter';
       for(let x=11;x<W;x+=22+rnd(19)){
         const c=colors[rnd(6)],y=45+rnd(45);
         if(x>90&&x<220)continue;
         light(x,y,14,38,c+'83');
         rect(x,y-10,1,17,c+'ad');rect(x+2,y-10,1,17,c+'4c');
         for(let j=0;j<5;j++)rect(x+4,y-10+j*4,2,2,c+'ad')
       }
       g.restore()
     }
   }
   function rail(){
     const steel='#0b1732';
     for(let x=20;x<W;x+=88){
       rect(x,track,9,21,steel);rect(x+2,track,5,21,'#243764');
       rect(x+3,track,1,21,p.glass+'92');
       rect(x-6,track+6,21,6,steel);rect(x-3,track+12,15,2,steel)
     }
     rect(0,track,W,9,steel);
     rect(0,track,W,1,snow?'#e5efff':'#7cacc7');
     rect(0,track+3,W,3,'#253568');
     rect(0,track+3,W,1,p.glass+'a8');
     rect(0,track+8,W,1,'#346599');
     for(let x=0;x<W;x+=22){
       rect(x,track+2,2,6,'#0e1737');rect(x+4,track+1,4,1,'#9de0f4');
       if(x%4===0)rect(x+5,track+5,8,1,'#ffbb5a')
     }
   }
   function train(){
     const blue=day?'#1677bb':'#2457c5',ink='#08142e';
     light(128,18,124,18,'#33adffb3');
     rect(18,15,222,14,ink);
     for(let i=0;i<5;i++){
       const x=11+i*47;
       rect(x+2,10,41,20,ink);rect(x,12,45,16,ink);
       rect(x+1,12,43,13,ramp(12,13,'#95edff',blue,'#16396b'));
       rect(x+2,10,41,2,'#3387dd');rect(x+3,11,39,1,'#b5faff');
       rect(x+2,13,41,1,'#4197cb');
       rect(x+2,15,41,7,ink);
       for(let j=0;j<7;j++){
         const u=x+3+j*6;
         rect(u,16,4,4,'#57c9f6');rect(u,16,4,1,'#f5fcff');
         rect(u+rand(3),18,2,2,'#16448b')
       }
       rect(x+1,22,43,4,'#ff4588');rect(x+1,23,43,1,'#fffbd8');
       rect(x+1,26,43,1,'#481841');
       for(const u of [x+4,x+36])rect(u,29,5,2,ink);
       if(i===4){
         for(let j=0;j<9;j++){
           const y=11+round(j*1.3);rect(x+42+j,y,1,28-y,ink);
           rect(x+42+j,y,1,1,'#64c5ff')
         }
         rect(x+35,16,9,5,ink);rect(x+35,16,6,1,'#b4efff');
         rect(x+37,17,3,3,'#2575bc');
         rect(x+42,23,8,2,'#fff8cc');light(x+48,24,13,10,'#ffd179d9')
       }
       light(x+23,24,29,6,'#ff467e71')
     }
     light(12,23,9,9,'#ff5372fe')
   }
   sky();city();rail();
   g.drawImage(landscape,0,0,1,H,W,0,1,H);
   g=front.getContext('2d');rand=random(450);
   for(let x=-4,i=0;x<W;i++){
     const w=21+rand(17);
     tower(x,62+rand(28),w,3,i);
     x+=w+56+rand(108)
   }
   g=cars.getContext('2d');train();
   return {landscape,front,cars}
 }
 // Horizontal placement is determined entirely by t, h, and world offset:
 // splitting one window into adjacent clips leaves trains and drops intact.
 function repeat(g,image,start,y,period,left,right){
   const first=start+floor((left-start)/period)*period;
   for(let x=first;x<right;x+=period)if(x+image.width>left)g.drawImage(image,x,y)
 }
 const cache=new Map();
 function draw(g,t,sky,w,h,offset=0){
   if(!(w>0&&h>0))return;
   const key=sky.phase+'-'+sky.weather;
   if(!cache.has(key))cache.set(key,build(sky.phase,sky.weather));
   const {landscape,front,cars}=cache.get(key);
   g.save();g.beginPath();g.rect(0,0,w,h);g.clip();
   g.imageSmoothingEnabled=false;
   const scale=h/H,width=w/scale,origin=offset/scale;
   g.translate(-offset,0);g.scale(scale,scale);
   const tall=h>=180,spacing=tall?515:W;
   repeat(g,landscape,0,0,W,origin,origin+width);
   const head=tall?-54+t*27:940+t*65;
   repeat(g,cars,round(head),track-31,spacing,origin,origin+width);
   repeat(g,front,0,0,W,origin,origin+width);
   g.restore();
   precipitation(g,t,sky,w,h,offset)
 }
 function precipitation(g,t,sky,w,h,offset=0){
   const rain=sky.weather==='rain';
   if(!(w>0&&h>0)||(!rain&&sky.weather!=='snow'))return;
   const k=Math.max(.65,Math.min(2,h/H)),width=w/k,height=h/k,origin=offset/k;
   g.save();g.beginPath();g.rect(0,0,w,h);g.clip();
   g.translate(-offset,0);g.scale(k,k);
   const period=418;
   for(let j=0;j<3;j++){
     const count=round(height*(rain ? .49 : .27));
     g.fillStyle=(rain?'#c5efff':'#ffffff')+(rain?['39','59','8b']:['90','c5','ee'])[j];
     const drift=rain?-13:6;
     const speed=rain?109+51*j:13+8*j;
     for(let i=0;i<count;i++){
       const y=floor(mod(i*41.93+j*47.1+t*(speed+i%5*(rain?9:2)),height+16))-15;
       const base=round(i*223.71+j*139+t*drift+(rain?0:9*sin(i+t*(1+j*.3))));
       const first=base+Math.ceil((origin-3-base)/period)*period;
       for(let x=first;x<origin+width+2;x+=period){
         if(rain){
           g.fillRect(x,y,1,3+j*2);
           if(j===2)g.fillRect(x-1,y+7,1,4)
         }else{
           g.fillRect(x,y,j===2?2:1,j===2?2:1);
           if(j===2&&i%4===0){
             g.fillRect(x-1,y,4,1);g.fillRect(x,y-1,1,4)
           }
         }
       }
     }
   }
   g.restore()
 }
 return {draw,precipitation}
})();
