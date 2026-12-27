// The upper panorama belongs to StudioGallery. Only the service deck is static.
function serviceDeck(){
 const c=document.createElement('canvas'),w=1672,h=380;
 c.width=w;c.height=h;
 const g=c.getContext('2d');
 let seed=6947;
 const rnd=n=>Math.floor((seed=Math.imul(1664525,seed)+1013904223>>>0)*n/4294967296);
 const r=(x,y,a,b,color)=>{g.fillStyle=color;g.fillRect(x,y,a,b)};
 const gradient=(a,b,...colors)=>{
   const gr=g.createLinearGradient(0,a,0,b);
   colors.forEach((v,i)=>gr.addColorStop(i/(colors.length-1),v));return gr
 };
 const neon=['#1cdbff','#4d9dfa','#776cff','#e161ed','#e790ae'];
 r(0,0,w,h,gradient(0,h,'#070e1a','#111a32','#090f1c'));
 for(let x=0;x<w;x+=209){
   const col=neon[rnd(3)];
   r(x,12,209,18,'#17233a');r(x,30,208,3,'#293959');
   r(x+4,39,200,65,'#060d1b');
   for(let j=0;j<9;j++){
     r(x+14+j*15,47,10,43,'#111f34');
     r(x+14+j*15,47,2,38,'#182b44')
   }
   r(x+160,46,36,47,'#18253b');
   for(let j=0;j<4;j++)r(x+167+j*6,57,3,8,j===2?col:'#0a1022');
   r(x+3,111,196,6,'#202e47');
   r(x+36,135,124,9,'#050b19');r(x+38,135,118,2,'#253658');
   r(x+168,135,15,2,'#3a466e');
   for(let j=0;j<3;j++){
     g.lineWidth=5-j;g.strokeStyle=j===2?'#173153':'#030916';g.beginPath();
     g.moveTo(x-12,128+j*4);g.quadraticCurveTo(x+114,240+rnd(138),x+209,135);g.stroke()
   }
   g.shadowBlur=19;g.shadowColor=col;r(x+16,21,73,4,col+'9d');g.shadowBlur=0
 }
 r(0,0,w,10,'#030a19');r(0,9,w,3,'#30466a');
 r(0,0,w,h,gradient(0,h,'#080f2100','#090f1c99','#090f1c'))
 return c
}
function drawCityMargins(ctx,width,height,y0,scale){
 if(y0<1)return;
 const lower=drawCityMargins.deck??=serviceDeck();
 const k=Math.max(scale,width/(2*lower.width),y0/lower.height);
 const w=lower.width*k,h=lower.height*k;
 ctx.save();
 ctx.imageSmoothingEnabled=true;
 for(let x=0;x<width;x+=w){
   ctx.drawImage(lower,x,height-y0-1,w+1,h+1)
 }
 ctx.restore()
}
