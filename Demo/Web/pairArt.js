'use strict';
// Local coordinates of one 418 × 259 room. The two employees come from
// the same animation sheets and outfits as their on-duty counterparts.
window.PairArt=(()=>{
 const {sin,cos,round,PI}=Math;
 const pink='#ff99c1',mint='#82ffed',ink='#0b1229';
 const lines={
   chat:['下班一起去逛逛？','好呀，等我一下！'],
   cheer:['今天配合得真好！','击个掌！'],
   meal:['加个溏心蛋？','再来一份海苔！'],
   cafe:['蛋糕分你一半。','那咖啡我请！'],
   roof:['快看，有流星！','许个愿吧。'],
   games:['我守左边！','右边交给我！'],
   spa:['水温刚刚好。','明天还来吧！']
 };
 const partners={
   cat:['猜猜我带了什么？','猫最爱的毛线球！'],
   feed:['还是老地方？','鱼粮我都带好了！'],
   arcade:['又想到同一招了？','你掩护，我冲！'],
   ramen:['不用看菜单了吧？','两碗面，双份蛋！']
 };
 const favorites={
   cat:['要不要去看看猫？','好呀，带上毛线球！'],
   feed:['去庭院喂鱼吗？','等我拿上鱼粮！'],
   arcade:['一起打街机吗？','走，我来守左边！'],
   ramen:['今天也去吃面？','好呀，多加海苔！']
 };
 function tag(g,x,y,label,accent,light=false,size=13){
   g.save();g.textAlign='center';g.textBaseline='middle';
   g.font='bold '+size+'px -apple-system,"PingFang SC",sans-serif';
   const w=round(Math.min(154,g.measureText(label).width)+18),h=size+10;
   g.fillStyle=light?'#fff4de':ink+'eb';
   g.strokeStyle=light?'#573348':accent;g.lineWidth=1;
   g.beginPath();g.roundRect(x-w/2,y-h/2,w,h,light?7:6);g.fill();g.stroke();
   if(light){
     g.beginPath();g.moveTo(x-5,y+h/2-1);g.lineTo(x+5,y+h/2-1);g.lineTo(x,y+h/2+5);g.fill()
   }
   g.fillStyle=light?'#251938':accent;g.fillText(label,x,y+1,w-13);g.restore()
 }
 function heart(g,x,y,n){
   g.save();g.translate(x,round(y));g.scale(n,n);
   g.shadowBlur=11;g.shadowColor='#ff4e99';g.fillStyle='#ff4e87';
   g.beginPath();
   for(const [i,j] of [[0,4],[-5,-1],[-5,-3],[-4,-3],[-4,-4],[-1,-4],[0,-3],[1,-4],[4,-4],[4,-3],[5,-3],[5,-1]]){
     g.lineTo(i,j)
   }
   g.closePath();g.fill();g.shadowBlur=0;
   g.lineWidth=.65;g.strokeStyle='#ffeece';g.stroke();g.fillStyle='#fff9e5';g.fillRect(-3,-3,1.6,1);g.restore()
 }
 function sparkles(g,u){
   for(let i=0;i<32;i++){
     const f=(u*1.8+i*.03)%1;
     g.fillStyle=[pink,mint,'#ffe38b','#a9a1ff'][i%4];
     g.fillRect(round(209+sin(i*4)*f*183),round(145+f*65-484*f*(1-f)),round(3+cos(f*15)),5)
   }
 }
 function gamepad(g,x,y,i,t){
   g.save();g.translate(x,y+round(sin(t*8+i*4)*1.5));
   g.rotate(sin(t*6+i)*.13);
   g.fillStyle='#171037';g.strokeStyle=i?pink:mint;g.lineWidth=1.5;
   g.beginPath();g.roundRect(-17,-6,34,13,5);g.fill();g.stroke();
   g.fillStyle='#fff1b8';g.fillRect(-10,-3,2,7);g.fillRect(-13,-1,8,2);
   g.fillStyle=sin(t*12)>0?mint:pink;g.fillRect(5,0,3,3);g.fillRect(10,-3,3,3);
   g.fillStyle='#fcc7a1';g.fillRect(-19,1,6,6);g.fillRect(13,1,6,6);g.restore()
 }
 function seated(g,p,x,dir,t,cute){
   g.save();g.beginPath();g.rect(x-65,78,130,118);g.clip();
   drawCrew(g,x,211,100,p.style,'idle',t,dir,0,p.source,false,cute);
   g.restore();
   for(const side of [-1,1]){
     const xx=x+side*10+round(sin(t*3+side+x)*1.5);
     g.fillStyle='#251930';g.fillRect(xx-7,191,14,23);
     g.fillStyle='#fac8a0';g.fillRect(xx-5,196,10,17);
     g.fillStyle='#566384';g.fillRect(xx-6,193,12,5);
     g.fillStyle='#899cc5';g.fillRect(xx-6,196,12,2)
   }
 }
 function draw(g,t,v,cute,points){
   const {u,duo,kind:k}=v,spa=k==='spa',game=k==='games';
   const arrive=Math.max(0,1-8*Math.min(u,1-u));
   const walking=!spa&&arrive>0;
   const speaker=u<.44?0:1;
   let message=lines[k];
   if(k==='chat'){
     const chats=v.points>=5?partners:favorites;
     message=chats[duo[0].hobby]||message
   }
   g.save();
   for(let i=0;i<2;i++){
     const p=duo[i],dir=i?-1:1;
     const leap=k==='cheer'&&!walking?round(12*Math.max(0,sin(u*PI*7-i*.6))):0;
     const x=round(209-dir*(77+(spa?0:arrive*39))),y=217-leap;
     if(spa)seated(g,p,x,dir,t,cute);
     else {
       g.fillStyle='#07071e6b';g.beginPath();g.ellipse(x,217,31,6,0,0,PI*2);g.fill();
       const wave=k==='cheer'||(k==='chat'||k==='roof')&&i===speaker;
       drawCrew(g,x,y,104,p.style,walking?'walk':wave?'wait':'idle',t,dir,u*9,p.source,false,cute);
       if(!walking&&game)gamepad(g,x+dir*6,y-25,i,t);
       if(!walking&&k==='meal'){
         g.save();g.translate(x,y);g.scale(dir,1);drawSupper(g,u+i*.12,0,0);g.restore()
       }
     }
     if(!walking&&u>.12&&u<.88&&i===speaker){
       tag(g,x-dir*(game?48:15),game?97:85,message[i],ink,true,game?11:13)
     }
     if(!spa)tag(g,x,235,p.name,i?pink:mint,false,12)
   }
   if(spa){
     SocialTerrace.waterline(g,t);
     duo.forEach((p,i)=>tag(g,i?286:132,235,p.name,i?pink:mint,false,12))
   }
   if(k==='cheer'||points===5&&points>v.points)sparkles(g,u);
   if(u>.2&&u<.85){
     const y=(game?125:115)-10*sin((u-.2)*4.8);
     heart(g,209,y,2.4+.22*sin(t*6));
     if(points>v.points)tag(g,209,y+25,'+1',pink,false,12)
   }
   g.restore()
 }
 function vacant(g,empty=true){
   g.fillStyle='#101c34';g.fillRect(0,0,418,259);
   g.fillStyle='#283c5b';
   for(let i=9;i<418;i+=20)for(let j=9;j<259;j+=20)g.fillRect(i,j,2,2);
   g.strokeStyle='#617ba4';g.setLineDash([6,6]);g.strokeRect(12,12,394,235);g.setLineDash([]);
   if(empty)tag(g,209,130,'＋ 扩建新空间','#b2cff6',false,16)
 }
 function construction(g,f){
   const y=round(f*259);
   g.save();g.beginPath();g.rect(0,y,418,259-y);g.clip();vacant(g,false);g.restore();
   g.fillStyle=mint;g.shadowColor=mint;g.shadowBlur=12;g.fillRect(0,y,418,3);
   for(let i=0;i<30;i++)g.fillRect((i*97)%418,y-round(26*(i*f%1)),4,3);
   g.shadowBlur=0;tag(g,209,130,'施工中  '+Math.floor(f*100)+'%',mint,false,16)
 }
 function preview(g,name,cost){tag(g,209,231,'扩建预览 · '+name+'  '+cost+' 积分','#ffda8e')}
 return {draw,vacant,construction,preview,tag,heart,gamepad}
})();
