'use strict';
// Pure rendering. Use the current status vocabulary only. Never carry props
// over to the next action or change the motion controller's seat/pose.
window.WorkFlair=(()=>{
 function style(p,a){
   if(!a||p.state!=='working'||p.manager||p.unread)return '';
   const {kind,text}=a;
   if(kind==='test'||kind==='team')return kind;
   if(['操作失败','操作中断','终端异常','收尾中','整理回复'].includes(text))return '';
   if(kind==='search')return 'search';
   if(/音视频|镜头|轨道|时长|音效|查媒体|看脚本/.test(text))return 'film';
   if(/图片|图像|构图|^画|灯光|设计|布局/.test(text))return 'art';
   if(/代码|构建|版本|改动|提交|分支|样式|依赖/.test(text))return 'code';
   if(/文稿|对白|笔记/.test(text))return 'write';
   const focus=!p.parent&&p.taskFocus;
   if(focus&&['work','read','edit','terminal'].includes(kind)){
     const intent={cut:'film',draw:'art',research:'search',write:'write',fix:'code'}[focus.intent];
     if(typeof intent==='string')return intent
   }
   return kind==='terminal'?'code':kind==='read'?'search':kind==='edit'?'write':''
 }
 const looks={search:['notes','#ffd477'],write:['notes','#ffbc92'],code:['laptop','#6ff7ba'],
   art:['notes','#ff92cb'],film:['laptop','#afafff'],test:['think','#67dcff'],team:['think','#ffe582']};
 function pose(id,original,cute){
   return cute&&looks[id]&&['sit','laptop','notes','think'].includes(original)?looks[id][0]:original
 }
 function draw(g,x,y,h,id,t){
   if(!looks[id])return;
   const accent=looks[id][1],ink='#121630',white='#fff5d9',pink='#ff89ad',mint='#73f5cf';
   g.save();g.translate(x,y);g.scale(h/100,h/100);g.translate(42,-31);
   const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)};
   const dot=(x,y,s,c)=>{g.fillStyle=c;g.beginPath();g.arc(x,y,s,0,7);g.fill()};
   const f=Math.floor(t*3),u=Math.sin(t*2);
   r(-16,6,32,4,ink);r(-14,6,28,2,'#59517e');
   if(id==='search'||id==='write'){
     for(let i=0;i<3;i++){r(-14+i,-11-i*3,24,17,ink);r(-13+i,-10-i*3,22,15,i===2?white:accent)}
     for(let i=0;i<3;i++)r(-8,i*4-13,i===2?5+f%8:13,2,'#ac6c67');
     if(id==='search'){
       g.translate(4+u*5,-8+Math.cos(t*2)*2);g.rotate(-.65);
       r(-2,4,5,11,ink);r(-1,5,3,9,accent);dot(0,0,8,ink);dot(0,0,6,'#76d2ed');dot(-2,-2,2,white)
     }else{
       g.translate(1+f%8,-4);g.rotate(.55);r(-3,-17,6,18,ink);r(-2,-16,4,14,pink);r(-2,-13,4,10,accent)
     }
   }else{
     r(-17,-18,34,24,ink);r(-15,-16,30,20,'#263255');r(-14,-16,28,1,accent);
     if(id==='code'){
       for(let i=0;i<4;i++){
         const dx=-12+i%3*3,dy=-13+i*4;
         r(dx,dy,4,2,pink);r(dx+6,dy,i===3?2+f%10:11-i,2,mint)
       }
     }else if(id==='art'){
       r(-13,-14,26,16,'#ffdeae');dot(6,-10,3,pink);
       for(let i=-13;i<=12;i++)r(i,-2-Math.round(8*Math.abs(Math.cos(i*.16))),1,4+Math.round(8*Math.abs(Math.cos(i*.16))),'#8467c9');
       for(let i=0;i<3;i++)dot(-9+8*i,3,2,[pink,mint,white][i]);
       g.translate(7+4*u,-4);g.rotate(.6);r(-1,-17,3,17,ink);r(0,-16,2,13,white)
     }else if(id==='film'){
       for(let i=-13;i<13;i+=5)r(i,-13,3,2,accent);
       r(-13,-9,14,4,pink);r(2,-9,10,4,accent);r(-8,-4,18,4,mint);r(11*u,-14,2,16,white)
     }else if(id==='test'){
       for(let i=0;i<3;i++){
         dot(i*9-9,-7,4,ink);dot(i*9-9,-7,3,(f+i)%3===0?white:accent)
       }
       r(-12,0,24,1,accent)
     }else{
       for(let i=0;i<2;i++){
         const x=i?1:-13,y=(i?-10:-14)+u*(i?1:-1);
         r(x,y,12,9,i?mint:accent);r(x+(i?7:2),y+8,3,3,i?mint:accent);
         for(let j=0;j<3;j++)r(x+2+j*3,y+4,2,2,ink)
       }
     }
   }
   g.restore()
 }
 return {style,pose,draw}
})();
