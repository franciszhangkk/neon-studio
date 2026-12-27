'use strict';
// The cabinet and the instant print use one fixed pose and the same frozen
// subjects. Looking at a print never calls the scheduler or checks the roster.
window.Polaroids=(()=>{
 const rooms={garden:'RF 屋顶庭院',cat:'2F 猫屋',cafe:'3F 咖啡厅',games:'4F 游戏厅',spa:'5F 温泉足汤'};
 const phases={dawn:'晨曦',day:'白昼',sunset:'黄昏',night:'夜晚'};
 const weathers={clear:'晴',rain:'雨',snow:'雪'};
 const pictures=()=>data().book.polaroids||[];
 function day(d){return d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate()}
 const subject=p=>({id:p.id,name:p.name,style:p.style,source:p.source});
 const cleanName=s=>String(s||'').trim();
 const samePair=(p,q)=>p.a.id===q.a.id&&p.b.id===q.b.id||p.a.id===q.b.id&&p.b.id===q.a.id;
 const sameNames=(p,q)=>{
   const a=cleanName(p.a.name),b=cleanName(p.b.name),x=cleanName(q.a.name),y=cleanName(q.b.name);
   return a===x&&b===y||a===y&&b===x
 };
 const sameLooks=(p,q)=>
   p.a.source===q.a.source&&p.a.style===q.a.style&&p.b.source===q.b.source&&p.b.style===q.b.style||
   p.a.source===q.b.source&&p.a.style===q.b.style&&p.b.source===q.a.source&&p.b.style===q.a.style;
 const sameCouple=(p,q)=>samePair(p,q)||sameNames(p,q)||sameLooks(p,q);
 function duplicate(p,q){
   return sameCouple(p,q)&&(p.day===q.day||p.room===q.room)
 }
 function capture(m,a,b,cute,sky){
   if(!a||!b||a.id===b.id||cleanName(a.name)===cleanName(b.name)||(a.source===b.source&&a.style===b.style))return;
   const now=new Date();
   const shot={id:crypto.randomUUID(),a:subject(a),b:subject(b),cute:!!cute,room:m.room,
     at:now.getTime()/1000,day:day(now),phase:sky.phase,weather:sky.weather,manual:!!m.manual};
   const list=pictures();
   const old=!shot.manual&&(list.findLast(v=>duplicate(v,shot))||
     (list.filter(v=>!v.manual&&sameCouple(v,shot)).length>=2?list.findLast(v=>!v.manual&&sameCouple(v,shot)):null));
   m.shot=old||shot;
   if(old)return;
   if(sim){
     (sim.book.polaroids??=[]).push(shot);
     StudioGallery.refreshPhotos()
   }else send('collectPhoto',JSON.stringify(shot))
 }
 function samples(){
   const pairs=[
     ['小夏','小悠','games','night','clear'],['小蓝','小朔','garden','sunset','clear'],
     ['阿栗','小满','cat','dawn','rain'],['明川','小橙','cafe','day','snow'],
     ['小言','小语','spa','night','snow'],['朵朵','芋圆','cat','day','clear'],
     ['小宇','小橙','cafe','sunset','rain'],['小满','小朔','garden','night','clear']
   ];
   const outfits=[['codex',4],['antigravity',4],['cindy',1],['antigravity',4],
     ['cindy',0],['antigravity',3],['antigravity',1],['antigravity',0],
     ['codex',2],['cindy',3],['deepseek',0],['codex',4],
     ['cindy',4],['antigravity',0],['antigravity',3],['antigravity',4]];
   return pairs.map(([x,y,room,phase,weather],i)=>{
     const make=(name,n)=>({id:'sample-'+name,name,source:outfits[n][0],style:outfits[n][1]});
     const d=new Date();d.setDate(d.getDate()-8+i);d.setHours(({night:20,sunset:17,day:13,dawn:6})[phase],(i*37+12)%60);
     return {id:'sample-'+i,a:make(x,2*i),b:make(y,2*i+1),room,phase,weather,cute:true,
       manual:false,day:day(d),at:d.getTime()/1000}
   })
 }
 function backdrop(g,p){
   const fill=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
   const dot=(x,y,r,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fill()};
   const sky=g.createLinearGradient(0,-64,0,43);
   const palette={dawn:['#7e7bd1','#ffc9b5'],day:['#4daedc','#fff7bb'],sunset:['#a35b96','#ffab56'],night:['#26307b','#ec8e95']};
   const [top,bottom]=palette[p.phase]||palette.night;
   sky.addColorStop(0,top);sky.addColorStop(1,bottom);fill(-82,-64,164,108,sky);
   dot(50,-39,17,p.phase==='night'?'#fff6cd':'#ffdb82');
   for(let i=0;i<15;i++){
     const x=-82+i*12,y=3-(i*29%33);
     fill(x,y,12,79,i%2?'#312954':'#473665');
     fill(x+2,y+4,4,4,'#ffcc91');fill(x+2,y+13,4,4,'#ffcc91');
     const v=-58+i*23%30;
     if(p.phase==='night'){fill(x-2,v,5,1,'#fff4ad');fill(x,v-2,1,5,'#fff4ad')}
   }
   for(let i=0;i<36&&p.weather!=='clear';i++){
     const x=i*73%164-82,y=i*17%88-64;
     if(p.weather==='snow')dot(x,y,i%3===0?2:1,'#ffffffdc');
     else fill(x,y,1,7,'#caf5ffd0')
   }
   if(p.room==='garden'){
     for(let i=0;i<16;i++){
       const y=-64+12*Math.sin(Math.PI*i/15);
       fill(-82+i*11,y,12,2,'#443450');
       if(i%2)dot(-79+i*11,y+4,2.5,'#ffe57c')
     }
   }else if(p.room==='games'){
     fill(-82,-64,164,108,'#2d0b68aa');
     for(let i=0;i<6;i++)fill(-82,-54+i*12,164,2,i%2?'#ff63be':'#50ecff');
     fill(-32,-56,64,26,'#201748');g.fillStyle='#ffe482';g.font='bold 14px monospace';g.textAlign='center';g.fillText('1P + 2P',0,-39)
   }else if(p.room==='spa'){
     for(let i=0;i<8;i++){fill(i*24-85,-64,4,108,'#502630');fill(-82,i*23-63,164,3,'#713735')}
     for(const x of [-64,64]){fill(x,-64,2,22,'#48183d');dot(x,-43,11,'#ef4837');dot(x,-43,7,'#ffac5f')}
   }else{
     for(const x of [-82,73,-6])fill(x,-64,9,108,'#58313e');
     fill(-82,-60,164,6,'#9c5744');fill(-82,-20,164,5,'#683245');
     for(let i=0;i<3;i++){
       const x=i*58-58;fill(x,-64,2,19,'#573347');dot(x,-44,6,'#ffe6a2');fill(x-9,-49,19,5,'#903b47')
     }
     if(p.room==='cat'){
       fill(-12,-43,4,9,'#ffad52');fill(6,-43,4,9,'#ffad52');dot(-1,-33,11,'#ffba6a');
       for(const x of [-6,3])dot(x,-34,1.6,'#4b2536')
     }
   }
 }
 // Local coordinates are shared by the small flying print, shelves and loupe.
 function paint(g,p){
   g.save();g.imageSmoothingEnabled=false;
   g.fillStyle='#fff6de';g.fillRect(-90,-72,180,149);
   g.save();g.beginPath();g.rect(-82,-64,164,108);g.clip();
   backdrop(g,p);
   for(const [person,dir] of [[p.a,1],[p.b,-1]])
     drawCrew(g,-dir*37,61,106,person.style,'wait',.8,dir,0,person.source,false,p.cute);
   g.restore();
   g.fillStyle='#5b305a';g.font='bold 14px -apple-system,sans-serif';g.textAlign='center';
   g.fillText(p.a.name+'  ♥  '+p.b.name,0,65,157);
   g.fillStyle='#ff769c';g.font='bold 21px -apple-system,sans-serif';g.fillText('♥',0,p.room==='cat'?-12:-21);
   g.fillStyle='#ffe194ec';g.fillRect(-26,-78,52,13);
   g.restore()
 }
 function render(canvas,p){
   const g=canvas.getContext('2d'),k=canvas.width/186;
   g.setTransform(k,0,0,k,canvas.width/2,canvas.height/2);
   g.clearRect(-93,-82,186,164);paint(g,p)
 }
 return {pictures,capture,paint,render,samples,rooms,phases,weathers}
})();
