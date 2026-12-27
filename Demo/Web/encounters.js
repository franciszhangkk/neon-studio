'use strict';
// Visits are transient. A frame borrows the current poses of the participants
// so that bodies, labels and travelling props always share the same coordinates.
window.Encounters=(()=>{
 const {sin,PI}=Math;
 const clamp=u=>Math.max(0,Math.min(1,u));
 const mix=(a,b,u)=>a+(b-a)*u;
 const title={skewers:'送两串给长椅上的同事',fish:'招呼同事来看鱼',coffee:'给窗边送杯咖啡',
   yarn:'和窗边同事抛毛线球',match:'约邻座挑战高分',toast:'举杯打个招呼',hello:'向邻座挥挥手'};
 const roles={skewers:['送烤串','接烤串'],fish:['招呼大家看鱼','凑过来看鱼'],coffee:['送咖啡','接咖啡'],
   yarn:['抛毛线球','接毛线球'],match:['发起挑战','应战'],toast:['举杯','举杯回应'],hello:['打招呼','挥手回应']};
 // [start, end, speaker, line]. Leave the walks themselves unobscured.
 const lines={
   skewers:[[0,1.6,0,'烤好啦！给你们两串。'],[3.95,5.35,0,'趁热吃，小心烫！'],[5.5,7.6,1,'好香！谢谢你。'],[7.9,9.9,2,'下回我来烤！']],
   fish:[[0,2,0,'快来看！锦鲤游过来啦！'],[2.1,3.5,1,'来啦！'],[4.9,7.3,1,'哇！它跳起来了！']],
   coffee:[[0,1.65,0,'刚磨好的，尝尝？'],[3.1,5.4,1,'正好想喝一杯！']],
   yarn:[[0,1.6,0,'接好，别让它跑啦！'],[2.4,4.6,1,'接住啦！还给你。']],
   match:[[0,2,0,'来比比谁分高？'],[2.4,4.7,1,'好啊，三局两胜！']],
   toast:[[0,2.3,0,'今天辛苦啦！'],[2.55,5,1,'一起歇一会儿吧。']],
   hello:[[0,2.1,0,'这边风好舒服！'],[2.4,4.8,1,'真想多坐一会儿。']]
 };
 function line(e){
   const row=lines[e.kind].find(([a,b])=>a<=e.age&&e.age<b);
   if(!row)return;
   const [,,i,text]=row;
   return {id:i===0?e.host:i===1?e.guest:e.guests.find(id=>id!==e.guest)||e.guest,text}
 }
 function role(e,id){
   if(!e)return '';
   if(id===e.host)return roles[e.kind][0];
   if(id===e.guest||e.target==='bench'&&e.guests.includes(id)&&['skewers','fish'].includes(e.kind))
     return roles[e.kind][1];
   return ''
 }
 // Distance along the floor path also drives the step cycle on the return.
 function travel(p,via,u,back,reduced,duration){
   u=clamp(u);
   if(reduced)u=+(u>=.5);
   p.walking=u>0&&u<1;
   if(!u)return;
   p.seated=false;
   const sample=RoofDeck.walk([p.x,p.y],via,u,back);
   if(p.walking){
     p.dir=sample.dir;
     const points=[[p.x,p.y],...via];
     p.leg={points:back?points.reverse():points,back,age:duration*(back?1-u:u),duration}
   }
   p.x=sample.x;p.y=sample.y;p.stride=sample.stride
 }
 function stage(e,reduced){
   const actors=new Map(),a=e.age;
   const step=u=>reduced?+(u>=.5):clamp(u);
   function pose(id,p,plan){
     const source=id===e.host,recipient=id===e.guest;
     if(!role(e,id))return;
     actors.set(id,p);
     const route=(goal,fallback)=>{
       // Retain the rear serving lane on the original terrace so the
       // tray carrier passes behind the employee standing by the flowers.
       if(!plan?.nav)return fallback;
       const start=[p.x,p.y],end=plan.nav.edge(goal);
       return end&&plan.nav.route(start,end)||[start]
     };
     const face=plan?.host&&plan?.guest&&plan.host[0]>plan.guest[0]?-1:1;
     if(e.kind==='skewers'){
       const [x,y,face]=RoofDeck.handoff(plan);
       if(source){
         p.dir=a<.65||a>9.9?1:face;
         p.serve=face;
         travel(p,route([x,y],RoofDeck.path([p.x,p.y],[x,y],-1)),
           Math.min((a-1)/2.95,(9.95-a)/3),a>6.95,reduced,a>6.95?3:2.95);
         p.kind='empty';p.wave=!p.walking&&a<5.5
       }else{
         if(a>=3.6&&a<6)p.dir=-face;
         if(a>=4.2)p.kind='empty'
       }
     }else if(e.kind==='fish'){
       if(source){p.kind='feed';p.dir=a<1.35&&(e.target==='bench'?plan.bench:plan.grill).index===0?-1:1;p.wave=a<2.8||a>4.1&&a<5.1}
       else{
         const right=plan.pond?p.x>plan.pond.x:(e.target==='bench'?plan.bench:plan.grill).index===2;
         const rim=plan.boxes?.pond;
         const goal=rim?[right?rim.r+22:rim.l-22,recipient?rim.b-12:rim.t+28]:right?(recipient?[551,365]:[655,311]):
           (recipient?[plan.grill.index===1?222:332,187]:[152,306]);
         const path=right&&recipient?[[p.x,333],[631,364],goal]:RoofDeck.path([p.x,p.y],goal,-1);
         p.dir=right?-1:1;p.kind='empty';p.wave=a>4.2&&a<5.5;
         const lag=recipient?0:.28;
         travel(p,route(goal,path),Math.min((a-1.5-lag)/1.65,(8.85-a-lag)/1.6),a>7,reduced,a>7?1.6:1.65)
       }
     }else if(e.kind==='coffee'){
       p.kind='empty';p.dir=source?face:-face;
       if(source&&plan?.guest){
         const end=[plan.guest[0]-face*78,plan.guest[1]+5];
         travel(p,route(end,RoomPlan.path([p.x,p.y],end)),Math.min((a-.75)/1.65,(7.1-a)/1.7),a>5.4,reduced,a>5.4?1.7:1.65)
       }
     }else{
       p.dir=source?face:-face;
       if(e.kind==='match')p.kind='games';
       else if(e.kind==='toast')p.kind='empty';
       else {p.kind='empty';p.wave=true;p.seated=false}
     }
   }
   function paint(g,time,{bar,oval,halo,heart,drink,stroke}){
     const host=actors.get(e.host),guest=actors.get(e.guest);
     if(!host||!guest)return;
     const bob=reduced?0:sin(time*6);
     function glow(p,start){
       const u=clamp((a-start)/1.35);
       if(u>0&&u<1)heart(g,p.x+29,p.y-83-(reduced?0:38*u),reduced?1.65:2.25*sin(PI*u))
     }
     function cup(x,y,dir=1){
       g.save();g.translate(x,y);g.scale(dir,1);drink(g,0);g.restore()
     }
     function skewer(x,y,angle){
       g.save();g.translate(x,y);g.rotate(angle);
       stroke(g,'#382037',6,0,0,60,0);stroke(g,'#ffea9d',3,0,0,60,0);
       for(let i=0;i<3;i++){
         const u=12+i*14;
         bar(g,u,-8,15,16,'#6a2b31');bar(g,u+1,-6,12,12,i===1?'#b1d950':'#ff8a41');
         bar(g,u+3,-5,7,3,'#ffed94');bar(g,u+2,4,10,2,'#ce5731')
       }
       g.restore()
     }
     if(e.kind==='skewers'){
       const pass=step((a-4.18)/.81),send=step((a-5.12)/.95);
       const left=actors.get(e.guests.find(id=>id!==e.guest))||guest;
       const side=host.serve,x=host.x+side*20,y=host.y-(host.walking?24:31)+bob*1.5;
       if(pass<1){
         halo(g,x+side*23,y-16,54,'#ffac3188');
         oval(g,x+side*24,y+6,41,10,'#381c34');oval(g,x+side*24,y+2,39,9,'#fcbf6d');
         oval(g,x+side*24,y+1,34,6,'#fff0c9')
       }
       for(let j=0;j<2;j++){
         const relay=j===1&&left!==guest?send:0;
         const sx=mix(guest.x-side*17,left.x-side*15,relay);
         const sy=mix(guest.y-33,left.y-33,relay);
         const endAngle=j&&left===guest?-.58:-1.13;
         skewer(mix(x-2,sx,pass),mix(y-j*16,sy,pass)-sin(pass*PI)*14-sin(relay*PI)*27,
           mix(side<0?-2.94+j*.16:-.2-j*.16,endAngle+bob*.14,pass))
       }
       glow(guest,5.15);if(left!==guest)glow(left,6.22)
     }else if(e.kind==='coffee'){
       const u=step((a-2.7)/.85);
       const d=host.x<guest.x?1:-1;
       cup(mix(host.x+5*d,guest.x-32*d,u),mix(host.y-3,guest.y-5,u)-sin(PI*u)*13,d);
       glow(guest,3.6)
     }else if(e.kind==='yarn'){
       const f=step((a-1.15)/1.22)-step((a-3.35)/1.3);
       const x=mix(host.x+27*host.dir,guest.x+27*guest.dir,f),y=mix(host.y-40,guest.y-40,f)-72*4*f*(1-f);
       halo(g,x,y,35,'#ff7ba584');oval(g,x,y,16,16,'#852954');oval(g,x,y,13,13,'#ff759d');
       for(let i=-1;i<2;i++)stroke(g,'#ffd5c1',2,x-8,y+i*5+4,x+9,y+i*5-4);
       glow(guest,2.4)
     }else if(e.kind==='toast'){
       const lift=step((a-1.2)/.7)*step((5.3-a)/.65);
       cup(host.x+lift*9*host.dir,host.y-lift*17,host.dir);cup(guest.x+lift*9*guest.dir,guest.y-lift*17,guest.dir);
       glow(host,1.95);glow(guest,2.7)
     }else{
       glow(guest,e.kind==='fish'?4.9:2.45);
       if(e.kind==='match'||e.kind==='hello')glow(host,3.16)
     }
   }
   return {pose,paint}
 }
 return {title,line,role,stage}
})();
