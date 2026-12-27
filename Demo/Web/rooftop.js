'use strict';
// The deck, editor and live scene share a single coordinate system.
// Cached textures end at the rail. Every floor prop has its own origin.
window.Rooftop=(()=>{
 const {sin,cos,PI,round}=Math;
 const clamp=(n,l,h)=>Math.min(h,Math.max(l,n));
 const unit=n=>clamp(n||0,0,1);
 const night={phase:'night',weather:'clear'};
 const span=2548, margin=(span-836)/2;
 // Keep the live terrace and one or two furnishing previews warm. The floor
 // itself is stationary; water, guests, lanterns and weather paint over it.
 const backdrops=new Map();
 function canvas(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
 function grad(g,y,h,...colors){const z=g.createLinearGradient(0,y,0,y+h);colors.forEach((c,i)=>z.addColorStop(i/(colors.length-1),c));return z}
 function bar(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(round(x),round(y),round(w),round(h))}
 function oval(g,x,y,a,b,c){g.beginPath();g.ellipse(x,y,a,b,0,0,2*PI);g.fillStyle=c;g.fill()}
 function halo(g,x,y,w,color){
  const z=g.createRadialGradient(x,y,0,x,y,w);
  z.addColorStop(0,color);z.addColorStop(1,color.slice(0,7)+'00');
  bar(g,x-w,y-w,w*2,w*2,z)
 }
 function heart(g,x,y,size){
   g.save();g.translate(x,y);g.scale(size,size);
   halo(g,0,0,12,'#fe699b90');
   for(const dir of [-1,1])bar(g,dir<0?-5:1,-5,4,2,'#ff88ac');
   for(let i=0;i<6;i++)bar(g,-6+i,-3+i,12-2*i,1.6,'#ff6489');
   bar(g,-4,-4,2,2,'#ffe2c9');g.restore()
 }
 function bench(g,x,y){
   const r=(...a)=>bar(g,...a);
   g.save();g.translate(x,y);
   oval(g,0,0,121,9,'#120e2288');
   for(const dx of [-90,84]){
     r(dx,-72,9,75,'#1a1327');r(dx+2,-69,3,71,'#a47e6f');
     r(dx-4,-3,18,5,'#342238')
   }
   for(let i=0;i<3;i++){
     const v=-68+i*14;
     r(-100,v,200,13,'#271830');r(-98,v+1,196,10,'#905452');
     r(-98,v+1,196,2,'#e49c68');r(-96,v+8,192,2,'#663445');
     for(const dx of [-85,85])r(dx,v+4,2,3,'#45243c')
   }
   r(-106,-26,212,17,'#271530');r(-104,-23,208,12,'#814548');
   for(let i=0;i<4;i++){
     r(-99-i*2,-30+i*3,198+i*4,3,i%2?'#ce7d51':'#fcbe7f')
   }
   for(const dx of [-101,97]){
    r(dx,-45,7,26,'#302037');r(dx-3,-44,12,6,'#e08f62')
   }
   g.restore()
 }
 const pond=new Path2D('M221 295 C217 265 267 249 281 228 Q309 203 385 209 C456 197 506 215 551 216 Q637 214 626 258 C665 295 568 312 555 339 Q534 362 457 350 C406 346 337 382 277 346 Q215 339 221 295Z');
 function scenery(sky,stage,style){
  const key=[stage,style,sky.phase].join('/');
  if(backdrops.has(key))return backdrops.get(key);
  const roofBack=canvas(span,418),art={};
  const pink=style==='sakura';
  let g=roofBack.getContext('2d'),seed=342;
  function rand(n){seed=seed*16807%2147483647;return Math.floor(n*seed/2147483647)}
  const r=(...a)=>bar(g,...a),o=(...a)=>oval(g,...a);
  function line(x,y,X,Y,w,c){g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
  function bush(x,y,w,h,pink=false){
   o(x,y,w,h,'#0b1934');
   const palette=['#0e2539','#163d4a','#206052','#378658','#6caa74'];
   const colors=pink?['#b72e74','#ff5692','#ffa9a1','#ffdb9e']:['#542a97','#9851db','#db95ff','#ffcdfb'];
   for(let i=0;i<w*2;i++){
    const a=rand(628)/100,d=rand(100)/100,xx=x+cos(a)*d*w,yy=y+sin(a)*d*h;
    r(xx-4,yy-2,8,6,palette[rand(3)]);r(xx-3,yy-5,6,4,palette[2+rand(2)]);
    if(rand(3)===1){r(xx-3,yy-8,8,8,colors[0]);r(xx-1,yy-11,5,6,colors[1]);r(xx-4,yy-7,3,3,colors[2]);r(xx+1,yy-6,3,3,colors[3])}
    else r(xx-3,yy-5,3,2,palette[4])
   }
  }
  function lamp(x,y,s=1){
   g.save();g.translate(x,y);g.scale(s,s);
   o(0,0,20,5,'#0c0f2788');
   r(-11,-30,22,30,'#321c2c');r(-9,-27,18,23,'#b96c36');r(-6,-25,12,19,'#ffd664');
   r(-4,-22,8,13,'#fff5ac');r(-16,-32,32,5,'#19112a');r(-12,-36,24,5,'#64414a');
   r(-7,-40,14,4,'#a26850');r(-4,-43,8,4,'#492138');r(-14,-3,28,4,'#4e2c39');
   halo(g,0,-18,40,'#ffa63780');g.restore()
  }
  g.translate(margin,0);r(-margin,166,span,260,grad(g,166,263,'#694454','#96585b','#442738','#25162f'));
  for(let y=169;y<420;y+=14){
   r(-margin,y,span,2,'#331d34');r(-margin,y+2,span,1,'#eda26799');
   for(let x=-margin-rand(123);x<span-margin;x+=126){
    r(x,y+2,2,12,'#392537');r(x+2,y+3,2,10,'#ce8e66');
    for(let j=0;j<8;j++)r(x+rand(90),y+4+rand(10),rand(39),1,rand(2)?'#ffbb613e':'#3b193659')
   }
  }
  r(-margin,132,span,8,'#1c142c');r(-margin,133,span,2,'#c78878');r(-margin,154,span,3,'#53344a');
  for(let x=4-margin;x<span-margin;x+=46){r(x,139,6,30,'#170f2f');r(x,140,2,29,'#bc7b69')}
  r(-margin,165,span,6,'#241632');r(-margin,171,span,2,'#ffd594');
  for(const x of [224,317,502,595,688]){
   r(x-3,124,9,53,'#2e233b');r(x,125,3,51,'#9a5555');r(x-4,123,12,4,'#ffa665');
   halo(g,x+1,124,17,'#ffd1758c')
  }
  const tint={dawn:'#ffb5cd20',day:'#ffedb928',sunset:'#ff773627'}[sky.phase];
  if(tint){g.globalCompositeOperation='source-atop';r(-margin,0,span,418,tint)}
  // Cache transparent sprites separately from the floor. Each prop keeps
  // its own ground origin for the editor, depth sorting and rotation.
  function sprite(id,w,h,x,y){
    const sheet=canvas(w,h);
    art[id]={sheet,x,y};
    g=sheet.getContext('2d');g.translate(x,y)
  }
  sprite('arch',304,281,152,248);g.translate(-104,-242);
   for(const x of [5,201]){
     r(x-5,70,13,173,'#24182d');r(x-3,73,8,162,'#844855');
     r(x-2,75,2,156,'#d88261');r(x-10,226,24,18,'#321d32');
     r(x-8,228,20,7,'#ad7060')
   }
   for(let i=0;i<4;i++){
     const dx=i*9,y=70-i*10;
     r(-17+dx,y,243-2*dx,13,'#1c142b');r(-15+dx,y+1,239-2*dx,4,'#a24862');
     r(-15+dx,y+1,239-2*dx,1,'#ffbd7e');
     for(let x=-10+dx;x<218-dx;x+=19)r(x,y+5,6,5,'#53314d')
   }
   for(const [x,y] of [[9,78],[72,65],[135,62],[198,77]])bush(x,y,46,19,pink);
   for(const x of [5,201]){
     for(let i=0;i<5;i++)bush(x+sin(i*3)*9,102+i*28,13,11,i%2===0);
     lamp(x,209,.85)
   }
   halo(g,104,199,120,'#ffaf5140')
  for(const a of [-2,206])bush(a,227,29,21,pink);
  sprite('gate',224,236,112,200);g.translate(-743,-253);
   // One softly lit passage leads to the indoor destinations.
   r(667,91,152,157,'#1b122e');r(675,102,136,132,'#aa5350');
   r(679,105,127,129,grad(g,105,129,'#2a142e','#9c474d','#ffb74a'));
   for(const x of [679,778]){
    r(x,126,30,106,'#ffe38b');
    for(let j=0;j<4;j++)r(x+j*9,125,2,108,'#8b3e42');
    for(let j=0;j<7;j++)r(x,125+j*16,31,3,'#8b3e42')
   }
   for(let i=0;i<5;i++){r(670+i*30,105,28,60+i%2*5,'#45235b');r(670+i*30,155,28,3,'#d1738c')}
   for(let j=0;j<5;j++){
    r(645+j*7,103-j*8,196-j*14,9,'#16112d');r(648+j*7,103-j*8,190-j*14,3,'#76354c')
   }
   for(let j=0;j<3;j++){r(668-6*j,232+j*8,150+12*j,9,'#271634');r(668-6*j,232+j*8,150+12*j,4,'#c37b59')}
   for(const x of [662,819]){r(x-4,105,9,133,'#502641');r(x,111,3,123,'#c17855');lamp(x,174,.84)}
   halo(g,743,216,68,'#ffca4d67');
  for(const a of [662,826])bush(a,238,26,20,!pink);
  sprite('tea',122,94,61,73);
  {
    const x=-44,y=0;
    for(const offset of [0,60]){
     const a=x+offset;
     r(a-4,y-48,35,36,'#3a1931');r(a,y-44,28,27,'#a85440');
     r(a+2,y-43,24,11,'#e28363');r(a,y-21,28,4,'#efad6e');
     r(a,y-10,5,12,'#27162e');r(a+21,y-10,5,12,'#27162e')
    }
    oval(g,x+43,y,34,6,'#170e2388');
    r(x+40,y-32,7,30,'#21192a');r(x+44,y-28,3,24,'#d48661');
    oval(g,x+44,y-35,31,12,'#422239');oval(g,x+44,y-39,31,12,'#f8b974');
    oval(g,x+44,y-40,26,9,'#b8694e');r(x+36,y-54,9,15,'#fff4bd');r(x+48,y-51,8,12,'#f8e5ce');
    halo(g,x+44,y-46,32,'#ffcc6066')
  }
  sprite('lamp',96,87,48,60);lamp(0,0,1.08);
  sprite('pot',119,146,59,134);
  {
    const x=0,y=0,w=44,h=43;
    o(x,y,w*.9,6,'#1c0e2b88');r(x-w*.69,y-38,w*1.38,38,'#43263a');
    r(x-w*.65,y-35,w*1.3,31,grad(g,y-35,31,'#975351','#ba6e57','#653649'));
    r(x-w*.79,y-37,w*1.58,8,'#f39969');r(x-w*.8,y-37,w*1.6,2,'#ffdf87');
    bush(x,y-h-35,w*.68,h*.72,pink);bush(x,y-40,w,h*.5,!pink)
  }
  sprite('bed',150,95,75,71);
  for(const [x,y,w] of [[-31,-10,33],[34,-13,31],[-3,-19,44]])bush(x,y,w,w*.52,x===-3?pink:!pink);
  sprite('vine',200,213,100,197);
  for(const x of [-44,44]){
    r(x-4,-158,9,156,'#1c1633');r(x-1,-153,3,151,'#90617a');lamp(x,0,.74)
  }
  r(-80,-158,160,8,'#4c314b');
  for(const anchor of [-68,68]){
    g.save();g.translate(anchor,-154);g.scale(anchor>0?-1:1,1);
    line(26,52,26,3,7,'#21172e');line(26,28,58,3,5,'#714566');
    for(let j=0;j<5;j++)bush(25+8*sin(j*2),35+j*21,14,17,pink);
    const n=78;
    const petals=pink?['#9a3361','#fa6e9a','#ff94c0']:['#43307b','#663db0','#774cc0'];
    const highlights=pink?['#ff8ca4','#ffbbd1','#ffe7ef']:['#9a70df','#bf93fd','#dcc0ff'];
    for(let j=0;j<85;j++){
     const x=rand(n),y=rand(19)-12;
     r(x,y,rand(15)+3,rand(10)+3,['#171837','#3a2059','#202058','#275056','#1f3941'][rand(5)])
    }
    for(let x=0;x<n;x+=5+rand(7)){
     const h=(pink?63:84)*(1-x/n*.6)*(.33+rand(80)*.01);
     for(let y=0;y<h;y+=4){
      const j=rand(3),k=round(8*(1-y/h))+2;
      r(x-3,y,k+2,6,petals[j]);r(x-2,y,k-1,3,highlights[j])
     }
    }
    g.restore()
  }
  for(let i=-3;i<=3;i++)bush(i*23,-163+sin(i*2.5)*4,22,13,pink);
  sprite('string',274,196,137,178);
  for(const u of [-112,112]){
    r(u-3,-144,6,145,'#371d37');r(u,-144,2,143,'#a66b6c');lamp(u,0,.68)
  }
  {
    const a=-112,b=112;
    for(let x=a;x<=b;x++){
      const f=(x-a)/(b-a),y=round(-142+124*f*(1-f));
    r(x,y,1,2,'#281e42');
    if((x-a)%33===9){
     r(x,y,2,8,'#453152');halo(g,x,y+9,18,'#ffb143af');r(x-3,y+6,7,8,'#ff9929');r(x-2,y+6,5,6,'#ffef9b');r(x,y+6,2,4,'#ffffd8')
    }
   }
  }
  if(stage>=0){
   sprite('pond',476,215,238,106);g.translate(-425,-282);
   g.lineWidth=26;g.strokeStyle='#211731';g.stroke(pond);g.lineWidth=17;g.strokeStyle='#5e4461';g.stroke(pond);
   for(let i=0;i<4200;i++){
    const x=202+rand(467),y=184+rand(194);
    if(g.isPointInStroke(pond,x-187,y-176)&&!g.isPointInPath(pond,x-187,y-176)){
     r(x-5,y-4,12,8,'#29223f');r(x-6,y-5,12,7,'#716284');r(x-5,y-5,10,2,'#c7a5a6')
    }
   }
   g.fillStyle=grad(g,198,175,'#101c4a','#163963','#166e8c','#145276','#10264d');g.fill(pond);
   g.lineWidth=3;g.strokeStyle='#79dff8';g.stroke(pond);
  if(stage>=0)for(const [x,y,s] of [[260,284,1],[286,301,.6],[513,244,.65],[558,269,.72],[480,325,.6],[454,336,.84],[368,232,.58]]){
   g.save();g.translate(x,y);g.scale(s,s);
   o(0,0,18,7,'#053847');o(0,-3,17,6,'#167968');o(2,-5,12,3,'#62bf91');
   if(stage>=1&&x%2===0&&x!==480){for(let i=-2;i<=2;i++)o(i*3,-13+Math.abs(i)*3,3,5,'#ff94d0');r(-3,-10,6,3,'#ffeebe')}
   g.restore()
  }
  }
  if(backdrops.size>=3)backdrops.delete(backdrops.keys().next().value);
  backdrops.set(key,{roofBack,art});return backdrops.get(key)
 }
 function roomSides(g,t,w,h,sky,room,level,left,top){
   const arcade=room==='games',bath=room==='spa';
   // One panorama behind the whole row of panes, including the inset
   // windows in the cached cat, coffee and spa wall layers.
   // Frame the landmarks in open glass, beside the counter and display
   // or outside the shoji. Tall views already clear these obstructions.
   const gap=bath||arcade?98:204;
   function place(x){
     const target=x<w/2?left+gap:w-left-gap;
     return target+(x-target)*unit(top/100)
   }
   Ambience.backdrop(g,w,157+top,t,sky,sky.backdrop,-65,place);
   g.save();g.translate(0,top);h-=top;
   bar(g,0,135,w,19,'#1d162a');bar(g,0,139,w,4,'#966450');
   const colors=arcade?['#171330','#212452','#160f30']:room==='cat'?['#282644','#47415c','#242d46']:['#47283e','#714640','#40263c'];
   bar(g,0,151,w,h-151,grad(g,151,h-151,...colors));
   for(let y=155;y<h;y+=13){bar(g,0,y,w,2,'#170c2c87');bar(g,0,y+2,w,1,'#ffb09844')}
   for(const x of [0,w]){
    const edge=left;
    const neon=x?'#fd76da':'#52eefc';
    g.save();g.translate(x,0);g.scale(x?-1:1,1);
    for(let j=edge-4;j>=0;j-=76){
      bar(g,j-4,-top,8,143+top,'#161629');bar(g,j,-top,2,143+top,'#7e5b65')
    }
    for(let j=edge-52;j>-40;j-=146){
      if(arcade){
       if((level&1)){
        oval(g,j,199,43,9,neon+'36');oval(g,j,199,40,7,'#170d2f');
        for(let i=0;i<7;i++){
          const height=4+round(17*(sin(i*.8+t*3)+1));
          bar(g,j-20+i*6,200-height,5,height,neon);bar(g,j-20+i*6,200-height,5,2,'#efffff')
        }
       }
       if((level&4)){
        halo(g,j,138,43,neon+'73');bar(g,j-30,137,62,3,neon);
        bar(g,j-3,0,7,130,'#1c2139');bar(g,j-1,0,3,127,neon)
       }
       continue
      }
      if((level&2)){
        bar(g,j,0,3,38,'#331d29');bar(g,j-13,38,28,5,'#76505d');
        bar(g,j-9,43,20,27,'#ff9547');bar(g,j-6,46,14,20,'#ffdf7c');bar(g,j-10,70,22,5,'#753641');halo(g,j,56,47,'#ffb84a8a')
      }
      if(left<145&&((level&2)||room==='cat'&&(level&1))){
        bar(g,j-32,139,65,43,'#331f35');bar(g,j-29,142,59,36,'#9d4745');bar(g,j-28,145,57,10,'#ea8663');bar(g,j-34,175,70,18,'#592c42');bar(g,j-31,175,64,9,'#f18d66');
        bar(g,j-27,193,6,15,'#311a26');bar(g,j+23,193,6,15,'#311a26')
      }
    }
    if(!arcade&&(level&1))for(let px=edge-126;px>-26;px-=146){
      bar(g,px-15,166,30,25,'#80555b');bar(g,px-19,158,38,12,'#cf8560');
      for(let i=0;i<33;i++){
       const a=px+sin(i*18.3)*23,b=150-i*(bath?2.91:1.31)+sin(i*5.3)*9;
       if(bath)bar(g,px+(i%3-1)*9,b,4,161-b,'#4b7139');
       bar(g,a,b,7,11,'#195541');bar(g,a+2,b,5,4,i%5?'#76b458':'#ff9cc5')
      }
    }
    if(!arcade&&(level&4))for(let i=0;i<18;i++){
      const xx=(i*77)%Math.max(1,edge),yy=(i*87+t*18)%212;
      if(bath)bar(g,xx+sin(t+i)*9,yy,4,2,'#ff9cc9');
      else if(sin(i*3.4+t*1.25)>.15){
       halo(g,xx,yy,8,'#ffd3958f');bar(g,xx,yy,2,2,'#fff59d')
      }
    }
    g.restore()
   }
   g.restore()
 }
 function water(g,t,days,u,watch,turn){
   const leap=watch==null?0:unit((watch-4)/.96),height=4*leap*(1-leap);
   g.save();g.clip(pond);
   // Keep the rotated shoreline as the clip, but let the fish swim in
   // screen space so that jumps still go up and ripples stay horizontal.
   const side=turn%2;
   if(turn){
     g.translate(425,282);g.rotate(-PI*turn/2);
     if(side)g.scale(1/1.62,1/.495);
     g.translate(-425,-282)
   }
   for(let i=0;i<215;i++){
    const x=(side?300:205)+(i*73)%(side?251:438)+sin(t+i)*6,y=side?178+i*13%208:209+i*13%150;
    bar(g,x,y,5+i%14,1,i%3?'#82f6ff43':'#070c313f')
   }
   for(let i=0;i<40;i++){
    bar(g,401+sin(t*1.1+i*8)*i*.75,207+i*3,9+i%13,2,'#c2c9ff5a');
    for(const x of [306,547])bar(g,x+cos(t*1.4+i*7)*12,205+i*1.5,7+i%11,1.4,'#ffc99369')
   }
   for(let i=0;i<KoiGarden.species.length;i++){
    if(KoiGarden.species[i].day>days)continue;
    const angle=t*(.32+i*.034)+i*4.6,dir=Math.tanh(5*cos(angle));
    const food=Math.min(1,u*5,(1-u)*4);
    const xx=days<3?421+129*sin(angle):[351,512,325,529,415][i]+[47,43,38,29,48][i]*sin(angle);
    const yy=[254,306,315,255,284][i]+[8,9,7,10,8][i]*cos(angle);
    const swimX=side?425+(xx-425)*.51:xx,swimY=side?282+(yy-282)*1.42:yy;
    let x=swimX+(425+cos(i*2)*36-swimX)*food,y=swimY+(291+sin(i*2)*26-swimY)*food;
    if(i===0&&height){
      oval(g,x,291,32,7,'#0b2f4c99');
      x+=sin(leap*PI*2)*16;y-=height*67
    }
    const fish={x,y,w:[63,73,56,52,69][i],angle:sin(angle)*.22,dir,art:KoiGarden.fishFrame(KoiGarden.species[i].id,t*.86+i*.24)};
    if(side)fish.w*=.85;
    if(i===0&&height){fish.angle=(leap-.5)*1.7*dir;fish.w+=height*22}
    else oval(g,x,y+8,24,5,'#07152d66');
    KoiGarden.swim(g,fish);
    KoiGarden.ripple(g,x+dir*20,y,(i*.212+t*.6)%1)
   }
   if(watch!=null)for(const start of [4.03,4.94]){
     const f=unit((watch-start)/.92);
     if(f<=0||f>=1)continue;
     KoiGarden.ripple(g,451,296,f);
     for(let j=0;j<13;j++){
       const dx=cos(j*2.39)*f*96,dy=-4*f*(1-f)*(24+j*3.3);
       oval(g,451+dx,294+dy,3.5-f*2,5-f*3,j%2?'#b5fffa':'#fefbdf')
     }
   }
   if(u>0&&u<1)for(let i=0;i<28;i++){
    const f=(u*3+i*.137)%1;
    const x=420+cos(i*3.4)*f*49,y=285+sin(i*3.4)*f*26;
    bar(g,x,y,4,3,'#ffca54');if(!(i%5))KoiGarden.ripple(g,x,y,f)
   }
   g.restore()
 }
 // Props are anchored to the employee's front cel, in 100-unit body space.
 function drink(g,t){
   const x=18-8*Math.max(0,sin(t*1.6)),y=-29-15*Math.max(0,sin(t*1.6));
   bar(g,x-11,y+5,14,6,'#382133');bar(g,x-9,y+6,12,3,'#ffcb94');
   oval(g,x+7,y+1,6,6,'#fff4ce');oval(g,x+7,y+1,3,3,'#84444b');
   bar(g,x-9,y-3,17,14,'#502435');bar(g,x-7,y-3,14,12,'#f3bb7e');
   bar(g,x-7,y-3,10,11,'#fff2c7');oval(g,x,y-3,9,3,'#fff7d6');
   oval(g,x,y-3,7,2,'#87482b');bar(g,x-1,y-4,4,1,'#ffdeaa');
   for(let k=0;k<3;k++){
     const v=(t*.55+k/3)%1;bar(g,x+sin(v*7)*3,y-11-16*v,2,4,'#fffad9be')
   }
 }
 function pad(g,t,i){
   const col=i?'#ff8eb7':'#80f3ff';
   g.save();g.translate(4,-27+sin(t*7)*2);g.rotate(.12*sin(t*6));
   bar(g,-18,-7,36,14,col);bar(g,-16,-5,32,10,'#241b3c');
   bar(g,-12,-1,8,2,'#fff1c7');bar(g,-9,-4,2,8,'#fff1c7');
   bar(g,6,0,3,3,sin(t*12)>0?'#ff89d7':'#96ffcf');bar(g,11,-3,3,3,'#ffd56b');
   for(const x of [-19,13])bar(g,x,1,6,6,'#ffd5a5');
   g.restore()
 }
 function sit(g,p,x,y,size,t,dir,cute,neutral=false){
   // A short cropped stance with independent swinging feet fits the low bench.
   g.save();g.translate(x,y);g.scale(size/100,size/100);
   g.beginPath();g.rect(-68,-116,136,94);g.clip();
   drawCrew(g,0,-3,100,p.style,neutral?'hello':'idle',t,dir,0,p.source,false,cute);
   g.restore();
   for(const d of [-1,1]){
     const a=x+d*size*.1,b=y+sin(t*3+d+x)*2;
     bar(g,a-6,b-24,12,23,'#251930');bar(g,a-4,b-20,8,17,'#f9bca1');
     bar(g,a-5,b-21,10,5,'#6571a2');bar(g,a-4,b-20,8,2,'#9eaace')
   }
 }
 // Furniture uses the same logical coordinates as the terrace and crew.
 function stroke(g,color,width,...xy){
   g.beginPath();g.moveTo(xy[0],xy[1]);
   for(let i=2;i<xy.length;i+=2)g.lineTo(xy[i],xy[i+1]);
   g.lineWidth=width;g.strokeStyle=color;g.stroke()
 }
 function telescope(g,t,active,{x,y}){
   g.save();g.translate(x,y);
   oval(g,0,1,45,7,'#13112b7d');
   for(const foot of [-32,3,33]){
     stroke(g,'#141b36',8,0,-56,foot,0);
     stroke(g,'#b68563',4,0,-56,foot,0);
     bar(g,foot-5,-5,10,7,'#1c1730')
   }
   g.translate(0,-55);g.rotate(-.42+(active?.05*sin(t):0));
   bar(g,-57,-6,38,12,'#15162e');bar(g,-57,-4,28,5,'#7695af');
   bar(g,-33,-12,74,25,'#131533');bar(g,-31,-10,70,20,'#759bc4');
   bar(g,-31,-10,70,9,'#e9f4fe');bar(g,-30,-8,70,3,'#fffbee');
   for(const x of [-30,2,32]){
     bar(g,x,-12,8,25,'#212643');bar(g,x+1,-10,4,19,'#e6ae5f')
   }
   oval(g,42,0,9,16,'#212440');oval(g,42,0,6,13,'#33cfea');
   oval(g,41,-4,4,6,'#c8ffff');
   if(active){
     halo(g,45,0,34,'#6dd4ffab');
     for(let j=0;j<4;j++){
       const x=62+j*17,y=13*sin(2*t+6*j+j*j),s=2+2*sin(4*t+j);
       bar(g,x-s,y,2*s,2,'#ffe2a8');bar(g,x,y-s,2,2*s,'#fffefa')
     }
   }
   g.restore()
 }
 function barbecue(g,t,active,{x,y}){
   g.save();g.translate(x,y);
   oval(g,0,0,60,9,'#21132b82');
   for(const s of [-1,1]){
     stroke(g,'#181229',8,16*s,-34,29*s,0);stroke(g,'#8494b2',4,16*s,-34,29*s,0);
     oval(g,30*s,0,7,7,'#18142a');oval(g,30*s,0,3,3,'#9595a6')
   }
   bar(g,-30,-14,60,6,'#28283e');bar(g,-26,-14,51,2,'#97a2ac');
   bar(g,-47,-52,94,28,'#22142b');bar(g,-43,-46,86,18,'#af293a');bar(g,-39,-42,78,6,'#ec5648');
   oval(g,0,-52,49,11,'#e2af77');oval(g,0,-52,46,9,'#200e23');
   if(active)halo(g,0,-54,51,'#ff812db5');
   for(let i=-4;i<5;i++){
     const x=i*9;
     bar(g,x,-58,3,13,active?'#ffb94d':'#726379');
     if(active){
       const y=-62-4*sin(t*5+i*7);
       bar(g,x+1,y,5,7,'#ff7735');bar(g,x+2,y+3,3,5,'#ffe787')
     }
   }
   if(active)for(let j=0;j<8;j++){
     const u=(t*.51+j*.22)%1;
     oval(g,sin(j*2)*29+sin(t*2+j)*5,-72-u*57,3+u*5,3+u*6,'rgba(255,238,205,'+(.52*(1-u))+')')
   }
   g.restore()
 }
 function objectInHand(g,t,kind){
   if(kind==='read'){
     for(const side of [-1,1]){
       g.save();g.translate(0,-24);g.scale(side,1);g.rotate(-.23);
       bar(g,0,-17,28,27,'#25213d');bar(g,2,-16,24,24,'#3a9c98');
       bar(g,3,-18,22,5,'#ffeccd');bar(g,5,-10,16,2,'#afebc8');
       bar(g,21,1,8,6,'#efb499');g.restore()
     }
     const f=(t*.54)%1;
     if(f<.33)bar(g,17*cos(f*PI/.33),-49,6,16,'#feebc9')
   }else if(kind==='nap'){
     for(let j=0;j<3;j++){
       const f=(t*.34+j/3)%1,x=19+21*f,y=-75-38*f,s=4+8*f;
       stroke(g,'#c2ffff',2,x,y,x+s,y,x,y+s,x+s,y+s)
     }
   }else if(kind==='water'){
     g.save();g.translate(20,-36);g.rotate(.28+.25*sin(t*3));
     oval(g,-13,0,12,9,'#8deecf');oval(g,-13,0,8,6,'#1a3856');
     stroke(g,'#206076',9,9,6,39,-11);stroke(g,'#99edcf',5,9,5,39,-12);
     bar(g,-10,-10,27,22,'#146077');bar(g,-8,-9,22,17,'#4fc5bd');bar(g,-10,-12,27,4,'#aeffdb');
     bar(g,35,-17,8,12,'#f6bf71');g.restore();
     for(let j=0;j<9;j++){
       const f=(t*1.6+j/9)%1;
       bar(g,56+f*17,-29+sin(t*3)*8+f*f*34,3,5,'#93edff')
     }
   }else if(kind==='cake'){
     bar(g,3,-28,36,4,'#ffe6be');bar(g,8,-42,25,14,'#ffbc79');
     bar(g,8,-39,25,4,'#bd5361');bar(g,7,-46,26,5,'#ffedd4');
     oval(g,21,-48,5,5,'#ff5461')
   }else if(kind==='grill'||kind==='roast'||kind==='picnic'||kind==='taste'){
     g.save();g.translate(16,-32);g.rotate((kind==='grill'?-.38:-1)+.32*sin(3*t));
     bar(g,0,0,52,3,'#ffe296');
     for(let j=1;j<4;j++){
       bar(g,10*j,-6,11,13,'#823430');bar(g,10*j,-5,9,9,j===2?'#8ccd76':'#ff964a');bar(g,10*j,-5,8,3,'#ffdb92')
     }
     g.restore()
   }else if(kind==='arcade'){
     const x=34+sin(4*t)*5;
     stroke(g,'#251631',5,32,-34,x,-52);
     oval(g,x,-52,6,6,'#ff4e72');oval(g,x+1,-54,3,2,'#ffd794');
     bar(g,x-4,-43,10,8,'#f8bc99')
   }
 }
 function position(room,actions,i,k,fx){
   return room==='garden'?RoofDeck.seat(fx.plan,actions,i,k):RoomPlan.seat(fx.plan,room,fx.zone,actions,i)
 }
 function paintWalkers(fx,plan,t,objects=[]){
   const queue=fx.queue;
   if(!fx.reduced&&!fx.editFree&&!fx.performance&&plan.nav){
     const now=fx.floorClock??t;
     FootTraffic.resolve(plan,queue,now);
     if(!fx.meeting&&!fx.moment)fx.stroll?.pose(plan.room,plan,queue,now,fx.points,fx.likes,fx.allowVisit)
   }
   // Keep people, their touch targets, carried props and cats on the same
   // resolved coordinates. Paint in depth order when paths cross.
   for(const p of [...objects,...queue].sort((a,b)=>a.y-b.y)){
     p.paint();
     if(p.gesture==='rub'){
       const owner=queue.find(q=>q.gesture==='pet');
       if(owner)owner.pat?.();
     }
   }
 }
 function guests(g,t,fx,room,start,point,k,anchors){
   const roof=room==='garden',cat=room==='cat',spa=room==='spa',crew=fx.visitors;
   const arr=fx.reduced?1:unit(fx.arrive??1),beat=(t%6)/6;
   const transition=fx.trip?.transition||1.25;
   const changing=fx.previous&&!fx.reduced&&fx.since<transition;
   const actions=fx.actions||crew.map(()=>fx.activity||room);
   const seats=a=>a.filter(v=>['rest','roof','chat','tea'].includes(v)).length===2;
   for(let i=0;i<crew.length;i++){
     const p=crew[i];let size=roof?98:cat?79:92;
     let kind=actions[i];
     const [end,base,facing]=position(room,actions,i,k,fx);
     const lead=fx.trip?.walkLead?.get(p.id)||0;
     const switching=changing?unit((fx.since+lead)/transition):1;
     const relocation=!fx.reduced&&fx.trip?.relocation;
     const move=relocation&&relocation.age+lead<relocation.duration?relocation:null;
     const arrive=unit((arr+lead/.96-.13*i)/.87),entering=arrive<1;
     const previous=move?position(room,actions,i,k,{...fx,plan:fx.before}):switching<1?position(room,fx.previous,i,k,{...fx,zone:fx.trip?.previousZone||fx.zone}):[end,base];
     const startPoint=entering?(fx.plan.entry||[start,roof?182:244]):previous;
     let x=end,y=base,dir=facing,stride=0,leg;
     let walking=entering||((move||switching<1)&&(end!==previous[0]||base!==previous[1]));
     if(walking){
       const delay=move?.duration?(end>startPoint[0]?1-i:i)*.12:0;
       const elapsed=move?unit((move.age+lead-delay)/(move.duration-delay)):entering?arrive:switching;
       const ease=entering?v=>1-(1-v)**1.5:v=>v*v*(3-2*v);
       const u=ease(elapsed);
       const target=roof?fx.zone==='bench'?'bench':fx.zone==='patio'?'grill':'scope':RoomPlan.target(room,fx.zone,kind);
       const from=entering||move?null:roof?fx.trip?.previousZone:RoomPlan.target(room,fx.trip?.previousZone||fx.zone,fx.previous[i]);
       const path=fx.plan.nav?fx.plan.nav.route(startPoint,[end,base],target,from)||[startPoint]:
         roof?RoofDeck.path(startPoint,[end,base],end>startPoint[0]?1:-1):RoomPlan.path(startPoint,[end,base],i);
       ({x,y,dir,stride}=RoofDeck.walk(startPoint,path,u));
       const duration=move?move.duration-delay:entering?.96*.87:transition;
       const age=(move?move.age-delay:entering?(arr-.13*i)*.96:fx.since)+lead;
       leg={points:[startPoint,...path],age,duration,ease,entry:entering,token:fx.trip?.id}
     }
     let seated=!walking&&(spa||kind==='cafe'||fx.zone==='window'||['chat','rest','roof','tea','read','nap'].includes(kind));
     let wave=kind==='feed'?beat<.22:['water','watch','scope','brew','arcade','flowers'].includes(kind)||cat&&i&&sin(t*3+i*PI)>.4;
     const pose={id:'staff:'+p.id,who:fx.trip&&!fx.trip.leaving?p.id:null,owner:fx.trip,x,y,dir,walking,seated,wave,stride,kind,leg,nav:fx.plan.nav};
     fx.stage?.pose(p.id,pose,fx.plan);
     fx.queue.push(pose);
     pose.paint=()=>{
       ({x,y,dir,walking,seated,wave,stride,kind}=pose);
       if(fx.moment&&(p.id===fx.moment.host||p.id===fx.moment.guest)){
         kind='empty';wave=true;
         if(!spa&&!walking)seated=false
       }
       // On the rear walkway keep the courier's name above the head so it
       // doesn't cover a colleague still watering the flowers in front.
       const backLane=!roof?walking&&move&&startPoint[0]>end:walking&&(move&&(y<203||y>328)||fx.meeting&&(fx.meeting.host===p.id&&fx.meeting.kind==='skewers'||
         fx.meeting.kind==='fish'&&fx.meeting.guest===p.id&&fx.meeting.target==='patio'));
       if(backLane)size-=roof?22*unit((221-y)/48):9;
       if(walking||!seated){
         oval(g,x,y,size*.32,size*.065,'#080a2566');
         if(pose.gesture){
           drawCrew(g,x,y,size,p.style,pose.gesture,t,dir,pose.gestureTime,p.source,false,fx.cute);
           if(pose.gesture==='pet')pose.pat=()=>{
             WorkArt.strokeCat(g,x,y,size,dir,pose.gestureTime);
             const progress=unit((pose.gestureTime-.33)/.43);
             if(progress>0&&progress<1)heart(g,x+dir*61,y-43-30*progress,1.7*sin(progress*PI))
           }
         }else drawCrew(g,x,y,size,p.style,walking?'walk':wave?'wait':'idle',t,dir,stride,p.source,false,fx.cute)
       }else sit(g,p,x,y,size,t,dir,fx.cute,!!fx.performance);
       if(!walking){
         g.save();g.translate(x,y);g.scale(dir*size/100,size/100);
         if(['games','handheld','score'].includes(kind))pad(g,t+i*.47,i);
         else if(kind==='ramen'&&typeof drawSupper==='function')drawSupper(g,beat,0,8);
         else if(kind==='serve'){
           g.translate(16+83*(.5-.5*cos(t*2)),sin(t*2)*3);drink(g,t)
         }else if(['cafe','rest','roof','chat','brew','tea','onsenTea'].includes(kind))drink(g,t+i*1.71);
         else objectInHand(g,t,kind);
         g.restore();
         if(kind==='feed')for(let j=0;j<7;j++){
           const toss=fx.meeting?.kind==='fish'&&fx.meeting.host===p.id?(fx.meeting.age-2)/6:beat;
           const f=(toss-.022*j)*4.8;
           if(f>=0&&f<1){
             const goal=fx.plan.pond||{x:425,y:282};
             bar(g,x+dir*18+f*(goal.x-x-dir*18+j*3),y-49+f*(goal.y-y+49)-180*f*(1-f),5,4,'#ffdb6d')
           }
         }
         if(kind==='brew'&&!fx.plan.turns?.brew){
           const machine=fx.plan.brew-48;
           const height=fx.plan.dy?.brew||0;
           halo(g,machine,88+height,22,'#ffcd625e');
           for(let j=0;j<3;j++)bar(g,machine-14+28*(j%2),89+height+((t*14+j*3)%6),2,4,'#ffc977')
         }
         if(spa&&actions[i]!=='onsenTea'){
           oval(g,x,y-5,33,7,'#54d9dbaa');oval(g,x,y-8,27,3,'#c5f1de94')
         }
       }
       const r=point(x,y+Math.max(19,13/k));
       // The basket is in front of a side-facing sofa. Keep the reader's
       // label above their head, leaving the sleeping kitten visible.
       const besideBasket=cat&&!walking&&fx.plan.turns?.sofa%2&&['read','nap'].includes(actions[i])&&fx.zone!=='window';
       if(backLane||besideBasket){
         const label=point(x,y-size-13/k);
         anchors['guest'+((fx.offset||0)+i)]={...label,above:true,
           // Keep the front row clickable when passing directly behind it.
           reach:-Math.max(14,round(point(x,y).y-label.y-12-(y<180?36*k:0))),radius:round(.42*size*k)};
         return
       }
       if(roof&&seated&&seats(actions)){
         const center=point(fx.plan.bench.x,0).x;
         r.x=i?Math.max(r.x,center+21):Math.min(r.x,center-21)
       }
       anchors['guest'+((fx.offset||0)+i)]={...r,reach:round(size*k+r.y-point(0,y).y),radius:round(.45*size*k)}
     }
   }
   // Parties arrive at different times, so their reactions need not coincide.
   const pulse=((fx.trip?.elapsed??t)%8)/8;
   if(!fx.meeting&&!fx.trip?.relocation&&!fx.reduced&&crew.length===2&&arr>=1&&!changing&&pulse>.55&&pulse<.74){
     const f=(pulse-.55)/.19;
     const site=roof&&(fx.zone==='patio'?fx.plan.grill:fx.zone==='bench'?fx.plan.bench:actions.includes('scope')?fx.plan.scope:null);
     const pair=roof?null:[position(room,actions,0,k,fx),position(room,actions,1,k,fx)];
     const cx=roof?site?.x??389:(pair[0][0]+pair[1][0])/2;
     const cy=roof?(site?site.y-82:166):Math.min(pair[0][1],pair[1][1])-85;
     heart(g,cx,cy-f*43,1.75*sin(f*PI))
   }
 }
 // The first purchase already gives the deck an activity. A short shower
 // opens flowers on both planters without affecting the delivery ledger.
 function blossom(g,u,reduced){
   if(!u)return;
   const open=reduced?1:unit((u-.13)*6)*unit((1-u)*6);
   for(const [cx,cy] of [[0,-75]]){
     for(let i=0;i<15&&!reduced;i++){
       const f=u*4-i*.042;
       if(f<0||f>1)continue;
       const x=cx-34+(i*23%68)+11*(1-f),y=cy-80+f*f*98;
       bar(g,x,y,3,8,'#60d4fa');bar(g,x,y+3,2,4,'#edffff')
     }
     if(!open)continue;
     for(let i=0;i<7;i++){
       const x=cx-29+i*10,y=cy+(i*31)%40-12;
       const s=open*(i%2?4:5);
       halo(g,x,y,s*3,'#ffba6277');
       for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0]])bar(g,x+s*dx,y+s*dy,s,s,i%2?'#ffc9db':'#fff4a3');
       bar(g,x,y,s,s,'#ff9936')
     }
   }
 }
 function pads(g,plan,item,t){
   g.save();
   const {x,y}=plan[item];
   const actions={bench:['chat','chat'],scope:['scope','look'],grill:['grill','picnic']}[item];
   g.setLineDash([9,6]);g.strokeStyle='#86ffdc';g.lineWidth=3;
   g.beginPath();g.ellipse(x,y,111,18,0,0,PI*2);g.stroke();
   for(let i=0;i<2;i++){
     const [u,v]=RoofDeck.seat(plan,actions,i,1);
     const h=Math.max(y,v)+11;
     halo(g,u,h,22+sin(t*4)*3,'#62ffeec2');
     oval(g,u,h,19,13,'#0f233deb');
     for(const j of [-1,1]){
       const a=u+5*j,b=h+2*j;
       oval(g,a,b-3,3.4,4.5,'#8affdc');bar(g,a-3,b+3,6,4,'#66eed7')
     }
   }
   g.restore()
 }
 // Side views use the depth axis of the deck. Keep vertical supports
 // upright while the long dimension recedes into the background.
 function sideBench(g){
   oval(g,0,0,34,51,'#160e286b');
   for(const y of [-39,38])for(const x of [-17,17]){
     bar(g,x-4,y-31,8,34,'#1b1329');bar(g,x-1,y-26,3,27,'#b96949')
   }
   for(let i=0;i<11;i++){
     const y=-69+i*8;
     bar(g,-22,y,43,10,'#341e38');bar(g,-21,y,41,6,'#ac6253');bar(g,-21,y,41,2,'#ffc382')
   }
   for(const y of [-41,41])bar(g,17,y-72,6,73,'#3b2937');
   for(let i=0;i<3;i++){
     const y=-115+i*14;
     bar(g,14,y,10,87,'#311831');bar(g,14,y,5,84,'#da854f');bar(g,15,y,2,82,'#fabb79')
   }
 }
 function garden(g,w,h,t,sky,leisure,fx,point,k){
   const x=(w-836)/2,y=h-418;
   const days=leisure.days||0;
   const stage=!leisure.garden?-1:days>=15?3:days>=7?2:days>=3?1:0;
   const {roofBack,art}=scenery(sky,stage,leisure.style);
   const horizon=y+172,offset=horizon*1.44-w*.5;
   Ambience.backdrop(g,w,horizon,t,sky,sky.backdrop,offset);
   if(w>span){
     const reach=(w-span)/2;
     g.drawImage(roofBack,0,0,64,418,0,y,reach+1,418);
     g.drawImage(roofBack,span-64,0,64,418,w-reach-1,y,reach+1,418)
   }
   g.save();g.translate(x,y);g.drawImage(roofBack,-margin,0);
   const pieces=fx.pieces||{1:fx.level&1,2:fx.level&2,3:fx.level&4};
   const plan=fx.layout||FreePlan.make('garden',fx.deck||RoofDeck.original,{},pieces,{...leisure,terrace:fx.lanterns});
   const active=fx.groups.filter(v=>!v.trip?.relocation&&v.arrive>=1&&(!v.previous||fx.reduced||v.since>=(v.trip?.transition||1.25)))
     .flatMap(v=>v.actions||[v.activity]);
   const pos=(a,b)=>point(x+a,y+b);
   const anchors={feed:plan.pond?pos(plan.pond.x,plan.boxes.pond.b+15):pos(418,371)};
   if(fx.editDeck)anchors.pads=plan.pads.map(([u,v])=>pos(u,v-40));
   if(plan.flower){
     const [a,b]=plan.points[plan.flower];
     anchors.water={...pos(a,b+10),reach:round(85*k)}
   }
   const autoFeed=active.includes('feed')?unit(((t%6)-.95)/3):0;
   const visit=fx.meeting?.kind==='fish'?fx.meeting.age:null;
   const school=visit==null?autoFeed:unit((visit-2.6)/4.8);
   const objects=[];
   for(const [id,[cx,cy]] of Object.entries(plan.points)){
     const turn=plan.turns[id],kind=RoofDeck.kind(id),side=turn%2;
     if(turn===4)continue;
     const selected=fx.selected===id;
     if(kind==='pond'){
       g.save();g.translate(cx,cy);
       if(side)g.scale(1.62,.495);
       g.rotate(PI*turn/2);
       const {sheet,x,y}=art.pond;
       g.drawImage(sheet,-x,-y);
       g.translate(-425,-282);
       water(g,t,days,unit(fx.feed)||school,fx.reduced?null:visit,turn);g.restore();
       continue
     }
     objects.push({y:selected?Infinity:cy-(kind==='bench'?64:0),paint(){
       // Give walkers a visible silhouette as they pass behind tall props.
       const box=plan.boxes[id];
       const fading=!selected&&fx.queue.some(p=>p.y<cy&&cy-p.y<(kind==='gate'||kind==='arch'?130:53)&&
         Math.abs(p.x-cx)<box.r-cx+14&&(p.walking||p.leg||p.gesture));
       g.save();g.translate(cx,cy);
       if(fading)g.globalAlpha=.67;
       if(turn>=2)g.scale(-1,1);
       if(side&&kind!=='bench'){
         const scale=({gate:.38,arch:.27,string:.21,tea:.69,scope:.69,grill:.59,bed:.47})[kind]||.84;
         g.transform(scale,kind==='p'?.14:.32,0,1,0,0)
       }
       if(kind==='bench'){
         if(side)sideBench(g);
         else{
           bench(g,0,0);
           if(turn===2)for(const u of [-75,71])bar(g,u,-68,6,47,'#5c3837')
         }
       }else if(kind==='scope')telescope(g,t,active.includes('scope'),{x:0,y:-12});
       else if(kind==='grill'){
         barbecue(g,t,active.some(a=>['grill','picnic','roast','taste'].includes(a)),{x:0,y:0});
         bar(g,-40,-41,14,4,'#ffb456');bar(g,26,-41,8,6,'#723147')
       }else if(kind==='p'){
         const sprite=Furniture.designs.garden[Number(id.slice(1))-4];
         if(sprite)Furniture.sprite(g,sprite[1],0,0,3,t)
       }else{
         const tile=art[kind];
         g.drawImage(tile.sheet,-tile.x,-tile.y);
         if(kind==='arch'){
           g.translate(-104,-242);
   for(const u of [34,178]){
     const v=118+round(1.8*sin(t*1.3+u));
     bar(g,u,87,2,v-87,'#351f30');
     halo(g,u,v,39,'#ff894c87');
     oval(g,u,v,13,17,'#a52549');oval(g,u,v,10,16,'#f45448');
     oval(g,u,v,6,15,'#ffac55');bar(g,u-2,v-13,4,26,'#ffdc81');
     for(const j of [-1,1])bar(g,u-7,v+j*15,14,3,'#482037');
     bar(g,u-1,v+18,3,8,'#ffba5d')
   }
         }
         if(kind==='pot')blossom(g,fx.water||(active.includes('water')?(t%5)/5:0),fx.reduced)
       }
       g.restore()
     }})
   }
   if(fx.pieces)Furniture.draw(g,t,'garden',fx.pieces,plan.locations,true);
   if(fx.editDeck)pads(g,plan,fx.editDeck,t);
   for(const group of fx.groups)guests(g,t,{...fx,...group,plan,
     before:group.trip?.relocation?.layout||plan},'garden',plan.entry[0],pos,k,anchors);
   if(typeof CompanionCats!=='undefined'&&!fx.editFree)CompanionCats.roof(g,t,fx,plan,anchors,pos,leisure);
   paintWalkers(fx,plan,t,objects);
   fx.stage?.paint(g,t,{bar,oval,halo,heart,drink,stroke});
   g.restore();
   g.save();g.translate(0,horizon);
   WindowCity.precipitation(g,t,sky,w,246,offset);g.restore();
   if((fx.level&4)&&sky.weather==='clear')for(let i=0;i<33;i++){
     const u=(i*133)%w+sin(i*.25+t*.81)*14,v=y+128+i*19%268+cos(i+t)*14;
     if(leisure.style==='sakura'||sky.phase!=='night'){
       bar(g,u,(i*75+t*26)%h,5,3,'#ffb7d5')
     }else if(sky.phase==='night'&&sin(i+t*1.2)>.08){
       halo(g,u,v,7,'#ffe74b73');bar(g,u,v,2,2,'#fff9bc')
     }
   }
   return anchors
 }
 // View down the long axis of a tub. The water, steam and bamboo stream
 // stay level and upright, while the two bathers sit at different depths.
 function sidePool(g,t,stone){
   const ink='#25172b',r=(...args)=>bar(g,...args),o=(...args)=>oval(g,...args);
   o(0,9,79,54,'#1d112996');
   if(stone){
     o(0,1,76,54,ink);o(0,-5,74,52,'#524356');
     for(let i=0;i<24;i++){
       const a=i*PI/12,x=66*cos(a),y=46*sin(a),s=10+2*sin(i*13);
       o(x,y,s+2,10,ink);o(x,y-3,s,9,i%2?'#766478':'#625775');
       o(x-2,y-6,s-2,5,i%2?'#aa96a5':'#9488a0');r(x-5,y-10,7,2,'#dab7a4')
     }
   }else{
     o(0,-1,76,57,ink);
     for(let i=-8;i<=8;i++){
       const x=i*8,y=Math.sqrt(1-(x/72)**2)*47;
       r(x-4,y-24,8,30,'#5c3040');r(x-4,y-21,7,25,i%2?'#bc6744':'#d18048');
       r(x-3,y-19,1,22,'#eda862');r(x-4,y-5,8,4,'#502944');r(x-4,y-5,8,1,'#995562')
     }
     o(0,-13,76,49,ink);o(0,-14,73,46,'#f9b074');o(0,-15,68,43,'#844442')
   }
   const cy=stone?-5:-11;
   o(0,cy,62,43,'#183449');o(0,cy+2,60,40,grad(g,cy-36,78,'#195772','#3197a1','#72d9bd'));
   for(let i=0;i<38;i++){
     const y=i*31%68-34,x=sin(i*5.7+t*.28)*Math.sqrt(1-(y/40)**2);
     r(46*x-4,cy+y,6+3*sin(t+i),2,i%3?'#9afff599':'#2e7f9688')
   }
   if(stone){
     r(45,-86,15,66,ink);r(48,-84,9,61,'#91a345');r(49,-83,3,59,'#dfe78b');
     r(17,-84,48,14,ink);r(19,-82,43,10,'#aba84f');r(19,-81,43,3,'#f0e083');
     for(const u of [24,29,56])r(u,-82,2,10,'#705930');
     o(18,-77,6,7,'#edd57c');o(18,-77,4,5,'#41362c');
     for(let j=0;j<53;j++){
       const x=15-8*Math.sqrt(j/52);
       r(x,-76+j,5,1,'#79dbe8');r(x+1+sin(t*9-j*.32),-76+j,2,1,'#e3feff')
     }
     for(let j=0;j<3;j++){
       const f=(t*.82+j/3)%1;
       g.beginPath();g.ellipse(10,-22,4+f*16,1+f*6,0,0,2*PI);
       g.strokeStyle='#cbffff99';g.lineWidth=1.5;g.stroke()
     }
   }
   const dx=round(4*sin(t*.87))+(stone?-13:19),dy=round(2*cos(t*1.34));
   o(dx,dy,19,6,'#b9f7dd');r(dx-16,dy-6,32,8,ink);r(dx-14,dy-5,28,5,'#edac65');
   for(const x of [dx-8,dx+6]){r(x-4,dy-13,9,9,'#eeecd8');r(x-3,dy-12,7,3,'#529786')}
   for(let i=0;i<7;i++){
     const f=(t*.31+i*.381)%1;
     for(let j=0;j<10;j++)r(-53+16*i+5*sin(t+i+j*.39),-4-f*68-j*2,9+f*6,3,'rgba(232,255,255,'+(.13*sin(f*PI))+')')
   }
 }
 function sideSeats(g,t,room,duo){
   const game=room==='games',tea=room==='tea',cat=room==='cat';
   const r=(...args)=>bar(g,...args),o=(...args)=>oval(g,...args);
   if(game){
     r(-17,-96,9,96,'#121731');r(13,-116,8,107,'#383663');
     halo(g,0,-104,60,'#29d9ff48');
     for(let i=-38;i<38;i+=2){
       const y=-135-round(i*.44);
       r(i,y-5,3,72,'#100f2d');r(i,y-2,3,66,'#43cee7');r(i,y+1,3,60,'#15163e');
       if(i%12===0)r(i,y+29,3,2,'#ede3ff')
     }
     r(38,-155,6,67,'#463779');r(38,-155,3,67,'#7462c8');
     for(const d of [-1,1])r(d*29-2,-113-d*13+9*sin(t*3+d),5,17,d>0?'#ff6ba2':'#62edff');
     const x=23*sin(t*3);r(x,-107-.44*x+13*cos(t*2),5,5,'#ffe6a1')
   }
   if(!tea){
     // A stitched border follows the two chairs down the diagonal.
     g.save();g.translate(0,-4);g.transform(1,0,.58,1,0,0);
     const border=game?'#7369bc':cat?'#ee9e91':'#dd974d';
     o(0,2,53,50,'#160e2ecc');o(0,0,52,48,border);
     o(0,-1,50,46,game?'#241e46':cat?'#774368':'#693341');
     for(let i=0;i<48;i++){
       const a=i*PI/24;
       r(46*cos(a),41*sin(a)-2,2,2,game&&i%2?'#76eafa':border)
     }
     g.restore()
   }
   for(const d of [-1,1]){
     const x=39*d,y=30*d-8;
     const trim=tea?'#ebbb6e':cat?'#ffab7a':game?d<0?'#57e9ff':'#ff7ca8':'#e7a15a';
     if(!cat&&!tea){
       const tone=game?'#443679':'#88423c',shine=game?'#937acf':'#df8361';
       g.save();g.translate(x,y);g.scale(d,1);
       for(const u of [-19,13]){
         r(u-4,0,9,16,'#261a2f');r(u-2,4,4,9,shine);r(u-2,11,4,2,trim)
       }
       r(7,-51,23,56,'#20162f');r(10,-54,17,5,'#20162f');
       r(10,-49,17,47,tone);r(10,-51,15,5,trim);r(23,-47,4,43,trim);
       r(12,-44,3,24,shine);r(11,-41,12,4,trim);r(11,-39,9,3,shine);
       for(let i=0;i<3;i++)r(16,-30+5*i,4,2,trim);
       if(game)halo(g,19,-34,23,d>0?'#ff6fa640':'#73e8ff40');
       g.restore()
     }
     o(x,y,31,14,'#261930');o(x,y-2,29,12,trim);
     o(x,y-4,26,10,tea?'#75a265':game?'#423874':'#a9435a');
     o(x,y-6,23,8,tea?'#92b06e':game?'#6452a4':'#da7367');
     for(let j=-3;j<=3;j++)r(x+j*6,y-(tea?8:4)+Math.abs(j),tea?3:2,tea?7:2,tea?'#d4da89':trim)
   }
   if(cat){
     for(let i=0;i<3;i++){
       const x=-4+i*6,y=-25+12*i+3*sin(t*2+i);
       o(x,y,9,9,'#45203a');o(x,y-1,7,7,['#ffd377','#fa8e99','#80e1e5'][i]);r(x-3,y-5,5,2,'#fff2a7')
     }
   }else if(game){
     // The two gamepads rest on their charging dock.
     o(0,-10,16,7,'#18122f');r(-10,-18,20,10,'#555197');
     for(const d of [-1,1]){
       r(d*7-4,-20,8,10,d===1?'#ff668e':'#51caff');r(d*7-2,-18,4,4,'#281837')
     }
     r(-3,-18,6,8,'#1b1430');r(-2,-15,4,2,'#8bfced')
   }else{
     r(-6,-39,12,42,'#3d2031');r(-3,-37,5,36,'#984542');
     o(0,-31,32,17,'#43202b');o(0,-36,31,16,'#d38550');o(0,-38,28,14,'#efab6e');
     if(tea){o(9,-52,13,14,'#375459');o(9,-55,11,11,'#427c7b');r(0,-67,18,4,'#8ad7af');r(6,-71,6,5,'#f9d269')}
     else{
       o(12,-37,11,5,'#9c5351');o(12,-39,11,5,'#fff0be');
       r(4,-49,16,10,'#cb594e');r(4,-46,16,4,'#ffcf77');r(4,-51,16,4,'#fff6da');
       o(12,-53,4,4,'#fa4562');r(10,-55,2,2,'#ffcf98')
     }
     for(const d of duo||tea?[-1,1]:[-1]){
       const x=-9+d*6,y=-42+d*7;
       o(x,y,10,4,'#61322b');r(x-6,y-9,12,10,'#fff4cf');o(x,y-9,6,2,tea?'#8f9e53':'#744134');
       for(let i=0;i<3;i++)r(x+i*3-4+sin(t+i),y-13-(t*.77+i/3)%1*16,2,4,'#fffaec9d')
     }
   }
 }
 // Shared two-seat furniture for the smaller party.
 function windowSeat(g,t,room,duo,x,turn){
   const games=room==='games',cat=room==='cat';
   g.save();g.translate(x,212);
   if(turn>=2)g.scale(-1,1);
   if(turn%2){
     if(room==='spa')sidePool(g,t,false);
     else sideSeats(g,t,room,duo);
     g.restore();return
   }
   g.translate(0,-212);g.scale(.84,1);
   if(room==='spa'){
     oval(g,0,221,147,30,'#13192d');
     oval(g,0,216,144,31,'#733943');
     for(let j=-12;j<=12;j++){
       const x=j*11,h=Math.sqrt(1-(x/144)**2)*30;
       bar(g,x-5,206+h,9,9,j%2?'#e19753':'#c57947');
       bar(g,x-5,212+h,10,2,'#442d36')
     }
     oval(g,0,206,143,31,'#80543a');oval(g,0,201,142,30,'#ffc88c');
     oval(g,0,201,132,26,'#284452');oval(g,0,204,127,22,'#3a969f');
     oval(g,0,205,115,19,'#70c4ba');
     for(let j=0;j<6;j++){
       const f=(t*.3+.18*j)%1;
       oval(g,-107+40*j+sin(t+j)*7,201-f*84,6+f*6,7+f*14,'rgba(239,255,249,'+(.32*(1-f))+')')
     }
     for(let j=0;j<22;j++)bar(g,round(110*sin(j*2.1)+4*cos(t*2+j)),202+round(13*cos(j)),9,2,'#e5ffda91')
   }else if(room==='tea'){
     // Woven mats, low lacquer table and a pot between two tea bowls.
     oval(g,0,220,145,23,'#20162c8a');
     for(const d of [-1,1]){
       const x=d*77;
       oval(g,x,203,52,17,'#211d2a');oval(g,x,201,50,15,'#bd8749');
       oval(g,x,198,49,14,'#ffdda0');oval(g,x,197,44,12,'#599579');
       oval(g,x,195,39,9,'#9dc075');
       for(let j=-3;j<=3;j++)bar(g,x+j*9,193,5,2,'#cee084');
       bar(g,d*36-5,183,10,32,'#321729');bar(g,d*36-3,188,5,23,'#9b4931')
     }
     bar(g,-52,177,104,14,'#401a29');bar(g,-49,179,98,8,'#9e432f');
     bar(g,-53,175,106,4,'#ffbd6c');
     oval(g,0,165,18,14,'#353045');oval(g,0,166,15,11,'#4e8e87');
     bar(g,-12,152,24,4,'#92c794');bar(g,-3,148,6,5,'#ffd569');
     for(const dx of [-33,33]){
       oval(g,dx,175,13,3,'#4e212e');bar(g,dx-9,164,18,11,'#e7c698');
       oval(g,dx,164,10,4,'#fff6d3');oval(g,dx,164,7,3,'#7ca446');
       for(let j=0;j<3;j++)bar(g,dx+3*sin(t+j),160-16*((t*.6+j/3)%1),2,5,'#fffbeaad')
     }
   }else{
     oval(g,0,212,142,28,'#15132b99');
     oval(g,0,207,139,25,games?'#3b81bc':cat?'#9c7eb0':'#86514b');
     oval(g,0,205,133,22,games?'#1d2249':cat?'#604776':'#603442');
     for(const dx of [-71,71]){
       const edge=games?dx<0?'#50e5ff':'#ff6aaa':cat?'#fab487':'#e29b62';
       if(!cat){
         bar(g,dx-42,142,84,65,'#211631');bar(g,dx-38,146,76,55,edge);
         bar(g,dx-34,150,68,42,games?'#242852':'#753b41')
       }
       oval(g,dx,199,50,13,'#291934');oval(g,dx,194,47,11,edge);
       oval(g,dx,191,39,8,cat?'#d57086':games?'#534185':'#b95c50')
     }
     if(games){
       bar(g,-49,64,98,63,'#0b1129');bar(g,-46,67,92,57,'#56dcff');bar(g,-43,70,86,51,'#161633');
       for(const s of [-1,1])bar(g,35*s-2,88+13*sin(t*3+s),5,18,s<0?'#50e5ff':'#ff6aaa');
       bar(g,30*sin(t*3),94+16*cos(t*2),5,5,'#fffeb2');
       halo(g,0,96,54,'#5074e438')
     }else if(cat){
       for(let j=0;j<3;j++){
         const x=-12+13*j,y=210-7*sin(t*2+j);
         oval(g,x,y,9,9,'#402138');oval(g,x,y-2,8,8,['#ef9286','#fae196','#92ddda'][j]);
         bar(g,x-5,y-5,10,2,'#fff9c6')
       }
     }else{
       bar(g,-5,180,10,36,'#412138');bar(g,-16,211,32,6,'#251829');
       oval(g,0,180,46,13,'#48243a');oval(g,0,175,45,12,'#efae73');
       for(const dx of duo?[-16,16]:[-5]){
         oval(g,dx,173,13,4,'#f9dcb4');bar(g,dx-8,160,16,13,'#fff4ca');oval(g,dx,160,8,3,'#864037');
         for(let j=0;j<3;j++)bar(g,dx+3*sin(t+j),156-16*((t*.6+j/3)%1),2,5,'#fffbeaad')
       }
     }
   }
   if(turn===2){
     if(games){
       bar(g,-42,69,84,53,'#302b58');
       for(let i=0;i<7;i++)bar(g,-33+i*10,76,5,12,'#171832');
       bar(g,-12,96,24,14,'#14192e');bar(g,-4,100,8,44,'#3c365e');
       bar(g,-24,142,48,5,'#686398');bar(g,30,115,6,3,'#5bfff2')
     }else if(room==='spa'){
       for(const y of [217,222,227]){bar(g,55,y,40,7,'#a06448');bar(g,57,y,36,4,'#ffeac5')}
     }else if(room==='tea'){
       bar(g,-36,192,73,5,'#572735');bar(g,-34,192,67,2,'#ef9860')
     }
   }
   g.restore()
 }
 function indoor(g,w,h,t,room,sky,leisure,fx,point,k){
   const level=fx.level,cat=room==='cat',spa=room==='spa';
   const side=fx.groups.find(v=>v.zone==='window'),main=fx.groups.find(v=>v.zone!=='window');
   const x=(w-750)/2,y=fx.floorY;
   const play=unit(fx.play),busy=main&&main.arrive>=1&&!main.trip?.relocation;
   const u=play||(busy?unit((t%7)/5):0);
   const plan=fx.layout||RoomPlan.layout(fx.interior||RoomPlan.defaults[room]);
   const center=plan.rug??plan.table??plan.screen??plan.bath;
   const anchors={play:point(x+center,h-16),pads:RoomPlan.pads.map((_,i)=>point(x+125+i*250,y+164))};
   roomSides(g,t,w,h,sky,room,level,x,y);
   g.save();g.translate(x,y);
   for(const a of [0,250,500,750]){
     bar(g,a-4,-y,9,151+y,'#191630');bar(g,a-2,-y,2,145+y,'#86647a');
     if((level&4)&&room==='games'){
       const col=a%500?'#f95bb8':'#51deff';
       bar(g,a-1,0,3,148,col);halo(g,a,136,39,col+'68')
     }else if(level&(spa?2:4)){
       bar(g,a-2,-y,4,43+y,'#30172a');
       bar(g,a-12,38,24,36,'#652e3d');bar(g,a-9,41,18,30,'#ff9547');
       bar(g,a-6,44,12,23,'#fff3a1');halo(g,a,55,50,'#ffb14491')
     }
   }
   const depth=id=>plan.dy?.[id]||0;
   const turnOf=id=>plan.turns?.[id]||0;
   const bottom=id=>depth(id)+FreePlan.shape(room,id,turnOf(id))[2];
   const parts=RoomPlan.defaults[room].slice().sort((a,b)=>bottom(a)-bottom(b));
   for(const id of ['wall',...parts]){
     const turn=turnOf(id);
     g.save();g.translate(0,depth(id));
     if(cat)CatLounge.roomSet(g,plan,level,id);
     else if(id==='bath'&&turn%2){
       g.translate(plan.bath,212);if(turn===3)g.scale(-1,1);sidePool(g,t,true)
     }
     else if(id==='bath'&&turn===2){
       g.translate(2*plan.bath,0);g.scale(-1,1);SocialTerrace.roomSet(g,t,plan,level,u,id)
     }
     else if(spa)SocialTerrace.roomSet(g,t,plan,level,u,id);
     else SocialCafe.roomSet(g,t,room,plan,level,u,id);
     if(['tree','handheld','pastry','soak','tea'].includes(id))
       windowSeat(g,t,id==='tea'?'tea':room,side?.visitors.length>1,plan[id],turn);
     if(id==='tea')for(const d of [-1,1])
       Furniture.sprite(g,'grass',plan.tea+(turn%2?49:105)*d,turn%2?194-d*(turn===1?38:-38):175,1.65,t,turn);
     g.restore()
   }
   Furniture.draw(g,t,room,fx.pieces,plan.locations||RoomPlan.sitesFor(room),false,plan.turns);
   if(fx.meeting){
     const locate=id=>{
       const group=fx.groups.find(a=>a.visitors.some(p=>p.id===id));
       if(group)return RoomPlan.seat(plan,room,group.zone,group.actions,group.visitors.findIndex(p=>p.id===id))
     };
     plan.host=locate(fx.meeting.host);plan.guest=locate(fx.meeting.guest)
   }
   for(const group of fx.groups){
     const before=group.trip?.relocation?.before;
     guests(g,t,{...fx,...group,plan,before:group.trip?.relocation?.layout||(before&&RoomPlan.layout(before))},room,w-x+48,(a,b)=>point(x+a,y+b),k,anchors)
   }
   if(cat)CatLounge.roomPets(g,t,plan,level,fx.reduced?4:fx.catClock??t,fx.reduced?null:fx.catMove,
     leisure.catDays>=7,play||(busy?(t%6)/6:0),busy&&main.actions[0]==='cat',fx.queue);
   paintWalkers(fx,plan,t);
   fx.stage?.paint(g,t,{bar,oval,halo,heart,drink,stroke});
   if(play&&room!=='games'&&!cat)heart(g,center,134+depth(room==='cafe'?'table':'bath')-53*play,1.9*sin(PI*play));
   if(fx.editRoom){
     const item=fx.editRoom,a=plan[item];
     g.setLineDash([10,5]);g.lineWidth=3;g.strokeStyle='#82ffda';
     const [half,back,front]=FreePlan.shape(room,item,turnOf(item)),v=212+depth(item);
     g.beginPath();g.ellipse(a,v+(front+back)/2,half+5,(front-back)/2+5,0,0,PI*2);g.stroke();
     const zone=['tree','pastry','handheld','soak','tea'].includes(item)?'window':'main';
     const action=({sofa:'read',rug:'cat',tree:'observe',table:'cafe',pastry:'cake',screen:'games',tea:'onsenTea',bath:'spa'})[item]||item;
     for(let i=0;i<(['sofa','brew'].includes(item)?1:2);i++){
       const [u,v]=RoomPlan.seat(plan,room,zone,[action,action],i);
       halo(g,u,v+11,24,'#62ffeec2');oval(g,u,v+11,17,13,'#0f233deb');
       for(const d of [-1,1])oval(g,u+5*d,v+11+d*2,3,6,'#8affdc')
     }
   }
   g.restore();
   return anchors
 }
 function draw(g,w,h,t,room,sky,leisure={},fx={}){
   if(!(w>0&&h>0))return {};
   const visitors=(fx.visitors||[]).filter(p=>p?.id).slice(0,2);
   if(visitors[0]&&visitors[0].id===visitors[1]?.id)visitors.pop();
   const groups=fx.groups||(visitors.length?[{...fx,visitors,arrive:fx.arrive??1}]:[]);
   const stage=fx.performance||(fx.meeting?Encounters.stage(fx.meeting,fx.reduced):null);
   // Numeric levels remain supported by the standalone comparison sheet.
   const mask=fx.pieces?Furniture.scene(fx.pieces).mask:(1<<clamp(Math.floor(fx.level||0),0,3))-1;
   fx={...fx,groups,stage,level:mask,queue:[]};
   const roof=room==='garden';
   // Editing keeps a fixed camera. In the live strip, frame the actual
   // furniture and leave room for feet, heads and name tags.
   let top=0,bottom=280;
   if(fx.editFree){top=52;bottom=336}
   else if(!roof&&fx.layout?.custom){
     for(const [id,[,y]] of Object.entries(fx.layout.points)){
       const shape=FreePlan.shape(room,id,fx.layout.turns?.[id]);
       top=Math.max(top,shape[4]-y+5);
       bottom=Math.max(bottom,y+Math.max(35,shape[2]+14))
     }
   }
   const k=roof?Math.min(w/(fx.detail?928:1600),h/418):Math.min(w/750,h/(top+bottom));
   fx.floorY=roof?h/k-418:top+(h/k-top-bottom)*.76;
   const point=(x,y)=>({x:x*k,y:clamp(y*k,12,h-14)});
   if(fx.reduced)t=0;
   g.save();g.beginPath();g.rect(0,0,w,h);g.clip();g.scale(k,k);
   g.imageSmoothingEnabled=false;
   const anchors=roof?garden(g,w/k,h/k,t,sky||night,leisure,fx,point,k)
     :indoor(g,w/k,h/k,t,room,sky||night,leisure,fx,point,k);
   anchors.world={x:(w/k-(roof?836:750))/2,y:fx.floorY,k};
   if(fx.editing){
     const {x,y}=anchors.world;
     anchors.sites=(fx.layout?.locations||(roof?Furniture.sites[room]:RoomPlan.sitesFor(room))).map(([u,v])=>point(x+u,y+v-(roof?36:21)))
   }
   if(fx.layout?.custom&&!fx.moment&&!fx.meeting){
     const labels=Object.keys(anchors).filter(key=>key.startsWith('guest')).map(key=>anchors[key]);
     for(const a of labels){
       if(a.above||a.y-a.reach<25)continue;
       const overlaps=labels.some(b=>a!==b&&!b.above&&Math.abs(a.x-b.x)<45&&b.y>a.y&&b.y-b.reach-5<a.y);
       if(overlaps){a.y-=a.reach+13;a.reach=-a.reach+5;a.above=true}
     }
   }
   g.restore();return anchors
 }
 return {draw}
})();
