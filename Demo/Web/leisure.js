'use strict';
// The diary, spontaneous play and the camera share this unlock table.
const catStories=[
 {kind:'home',day:0,title:'第一晚',note:'在地毯上打个盹，今晚就住这儿了。'},
 {kind:'yarn',day:1,title:'毛线大作战',note:'追了整整一圈，终于按住了它。'},
 {kind:'perch',day:3,title:'窗边的瞭望台',note:'从这里看，窗外的风景尽收眼底。'},
 {kind:'friend',day:7,title:'多了一双爪子',note:'新来的奶牛猫，今晚就睡在旁边。'}
];
function catStory(kind){return catStories.find(item=>item.kind===kind)}

// An unassigned look has a house nickname. An employee keeps one hobby
// across follow-ups, rooms and changes of outfit, even after a restart.
const breakCast={
 antigravity:[['苏打','feed'],['椰椰','ramen'],['米粒','ramen'],['薄荷','cat'],['芝麻','arcade']],
 codex:[['松子','arcade'],['布丁','arcade'],['豆沙','cat'],['白桃','feed'],['山竹','ramen']],
 deepseek:[['海盐','feed'],['阿浪','arcade'],['珊瑚','cat'],['小白','ramen'],['珍珠','feed']],
 cindy:[['栗子','ramen'],['柚子','feed'],['梨子','cat'],['胡桃','arcade'],['豆苗','cat']]
};
const breakHobbies=['cat','feed','arcade','ramen'];
function hobbyFor(p){
 if(!p.id)return breakCast[p.source]?.[p.style]?.[1]||'cat';
 let hash=2166136261;
 for(let i=0;i<p.id.length;i++)hash=Math.imul(hash^p.id.charCodeAt(i),16777619);
 return breakHobbies[(hash>>>0)%breakHobbies.length]
}
function hobbyName(kind){
 return ({cat:'逗猫',feed:'喂鱼',arcade:'玩街机',ramen:'吃拉面'})[kind]||''
}
function sameVisitor(a,b){
 return (a.id??null)===(b.id??null)&&a.source===b.source&&a.style===b.style
}
// A worker can still be walking out or handing a parcel to a lead after
// their row disappears. Their look must not reappear in the lounge yet.
function onFloor(p,actors){
 if(p.id&&actors.has(p.id))return true;
 for(const actor of actors.values()){
   const other=actor?.p||actor;
   if(other&&!other.manager&&(p.id&&other.id===p.id||p.source===other.source&&p.style===other.style))return true
 }
 return false
}
// A break never creates a work row, reserves a seat, or handles a notification.
// Keep the activity in map coordinates so it works throughout pan and zoom.
class BreakRoom {
 constructor(reduced){
   this.reduced=reduced;
   this.reset()
 }
 reset(){
   this.visit=null;this.delay=7;this.turn=0;this.pool=[];this.clock=0;
   this.items={};this.column=3;this.rounds={}
 }
 sync(book,people,column,mode,lookup){
   this.column=column;this.items=book.leisure||{};
   this.catLevel=globalThis.Furniture?Furniture.scene(Furniture.layout(book,'cat')):book.decor?.levels?.cat??0;
   this.demo=mode==='lounge';
   this.live=mode==='live';
   const taken=new Set(),looks=new Set(),pool=[];
   for(const p of people)if(busy(p)||p.unread){
     taken.add(p.id);looks.add(p.source+'/'+p.style)
   }
   // Some unclaimed receipts can be off the current floor. In particular,
   // an earlier archived turn must not make their employee available.
   for(const parcel of book.parcels)if(!parcel.read){
     taken.add(parcel.id);
     const style=book.looks?.[parcel.id];
     if(style!=null)looks.add((parcel.source||'codex')+'/'+style)
   }
   // Offer a recently off-duty employee first, never an open conversation.
   for(const parcel of book.parcels){
     if(!parcel.read||taken.has(parcel.id))continue;
     taken.add(parcel.id);
     const source=parcel.source||'codex';
     if(looks.has(source+'/'+book.looks?.[parcel.id]))continue;
     const person={id:parcel.id,source,...lookup(parcel.id)};
     const look=person.source+'/'+person.style;
     if(looks.has(look))continue;
     pool.push(person);looks.add(look);
     if(looks.size===20)break
   }
   // The untasked cast can also visit when the player clicks an amenity.
   for(const style of [3,1,0,2,4]){
     for(const source of Object.keys(breakCast)){
       if(!looks.has(source+'/'+style))pool.push({source,style,name:breakCast[source][style][0]})
     }
   }
   for(const p of pool)p.hobby=hobbyFor(p);
   this.pool=pool;
   const v=this.visit;
   if(v&&(!this.place(v.kind)||v.person&&!pool.some(p=>sameVisitor(p,v.person)))){
     this.visit=null;this.delay=3
   }
 }
 available(actors){
   return this.pool.filter(p=>!onFloor(p,actors))
 }
 get built(){return !!(this.items.cat||this.items.garden)}
 get occupiedKind(){
   const kind=this.visit?.kind;
   return kind==='koi'?'feed':catStory(kind)?'cat':kind
 }
 get left(){return this.column*418}
 hit(x,y){
   if(x>=this.left&&x<this.left+418&&y>=148&&y<667){
     const item=y<380?'garden':'cat';
     if(this.items[item])return ['relax',item==='cat'?'cat':'feed'];
     return ['leisureShop',item]
   }
   if(y>=745&&y<=908){
     if(x>=698&&x<=978)return ['relax','ramen'];
     if(x>=1473&&x<=1602)return ['relax','arcade']
   }
   return null
 }
 // Coordinates include a clear approach lane for each activity.
 place(kind,slot){
   const story=catStory(kind);
   if(story)return this.items.cat&&(this.items.catDays||0)>=story.day&&{x:this.left+209,y:524,solo:true};
   switch(kind){
   case 'koi':return this.items.garden&&{x:this.left+209,y:268,solo:true};
   case 'cat':return this.items.cat&&{x:this.left+(slot==null?156:slot?345:136),y:620,from:714};
   case 'feed':return this.items.garden&&{x:this.left+(slot==null?156:slot?299:119),y:417,from:714};
   case 'ramen':return {x:slot==null?847:slot?920:762,y:893,from:963};
   case 'arcade':return {x:slot===0?1436:1572,y:864,from:963}
   }
 }
 choose(kind,people){
   const employees=people.filter(p=>p.id);
   const group=employees.length?employees:people;
   const fans=group.filter(p=>p.hobby===kind);
   const options=fans.length?fans:group;
   return options.length?options[(this.rounds[kind]||0)%options.length]:null
 }
 start(kind,actors,person=null){
   const spot=this.place(kind);
   if(!spot)return false;
   if(spot.solo){
     if(person)return false;
     this.visit={kind,elapsed:0,u:0};
     this.turn++;
     return true
   }
   const available=this.available(actors);
   person=person?available.find(p=>sameVisitor(p,person)):this.choose(kind,available);
   if(!person)return false;
   this.visit={kind,person,elapsed:0};
   this.rounds[kind]=(this.rounds[kind]||0)+1;
   this.turn++;
   return true
 }
 present(kind,actors,guide){
   if(guide.fish&&!KoiGarden.species.some(s=>s.id===guide.fish&&s.day<=this.items.days))return false;
   if(!this.start(kind,actors,guide.person))return false;
   if(guide.fish)this.visit.fish=guide.fish;
   return true
 }
 tick(dt,actors,watch,guide=null){
   this.clock+=dt;
   let v=this.visit;
   if(!v&&watch&&guide){
     if(this.reduced||!guide.fish&&!guide.person)return;
     this.delay-=dt;
     if(this.delay>0)return;
     if(!this.present(watch,actors,guide)){this.delay=3;return}
     v=this.visit
   }
   if(!v){
     if(this.reduced||(!this.live&&!this.demo))return;
     if(!this.built&&!watch&&!this.pool.some(p=>p.id))return;
     this.delay-=dt;
     if(this.delay>0)return;
     const list=[this.items.cat&&'cat',this.items.garden&&'feed'].filter(Boolean);
     if(this.items.cat)for(const story of catStories.slice(1)){
       if(this.place(story.kind))list.push(story.kind)
     }
     if(!watch)list.push('ramen','arcade');
     else if(catStory(watch))list.splice(0,list.length,watch);
     else if(watch==='ramen'||watch==='arcade')list.splice(0,list.length,watch);
     // Lead with an off-duty employee's favorite, then rotate through
     // all built amenities. A solo story can play even on a busy floor.
     const free=this.available(actors);
     const favorites=free.filter(p=>p.id&&list.includes(p.hobby)).map(p=>p.hobby);
     const choices=free.length?[...new Set([...favorites,...list])]:list.filter(catStory);
     if(!choices.length){this.delay=6;return}
     const kind=choices[this.turn%choices.length];
     const fan=this.choose(kind,free.filter(p=>p.hobby===kind));
     if(!this.start(kind,actors,fan)){this.delay=6;return}
     v=this.visit
   }
   const spot=this.place(v.kind);
   if(!spot||v.person&&onFloor(v.person,actors)){this.visit=null;this.delay=5;return}
   v.elapsed+=dt;
   if(spot.solo){
     v.u=this.reduced?.42:Math.min(1,v.elapsed/6);
     if(v.elapsed>=6&&!(this.reduced&&watch===v.kind)){
       this.visit=null;
       this.delay=watch==='koi'||catStory(watch)?1.6:this.demo?1.4:watch?5:24
     }
     return
   }
   const travel=Math.abs(spot.y-spot.from)/168;
   const age=v.elapsed-travel;
   if(v.elapsed>=2*travel+6){
     if(this.reduced&&guide&&watch===v.kind)return;
     this.visit=null;this.delay=this.demo?1.4:watch?5:24;return
   }
   const entry=age<0,exit=age>6;
   const walking=!this.reduced&&(entry||exit);
   const k=walking?Math.min(1,(entry?-age:age-6)/travel):0;
   v.u=this.reduced?.4:Math.max(0,Math.min(1,age/6));
   v.x=spot.x;v.y=spot.y+(spot.from-spot.y)*k;
   v.walking=walking;v.opacity=Math.min(1,(1-k)*4);
   v.pose=walking?(entry?'walkUp':'walkDown'):v.kind==='cat'?'wait':'walkUp';
   v.cycle=walking?Math.abs(v.y-spot.from)/65:0;
 }
 drawRoom(c,t,outings=[]){
   if(!this.built)return;
   let garden=this.visit,cat=this.visit;
   for(const v of outings){
     if(v.start==null)continue;
     if(v.kind==='feed')garden=v;
     if(v.kind==='cat')cat=v
   }
   c.save();c.translate(this.left,155);
   const sky=StudioGallery.sky;
   if(this.items.garden)KoiGarden.draw(c,t,this.items.style,this.items.days,garden,sky);
   else this.placeholder(c,225,'锦鲤庭院');
   c.translate(0,225);
   if(this.items.cat){
     const days=this.items.catDays||0;
     CatLounge.draw(c,t,cat,days,this.catLevel,sky);
     drawCatPlaque(c,this.items.catName||'年糕',days)
   }
   else this.placeholder(c,287,'办公室猫窝');
   c.restore()
 }
 placeholder(c,h,title){
   c.fillStyle='#111c30d4';c.fillRect(0,0,418,h);
   c.strokeStyle='#7196ba80';c.lineWidth=2;c.setLineDash([8,7]);
   c.strokeRect(24,20,370,h-40);c.setLineDash([]);
   c.textAlign='center';c.font='500 17px -apple-system, sans-serif';
   c.fillStyle='#b7d4ef';c.fillText('＋  添置'+title,209,h*.5+5)
 }
 drawVisitor(c,t,cute){
   const v=this.visit;
   if(!v||v.x==null)return;
   const {x,y,kind,person,walking,u}=v;
   c.save();c.globalAlpha=v.opacity;
   c.fillStyle='#030b2277';c.beginPath();c.ellipse(x,y,36,7,0,0,Math.PI*2);c.fill();
   const play=!walking&&kind==='arcade',eat=!walking&&kind==='ramen';
   if(play)drawArcade(c,u);
   if(!walking&&kind!=='cat'&&cute)drawRestPose(c,v,t);
   else drawCrew(c,x,y,106,person.style,v.pose,walking?t:0,1,v.cycle,person.source,false,cute);
   if(eat)drawSupper(c,u,x,y);
   if(!walking){
     if(person.hobby===kind)drawHobbyReaction(c,v,this.reduced);
     const title=person.name||'休息中';
     c.font='bold 15px -apple-system, sans-serif';c.textAlign='center';
     const w=Math.min(kind==='cat'?66:110,c.measureText(title).width+20);
     c.fillStyle='#0b1627ec';c.beginPath();c.roundRect(x-w/2,y+7,w,22,6);c.fill();
     c.fillStyle='#98f2d9';c.fillText(title,x,y+23,w-12)
   }
   c.restore()
 }
}

