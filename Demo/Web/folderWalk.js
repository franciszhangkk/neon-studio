'use strict';
// This is a temporary performance on the office floor. Only the stand-in
// gets a path. The live actors keep their seats, clocks and pending actions.
class FolderWalk {
 static create(request,motion,rooms,commons,reduced=false){
   const {from,to,studio}=request||{};
   if(!from?.id||!to?.id||from.id===to.id)return null;
   const room=rooms.find(r=>r.id===studio);
   const sender=motion.people.get(from.id),receiver=motion.people.get(to.id);
   const seat=a=>{
     if(!a||a.retiring||a.p.manager)return null;
     if(a.visible&&!a.inside&&!a.path.length)return {x:a.x,y:a.y,dir:a.dir};
     if(motion.active(a.p))return motion.destinationSeat(a);
     return null
   };
   const origin=seat(sender);
   let desk=seat(receiver),vacancy;
   if(!desk){
     // Check the real bookings, including arrivals that are still in the lift.
     // Prefer a different row so the trip stays visible within a single room.
     const indices=Array.from({length:room?.span??(room?1:0)},(_,i)=>room.index+i);
     const shared=commons.filter(r=>!r.conference&&!r.reserved).map(r=>r.index);
     const slots=origin?.y===474?[3,2,1,0]:[0,1,2,3];
     const options=indices.flatMap(roomIndex=>slots.map(deskSlot=>({roomIndex,deskSlot,studio})))
       .concat(shared.flatMap(sharedIndex=>slots.map(sharedSeat=>({sharedIndex,sharedSeat}))));
     vacancy=options.find(p=>motion.booking(p));
     if(vacancy)desk=motion.destinationSeat({...vacancy,slot:vacancy.deskSlot});
     else if(room)desk={x:room.index*418+299,y:motion.upperHall,dir:-1};
     else return null
   }
   const lower=desk.y>motion.lowerHall;
   const entry=Math.floor(desk.x/418)*418;
   const start=origin||{x:entry+(desk.x-entry<209?346:72),y:lower?motion.lowerHall:motion.upperHall,dir:1};
   const actor={p:from,...start,path:[]};
   // A meeting chair sits just 44px from the outer aisle. Stop a little
   // short of that row so the two heads stay separate, clear of the table.
   const meeting=lower&&motion.meetingLane(desk.x)!=null;
   motion.toAisle(actor,{x:desk.x,y:desk.y-(meeting?54:0)});
   if(!actor.path.length)return null;
   const walk=new FolderWalk(from,to,actor,desk,reduced);
   walk.fromSeat=!!origin;
   walk.toSeat=!!receiver&&!receiver.retiring;
   walk.vacancy=vacancy;
   walk.studio=studio;
   walk.roomIndex=room?.index;
   walk.signatures=[from,to].map(p=>walk.signature(motion.people.get(p.id)));
   return walk
 }
 // A poll may replace every person object. Ignore harmless updates such as
 // a new tool step, but yield immediately to a new turn or real seat change.
 signature(a){
   if(!a||a.retiring)return '';
   return JSON.stringify([a.key,a.p.turn,a.p.state,!!a.p.unread,a.studio,a.roomIndex,a.slot,
      a.sharedIndex,a.sharedSeat,a.meetingIndex,a.meetingSeat])
 }
 current(motion,rooms,commons){
   if(rooms.find(r=>r.id===this.studio)?.index!==this.roomIndex)return false;
   if(this.vacancy){
     const {sharedIndex,roomIndex}=this.vacancy;
     if(sharedIndex!=null&&!commons.some(r=>r.index===sharedIndex&&!r.reserved&&!r.conference))return false;
     if(roomIndex!=null&&!rooms.some(r=>r.id===this.studio&&roomIndex<r.index+(r.span??1)))return false;
     if(!motion.booking(this.vacancy))return false
   }
   return [this.from,this.to].every((p,i)=>this.signatures[i]===this.signature(motion.people.get(p.id)))
 }
 has(id){return id===this.from.id||id===this.to.id}
 constructor(from,to,actor,desk,reduced){
   this.from=from;this.to=to;this.path=actor.path;this.desk=desk;
   this.reduced=reduced;this.age=0;
   let seconds=0,steps=0;
   for(const s of this.path){
     s.start=seconds;s.step=steps;s.strides=s.length/(s.vertical?48:82);
     seconds+=s.seconds;steps+=s.strides
   }
   this.seconds=seconds;
   this.end=this.path.at(-1);
   this.face=Math.sign(desk.x-this.end.x)||1;
   this.leg=Math.max(1.42,Math.min(2.42,seconds*.86));
   this.arrive=.38+this.leg;
   this.leave=this.arrive+1.62;
   this.duration=reduced?1.65:this.leave+this.leg*.85+.4;
   const points=reduced?[this.end,desk]:[actor,...this.path,desk];
   const bounds=key=>{
     const v=points.map(p=>p[key]);
     return [Math.min(...v),Math.max(...v)]
   };
   this.xRange=bounds('x');this.yRange=bounds('y');
   this.tick(0)
 }
 tick(dt){
   this.age+=dt;
   if(this.age>=this.duration)return false;
   const t=this.reduced?this.arrive+.76:this.age;
   const back=t>=this.leave;
   const u=back?1-(t-this.leave)/(this.leg*.85):(t-.38)/this.leg;
   const at=Math.min(1,Math.max(0,u))*this.seconds;
   const s=this.path.find(s=>at<s.start+s.seconds)||this.end;
   const m=at-s.start,r=s.ramp,left=s.seconds-m;
   const f=(m<r?m*m/(2*r):left<r?s.seconds-r-left*left/(2*r):m-r/2)/(s.seconds-r);
   const passing=t>=this.arrive&&!back;
   const moving=!passing&&u>0;
   this.x=s.fromX+s.vx*f;this.y=s.fromY+s.vy*f;
   this.dir=passing?this.face:(Math.sign(s.vx)||this.face)*(back?-1:1);
   this.pose=!moving?'idle':!s.vertical?'walk':s.vy*(back?-1:1)>0?'walkDown':'walkUp';
   this.cycle=(s.step+f*s.strides)*(back?-1:1);
   this.pass=t-this.arrive;
   this.alpha=this.reduced?1:Math.min(1,t/.23,(this.duration-t)/.26);
   return true
 }
 // A short path fits in one locked shot. Track longer trips through the
 // corridor without shrinking the employees to the size of a name tag.
 view(width,height){
   const [l,r]=this.xRange,[top,bottom]=this.yRange;
   const span=Math.min(Math.max(320,width/.85),Math.min(710,Math.max(365,r-l+202)));
   const tall=Math.min(Math.max(236,height/.85),Math.min(490,Math.max(265,bottom-top+209)));
   const scale=Math.min(2.2,width/span,height/tall);
   const follow=(a,b,v)=>a<=b?(a+b)/2:Math.max(b,Math.min(a,v));
   const near=Math.max(0,1-Math.hypot(this.x-this.end.x,this.y-this.end.y)/180);
   const aim=(v,goal)=>v+near*(goal-v)*.5;
   const x=follow(r+105-width/(2*scale),l-105+width/(2*scale),aim(this.x,this.desk.x));
   const y=follow(bottom+55-height/(2*scale),top-154+height/(2*scale),aim(this.y,this.desk.y)-39);
   return {x0:width/2-x*scale,y0:height/2-y*scale,scale}
 }
 // Reserve the full route, including names under the feet. A fixed margin
 // keeps a neighbour's bubble from flashing back between two strides.
 clearLabel(left,top,right,bottom,{x0,y0,scale,width,height}){
   if(left<5||top<4||right>width-5||bottom>height-5)return false;
   if(top<48&&(left<110||right>width-140)||top<268&&right>width-62)return false;
   const [x1,x2]=this.xRange,[y1,y2]=this.yRange;
   return right<x0+(x1-56)*scale||left>x0+(x2+56)*scale||
      bottom<y0+(y1-111)*scale||top>y0+(y2+42)*scale
 }
 draw(c,cute,scale){
   const t=this.reduced?0:this.age,pass=this.pass;
   const ease=n=>{n=Math.max(0,Math.min(1,n));return n*n*(3-2*n)};
   const give=ease((pass-.36)/.72),reach=Math.sin(Math.PI*give);
   const nod=6*Math.sin(Math.PI*ease((pass-.81)/.49));
   const x=this.x+this.face*reach*5,y=this.y+reach*3;
   const desk=this.desk;
   c.save();
   const person=(p,x,y,pose,dir,cycle,real,dy=0)=>{
     c.globalAlpha=real?1:this.alpha;
     // Rise from a booked seat, then ease back down into the real scene.
     if(real&&!this.reduced&&pose==='idle'&&(t<.35||t>this.duration-.35)){
       pose='settle';cycle=1-ease(Math.min(t,this.duration-t)/.35)
     }
     c.fillStyle='#060d2199';c.beginPath();c.ellipse(x,y-1,34,6,0,0,Math.PI*2);c.fill();
     drawCrew(c,x,y+dy,106,p.style,pose,t,dir,cycle,p.source,false,cute)
   };
   person(this.to,desk.x,desk.y,'idle',-this.face,0,this.toSeat,nod);
   person(this.from,x,y,this.pose,this.dir,this.cycle,this.fromSeat);
   c.globalAlpha=this.alpha;
   const back=this.pose==='walkUp',dir=this.dir;
   const step=Math.floor((this.cycle-Math.floor(this.cycle))*8);
   const bob=this.pose==='idle'?0:[0,1,3,2,0,1,3,2][step];
   const grip=x+dir*(back?29:15),target=desk.x-this.face*16;
   const fx=grip+(target-grip)*give;
   const fy=(y-33-bob)*(1-give)+(desk.y-34+nod)*give-10*reach;
   c.save();
   c.globalAlpha*=1-ease((pass-1.33)/.36);
   c.translate(Math.round(fx),Math.round(fy));
   this.folder(c,pass,t);
   c.restore();
   const font=Math.max(13,Math.min(21,12/scale));
   const name=(p,x,y,color)=>{
     if(!p.name)return;
     c.font='bold '+font+'px -apple-system,sans-serif';
     c.textAlign='center';
     const w=Math.min(82,c.measureText(p.name).width+16);
     c.fillStyle='#0b132bef';c.beginPath();c.roundRect(x-w/2,y+6,w,font+8,6);c.fill();
     c.fillStyle=color;c.fillText(p.name,x,y+font+8,w-10)
   };
   name(this.to,desk.x,desk.y,'#9af9e3');
   name(this.from,x,y,'#ffda80');
   c.restore()
 }
 folder(c,pass,t){
   const ink='#3b1f32',edge='#ac5024';
   const rect=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
   c.imageSmoothingEnabled=false;
   // Stepped tab, two loose sheets, a folded front flap and a red brass stud.
   rect(-24,-16,21,8,ink);rect(-22,-19,16,3,ink);
   rect(-26,-13,52,29,ink);rect(-24,16,48,2,ink);
   rect(-22,-15,17,9,'#f8ad34');rect(-20,-17,13,3,'#ffe785');
   rect(-24,-11,48,25,edge);rect(-20,-13,39,17,'#a8774f');
   rect(-19,-12,36,15,'#fffbde');rect(-16,-10,15,2,'#dba966');
   rect(-15,-8,37,15,'#fffef5');rect(-24,-5,48,20,'#e88722');
   rect(-24,-5,48,16,'#ffc43a');rect(-24,-5,48,2,'#fff18f');
   rect(-22,-3,3,14,'#ffdf65');rect(-20,11,40,2,'#f5a523');
   rect(-12,0,19,6,'#fff2bd');rect(-10,2,11,2,'#c17537');
   rect(11,-1,7,8,'#9e3b31');rect(10,1,9,4,'#e55841');
   rect(12,0,5,6,'#ff7652');rect(13,1,2,2,'#fff4ca');
   for(const side of [-1,1]){
     c.save();c.scale(side,1);
     rect(19,6,10,10,ink);rect(17,8,14,6,ink);
     rect(19,8,10,6,'#df8b63');rect(20,7,7,5,'#ffdfad');
     rect(19,9,3,3,'#fff6cf');c.restore()
   }
   const glint=(x,y,n)=>{
     if(n<2)return;
     rect(x-1,y-n,3,2*n+1,'#ffdd5f');rect(x-n,y-1,2*n+1,3,'#ffdd5f');
     rect(x-2,y-2,5,5,'#fff9d6')
   };
   glint(23,-17,t?Math.round(4+3*Math.sin(t*8)):5);
   if(pass>.38&&pass<1.25)glint(-29,-12,Math.round(6*Math.sin((pass-.38)*3.6)))
 }
}
if(typeof module==='object')module.exports=FolderWalk;
