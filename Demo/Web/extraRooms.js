// Two alternate G3 studio interiors. Built once when the floor is composed,
// underneath the optional desk lamp, live display traces, chairs and staff.
function drawExtraRoom(g,mapArt,style){
  'use strict';
  if(style!==3&&style!==4)return;
  g.save();
  g.beginPath();g.rect(0,118,418,549);g.clip();
  g.imageSmoothingEnabled=false;
  const reef=style===4;
  const ink=reef?'#251329':'#0b0f27', accent=reef?'#ff9676':'#a9a2ff',
    bright=reef?'#ffebbd':'#edeaff',cyan='#60efff',gold='#ffae4a';
  let seed=671+style;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  function ramp(x,y,u,v,...colors){
    const gr=g.createLinearGradient(x,y,u,v);
    colors.forEach((c,i)=>gr.addColorStop(i/(colors.length-1),c));return gr
  }
  const down=(y,h,...colors)=>ramp(0,y,0,y+h,...colors);
  const across=(x,w,...colors)=>ramp(x,0,x+w,0,...colors);
  function glow(x,y,w,h,c){
    g.save();g.translate(x,y);g.scale(w,h);
    const gr=g.createRadialGradient(0,0,0,0,0,1);
    gr.addColorStop(0,c);gr.addColorStop(1,c.slice(0,7)+'00');
    r(-1,-1,2,2,gr);g.restore()
  }
  function oval(x,y,w,h,c,stroke=0){
    g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);
    if(stroke){g.lineWidth=stroke;g.strokeStyle=c;g.stroke()}else{g.fillStyle=c;g.fill()}
  }
  function shape(c,...v){
    g.beginPath();g.moveTo(v[0],v[1]);
    for(let i=2;i<v.length;i+=2)g.lineTo(v[i],v[i+1]);
    g.closePath();g.fillStyle=c;g.fill()
  }
  function bevel(x,y,w,h,b,c){
    shape(c,x+b,y,x+w-b,y,x+w,y+b,x+w,y+h-b,x+w-b,y+h,x+b,y+h,x,y+h-b,x,y+b)
  }
  function trace(c,...v){
    for(let i=2;i<v.length;i+=2){
      const x=v[i-2],y=v[i-1],dx=v[i]-x,dy=v[i+1]-y,n=Math.max(1,Math.abs(dx),Math.abs(dy));
      for(let k=0;k<=n;k++)r(Math.round(x+k*dx/n),Math.round(y+k*dy/n),1,1,c)
    }
  }
  function led(x,y,w,h,c=accent,core=bright){
    glow(x+w/2,y+h/2,w+12,h+13,c+'7c');r(x,y,w,h,c);
    if(w>h)r(x+1,y,w-2,1,core);else r(x,y+1,1,h-2,core)
  }
  function star(x,y,c){
    r(x-2,y,5,1,c);r(x,y-2,1,5,c);r(x,y,1,1,'#fff');glow(x,y,8,8,c+'87')
  }
  function dust(x,y,w,h,n,c,d){
    for(let i=0;i<n;i++)r(x+rand(w),y+rand(h),1+rand(4),1,rand(2)?c:d)
  }
  function bars(x,y,w,h,c){
    for(let i=0;i<w;i+=3){
      const n=2+rand(h-2);r(x+i,y-n,2,n,c);r(x+i,y-n,2,1,bright)
    }
  }
  function plate(x,y,w,h){
    bevel(x,y,w,h,3,ink);
    bevel(x+1,y+1,w-2,h-2,3,down(y,h,...(reef?
      ['#fb925e','#944440','#5e3130','#351e2d']:['#a4a1c9','#485481','#2a284c','#141731'])));
    r(x+4,y+2,w-8,1,'#fffbf450');
    for(const u of [x+3,x+w-5])for(const v of [y+4,y+h-6]){
      r(u,v,2,2,ink);r(u,v+2,2,1,'#ffe8ff55')
    }
  }

  // Angled service tug, including the nacelles and two-line fuselage markings.
  function shuttle(x,y,size){
    g.save();g.translate(x,y);g.scale(size,size);
    for(const v of [-9,7]){
      glow(-31,v,34,8,'#326fffbc');glow(-27,v,20,5,'#55f3ffce');
      shape('#6bb1ff',-57,v,-25,v-3,-25,v+3);
      shape('#deffff',-42,v,-24,v-2,-24,v+2)
    }
    shape('#121630',-28,8,-32,-1,-23,-8,-26,-25,-16,-22,-3,-12,12,-8,28,1,24,9,5,14,-19,13);
    shape('#d4d7ff',-22,-9,-24,-23,-17,-20,-6,-10);
    shape('#6879be',-20,-18,-16,-17,-10,-11,-19,-10);
    shape('#a065fa',-24,-23,-19,-21,-14,-16,-23,-18);
    bevel(-29,-13,22,9,2,ink);r(-26,-12,16,3,'#747cbd');r(-27,-10,3,5,cyan);
    shape('#7b77ac',-27,-4,-13,-10,5,-9,20,-3,36,4,30,9,6,12,-23,9);
    shape('#dae3ff',-26,-5,-12,-10,4,-9,18,-4,36,4,9,4,-7,2);
    shape('#a19dce',-6,3,35,4,29,7,2,9);
    shape('#38375f',-8,7,33,6,26,10,-14,12);
    shape('#3a447c',3,-9,11,-8,28,0,21,2,9,0);
    shape('#131941',5,-9,12,-7,26,0,14,0,8,-3);
    trace('#99f7ff',7,-8,13,-6,21,-2);trace(cyan,9,-4,16,-2,23,-1);
    trace(ink,12,-6,15,-2);trace('#f1f1ff',-11,-9,3,-9);
    shape('#7658db',-19,-6,-8,-8,-2,-3,10,2,-3,2);
    shape(ink,-29,16,-23,6,10,2,3,10,-18,19,-28,19);
    shape('#9dabe2',-26,17,-21,7,7,3,1,9,-20,17);
    shape('#e6f6fc',-26,14,-16,7,4,4,-2,7);
    shape('#795fe0',-18,13,-2,7,-6,11,-25,18);
    bevel(-31,2,23,11,3,ink);r(-28,3,17,7,'#506096');r(-28,3,15,2,'#e3dbff');
    r(-30,5,4,6,'#78f5ff');r(-30,6,2,4,'#fff');r(-24,5,2,6,ink);
    r(-20,6,5,2,accent);r(-14,5,2,4,ink);r(20,4,9,1,'#d46263');
    star(-22,-22,gold);star(29,4,cyan);g.restore()
  }
  function spaceport(){
    r(16,133,386,180,down(133,180,'#24234c','#080e25','#31385a','#171633'));
    // Violet arc of a nearby planet, with bands of cloud and orbital lights.
    bevel(38,142,342,133,12,ink);bevel(40,144,338,129,10,'#7a75a1');
    bevel(42,145,334,125,9,'#070e26');
    r(46,150,326,115,down(150,115,'#0c103e','#1e2064','#7d3790','#fa8e9b'));
    g.save();g.beginPath();g.rect(46,150,326,115);g.clip();
    glow(278,189,125,72,'#174db7cc');glow(136,194,104,55,'#a244eb72');
    for(let i=0;i<290;i++)r(45+rand(325),150+rand(110),1+rand(2),1,rand(2)?'#f1f8ffbd':'#baafffa7');
    for(const [x,y] of [[92,181],[161,170],[119,214],[210,185],[286,194],[325,167],[345,214]])star(x,y,bright);
    glow(135,188,33,33,'#e19affb0');oval(135,188,17,17,down(171,34,'#ffdfbb','#e788be','#7047b3'));
    oval(130,192,15,15,'#382979');oval(131,191,13,13,'#412c84');
    for(let i=0;i<13;i++)r(124+rand(21),201+rand(9),2+rand(27),1,'#ffc6c741');
    for(let x=46;x<372;x++){
      const top=Math.round(227+(x-279)**2*.00078);
      r(x,top-10,1,13,down(top-10,13,'#fba7ff00','#f7adffc0'));
      r(x,top,1,45,down(top,38,'#fcf0ff','#8cceff','#5c77d6','#394584','#161c4a'));
      r(x,top,1,1+rand(2),'#fffbff')
    }
    for(let i=0;i<390;i++){
      const x=48+rand(320),y=Math.round(231+(x-279)**2*.00078)+rand(26);
      r(x,y,1+rand(15),1,rand(3)?'#dfdbff48':'#1a399753')
    }
    trace('#fff7cc99',66,224,89,219,107,212);star(108,212,gold);
    for(const x of [88,322]){
      shape('#11172f',x,147,x+8,147,x+1,265,x-5,265);
      trace('#575380',x,150,x-5,265);trace('#8784ae',x+7,150,x,265);
      r(x+1,174,2,17,'#aabafd')
    }
    shuttle(239,206,1.38);
    for(let y=150;y<265;y+=3)r(46,y,326,1,'#0b154216');
    g.restore();
    r(46,265,326,9,down(265,9,'#090b1c','#898db8','#2d365c','#101327'));
    // Two server masts carry the window frame. Keep the G3 console textures.
    for(const x of [18,353]){
      plate(x,140,47,170);
      g.drawImage(mapArt,79,178,37,119,x+5,153,37,145);
      r(x+5,153,37,145,'#5234a36b');
      for(const y of [147,302])led(x+9,y,28,2);
      for(const u of [x+4,x+41])for(const y of [170,237])led(u,y,2,31);
      for(let i=0;i<3;i++)r(x+17+5*i,284,3,3,i?cyan:gold)
    }
    for(const x of [69,272]){
      plate(x,138,77,14);led(x+12,147,53,3);
      glow(x+37,153,72,19,'#9d8dff66')
    }
    // Single bank of flight controls with three recessed displays.
    bevel(66,269,286,43,6,ink);
    for(let i=0;i<3;i++){
      const x=69+94*i;
      plate(x,278,92,31);
      for(let d=0;d<2;d++){
        r(x+10+42*d,292,31,10,ink);
        for(let n=0;n<9;n++)r(x+12+42*d+n*3,294,1,6,'#484778')
      }
      bevel(x+5,250,80,38,3,ink);bevel(x+7,252,76,32,2,'#6b7097');
      r(x+9,254,72,28,'#101337');
      instrument(x+10,255,70,26,i);
      led(x+33,286,22,2,i===1?cyan:accent)
    }
    led(125,310,168,2,'#7f64ee',accent);
    glow(209,316,174,26,'#7c63ee74')
  }

  // Fan corals use thick shaded branches and a forked, rounded crown.
  function coral(x,y,h,col,tip){
    function limb(x0,y0,length,dx,w,depth){
      const u=x0+dx,v=y0-length;
      const mid=y0-Math.floor(length*.42);
      for(let t=0;t<length;t++){
        const f=Math.max(0,(mid-(y0-t))/(mid-v));
        const l=x0+Math.round(dx*f*(2-f)),m=y0-t;
        r(l-w,m,2*w+1,1,'#662a57');r(l-w+1,m,2*w,1,col);r(l-w+1,m,1,1,tip)
      }
      if(depth===0){
        r(u-w+1,v,2*w,3,tip);r(u,v-1,1,2,bright);return
      }
      const n=Math.max(5,Math.floor(length*.65));
      limb(u,v+3,n,-Math.ceil(n*.68),w-1,depth-1);
      limb(u,v+3,n+rand(4),Math.ceil(n*.56),w-1,depth-1);
      if(depth===2)limb(x0,mid,n+3,(dx<=0?1:-1)*n,w-1,1)
    }
    limb(x,y,Math.round(h*.53),rand(9)-4,h>32?4:3,2);
    glow(x,y-h*.75,22,22,col+'49')
  }
  function fish(x,y,k,mirror){
    g.save();g.translate(x,y);g.scale(mirror?-k:k,k);
    shape('#6a2746',-7,-3,-15,-8,-14,8,-7,4);
    shape('#ff9539',-7,-2,-14,-6,-13,6,-7,3);
    shape('#8f3c42',-4,-4,0,-10,5,-8,8,-3);
    r(-1,-8,6,4,'#ffb451');
    oval(1,0,11,7,'#52203a');oval(1,0,10,6,down(-6,12,'#ffdd6e','#ff8b24','#ef553b'));
    for(const [u,h] of [[-6,3],[2,5]]){
      r(u-1,-h,4,2*h+1,'#652f47');r(u,-h,2,2*h+1,'#fff9de')
    }
    r(6,-3,4,4,'#fffaff');r(7,-2,3,3,ink);r(8,-2,1,1,bright);
    r(9,2,2,1,'#b13443');trace('#ffe588',-4,1,0,2,-2,4);
    g.restore()
  }
  function aquarium(){
    r(18,132,382,184,down(132,184,'#2e1729','#52252f','#2c1b32'));
    for(let x=19;x<400;x+=7){
      r(x,138,3,139,'#84453c');r(x+3,138,1,139,'#cd744464')
    }
    bevel(38,141,342,149,13,ink);
    bevel(40,143,338,145,13,down(143,145,'#ffa374','#bb573b','#663238','#eb8452'));
    bevel(43,146,332,139,11,'#0d1632');
    // Salt-water window. Refracted light from the ripples reaches the sand.
    bevel(47,151,324,130,8,down(151,130,'#8effef','#0eaccd','#0b5686','#1a376a','#203660'));
    g.save();g.clip();
    for(let i=0;i<12;i++){
      const x=65+rand(300),width=10+rand(50);
      shape(down(153,120,'#cafff644','#96fed100'),x,151,x+width,151,x-36,275,x-55-width,275)
    }
    for(let i=0;i<280;i++)r(47+rand(310),152+rand(10),2+rand(12),1,rand(2)?'#68efff70':'#d3ffffb5');
    for(let i=0;i<240;i++)r(48+rand(322),160+rand(109),1+rand(2),1,'#befff686');
    for(let i=0;i<24;i++){
      const x=77+rand(235),y=181+rand(56);
      r(x,y,6,2,'#15567ea8');r(x-1,y-1,1,4,'#15567ea8')
    }
    for(let i=0;i<34;i++){
      const x=50+rand(327),h=rand(34)+Math.round(Math.abs(210-x)/6);
      for(let t=0;t<h;t++){
        const u=x+Math.round(Math.sin(t*.19+i)*3),v=274-t;
        r(u,v,3,1,'#10345b');r(u,v,1,1,'#30c39a');
        if(t%7===1)r(u-(t%2?2:0),v,5,2,'#1c8584')
      }
    }
    for(let i=0;i<29;i++){
      const x=50+rand(320),y=275-rand(14);
      oval(x,y,8+rand(14),4+rand(7),'#0f2448');oval(x,y-4,8,3,'#345581')
    }
    for(const [x,h] of [[77,47],[100,67],[129,35],[166,22],[188,29],[242,25],[269,42],[302,57],[341,44]]){
      coral(x,273,h,x%2?'#f86662':'#f44485',x%2?'#ffc971':'#ffb4bc')
    }
    // Short anemone colonies between the taller branching corals.
    for(const x of [69,124,140,195,227,252,292,326,354]){
      for(let i=0;i<19;i++){
        const u=x+rand(24)-12,h=6+rand(10);
        trace('#54dec0',u,271,u-2,266,u+1,271-h);
        r(u,270-h,3,2,i%3?'#afffb3':'#fff6bf');
        r(u,272-h,2,4,'#39a4a3')
      }
    }
    shape('#995984',45,272,101,270,145,274,228,269,302,272,372,266,372,283,45,283);
    dust(50,273,314,8,300,'#ffb181','#7e417c');
    fish(157,214,1.38,false);fish(204,229,.83,false);fish(262,191,1.12,true);
    for(const [x,y] of [[225,206],[246,214],[276,208],[180,190],[165,180]]){
      shape('#a9e8ff',x-8,y-3,x-7,y+3,x-2,y);oval(x,y,4,2,'#85d6ff');
      r(x+1,y-1,2,1,'#12417a');r(x-2,y-2,4,1,'#ebfeff')
    }
    for(const x of [95,170,217,323]){
      for(let i=0;i<6;i++){
        const u=x+rand(11),v=182+rand(78),radius=1+rand(3);
        oval(u,v,radius,radius,'#bcfff993',.7);r(u-1,v-radius,2,1,'#f1ffff')
      }
    }
    for(let y=152;y<278;y+=3)r(48,y,322,1,'#10235612');
    g.restore();
    r(48,282,322,4,down(282,4,'#27132a','#ffa66b','#522132'));
    // Copper pipes and two suspended inspection lights.
    for(const x of [25,357]){
      plate(x-3,136,39,155);
      r(x+3,147,25,128,across(x+3,25,'#35142c','#ae5942','#d89569','#954632','#3c1f30'));
      for(const y of [154,176,233,267]){
        bevel(x,y,32,9,2,ink);
        r(x+2,y+1,28,6,across(x+2,28,'#643836','#fac793','#945239','#643735'))
      }
      oval(x+16,207,14,14,ink);oval(x+16,207,12,12,'#eea878');
      oval(x+16,207,10,10,'#56314a');
      for(let i=0;i<9;i++){
        const a=Math.PI*(i/8*1.5+.75);
        r(x+15+Math.round(Math.cos(a)*8),206+Math.round(Math.sin(a)*8),2,2,i<7?bright:accent)
      }
      trace('#ff804f',x+16,207,x+21,202);r(x+15,206,3,3,gold);
      const u=x<50?96:322;
      for(const dx of [-1,1])r(u+dx,134,1,30,ink);
      bevel(u-9,158,18,7,2,ink);bevel(u-7,158,14,6,2,'#a3594b');
      oval(u,172,12,13,'#4e253a');oval(u,172,10,11,'#fc7344');
      oval(u,172,8,10,'#ffc570');oval(u,172,5,8,'#ffefb8');
      r(u-7,180,14,3,'#5b2a28');r(u-4,183,8,2,gold);
      glow(u,172,39,39,'#ffa136a2');r(u-3,165,3,11,'#fff6be')
    }
    // Different objects on the two specimen trays come from the library.
    r(20,289,378,39,across(20,378,'#572633','#a96543','#5d2c31'));
    g.drawImage(mapArt,866,293,345,37,26,289,366,39);
    r(25,289,368,39,'#bd39423d');
    for(const u of [52,322]){
      plate(u,253,44,46);led(u+7,253,31,2)
    }
    g.drawImage(mapArt,1133,262,36,38,326,257,36,38);
    g.drawImage(mapArt,873,262,36,38,56,257,36,38);
    for(const [x,h,col] of [[119,19,'#ff7364'],[140,12,'#5edff7'],[271,22,'#ffb642'],[292,13,'#69f9bb']]){
      oval(x,296,10,3,'#22142aaa');
      r(x-4,286-h,8,10,ink);r(x-3,287-h,6,8,'#a3dfe9');
      bevel(x-8,291-h,16,h+5,3,ink);bevel(x-7,292-h,14,h+3,3,'#9dc0bb');
      r(x-6,296-h,12,h-2,col);r(x-5,296-h,2,h-5,'#ffffffa4');
      r(x-4,286-h,8,3,'#ce8954');r(x-5,288-h,10,2,'#ffba76')
    }
    plate(163,281,92,25);instrument(171,285,76,16,1);led(186,308,46,2);
    glow(206,298,126,37,'#ff815347')
  }

  // A small chart in each monitor. All displays use the same inset as the
  // live activity indicator, leaving a clear area for its four scan lines.
  function instrument(x,y,w,h,n){
    g.save();g.translate(x,y);g.beginPath();g.rect(0,0,w,h);g.clip();
    const color=reef?'#ff7359':'#9b87ff',edge=reef?'#5aeabf':cyan;
    r(0,0,w,h,down(0,h,...(reef?['#451e3c','#591f41','#142339']:['#161f46','#2d2767','#111e47'])));
    for(let i=2;i<w;i+=8)r(i,0,1,h,'#c7ceff16');
    for(let i=2;i<h;i+=6)r(0,i,w,1,'#c7ceff16');
    const cx=Math.floor(w*.67),cy=Math.floor(h/2);
    r(3,3,12,2,accent);r(17,3,5,2,'#fff9d7');
    if(n===0||n===2){
      for(let i=8;i<h-3;i+=3){
        r(3,i,5+rand(10),1,rand(2)?accent:edge);r(18,i,5+rand(7),1,'#e0d7ff80')
      }
      if(reef){
        if(n===0)fish(cx,cy,.82,true);
        else coral(cx,h-3,h-7,'#ff6859','#ffdb8d')
      }else if(n===0){
        for(const d of [5,9,13])oval(cx,cy,d,d,accent,.8);
        trace(edge,cx-15,cy,cx+15,cy);trace(edge,cx,cy-14,cx,cy+14);
        shape('#b4c6ff66',cx,cy,cx+7,cy-11,cx+13,cy-1);star(cx+6,cy-4,bright)
      }else shuttle(cx,cy+2,.5)
    }else if(n===3){
      for(let i=1;i<w-2;i++){
        const dy=Math.round(Math.sin(i*.18)*5+Math.sin(i*.44)*2);
        const amplitude=reef?Math.round(8*Math.sin(i*.14)):13-Math.abs(13-i%26);
        r(i,cy+dy-1,1,2,edge);r(i,cy+amplitude-4,1,1,accent);
      }
      for(let i=3;i<w-3;i+=4)r(i,h-4,2,2,i%3?color:gold)
    }else{
      const v=h-3;
      bars(4,v,Math.floor(w*.39),Math.max(4,h-8),color);
      const dx=Math.floor(w*.48);
      const points=[];
      for(let i=0;i<7;i++){
        const px=dx+Math.floor(i*(w-dx-5)/6),py=4+rand(h-9);
        points.push(px,py);r(px-1,py-1,3,3,i%2?gold:edge)
      }
      trace(edge,...points);r(dx,v-1,w-dx-3,1,color)
    }
    for(let i=1;i<h;i+=3)r(0,i,w,1,'#0b0c261c');
    r(w-8,2,5,1,edge);g.restore()
  }

  if(reef){
    // Use the deep wood floor and workbenches at the existing seat spacing.
    g.drawImage(mapArt,827,132,430,535,0,132,418,535);
    r(14,327,389,340,down(327,340,'#f84b4233','#9f21423f','#89243b45','#8e264c55'));
    for(const x of [28,388])for(let y=350;y<655;y+=69)led(x,y,2,21);
    aquarium()
  }else{
    // Cool the original brushed steel without hiding its wear or reflections.
    r(0,312,405,355,across(0,405,'#41247338','#533b9b37','#202d604d','#59469338','#35215a4d'));
    for(const [x,y] of [[26,312],[23,354],[19,397],[14,464],[9,535],[5,611],[391,312],[392,354],[392,397],[392,464],[392,535],[392,611]]){
      led(x,y,3,21)
    }
    for(const [x,w] of [[10,31],[85,45],[194,49],[296,31],[358,32]])led(x,657,w,3);
    spaceport()
  }
  // Accent lights continue across the two rows, leaving the central passage
  // and all four chair footprints untouched.
  const displays=reef?[[75,347,97,35],[257,347,88,35],[78,496,94,35],[257,496,89,35]]:
                      [[86,347,93,35],[251,347,93,35],[85,496,94,35],[251,496,93,35]];
  displays.forEach(([x,y,w,h],n)=>{
    const cx=x+Math.floor(w/2),barX=reef?(n%2?299:121):(n%2?297:128);
    glow(cx,y+18,w*.83,53,accent+'55');
    r(x-1,y-1,w+2,h+2,ink);
    instrument(x,y,w,h,n);
    r(x,y,w,1,accent+'a7');
    glow(cx,y+h+7,65,19,accent+'65');
    const barY=n<2?329:477;
    glow(barX,barY,43,20,accent+'ac');led(barX-19,barY,39,4);
    for(const u of [barX-52,barX+51]){
      for(const v of [y+73,y+81])led(u-4,v,9,1)
    }
  });
  for(const x of [0,403]){
    g.drawImage(mapArt,431,301,15,365,x,134,15,533);
    r(x,134,15,533,reef?'#702d397f':'#35257780');
    r(x===0?15:401,134,2,533,ink);
    for(let y=158;y<660;y+=108)led(x+6,y,3,18)
  }
  for(const x of [24,349])led(x,656,43,2);
  g.restore()
}