// At the pond the fish jump above the visitor, so speak from the bank
// instead. At the arcade leave a full line above the illuminated score.
const hobbyReaction={
 cat:['来，击个掌！',0,-138],
 feed:['慢慢吃呀',111,-24],
 arcade:['再来一局！',0,-165],
 ramen:['这汤真香！',0,-141]
};
function drawHobbyReaction(c,{x,y,kind,u},reduced){
 if(u<.08||u>.92)return;
 const [line,dx,dy]=hobbyReaction[kind];
 const ink='#351b38',paper='#fff5d8';
 c.save();
 if(!reduced)c.globalAlpha*=Math.min(1,(u-.08)*10,(.92-u)*10);
 c.translate(x+dx,y+dy-(reduced?0:Math.round(2*Math.sin(u*Math.PI))));
 c.font='bold 16px -apple-system, sans-serif';c.textAlign='center';
 const half=Math.ceil(c.measureText(line).width/2)+20;
 c.fillStyle=paper;c.strokeStyle=ink;c.lineWidth=2;
 c.beginPath();c.roundRect(-half,-15,half*2,30,8);c.fill();c.stroke();
 c.beginPath();
 if(kind==='feed'){
   c.moveTo(1-half,-5);c.lineTo(-half-7,-2);c.lineTo(1-half,4)
 }else{
   c.moveTo(-5,14);c.lineTo(1,21);c.lineTo(5,14)
 }
 c.fill();c.stroke();
 c.fillStyle=ink;c.fillText(line,10,6);
 // A seven-pixel heart gives a readable signal even in floor overview.
 c.translate(9-half,-6);
 c.fillStyle='#e84665';
 c.fillRect(2,0,4,2);c.fillRect(8,0,4,2);c.fillRect(0,2,14,4);
 c.fillRect(2,6,10,2);c.fillRect(4,8,6,2);c.fillRect(6,10,2,2);
 c.fillStyle='#ffbbba';c.fillRect(2,2,2,2);
 c.restore()
}

