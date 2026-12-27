'use strict';
// Articulated seated poses, in 100-unit crown-to-floor coordinates. The
// existing painted views supply the matching face, hair and uniform. The
// chair, sleeves and props are drawn in layers around the seated hip.
window.WorkArt=(()=>{
 const poses=new Set(['laptop','desktop','swivel','think','notes','sip','hello','pet']);
 const ink='#100f26',light='#d9eaff',navy='#262947';
 const uniforms=[
   ['#294ad6','#fafaff','#7adaff','#2535a3'],
   ['#0e8e92','#e4fffb','#67ffe7','#176067'],
   ['#c93145','#453657','#ff987c','#272037'],
   ['#3d52ef','#f6fbff','#ffda58','#2a3999']
 ];
 // Follow the bottom of the hair on the front cels, leaving room for the
 // long braids, ponytail and curls on either side of the collar.
 const mouths=[[-4,-4,-4,-5,-5],[-7,9,-5,-4,-5],[-7,-6,-5,-15,-6],[-3.5,-4,-6.5,-5.6,-6.4]];
 const lipY=[[-48,-50,-49,-50,-48],[-49,-48,-50,-48,-49],[-48,-50,-49,-50,-47],[-50.4,-47.6,-46.7,-47.4,-50.6]];
 const hair=[
   [null,null,null,[-52,-10,-30,-10,-24,-35,-17,-42,16,-42,21,-36,22,-31,24,-25,21,-12,50,-12],null],
   [[-48,-36,-22,-36,-18,-42,9,-40,16,-40,21,-39,23,-26,55,-25],null,
    [-46,-31,-25,-31,-17,-42,10,-40,15,-37,18,-29,54,-29],null,
    [-51,-34,-22,-34,-15,-41,12,-39,24,-39,27,-28,52,-28]],
   [null,[-54,-31,-23,-31,-20,-41,8,-40,16,-41,22,-38,25,-31,53,-31],null,
    [-52,-12,-29,-12,-28,-25,-29,-31,-27,-40,9,-40,14,-37,19,-25,17,-12,55,-12],null],
   [null,null,[-47,-32,-25,-32,-19,-40,12,-40,20,-41,23,-24,54,-24],null,
    [-51,-25,-22,-25,-17,-38,-17,-43,10,-43,17,-39,21,-26,53,-26]]
 ];
 const smooth=v=>{v=Math.min(1,Math.max(0,v));return v*v*(3-2*v)};
 const {sin,cos,PI}=Math;
 function oval(g,x,y,w,h,color){
   g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,2*PI);g.fill()
 }
 function line(g,color,w,...p){
   g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(p[0],p[1]);
   for(let i=2;i<p.length;i+=2)g.lineTo(p[i],p[i+1]);
   g.stroke()
 }
 function box(g,x,y,w,h,r,fill,edge=ink,stroke=1.8){
   g.fillStyle=fill;g.beginPath();g.roundRect(x,y,w,h,r);g.fill();
   if(edge){g.strokeStyle=edge;g.lineWidth=stroke;g.stroke()}
 }
 function wheelbase(g,x){
   line(g,ink,5,x,-18,x,-9);line(g,'#505982',2,x,-16,x,-10);
   for(const i of [-1,0,1]){
     const foot=x+i*12,y=i?-5:-3;
     line(g,ink,3.8,x,-9,foot,y);line(g,'#4c557e',1.6,x,-9,foot,y);
     oval(g,foot,y+1,2.4,2.2,ink);oval(g,foot-.3,y+.6,1.4,1.1,'#454769')
   }
   box(g,x-17,-21,34,9,4,'#22244a');
   line(g,'#484d7e',2,x-14,-17,x+12,-17)
 }
 function backrest(g,x,w,tint){
   box(g,x-w,-41,w*2,23,6,navy);
   box(g,x-w+1.6,-39.5,2*w-3.2,17,4,'#454a76',null);
   line(g,'#777fae',1,x-w+3,-37,x+w-3,-37);
   box(g,x-w+3,-34,w*2-6,12,3,'#2a2d57',null);
   if(w>9){
     box(g,x-6,-34,12,6,2,'#14203b',ink,1);
     line(g,tint,1.6,x-3,-31.5,x+3,-31.5)
   }
 }
 function arm(g,colors,x,y,elbowX,elbowY,handX,handY){
   const points=[x,y,elbowX,elbowY,handX,handY];
   line(g,ink,12,...points);line(g,colors[3],9,...points);
   line(g,colors[1],7,x,y-1,elbowX,elbowY-1,handX,handY-1);
   line(g,'#ffffff60',1.2,elbowX,elbowY-3,handX,handY-3);
   line(g,colors[0],5,x,y,x+.28*(elbowX-x),y+.28*(elbowY-y));
   line(g,colors[0],8,handX,handY,handX+(elbowX-handX)*.2,handY+(elbowY-handY)*.2)
 }
 function hand(g,x,y,skin){
   oval(g,x,y,5.7,5.1,ink);oval(g,x,y,4.3,3.9,skin);
   oval(g,x-1,y-1.7,2.6,1,'#fff6de99');
   line(g,'#a3494d99',.8,x-.7,y+2,x-.7,y+3.6,x-.1,y+3.7)
 }
 function cup(g,x,y,tilt,accent){
   g.save();g.translate(x,y);g.rotate(tilt);
   box(g,6,3,7,8,3,'#ffe4bc');
   box(g,-9,0,18,15,4,'#fff5db');
   box(g,-7,9,14,4,2,'#ffd58e',null);
   oval(g,0,0,9.7,3.6,ink);oval(g,0,-.2,8.2,2.4,'#fff9e9');
   oval(g,0,.4,6.7,1.7,'#834330');oval(g,-2,.6,2.8,.55,'#d89651');
   oval(g,0,8,3.6,3.4,'#333453');oval(g,0,8,2.5,2.4,accent);
   g.restore()
 }
 function note(g,t,u,colors,skin){
   // Paper rests on the lap. The nib returns at the end of each line.
   g.save();g.translate(-7,-27);g.rotate(-.14);
   box(g,-15,-11,30,23,2,'#c77933');
   box(g,-14,-12,28,21,2,'#fff0c5','#442635',1);
   for(let i=-10;i<=10;i+=5)line(g,navy,1.6,i,-13,i,-10);
   const row=Math.min(2,Math.floor(u*3)),x=-8+15*(u*3%1),y=-5+row*5+sin(27*t);
   for(let i=0;i<=row;i++)line(g,'#a17b72',1.2,-9,-5+5*i,i===row?x:7-i*2,-5+5*i);
   hand(g,-15,3,skin);
   const px=x+6,py=y-4;
   arm(g,colors,18,-5,18,4,px,py);
   line(g,ink,4,x,y,x+14,y-13);line(g,'#ffc652',2,x+2,y-2,x+13,y-12);
   line(g,'#ff7999',2,x+13,y-12,x+14,y-13);hand(g,px,py,skin);
   g.restore()
 }
 // Both road gestures use planted feet. Move the knees, hip, jacket and
 // forearms independently, keeping the original head and its hair outline.
 const reach=u=>smooth((u-.18)/.16)*smooth((.85-u)/.15);
 const palm=u=>[-42+5*sin((u-.32)*PI*9),-25+2.8*cos((u-.32)*PI*9)];
 function strokeCat(g,x,y,h,dir,u){
   const f=reach(u);
   if(f<.65)return;
   const [a,b]=palm(u);
   g.save();g.translate(x,y);g.scale(-dir*h/100,h/100);
   g.globalAlpha*=smooth((f-.65)/.35);
   g.lineCap='round';g.lineJoin='round';
   hand(g,a,b,'#ffe1c7');g.restore()
 }
 function street(g,pet,u,colors,skin,face){
   const wave=pet?0:smooth(u*4)*smooth((1-u)*4);
   const bend=pet?smooth((u-.07)/.23)*smooth((.92-u)/.2):0;
   const dip=18*bend+wave*2*sin(PI*u*4);
   const f=pet?reach(u):wave;
   const hip=6*bend;
   for(const side of [-1,1]){
     const x=hip+6*side,y=-22+dip*.76,knee=side*7-(side<0?12:7)*bend,foot=side*(8+4*bend);
     line(g,ink,11,x,y,knee,-13,foot,-5);
     line(g,colors[3],8.4,x,y,knee,-13,foot,-5);
     line(g,light,5,knee,-12,foot,-5);
     box(g,foot-8,-7,14,7,3,navy);line(g,light,1.6,foot-6,-4,foot-2,-4)
   }
   g.save();g.translate(hip,dip*.8);
   box(g,-14,-46,28,27,7,colors[1]);
   line(g,colors[0],3,-10,-41,-3,-32,5,-41);
   line(g,colors[3],1.5,-3,-32,-3,-20);
   line(g,colors[0],3,-12,-22,12,-22);
   box(g,2,-32,8,5,1,colors[0],ink,.8);line(g,colors[2],1.4,3,-30,8,-30);
   arm(g,colors,10,-36,15,-28,14-12*bend,-19);
   hand(g,14-12*bend,-18,skin);
   g.restore();
   g.save();g.translate(-bend*2,-40+dip);g.rotate(-.2*bend+.08*wave*sin(u*PI*2));g.translate(0,40);
   face();g.restore();
   const [px,py]=pet?palm(u):[-38+6*sin(PI*u*6),-57+3*cos(PI*u*6)];
   const x=-15+(px+15)*f,y=-18+dip*.55+(py+18-dip*.55)*f;
   arm(g,colors,-11,-33+dip*.85,-16-(pet?9:12)*f,-27+(pet?7:-10)*f+dip*.17,x,y);
   hand(g,x,y,skin);
   if(!pet&&wave>.55){
     line(g,'#ffe591',2.7,x-8,y-4,x-12,y-7);
     line(g,'#fff2cd',2.4,x-9,y+2,x-14,y+3)
   }
 }
 function draw(g,x,y,h,slot,pose,t,dir,u=.5,row,team,textures,classic){
   const colors=uniforms[row],accent=colors[2],desk=team+'Desk',move=team+'Move';
   const warm=row===1?slot===3:slot===2;
   const skin=warm?'#f3ac79':'#ffe1c7';
   const blink=t>0&&t%3.83>3.65;
   const breath=t?sin(t*2.56)*.65:0;
   const lift=smooth(Math.min(u,1-u)*4.6);
   g.save();g.translate(x,y);g.scale((dir<0?1:-1)*h/100,h/100);
   g.lineJoin='round';g.lineCap='round';g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
   function cel(sheet,i,top=-110,bottom=2){
     const [sx,sy,w,height,hip,sole,size]=crewRects[sheet][slot+i*5];
     const k=100/size;
     const start=Math.max(0,sole+top/k),end=Math.min(height,sole+bottom/k);
     g.drawImage(textures[sheet],sx,sy+start,w,end-start,-hip*k,(start-sole)*k,w*k,(end-start)*k)
   }
   if(pose==='hello'||pose==='pet'){
     street(g,pose==='pet',u,colors,skin,()=>{
       if(classic){
         g.beginPath();g.rect(-60,-115,120,71);g.clip();
         classic(g,0,1,100,slot,'idle',t,-1,0,['codex','antigravity','cindy','deepseek'][row],false,false);
         return
       }
       const edge=hair[row][slot];
       if(edge){
         g.beginPath();g.moveTo(-60,-110);
         for(let i=0;i<edge.length;i+=2)g.lineTo(edge[i],edge[i+1]);
         g.lineTo(60,-110);g.clip()
       }
       cel(move,0,-110,edge?-10:row===1?-39:-40)
     })
   }else if(pose==='laptop'){
     // A short typing burst followed by a pause to read the screen.
     const tapping=t&&t%3.4<2.3;
     const dip=breath+(tapping?Math.max(0,sin(t*12))*.8:0);
     cel(desk,0,-18);
     g.save();g.translate(0,dip);cel(desk,+blink,-110,-16);g.restore();
     if(tapping){
       const beat=Math.floor(t*9)%5;
       for(let i=0;i<3;i++){
         g.fillStyle=i===beat?light:accent+'a8';g.fillRect(-8+i*3,-20+dip,2,1)
       }
     }
   }else if(pose==='desktop'){
     // The wheels stay on the ground as the hands alternate and the head
     // tracks a line of text. Only the seated upper body is sampled.
     wheelbase(g,6);
     g.save();g.translate(4+2*sin(t*.92),1+breath);
     const typing=t&&t%4.6<3.1;
     for(const d of [-1,1]){
       const tap=typing?1.6*sin(17*t+d*1.4):0;
       hand(g,d*15,-45+tap,skin);
       arm(g,colors,d*12,-39,d*20,-30+tap,d*16,-42+tap);
       oval(g,d*13,-13,5,4,ink);oval(g,d*13,-14,3.4,2,'#454b7d')
     }
     cel(desk,2,-110,-24);
     g.restore();backrest(g,6,16,accent)
   }else if(pose==='swivel'){
     // A profile cel bridges the front and rear. The chair back swings
     // behind the near shoulder before passing in front of the torso.
     const pivot=10-4*u;
     wheelbase(g,pivot);
     const bx=pivot+15*cos(PI*.5*u),w=5+10*u*u;
     if(u<.66)backrest(g,bx,w,accent);
     for(const i of [0,1]){
       const knee=-20+8*u+6*i,foot=-18+10*u+7*i;
       line(g,ink,12,1,-21,knee,-20,foot,-9);
       line(g,colors[3],9,1,-21,knee,-20,foot,-9);
       line(g,light,7,knee,-16,foot,-10);
       box(g,foot-9,-12,13,8,4,navy);line(g,light,1,foot-6,-9,foot-3,-9)
     }
     // Reach for the keyboard as the chair turns. Leave the walking cel's
     // hand-held prop out of this turn, even for the coffee-carrying crew.
     const reach=sin(PI*u);
     box(g,-9,-48,23,28,7,colors[1]);
     line(g,colors[0],3,-6,-28,12,-28);
     arm(g,colors,1,-37,2,-27,-11-7*reach,-25-6*u);
     hand(g,-14-7*reach,-25-6*u,skin);
     g.save();g.translate(5*u-2,-reach*1.35);g.scale(-1,1);
     const braid=row===0&&slot===3,chin=row===0?-45.8:row===2?-43.5:-44.5;
     oval(g,12,chin-6,15,8,ink);oval(g,12,chin-6,14,7,skin);
     g.beginPath();g.moveTo(-60,-110);
     if(braid){g.lineTo(-60,-12);g.lineTo(-32,-12);g.lineTo(-25,chin)}
     else{g.lineTo(-60,-17);g.lineTo(-19,-17);g.lineTo(-8,chin)}
     if(braid){g.lineTo(29,chin);g.lineTo(32,-12);g.lineTo(60,-12)}
     else g.lineTo(60,chin);
     g.lineTo(60,-110);g.clip();
     cel(move,row===1?3:2,-110,-12);
     g.restore();
     if(u>=.66)backrest(g,bx,w,accent)
   }else{
     const thinking=pose==='think',drinking=pose==='sip';
     const mouth=mouths[row][slot],chin=-40;
     const tilt=(thinking ? .12 : drinking ? .055 : -.09)*lift;
     const nod=breath+(thinking?-1:drinking?1.5:2.1)*lift;
     // Preserve the same seated legs and shoes when the laptop is put away.
     g.save();g.beginPath();g.rect(-31,-16,59,17);g.clip();cel(desk,0,-16);g.restore();
     backrest(g,19,8,accent);
     box(g,-17,-24,34,9,4,colors[3]);
     box(g,-10,-45,26,26,6,colors[1]);
     line(g,colors[0],3,-7,-40,1,-32,9,-41);
     line(g,colors[3],1.5,1,-32,1,-21);
     line(g,colors[0],2,-9,-22,14,-22);
     line(g,light,1,-9,-23,8,-23);
     box(g,5,-32,7,5,1,colors[0],ink,.8);
     line(g,accent,1.4,6,-30,10,-30);
     arm(g,colors,-7,-37,-14,-29,-12,-23);
     if(thinking||drinking)hand(g,-13,-22,skin);
     g.save();g.translate(0,chin+nod);g.rotate(tilt);g.translate(0,-chin);
     const edge=hair[row][slot];
     if(edge){
       g.beginPath();g.moveTo(-60,-110);
       for(let i=0;i<edge.length;i+=2)g.lineTo(edge[i],edge[i+1]);
       g.lineTo(60,-110);g.clip()
     }
     cel(move,0,-110,edge?-10:row===1?-39:-40);
     // Quiet expressions for reading, pondering and taking a sip.
     const lip=lipY[row][slot];
     box(g,mouth-6.3,lip-5.9,12.6,11.7,4,warm?'#f9b37f':row===1?'#fee3d2':'#ffdfcb',null);
     if(drinking)oval(g,mouth,lip+1,1.45,1.6,'#782938');
     else{
       g.beginPath();g.moveTo(mouth-2.8,lip+.3);g.quadraticCurveTo(mouth,lip+(thinking?-.6:2.9),mouth+2.8,lip+.2);
       g.lineWidth=1.15;g.strokeStyle='#6d283b';g.stroke()
     }
     g.restore();
     if(thinking){
       const px=9+(mouth+1)*lift,py=-23-17*lift+nod;
       arm(g,colors,12,-33,15,-23,px+2,py+3);
       hand(g,px,py,skin);
       line(g,ink,5,px,py-1,px+3,py-5);line(g,skin,3,px,py-1,px+3,py-5);
       const dots=Math.min(3,Math.floor(6*u));
       for(let i=0;i<dots;i++){
         const ax=-40-i*5,ay=-60-i*6+sin(t*3+i);
         oval(g,ax,ay,2+i*.38,2+i*.38,ink);oval(g,ax,ay,1.3+i*.38,1.3+i*.38,'#ffe9b4')
       }
     }else if(drinking){
       const mx=-14+(mouth+15)*lift,my=-32+(lip+33)*lift+nod+sin(t*5)*.7;
       arm(g,colors,12,-34,17,-24-5*lift,mx+11,my+8);
       cup(g,mx,my,-(.19+.08*sin(t*5))*lift,accent);hand(g,mx+10,my+8,skin)
     }else note(g,t,u,colors,skin)
   }
   g.restore()
 }
 return {poses,draw,strokeCat}
})();
