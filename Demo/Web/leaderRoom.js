// The static scenery and the near edge of the instruments are cached
// separately so a performer can step out from behind the keyboard.
'use strict';
const LeaderRoom=(()=>{
 const ink='#160e24',gold='#f8af57',ivory='#fff3be',wood=['#361b28','#98543a','#ffbf6e','#754039','#2a1722'];
 const brass=['#63333a','#dfa160','#fff1b5','#d6874b','#64343b'];
 const aqua='#60ffee',pink='#ff7397',tau=Math.PI*2;
 let set,front;
 const hobbies=['调试小机器人','弹电子琴','和黑猫玩毛线球','吹鲸鱼泡泡'];
 const stepNames=['跳摇摆舞','跳华尔兹','跳太空步'];
 const {sin,cos,round,floor}=Math;
 function activity(a){
   return hobbies[a.p.providerIndex]
 }
 function danceName(index){return stepNames[index]}
 function build(){
   const art=document.createElement('canvas');art.width=418;art.height=667;
   const g=art.getContext('2d'),b=SocialCafe.tools(g);
   const {r,down,across,glow,box,oval,line,led,path,disk}=b;
   let seed=2341;
   const rnd=n=>Math.floor((seed=Math.imul(seed,1664525)+1013904223>>>0)*n/4294967296);
   const trim=(x,y,w,h)=>r(x,y,w,h,w>h?down(y,h,...brass):across(x,w,...brass));
   r(0,118,418,248,down(118,248,ink,'#5a2932','#442334','#2c1928'));
   for(let x=0;x<418;x+=9){
     r(x,124,3,232,'#1a0d24a8');r(x+3,124,1,232,'#db85493f')
   }
   // Walnut parquet, low brass skirting and a woven runner.
   r(0,352,418,315,down(352,315,'#2b1a2a','#874535','#6a3434','#39223a'));
   for(let j=0;j<17;j++){
     const y=352+j*19;
     for(let x=-rnd(82);x<418;x+=83){
       r(x,y,83,19,rnd(2)?'#ffcf8211':'#0e152933');
       r(x,y,83,1,'#180c24b8');r(x,y,1,19,'#1b091c85');r(x+1,y+1,81,1,'#ffbe9340');
       for(let k=0;k<20;k++)r(x+rnd(66),y+2+rnd(16),2+rnd(14),1,rnd(2)?'#1b11213c':'#ffb66d24')
     }
   }
   for(const x of [0,405]){
     r(x,118,13,549,across(x,13,'#1a1129','#72505b','#452537','#100e26'));
     for(let y=129;y<653;y+=68){
       r(x,y,13,3,ink);r(x+3,y+3,6,2,'#d89158')
     }
   }
   trim(11,348,396,6);
   // A woven record rug, brass grooves and the four compass points.
   oval(209,511,194,134,'#180d23a8');
   oval(209,507,191,132,ink);
   oval(209,506,188,129,down(377,258,'#b15f4e','#ffbd6f','#ba5654'));
   oval(209,506,185,126,down(380,250,'#39234c','#201936','#492348'));
   for(let j=0;j<14;j++)oval(209,506,182-9*j,124-6*j,j===1||j===12?'#e09064':'#c38adc23',j===1?2:1);
   for(let j=0;j<52;j++){
     const a=j*tau/52,x=209+178*cos(a),y=506+121*sin(a);
     if(j%13===0)b.star(x,y,6,ivory);
     else disk(round(x),round(y),1,1,'#ffbf75')
   }
   for(const j of [0,1,2,3]){
     const x=209+(j%2?1:-1)*92,y=506+(j>1?1:-1)*65;
     line('#aa6779',x-8,y,x,y-5,x+8,y,x,y+5,x-8,y)
   }
   oval(209,506,46,31,'#bf5e5b');
   oval(209,506,41,27,'#6c334e');
   for(const [w,h,c] of [[37,24,gold],[27,16,'#8b414e'],[17,10,ivory]]){
     path(c,209-w,506,203,501,209,506-h,215,501,209+w,506,215,511,209,506+h,203,511)
   }
   // A broad, bevelled bay window, with a suspended neon crown.
   box(70,147,278,175,17,ink);box(73,150,272,169,15,across(73,272,...wood));
   box(77,154,264,160,13,ink);g.clearRect(82,159,254,147);
   r(82,159,254,147,down(159,147,'#14103880','#2d16400f','#210e3655'));
   for(const x of [82,123,289,331]){
     r(x,156,6,154,ink);r(x+1,159,2,147,'#a3725b');r(x+3,159,1,147,'#ffc57fab')
   }
   r(84,184,249,5,ink);trim(84,184,249,2);
   for(let i=0;i<4;i++)for(const s of [-1,1]){
     const x=s===1?330:87;
     line('#eda455',x,214+i*7,x-s*(28+i*7),186)
   }
   const crownY=185;
   glow(209,crownY,67,56,'#ff705186');
   for(const x of [190,227])r(x,158,2,24,'#130e2d');
   g.lineJoin='round';g.lineCap='round';g.save();g.translate(0,-28);g.shadowColor='#ff7822';g.shadowBlur=8;
   function tube(...p){
     g.beginPath();g.moveTo(p[0],p[1]);for(let k=2;k<p.length;k+=2)g.lineTo(p[k],p[k+1]);
     for(const [w,c] of [[8,'#3b122b'],[5,'#ff8a21'],[2,'#fff8c4']]){
       g.lineWidth=w;g.strokeStyle=c;g.stroke()
     }
   }
   tube(183,203,197,212,209,196,221,212,235,203,229,224,189,224,183,203);
   tube(191,231,227,231);
   g.restore();
   // Reading lights, trailing plants and individual book spines.
   for(const s of [-1,1]){
     const x=s===-1?15:342;
     r(x-2,143,65,203,ink);r(x,146,61,196,down(146,196,'#3d2234','#642b2a','#1d1327'));
     for(let j=0;j<4;j++){
       const y=190+46*j;
       for(let u=x+5;u<x+52;){
         const w=4+rnd(6),h=18+rnd(18);
         r(u,y-h,w,h,ink);r(u+1,y-h+1,w-1,h-1,['#b64a45','#df874a','#427872','#3c4f77','#9d6250'][rnd(5)]);
         for(const t of [4,7,h-4])r(u+1,y-h+t,w-1,1,'#ffd381a8');
         r(u+1,y-h+1,1,h-2,'#ffefb733');u+=w
       }
       r(x,y,61,9,down(y,9,...wood));r(x,y+9,61,5,'#140e2390')
     }
     for(const u of [x,x+57])r(u,145,4,198,across(u,4,...wood));
     SocialCafe.leaves(b,x+25,166,19,rnd);
     for(let j=0;j<16;j++){
       const u=x+26+Math.round(Math.sin(j*.52)*7)+j%2*9;
       disk(u,166+j*3,4,4,'#102734');disk(u,165+j*3,3,3,j%2?'#52965a':'#267364');
       r(u-2,163+j*3,3,1,'#cfea76')
     }
     const u=209+s*101;
     trim(u-2,134,4,79);box(u-7,203,14,13,3,ink);
     glow(u,235,65,89,'#ff8d3999');disk(u,236,9,12,'#ffea9a');
     for(let i=0;i<8;i++){
       r(u-9-i*2,212+i*3,18+4*i,4,ink);
       r(u-7-i*2,212+i*3,14+4*i,3,across(u-7-i*2,14+4*i,...wood))
     }
     led(u-24,234,48,3,gold);glow(u,244,43,59,'#ff9a3eb5')
   }
   r(2,120,414,20,down(120,20,ink,'#6a3c3f','#2c1b29'));trim(9,139,400,4);
   led(33,144,352,2,gold);
   r(69,306,280,35,down(306,35,ink,'#723931','#311928'));trim(66,305,286,6);
   for(let x=80;x<336;x+=9)r(x,312,4,28,'#2713249a');
   // A string of warm bulbs over the two reading nooks.
   for(const s of [-1,1]){
     let last=0;
     for(let i=0;i<=14;i++){
       const x=209+s*(29+10*i),y=157+round(26*sin(i*Math.PI/14));
       if(i)line(ink,x-s*10,last,x,y);
       if(i%2){
         const c=i%4===1?'#ffad56':'#ff83a1';
         r(x-1,y,3,6,ink);glow(x,y+9,15,15,c+'ce');disk(x,y+9,3,4,c);r(x-1,y+6,2,4,ivory)
       }
       last=y
     }
     const x=209+133*s;
     const [light,mid,dark]=s<0?['#5ad8cd','#226878','#142c47']:['#ff9b8e','#aa435b','#481e43'];
     oval(x,392,68,15,'#1c0c22c9');
     for(const u of [x-54,x+45])trim(u,380,9,19);
     box(x-60,290,120,99,16,ink);
     box(x-57,293,114,94,14,down(293,94,light,mid,dark));
     box(x-51,300,102,60,11,dark);
     box(x-49,302,98,57,9,down(302,57,light,mid,dark));
     for(const u of [-31,0,31])for(const y of [315,342])disk(x+u,y,2,3,dark);
     box(x-54,359,108,32,6,ink);box(x-52,361,104,28,5,down(361,28,mid,dark));
     box(x-49,360,98,13,5,down(360,13,light,mid));
     for(const u of [x-62,x+44]){
       box(u,337,18,52,6,ink);box(u+2,339,14,48,4,across(u,18,dark,mid,dark));
       box(u+1,338,16,14,3,down(338,14,light,mid));disk(u+9,364,2,2,gold)
     }
     r(x-41,383,82,2,'#ffb36698');
     // Slatted speaker cabinets with brass corner caps.
     const u=209+70*s;
     box(u-13,292,26,66,4,ink);box(u-11,294,22,62,3,across(u-11,22,...wood));
     for(const [y,w] of [[308,7],[333,9]]){
       disk(u,y,w,w,ink);disk(u,y,w-2,w-2,'#41324b');disk(u,y,3,3,'#1c142a');r(u-2,y-3,3,1,gold)
     }
     r(u-8,349,16,2,gold)
   }
   // Curved art deco jukebox. The record and equalizer are live.
   oval(209,360,76,14,'#190e24ab');
   for(const [w,c] of [[62,ink],[59,across(148,120,...wood)],[55,ink],[52,across(157,104,...brass)],[48,'#251531']]){
     disk(209,276,w,w,c);r(209-w,276,w*2+1,w+21,c)
   }
   for(const s of [-1,1]){
     const u=209+52*s;
     box(u-10,280,20,70,5,ink);box(u-8,282,16,66,4,across(u-8,16,...brass));
     box(u-5,286,10,57,3,'#52203e');led(u-3,288,6,52,'#ff7187');
     for(const y of [298,330])trim(u-8,y,16,5)
   }
   box(162,300,94,51,6,ink);box(165,302,88,45,5,down(302,45,'#683646','#381a35'));
   for(let i=0;i<8;i++)r(173,315+i*4,72,2,i%2?'#160f2a':'#bd735b');
   box(173,312,72,30,4,ink);box(175,314,68,26,3,'#211634');
   box(148,347,122,15,4,ink);trim(151,349,116,8);
   for(const x of [25,296])led(x,657,97,3,gold);
   for(const x of [28,390]){
     const y=x===28?479:473;
     SocialCafe.leaves(b,x,y,23,rnd);
     box(x-13,y-2,26,24,4,ink);r(x-11,y,22,20,across(x-11,22,...wood));
     trim(x-13,y,26,3)
   }
   return art
 }
 function instruments(){
   const art=document.createElement('canvas');art.width=418;art.height=667;
   const {r,box,down,across,line,oval,disk,glow,star,led}=SocialCafe.tools(art.getContext('2d'));
   // A tiny stage piano with X stand, pitch wheel and candy-coloured pads.
   oval(69,604,59,11,'#120e25ac');
   for(let j=-3;j<=3;j++)for(const s of [-1,1]){
     line(Math.abs(j)===3?ink:j===1?'#f2af76':'#854867',69+s*33+j,604,69-s*33+j,561)
   }
   disk(69,582,5,5,ink);disk(69,582,3,3,gold);
   for(const x of [24,88])box(x,600,24,6,2,ink);
   box(12,534,114,36,5,ink);
   box(14,536,110,30,4,down(536,30,'#ff99a8','#a94778','#55223f'));
   box(19,538,100,23,2,ink);
   for(let j=0;j<15;j++){
     const x=29+j*6;
     r(x,545,5,14,'#94b6cb');r(x,545,5,12,'#fff4e0');
     r(x,540,4,2,[pink,aqua,gold][j%3])
   }
   for(let j=0;j<14;j++)if(![2,6].includes(j%7))r(33+j*6,544,3,9,ink);
   led(22,545,3,9,aqua);
   for(const x of [16,112])r(x,564,9,2,gold);
   // Enamel wash stand, little whale and bubble wand.
   oval(350,598,53,10,'#1c0c29ca');
   for(const x of [315,374]){
     r(x,569,10,31,ink);r(x+2,570,6,28,across(x+2,6,...wood));r(x,590,10,3,gold)
   }
   for(const [y,c] of [[572,ink],[569,gold],[567,'#914757'],[561,ink],[559,'#ffb173']])oval(350,y,52,12,c);
   box(315,531,70,29,10,ink);
   box(317,532,66,26,8,down(532,26,'#acf9ff','#3991b8','#273568'));
   for(const [y,w,c] of [[533,37,ink],[532,35,'#cffffd'],[532,32,'#1a3958'],[535,29,'#3bc7d8']])oval(350,y,w,7,c);
   for(let j=0;j<6;j++){
     const x=329+j*8,y=535+j%2*3;
     disk(x,y,4,3,'#cbfffe');r(x-2,y-2,4,2,'#fff')
   }
   r(321,539,2,9,ivory);star(374,546,4,ivory);
   for(const i of [-1,0,1])line(i===0?ivory:'#89464a',333+i,542,309+i,510);
   oval(307,508,10,11,ink,5);oval(307,508,10,11,gold,3);oval(307,508,8,9,'#89ffe96a');
   glow(307,508,20,20,'#6bfdff33');
   return art
 }
 function note(b,x,y,c,k=2){
   b.pixels(round(x)-4*k,round(y)-4*k,['....###.','....####','....#.##','....#...','....#...','.####...','#####...','.###....'],{'#':c},k)
 }
 function bubble(b,x,y,w){
   const {oval,disk,star}=b;
   oval(x,y,w,w,'#58d2fc4f');oval(x,y,w,w,'#93eeff',1.5);
   oval(x,y+1,w-1,w,'#f8aef57a',1);
   disk(round(x-w*.36),round(y-w*.48),round(w*.23),round(w*.15),'#fff');
   if(w>10)star(x+w*.7,y+w*.6,3,ivory)
 }
 function player(b,t,song,beat){
   const {g,glow,disk,oval,r,line,box}=b;
   const c=song?.color||'#ff9d63',u=song?(1-beat%1)**2:0;
   glow(209,267,86,85,c+(song?'64':'29'));
   disk(209,268,43,43,ink);
   oval(209,268,42,42,c,3);oval(209,268,39,39,ivory,1);
   g.save();g.translate(209,268);g.rotate(song?beat*Math.PI/2:t*.33);
   for(let j=0;j<6;j++)oval(0,0,17+4*j,17+4*j,'#564065',1);
   for(const s of [-1,1])for(const w of [5,8,14]){
     line(w===14?'#706088':'#a191af',s*14,0,s*34,s*w)
   }
   disk(0,0,15,15,c);disk(0,0,12,12,'#ab4359');
   disk(0,0,3,3,ivory);r(-6,-9,9,2,ivory);g.restore();
   for(let i=-2;i<=2;i++)line(i===0?ivory:'#d99858',242+i,260,241+i,276,229+i,287);
   disk(242,260,6,6,ink);disk(242,260,4,4,gold);
   for(let j=0;j<11;j++){
     const h=song?2+floor(4*(1+sin(beat*2.9+j*3.7))*.5+2*u):1+floor(1.2+sin(t*2+j));
     for(let k=0;k<h;k++)r(177+j*6,336-k*3,4,2,k>4?pink:k>2?gold:aqua)
   }
   if(song){
     for(const s of [-1,1]){
       const u=209+s*70;
       disk(u,333,3+round(2*(1-beat%1)),3,c);
       glow(u,333,19,19,c+'9a')
     }
   }else{
     box(201,260,17,17,4,'#812e48');b.path(ivory,205,261,216,268,205,275)
   }
 }
 function floorShow(b,song,beat){
   const {g,r,oval,glow,path,star}=b,c=song.color;
   for(const s of [-1,1]){
     const x=209+s*101,end=209+sin(beat*.67+s*1.9)*118;
     const color=s<0?c:['#8b8dff','#866fff','#ff5284'][song.index];
     path(b.down(236,358,color+'4b',color+'05'),x-10,236,x+10,236,end+75,578,end-75,578);
     glow(end,578,90,34,color+'6b')
   }
   const f=beat%2/2;
   g.save();g.globalAlpha=(1-f)*.92;
   oval(209,506,40+145*f,28+98*f,c,3);
   g.restore();
   for(let j=0;j<25;j++){
     const v=(beat*.112+j*.371)%1;
     const x=round(209+sin(j*28+v*3)*(80+104*(j%5)/4));
     const y=round(619-400*v),color=[c,ivory,aqua][j%3];
     g.save();g.globalAlpha=Math.min(1,v*7,(1-v)*5);
     if(song.index===1)bubble(b,x,y,3+j%8);
     else if(song.index===2){
       path(b.across(x-29,29,color+'00',color),x-28,y+15,x,y-3,x,y+2);
       star(x,y,4,color)
     }else if(j%4===0)note(b,x,y,color);
     else r(x,y,round(3+2*sin(4*beat+j)),5,color);
     g.restore()
   }
 }
 function draw(g,t,column,sky,record,beat){
   set??=build();
   g.save();g.translate(column*418,0);
   g.save();g.translate(82,159);Ambience.backdrop(g,254,147,t,sky,sky.backdrop,530);g.restore();
   g.drawImage(set,0,0);
   const b=SocialCafe.tools(g);
   player(b,t,record,beat);
   for(const x of [170,248])b.star(x,182,2+round(sin(t*2+x)),ivory);
   if(record)floorShow(b,record,beat);
   g.restore()
 }
 function robot(b,t,sharing){
   const {box,oval,r,line,disk,glow,star}=b;
   const f=Math.max(0,sin(t*.79)),x=134+round(f*(sharing?12:45)),y=389-round(f*48+3*sin(t*4));
   oval(134,402,19,6,ink);oval(134,400,15,4,'#52c8e9');
   if(f>.05){
     glow(x,y+19,17,22,'#64faff88');r(x-4,y+12,8,6+round(sin(t*16)*4),aqua);
     star(x,round(y+23+6*sin(t*8)),3,ivory)
   }
   line(ink,x,y-12,x,y-21);disk(x,y-21,3,3,pink);
   box(x-11,y-3,22,16,4,ink);box(x-8,y,16,10,3,'#8abddf');
   box(x-16,y-16,32,21,5,ink);box(x-14,y-14,28,16,4,'#d8f6ff');box(x-12,y-12,24,13,3,'#223053');
   for(const s of [-1,1]){
     r(x+5*s-1,y-7,3,sin(t*4)>.9?2:5,aqua);
     disk(x+14*s,round(y+6+3*s*sin(t*6)),3,4,'#5a94d5')
   }
   r(x-3,y+6,6,3,gold)
 }
 function yarn(b,t){
   const {r,oval,disk,line}=b;
   const f=Math.max(0,sin(t*1.13)),x=284-round(f*79),y=391+round(f*60-19*Math.abs(sin(f*7)));
   line('#ff9ab1',316,363,308,384,295,397,277,398,round((x+278)/2),y+7,x,y);
   oval(x,403+f*60,15,4,'#160e2480');
   disk(x,y,13,13,ink);disk(x,y,11,11,'#d93970');
   for(let i=0;i<4;i++){
     line('#ff9a9a',x-9+i*2,y-5-i,x-3+i*2,y-4,x+6+i,y-i);
     line('#922354',x-10+i*2,y+i*3,x+i,y-3+i*2)
   }
   r(x-6,y-8,5,2,ivory);r(x-8,y-6,2,2,ivory)
 }
 function piano(b,t){
   for(let i=0;i<2;i++){
     const n=round(2+i*7+2*sin(t*4+i*3)),x=31+n*6;
     b.r(x-2,546,5,13,i?pink:aqua);
     b.disk(x,round(540+2*sin(t*12+i*2)),5,4,'#fff6ef');
     const f=(t*.85+i*.5)%1;
     b.g.save();b.g.globalAlpha=sin(Math.PI*f);
     note(b,119+14*i+7*sin(f*5),524-f*58,[aqua,gold][i]);b.g.restore()
   }
 }
 function whale(b,t){
   const {g,pixels}=b;
   for(let j=0;j<4;j++){
     const f=(t*.32+j/4)%1;
     const x=round(307-f*76+sin(f*7+j)*9),y=round(506-f*85);
     const big=j===3;
     g.save();g.globalAlpha=Math.min(1,(1-f)*5,f*8);
     bubble(b,x,y,big?21:6+j*2);
     if(big)pixels(x-15,y-8,['..xxxxx......x.','.xwwwwwxx...xxx','xwbbbbbbbx..x.x','xbxbbbbbbxxxx..','xbbbppbbbbbx...','.xwwwwwwwxx....','..xxxxxxx......'],{x:'#19244c',b:'#59a3ff',w:'#e4ffff',p:pink},2);
     g.restore()
   }
 }
 // Guests have room to stand on the rug, between the host and the far
 // corner. One person speaks at a time, leaving both faces unobstructed.
 const encounters=[
   ['看机器人','它会跟我打招呼！','它记住你啦。'],
   ['听琴','这段真好听！','给你再弹一遍♪'],
   ['陪黑猫玩','它把球推给我了！','它喜欢你呀。'],
   ['看泡泡','泡泡里有鲸鱼！','送你一只。']
 ];
 function visitName(host){return encounters[host.p.providerIndex][0]}
 function visitArt(g,b,v,offset,t){
   const {guest,host,age,invite}=v;
   if(guest.path.length)return;
   const i=host.p.providerIndex,lines=encounters[i];
   const x=(guest.x+host.x)/2-offset,y=guest.y;
   const u=age<2.4?0:age<5?1:age<6.5?2:3;
   const speaker=[guest,host,host,guest][u];
   const line=age<5?lines[u+1]:invite?(u===2?'一起去逛逛？':'好呀，走！'):'';
   if(line)PairArt.tag(g,round(speaker.x-offset),speaker.y-128,line,ivory,true,14);
   if(age>1.5&&age<5)PairArt.heart(g,x,y-97+sin(t*4)*3,2);
   if(i===1){
     const f=(t*.92)%1;
     note(b,x+f*25,y-53-f*38,f<.5?pink:aqua)
   }
 }
 function together(g,v,t){
   const {actor:a,buddy,kind,u,slot}=v;
   if(!buddy||a.path.length||buddy.path.length)return;
   const lines={
     cat:['它在看你！','一人摸一下。'],feed:['那条游过来了！','给它留一粒。'],
     ramen:['尝尝这碗？','分你半个蛋。'],arcade:['我来掩护！','漂亮，过关啦！']
   };
   if(kind==='arcade')PairArt.gamepad(g,a.x,a.y-25,slot,t);
   if(u>.06&&u<.92&&slot===(u<.5?0:1)){
     PairArt.tag(g,a.x,a.y-(kind==='arcade'?163:139),lines[kind][slot],ivory,true,15)
   }
   if(slot===0&&u>.35&&u<.83)PairArt.heart(g,(a.x+buddy.x)/2,a.y-106+4*sin(t*5),2.2)
 }
 function foreground(g,t,column,locals,visit){
   front??=instruments();
   g.save();g.translate(column*418,0);
   g.drawImage(front,0,0);
   const b=SocialCafe.tools(g);
   for(const a of locals){
     if(a.station!=='home'||a.path.length||a.p.state!=='idle')continue;
     const i=a.p.providerIndex;
     [robot,piano,yarn,whale][i](b,t?t+i*1.37:[.3,.16,.4,.45][i],visit?.host===a)
   }
   if(visit)visitArt(g,b,visit,column*418,t);
   g.restore()
 }
 // Feet stay anchored to walking cels. Each record has a different step,
 // with alternating pairs, a lead break and a shared landing on the last beat.
 function dancer(g,a,h,t,cute,song,beat,solo){
   const i=a.p.providerIndex,side=i<2?1:-1;
   const bar=song.index===1?3:4;
   const phase=(beat+i*bar/4)%bar,cycle=phase/bar;
   const pulse=beat%1,skip=Math.max(0,1-((pulse-.4)/.4)**2);
   const lift=[skip*10,6*(1-cos(tau*cycle)),skip*6][song.index]+(solo?skip*8:0);
   const drift=[sin(phase*Math.PI),cos(tau*cycle),1-2*Math.abs(phase-2)/2][song.index]*side;
   const x=a.x+round(drift*(song.index===2?17:10)),y=a.y-round(lift);
   const dir=cycle>.74&&cycle<.94?-side:side;
   const b=SocialCafe.tools(g);
   b.oval(x,a.y,37-lift*.4,7,'#100b207f');
   b.oval(x,a.y,31,5,song.color,1.6);
   if(solo)b.glow(x,y-45,80,82,song.color+'87');
   drawCrew(g,x,y,h,0,cute?'dance':solo?'wait':'walk',t,dir,cycle*2,a.p.source,true,cute);
   if(solo){
     const u=x-side*43,v=y-100;
     b.glow(u,v,28,22,'#ff9f49b0');
     b.pixels(u-14,v-10,['......k......','k....kwk....k','kwk..kyk..kwk','kyykkgygkkyyk','.kyyyyyyyyyk.','.kgypgygpygk.','.kyyyyyyyyyk.','..kkkkkkkkk..','..kwwyyyyyk..','..kkkkkkkkk..'],{k:ink,w:ivory,y:'#ffdc51',g:'#ed883d',p:pink},2);
     b.star(u-13,v-11,4,ivory)
   }else if(beat>song.beats-1)note(b,x+44*side,y-110,song.color)
 }
 return {draw,foreground,dancer,activity,danceName,visitName,together}
})();
