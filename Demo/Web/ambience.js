'use strict';
// A distant landscape is rendered at a fixed pixel height. Vary its width
// instead of stretching the sun, the mountains or the lighthouse.
const Ambience=(()=>{
 const {sin,cos,floor,round,PI,abs,sqrt}=Math,TAU=2*PI;
 const seed=n=>()=>((n=Math.imul(n,1664525)+1013904223>>>0)/4294967296);
 const palettes={
   dawn:['#6352ae','#d58bc3','#ffb18b','#ffe3ad','#8c6399','#7d5591','#523e7e','#322d5b','#ffdbad','#fff3c6'],
   day:['#286bcf','#56bce8','#a4ebf7','#fff5ca','#75afe0','#477ab0','#354885','#183568','#c6e8f8','#fffeee'],
   sunset:['#421e8c','#b1449a','#fd635f','#ffbe74','#a34b85','#7e4082','#582e68','#231f57','#ff9368','#ffe4a0'],
   night:['#090c39','#192676','#3b54a0','#a975cd','#413580','#302c70','#192258','#0b1539','#7380d2','#dbfcff']
 };
 // Single catalogue for every view, shop and native unlocks. The first entry
 // is the free legacy default. Run node scripts/backdrops.cjs --write after edits.
 const backdrops=Object.freeze([
   {id:'city',name:'霓虹都市',price:0,draw:(g,w,h,t,sky,offset)=>WindowCity.draw(g,t,sky,w,h,offset)},
   {id:'sea',name:'潮汐灯塔',price:60,focus:.21,sun:.64,paint:harbor,animate:sailing},
   {id:'mountain',name:'云海雪岭',price:90,focus:.64,sun:.28,paint:mountain,animate:cableCars},
   {id:'orbit',name:'环星轨道',price:150,focus:.64,sun:.64,space:true,paint:orbit,animate:satellite}
 ].map(Object.freeze));
 const musicAlbums=Object.freeze([
   Object.freeze({
     id:'album1',
     title:'专辑一 · 霓虹夜班 Vol.1',
     subtitle:'5 首纯器乐 · 工作室无缝循环母带',
     requires:null,
     comingSoon:false,
     tracks:Object.freeze([
       Object.freeze({id:'lofi',name:'缓行电车',price:30,trait:'轻鼓点 · 适合日常整理'}),
       Object.freeze({id:'piano',name:'窗边素描',price:50,trait:'轻钢琴 · 适合阅读写作'}),
       Object.freeze({id:'drift',name:'深空浮光',price:80,trait:'氛围长音 · 适合深度专注'}),
       Object.freeze({id:'cafe',name:'手冲爵士',price:100,trait:'原声爵士三重奏 · 适合午后构思'}),
       Object.freeze({id:'neon',name:'霓虹夜航',price:120,trait:'轻复古都市 · 适合深夜心流'})
     ])
   }),
   Object.freeze({
     id:'album2',
     title:'专辑二 · 像素假日 Vol.2',
     subtitle:'5 首生活场景纯器乐 · 集齐专辑一后解锁选购',
     requires:'album1',
     comingSoon:false,
     tracks:Object.freeze([
       Object.freeze({id:'rainy',name:'微雨书房',price:100,trait:'指弹吉他与暖铁琴 · 适合雨天阅读'}),
       Object.freeze({id:'harbor',name:'晴海微风',price:120,trait:'轻巴萨诺瓦 · 适合海风放空'}),
       Object.freeze({id:'arcade',name:'午后机厅',price:140,trait:'柔和像素律动 · 适合轻松提神'}),
       Object.freeze({id:'onsen',name:'星夜足汤',price:160,trait:'暖琴与和风氛围 · 适合夜间舒缓'}),
       Object.freeze({id:'dawn',name:'清晨天台',price:180,trait:'晨光室内乐 · 适合开启一天'})
     ])
   })
 ]);
 const musicTracks=Object.freeze(musicAlbums.flatMap(album=>album.tracks));
 const musicById=new Map(musicTracks.map(item=>[item.id,item]));
 const byId=new Map(backdrops.map(scene=>[scene.id,scene]));
 const defaultBackdrop=backdrops[0].id;
 function selectedBackdrop(life){
   const id=life?.backdrop;
   return byId.has(id)&&Array.isArray(life.owned)&&life.owned.includes(id)?id:defaultBackdrop
 }
 const frames=new Map();
 function landscape(scene,w,h,phase,weather,focus,sun){
   const surface=document.createElement('canvas');
   surface.width=w;surface.height=h;
   const g=surface.getContext('2d');
   const [high,mid,low,haze,far,middle,near,deep,rim,light]=palettes[phase]||palettes.day;
   const night=phase==='night',warm=phase==='sunset'||phase==='dawn';
   const wet=weather!=='clear';
   const rng=seed(8121),n=m=>floor(m*rng());
   const rect=(x,y,a,b,c)=>{g.fillStyle=c;g.fillRect(round(x),round(y),round(a),round(b))};
   function ramp(y,v,...colors){
     const r=g.createLinearGradient(0,y,0,v);
     colors.forEach((c,i)=>r.addColorStop(i/(colors.length-1),c));return r
   }
   function glow(x,y,r,c){
     const p=g.createRadialGradient(x,y,0,x,y,r);
     p.addColorStop(0,c);p.addColorStop(1,c.slice(0,7)+'00');rect(x-r,y-r,2*r,2*r,p)
   }
   function disk(x,y,r,col,s=1){
     for(let j=-floor(r*s);j<=floor(r*s);j++){
       const a=round(sqrt(Math.max(0,r*r-(j/s)**2)));
       rect(x-a,y+j,2*a+1,1,col)
     }
   }
   function cloud(x,y,span){
     const tint=night?middle:far;
     for(let i=0;i<span;i++){
       const f=i/span,depth=round(Math.max(0,sin(PI*f)*(6+3*sin(f*12)+2*cos(f*28))+n(2)));
       rect(x+i,y-depth,1,depth,tint+'b0');rect(x+i,y-depth,1,1,rim+'99')
     }
     for(let j=0;j<8;j++)rect(x+n(span)-6,y+n(3),5+n(span/3),1,rim+'66')
   }
   function stars(){
     for(let j=0;j<w*.74;j++){
       const x=n(w),y=n(70);
       if(j%17===0){glow(x,y,5,'#78eaff66');rect(x-1,y,3,1,'#cdfbffbe');rect(x,y-1,1,3,'#cdfbffbe')}
       else rect(x,y,1,1,['#ffa3ce9b','#7dd7ffe0','#ceddffc1'][j%3])
     }
   }
   const planet=scene.space,sy=warm?43:33;
   rect(0,0,w,h,ramp(0,72,high,mid,low,haze));
   if(planet)rect(0,0,w,h,ramp(0,h,'#030929f8','#0f154fa8','#89266017'));
   if(night||planet)stars();
   if(!planet){
     glow(sun,sy,54,light+'99');
     disk(sun,sy,night?10:13,light);
     if(night)for(const [a,b,r] of [[3,-2,3],[-5,2,2],[-2,6,1],[-4,-6,1]])disk(sun+a,sy+b,r,'#86bdff79');
     for(let x=-30;x<w;x+=55+n(78)){
       const y=16+n(35);
       if(abs(x-sun)>54)cloud(x,y,37+n(52))
     }
     for(let j=0;j<w/3;j++)rect(n(w),42+n(28),4+n(28),1,light+'35')
   }
   function ridge(y,s,c,k){
     for(let x=0;x<w;x++){
       const elevation=sin(x*.024+k)*.4+cos(x*.042+k)*.6+.18*sin(x*.12+k)+rng()*.13;
       const edge=y+round(elevation*s);
       rect(x,edge,1,h-edge,c);rect(x,edge,1,1,rim+'77')
     }
   }
   scene.paint({w,h,focus,phase,weather,night,warm,high,mid,low,haze,far,middle,near,deep,rim,light,sun,
     rng,n,rect,ramp,glow,disk,cloud,ridge});
   if(wet)rect(0,0,w,h,weather==='rain'?'#142a556a':'#ccedff35');
   return surface
 }
 function harbor({w,h,focus:left,ridge,middle,near,ramp,night,warm,deep,rim,n,rect,sun,rng,light,glow}){
   ridge(58,9,middle,1);ridge(65,7,near,6);
   const shore=63;
   rect(0,shore,w,h-shore,ramp(shore,h,night?'#40599a':warm?'#c96884':'#38bdd6',night?'#182e67':warm?'#734886':'#1787b1',deep));
   rect(0,shore,w,1,rim);
   for(let j=0;j<w*2.1;j++){
     const y=shore+n(48),d=y-shore;
     rect(n(w),y,1+n(2+d*.25),1,j%3?rim+'47':near+'56')
   }
   for(let j=0;j<135;j++){
     const y=n(43),x=sun+(rng()-.5)*(18+y*1.3);
     rect(x,shore+y,1+n(11),1,light+(j%3?'ce':'8c'))
   }
   for(let x=0;x<left+40;x++){
     const edge=63+round(6*sin(x*.043)+3*cos(x*.17))+n(3)+round(Math.max(0,x-left-14)*.74);
     rect(x,edge,1,28,deep);rect(x,edge,1,3,middle);
     rect(x,edge+4,1,n(13),near)
   }
   for(let j=0;j<22;j++){
     const x=n(Math.max(1,left-20)),y=57+n(12),a=6+n(10);
     rect(x,y,a,12,near);rect(x-1,y-2,a+2,3,deep);rect(x+1,y-3,a-3,1,rim);
     for(let i=2;i<a-2;i+=5)rect(x+i,y+3,2,3,n(3)?'#ffc271':middle)
   }
   // Tapered masonry, striped tower and the balcony lantern.
   rect(left-19,71,39,5,deep);rect(left-14,69,29,3,near);
   for(let y=0;y<36;y++){
     const a=5+floor(y/8),red=floor((y+4)/10)%2;
     rect(left-a-1,y+35,2*a+3,1,deep);
     rect(left-a,y+35,2*a+1,1,red?'#a33158':night?'#8d9bc8':'#ffdfc6');
     rect(left+1,y+35,a,1,red?'#ef5960':'#fff3bc');
     rect(left-a,y+35,3,1,red?'#582345':middle)
   }
   for(const y of [45,55,64]){rect(left-2,y,3,4,deep);rect(left-1,y+1,1,2,'#ffb650')}
   rect(left-9,34,19,3,deep);rect(left-8,33,17,1,rim);
   rect(left-6,24,13,10,deep);rect(left-4,25,9,8,'#ff9b5b');
   rect(left-2,25,5,7,'#fff9ba');rect(left,14,1,8,deep);
   for(let j=0;j<6;j++){rect(left-j-1,18+j,j*2+3,1,deep);rect(left+1,18+j,j,1,'#eb4461')}
   rect(left-7,23,15,1,deep);glow(left,29,21,'#ffba60dc');
   for(let i=0;i<32;i++)rect(left-5+n(10),76+n(22),1+n(6),1,'#ffbc618c')
 }
 function mountain({w,h,focus:peak,ridge,far,night,warm,rng,rect,middle,near,rim,n,ramp,haze,cloud,deep}){
   ridge(53,14,far,3);
   const color=night?'#9bbdfc':warm?'#ffd4ac':'#f0fbff';
   for(const [center,top,span] of [[peak-76,34,112],[peak+93,31,100],[peak,12,123]]){
     for(let x=-span;x<=span;x++){
       const edge=round(top+abs(x)*.57+2*sin(.21*x)+.9*sin(.57*x)+rng()*2);
       const sx=center+x;
       const snow=round(top+19+.34*abs(x)+5*cos(x*.31)+3*sin(x*.81));
       rect(sx,edge,1,h-edge,x<0?middle:near);
       rect(sx,edge,1,Math.max(0,snow-edge),x<0?color:rim);
       for(let i=0;i<7;i++){
         const y=edge+n(33);
         if(y<68)rect(sx+(x>0?1:-1)*(y-edge)*.37,y,1,n(5),x>0?middle+'99':rim+'9a')
       }
     }
   }
   rect(0,44,w,37,ramp(44,79,haze+'00',haze+'ab',haze+'fb'));
   ridge(73,14,middle,9);
   for(let j=0;j<w/11;j++)cloud(n(w)-30,64+n(26),22+n(62));
   // A cedar forest frames the lift cables.
   for(let j=0;j<2;j++)for(let x=0;x<w;x+=3+n(4)){
     const base=round(87+10*j+8*sin(x*.03)+10*cos(x*.05+4));
     const height=10+n(19),col=j?deep:near;
     rect(x,base-height,2,height,col);
     for(let y=3;y<height;y++){
       const a=floor(y*.26*((y%6)/6+.52));
       rect(x-a,base-height+y,2*a+2,1,col);
       if(y%6===3)rect(x-a,base-height+y,2,1,rim+'89')
     }
     rect(x-4,base-1,8,55,col)
   }
   for(let x=0;x<w;x++){
     const y=cable(x,w);rect(x,y,1,1,deep);rect(x,y+2,1,1,near)
   }
 }
 function cable(x,w){return round(29+20*(x/w)+9*sin(PI*x/w))}
 function orbit({w,h,rect,ramp,n,focus:cx,glow,rim,disk,warm,deep,near,middle,light}){
   for(let x=0;x<w;x++){
     const cc=33+12*sin(x*.023)+5*cos(x*.05)+3*sin(x*.107);
     rect(x,cc,1,25,ramp(cc,cc+25,'#83f5df00','#76fad543','#aa7dff00'));
     rect(x,cc+1,1,6+n(20),'#71fff71c')
   }
   const cy=44,r=29;
   const rings=side=>{
     for(let x=-66;x<=66;x++){
       const slope=x*.25,bow=sqrt(1-(x/66)**2);
       const y=cy-slope+side*bow*12;
       rect(cx+x,y,1,2,'#9463dcde');
       rect(cx+x,y+1,1,1,'#f4c2f2');
       const d=cy-slope+side*bow*8;
       if(abs(x)<55)rect(cx+x,d,1,2,'#afe7ffca')
     }
   };
   glow(cx,cy,67,rim+'96');rings(-1);
   disk(cx,cy,r+1,'#d4fdff');
   for(let y=-r;y<=r;y++){
     const a=round(sqrt(r*r-y*y));
     const wave=round(.08*y+.6*sin(y*.31));
     const colors=warm?['#ffd9b0','#fd8898','#ac4186','#6745c6','#342773']:['#b1fdfc','#67c9fd','#737afd','#784ace','#272963'];
     const band=round(sin(y*.67)+.6*sin(y*1.5))*.26;
     rect(cx-a,cy+y,2*a+1,1,colors[4]);
     rect(cx-a,cy+y,round(1.64*a),1,colors[3]);
     rect(cx-a,cy+y,round((1.22+band)*a),1,colors[2]);
     rect(cx-a,cy+y,round((.73+band)*a),1,colors[1]);
     rect(cx-a,cy+y,round(.18*a),1,colors[0]);
     if(y%4===0)rect(cx-a+2,cy+y,round(a*.95)+wave,1,'#e4d7ff51')
   }
   rings(1);
   for(let x=0;x<w;x++){
     const edge=round(78+25*((x-.5*w)/(.5*w))**2);
     rect(x,edge,1,h-edge,ramp(edge,h,'#a7faff','#4082ca','#28306c','#20194e'));
     rect(x,edge-13,1,15,ramp(edge-13,edge,'#51eaff00','#88fdffab'));
     rect(x,edge,1,1,'#ebfaff');
     for(let i=0;i<5;i++)rect(x,edge+4+n(26),2+n(6),1,'#f6d3ff2d')
   }
   // Foreground observatory domes and antennas.
   for(let i=0;i<8;i++){
     const x=round(w*((i%2?.99:.01)+(i%2?-1:1)*i*.019)),y=64+n(25);
     rect(x-10,y,20,43,deep);rect(x-11,y+5,22,2,near);
     rect(x,y-14,1,16,deep);rect(x,y-15,1,2,'#ff8699');
     disk(x,y,9,middle,.66);rect(x-10,y,20,6,deep);
     rect(x-7,y-4,3,2,light);rect(x-7,y+2,14,1,'#70faff')
   }
 }
 function sailing(g,W,t,r,cx){
   const ray=sin(t*.57);
   const fade=g.createLinearGradient(cx,29,cx+ray*.39*W+1,29);
   fade.addColorStop(0,'#ffffc262');fade.addColorStop(1,'#fff7cf00');
   g.beginPath();g.moveTo(cx,29);g.lineTo(cx+ray*.39*W,15);g.lineTo(cx+ray*.39*W,47);g.closePath();g.fillStyle=fade;g.fill();
   for(let j=0;j<77;j++){
     const wave=round(64+j*73%34);
     const x=round((j*121.4+t*5+2*sin(t+j))%W);
     if(x>cx+65)r(x,wave,1+j%7,1,'#e0fdff8c')
   }
   // Fade into the light beyond the headland instead of sailing over it.
   const x=round((t*3+W*.19)%(W-cx-23))+cx+38,y=70+round(sin(t*1.3));
   g.globalAlpha*=Math.min(1,(x-cx-38)/20);
   r(x-9,y,20,2,'#141643');r(x-6,y+2,14,2,'#282449');r(x,y-16,1,16,'#241c53');
   for(let i=0;i<13;i++){r(x+1,y-14+i,round(1+i*.53),1,'#fff4ce');r(x-1-i*.58,y-12+i,round(i*.58),1,'#ffc096')}
   r(x-8,y+5,17,1,'#dffffe75')
 }
 function cableCars(g,W,t,r){
   for(let i=0;i<2;i++){
     const x=round(((t*7+W*.35+i*W*.5)%(W+36))-18);
     const y=cable(x,W);
     r(x-2,y-1,5,3,'#182146');r(x,y+2,1,5,'#161d47');r(x-5,y+5,11,10,'#141b42');
     r(x-7,y+7,15,7,'#141b42');r(x-6,y+7,13,6,'#da335a');
     for(const j of [-5,-1,3])r(x+j,y+7,3,4,'#ffd492');
     r(x-5,y+12,11,1,'#ff6b73')
   }
 }
 function satellite(g,W,t,r){
   const opacity=g.globalAlpha;
   for(let j=0;j<15;j++){
     const x=round(j*49.38%W),y=round(j*17.6%68);
     g.globalAlpha=opacity*(.5+.5*sin(j*3+t*.84));
     r(x-1,y,3,1,'#e7ffff');r(x,y-2,1,5,'#fffcde')
   }
   g.globalAlpha=opacity;
   const x=round((t*5+W*.28)%(W+50))-25,y=29+round(4*sin(t*.23));
   r(x-17,y,35,1,'#c0f4f7');
   for(const dir of [-1,1]){
     r(x+dir*12-5,y-4,11,8,'#debaff');r(x+dir*12-4,y-3,9,6,'#3944ad');
     for(let i=-3;i<=3;i+=3)r(x+dir*12+i,y-3,1,6,'#8f9cff')
   }
   r(x-4,y-5,9,10,'#cbc7e7');r(x-2,y-4,6,6,'#fff3ce');r(x+2,y-3,1,3,'#fd9940');
   r(x-4,y+4,9,2,'#304279');r(x-1,y+6,3,2,'#a9ffff')
 }
 function backdrop(g,w,h,t,sky,id=sky.backdrop,offset=0,place){
   if(!(w>0&&h>0))return;
   const scene=byId.get(id)||backdrops[0];
   if(scene.draw)return scene.draw(g,w,h,t,sky,offset);
   const H=112,W=Math.max(140,Math.min(4096,round(H*w/h)));
   // A foreground pane can move the landmark off a mullion or a side panel.
   // The animated layer and its cached artwork use the same pixel anchor.
   const anchor=x=>round(place?place(x*w)*W/w:x*W);
   const focus=anchor(scene.focus),sun=anchor(scene.sun);
   const key=[scene.id,W,focus,sun,sky.phase,sky.weather].join(':');
   if(!frames.has(key)){
     if(frames.size>=16)frames.delete(frames.keys().next().value);
     frames.set(key,landscape(scene,W,H,sky.phase,sky.weather,focus,sun))
   }
   g.save();g.beginPath();g.rect(0,0,w,h);g.clip();
   // One scale on both axes, including narrow windows. Crop the overscan.
   const scale=Math.max(w/W,h/H);
   g.translate((w-W*scale)/2,(h-H*scale)/2);g.scale(scale,scale);g.imageSmoothingEnabled=false;
   g.drawImage(frames.get(key),0,0);
   scene.animate(g,W,t,(x,y,a,b,color)=>{g.fillStyle=color;g.fillRect(round(x),round(y),a,b)},focus);
   g.restore();
   WindowCity.precipitation(g,t,sky,w,h,offset)
 }
 // Original scores. Notes are quarter-note offsets, MIDI numbers, velocity
 // and sustain. All the phrasing is composed once; no timer fires on a beat.
 function score(id){
   const notes=[],random=seed(8308);
   const add=(voice,at,key,power,hold,pan=0)=>{
     notes.push({voice,at:at+random()*.016,key,power:power*(.92+.13*random()),hold,pan})
   };
   if(id==='lofi'){
     // AABA, lightly swung 4/4, D major with a borrowed minor IV.
     const changes=[
       [43,54,59,62,69],[42,52,57,61,64],[40,50,55,59,66],[45,55,59,62,64],
       [38,54,57,61,64],[35,50,57,61,66],[40,50,55,59,62],[45,55,59,61,64],
       [43,54,59,62,66],[43,53,58,62,65],[42,52,57,61,64],[35,50,57,61,66],
       [40,55,59,62,66],[45,55,59,61,64],[38,54,57,61,64],[38,52,57,59,64]
     ];
     const phrase=[
       [0,0,71,73,74,0,69,0],[0,0,0,0,66,69,64,0],
       [0,66,67,71,0,0,69,66],[64,0,0,0,0,0,0,0],
       [0,0,0,66,69,0,73,0],[71,0,0,69,66,0,0,64],
       [0,62,64,0,66,0,71,0],[69,0,0,0,0,0,0,0],
       [0,0,74,0,78,0,0,74],[77,0,0,0,0,74,70,0],
       [69,0,0,0,64,0,66,0],[0,0,0,0,0,0,0,0],
       [0,0,67,71,74,0,0,0],[73,0,71,69,0,0,0,64],
       [66,0,0,0,0,0,64,0],[62,0,0,0,0,0,0,0]
     ];
     const swing=i=>floor(i/2)+(i%2)*.576;
     for(let b=0;b<32;b++){
       const a=b*4,ix=b%8+(b>=16&&b<24?8:0),[root,...keys]=changes[ix];
       keys.forEach((key,j)=>{
         add('tine',a+j*.021,key,.25,2.7,j*.18-.3);
         if(b%4!==3&&j>0)add('tine',a+(b%2?2.57:2.03),key,.12,1.14,.25-j*.15)
       });
       add('bass',a,root,.51,1.69);
       add('bass',a+(b%2?2:2.57),root+(b%2?7:12),.32,1.02);
       if(b%4===3)add('bass',a+3.57,changes[(ix+1)%8][0]+12,.23,.32);
       if(b<29){
         for(const dt of b%2?[0,1.57,2.57]:[0,2.03])add('kick',a+dt,0,.4,.7);
         for(const dt of [1.027,3.035])add('brush',a+dt,0,.31,.45,-.12);
         for(let j=0;j<8;j++)if(j%2||b%4===2)add('hat',a+swing(j),0,j%2?.13:.07,.24,.35)
       }
       phrase[ix].forEach((key,i)=>{
         if(key&&!(b>=8&&b<16&&b%2===0))add('vibe',a+swing(i),key+(b===13?12:0),.21,1.95,.18)
       })
     }
     return {notes,beats:128,bpm:80}
   }
   if(id==='piano'){
     // Two groups of three per bar. The treble picks up a broken-chord
     // figure from the left hand before the final descending phrase.
     const chords=[
       [41,48,52,57,60],[40,48,55,60,64],[38,45,53,57,62],[36,43,52,55,60],
       [34,41,50,53,57],[33,40,48,52,57],[31,43,50,53,58],[36,43,50,55,60],
       [38,45,53,57,62],[33,45,52,60,64],[34,41,50,57,62],[41,48,53,57,60],
       [31,38,46,53,57],[36,43,52,55,60],[41,48,52,57,60],[41,48,53,57,60]
     ];
     const melody=[
       [69,0,72,76,0,0],[74,0,0,0,72,67],[69,0,65,0,67,69],[67,0,0,0,0,0],
       [65,0,69,72,0,74],[72,0,0,69,0,64],[65,0,62,58,0,62],[64,0,0,0,0,0],
       [77,0,0,76,0,72],[76,0,0,72,0,0],[74,0,72,69,0,65],[69,0,0,0,0,0],
       [70,0,69,65,0,62],[64,0,67,72,0,67],[69,0,0,67,0,64],[65,0,0,0,0,0]
     ];
     for(let b=0;b<32;b++){
       const i=b%16,keys=chords[i],a=b*3;
       const run=b<16?[0,1,3,2,3,1]:[0,2,3,4,3,2];
       run.forEach((step,j)=>{
         if(i%4===3&&j>2||j===4&&melody[i][j])return;
         add('felt',a+j*.5,keys[step],j===0?.33:j===3?.2:.155,j===0?3.3:1.65,-.28)
       });
       melody[i].forEach((key,j)=>{
         if(!key)return;
         const time=a+.075+j*.5;
         add('felt',time,key,j===0?.415:.33,2.63,.21);
         if(b>=16&&j===0&&key>=69&&i!==14)add('felt',time-.02,key-12,.185,2.5,.12)
       });
       if(i===3||i===11)add('felt',a+2.03,keys[3]+12,.14,1.72,.35)
     }
     return {notes,beats:96,bpm:68}
   }
   // Drifting fifths and suspended chords, a slow swell every eight beats.
   const pads=[
     [38,50,57,61,64],[35,50,54,57,64],[31,50,54,59,62],[33,52,57,59,62],
     [30,49,54,57,64],[31,50,57,59,62],[35,54,57,61,66],[33,52,57,61,64],
     [28,50,55,59,66],[31,50,57,62,66],[38,49,54,57,64],[33,52,57,59,64]
   ];
   const stars=[[78,76,73],[71,69,66],[69,71,74],[76,0,0],[73,76,81],[78,74,71],[73,0,69],[64,0,0],[66,67,71],[74,69,71],[69,66,62],[64,0,0]];
   pads.forEach((chord,i)=>{
     const a=i*8;
     chord.forEach((v,j)=>add('cloud',a-1.8+j*.27,v,j?.16:.285,9.9,[-.07,-.47,.29,-.25,.42][j]));
     stars[i].forEach((v,j)=>{
       if(v)add('star',a+1+j*(i%2?2.6:1.5),v,j?.128:.17,4.2,.36*sin(i*2+j))
     })
   });
   return {notes,beats:96,bpm:60}
 }
 // Render a small bank of pitched, decaying instrument voices, then mix
 // directly into a circular stereo buffer. Releases cross the loop point.
 const rate=24000;
 function sample(voice,key){
   const long=voice==='cloud',piano=voice==='felt';
   const duration=long?11:voice==='star'?5:voice==='kick'||voice==='brush'||voice==='hat'?.52:3.4;
   const data=new Float32Array(round(rate*duration)),freq=440*2**((key-69)/12);
   const pitch=freq*TAU/rate,rand=seed(7471+key);
   let tail=0;
   if(['kick','hat','brush'].includes(voice)){
     for(let i=0;i<data.length;i++){
       const t=i/rate,noise=rand()*2-1;
       tail+=(noise-tail)*.46;
       data[i]=voice==='kick'?sin((t*51+1.45*(1-Math.exp(-50*t)))*TAU)*Math.exp(-14*t):
         voice==='hat'?(noise-tail)*Math.exp(-63*t):
         (tail*.61+sin(t*193*TAU)*.3)*Math.exp(-24*t)+noise*.075*Math.exp(-8*t)
     }
   }else{
     // [frequency ratio, level, time constant]. Slight stretches in the
     // upper piano harmonics approximate string stiffness.
     const partials={
       cloud:[[1,.61,34],[1.003,.23,19],[.998,.24,28],[2.002,.18,10],[3,.09,7],[4.005,.048,9]],
       star:[[1,.75,1.4],[2.002,.17,.43],[3.99,.08,.34],[5.51,.035,.21]],
       felt:[[1,.6,1.58],[.999,.21,1.06],[2.002,.35,.72],[3.004,.16,.58],[4.013,.105,.3],[5.021,.067,.17],[7.042,.035,.09]],
       bass:[[1,.86,.98],[2,.28,.36],[3,.19,.21],[4,.12,.1]],
       tine:[[1,.8,.97],[1.003,.15,.67],[2,.15,.32],[3,.082,.22],[6.98,.043,.08]],
       vibe:[[1,.83,1.25],[1.004,.11,.59],[3.995,.12,.77],[5,.06,.5]]
     };
     for(const [ratio,level,decay] of partials[voice]){
       const step=ratio*pitch,k=Math.exp(-(piano?Math.max(1,freq/390):1)/(rate*decay));
       let amp=level;
       for(let i=0;i<data.length&&amp>1e-5;i++,amp*=k)data[i]+=amp*sin(i*step)
     }
     if(piano)for(let i=0;i<rate*.078;i++){
       tail+=(rand()*2-1-tail)*.35;
       data[i]+=tail*.108*Math.exp(-i/(rate*.018))
     }
   }
   const attack=rate*(long?2.84:piano?.006:voice==='star'?.085:.011);
   for(let i=0;i<attack;i++){const f=i/attack;data[i]*=f*f*(3-2*f)}
   return data
 }
 function* compose(id){
   const {notes,bpm,beats}=score(id),beat=rate*60/bpm,length=round(beats*beat);
   const left=new Float32Array(length),right=new Float32Array(length);
   const bank=new Map();
   for(const {voice,key,power,pan,at,hold} of notes){
     const number=voice+key;
     if(!bank.has(number)){bank.set(number,sample(voice,key));yield}
     const data=bank.get(number);
     const start=(round(at*beat)+length)%length,n=Math.min(round(hold*beat),data.length);
     const fade=Math.min(n*.46,rate*(voice==='cloud'?3:voice==='star'?1:.34));
     const l=power*sqrt(1-pan),r=power*sqrt(1+pan);
     for(let i=0,j=start;i<n;i++){
       const x=i>n-fade?(n-i)/fade:1;
       const val=data[i]*x*x;
       left[j]+=val*l;right[j]+=val*r;
       if(++j===length)j=0
     }
     yield
   }
   bank.clear();
   // Four diffuse, cross-fed reflections. Seed each circular delay *and*
   // its filter history from the end so reverb never resets on a loop.
   for(const dt of [.037,.071,.113,id==='drift'?.47:.211]){
     const d=round(dt*rate),e=d+173;
     const amount=(id==='drift'?.43:id==='piano'?.33:.24)/(1+dt);
     const tailL=left.slice(-e),tailR=right.slice(-d);
     let x=0,y=0,u=0,v=0;
     for(let i=32;i>0;i--){
       x+=.45*(left[length-e-i]-x);y+=.45*(right[length-d-i]-y)
     }
     for(let i=0;i<length;i++){
       x+=.45*(tailL[u]-x);y+=.45*(tailR[v]-y);
       tailL[u]=left[i];tailR[v]=right[i];
       if(++u===e)u=0;
       if(++v===d)v=0;
       left[i]+=amount*y;right[i]+=amount*x;
       if(!(i%131072))yield
     }
   }
   const multiplier=id==='drift'?.74:id==='piano'?.62:.69;
   for(let i=0;i<length;i++){
     const l=left[i]*multiplier,r=right[i]*multiplier;
     left[i]=l/(1+abs(l)*.87);right[i]=r/(1+abs(r)*.87);
     if(!(i%131072))yield
   }
   return {rate,left,right}
 }
 let context,track,bus,idNow='',serial=0,level=.42;
 let htmlAudio=null,previewFadeTimer=null,previewStopTimer=null,nativePending=null,nativeActive=false;
 const changed=()=>typeof window!=='undefined'&&window.dispatchEvent(new Event('ambiencechange'));
 const nativeBridge=()=>typeof window!=='undefined'?window.webkit?.messageHandlers?.office||null:null;
 function sendNative(payload){
   const host=nativeBridge();
   if(!host)return false;
   try{host.postMessage({action:'studioMusic',value:JSON.stringify(payload)});return true}catch{return false}
 }
 function settleNative(ok){
   if(!nativePending)return;
   const pending=nativePending;
   nativePending=null;
   clearTimeout(pending.timer);
   pending.resolve(ok)
 }
 if(typeof window!=='undefined'){
   window.studioMusicEvent=event=>{
     if(!event||typeof event!=='object')return;
     const sameSession=event.session===serial;
     if(nativePending&&event.session===nativePending.session)settleNative(!!event.ok);
     if(!sameSession)return;
     if(!event.ok||event.ended){
       nativeActive=false;
       if(idNow){idNow='';changed()}
     }
   }
 }
 async function prepare(id,session){
   // A utility window may be occluded as soon as the user returns to
   // work. WebKit throttles timers in that state, even for audible pages.
   const channel=new MessageChannel(),generator=compose(id);
   try{
     while(session===serial){
       const until=performance.now()+8;
       do{
         const result=generator.next();
         if(result.done)return result.value
       }while(performance.now()<until);
       await new Promise(resolve=>{
         channel.port1.onmessage=resolve;channel.port2.postMessage(0)
       })
     }
   }finally{
     channel.port1.close();channel.port2.close()
   }
 }
 function stopHtmlAudio(){
   clearTimeout(previewFadeTimer);clearTimeout(previewStopTimer);
   previewFadeTimer=null;previewStopTimer=null;
   if(!htmlAudio)return;
   const audio=htmlAudio;htmlAudio=null;
   audio.onended=null;audio.onerror=null;
   try{audio.pause();audio.currentTime=0}catch{}
 }
 function retire(){
   if(!track)return;
   const now=context.currentTime;
   bus.gain.cancelScheduledValues(now);
   bus.gain.setTargetAtTime(0,now,.021);
   track.stop(now+.14);track=null;bus=null
 }
 function stop(){
   ++serial;settleNative(false);retire();stopHtmlAudio();
   if(nativeActive){nativeActive=false;sendNative({op:'stop'})}
   if(idNow){idNow='';changed()}
 }
 function volume(value){
   if(Number.isFinite(value)){
     level=Math.max(0,Math.min(1,value));
     if(bus)bus.gain.setTargetAtTime(level,context.currentTime,.033);
     if(htmlAudio)htmlAudio.volume=level;
     if(nativeActive)sendNative({op:'volume',volume:level})
   }
   return level
 }
 async function playFile(id,preview,session){
   if(typeof Audio!=='function')return false;
   const audio=new Audio('../Music/'+id+'.m4a');
   audio.loop=!preview;
   audio.volume=level;
   audio.preload='auto';
   audio.onended=()=>{
     if(htmlAudio===audio&&session===serial){
       stopHtmlAudio();
       if(idNow){idNow='';changed()}
     }
   };
   try{
     await audio.play();
     if(session!==serial){
       try{audio.pause()}catch{}
       return false
     }
     htmlAudio=audio;
     if(preview){
       previewFadeTimer=setTimeout(()=>{
         if(htmlAudio!==audio||session!==serial)return;
         const startVol=audio.volume,steps=10;
         let step=0;
         const tick=()=>{
           if(htmlAudio!==audio||session!==serial)return;
           step++;
           audio.volume=Math.max(0,startVol*(1-step/steps));
           if(step<steps)previewFadeTimer=setTimeout(tick,50)
         };
         tick()
       },11450);
       previewStopTimer=setTimeout(()=>{
         if(htmlAudio!==audio||session!==serial)return;
         stopHtmlAudio();
         if(idNow){idNow='';changed()}
       },12000)
     }
     return true
   }catch{
     try{audio.pause()}catch{}
     return false
   }
 }
 async function play(id,preview=false){
   if(!musicById.has(id))return false;
   const session=++serial;
   settleNative(false);
   retire();
   stopHtmlAudio();
   if(typeof RecordPlayer!=='undefined')RecordPlayer.mute();
   idNow=id;changed();
   if(nativeBridge()){
     return new Promise(resolve=>{
       const timer=setTimeout(()=>{
         if(nativePending?.session===session){
           nativePending=null;
           resolve(session===serial&&idNow===id)
         }
       },2500);
       nativePending={session,resolve,timer};
       nativeActive=true;
       if(!sendNative({op:'play',id,preview:!!preview,volume:level,session})){
         nativeActive=false;
         settleNative(false);
         if(session===serial){idNow='';changed()}
       }
     })
   }
   // Standalone browser preview: prefer bundled .m4a tracks, fall back to synth.
   if(await playFile(id,preview,session))return true;
   if(session!==serial)return false;
   const synthId=['lofi','piano','drift'].includes(id)?id:(['cafe','harbor','arcade'].includes(id)?'lofi':['rainy','dawn'].includes(id)?'piano':'drift');
   try{
     if(!context||context.state==='closed')context=new AudioContext();
     const opening=context.resume();
     let timeout;
     try{
       await Promise.race([opening,new Promise((_,reject)=>{timeout=setTimeout(reject,3000)})])
     }finally{clearTimeout(timeout)}
     if(session!==serial)return false;
     // Yield to the animation loop and abort a superseded render before
     // allocating its Web Audio buffer. No background timers during play.
     const result=await prepare(synthId,session);
     if(!result||session!==serial)return false;
     const {rate,left,right}=result,buffer=context.createBuffer(2,left.length,rate);
     buffer.getChannelData(0).set(left);buffer.getChannelData(1).set(right);
     const source=context.createBufferSource(),out=context.createGain();
     source.buffer=buffer;source.loop=!preview;
     out.gain.value=0;out.gain.setTargetAtTime(level,context.currentTime,.08);
     source.connect(out);out.connect(context.destination);
     source.onended=()=>{
       source.disconnect();out.disconnect();
       if(track===source){track=null;bus=null;idNow='';changed()}
     };
     // WebKit can throttle page timers in the background. Schedule the
     // preview and its fade on the audio clock itself.
     if(preview){
       const start=context.currentTime;
       out.gain.setTargetAtTime(0,start+11.68,.05);
       source.start(start,0,12)
     }else source.start();
     track=source;bus=out;
     return true
   }catch{
     if(session===serial)stop();
     return false
   }
 }
 if(typeof window!=='undefined')window.addEventListener('pagehide',stop);
 return {backdrops,defaultBackdrop,selectedBackdrop,backdrop,musicAlbums,musicTracks,play,stop,volume,get playing(){return idNow},
   ...(typeof module==='object'?{compose}:{})}
})();
if(typeof window!=='undefined')window.Ambience=Ambience;
if(typeof module==='object')module.exports=Ambience;
