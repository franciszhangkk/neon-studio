// One fixed-size room layer. Only the illustration is cached with the floor.
// Seats, occupants and the doorplate belong to the live scene.
function drawMeetingRoom(g,mapArt) {
  'use strict';
  g.save();
  g.beginPath();g.rect(0,118,418,549);g.clip();
  g.imageSmoothingEnabled=false;

  // Stable pin lights and grain when rooms are moved or recomposed.
  let seed=2417;
  const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  const ramp=(x,y,X,Y,...colors)=>{
    const gr=g.createLinearGradient(x,y,X,Y);
    colors.forEach((c,i)=>gr.addColorStop(i/(colors.length-1),c));return gr
  };
  const across=(x,w,...colors)=>ramp(x,0,x+w,0,...colors);
  const down=(y,h,...colors)=>ramp(0,y,0,y+h,...colors);
  function glow(x,y,w,h,c) {
    g.save();g.translate(x,y);g.scale(w,h);
    const gr=g.createRadialGradient(0,0,0,0,0,1);
    gr.addColorStop(0,c);gr.addColorStop(1,c.slice(0,7)+'00');r(-1,-1,2,2,gr);g.restore()
  }
  function bevel(x,y,w,h,b,c) {
    g.beginPath();g.moveTo(x+b,y);g.lineTo(x+w-b,y);g.lineTo(x+w,y+b);g.lineTo(x+w,y+h-b);
    g.lineTo(x+w-b,y+h);g.lineTo(x+b,y+h);g.lineTo(x,y+h-b);g.lineTo(x,y+b);
    g.closePath();g.fillStyle=c;g.fill()
  }
  function oval(x,y,w,h,c,stroke=0,angle=0) {
    g.beginPath();g.ellipse(x,y,w,h,angle,0,Math.PI*2);
    if(stroke){g.strokeStyle=c;g.lineWidth=stroke;g.stroke()}else{g.fillStyle=c;g.fill()}
  }
  function led(x,y,w,h,c,core) {
    glow(x+w/2,y+h/2,w+11,h+11,c+'91');r(x,y,w,h,c);
    if(w>h)r(x+1,y,w-2,1,core);else r(x,y+1,1,h-2,core)
  }
  const ink='#090f25', ice='#a6ffff', cyan='#15d6ff', violet='#a977ff', gold='#ffad41';

  // Reuse the empty expansion's worn metal tiles, with inset aisle lights.
  for(let y=228;y<667;y+=100) {
    g.drawImage(mapArt,1307,249,300,100,0,y,300,100);
    g.drawImage(mapArt,1307,249,118,100,300,y,118,100)
  }
  r(0,228,418,439,across(0,418,'#12162d99','#514c9844','#455da351','#514c9844','#12162d99'));
  r(0,228,418,439,down(228,439,'#110b2955','#54388530','#4f2e8319','#11082844'));
  bevel(29,245,360,405,16,'#10082b80');
  bevel(30,246,358,403,16,'#957deb7a');
  bevel(32,248,354,399,15,'#1c215a');
  bevel(34,250,350,395,14,down(250,395,'#252d58df','#343566c4','#37315ac4','#28284fda'));
  for(let y=254;y<645;y+=4)r(36,y,346,1,'#9094ed0c');
  for(let i=0;i<2600;i++)r(37+random(339),254+random(388),1+random(8),1,random(2)?'#120d3213':'#b4aded11');
  for(let y=326;y<636;y+=117) {
    r(34,y,350,1,'#0d163584');r(34,y+1,350,1,'#a59ac526')
  }
  for(const x of [36,380]){
    glow(x,446,96,242,'#9783ff25');
    r(x,265,2,364,'#b485ff4f');
    for(const y of [270,360,477,584]){
      led(x,y,2,33,violet,'#dacaff');
      for(let j=0;j<3;j++)r(x,y+36+j*3,2,1,'#debfff')
    }
  }
  for(const x of [57,361]){
    glow(x,242,55,150,'#f7b0754b');
    for(let i=0;i<45;i++)r(x-15+random(20),234+random(98),4+random(16),1,'#ffc28e1e')
  }
  for(const x of [0,403]) {
    g.drawImage(mapArt,431,301,15,365,x,231,15,436);
    r(x,231,15,436,'#23205069');
    r(x===0?15:401,231,2,436,ink);
    for(let y=282;y<664;y+=88)led(x===0?16:400,y,2,18,cyan,ice)
  }
  r(16,657,386,2,'#10122a');r(16,660,386,1,'#7c7ca5');
  for(const x of [48,331]){
    led(x,657,39,2,violet,'#e5d7ff');
    glow(x+20,649,47,32,'#ab67fc52')
  }
  glow(209,630,135,42,'#18a7ed4f');
  for(let i=0;i<70;i++)r(163+random(74),611+random(34),5+random(23),1,'#72bbf618');

  // Keep the existing roof beam. Recess a planetarium screen into the back
  // wall. The focus of the picture sits below the live title button.
  r(20,135,378,94,down(135,94,'#141427','#383463','#15142b'));
  for(let x=23;x<395;x+=6) {
    r(x,137,3,86,down(137,86,'#342c53','#69508a','#201d38'));
    r(x+3,137,1,86,'#7c71a76c');r(x+5,137,1,86,ink)
  }
  r(20,220,378,14,down(220,14,'#070d25','#565580','#15172f','#0f1020'));
  r(20,234,378,15,down(234,15,'#100a28b5','#100a2800'));
  bevel(84,137,250,92,6,'#0b0d21');
  bevel(86,138,246,89,5,across(86,246,'#616f9f','#304172','#768bbc','#293256','#575d85'));
  bevel(88,140,242,85,5,ink);
  r(92,144,234,77,down(144,77,'#141442','#303978','#983b98','#ee929b'));
  glow(210,190,95,46,'#1dabff9e');
  for(let i=0;i<150;i++)r(93+random(231),146+random(58),1+random(2),1,random(2)?'#ffffffb7':'#bbcbff70');
  for(const [x,y] of [[117,166],[144,185],[263,173],[290,188],[186,176],[315,153]]){
    r(x-2,y,5,1,ice);r(x,y-2,1,5,'#fff');glow(x,y,7,7,'#62f2ffc0')
  }
  glow(209,190,45,32,'#54d8ffc1');
  oval(209,190,41,7,'#ee96ffab',4,-.27);oval(209,190,46,9,'#cab8ffab',1,-.27);
  oval(209,190,21,21,ramp(199,170,220,211,'#e5ffff','#61deff','#767fff','#ac52d2','#513484'));
  g.save();g.clip();
  for(let i=0;i<15;i++)r(187+random(32),171+random(38),5+random(22),1,'#edf9ff4f');
  oval(216,197,22,23,'#33278f74');g.restore();
  g.save();g.translate(209,190);g.rotate(-.27);g.beginPath();g.rect(-50,0,100,12);g.clip();
  oval(0,0,41,7,'#fdccff99',4);oval(0,0,43,7,'#fff9ee',1.5);
  oval(0,0,48,9,'#cab8ffb3',1);g.restore();
  for(let layer=0;layer<2;layer++) {
    for(let x=92;x<325;) {
      const w=Math.min(326-x,3+random(9)),h=4+random(10)+Math.floor(Math.abs(x-209)*.1)-layer*3;
      r(x,221-h,w,h,layer?'#101937':'#453377');
      if(random(3)===0)r(x+1,216-h,1,6,'#1d2050');
      for(let i=1;i<w-1;i+=3)for(let j=2;j<h;j+=4)if(random(3))r(x+i,221-j,1,2,random(3)?'#4ad9ff':'#f597c4');
      x+=w
    }
  }
  for(let y=146;y<220;y+=3)r(92,y,234,1,'#0d12381e');
  led(178,225,62,2,cyan,ice);
  for(const x of [105,109,113,305,309,313])r(x,222,2,1,'#72cbf3');
  for(const x of [80,336])led(x,153,2,49,violet,'#ebd8ff');

  function planter(x,y) {
    oval(x,y,19,4,'#090824ab');
    bevel(x-12,y-25,24,25,2,ink);
    r(x-10,y-24,20,22,across(x-10,20,'#373752','#8485a1','#656383','#444564'));
    r(x-10,y-24,20,2,'#abafd4');r(x-7,y-21,1,18,'#cbd1e43e');
    function leaf(u,v,side) {
      const w=6+random(6),slope=random(9)-3,shade=random(3);
      for(let i=0;i<w;i++) {
        const t=i/(w-1),a=Math.sin(t*Math.PI);
        const l=u+side*i,m=v+Math.round(slope*t-a*3),thick=Math.round(a*2.5);
        r(l,m-1,1,3+thick,'#112433');
        r(l,m,1,1+thick,['#4f7726','#638b1d','#337836'][shade]);
        r(l,m,1,1,['#abc435','#e3e84b','#86ca45'][shade])
      }
    }
    for(let i=0;i<7;i++){
      const dx=(i-3)*5,h=32+random(16)-Math.abs(i-3)*5;
      for(let k=0;k<h;k++) {
        const a=k/h;
        const u=x+Math.round(dx*a*a),v=y-24-k;
        r(u,v,2,1,'#32452c');r(u,v,1,1,'#cad43c');
        if(k>11 && (k+i*3)%8===0)leaf(u,v,random(2)?1:-1)
      }
      leaf(x+dx,y-24-h,-1);leaf(x+dx,y-24-h,1)
    }
  }
  for(const x of [42,376]) {
    bevel(x-17,133,34,7,2,ink);led(x-14,136,28,3,gold,'#fff5bf');
    glow(x,150,43,56,'#ffa02ba0');planter(x,235)
  }
  for(const x of [9,409]) {
    bevel(x-4,152,8,26,2,ink);led(x-2,155,4,20,gold,'#fff3a6');
    glow(x,166,21,34,'#ffb23352')
  }

  // Broad top, inset plinth and a continuous illuminated bevel. Leave both
  // aisles clear for the four seats on each side.
  for(let i=7;i>0;i--)bevel(133-i,248,152+2*i,373+i,21,'#090a2015');
  bevel(133,248,152,373,21,'#090a20b0');
  glow(209,612,90,32,'#070b22d5');
  for(const x of [139,279])glow(x,422,48,228,'#22b6f780');
  bevel(146,252,126,363,10,'#070a19');
  bevel(148,250,122,362,10,across(148,122,'#24385b','#747ba1','#111d37','#151b36','#62698a','#2f3451'));
  bevel(161,579,96,28,5,ink);r(170,599,78,4,'#214377');led(177,599,64,2,cyan,ice);
  for(const x of [154,261])r(x,592,3,16,'#5e6484');
  bevel(135,240,148,356,16,'#070d21');
  bevel(136,239,146,354,16,across(136,146,'#2b4f78','#89a6cc','#282e57','#44446f','#7685af','#2b4169'));
  bevel(135,235,148,354,16,ink);
  bevel(137,236,144,351,15,across(137,144,'#4deaff','#98aaff','#8373ef','#93abff','#4deaff'));
  bevel(138,238,142,347,15,'#272449');
  bevel(140,239,138,344,14,across(140,138,'#7679ac','#4b4d79','#2c3963','#51537d','#7679ac'));
  g.save();g.clip();
  for(let i=0;i<950;i++)r(140+random(138),238+random(345),1,3+random(15),random(2)?'#0f11330d':'#d3c3ff14');
  for(const y of [306,414,527]){
    r(139,y,140,1,'#11152d');r(139,y+1,140,1,'#9b9ec0')
  }
  g.restore();
  for(const x of [136,280])for(const y of [258,345,463,541])led(x,y,2,29,cyan,ice);
  led(189,236,40,2,cyan,ice);
  for(const x of [156,245])led(x,586,17,2,gold,'#fff0b8');
  for(const x of [146,271])for(const y of [254,299,313,408,421,520,534,566]){
    r(x,y,2,2,ink);r(x,y+2,2,1,'#b0c0e7')
  }
  bevel(178,245,62,333,8,'#8995ba');bevel(178,244,62,333,8,ink);
  bevel(180,246,58,329,7,across(180,58,'#223b61','#112745','#102542','#25335b'));
  for(const x of [184,232]){
    for(const y of [261,316,475,531]){
      r(x,y,2,34,'#416491');r(x,y,1,15,'#66daff');r(x,y+18,1,3,ice)
    }
  }
  for(const y of [260,535]){
    bevel(191,y,36,24,4,ink);bevel(193,y+2,32,20,3,'#354874');
    bevel(195,y+3,28,13,2,'#142344');led(198,y+6,22,2,cyan,ice);
    for(let i=0;i<5;i++)r(198+5*i,y+11,3,2,i===4?gold:'#63a4ee');
    r(201,y+18,16,1,'#8b8fc9')
  }
  for(const y of [299,501])for(const x of [193,211]) {
    r(x,y,14,15,'#0c1938');
    for(let k=1;k<15;k+=3)r(x+2,y+k,10,1,'#475986')
  }

  function coffee(x,y,c) {
    glow(x,y,26,27,'#ffa53972');
    oval(x,y+5,10,5,'#15102e9e');oval(x,y+4,9,4,'#142347');
    oval(x,y+3,8,4,'#9aaad7');oval(x,y+3,7,3,'#545678');
    oval(x+6,y-1,3,4,ink,3);oval(x+6,y-1,3,4,c,1);
    bevel(x-6,y-7,12,13,3,ink);bevel(x-5,y-6,10,11,2,across(x-5,10,c,'#fff3ce',c,'#977272'));
    oval(x,y-6,6,3,ink);oval(x,y-6,5,2,'#ffecbc');oval(x,y-6,4,1.5,'#633027');
    r(x-3,y-6,3,1,'#b66e34');r(x+1,y-5,2,1,'#e69a49')
  }
  function folio(x,y,c,angle) {
    g.save();g.translate(x,y);g.rotate(angle);
    bevel(-10,-11,21,28,2,'#111631ac');r(-10,-12,20,26,'#392447');
    r(-9,-11,18,23,c);r(-6,-12,14,21,'#e5dcdd');
    r(-5,-10,12,2,c);r(-4,-6,7,1,'#665784');r(-4,-4,10,1,'#9b8ca2');
    for(let i=0;i<4;i++)r(-4+3*i,5-i,2,i+2,c);
    r(-2,-13,6,2,ink);r(-1,-13,4,1,'#c6d8ec');g.restore()
  }
  function tablet(x,y,c,angle) {
    g.save();g.translate(x,y);g.rotate(angle);
    bevel(-10,-12,21,28,2,'#131737a6');bevel(-10,-14,20,28,2,ink);
    r(-8,-11,16,21,'#395482');r(-7,-10,14,19,'#0b2847');
    r(-6,-9,11,2,c);r(-6,-5,7,1,ice);r(-6,-3,9,1,'#518cc4');
    for(let i=0;i<5;i++)r(-6+i*2,7-i,1,i+1,c);
    r(-1,11,2,1,'#93a2e7');g.restore();glow(x,y,20,23,c+'39')
  }
  folio(161,268,'#c46971',-.14);coffee(254,268,'#ffb556');
  tablet(160,350,cyan,.12);folio(257,329,'#8764cf',.08);coffee(258,362,'#83e8f4');
  coffee(159,454,'#ffba69');folio(160,487,'#407db4',-.12);tablet(256,480,'#d293ff',-.12);
  tablet(162,557,'#73ffdb',.16);folio(255,553,'#468dd1',.16);
  for(const [x,y] of [[251,290],[153,378],[255,516],[188,564]]){
    r(x,y,13,8,'#363258');r(x,y-1,12,7,'#ffc86d');r(x,y-1,12,2,'#ff9d4f');
    r(x+2,y+2,6,1,'#b37958');r(x+2,y+4,4,1,'#b37958')
  }
  for(const [x,y,angle] of [[151,289,-.12],[164,330,.32],[245,541,-.56],[166,469,.12]]){
    g.save();g.translate(x,y);g.rotate(angle);
    r(0,0,17,3,ink);r(1,0,14,2,gold);r(3,0,12,1,'#ffdd80');
    r(2,0,2,2,'#967054');r(16,1,2,1,'#f3daaa');g.restore()
  }

  // A wire globe above a concentric projector. Its fine grid and continents
  // are drawn at the map's native pixel size, even at maximum camera zoom.
  const cx=209,cy=400;
  glow(cx,414,91,104,'#04bdffb8');
  for(let i=0;i<3;i++) {
    oval(cx,458-i*4,37-i*4,12-i,ink);
    oval(cx,456-i*4,36-i*4,11-i,i===1?'#1267a0':'#385a8a');
    oval(cx,455-i*4,34-i*4,10-i,ice,1)
  }
  oval(cx,446,23,7,'#08bcf9');oval(cx,446,15,5,ice);glow(cx,445,38,23,'#79faffdc');
  for(let i=0;i<15;i++) {
    const x=cx+random(40)-20;
    r(x,411+random(5),1+random(2),32,down(411,32,'#63ffff06','#79fbff73'))
  }
  glow(cx,cy,59,60,'#64caff90');
  oval(cx,cy,33,33,down(cy-33,66,'#388abd','#135e9d','#152d80'));
  g.save();g.clip();
  for(const f of [8,19,28])oval(cx,cy,f,33,'#73ffffa6',.75);
  for(let y=-30;y<32;y+=10)oval(cx,cy+y,Math.sqrt(1089-y*y),3,'#71fcff63',.8);
  g.globalCompositeOperation='screen';
  g.drawImage(mapArt,994,217,104,37,cx-34,cy-19,68,37);
  g.restore();
  oval(cx,cy,33,33,'#8bf9ff',1.5);
  oval(cx,cy,47,14,'#d5b9ff',1.3,-.39);oval(cx,cy,46,14,'#73f6ff',1,.62);
  for(const [x,y,c] of [[165,413,gold],[174,375,ice],[244,423,violet],[251,381,gold],[214,391,ice]]) {
    glow(x,y,10,10,c+'e5');bevel(x-3,y-3,6,6,1,c);r(x-1,y-1,2,2,'#fffce9')
  }
  for(let i=0;i<28;i++)r(181+random(56),331+random(36),1,1+random(3),'#95ffffae');
  g.restore()
}