// Mounted below the basket, clear of the aisle and the staff caption.
function drawCatPlaque(c,name,days){
 c.save();c.translate(62,268);
 c.font='bold 13px -apple-system, sans-serif';c.textAlign='center';
 const w=Math.min(112,Math.max(72,c.measureText(name).width+20));
 c.fillStyle='#120e21';c.beginPath();c.roundRect(-w/2,-12,w,23,5);c.fill();
 c.strokeStyle='#d59363';c.lineWidth=1.3;c.stroke();
 c.fillStyle='#ffdf9d';c.fillText(name,0,3,w-12);
 for(const [i,d] of [1,3,7].entries()){
   c.fillStyle=days>=d?'#ffbd54':'#735268';c.fillRect(i*9-11,7,5,2)
 }
 c.restore()
}

// Back-facing walk cels always have a lifted foot. At rest use planted
// shoes, or a stool and dangling feet, underneath the original uniform.
function drawRestPose(c,v,t){
 const {x,y,person,kind,u}=v;
 const sitting=kind!=='feed',ink='#140f2a';
 const bob=kind==='arcade'?Math.sin(32*u)*1.8:kind==='ramen'?Math.sin(19*u)*2:Math.max(0,Math.sin((u-.03)*Math.PI*8))*3;
 c.save();c.translate(x,y);
 function oval(cx,cy,w,h,color){
   c.beginPath();c.ellipse(cx,cy,w,h,0,0,Math.PI*2);c.fillStyle=color;c.fill()
 }
 for(const side of [-1,1]){
   const px=side*(sitting?14:9);
   const shoe=sitting?-13+side*2*Math.sin(19*u):-5;
   c.lineCap='round';
   for(const [color,w] of [[ink,11],['#e5c4b5',8],['#fff9ee',5]]){
     c.strokeStyle=color;c.lineWidth=w;c.beginPath();
     c.moveTo(side*8,sitting?-33:-24);c.lineTo(px,sitting?-23:-12);c.lineTo(px,shoe);c.stroke()
   }
   oval(px,shoe,8,5,ink);oval(px,shoe-1,6,3,'#373660');oval(px+1,shoe-3,5,1,'#9ba8e2')
 }
 if(sitting){
   oval(0,-26,17,7,ink);oval(0,-27,16,5,'#ba5331');oval(0,-29,16,4,'#ffd586')
 }
 c.beginPath();c.rect(-80,-150,160,sitting?122:132);c.clip();
 drawCrew(c,0,(sitting?-8:0)+bob,106,person.style,'walkUp',t,1,0,person.source,false,true);
 c.restore()
}