// Two self-contained lounge bays. Keep every piece of furniture inside its
// own bay, even when it becomes the last one visible at the edge of the map.
function drawAnnexLobby(g,mapArt,i){
  'use strict';
  if(i<4)return;
  g.save();g.beginPath();g.rect(0,667,418,274);g.clip();
  g.imageSmoothingEnabled=false;
  const music=i%2===1,ink='#110f24',gold='#ffa536',cream='#fff5be';
  let seed=music?653:348;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  function fade(x,y,a,b,...stops){
    const p=g.createLinearGradient(x,y,a,b);
    stops.forEach((c,n)=>p.addColorStop(n/(stops.length-1),c));return p
  }
  const down=(y,h,...stops)=>fade(0,y,0,y+h,...stops);
  const across=(x,w,...stops)=>fade(x,0,x+w,0,...stops);
  function glow(x,y,w,h,color){
    g.save();g.translate(x,y);g.scale(w,h);
    const p=g.createRadialGradient(0,0,0,0,0,1);
    p.addColorStop(0,color);p.addColorStop(1,color.slice(0,7)+'00');r(-1,-1,2,2,p);g.restore()
  }
  function oval(x,y,w,h,color,stroke=0){
    g.beginPath();g.ellipse(x,y,w,h,0,0,2*Math.PI);
    if(stroke){g.lineWidth=stroke;g.strokeStyle=color;g.stroke()}else{g.fillStyle=color;g.fill()}
  }
  function path(color,width,...xy){
    g.beginPath();g.moveTo(xy[0],xy[1]);
    for(let j=2;j<xy.length;j+=2)g.lineTo(xy[j],xy[j+1]);
    if(width){g.lineWidth=width;g.strokeStyle=color;g.stroke()}
    else{g.closePath();g.fillStyle=color;g.fill()}
  }
  function box(x,y,w,h,b,color){
    path(color,0,x+b,y,x+w-b,y,x+w,y+b,x+w,y+h-b,x+w-b,y+h,x+b,y+h,x,y+h-b,x,y+b)
  }
  function reflection(x,y,color,width){
    glow(x,y,width,64,color+'67');
    for(let k=0;k<75;k++){
      const u=x-width*.5+rand(width),v=y-26+rand(69);
      r(Math.round(u),v,2+rand(14),1,color+(rand(3)?'24':'4b'))
    }
  }
  // Only clean tile strips are repeated. Their native grain helps the new
  // section meet the showroom floor without duplicating the sofa or arcade.
  const sx=music?834:418;
  g.drawImage(mapArt,sx,667,418,69,0,667,418,69);
  for(let k=0;k<8;k++)g.drawImage(mapArt,sx,710,418,26,0,736+26*k,418,26);
  r(0,736,418,205,down(736,205,'#1d295000','#151d3a43','#211c3766','#30223766'));
  g.beginPath();g.rect(0,743,418,198);g.clip();
  glow(209,873,232,76,'#070d22d9');

  function rock(x,y,w){
    const h=Math.floor(w*.73);
    oval(x,y+1,w+2,h*.48,'#0d152699');
    path(ink,0,x-w,y-2,x-w+3,y-h,x+2,y-h-2,x+w-2,y-h+1,x+w,y,x,y+2);
    path('#535674',0,x-w+1,y-2,x-w+4,y-h+1,x+2,y-h-1,x+w-3,y-h+1,x+w-1,y-1,x,y);
    path('#858896',0,x-w+4,y-h+1,x+2,y-h-1,x+w-3,y-h+2,x-2,y-3);
    r(x-w+4,y-h,w-3,1,'#c9afad')
  }
  function grass(x,y){
    for(let k=0;k<14;k++){
      const dx=rand(35)-17,h=10+rand(20);
      const mid=x+Math.round(dx*.5);
      path('#133132',3,x,y,mid,y-h+3,x+dx,y-h+rand(7));
      path(k%2?'#85b632':'#527c26',2,x,y,mid,y-h+3,x+dx,y-h);
      r(mid,y-h+2,2,2,'#d8ec58')
    }
  }
  function cherry(x,y){
    // Branches remain visible between the scalloped crowns.
    for(const [u,v,a,b] of [[-51,-54,-17,-32],[-30,-60,-14,-41],[39,-56,13,-41],
                             [66,-49,24,-30],[15,-62,1,-45],[-62,-40,-30,-27]]){
      const pts=[x,y,x-9,y-13,x+a,y+b,x+u,y+v];
      path(ink,8,...pts);path('#673045',5,...pts);path('#bd6062',1,...pts)
    }
    path('#28152e',0,x-17,y+1,x-8,y-10,x-13,y-20,x-5,y-31,x+6,y-19,x+2,y-10,x+13,y+1);
    path('#995653',3,x+9,y-1,x,y-11,x-7,y-20,x-4,y-29);
    for(const [u,v,w] of [[-49,-49,23],[-6,-54,29],[42,-47,30],[-32,-61,23],[16,-65,25],
                            [66,-43,20],[-65,-38,19],[-27,-40,18],[10,-45,16],[40,-36,15]]){
      const cx=x+u,cy=y+v;
      oval(cx,cy,w,10,'#4f193d');
      for(let j=0;j<19;j++){
        const px=cx+rand(w*2)-w,py=cy+rand(14)-8;
        oval(px,py,6,5,'#9d2961');oval(px,py-2,5,4,'#de4583');
        r(px-3,py-5,6,3,'#fe7ead')
      }
      for(let j=0;j<86;j++){
        const px=cx+rand(w*2)-w,py=cy+rand(17)-12;
        r(px,py,1+rand(4),1+rand(2),rand(3)?'#ff99bc':'#ffe8da')
      }
      glow(cx,cy-6,w,20,'#ff78a63c')
    }
  }
  function lantern(x,y){
    oval(x,y,18,5,'#1010268a');
    for(const [w,v,h] of [[24,9,8],[10,24,15],[26,28,6],[32,49,5]]){
      box(x-w/2,y-v,w,h,2,ink);
      r(x-w/2+2,y-v+1,w-4,h-3,across(x-w/2,w,'#3a3949','#9b8792','#554751'));
      r(x-w/2+2,y-v+1,w-4,1,'#b79e8b')
    }
    r(x-11,y-45,22,17,ink);r(x-9,y-45,18,15,gold);r(x-7,y-44,14,13,cream);
    r(x-1,y-44,2,15,'#774024');r(x-9,y-38,18,2,'#80472a');
    path(ink,0,x-17,y-48,x,y-60,x+17,y-48);
    path('#827587',0,x-13,y-49,x-1,y-58,x+11,y-49);
    r(x-2,y-62,4,5,'#cc9b61');glow(x,y-36,48,50,'#ff9627bf');
    glow(x,y-36,20,25,'#ffcd53a4')
  }
  function pond(){
    for(const x of [53,174,348])reflection(x,907,x===174?'#19cef9':'#f7a536',35);
    // Elevated slate rim and a low, glassy pool with ripples and petals.
    box(22,794,374,113,24,ink);box(24,796,370,109,23,'#3e334e');
    box(23,789,372,111,22,'#171425');box(25,791,368,107,20,'#878092');
    box(27,792,364,104,20,down(792,104,'#534658','#40364d','#766378'));
    for(let u=55;u<380;u+=28){
      r(u,889,2,14,ink);r(u+2,890,1,8,'#a59491')
    }
    box(35,799,348,92,22,'#11192e');box(38,801,342,87,21,down(801,87,'#0e2540','#075672','#137d8d','#122342'));
    g.save();g.clip();
    for(let j=0;j<450;j++){
      const u=40+rand(333),v=800+rand(90);
      r(u,v,1+rand(13),1,rand(2)?'#66deeb55':'#06264e7f')
    }
    glow(113,842,77,47,'#f1529670');
    for(let j=0;j<82;j++)r(41+rand(165),812+rand(69),2+rand(3),2,'#ff86ab8d');
    for(const [x,y,angle] of [[121,856,-.26],[178,834,2.9],[166,872,.45]]){
      oval(x,y,24,7,'#97ffff80',.8);
      g.save();g.translate(x,y);g.rotate(angle);
      path('#ffa144',0,-7,0,-18,-4,-15,0,-18,4);
      oval(0,0,12,4,'#ffefca');oval(6,0,5,4,'#ff722a');r(-6,-3,5,5,'#ff722a');
      r(8,-3,2,2,ink);r(8,2,2,1,ink);g.restore()
    }
    g.restore();
    for(const x of [42,66,135,180,216,282,353,370])grass(x,814+rand(11));
    for(let j=0;j<18;j++)rock(44+rand(331),810+rand(14),6+rand(7));
    cherry(108,827);rock(97,831,12);rock(118,830,10);
    for(let j=0;j<36;j++){
      const u=34+rand(183),v=778+rand(62);
      r(u,v,2,1,'#ffc9e7');r(u+1,v+1,2,1,'#ff7da1')
    }
    grass(361,861);grass(374,867);grass(41,873);
    for(const x of [39,61,83,201,327,345,371])rock(x,879+rand(8),8+rand(6));
    lantern(65,879);lantern(344,838);
    // Arched lacquered bridge. The posts follow the tangents of its deck.
    function arch(j){return Math.round(20*Math.sin(Math.PI*j/24))}
    for(let j=0;j<24;j++){
      const x=207+j*5,y=856-arch(j);
      r(x,y,6,28,'#471628');r(x,y+1,5,21,'#bc5a36');
      r(x,y+1,4,19,'#e98c51');r(x,y+3,1,19,'#ffa56a');
      r(x,y+23,5,3,'#9a2430')
    }
    for(const v of [854,879]){
      for(let k=0;k<=24;k+=4){
        const x=207+k*5,y=v-arch(k);
        r(x-2,y-18,6,22,ink);r(x-1,y-17,4,20,'#cc323e');r(x,y-17,1,17,'#f77b48');
        r(x-2,y-19,6,3,gold);r(x-2,y-20,5,1,cream)
      }
      for(let j=0;j<24;j++){
        const x=207+j*5,y=v-12-arch(j),z=v-12-arch(j+1);
        path('#540e2c',6,x,y,x+5,z);path('#ff5144',3,x,y-1,x+5,z-1);
        path('#ffae65',1,x,y-2,x+5,z-2)
      }
    }
  }

  function speaker(x,y){
    box(x,y,33,71,3,ink);box(x+2,y+2,29,67,2,across(x,33,'#39334b','#161326','#362a41'));
    r(x+4,y+2,25,1,'#8485ae');
    for(const [v,w] of [[16,9],[46,13]]){
      const u=x+16;
      oval(u,y+v,w,w,'#0b0c1c');oval(u,y+v,w-1,w-1,'#9e7c9c',1);
      oval(u,y+v,w-3,w-3,down(y+v-w,w*2,'#706880','#13152d'));
      oval(u,y+v,4,4,ink);r(u-1,y+v-3,3,1,'#916394')
    }
    r(x+12,y+63,7,1,'#6fe8ff')
  }
  function drum(x,y,w){
    oval(x,y+4,w+2,w+2,ink);oval(x,y,w+2,w+2,'#080d22');
    oval(x,y,w,w,across(x-w,w*2,'#88688e','#dfb2ba','#8e7189'));
    oval(x,y,w-2,w-2,'#511c43');oval(x,y,w-3,w-3,down(y-w,2*w,'#9d3267','#422054'));
    oval(x,y,w-5,w-5,'#ed928e',.8);
    for(let k=0;k<8;k++){
      const u=x+Math.round(Math.sin(k*Math.PI/4)*w),v=y+Math.round(Math.cos(k*Math.PI/4)*w);
      r(u-1,v-1,3,3,ink);r(u,v,2,2,'#f8d9c3')
    }
  }
  function stage(){
    for(const x of [59,181,253,359])reflection(x,909,x<200?'#fd53a7':'#38cbff',34);
    // Low velvet stage, oak acoustic slats and a pair of spotlights.
    box(25,838,368,66,14,ink);box(27,840,364,61,13,'#392738');
    box(25,831,368,61,13,ink);
    box(27,833,364,57,12,down(833,57,'#5b3046','#8b433f','#59304a'));
    for(let k=0;k<280;k++)r(37+rand(324),843+rand(45),3+rand(20),1,rand(2)?'#14132c41':'#ff945c41');
    for(let y=847;y<890;y+=10)r(32,y,354,1,'#351629');
    for(let x=45;x<377;x+=18){
      r(x,892,14,6,'#170e21');r(x+2,895,10,2,x<200?'#ff62b9':'#53c9ff')
    }
    box(40,751,338,102,7,ink);box(43,754,332,96,6,'#2a1c31');
    for(let u=48;u<374;u+=6)r(u,758,4,87,across(u,4,'#976362','#573249','#331f32'));
    r(48,756,322,4,'#140f24');r(54,756,310,1,'#e09a6b');
    for(const x of [69,348]){
      const c=x<200?'#ff4fa4':'#34caff';
      path(down(760,98,c+'aa',c+'00'),0,x-9,760,x+9,760,x+(x<200?104:-12),855,x+(x<200?12:-104),855);
      r(x-13,757,26,9,ink);r(x-10,761,20,4,c);r(x-9,763,18,2,'#fef5ff');
      glow(x,771,60,40,c+'88');glow(x,845,68,62,c+'60')
    }
    for(let u=99;u<324;u+=6){
      const h=6+rand(19),c=u<209?'#ff60a9':'#45ddff';
      r(u,787-Math.floor(h/2),3,h,c+'ae');
      r(u,787-Math.floor(h/2),3,1,cream)
    }
    oval(209,786,38,32,'#1a1332');oval(209,786,34,28,'#c56cff',2);
    glow(209,786,54,43,'#a442ffa4');
    for(const [line,c] of [[6,'#ff43be'],[3,'#ffddf5']]){
      path(c,line,199,796,199,777,220,772,220,791);
      oval(194,796,7,5,c);oval(215,791,7,5,c)
    }
    speaker(43,794);speaker(342,794);
    // Electric piano with cross stand, pads, keys and adjustable stool.
    oval(124,864,42,7,'#190e25a3');
    for(const [u,v] of [[97,151],[151,97]]){
      path(ink,6,u,868,v,837);path('#9884a4',1,u,866,v,835)
    }
    box(80,812,88,30,3,ink);r(83,815,82,21,'#484055');
    for(let k=0;k<12;k++){
      r(86+k*6,817,4,3,ink);r(86+k*6,817,3,2,k%3?gold:'#46e6ff')
    }
    r(84,823,80,13,ink);
    for(let k=0;k<20;k++)r(85+k*4,824,3,11,'#f4e7dc');
    for(let k=0;k<19;k++)if(![2,6].includes(k%7))r(88+k*4,823,2,7,ink);
    r(86,838,76,2,'#e75e74');
    for(const u of [115,134])r(u,866,3,15,ink);
    box(108,859,35,11,3,ink);r(110,860,31,5,'#95334d');r(112,860,27,1,'#ff8e9f');
    // Cymbals, snare and a full kick drum, slightly staggered in depth.
    oval(273,871,62,8,'#100921af');
    for(const [u,v] of [[234,810],[315,802]]){
      r(u-2,v,4,864-v,ink);r(u,v,1,864-v,'#b1b4cf');
      path('#a9a1bd',2,u-11,866,u,855,u+10,866);
      oval(u,v,21,6,ink);oval(u,v-1,20,5,down(v-6,10,'#ffc676','#9f5626','#ffba50'));
      r(u-15,v-3,29,1,cream);r(u-2,v-9,4,7,ink);r(u,v-7,1,4,gold)
    }
    drum(237,848,13);drum(311,847,15);drum(272,850,23);
    drum(257,823,11);drum(282,821,12);
    path('#ffc383',2,261,850,267,850,270,842,275,857,279,850,283,850);
    // Flame-coloured guitar leaning into its floor stand.
    g.save();g.translate(193,855);g.rotate(.26);
    r(-4,-46,8,49,ink);r(-2,-46,4,49,'#bc7651');
    for(let v=-42;v<-6;v+=4)r(-2,v,4,1,'#e19d6e');
    box(-5,-55,10,14,3,ink);r(-3,-53,6,11,gold);
    for(const u of [-7,5])for(let v=-52;v<-41;v+=5)r(u,v,3,2,'#e2bca4');
    for(const [u,v,w,h] of [[-5,-7,8,10],[6,-6,7,8],[0,6,15,13]]){
      oval(u,v,w+1,h+1,ink);oval(u,v,w,h,'#d64523');oval(u,v,w-2,h-2,'#ff832b')
    }
    oval(3,2,7,10,'#fdf1c6');r(-3,-21,6,25,ink);r(-5,6,10,3,'#4c2631');
    for(const u of [-1,1])r(u,-47,1,54,'#ffdabe');
    g.restore()
  }
  if(music)stage();else pond();
  g.restore()
}
