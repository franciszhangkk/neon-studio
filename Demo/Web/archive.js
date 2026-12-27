'use strict';
// Keep the envelope independent of the character's exit animation. The start
// point is captured before motion.sync releases the desk, even in quick mode.
class ArchiveAnimation {
 constructor(canvas,reduced){
   this.canvas=canvas;
   this.c=canvas.getContext('2d');
   this.reduced=reduced;
   this.flights=[];
   this.pending=new Map()
 }
 sync(parcels,actors,reset){
   if(reset){
     this.pending.clear();this.flights=[];this.canvas.hidden=true
   }
   const sent=new Set();
   for(const p of parcels){
     if(!p.read||!this.pending.has(p.key)||sent.has(p.id))continue;
     sent.add(p.id);
     const a=actors.get(p.id);
     const start=a?.visible&&!a.inside?{x:a.x,y:a.y-62}:null;
     this.flights.push({start,time:0})
   }
   this.pending=new Map(parcels.filter(p=>!p.read).map(p=>[p.key,true]));
   this.canvas.hidden=!this.flights.length
 }
 draw(dt,map,scale,x0,y0,ratio){
   if(!this.flights.length)return;
   const c=this.c,canvas=this.canvas;
   const w=Math.round(innerWidth*ratio),h=Math.round(innerHeight*ratio);
   if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
   c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,innerWidth,innerHeight);
   const b=map.getBoundingClientRect();
   const project=(x,y)=>({x:b.x+x0+x*scale,y:b.y+y0+y*scale});
   const visible=p=>p&&p.x>b.left+14&&p.x<b.right-14&&p.y>b.top+14&&p.y<b.bottom-14;
   const center=selector=>{
     const r=document.querySelector(selector).getBoundingClientRect();
     return {x:r.left+r.width/2,y:r.top+r.height/2}
   };
   // At high zoom the physical mailbox may be out of frame. Use the
   // matching footer icon instead of moving the camera away from the player.
   const box=project(588,799),end=visible(box)?box:center('nav [data-icon=mail]');
   for(const f of this.flights){
     f.time+=dt;
     const p=f.start&&project(f.start.x,f.start.y);
     const start=visible(p)?p:center('#face');
     const t=this.reduced?1+f.time:f.time;
     if(t<1)this.fly(start,end,t);
     else this.arrive(end,Math.min(1,(t-1)/.38))
   }
   this.flights=this.flights.filter(f=>f.time<(this.reduced?.38:1.38));
   canvas.hidden=!this.flights.length
 }
 fly(start,end,t){
   const c=this.c;
   const point=u=>{
     const v=Math.max(0,Math.min(1,u)),a=v*v*(3-2*v);
     const lift=Math.min(110,Math.max(30,start.y-85));
     return [start.x+(end.x-start.x)*a+42*Math.sin(a*Math.PI),
       start.y+(end.y-start.y)*a-lift*4*a*(1-a)]
   };
   const u=(t-.12)/.88,[x,y]=point(u);
   c.save();
   for(let i=1;i<=9;i++){
     const age=i*.023;
     if(u<=age)break;
     const [tx,ty]=point(u-age),k=(10-i)/10;
     c.fillStyle=i%2?'#ffbd52':'#fff0aa';c.globalAlpha=.88*k;
     c.fillRect(tx-3*k,ty-3*k+(i%3-1)*4,6*k,6*k)
   }
   c.globalAlpha=1;
   c.translate(x,y);c.rotate((end.x<start.x?-1:1)*Math.sin(Math.max(0,u)*Math.PI)*.27);
   const size=Math.min(1,t/.12)*(.96+.14*Math.sin(Math.max(0,u)*Math.PI)-.54*Math.max(0,(u-.8)/.2));
   c.scale(size,size);
   const block=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
   c.shadowColor='#ffaf2a';c.shadowBlur=18;
   block(-20,-14,40,28,'#502135');c.shadowBlur=0;
   block(-18,-12,36,24,'#f39836');block(-16,-10,32,19,'#ffdc75');
   block(-16,-10,32,3,'#fffadd');
   for(let i=0;i<5;i++){
     for(const s of [-1,1]){
       const x=s<0?-16+i*3:13-i*3;
       block(x,6-i*2,3,2,'#ffa73c');
       block(x,-9+i*2,3,3,'#af5732');
       block(x,-10+i*2,3,2,'#fffbe0')
     }
   }
   block(-4,-1,8,6,'#ac283d');block(-3,-2,6,5,'#ff6475');block(-2,-1,2,2,'#ffcad2');
   c.restore()
 }
 arrive({x,y},u){
   const c=this.c;
   c.save();c.translate(x,y);c.globalAlpha=Math.min(1,(1-u)*2.5);
   c.shadowColor='#ffad26';c.shadowBlur=12;
   if(!this.reduced)for(let i=0;i<8;i++){
     const d=Math.PI*i/4,r=14+27*Math.sqrt(u),s=5-2*u;
     c.fillStyle=i%2?'#fff7ba':'#ffbc4b';c.fillRect(r*Math.cos(d)-s/2,r*Math.sin(d)-s/2,s,s)
   }
   c.fillStyle='#0b3641';c.fillRect(-11,-11,22,22);
   c.fillStyle='#69ffe1';c.shadowBlur=0;
   for(let i=0;i<3;i++)c.fillRect(-8+i*2,-1+i*2,4,4);
   for(let i=0;i<6;i++)c.fillRect(-4+i*2,3-i*2,4,4);
   c.restore()
 }
}
