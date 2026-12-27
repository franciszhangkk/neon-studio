// Two rooms with open standing space for the pair of visitors.
window.SocialCafe=(()=>{
  'use strict';
  const {sin,cos,round,floor,PI}=Math,turn=2*PI,W=418,H=259;
  const ink='#110e24',cream='#fff8cc',gold='#ffac45',aqua='#41ecff',pink='#ff50af';
  const cache=new Map();
  function surface(){
    const art=document.createElement('canvas');art.width=W;art.height=H;return art
  }
  function tools(g){
    const r=(x,y,w,h,col)=>{g.fillStyle=col;g.fillRect(x,y,w,h)};
    const dot=(x,y,col,w=1,h=1)=>r(round(x),round(y),w,h,col);
    function gradient(x,y,u,v,...colors){
      const p=g.createLinearGradient(x,y,u,v);
      colors.forEach((c,i)=>p.addColorStop(i/(colors.length-1),c));return p
    }
    const down=(y,h,...colors)=>gradient(0,y,0,y+h,...colors);
    const across=(x,w,...colors)=>gradient(x,0,x+w,0,...colors);
    function glow(x,y,w,h,col){
      g.save();g.translate(x,y);g.scale(w,h);
      const p=g.createRadialGradient(0,0,0,0,0,1);
      p.addColorStop(0,col);p.addColorStop(1,col.slice(0,7)+'00');
      r(-1,-1,2,2,p);g.restore()
    }
    function box(x,y,w,h,k,col){
      r(x,y+k,w,h-2*k,col);
      for(let j=0;j<k;j++){
        const a=k-j;r(x+a,y+j,w-2*a,1,col);r(x+a,y+h-j-1,w-2*a,1,col)
      }
    }
    function oval(x,y,a,b,col,stroke=0){
      g.beginPath();g.ellipse(x,y,a,b,0,0,turn);
      if(stroke){g.lineWidth=stroke;g.strokeStyle=col;g.stroke()}
      else{g.fillStyle=col;g.fill()}
    }
    function disk(x,y,a,b,col){
      for(let j=-b;j<=b;j++){
        const w=round(a*Math.sqrt(1-(j/(b+.28))**2));dot(x-w,y+j,col,2*w+1)
      }
    }
    function line(col,...v){
      for(let j=2;j<v.length;j+=2){
        const x=v[j-2],y=v[j-1],dx=v[j]-x,dy=v[j+1]-y;
        const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
        for(let i=0;i<=n;i++)dot(x+i*dx/n,y+i*dy/n,col)
      }
    }
    function path(col,...v){
      g.beginPath();g.moveTo(v[0],v[1]);
      for(let i=2;i<v.length;i+=2)g.lineTo(v[i],v[i+1]);
      g.closePath();g.fillStyle=col;g.fill()
    }
    function led(x,y,w,h,col){
      glow(x+w/2,y+h/2,w*.65+10,h*.65+10,col+'98');
      r(x,y,w,h,col);
      if(w>h)r(x+2,y,w-4,1,cream);else r(x,y+2,1,h-4,cream)
    }
    function star(x,y,a,col=cream){
      x=round(x);y=round(y);glow(x,y,a*3,a*3,col+'92');
      r(x-a,y,2*a+1,1,col);r(x,y-a,1,2*a+1,col);r(x,y,1,1,'#fff')
    }
    function pixels(x,y,rows,pal,k=1,flip=false){
      rows.forEach((row,j)=>{
        for(let i=0;i<row.length;i++){
          const color=pal[row[i]];
          if(color)r(x+k*(flip?row.length-i-1:i),y+k*j,k,k,color)
        }
      })
    }
    return {g,r,dot,down,across,glow,box,oval,disk,line,path,led,star,pixels}
  }
  function floorAndWall(b,rnd,game){
    const {r,down,across,glow,box,line,led}=b;
    r(0,0,W,123,down(0,123,...(game?['#172043','#111233','#281846']:['#3d1d23','#80432d','#35212c'])));
    for(let x=0;x<W;x+=6){
      r(x,4,2,116,game?'#04092590':'#2b112292');
      r(x+2,6,1,110,game?'#574d818f':'#e38c485a')
    }
    r(0,119,W,140,down(119,140,...(game?['#0b0c26','#202348','#282349','#0a132d']:['#311d2b','#784336','#79422e','#38212a'])));
    for(let row=0;row<10;row++){
      const y=119+row*15,w=game?58:91;
      for(let x=game?0:-rnd(91);x<W;x+=w){
        r(x,y,w,15,rnd(2)?'#ffffef08':'#090f2925');
        r(x,y,w,1,'#090c2079');r(x,y+1,1,14,'#0f0f225e');r(x+1,y+1,w-2,1,'#fff2e318');
        if(game){
          for(const j of [3,w-4])r(x+j,y+3,1,1,'#0c1334');
          r(x+9,y+12,22,1,'#919eff1e')
        }else for(let i=0;i<13;i++)r(x+rnd(w-17),y+2+rnd(13),2+rnd(15),1,rnd(2)?'#54172e3a':'#fcddbd16')
      }
    }
    r(0,0,W,8,down(0,8,'#0a0c22','#674553','#170e20'));
    for(const x of [0,W-10]){
      r(x,1,10,128,across(x,10,ink,game?'#5575af':'#aa6040','#392239',ink));
      led(x+4,11,2,94,game?(x?pink:aqua):gold);
      for(const y of [6,105,119])r(x,y,10,6,down(y,6,'#834a45','#daa36f',ink))
    }
    // Glints on polished boards follow the pool of light below each fixture.
    for(const x of [45,130,208,288,373]){
      const col=game?(x>210?'#ff33b1':'#385fff'):(x===208?'#9eb9ff':'#ffa532');
      glow(x,160,68,118,col+'55');
      for(let j=0;j<100;j++)r(x+rnd(50)-28,123+rnd(133),1+rnd(15),1,col+(rnd(2)?'26':'13'))
    }
    for(const x of [0,410])r(x,125,8,134,across(x,8,ink,'#594454',ink));
    r(0,251,W,8,down(251,8,ink,'#573844','#2d2031',ink));
    for(const x of [24,314]){
      line('#8e644b',x,253,x+80,253);led(x+14,254,52,2,game?(x>209?pink:aqua):gold)
    }
    box(178,252,62,3,1,'#c4b7ac55')
  }
  function leaves(b,x,y,n,rnd){
    const {line,dot}=b;
    for(let i=0;i<n;i++){
      const dx=rnd(35)-17,dy=-8-rnd(19);
      line('#0b3440',x,y,x+dx*.6,y+dy,x+dx,y+dy+6);
      for(let j=0;j<=13;j++){
        const q=j/13,u=x+dx*q,v=y+dy*q-9*sin(q*PI)+4*q;
        const a=round(2.8*sin(q*PI));
        dot(u,v-a,'#124139',2,2*a+2);dot(u,v-a,i%2?'#548327':'#3a9164',2,a+1);
        dot(u,v-a,i%2?'#cee448':'#82d797',2)
      }
    }
  }
  function coffee(b,rnd,level,part){
    const {g,r,box,oval,line,glow,disk,across,down,led,path}=b;
    const brass=['#7b3b30','#ffbd58','#fff6b2','#d27e35','#542433'];
    if(!part||part==='table'){
    // Tall window between the espresso station and the cake case.
    box(108,7,202,88,6,ink);box(110,9,198,84,5,down(9,84,...brass));
    g.clearRect(114,12,190,75);
    r(114,12,190,75,down(12,75,'#22051e55','#070c2606','#100d2b5e'));
    for(const x of [115,158,255,299]){
      r(x,11,5,76,across(x,5,ink,'#664154',ink));r(x+3,12,1,73,'#ffbc6e61')
    }
    r(114,25,190,3,ink);r(114,27,190,1,'#c79068');
    if((level&4)){
     for(const x of [136,281]){
       r(x-1,5,3,26,ink);r(x,6,1,23,'#d18046');
       box(x-5,22,11,8,2,ink);r(x-3,23,7,5,across(x-3,7,...brass));
       glow(x,42,30,42,'#ff8a27b2');disk(x,35,6,7,'#ffef93');
       path(ink,x-15,36,x-5,26,x+6,26,x+16,36,x+16,38,x-15,38);
       path(across(x-11,22,...brass),x-12,35,x-5,27,x+5,27,x+13,35);
       led(x-13,36,27,3,gold);glow(x,41,18,18,'#ffb23de0')
     }
     // Suspended neon cup, with a heart in the steam.
     g.save();g.shadowBlur=6;g.shadowColor='#ff6529';g.lineJoin='round';g.lineCap='round';
     function tube(...v){
       g.beginPath();g.moveTo(v[0],v[1]);
       for(let i=2;i<v.length;i+=2)g.lineTo(v[i],v[i+1]);
       g.strokeStyle='#ff5d18';g.lineWidth=4;g.stroke();g.strokeStyle='#fff6af';g.lineWidth=1.8;g.stroke()
     }
     glow(209,51,38,36,'#fe653e59');
     tube(190,46,223,46,221,56,216,62,197,62,192,56,190,46);
     tube(224,48,230,48,232,51,231,56,221,58);tube(187,66,230,66);
     tube(207,40,197,32,197,28,201,25,207,29,212,25,217,27,217,32,207,40);g.restore();
    }
    }
    if(part!=='table'){
    // Polished bar, recessed panels and the brass foot rail.
    oval(209,126,194,9,'#130e239f');
    r(15,90,388,35,down(90,35,'#381826','#793c2c','#4e2127','#2e1826'));
    for(let x=18;x<395;x+=6){
      r(x,96,3,25,'#270d1f87');r(x+1,97,1,24,'#ffb46153')
    }
    for(let x=13;x<408;x+=49)r(x,92,5,33,across(x,5,...brass));
    box(10,84,398,12,2,ink);r(12,85,394,8,down(85,8,'#ffdc95','#e39453','#7f3d28','#dc8d41'));
    led(18,94,382,2,gold);r(16,121,386,5,down(121,5,...brass));
    }
    if(!part||part==='brew'){
    // Glazed bean jars and copper lids.
    r(15,34,87,6,down(34,6,...brass));glow(60,36,59,27,'#ff8b3163');
    for(let j=0;j<5;j++){
      const x=17+j*17,y=14+rnd(6);
      box(x,y,14,34-y,2,ink);r(x+1,y+3,12,30-y,across(x,12,'#f1ba7b','#94472e','#6a3026','#c38755'));
      r(x+2,y,10,3,gold);r(x+3,y+4,1,5,cream);r(x+3,y+8,8,5,'#fbd7a0');r(x+5,y+10,4,1,'#a24832')
    }
    // Twin-group machine with porcelain cups on the warming tray.
    box(17,51,58,34,4,ink);box(19,53,54,28,3,down(53,28,'#ff835b','#bd353e','#721e36'));
    r(21,54,49,2,'#ffc282');r(22,64,47,16,'#27182a');
    for(const x of [33,57]){
      oval(x,60,4,4,ink);oval(x,60,3,3,cream);line('#721d3b',x,61,x-1,58);
      r(x-6,64,12,4,down(64,4,...brass));r(x-1,68,3,3,'#a87f64');
      box(x-5,74,11,6,1,'#eba56c');r(x-5,74,11,2,cream);
      r(x-5,44,11,7,'#d3b49b');r(x-5,44,11,2,cream);r(x-3,46,3,4,cream)
    }
    r(21,80,49,3,'#c7b0a1');for(let x=22;x<68;x+=3)r(x,81,1,2,'#382232');
    box(79,63,20,21,2,ink);r(81,64,16,18,across(81,16,'#73a68d','#3e8980','#20525a'));
    r(86,70,9,11,'#153440');r(85,70,8,3,cream);r(84,79,10,2,gold);
    path(ink,78,48,100,48,96,61,94,65,84,65);
    for(let j=0;j<26;j++)r(82+rnd(13),50+rnd(8),2,2,j%2?'#8a4532':'#bf7544');
    r(79,48,20,2,gold);r(82,51,2,5,'#fff6bb85');
    }
    if((level&1)&&(!part||part==='pastry')){
     // Hand-drawn chalk menu and a lit pastry case.
     box(315,12,84,40,3,ink);r(317,14,80,36,'#d59956');r(319,16,76,32,'#183136');
     for(let i=0;i<3;i++){
       const y=21+i*10,col=i===0?'#ffecac':'#dff5db';
       line(col,324,y,325,y+4,331,y+4,332,y,324,y);r(332,y+1,2,2,col);
       for(let j=0;j<7;j++)r(339+5*j,y+rnd(2),2+rnd(3),1+rnd(3),col);
       r(381,y+1,9,1,gold);r(378,y+1,1,1,gold)
     }
     box(316,56,82,29,3,ink);r(318,58,78,25,down(58,25,'#804534','#573138','#3d2530'));
     for(const y of [69,81]){
       r(319,y,76,2,'#fbc06f');
       for(let x=326;x<392;x+=14){
         disk(x,y-3,5,2,y===69?'#ff7c88':'#dc7231');
         r(x-4,y-4,8,1,cream);r(x-2,y-6,5,2,y===69?'#fff2ba':'#ffc15d');r(x,y-7,2,1,'#f3334d')
       }
     }
     r(320,58,73,22,'#b8ecf923');line('#fffbcdab',331,58,321,76);line('#fffbcd5c',338,58,326,80);
     for(const x of [174,244]){
       box(x-7,75,15,10,2,'#6d4746');r(x-6,75,13,2,gold);leaves(b,x,75,9,rnd)
     }
    }
    if(part&&part!=='table')return;
    if((level&2)){
     // Woven rug and leather club chairs framing the visitors.
     oval(209,190,143,55,'#1c122785');oval(209,187,143,55,'#311322');
     oval(209,187,141,53,down(134,106,'#582733','#833746','#64232d'));
     for(const [w,h] of [[139,51],[134,48],[123,40]])oval(209,187,w,h,'#eea367ac',1);
     for(let i=0;i<78;i++){
       const a=i*turn/78,x=209+round(128*cos(a)),y=187+round(44*sin(a));
       line('#ffcf8e90',x-4,y,x,y-2,x+4,y,x,y+2,x-4,y)
     }
     for(let i=0;i<680;i++){
       const a=rnd(360)*turn/360,k=Math.sqrt(rnd(98)/100);
       r(209+round(120*k*cos(a)),187+round(38*k*sin(a)),3,1,i%2?'#f6b17815':'#3013332e')
     }
     for(const x of [12,342]){
       const cushion=(u,v,w,h)=>{
         box(u,v,w,h,4,ink);box(u+2,v+2,w-4,h-4,3,down(v,h,'#ffcc88','#c46a44','#a44735','#5a2330'));
         r(u+5,v+3,w-10,1,'#ffe6aa91')
       };
       oval(x+32,191,36,8,'#271125c9');
       for(const u of [x+7,x+51]){r(u,181,6,12,ink);r(u+1,185,4,7,'#a6694c')}
       cushion(x+5,132,54,42);cushion(x+4,159,57,27);cushion(x,152,12,34);cushion(x+52,152,12,34);
       for(const u of [x+16,x+32,x+48])r(u,143,2,2,'#592930');
       box(x+15,143,21,19,3,ink);box(x+16,144,19,17,2,down(144,17,'#a1dfb9','#498572','#205357'));
       line('#ffe397',x+19,152,x+25,146,x+32,152,x+25,158,x+19,152)
     }
     for(const x of [45,373]){
       glow(x,215,54,40,'#ffa92a60');oval(x,225,28,7,'#170f21ab');
       box(x-20,211,40,13,3,ink);r(x-18,213,36,3,'#d88a47');r(x-15,216,30,6,'#924634');
       box(x-10,201,20,13,2,ink);r(x-9,201,18,11,across(x-9,18,'#8c6655','#fff2b7','#cc8060'));
       leaves(b,x,201,16,rnd)
     }
    }
    // Round cafe table, strawberry shortcake and two tiny latte hearts.
    oval(209,214,32,7,'#201022b0');oval(209,212,19,5,ink);oval(209,210,17,4,'#c4793f');
    r(203,183,12,28,across(203,12,...brass));oval(209,186,40,14,ink);oval(209,184,39,13,'#87422c');
    oval(209,181,40,14,'#291327');oval(209,181,39,13,down(167,26,'#e3a162','#ffcd80','#ed984b'));
    oval(209,181,36,11,'#bb6139',1);
    for(const x of [189,229]){
      oval(x,182,11,4,'#974a32');oval(x,181,11,4,cream);
      const h=x===189?-8:8;
      oval(x+h,176,4,4,cream);oval(x+h,176,2,2,'#975039');
      box(x-7,171,15,11,3,across(x-7,15,'#cc784a','#fffcde','#ffeab3','#bc673e'));
      oval(x,172,8,3,cream);oval(x,172,6,2,'#954024');
      line(cream,x-3,172,x-2,171,x,173,x+2,171,x+3,172)
    }
    oval(209,178,10,4,'#b95e48');oval(209,177,10,4,'#fff8c8');
    box(202,167,15,11,2,'#9b4532');r(203,169,13,7,'#ffc961');r(203,171,13,2,'#f33b4b');
    r(203,174,13,1,cream);disk(209,168,7,2,cream);disk(209,165,3,3,'#f93852');
    r(207,164,1,2,cream);r(208,161,4,2,'#388235')
  }
  function arcade(b,rnd,level,part){
    const {g,r,box,oval,disk,glow,led,down,across,line,path,star}=b;
    if(!part)for(const x of [13,325]){
      box(x,8,80,80,5,ink);g.clearRect(x+3,11,74,74);
      r(x+38,11,4,70,ink);r(x+3,29,74,3,ink)
    }
    if(part!=='arcade'){
    // Star bowl, with a distant planet and a jagged twin horizon.
    box(94,4,230,111,10,ink);
    box(96,6,226,106,8,down(6,106,'#967cb7','#1e224f','#52588a','#302144'));
    box(99,9,220,99,6,ink);
    r(104,13,210,88,down(13,88,'#030c38','#34206b','#a73399','#ff8c7d'));
    glow(145,74,64,60,'#1264ff94');glow(268,70,58,46,'#ff1c6585');
    for(let j=0;j<180;j++)r(106+rnd(205),14+rnd(79),1+rnd(2),1,j%2?'#cedcffb0':'#f5cde07c');
    glow(211,50,43,38,'#f290ffaf');
    disk(211,50,26,26,down(23,53,'#ffbb86','#ec5d92','#903896'));
    for(let i=0;i<6;i++)r(188+i,52+i*3,46-2*i,1+floor(i/3),'#923777');
    for(let x=104;x<314;x++){
      const y=round(74+5*sin(x*.12)+5*sin(x*.34)+rnd(2));
      r(x,y,1,101-y,'#161645');r(x,y,1,1,'#8362ec')
    }
    for(let j=0;j<14;j++)line('#6744be',120+j*13,85,104+j*16,100);
    for(const y of [84,87,92,99])r(104,y,210,1,'#824fcf');
    for(const x of [105,224]){
      const col=x===105?aqua:pink;
      led(x,103,88,2,col);
      box(x+4,17,82,7,2,ink);r(x+6,19,78,3,col);r(x+6,19,78,1,cream);
      for(let j=1;j<10;j++)r(x+5+j*8,19,1,3,'#19133495')
    }
    for(const x of [92,320])led(x,31,3,56,x===92?aqua:pink);
    box(92,110,234,13,4,ink);r(97,112,224,3,'#3f4163');
    for(let i=0;i<28;i++)r(102+i*8,116,6,2,i<14?aqua:pink);
    glow(209,127,122,28,'#7d52f073');
    }
    // Two distinct arcade machines and chrome speaker stacks.
    if(part!=='screen'&&(level&2))for(const x of [13,333]){
      const right=x>200,col=right?pink:aqua,dark=right?'#912861':'#1b5caa';
      glow(x+35,149,70,100,col+'48');
      oval(x+36,184,37,8,'#100b239c');
      box(x+6,62,60,121,5,ink);r(x+9,66,54,111,across(x+9,54,dark,'#262153',dark));
      box(x+1,54,70,27,4,ink);box(x+3,56,66,22,3,down(56,22,col,dark,'#161631'));
      r(x+7,60,58,14,'#120e27');led(x+8,76,56,2,col);
      for(const s of [-1,1])for(let j=0;j<3;j++){
        const u=x+36+s*(15+6*j);line(col,u,63,u+s*4,67,u,70)
      }
      star(x+36,67,4,col);
      box(x+11,81,50,41,4,ink);r(x+14,84,44,34,down(84,34,'#040323','#2c1965',dark));
      for(let j=0;j<28;j++)r(x+15+rnd(41),85+rnd(30),1,1,'#99cdffac');
      for(let i=0;i<8;i++)r(x+14,i*4+85,44,1,'#08062633');
      if(right){
        disk(x+38,102,11,11,down(91,22,'#ffbb5c','#fb4391','#58296e'));
        for(let j=0;j<6;j++)r(x+14,103+2*j,44,1,'#260c4d');
        for(let j=0;j<11;j++)r(x+14+4*j,111-rnd(6),4,8,'#110e28')
      }else{
        for(let j=0;j<3;j++)for(let i=0;i<5;i++)r(x+17+8*i,88+4*j,6,2,[pink,gold,aqua][j]);
        r(x+23,114,15,2,cream)
      }
      path(ink,x+7,120,x+65,120,x+71,130,x+71,138,x+1,138,x+1,130);
      path(dark,x+8,122,x+64,122,x+68,130,x+4,130);
      led(x+4,132,64,2,col);
      r(x+21,120,3,10,ink);disk(x+22,121,4,4,ink);disk(x+22,120,3,3,'#ff4351');r(x+20,119,2,1,cream);
      for(let j=0;j<3;j++){r(x+36+8*j,126,6,4,ink);r(x+36+8*j,126,6,2,[aqua,gold,pink][j])}
      box(x+14,138,44,37,3,ink);r(x+16,140,40,33,down(140,33,'#271d42','#110f28'));
      for(const u of [x+19,x+50])led(u,143,2,25,col);
      box(x+27,144,18,18,2,'#495474');r(x+29,146,14,12,ink);
      r(x+32,149,8,4,gold);r(x+34,150,4,1,ink);r(x+30,165,12,2,dark);
      led(x+12,178,48,2,col)
    }
    if(!(level&1)||part==='arcade')return;
    // Stage lights on the floor, clear of the two players.
    for(const x of [132,286]){
      const col=x<209?aqua:pink;
      glow(x,209,76,43,col+'60');oval(x,214,59,17,'#080b25bc');
      for(const [w,h] of [[58,16],[51,13],[42,10]])oval(x,214,w,h,col+(w===51?'de':'64'),1);
      for(let i=0;i<6;i++){
        const y=194+i*8,u=x<209?20:362;
        r(u,y,36,3,'#0a0827');r(u+3,y,12+i*3,1,col)
      }
    }
    glow(209,172,44,53,'#8f2affaa');oval(209,173,29,26,'#140e37');
    oval(209,173,27,24,'#965ffc',2);oval(209,173,23,20,'#ffa6ff9e',1);
    path('#ff6d2e',211,152,194,178,207,178,201,197,226,166,212,166,217,152);
    path('#ffed65',212,153,197,176,210,176,205,190,223,168,210,168,215,153);
    glow(210,173,21,19,'#ffcf464f')
  }
  function play(b,t,u,level){
    const {r,line,disk,pixels,star,glow}=b;
    const time=t*.6,clock=time+3*(u??0);
    const beat=clock-floor(clock),burst=sin(beat*PI);
    const active=u>0&&u<1;
    for(const s of [-1,1]){
      const x=round(209+s*(60-13*burst)),y=round(56+8*sin(3*time+s*2));
      const col=s<0?aqua:pink,dark=s<0?'#1373e1':'#cf2977';
      glow(x,y,36,24,col+'9b');
      for(let j=0;j<3;j++)r(x+(s<0?-1:1)*(18+j*2)-(s<0?10:0),y-4+j*5,10,2,col);
      // Twin helmeted comet racers.
      pixels(x-18,y-14,[
        '...kk......kk.....','...kckkkkkkck.....','..kckwwwwwwkck....',
        '..kwccccccccwk....','..kcckkkkkkkkkk...','.kwckbbbbbbbbbbk..',
        '.kcckbbwwbbbwwbk..','.kcdkbbccbbbccbk..','..kddkbbbbbbbbk...',
        'kkkddwkkkkkkkkwwkk','kdcccccwwwwwwcccck','.kkddccdcgggccckk.',
        '...kkkddddddddk...','......kkkkkkkk....'
      ],{k:'#090725',c:col,w:'#fffee3',d:dark,b:'#201849',g:gold},2,s>0);
      const f=Math.min(1,beat*1.55);
      const sx=x-s*19,tx=round(sx+(209-sx)*f),ty=round(y+(56-y)*f);
      if(beat<.65){
        line(col,sx,y,tx,ty);disk(tx,ty,3,2,col);r(tx-1,ty,3,1,cream)
      }
      if(active){
        const lost=round(60*Math.max(0,u-(s>0?.06:.19))*Math.min(1,(1-u)*8));
        r(s<0?189-lost:230,19,lost,3,'#29162a')
      }
      for(let j=0;j<10;j++){
        const h=2+round(6*Math.abs(sin(t*3+j*.7)));
        r((s<0?96:207)+j*12,123,7,h,col+'9e')
      }
    }
    if(beat>.62){
      const f=(beat-.62)/.38;
      glow(209,56,32,29,'#ffd7658a');star(209,56,round(11*(1-f)),cream);
      for(let i=0;i<11;i++)r(208+round(20*f*cos(i*2.4)),55+round(17*f*sin(i*2.4)),2,2,i%2?gold:cream)
    }
    if((level&2)){
     disk(47+round(15*sin(t*3)),106+round(5*cos(t*4)),2,2,cream);
     star(369+11*sin(t),94+3*cos(t*2),2);
    }
    if((level&4)){
      // A pair of scrolling comet trails and two projectors frame the screen.
      for(const d of [1,-1]){
        const col=d===1?aqua:pink;
        b.g.save();b.g.translate(d===1?0:W,0);b.g.scale(d,1);
        for(let i=0;i<2;i++){
          const progress=(t*.43+i/2)%1,x=17+68*progress,y=16+35*progress-18*sin(progress*PI);
          for(let j=0;j<12;j++){
            const v=progress-j*.014;if(v<0)break;
            r(round(x-j),round(16+35*v-18*sin(v*PI)),2,2,col+(j>6?'70':'e0'))
          }
          star(x,y,3,cream)
        }
        const u=19+24*(1+sin(1.5*t));
        b.path(col+'49',29,224,43,224,u+35,18,u,18);
        b.led(15,8,76,3,col);
        for(let j=0;j<4;j++){
          const x=24+j*18,k=1+round(1.5*(1+sin(t*3+j*.68)));
          star(x,18,k,col);
          r(x,9,1,8,col)
        }
        for(let j=0;j<12;j++){
          const radius=82+j*2;
          r(193-radius,round(185+9*sin(t*3+j)),4,2,col)
        }
        b.led(24,221,26,3,col);
        for(let j=0;j<9;j++){
          const k=(t*.64+j*.34)%1;
          r(round(32+j*16+sin(k*6)*5),round(224-70*k),j%2+2,3,col+'b9')
        }
        b.g.restore()
      }
    }
    if(active&&level)for(let j=0;j<7;j++){
      const a=j*turn/7+t*1.8,k=round((1+j%2)*sin(PI*u));
      if(k)star(209+33*cos(a),173+29*sin(a),k,j%2?aqua:pink)
    }
  }
  function steam(b,t,u){
    const {r,star}=b;
    for(const x of [189,229])for(let j=0;j<2;j++)for(let i=0;i<13;i++){
      const f=(i/13+t*.45+j*.38)%1,y=169-round(21*f);
      r(x-2+j*4+round(2*sin(f*7+2*t+x)),y,2,2,'rgba(255,245,202,'+(.5*(1-f))+')')
    }
    if(u!==null){
      const h=round(4*sin(PI*u));
      if(h){star(208,143+4*sin(4*t),h);star(216,148,2,gold)}
    }
  }
  function draw(g,t,kind,sky,u=null,decor=3){
    const level=decor?.mask??((1<<decor)-1);
    const game=kind==='games',key=(game?'game':'cafe')+level;
    if(!cache.has(key)){
      let seed=1480;
      const rnd=n=>floor(((seed=Math.imul(seed,1664525)+1013904223)>>>0)*n/4294967296);
      const base=surface(),b=tools(base.getContext('2d'));
      floorAndWall(b,rnd,game);
      if(game)arcade(b,rnd,level);else coffee(b,rnd,level);
      cache.set(key,base)
    }
    g.save();g.beginPath();g.rect(0,0,W,H);g.clip();g.imageSmoothingEnabled=false;
    // Keep the game screen in front of one view spanning both side panes.
    g.save();
    if(game){
      g.translate(-84,0);
      Ambience.backdrop(g,680,90,t,sky,sky.backdrop,-14)
    }else{
      g.translate(114,12);
      Ambience.backdrop(g,248,75,t,sky)
    }
    g.restore();
    g.drawImage(cache.get(key),0,0);
    if(decor?.pieces)Furniture.draw(g,t,kind,decor.pieces);
    if(game)play(tools(g),t,u,level);else steam(tools(g),t,u);
    g.restore()
  }
  // Build each turned fixture around its own floor anchor. Side views
  // have a separate end panel and a sloping counter. Only the display
  // glass is projected, so shelves, steam and upright posts stay vertical.
  function cafeCounter(b,t,item,side){
    const {g,r,box,path,line,disk,oval,across,down,led,star,glow}=b;
    const brew=item==='brew',brass=['#8d4131','#ffba5d','#fff2ac','#b06639','#502231'];
    const x=side?(brew?-37:-23):(brew?-48:-61);
    const y=side&&brew?-28:-65,w=side?58:115,d=side?24:0,h=side?39:42;
    const rise=side?20:0;
    const panel=(u,v,width,height)=>{
      box(u,v,width,height,2,ink);r(u+2,v+2,width-4,height-4,down(v,height,'#a65135','#431c30','#652832'));
      for(let j=4;j<width-3;j+=5){
        r(u+j,v+3,2,height-6,'#2e142977');r(u+j,v+3,1,height-6,'#ffbf7050')
      }
      r(u+4,v+height-5,width-8,1,'#ffad5985')
    };
    const cup=(u,v)=>{
      disk(u,v,9,2,'#542133');disk(u,v-1,8,2,cream);
      disk(u+6,v-6,3,3,cream);disk(u+6,v-6,2,2,'#753837');
      box(u-5,v-10,11,9,2,across(u-5,11,'#c66d43',cream,'#fffdeb','#e48e45'));
      disk(u,v-9,5,2,cream);disk(u,v-9,4,1,'#742638')
    };
    g.save();g.translate(x,y);
    oval((w+d)/2,rise/2-2,(w+d)/2+7,side?17:8,'#12091eb6');
    if(side){
      path(ink,w-2,rise-h,w+d,rise-h-23,w+d,rise-24,w-2,rise+1);
      for(let j=0;j<d-3;j+=5){
        r(w+j,rise-h-j-1,5,h-3,j&1?'#4e1f28':'#702e28');
        r(w+j,rise-h-j-1,1,h-8,'#b45d39')
      }
      r(w+d-5,rise-h-22,4,h-1,across(w+d-5,4,...brass));
      path(ink,-1,-h,w,rise-h,w+d,rise-h-24,d-1,-h-24);
      path('#e8a465',0,-h,w-1,rise-h,w+d-2,rise-h-22,d,-h-22)
    }
    g.save();g.transform(1,rise/w,0,1,0,0);
    panel(0,-h,w,h);
    for(let j=2;j<w;j+=side?26:36)r(j,-h,4,h-2,across(j,4,...brass));
    r(2,-5,w-4,4,down(-5,4,...brass));
    box(-3,-h-5,w+6,12,2,ink);
    r(-2,-h-4,w+4,8,down(-h-4,8,'#ffe6b0','#e18d46','#9d4631','#f9b658'));
    led(0,-h+5,w,2,gold);
    if(brew){
      const m=side?1:13,mw=side?48:83;
      // Brass rails and bean jars form a rack over the counter.
      for(const xx of [m+1,m+mw-4])r(xx,-h-70,3,67,across(xx,3,...brass));
      box(m-2,-h-67,mw+4,6,1,ink);r(m,-h-66,mw,3,gold);
      for(let j=0;j<(side?3:5);j++){
        const u=m+3+j*16,v=-h-86-j%2*3;
        box(u,v,13,-h-v-67,2,ink);r(u+1,v+1,11,-h-v-69,across(u,12,'#feaf64','#81402b','#5c2730','#cd8557'));
        r(u+2,v-1,9,3,down(v-1,3,...brass));
        r(u+3,v+4,1,5,cream);r(u+3,v+9,7,6,'#fdd99a');
        line('#974834',u+4,v+13,u+7,v+10,u+8,v+12)
      }
      const a=side?2:10,k=side?45:78;
      if(side){
        path(ink,a+k-2,-h-46,a+k+18,-h-66,a+k+18,-h-26,a+k-2,-h-5);
        for(let j=0;j<16;j++)r(a+k+j,-h-46-j,1,37,j<3?'#f98e58':'#832137');
        for(let j=0;j<3;j++)line(ink,a+k+5,-h-30+5*j,a+k+13,-h-38+5*j);
        path('#ffb05d',a,-h-46,a+18,-h-66,a+k+17,-h-66,a+k,-h-46)
      }
      for(const dx of [14,33])cup(a+dx,-h-47);
      box(a,-h-47,k,43,4,ink);box(a+2,-h-45,k-4,38,3,down(-h-45,38,'#ff8b60','#b1243e','#5a1734'));
      r(a+4,-h-44,k-8,2,'#ffc88c');
      r(a+3,-h-9,k-6,3,down(-h-9,3,...brass));
      if(side){
        box(a+5,-h-31,k-10,21,2,'#241526');
        for(const dx of [12,32]){
          disk(a+dx,-h-37,5,5,ink);disk(a+dx,-h-37,4,4,cream);
          line('#a83133',a+dx,-h-36,a+dx+round(2*sin(t*1.5+dx)),-h-40);
          r(a+dx-6,-h-31,12,5,down(-h-31,5,...brass));
          r(a+dx-1,-h-26,3,4,'#af827b');
          r(a+dx,-h-23,1,6,'#c56930');cup(a+dx,-h-11)
        }
      }else{
        box(a+6,-h-40,k-12,26,3,'#772138');
        for(const p of [a+11,a+k-25])for(let j=0;j<5;j++)r(p,-h-36+j*4,14,2,ink);
        disk(a+k/2,-h-27,11,11,ink);disk(a+k/2,-h-27,9,9,gold);
        line('#81412b',a+34,-h-22,a+36,-h-27,a+42,-h-29,a+44,-h-32);
        led(a+k-9,-h-12,4,2,sin(t*3)>0?'#68efa6':cream);
        // Roasted beans in the small green coffee grinder.
        box(91,-h-32,22,28,2,ink);r(93,-h-30,18,23,across(93,18,'#519d85','#2f6f6c','#143143'));
        box(91,-h-48,22,17,4,ink);
        for(let i=0;i<4;i++)for(let j=0;j<3;j++)disk(95+i*4,-h-44+j*4,2,2,(i+j)%2?'#904333':'#db7c3c');
        r(92,-h-49,20,3,gold);r(95,-h-24,12,2,cream)
      }
      glow(a+k/2,-h-28,41,35,'#ff8d382a');
      if(side)star(a+k-5,-h-43+round(2*sin(t*2)),2)
    }else{
      // The service side has sliding doors. The side return shows the
      // two glazed shelves plus the wooden end and inset menu board.
      if(side){
        path(ink,-1,-h-85,d-1,-h-112,w+d,-h-112,w,-h-84);
        path(across(3,w+d,'#77352e','#e69549','#8a402e'),2,-h-85,d,-h-110,w+d-3,-h-110,w-2,-h-85);
        path(ink,w-1,-h-86,w+d,-h-112,w+d,-h-28,w-1,-h-3);
        for(let j=0;j<d-4;j++){
          const v=-h-84-round(j*1.1);
          r(w+j+1,v,1,77,j%5===0?'#ac6340':'#602435')
        }
      }
      box(0,-h-86,w,39,3,ink);box(2,-h-84,w-4,35,2,'#bf7849');
      if(side){
        r(4,-h-82,w-8,31,'#163335');
        for(let j=0;j<3;j++){
          const v=-h-77+j*9;
          line(cream,7,v,8,v+4,14,v+4,15,v,7,v);
          for(let k=0;k<4;k++)r(20+k*5,v+(k+j)%2,3,2,'#fff1b8');
          r(w-15,v,7,2,gold)
        }
      }else{
        for(let i=0;i<8;i++)r(4+i*14,-h-82,12,31,across(4+i*14,12,'#6f3327','#853e31','#622331'));
        box(29,-h-80,58,27,4,ink);box(31,-h-78,54,23,3,'#592930');
        for(let i=-2;i<=2;i++){
          const v=-h-68+i*i;
          disk(58+i*5,v,3,6-Math.abs(i),gold);r(57+i*5,v-3,2,2,cream)
        }
        for(const a of [18,97])star(a,-h-67,3,gold)
      }
      box(0,-h-45,w,39,3,ink);r(2,-h-43,w-4,34,down(-h-43,34,'#532431','#a1513c','#381632'));
      for(const v of [-h-27,-h-12]){
        for(let j=0;j<floor((w-4)/13);j++){
          const cx=9+j*13;
          disk(cx,v-2,6,2,cream);box(cx-5,v-9,10,6,1,v===-h-27?'#ff91ad':'#dd7839');
          r(cx-5,v-6,10,1,cream);disk(cx,v-9,5,2,'#fff0cb');r(cx-1,v-12,3,3,'#f53859')
        }
        r(3,v,w-6,2,gold)
      }
      r(3,-h-42,w-6,31,'#a8dfff29');
      if(!side){
        const u=floor(w/2);r(u-2,-h-44,4,35,across(u-2,4,...brass));
        for(const dx of [-6,5])r(u+dx-1,-h-30,2,9,cream)
      }
      for(const u of [18,w-13])line('#fff8d0ab',u,-h-42,u-12,-h-15);
      led(1,-h-45,w-2,2,gold);star(w-10,-h-35+round(3*sin(t)),2)
    }
    g.restore();
    g.restore()
  }
  function cafeTable(b,t,u,side,level){
    const {g,r,box,line,oval,disk,down,across,star,glow}=b;
    const x=side?39:76,y=side?30:0;
    if(level&2){
      oval(0,1,x+30,side?48:37,'#1d122a91');
      oval(0,-3,x+30,side?46:35,'#451729');
      oval(0,-3,x+28,side?44:33,down(-45,85,'#733747','#943f46','#541c36'));
      for(const n of [2,5,12])oval(0,-3,x+28-n,(side?44:33)-n*.64,'#f7ae7599',1);
      for(let i=0;i<42;i++){
        const a=turn*i/42,cx=round((x+20)*cos(a)),cy=round((side?39:28)*sin(a))-3;
        line('#ffce88a4',cx-2,cy,cx,cy-2,cx+2,cy,cx,cy+2,cx-2,cy)
      }
      for(const d of [-1,1]){
        g.save();g.translate(x*d,y*d);g.scale(d,1);
        const cushion=(cx,cy,w,h,...colors)=>{
          box(cx,cy,w,h,4,ink);box(cx+2,cy+2,w-4,h-4,3,down(cy,h,...colors));
          r(cx+4,cy+3,w-8,1,'#ffe2a0a6')
        };
        oval(0,0,30,7,'#130c2090');
        for(const dx of [-21,16]){r(dx,-12,6,14,ink);r(dx+1,-10,4,10,'#aa6b44')}
        const leather=['#ffcf89','#c15d41','#66253a'];
        if(side){
          cushion(-20,-53,47,39,...leather);
          cushion(-25,-41,15,32,...leather);
          cushion(-23,-29,43,24,...leather);
          cushion(-15,-45,22,18,'#bcf1c3','#72ad7d','#266455');
          line('#ffee96',-12,-35,-5,-41,3,-35,-5,-30,-12,-35);
          cushion(12,-54,17,48,...leather)
        }else{
          cushion(-27,-59,54,51,'#f99967','#853238','#5b2235');
          cushion(-30,-36,60,18,...leather);
          cushion(-28,-51,56,46,...leather);
          box(-23,-46,46,34,3,'#703239');
          box(-22,-45,44,32,2,across(-22,44,'#8c383b','#b55b42','#913836'));
          for(const xx of [-15,0,15])for(const yy of [-37,-22]){
            r(xx-1,yy-1,3,3,'#682130');r(xx,yy,1,1,'#ffbf72')
          }
          r(-21,-11,42,3,gold)
        }
        g.restore()
      }
    }
    oval(0,-1,23,6,'#1c0d2590');
    oval(0,-3,17,5,ink);oval(0,-5,14,4,'#ce7239');
    r(-5,-33,10,28,across(-5,10,'#602330','#e79343',cream,'#a63f2e'));
    const width=side?31:40;
    oval(0,-29,width,15,ink);oval(0,-31,width-1,14,'#a43c26');
    oval(0,-35,width,14,'#38162b');oval(0,-35,width-1,13,down(-48,26,'#ed9956','#ffd584','#e99142'));
    oval(0,-35,width-4,11,'#914333',1);
    for(const d of [-1,1]){
      const a=(side?13:19)*d,c=-34+(side?6*d:0);
      disk(a,c,9,3,'#773432');disk(a,c-1,9,3,cream);disk(a+7*d,c-6,3,3,cream);disk(a+7*d,c-6,2,2,'#8e442e');
      box(a-6,c-11,13,10,2,across(a-6,13,'#d77a46','#ffe4bb',cream,'#a04b2c'));
      disk(a,c-10,6,2,cream);disk(a,c-10,4,1,'#844228');
      for(let j=0;j<2;j++)for(let i=0;i<13;i++){
        const f=(i/13+t*.45+j*.38)%1;
        r(a-2+j*4+round(2*sin(f*7+2*t+a)),c-14-round(19*f),2,2,'rgba(255,248,207,'+(.47*(1-f))+')')
      }
    }
    disk(0,-39,9,3,cream);box(-6,-48,13,9,2,'#eb9d49');
    r(-6,-44,13,2,'#f54a58');disk(0,-48,6,2,cream);disk(0,-51,3,3,'#ff315c');r(1,-55,3,2,'#316945');
    glow(0,-39,42,22,'#ff98313a');
    if(u>0&&u<1)star(0,-58+3*sin(t*4),round(4*sin(PI*u)));
    if(level&2)for(const d of [-1,1]){
      const a=(side?37:93)*d,v=side?-33*d:7;
      oval(a,v,14,4,'#160e2698');
      for(let i=-3;i<=3;i++){
        const h=v-28+Math.abs(i)*3;
        line('#214531',a,v-10,a+2*i,h-3,a+4*i,h);
        disk(a+3*i,h,3,4,i%2?'#328468':'#77ac51');
        r(a+3*i-1,h-3,1,4,'#a4d788')
      }
      box(a-9,v-14,18,13,2,ink);r(a-7,v-12,14,9,across(a-7,14,'#b36539',cream,'#ad623c'));
      r(a-8,v-14,16,2,gold)
    }
  }
  function gameCabinet(b,t,side,level){
    const {g,r,box,line,oval,disk,down,across,path,led,star,glow}=b;
    for(const d of [-1,1]){
      g.save();
      const col=d<0?aqua:pink,accent=d<0?'#3167bc':'#a02879';
      const x=side?d*24+8:d*78,y=side?d*28-6:-16;
      g.translate(x,y);
      if(level&2){
        glow(0,-44,53,105,col+'36');oval(0,1,33,9,'#110d26c1');
        if(side){
          // Three-quarter cabinets with a sloped control deck, a
          // protruding marquee and a lightning decal on the end panel.
          path(ink,-5,-121,37,-134,37,-22,0,1,-4,-51,-13,-68,-5,-76);
          path(across(0,36,accent,'#261841','#323164'),-3,-117,34,-129,34,-24,2,-4,-1,-53,-9,-67,-4,-75);
          path('#141634',0,-105,31,-119,31,-28,5,-13,5,-48,0,-63);
          for(let j=0;j<3;j++)line(accent,9,-28-j*4,25,-36-j*4);
          path(col,19,-99,6,-66,14,-67,11,-42,29,-82,20,-78,26,-102);
          path(cream,18,-94,9,-70,18,-72,14,-58,25,-79,17,-74);
          glow(15,-76,19,34,col+'66');led(30,-115,2,72,col);
          path(ink,-33,-135,4,-147,38,-135,0,-121);
          path(down(-146,24,'#8392b2',accent,'#281944'),-29,-135,4,-144,34,-135,0,-124);
          g.save();g.transform(1,.4,0,1,-34,-14);
          box(2,-111,33,111,3,ink);r(4,-108,29,103,across(4,29,accent,'#1d1a3b',accent));
          box(0,-123,36,27,3,ink);box(2,-121,32,22,2,down(-121,22,col,accent,'#1e1237'));
          r(4,-116,28,13,ink);led(3,-101,30,2,col);star(18,-109,4,col);
          for(const sign of [-1,1])line(col,18+10*sign,-113,18+13*sign,-109,18+10*sign,-106);
          box(5,-95,27,37,2,ink);r(7,-93,23,31,down(-93,31,'#0c1029','#471b76',accent));
          if(d<0){
            for(const j of [0,1,2])for(const k of [0,1,2,3])r(9+5*k,-90+4*j,4,2,[pink,gold,aqua][j]);
            r(14,-66,9,2,cream);
            disk(17+round(7*sin(t*3)),-74+round(4*cos(t*4)),2,2,cream)
          }else{
            disk(17,-79,8,8,down(-88,16,'#ffc262','#fe426b','#642393'));
            for(let j=0;j<5;j++)r(7,-79+2*j,23,1,'#29124b');
            star(18+5*sin(t),-81+3*cos(t*2),2)
          }
          path(ink,5,-61,32,-61,36,-50,-2,-50);
          path(accent,5,-59,30,-59,34,-52,0,-52);
          r(-2,-52,38,8,ink);led(0,-51,34,2,col);r(8,-63,3,10,ink);
          disk(9,-63,4,4,ink);disk(9,-64,3,3,'#f7354d');r(7,-65,2,1,cream);
          for(let j=0;j<3;j++)r(15+6*j,-56,4,2,[aqua,gold,pink][j]);
          box(7,-43,22,35,3,ink);box(12,-39,12,14,2,'#4d5280');r(14,-34,8,4,gold);
          r(15,-33,6,1,ink);led(6,-6,23,2,col);g.restore()
        }else{
          box(-31,-129,62,130,5,ink);box(-28,-126,56,123,3,across(-28,56,accent,'#28204e',accent));
          box(-33,-136,66,27,4,ink);box(-30,-133,60,20,3,down(-133,20,col,accent,'#161736'));
          box(-26,-127,52,13,2,ink);
          for(let j=0;j<10;j++)r(-23+j*5,-125,3,9,'#493a62');
          led(-25,-113,50,2,col);
          box(-23,-108,46,98,3,ink);box(-21,-106,42,94,2,down(-106,94,'#354473','#201832','#1e183b'));
          for(const j of [-1,1]){
            led(j*25-1,-100,2,63,col);
            for(const v of [-103,-17])r(j*17-1,v,2,2,'#e6cff4')
          }
          for(let i=0;i<7;i++){r(-16,-96+i*4,32,2,ink);r(-13,-94+i*4,26,1,'#6471a484')}
          disk(0,-52,15,15,ink);disk(0,-52,14,14,accent);disk(0,-52,12,12,ink);
          for(let j=0;j<4;j++){
            const a=j*PI/2+t;
            disk(round(7*cos(a)),-52+round(7*sin(a)),4,3,'#544880')
          }
          disk(0,-52,4,4,col);disk(0,-52,2,2,ink);
          box(-13,-30,26,11,2,ink);r(-10,-27,7,4,gold);
          r(-9,-26,4,2,ink);r(5,-27,3,3,'#5affe3');
          led(-22,-7,44,2,col);
          line(ink,0,-24,1,-5,7,-2,14,-4,19,-1,18,4,8,7,4,6);
          line('#593950',1,-24,2,-6,7,-3,14,-5,20,-2,19,4,8,8,4,7)
        }
      }
      if(level&4){
        const v=side?-195-y:-177;
        led(-21,v,42,3,col);
        for(let i=0;i<8;i++){
          const a=(t*.55-i*.026+1)%1;
          r(round(-20+39*a),v+round(10+10*a-12*sin(PI*a)),2,2,i?col:cream)
        }
      }
      g.restore()
    }
  }
  function duelScreen(b,t,u,side,level,screen){
    const {g,r,box,line,oval,down,across,path,led,glow}=b;
    if(level&1)for(const d of [-1,1]){
      const x=side?39*d:65*d,y=side?30*d:0,col=d>0?pink:aqua;
      glow(x,y,45,31,col+'46');oval(x,y,side?31:44,10,'#090c23bc');
      for(let i=0;i<3;i++)oval(x,y,(side?30:42)-i*3,11-i*2,col+(i===1?'d9':'72'),1)
    }
    if(side){
      // Project the same running game onto the front glass, keeping the
      // right edge of the chassis and both chrome supports upright.
      oval(0,-55,64,12,'#0b0c2699');
      path(ink,-58,-186,-41,-203,63,-173,63,-60,44,-42,-58,-74);
      path('#6a73a0',-55,-186,-40,-200,59,-173,44,-158);
      path('#29213c',44,-157,60,-173,60,-62,44,-47);
      for(let j=0;j<9;j++)line('#0a0e2a',48,-130+j*6,57,-139+j*6);
      led(57,-156,2,18,pink);led(49,-78,2,12,aqua);
      g.save();g.translate(-58,-187);g.transform(.44,.13,0,.91,0,0);g.translate(-92,-4);
      g.drawImage(screen,91,3,236,121,91,3,236,121);
      g.beginPath();g.rect(92,4,234,125);g.clip();play(b,t,u,level&1);
      g.restore()
    }else{
      oval(0,-54,105,11,'#090b2790');
      box(-102,-192,204,133,8,ink);box(-99,-189,198,127,6,down(-189,127,'#bbbef4','#4a5792','#393461','#202045'));
      box(-96,-185,192,118,5,ink);box(-94,-182,188,111,4,across(-94,188,'#383058','#213254','#3f345c'));
      for(const d of [-1,1]){
        const x=d*58,col=d<0?pink:aqua;
        led(d*99-2,-170,3,91,col);
        for(let i=0;i<12;i++){
          r(x-24,-169+i*4,47,2,ink);
          r(x-24,-167+i*4,47,1,'#9192ba54')
        }
        for(let j=0;j<4;j++){
          const a=x-23+12*j;
          box(a,-102,9,12,1,ink);r(a+2,-100,5,6,'#877295');
          r(a+2,-91,5,2,j%2?gold:col)
        }
        for(const dy of [-176,-79])r(88*d-1,dy,3,3,'#b3accf');
        for(let i=0;i<9;i++)r(x-25+i*6,-74,4,2,sin(i*.6+t*3)>.22?col:ink)
      }
      box(-26,-160,52,57,4,ink);box(-23,-157,46,51,3,down(-157,51,'#46437f','#1f1745'));
      path('#ff8039',1,-151,-14,-126,-2,-126,-7,-111,14,-135,3,-135,8,-151);
      path('#ffef75',2,-150,-10,-128,1,-128,-4,-116,10,-133,0,-133,6,-150);
      glow(0,-132,35,35,'#ffa33666');
      box(-16,-103,32,42,3,ink);r(-12,-102,24,39,across(-12,24,'#635b87','#aaa9c6','#534672'));
      box(-42,-66,84,10,3,ink);r(-37,-64,74,3,'#8579a3');
      for(const d of [-1,1])for(let j=0;j<3;j++){
        const x=d*(43+j*12);
        line(ink,x,-93,x,-88-j*2,x-d*9,-78-j*2,d*19,-77-j*2,d*8,-73-j*2);
        line('#575583',x+1,-93,x+1,-87-j*2,x-d*9,-77-j*2,d*19,-76-j*2,d*8,-72-j*2)
      }
    }
  }
  // Transparent station layers reuse the detailed props from the room
  // portraits. Keep the moving lights and the steam out of the cache.
  function roomSet(g,t,kind,p,level,u,item){
    const game=kind==='games';
    function part(id){
      const key=id+level;
      if(!cache.has(key)){
        let seed=1480;
        const rnd=n=>floor(((seed=Math.imul(seed,1664525)+1013904223)>>>0)*n/4294967296);
        const base=surface();
        (game?arcade:coffee)(tools(base.getContext('2d')),rnd,level,id);
        cache.set(key,base)
      }
      return cache.get(key)
    }
    const facing=p.turns?.[item]||0;
    if(facing&&['brew','table','pastry','arcade','screen'].includes(item)){
      const side=facing!==2,b=tools(g);
      g.save();g.translate(p[item],212);
      if(facing===3)g.scale(-1,1);
      if(item==='arcade')gameCabinet(b,t,side,level);
      if(item==='screen')duelScreen(b,t,u,side,level,part('screen'));
      if(item==='table')cafeTable(b,t,u,side,level);
      if(item==='brew'||item==='pastry'&&(level&1))cafeCounter(b,t,item,side);
      g.restore();return
    }
    if(game){
      if(item==='screen'){
      g.save();g.translate(p.screen,12);g.scale(.87,.94);g.translate(-209,0);
      g.drawImage(part('screen'),75,0,268,H,75,0,268,H);
      g.beginPath();g.rect(77,0,264,H);g.clip();
      play(tools(g),t,u,level&1);g.restore();
      }
      if(item==='arcade')for(const d of [-1,1]){
        const x=p.arcade+81*d;
        if(level&2){
          g.drawImage(part('arcade'),d<0?0:320,0,98,H,x-49,13,98,H);
          tools(g).star(x+13*sin(t*3+d),116+4*cos(t*4),3,cream)
        }
        if(level&4){
          const b=tools(g),col=d<0?aqua:pink;
          b.led(x-34,16,68,3,col);
          for(let j=0;j<9;j++){
            const f=(t*.55-j*.025+1)%1;
            b.r(round(x-33+66*f),round(35+20*f-18*sin(PI*f)),3,3,j?col:cream)
          }
        }
      }
    }else{
      const cx=p.table;
      if(item==='wall')g.drawImage(part('table'),106,0,206,95,272,10,206,95);
      if(item==='table')g.drawImage(part('table'),79,126,260,129,cx-113,122,226,129);
      if(item==='table'&&(level&2))for(const d of [-1,1]){
        g.drawImage(part('table'),d<0?5:337,128,76,66,cx+d*76-38,141,76,66);
        g.drawImage(part('table'),d<0?15:343,194,60,40,cx+d*98-30,196,60,40)
      }
      for(const id of ['brew','pastry']){
        if(id!==item||id==='pastry'&&!(level&1))continue;
        const x=p[id]-(id==='brew'?32:0);
        g.drawImage(part(id),id==='brew'?6:306,0,106,137,x-65,8,130,159);
        const b=tools(g);
        for(const dx of [-66,63])b.r(x+dx,106,3,48,gold)
      }
      if(item!=='table')return;
      g.save();g.translate(cx-209,-4);steam(tools(g),t,u);g.restore()
    }
  }
  return {draw,tools,leaves,roomSet}
})();
