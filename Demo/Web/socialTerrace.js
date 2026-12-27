'use strict';
// The two rooms share a staff baseline of y=217. Keep the sky and the
// ripples live, but build the little sets, including their lighting, once.
window.SocialTerrace=(()=>{
 const {sin,cos,floor,round,PI}=Math;
 const W=418,H=259,ink='#130f25',ivory='#fff6cb';
 const cache=new Map();
 function set(kind,level){
   const art=document.createElement('canvas');art.width=W;art.height=H;
   const g=art.getContext('2d');
   let seed=81;
   const rand=n=>floor((seed=Math.imul(1664525,seed)+1013904223>>>0)*n/4294967296);
   const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(round(x),round(y),w,h)};
   function ramp(x,y,a,b,...colors){
     const p=g.createLinearGradient(x,y,a,b);
     colors.forEach((s,i)=>p.addColorStop(i/(colors.length-1),s));return p
   }
   const down=(y,h,...c)=>ramp(0,y,0,y+h,...c);
   const across=(x,w,...c)=>ramp(x,0,x+w,0,...c);
   function glow(x,y,w,h,c){
     g.save();g.translate(x,y);g.scale(w,h);
     const a=g.createRadialGradient(0,0,0,0,0,1);
     a.addColorStop(0,c);a.addColorStop(1,c.slice(0,7)+'00');
     rect(-1,-1,2,2,a);g.restore()
   }
   function oval(x,y,w,h,c){
     g.beginPath();g.ellipse(x,y,w,h,0,0,2*PI);g.fillStyle=c;g.fill()
   }
   function poly(c,...points){
     g.beginPath();g.moveTo(points[0],points[1]);
     for(let i=2;i<points.length;i+=2)g.lineTo(points[i],points[i+1]);
     g.closePath();g.fillStyle=c;g.fill()
   }
   function line(c,d,...p){
     for(let i=2;i<p.length;i+=2){
       const a=p[i-2],b=p[i-1],dx=p[i]-a,dy=p[i+1]-b,n=Math.max(1,Math.abs(dx),Math.abs(dy));
       for(let j=0;j<=n;j++)rect(a+dx*j/n,b+dy*j/n,d,d,c)
     }
   }
   function wood(x,y,w,h){
     rect(x,y,w,h,down(y,h,'#f2914a','#ad4e29','#63312a','#411e28'));
     rect(x,y+1,w,1,'#ffcc7f');rect(x,y+h-1,w,1,ink);
     for(let i=0;i<w/3;i++)rect(x+rand(w-9),y+2+rand(h-4),3+rand(7),1,rand(2)?'#f7a44945':'#3511244b')
   }
   function pillar(x,y,w,h){
     rect(x,y,w,h,ink);
     rect(x+2,y,w-4,h,across(x,w,'#552228','#b45e35','#844026','#481a27'));
     rect(x+3,y,2,h,'#ffd8757d');
     for(let i=0;i<16;i++)rect(x+3+rand(w-6),y+rand(h-18),1,3+rand(14),'#48102776');
     for(const v of [y+9,y+h-14]){
       rect(x-1,v,w+2,8,ink);rect(x,v+1,w,5,across(x,w,'#27233b','#73423b','#30202e'));
       rect(x,v+1,w,1,'#ffa755');rect(x+3,v+3,2,2,'#ffd676')
     }
   }
   function flower(x,y,k){
     const [d,m,b]=[['#741844','#ec386d','#ffa0bb'],['#36175f','#9f60df','#eebeff'],
       ['#9d381d','#fa8929','#ffe064'],['#aba5e6','#ffdddc','#fffcec']][k];
     rect(x-3,y-1,7,4,d);rect(x-1,y-3,4,7,d);
     rect(x-3,y-1,6,3,m);rect(x-1,y-3,3,6,m);
     rect(x-1,y-3,3,1,b);rect(x-3,y-1,2,1,b);rect(x,y,2,1,'#fff58f')
   }
   function bush(x,y,w,h,k){
     for(let i=0;i<w*1.6;i++){
       const u=rand(w)-w/2,v=rand(h);
       const a=x+u,b=y-v*(1-u*u*3/(w*w)),f=rand(2)?1:-1;
       const c=v<h*.45?'#224553':rand(2)?'#35986b':'#7cb955';
       poly('#112d36',a-2,b+5,a+f*7,b-4,a+5,b+7);
       line(c,2,a,b+4,a+f*4,b-1,a+f*5,b-4);
       rect(a+f*4,b-3,2,2,'#caed7880')
     }
     if(k!==null)for(let i=0;i<w*.37;i++){
       const a=rand(w)-w/2;
       flower(x+a,y-(h*.4+rand(h*.68))*(1-a*a*3/(w*w)),rand(5)?k:(k+1)%4)
     }
   }
   function floorLamp(x,y){
     oval(x,y+1,16,4,'#0f122994');
     rect(x-10,y-19,20,21,ink);rect(x-8,y-18,16,19,'#b96438');
     rect(x-8,y-16,16,15,'#324052');
     rect(x-7,y-16,14,14,'#ffa23a');rect(x-6,y-15,12,12,ivory);
     rect(x-1,y-17,2,16,'#a05722');rect(x-7,y-11,15,2,'#ab6125');
     poly(ink,x-14,y-18,x,y-28,x+14,y-18);
     poly('#685462',x-11,y-19,x,y-26,x+11,y-19);
     rect(x-2,y-29,4,4,'#ffb256');
     glow(x,y-10,37,40,'#ff862ea7');glow(x,y-8,16,14,'#ffd84fb6')
   }
   function lights(){
     // Two swags leave a clear view of the moon in the centre.
     for(let s=0;s<2;s++){
       const a=x=>round(3+24*sin(PI*x/209));
       for(let x=0;x<209;x++)rect(x+s*209,a(x),1,2,ink);
       for(let i=0;i<8;i++){
         const u=13+i*26,x=s*209+u,y=a(u)+9+i%2*7;
         rect(x,a(u),1,y-a(u),ink);rect(x-2,y-5,5,4,'#653c29');
         const col=i%3===1?'#ff8ea9':'#ffb339';
         glow(x,y,20,20,col+'a6');
         if(i%3===1){
           oval(x,y,5,6,col);rect(x-3,y-4,7,9,'#ffd4ac');
           rect(x-2,y-4,4,9,ivory);rect(x-2,y+5,5,2,'#a23d47')
         }else{
           oval(x,y,3,4,col);rect(x-1,y-3,3,6,ivory);rect(x-2,y-1,5,2,ivory)
         }
       }
     }
   }
   function terrace(){
     rect(0,111,W,51,down(111,51,'#0b152a00','#1420478a','#141530'));
     // Glass balustrade with brushed brass and a light strip.
     for(let x=5;x<W;x+=68){
       rect(x,118,5,39,ink);rect(x+1,118,2,39,'#74869d');
       rect(x+5,120,62,28,'#428aaa3c');
       line('#a8faff45',2,x+12,143,x+34,121);
       line('#e2feff42',1,x+20,143,x+42,121)
     }
     rect(0,115,W,6,ink);rect(0,116,W,3,'#9d6053');rect(0,116,W,1,'#ffe7a5');
     rect(0,148,W,9,ink);rect(0,150,W,2,'#57d7ff');
     for(let j=0;j<9;j++){
       const y=155+j*13;
       rect(0,y,W,13,down(y,13,'#987177','#624251','#4a3248','#24192f'));
       for(let i=0;i<126;i++)rect(rand(W),y+rand(11),1+rand(19),1,rand(2)?'#ffc47224':'#090a263b');
       for(let x=(j%2)*63;x<W;x+=126){
         rect(x,y,2,13,'#25152e');rect(x+4,y+3,2,2,'#372031');rect(x+4,y+3,1,1,'#e8b777')
       }
     }
     for(const x of [61,209,357]){
       glow(x,201,82,85,'#fe8d3f86');
       for(let i=0;i<80;i++)rect(x+rand(49)-27,170+rand(84),2+rand(13),1,'#ffcf6938')
     }
     for(const x of [22,383]){
       pillar(x,-4,13,161);
       for(let i=0;i<4;i++)bush(x+8,41+i*31,38,28,i%2?null:0)
     }
     lights();
     for(let i=0;i<2;i++){
       g.save();if(i){g.translate(W,0);g.scale(-1,1)}
       // Staggered flower beds and a taller trellis at each end.
       wood(-5,147,96,27);wood(-3,143,97,9);
       bush(39,143,79,36,i?1:0);bush(72,146,30,28,i?0:3);
       wood(-3,180,65,32);wood(-3,177,68,8);
       bush(26,177,48,36,i?0:2);
       floorLamp(74,202);
       bush(24,239,53,33,1);bush(48,244,35,25,0);
       wood(-3,241,78,20);wood(-3,238,80,9);
       bush(6,33,59,47,0);bush(42,14,46,23,null);
       g.restore()
     }
     // Enamel bistro table with a vase and candle between the two visitors.
     oval(209,217,28,6,'#1a0e26b0');oval(209,214,14,5,ink);
     oval(209,213,12,3,'#bd774d');rect(205,184,8,29,ink);rect(207,184,3,28,'#e69552');
     oval(209,185,32,9,ink);oval(209,182,31,9,'#af5538');oval(209,180,31,8,'#ffd38a');
     oval(209,180,30,7,'#cc8053');oval(209,180,27,6,'#efb96d');
     rect(196,166,10,14,'#31517d');rect(198,166,4,13,'#7beded');
     rect(197,166,8,2,'#e8feff');rect(200,156,2,10,'#208a5c');
     flower(198,159,0);flower(204,161,3);flower(201,155,0);
     rect(216,171,8,10,'#db7735');rect(217,171,6,8,ivory);
     glow(220,167,24,25,'#ffae4fd2');
     // A few wind-blown petals on the deck.
     for(let j=0;j<52;j++){
       const x=rand(W),y=159+rand(98);
       rect(x,y,3,1,'#ff87bb');rect(x+1,y-1,2,1,'#ffdfd7')
     }
   }
   function roundWindow(){
     for(const [radius,c] of [[76,ink],[73,'#b2522a'],[71,'#572433'],[68,'#efa64c'],[67,ink],[64,'#09243b']])oval(209,78,radius,radius,c);
     g.save();g.clip();
     // Preserve the circular frame and its slats, leaving an aperture for
     // the panorama shared with the other panes of the full-size bath.
     g.clearRect(145,14,128,128);
     for(const x of [161,266]){
       rect(x,13,3,125,'#3e1323');rect(x,13,1,125,'#ad6037')
     }
     g.restore()
   }
   function rocks(x,y,w){
     const a=round(w*.64);
     oval(x,y,w+2,a*.42,'#0b11268a');
     poly(ink,x-w,y-2,x-w+4,y-a,x+4,y-a-3,x+w-4,y-a,x+w,y-2,x,y+2);
     poly('#625469',x-w+2,y-3,x-w+5,y-a+1,x+4,y-a-2,x+w-5,y-a+1,x+w-2,y-2,x,y);
     poly('#a48a85',x-w+4,y-a+2,x+4,y-a-2,x+w-4,y-a+2,x-2,y-5);
     rect(x-w+5,y-a,w-1,1,'#f1bf89')
   }
   function lantern(x){
     const y=50;
     rect(x-1,0,3,33,ink);rect(x-6,24,12,54,ink);
     oval(x,y,16,23,'#962033');oval(x,y,14,23,'#f05c21');oval(x,y,11,22,'#ffb335');
     oval(x,y,8,22,'#ffea84');
     for(let j=-16;j<=16;j+=4)rect(x-12,y+j,25,1,'#ae1b233d');
     rect(x-8,y-24,16,3,ink);rect(x-8,y+22,16,3,ink);
     glow(x,y,44,56,'#ff8008ab');rect(x-2,y+27,4,9,'#e7532e');
     // Three curls of rising steam over a shallow bowl.
     for(let v=-5;v<=5;v+=5)line('#802330',2,x+v,y-7,x+v-1,y-4,x+v+1,y-1,x+v,y+1);
     line('#802330',2,x-8,y+3,x-5,y+7,x+5,y+7,x+8,y+3)
   }
   function bamboo(x,y,h){
     rect(x-1,y-h,9,h,'#1b2429');
     rect(x,y-h,7,h,across(x,7,'#68822b','#b4be46','#45592c'));
     for(let j=y-12;j>y-h;j-=23){
       rect(x-1,j,9,3,'#344630');rect(x-1,j,9,1,'#c8cb65');
       for(let k=0;k<4;k++){
         const a=x+rand(51)-25,b=j-8-rand(10);
         poly(k%2?'#528436':'#739b3c',x+2,j,a,b,(x+a)*.5,j-12);
         line('#c3dd5c77',1,x+2,j,a,b)
       }
     }
   }
   function bath(){
     rect(0,0,W,H,'#431e29');
     for(let y=3;y<164;y+=16)wood(0,y,W,16);
     for(const x of [0,97,249,346]){
       const w=x===97||x===249?72:79;
       rect(x,10,w,136,across(x,w,'#85332b','#ffac4d','#f8c36a','#8c382d'));
       for(let j=0;j<7;j++)rect(x+j*12,10,3,136,'#66271f');
       for(let j=0;j<8;j++)rect(x,14+17*j,w,3,'#652520');
       glow(x+w/2,88,44,70,'#ffab4694')
     }
     for(const x of [0,76,139,259,322,398])pillar(x,0,20,146);
     wood(0,0,W,15);wood(0,134,W,17);
     if((level&4))roundWindow();
     else{
       // At the first levels the central section is a quiet slatted cedar wall.
       for(let x=159;x<259;x+=8){
         rect(x,15,8,119,'#4b2632');
         rect(x+1,15,6,119,down(15,119,'#5e3231','#a65d3b','#653132'));
         rect(x+1,15,1,119,'#c07546')
       }
       rect(159,77,100,5,'#5e2d30')
     }
     for(let y=151;y<205;y+=12)wood(0,y,W,12);
     for(let i=0;i<2;i++){
       g.save();if(i){g.translate(W,0);g.scale(-1,1)}
       if((level&1))for(let j=0;j<4;j++)bamboo(5+j*15,174,89+rand(64));
       if((level&1)){bush(95,152,64,22,null);bush(69,141,31,27,0)}
       if((level&2))lantern(104);
       for(let j=0;j<7;j++)rocks(12+j*11,157+rand(19),10+rand(9));
       if((level&2))floorLamp(72,177);
       g.restore()
     }
     // Cypress sitting ledge. Its front edge meets the surface at y=205.
     wood(66,175,286,24);wood(64,174,290,13);wood(64,195,290,11);
     rect(66,201,286,5,'#34132b8c');
     for(const x of [91,330])for(let j=0;j<3;j++){
       rect(x-10,174-4*j,20,5,'#cdaca0');rect(x-10,174-4*j,20,3,'#ffefc8')
     }
     for(const y of [185,202]){
       for(let i=0;i<5;i++){rocks(i*13,y+rand(6),13+rand(6));rocks(W-i*13,y+rand(6),13+rand(6))}
     }
     rect(0,205,W,54,down(205,54,'#24404a','#0d838a','#46bcb0','#0b5a78','#153144'));
     for(const x of [63,355])glow(x,221,44,36,'#ffca4d92');
     for(let i=0;i<367;i++){
       const x=rand(W),y=206+rand(48);
       rect(x,y,2+rand(21),1,Math.abs(x-209)>116?'#ffe19f4f':rand(3)?'#b6ffff66':'#13527886')
     }
     for(let x=0;x<W+8;x+=17)rocks(x,256+rand(9),11+rand(7));
     for(const x of [11,404]){
       for(let i=0;i<4;i++)rocks(x,209+i*13,20+rand(8));
       bush(x,251,44,20,0)
     }
     // Bamboo spout; the moving stream is drawn over the lip.
     rect(19,142,15,46,ink);
     rect(21,143,11,44,across(21,11,'#566125','#dbce78','#646c27'));
     rect(16,145,47,13,ink);rect(17,146,45,11,down(146,11,'#f1db7a','#a6a23f','#495021'));
     for(const x of [25,29,51])rect(x,145,2,13,'#594526');
     oval(62,152,4,6,'#dfce69');oval(62,152,3,4,'#363723')
   }
   if(kind==='roof')terrace();else bath();
   return art
 }
 function ring(g,x,y,w,h,color){
   g.beginPath();g.ellipse(x,y,w,h,0,0,2*PI);g.lineWidth=1;g.strokeStyle=color;g.stroke()
 }
 function spring(g,t,u){
   for(let i=0;i<48;i++){
     g.fillStyle=i%2?'#befffcb0':'#7ab9bc99';
     g.fillRect(round(39+(i*157)%322+6*sin(i+t)),207+i*17%36,round(5+4*sin(i+t*2)),1)
   }
   for(let j=0;j<65;j++){
     const x=round(62+11*Math.sqrt(j/64));
     g.fillStyle='#77d4e9cc';g.fillRect(x,152+j,5,1);
     g.fillStyle='#e4feffcf';g.fillRect(x+round(2+2*sin(j*.21-11*t)),152+j,2,1)
   }
   for(let i=0;i<3;i++){
     const a=(t*.71+i/3)%1;
     ring(g,75,218,2+a*19,1+a*5,'#bffaff99')
   }
   for(let i=0;i<15;i++){
     const a=(t*1.65+i*.38)%1;
     g.fillStyle='#d2ffff';g.fillRect(round(74+sin(i*3.4)*17*a),round(217-39*a*(1-a)),2,2)
   }
   for(let i=0;i<9;i++){
     const a=(t*.23+i*.37)%1;
     g.save();g.globalAlpha*=.115*sin(a*PI);
     g.fillStyle='#e9ffff';
     for(let j=0;j<13;j++){
       const x=round(45+i*41+7*sin(t+i+j*.37));
       g.fillRect(x-5,round(229-62*a-j*2),round(6+10*a),4)
     }
     g.restore()
   }
   // A little cypress bath tray between the two seats.
   const x=round(209+5*sin(t*.59)),y=round(223+sin(t*2));
   ring(g,x,y+1,20+2*sin(t*2),6,'#c5fff890');
   g.fillStyle=ink;g.fillRect(x-15,y-5,30,7);
   g.fillStyle='#c16934';g.fillRect(x-14,y-4,28,5);
   g.fillStyle='#ffd382';g.fillRect(x-14,y-4,28,2);
   for(const k of [-6,6]){
     const a=x+k;
     g.fillStyle='#46354d';g.fillRect(a-4,y-11,9,7);
     g.fillStyle='#fff5d2';g.fillRect(a-3,y-10,7,6);
     g.fillStyle='#7b973b';g.fillRect(a-2,y-10,5,2);
     g.fillStyle='#5190a3';g.fillRect(a-3,y-6,7,1)
   }
   if(u!=null)for(let j=0;j<9;j++){
     const a=(t*.13+j*.39)%1;
     g.fillStyle='#ffb4c4';g.fillRect(round(77+j*31+24*a),round(215+19*sin(j)*a),3,2)
   }
 }
 function waterline(g,t){
   g.save();
   for(const x of [132,286]){
     const y=210+round(sin(t*3+x));
     g.fillStyle='#189ba8b0';g.beginPath();g.ellipse(x,y+5,27,7,0,0,PI*2);g.fill();
     for(let i=0;i<5;i++){
       const a=(t*1.2+i*.21)%1;
       g.fillStyle='#e9ffffd0';
       g.fillRect(round(x+cos(i*3)*a*29),round(y+4-33*a*(1-a)),2,2)
     }
     ring(g,x,y+4,26,6,'#e2ffffb6');
     ring(g,x,y+5,31+sin(3*t)*3,8,'#8effff91')
   }
   g.restore()
 }
 function fireflies(g,t,u){
   g.fillStyle='#fff5ae';g.fillRect(219,167+round(sin(6*t)),2,4);
   for(let i=0;i<29;i++){
     const x=round(18+(i*109)%380+8*sin(t+i)),y=round(72+i*7%117+8*sin(t*.6-i));
     if(sin(t*1.6+i)>0){g.fillStyle='#ffdd4f3d';g.fillRect(x-2,y-2,5,5);g.fillStyle='#fffdb6';g.fillRect(x,y,2,2)}
   }
   if(u!=null&&u>.17&&u<.72){
     for(let i=0;i<3;i++){
       const a=(u-.17-i*.116)/.3;
       if(a<=0||a>=1)continue;
       const x=round(300-a*180+i*19),y=round(16+a*64-i*3);
       g.fillStyle=ivory;g.fillRect(x-3,y,7,1);g.fillRect(x,y-3,1,7);
       for(let j=0;j<28;j++){
         g.fillStyle=j<10?'#fff4cdbf':'#ffe3f459';
         g.fillRect(x+j,round(y-j*.36),1,1)
       }
     }
   }
 }
 function draw(g,t,kind,sky,u=null,decor=3){
    const level=decor?.mask??((1<<decor)-1);
   g.save();g.beginPath();g.rect(0,0,W,H);g.clip();g.imageSmoothingEnabled=false;
   if(kind==='roof')Ambience.backdrop(g,W,155,t,sky,sky.backdrop,-18);
   else if(level&4){
     g.save();g.translate(141,14);
     Ambience.backdrop(g,160,128,t,sky);
     g.restore()
   }
   const key=kind+level;
   if(!cache.has(key))cache.set(key,set(kind,level));
   g.drawImage(cache.get(key),0,0);
    if(decor?.pieces)Furniture.draw(g,t,kind,decor.pieces);
   if(kind==='roof'){
     const tint={dawn:'#ffa1bd12',day:'#b7faff1a',sunset:'#ff733025'}[sky.phase];
     if(tint){g.fillStyle=tint;g.fillRect(0,0,W,H)}
     fireflies(g,t,u);
     if(sky.weather!=='clear'){
       g.save();g.translate(0,155);
       window.WindowCity.precipitation(g,t,sky,W,H-155,-18);g.restore()
     }
   }else spring(g,t,u);
   g.restore()
 }
 function roomSet(g,t,plan,level,u,id){
   const key='spa'+level;
   if(!cache.has(key))cache.set(key,set('spa',level));
   const art=cache.get(key);
   // The shoji and moon window stay on the wall. Keep the spout,
   // water, tray and steam attached to the stone basin.
   if(id==='wall'){
   g.drawImage(art,0,0,418,151,166,0,418,151);
   g.fillStyle='#462332';g.fillRect(166,151,418,6);
   g.fillStyle='#b77445';g.fillRect(166,151,418,2);
   }
   if(id!=='bath')return;
   g.save();g.translate(plan.bath,0);g.scale(.585,.84);g.translate(-209,39);
   g.beginPath();g.roundRect(0,151,418,108,21);g.clip();
   g.drawImage(art,0,0);spring(g,t,u);
   g.restore()
 }
 return {draw,waterline,roomSet}
})();