// The original painted diner and arcade remain in the public corridor.
function drawArcade(c,u){
 c.save();c.translate(1512,798);
 const r=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 c.shadowColor='#fe46ca';c.shadowBlur=10;r(-19,-16,38,28,'#260d40');
 c.shadowBlur=0;
 for(let i=0;i<3;i++)for(let j=0;j<5;j++){
   if(15-i*5-j<=Math.floor(15*u))continue;
   r(-16+7*j,-13+5*i,5,3,['#ff81b2','#ffe86c','#6cfff3'][i])
 }
 const x=Math.round(11*Math.sin(27*u));
 r(x-3,7,7,3,'#79efff');r(x-1,5,3,2,'#fff');
 r(x,4-Math.floor(u*12%1*15),1,4,'#fff6b3');
 c.textAlign='center';c.font='bold 15px ui-monospace,monospace';
 c.shadowBlur=9;c.fillStyle='#ffec96';c.fillText(u>.82?'★  CLEAR  ★':String(Math.ceil(u*15)*100).padStart(4,'0'),21,-55);
 c.restore()
}
function drawSupper(c,u,x,y){
 c.save();c.translate(x+37,y-52);
 const r=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 const h=Math.round(5+8*(1+Math.sin(u*19)));
 const reach=-(h-5)*.6;
 c.lineCap='round';
 for(const [color,w] of [['#24142c',10],['#f6c8a6',6]]){
   c.strokeStyle=color;c.lineWidth=w;c.beginPath();
   c.moveTo(-20,5);c.lineTo(-12,1+reach);c.stroke()
 }
 for(let i=0;i<3;i++){
   for(let j=0;j<6;j++){
     const f=(u*3+j/6)%1;
     r(Math.round(i*9-7+Math.sin(i+f*7)*3),-13-Math.floor(f*41),3,4,'#fff4d5aa')
   }
   r(-4+i*3,-h,2,h,'#ffcf53')
 }
 r(-11,-3,23,7,'#3e1428');r(-8,4,17,4,'#3e1428');r(-7,1,15,5,'#df5834');
 r(-10,-2,21,3,'#fff2d4');r(-7,3,15,1,'#ffd779');
 for(let j=0;j<2;j++){
   c.strokeStyle='#ffe6aa';c.lineWidth=1.6;c.beginPath();
   c.moveTo(3,-h+j*2);c.lineTo(-19,reach+2+j*3);c.stroke()
 }
 c.restore()
}
if(typeof module==='object')module.exports={BreakRoom,hobbyFor,hobbyName};
