'use strict';
// Small illustrated scenes share the office clock, characters and shop sprites.
window.WishArt=(()=>{
 const skies={garden:['#12545e','#63f1ca'],cat:['#633057','#ff98b9'],cafe:['#783e40','#ffc47a'],games:['#463481','#aa98ff'],spa:['#165679','#6edcff']};
 function draw(el,{k,prop,final,person,buddy},t,cute){
   const g=el.getContext('2d'),[sky,light]=skies[k]||skies.garden;
   g.save();g.setTransform(2,0,0,2,0,0);
   const rect=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)};
   const sprite=(name,x,y,s=1.5)=>Furniture.sprite(g,name,x,y,s,t);
   const wave=Math.sin(t*2.2),drift=Math.sin(t*1.65),phase=(t*.55)%1;
   const night=g.createLinearGradient(0,0,0,96);
   night.addColorStop(0,'#10152f');night.addColorStop(1,sky);rect(0,0,320,116,night);
   for(let i=0;i<19;i++){
     const x=i*17,y=68-i*i%31;
     rect(x,y,16,90-y,'#0e1b37');
     for(let j=0;j<4;j++)rect(x+3+7*(j%2),y+5+7*(j>>1),4,3,(i*j+i)%4?sky:light)
   }
   for(const x of [7,103,213,309])rect(x,0,4,90,'#0d1226');
   rect(0,80,320,36,'#1b1f3c');rect(0,79,320,2,light);
   for(let i=0;i<18;i++){
     const x=i*19-2,y=2+10*Math.abs(Math.sin(i*.52));
     rect(x,y,5,5,'#ffc578');rect(x+1,y,3,3,'#fff6bc')
   }
   const actor=(p,x,dir)=>{
     const bounce=final?Math.max(0,Math.sin(t*4+dir))*4:0;
     rect(x-21,99,42,4,'#080e20');drawCrew(g,x,101-bounce,81,p.style,'idle',t,dir,.5,p.source,false,cute)
   };
   actor(person,buddy?66:104,1);
   if(!buddy)sprite(prop,201,92+wave*2,2.6);
   else{
     actor(buddy,254,-1);
     if(k==='spa'){
       rect(0,89,320,27,'#22628a');
       for(let i=0;i<30;i++)rect(i*73%320+wave*3,93+i*11%22,9,2,i%3?sky:light);
       sprite('rock',120,103);sprite('duck',final?171+drift*32:142,101+wave*2,1.7)
     }else if(k==='garden'){
       sprite('wheel',119,95,2);sprite('books',193,104);
       if(final)for(let i=0;i<4;i++){
         const u=t?(phase+i/4)%1:1;
         rect(122+68*u,58+25*u-21*Math.sin(u*3.14)+3*Math.sin(u*19),6,4,'#fff1cd')
       }
       sprite('daisy',final?193:159,final?87:101,1.3)
     }else if(k==='cat'){
       sprite('books',188,103);
       const x=final?179:131+wave*6;
       rect(x,94,190-x,2,'#fb93b8');
       sprite('yarn',x,101,1.4);sprite('lucky',131,83+wave*2,1.7);
       if(final)sprite('paw',190,67+wave*3,1.1)
     }else if(k==='cafe'){
       rect(91,93,138,8,'#99605b');rect(91,93,138,2,'#ffcf90');
       sprite('cup',199,93,1.4);sprite('cake',final?120:161,93,1.8);
       if(final)sprite('heart',120,48+wave*3,1)
     }else{
       sprite('stick',120,103);sprite('stick',200,103);
       if(final){sprite('heart',122,55+wave*3,1);sprite('heart',198,55-wave*3,1);sprite('cupwin',160,93,1.6)}
       else sprite('heart',160,67+wave*4,2)
     }
   }
   if(final)for(let i=0;i<16;i++){
     const x=13+i*37%294,y=14+(i*47+t*25)%89;
     rect(x,y,3,4,['#ff89aa',light,'#ffe09a'][i%3])
   }
   g.restore()
 }
 return {draw}
})();
