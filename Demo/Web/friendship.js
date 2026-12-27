'use strict';
// All coordinates here belong to the current camera. Nothing in this
// renderer can grant points or move an employee to another floor.
window.Friendship=(()=>{
 const signal=document.getElementById('friendSignal');
 const print=document.createElement('canvas');
 print.id='friendPrint';print.hidden=true;print.setAttribute('aria-hidden','true');
 signal.before(print);
 const title={plane:'纸飞机',photo:'拍立得合影'};
 const clamp=u=>Math.min(1,Math.max(0,u));
 const {PI,sin,cos}=Math;
 function badge(a,b,n,kind,unlocked,stored){
   const label=kind?(unlocked?'解锁':'')+title[kind]:'好感 +1';
   const tag=JSON.stringify([a.name,b.name,label,n,stored]);
   if(signal.dataset.tag!==tag){
     signal.dataset.tag=tag;signal.dataset.mode=kind||'gain';
     const pair=document.createElement('b'),hearts=document.createElement('span'),text=document.createElement('strong');
     pair.textContent=a.name+' × '+b.name;
     hearts.textContent='♥'.repeat(n);
     const rest=document.createElement('i');rest.textContent='♥'.repeat(5-n);
     hearts.append(rest);text.textContent=label;
     signal.replaceChildren(pair,hearts,text);
     if(stored){
       const link=document.createElement('button');
       link.dataset.do='viewPhoto';link.dataset.key=stored;
       link.textContent='已入柜 ›';link.setAttribute('aria-label','在收藏柜查看这张合影');
       signal.append(link)
     }
   }
   signal.hidden=false
 }
 function star(g,x,y,s,color){
   g.fillStyle=color;
   g.fillRect(x-s,y-s*.22,s*2,s*.44);g.fillRect(x-s*.22,y-s,s*.44,s*2)
 }
 function plane(g,w,h,from,to,age,reduced){
   const returning=age>=1.8;
   if(returning)[from,to]=[to,from];
   const u=reduced ? .52 : clamp((age%1.8-.16)/1.36);
   const dx=to.x-from.x,dy=to.y-from.y;
   const arc=Math.max(0,Math.min(h*.33,Math.min(from.y,to.y)-42,45+Math.abs(dx)*.16));
   const path=v=>[from.x+dx*v,from.y+dy*v-4*arc*v*(1-v)];
   const [x,y]=path(u);
   g.save();
   g.setLineDash([3,6]);g.strokeStyle=returning?'#ffabbf':'#fff3b6';g.lineWidth=2;
   g.beginPath();g.moveTo(from.x,from.y);
   for(let i=1;i<=28;i++)g.lineTo(...path(i*u/28));
   g.stroke();g.setLineDash([]);
   for(let i=0;i<6;i++){
     const v=u-.05*i;
     if(v<0)break;
     const [a,b]=path(v);
     star(g,a,b+7*sin(i*2),3-i*.35,'#ffe990')
   }
   g.translate(x,y);
   g.rotate(Math.atan2(dy-4*arc*(1-2*u),dx));
   const scale=Math.max(.76,Math.min(1.36,h/260));
   g.scale(scale,dx<0?-scale:scale);
   function fold(color,...p){
     g.beginPath();g.moveTo(p[0],p[1]);
     for(let j=2;j<p.length;j+=2)g.lineTo(p[j],p[j+1]);
     g.closePath();g.strokeStyle='#39284a';g.lineWidth=2;g.stroke();g.fillStyle=color;g.fill()
   }
   fold('#fff9da',22,0,-18,-14,-8,0,-15,13);
   fold(returning?'#ff99b1':'#6edcd4',22,0,-8,0,-15,13);
   fold('#fffaf0',22,0,-5,6,-1,14);
   g.restore()
 }
 function photo(w,h,shot,age,reduced,room,anchors){
   // Develop a tiny print with the actual two outfits, even when the
   // friends started on opposite sides of the terrace.
   // In split view prefer a clear wing of the deck to the busy pond.
   const left=Math.min(...Object.values(anchors).map(p=>p.x-(p.radius||24)));
   const wing=room==='garden'&&h<450&&left>110;
   const size=Math.min(1.45,Math.max(.5,(h-57)/225),w/500,wing?(left-9)/205:Infinity);
   const width=Math.ceil(235*size),height=Math.ceil(185*size),ratio=Math.min(2,devicePixelRatio||1);
   const cx=wing?left*.5:w*.5,cy=Math.min(h*.5+10,54+91*size);
   if(print.width!==Math.round(width*ratio)||print.height!==Math.round(height*ratio)){
     print.width=Math.round(width*ratio);print.height=Math.round(height*ratio);
     print.style.width=width+'px';print.style.height=height+'px'
   }
   print.style.left=Math.round(cx-width*.5)+'px';print.style.top=Math.round(cy-height*.5)+'px';
   const g=print.getContext('2d');
   g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,width,height);
   const u=reduced?1:clamp((age-.7)/.64);
   const fade=reduced?1:clamp((4.8-age)/.45);
   g.save();g.translate(width*.5,height*.5+(1-u)*6);
   g.scale(size,size);
   g.globalAlpha=fade;
   if(u<1){
     for(const x of [-1,1])for(const y of [-1,1]){
       g.save();g.scale(x,y);
       g.fillStyle='#fff6c8';g.fillRect(64,52,24,4);g.fillRect(84,32,4,24);g.restore()
     }
     if(age>.56){g.fillStyle='rgba(255,249,217,'+(.8*(1-u))+')';g.fillRect(-88,-54,176,108)}
   }
   if(!u||!shot){g.restore();return}
   g.globalAlpha=u*fade;
   g.rotate(-.055-(1-u)*.17);g.imageSmoothingEnabled=false;
   g.fillStyle='#160d3199';g.fillRect(-86,-66,180,149);
   Polaroids.paint(g,shot);
   for(let i=0;i<6;i++){
     const x=i%2?105:-105,y=i%3*50-57;
     star(g,x,y,reduced?5:5+3*sin(age*5+i),'#ffe683')
   }
   g.restore()
 }
 function draw(g,w,h,visitors,anchors,moment,gain,cute,reduced){
   if(!moment&&!gain){signal.hidden=print.hidden=true;return}
   const locate=id=>{
     const index=visitors.findIndex(v=>v.person.id===id),point=anchors['guest'+index];
     if(!point)return;
     return {...visitors[index].person,x:point.x,y:point.y-point.reach*.72}
   };
   const row=moment||gain.rows[0],a=locate(moment?row.host:row.x),b=locate(moment?row.guest:row.y);
   if(!a||!b){signal.hidden=print.hidden=true;return}
   print.hidden=moment?.kind!=='photo';
   const n=moment?AfterHours.points(a.id,b.id):row.points;
   const shot=moment?.shot;
   const stored=shot&&Polaroids.pictures().some(v=>v.id===shot.id);
   badge(a,b,n,moment?.kind,moment?.unlocked,stored?shot.id:'');
   if(gain){
     const u=reduced ? .4 : clamp(gain.age/2.5);
     g.save();g.globalAlpha=reduced?1:clamp((1-u)*4);
     g.fillStyle='#ffadc8';g.lineWidth=4;g.lineJoin='round';g.strokeStyle='#451e42';
     g.textAlign='center';g.font='bold '+(h<220?11:15)+'px -apple-system,sans-serif';
     for(const {y} of gain.rows){
       const point=locate(y);if(!point)continue;
       const top=Math.max(48,point.y-20-30*u);
       g.strokeText('♥ +1',point.x,top);g.fillText('♥ +1',point.x,top)
     }
     g.restore()
   }
   if(moment?.kind==='plane')plane(g,w,h,a,b,moment.age,reduced);
   if(moment?.kind==='photo')photo(w,h,shot,moment.age,reduced,moment.room,anchors)
 }
 return {title,draw}
})();
