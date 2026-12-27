'use strict';
// Inventory keys never change when the shop sorts by price. Items 1–3 are
// architectural fixtures; 4+ have a shared set of positions within each room.
window.Furniture=(()=>{
 const designs={
   garden:[['雏菊花盆','daisy'],['晚风提灯','lantern'],['薄荷风车','wheel'],['蓝雪花丛','blue'],['兔子石像','bunny'],['星砂瓶','jar'],['枫糖小树','maple'],['樱花盆景','sakura'],['向日葵','sun'],['月牙夜灯','moon']],
   cat:[['彩虹毛线','yarn'],['猫草盆','grass'],['小鱼抱枕','fish'],['午睡书堆','books'],['兔兔玩偶','bunny'],['猫爪灯','paw'],['星砂瓶','jar'],['招财猫','lucky']],
   cafe:[['小雏菊','daisy'],['薄荷拿铁','cup'],['莓果蛋糕','cake'],['旧书一角','books'],['焦糖提灯','lantern'],['唱片机','vinyl'],['暖橙小树','orange'],['星月夜灯','moon']],
   games:[['金币摆台','coin'],['像素心','heart'],['摇杆摆件','stick'],['蓝焰精灵','ghost'],['星砂瓶','jar'],['能量音箱','speaker'],['像素飞船','rocket'],['冠军金杯','cupwin']],
   spa:[['汤池小鸭','duck'],['苔石塔','rock'],['竹叶盆景','grass'],['绣球花','blue'],['温泉提灯','lantern'],['白兔石像','bunny'],['红枫盆景','maple'],['雪樱小树','sakura']]
 };
 // Local coordinates match the camera used by Rooftop even when the second
 // seating area opens or the working floor changes the height of the terrace.
 const sites={
   garden:[[-10,313],[163,322],[336,397],[510,397],[658,388],[837,388],[285,176],[557,177],[246,399],[594,401]],
   cat:[[28,250],[391,265],[150,104],[202,104],[145,272],[268,272],[24,171],[394,171]],
   cafe:[[28,235],[391,235],[158,93],[261,93],[146,248],[272,248],[31,142],[387,142]],
   games:[[31,229],[387,229],[124,111],[294,111],[157,247],[261,247],[34,50],[384,50]],
   spa:[[27,237],[391,237],[130,159],[288,159],[144,248],[274,248],[37,120],[381,120]]
 };
 const effects={garden:'蝴蝶飞舞',cat:'粉色爪印',cafe:'咖啡香气',games:'像素星雨',spa:'落樱轻飘'};
 const movablePrices=[10,20,30,50,70,90,120,180];
 function price(b,room,n){
   return b.decor?.catalog?.[room]?.[n-1]??([...movablePrices,40,150][n-4])
 }
 function layout(b,room){
   const d=b.decor;
   if(d?.layout?.[room])return d.layout[room];
   const old={};
   for(let i=1;i<=(d?.levels?.[room]||0);i++)old[i]=1;
   return old
 }
 function scene(pieces){
   return {pieces,mask:(pieces[1]?1:0)|(pieces[2]?2:0)|(pieces[3]?4:0)}
 }
 const at=(pieces,slot)=>Number(Object.keys(pieces).find(i=>i>3&&pieces[i]===slot))||0;
 function placed(pieces,n,slot){
   const out={...pieces};
   const other=n>3&&slot?at(pieces,slot):0;
   if(other)out[other]=pieces[n]||0;
   out[n]=slot;
   return out
 }
 const count=pieces=>Object.keys(pieces).filter(i=>i>3&&pieces[i]).length;
 // Each miniature is drawn on a 24-pixel grid with the origin at its base.
 function sprite(g,kind,x,y,size,t,turn=0){
   g.save();g.translate(Math.round(x),Math.round(y));g.scale(size,size);
   const side=turn%2,back=turn===2;
   if(turn>=2)g.scale(-1,1);
   const ink='#221b38',light='#fff5c8',gold='#ffcb60',coral='#ff6482',mint='#5aecca',blue='#55cafa',wood='#985249',cream='#ffe4b8';
   const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)};
   const box=(x,y,w,h,c)=>{r(x-1,y-1,w+2,h+2,ink);r(x,y,w,h,c)};
   function ball(x,y,s,c){
     for(let i=1-s;i<s;i++){
       const half=Math.round(Math.sqrt(s*s-i*i));
       r(x-half,y+i,2*half,1,c)
     }
   }
   function glow(x,y,s,c){
     const a=g.createRadialGradient(x,y,0,x,y,s);
     a.addColorStop(0,c+'a0');a.addColorStop(1,c+'00');r(x-s,y-s,2*s,2*s,a)
   }
   const twinkle=(x,y,c)=>{r(x-1,y,3,1,c);r(x,y-2,1,5,c)};
   function pot(){
     box(-6,-6,12,6,'#a8564a');r(-5,-5,7,4,'#ed8c5b');r(-4,-5,2,4,cream);
     box(-7,-7,14,2,'#ee985e');r(-6,-7,10,1,light)
   }
   function base(){
     box(-8,-3,16,3,'#614366');r(-7,-3,14,1,cream);r(-3,-2,6,1,gold)
   }
   const pulse=Math.sin(t*2.5);
   r(-10,-1,20,2,'#160f2c70');r(-7,1,14,1,'#160f2c4a');
   if(side){
     if(['vinyl','speaker','lantern','books','cake'].includes(kind)){
       // Dark return panel on the far side of a box-shaped prop.
       const h=kind==='cake'?14:kind==='books'?16:19;
       box(1,-h-1,8,h-1,kind==='speaker'?'#453b70':wood);
       r(7,-h,1,h-3,'#301b38');r(3,-h,5,1,gold)
     }
     g.translate(-1,0);g.transform(.71,-.15,0,1,0,0)
   }
   switch(kind){
    case 'grass':case 'blue':case 'sun':case 'daisy':{
     for(const [i,h] of [[-6,-12],[5,-13],[-3,-16],[2,-18],[0,-11]]){
       r(i,h,1,-h-5,'#22876c');r(i-3,h+3,3,2,'#50b978');r(i+1,h+2,3,2,'#a0e769');
       if(kind==='grass'){r(i-1,h,2,4,'#7cea92');continue}
       ball(i,h,4,kind==='blue'?'#5940b1':kind==='sun'?'#bf532c':'#dc7499');
       ball(i,h-1,3,kind==='blue'?'#83d6ff':kind==='sun'?gold:'#fff4dc');
       r(i-1,h-2,2,2,kind==='sun'?wood:kind==='blue'?light:'#ff982f')
     }
     pot();break
    }
    case 'sakura':case 'maple':case 'orange':{
     const colors=kind==='sakura'?['#973965','#e66596','#ffacc3','#fff0d3']:kind==='maple'?['#8e2446','#ee4635','#ff9046',gold]:['#125951','#188958','#64b75e','#ffab36'];
     box(-2,-17,4,11,wood);r(0,-15,1,7,'#e09955');r(-6,-12,6,2,wood);r(1,-14,6,2,wood);
     for(const [x,y,s] of [[-6,-14,5],[5,-15,5],[0,-19,6],[-1,-14,4]]){
       ball(x,y,s+1,colors[0]);ball(x,y-1,s,colors[1]);ball(x-1,y-2,s-1,colors[2]);
       r(x-2,y-3,2,2,colors[3]);r(x+2,y,2,2,colors[3])
     }
     pot();r(10+2*pulse,-19+t*4%16,2,1,colors[3]);break
    }
    case 'lantern':
     glow(0,-12,19,'#ff9a40');base();box(-1,-22,2,5,gold);box(-7,-17,14,12,'#b54640');
     r(-5,-16,10,10,'#ff8a34');r(-3,-16,6,10,gold);r(-2,-15,4,8,light);
     for(const i of [-17,-6])r(-8,i,16,1,wood);
     box(-8,-19,16,2,wood);r(-5,-20,10,2,coral);r(-6,-19,11,1,gold);break;
    case 'wheel':
     box(-1,-17,2,15,cream);box(-5,-3,10,3,wood);
     for(let i=0;i<4;i++){
       g.save();g.translate(0,-14);g.rotate(t*.9+i*Math.PI/2);
       box(0,-9,5,7,[coral,blue,gold,mint][i]);r(0,-4,3,4,light);g.restore()
     }
     ball(0,-14,3,ink);ball(0,-14,2,gold);break;
    case 'bunny':case 'lucky':{
     const cat=kind==='lucky';base();
     for(const i of [-5,3]){
       box(i,cat?-19:-23,3,8,cream);r(i+1,cat?-18:-22,1,6,coral)
     }
     ball(0,-8,7,ink);ball(0,-8,6,cream);ball(0,-13,8,ink);ball(0,-13,7,light);
     if(!back){
       for(const x of side?[-5]:[-4,3]){r(x,-15,1,3,ink);r(x-1,-12,3,1,'#ff9988')}
       r(side?-7:-1,-13,2,1,wood)
     }
     r(-5,-8,10,2,coral);ball(back?3:0,back?-4:-6,back?3:2,back?cream:gold);
     if(cat){box(6,-13,4,8,cream);r(6,-11,4,1,wood)}
     break
    }
    case 'jar':
     glow(0,-10,17,mint);box(-7,-15,14,14,'#1686a0');r(-6,-14,12,11,'#0a476d');box(-5,-18,10,3,blue);
     r(-4,-21,8,4,wood);r(-4,-20,7,1,gold);r(-6,-13,1,10,light);
     for(let i=0;i<7;i++)r(-4+(i*7)%10,-4-(i*3)%9+Math.sin(t+i),2,2,i%2?mint:gold);
     twinkle(0,-10+pulse,light);break;
    case 'moon':
     base();glow(0,-12,18,gold);ball(0,-12,10,'#ed8a42');ball(0,-13,9,light);
     ball(3,-15,7,'#54416e');twinkle(5,-14+pulse,gold);twinkle(-9,-21,light);break;
    case 'paw':case 'heart':
     base();glow(0,-12,17,coral);
     if(kind==='paw'){
       for(const [x,y] of [[-8,-14],[-3,-18],[3,-18],[8,-14],[0,-9]]){
         ball(x,y,x?3:6,'#ba376a');ball(x,y-1,x?2:5,'#ff90bb');r(x-1,y-2,2,1,light)
       }
     }else{
       for(const x of [-4,4])ball(x,-15,5,coral);
       for(let i=0;i<9;i++)r(-9+i,-14+i,18-i*2,1,i<6?coral:'#ba376a');
       r(-6,-18,3,2,light)
     }
     break;
    case 'yarn':
     for(const [x,y,c] of [[-5,-6,blue],[5,-6,coral],[0,-13,gold]]){
       ball(x,y,6,ink);ball(x,y,5,c);
       for(let i=0;i<4;i++)r(x-4+i*2,y-2+i,3,1,light)
     }break;
    case 'fish':
     for(let i=0;i<6;i++)r(-10+i,-14+i,2,13-i*2,coral);
     ball(1,-8,8,'#4b4192');ball(1,-8,7,blue);r(-4,-9,2,6,mint);r(0,-13,2,9,light);r(5,-10,2,2,ink);break;
    case 'books':
     for(let i=0;i<4;i++){
       const x=-9+i%2*2,y=-4-i*4;
       box(x,y,16,3,[blue,wood,mint,coral][i]);r(x+3,y+1,12,1,cream)
     }break;
    case 'cup':case 'cake':
     base();
     if(kind==='cup'){
       box(5,-13,5,7,mint);r(6,-12,3,3,wood);box(-7,-14,13,10,mint);r(-6,-13,11,2,wood);r(-5,-10,2,5,light);
       for(let i=0;i<3;i++)r(-4+i*3+pulse,-20+i%2,1,4,'#fffdddba')
     }else{
       box(-8,-14,16,10,'#ffe1a8');r(-8,-9,16,2,coral);r(-8,-14,16,3,light);
       for(const x of [-5,0,5]){ball(x,-16,3,coral);r(x-1,-17,1,1,light)}
     }break;
    case 'vinyl':case 'speaker':
     box(-8,-19,16,18,kind==='speaker'?'#625aaa':wood);
     if(back){
       for(let y=-16;y<-10;y+=2)r(-5,y,10,1,ink);
       r(-6,-7,12,4,ink);r(-4,-6,2,2,coral);r(2,-6,2,2,cream);break
     }
     ball(0,-10,8,ink);
     ball(0,-10,6,'#423969');ball(0,-10,5,ink);ball(0,-10,3,kind==='speaker'?mint:coral);r(-1,-11,2,2,light);
     if(kind==='vinyl'){r(6,-18,1,8,gold);r(4,-12,3,2,gold)}
     else for(let i=0;i<3;i++)r(-7+i*5,-19,4,1,i===1?coral:mint);break;
    case 'coin':case 'cupwin':
     base();glow(0,-12,16,gold);
     if(kind==='coin'){ball(0,-12,9,'#c45e31');ball(0,-13,8,gold);ball(0,-13,6,'#e88a27');r(-1,-18,2,10,light)}
     else{box(-2,-12,4,9,gold);box(-10,-18,20,6,gold);r(-9,-17,18,4,wood);
       ball(0,-14,7,'#dd7e2b');r(-7,-20,14,7,gold);r(-5,-19,2,7,light);r(-8,-21,16,2,light)}
     break;
    case 'stick':
     box(-5,-15,2,12,cream);ball(-4,-16,5,ink);ball(-4,-16,4,coral);r(-6,-18,2,2,light);box(3,-9,4,3,gold);
     box(-9,-6,18,6,'#584994');r(-8,-6,16,2,blue);break;
    case 'ghost':
     glow(0,-10,17,blue);ball(0,-12,8,blue);r(-8,-12,16,9,blue);
     for(let i=-8;i<8;i+=6)r(i,-4,4,3,blue);
     if(!back)for(let i=-5;i<(side?0:5);i+=7){r(i,-14,4,5,light);r(i+2,-13,2,3,ink)}break;
    case 'rocket':
     glow(0,-9,16,blue);r(-2,-7,4,6,gold);box(-8,-12,16,6,coral);box(-5,-17,10,12,cream);
     for(let i=0;i<6;i++)r(-i,-23+i,2*i,1,coral);
     ball(0,-13,4,ink);ball(0,-13,3,blue);r(-2,-15,2,1,light);break;
    case 'rock':
     for(let j=0;j<3;j++){
       const y=-5-j*5,w=9-j*2;
       box(-w,y,2*w,4,'#514965');r(-w+2,y,2*w-3,2,'#a3b2bf');r(-w+1,y-1,5,1,mint)
     }break;
    case 'duck':
     ball(-4,-13,6,'#e49029');ball(-4,-14,5,gold);r(-11,-13,5,2,'#ff7543');r(-6,-16,2,2,ink);
     r(-9,-9,17,6,gold);r(6,-11,3,4,gold);r(-7,-3,12,2,'#ff9827');r(-3,-8,8,3,light);break
   }
   if(back&&['coin','cupwin','heart','paw','lantern','moon','rocket'].includes(kind)){
     r(-2,-12,4,10,'#55334a');r(-1,-12,2,9,wood);r(-2,-12,4,1,gold)
   }
   g.restore()
 }
 function draw(g,t,room,pieces,positions=sites[room],effectsOnly=false,turns){
   if(!pieces)return;
   const roof=room==='garden';
   let shown=0;
   for(const [id,slot] of Object.entries(pieces)){
     if(id<=3||!slot)continue;
     const site=positions[slot-1],item=designs[room][id-4];
     if(!site||!item)continue;
     const [x,y]=site;
     if(!roof&&y<130&&[3,4,7,8].includes(slot)){
       g.fillStyle='#331d35';g.fillRect(x-23,y,46,6);
       g.fillStyle='#efad77';g.fillRect(x-22,y,44,2)
     }
     if(!effectsOnly)sprite(g,item[1],x,y,roof?3:1.85,t,turns?.['p'+id]);
     shown++
   }
   if(shown<3)return;
   const width=roof?836:Math.max(418,...positions.map(([x])=>x));
   for(let i=0;i<12;i++){
     const a=t*.8+i*11,x=(i*137+t*(roof?26:9))%width;
     const y=room==='spa'?(i*73+t*19)%255:32+i*67%(roof?183:82)+13*Math.sin(a);
     const dot=(dx,dy,s,c)=>{g.fillStyle=c;g.fillRect(Math.round(x+dx),Math.round(y+dy),s,s)};
     g.save();g.globalAlpha=.65+.32*Math.sin(i+t);
     if(roof){
       const s=3+Math.round(2*Math.sin(a*6));
       dot(-s,-s,s,'#ffb5df');dot(2,-s,s,'#ffe286');dot(0,0,2,'#fff6c7')
     }else if(room==='cat'){
       dot(-1,0,4,'#ffa9d3');for(let j=-1;j<=1;j++)dot(j*3,-4+j*j,2,'#ffcae6')
     }else if(room==='games'){
       for(let j=-1;j<=1;j++){dot(j*2,0,2,'#85faff');dot(0,j*2,2,'#ffeaa6')}
     }else if(room==='spa'){dot(0,0,3,'#ffb8d4');dot(3,-1,2,'#fff1ce')}
     else for(let j=0;j<6;j++)dot(2*Math.sin(a+j),-j*2,2,'#ffe6bc99');
     g.restore()
   }
 }
 return {designs,sites,effects,price,layout,scene,at,placed,count,sprite,draw}
})();
