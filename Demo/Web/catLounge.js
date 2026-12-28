// Cat lounge below the koi pond. The opening at x=160 is also the path to the water.
window.CatLounge = (() => {
  'use strict';
  const ink='#110f27',tau=Math.PI*2;
  const round=Math.round, sin=Math.sin;
  function tools(c) {
    const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
    function fade(x,y,u,v,...colors){
      const g=c.createLinearGradient(x,y,u,v);
      colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g
    }
    const down=(y,h,...colors)=>fade(0,y,0,y+h,...colors);
    const across=(x,w,...colors)=>fade(x,0,x+w,0,...colors);
    function glow(x,y,w,h,col){
      c.save();c.translate(x,y);c.scale(w,h);
      const g=c.createRadialGradient(0,0,0,0,0,1);
      g.addColorStop(0,col);g.addColorStop(1,col.slice(0,7)+'00');
      rect(-1,-1,2,2,g);c.restore()
    }
    function oval(x,y,w,h,color,stroke=0){
      c.beginPath();c.ellipse(x,y,w,h,0,0,tau);
      if(stroke){c.strokeStyle=color;c.lineWidth=stroke;c.stroke()}
      else{c.fillStyle=color;c.fill()}
    }
    function box(x,y,w,h,b,col){
      rect(x+b,y,w-2*b,h,col);rect(x,y+b,b,h-2*b,col);rect(x+w-b,y+b,b,h-2*b,col);
      for(let i=1;i<b;i++){rect(x+i,y+b-i,1,h-2*b+2*i,col);rect(x+w-i-1,y+b-i,1,h-2*b+2*i,col)}
    }
    function line(col,w,...points){
      c.strokeStyle=col;c.lineWidth=w;c.beginPath();c.moveTo(points[0],points[1]);
      for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
      c.stroke()
    }
    return {rect,down,across,glow,oval,box,line}
  }

  function backdrop(level,part){
    const art=document.createElement('canvas');art.width=418;art.height=287;
    const c=art.getContext('2d'),{rect:r,down,across,glow,oval,box,line}=tools(c);
    let seed=192;
    const rand=n=>Math.floor((seed=(Math.imul(seed,1664525)+1013904223)>>>0)*n/4294967296);
    if(!part||part==='window'){
    // Blue-stained oak planks, with reflections from both jambs.
    r(0,0,418,287,down(0,287,'#182233','#202844','#47415c','#31314e','#242d46'));
    for(let i=0;i<22;i++){
      const y=i*14;
      for(let x=-rand(62);x<418;x+=76){
        r(x,y,76,14,rand(2)?'#11162b25':'#cca3ba0a');
        r(x,y,76,1,'#0d133070');r(x,y,1,14,'#0d133078');
        r(x+2,y+1,74,1,'#cce9ff19');
        for(let j=0;j<12;j++)r(x+rand(62),y+2+rand(12),5+rand(15),1,rand(2)?'#d5b0ce0f':'#17162d1e')
      }
    }
    glow(157,6,87,113,'#3099cd65');glow(255,99,136,120,'#494dffc7');
    for(const [x,w] of [[0,117],[202,216]]){
      r(x,0,w,107,ink);r(x+3,3,w-6,99,down(0,98,'#272540','#665064','#322c4d'));
      for(let k=x+8;k<x+w-4;k+=8){
        r(k,8,3,90,'#110f275e');r(k+3,8,1,90,'#f8ce963a')
      }
      r(x+3,4,w-6,3,'#10162e');r(x+3,7,w-6,1,'#958797');
      r(x+3,97,w-6,3,'#b37367');r(x+3,100,w-6,4,'#4a2c39');
      for(const u of [x+2,x+w-12]){
        r(u,1,10,106,across(u,10,'#0a1023','#51587a','#35324c','#090d22'));
        for(const y of [9,87])r(u,y,10,6,down(y,6,'#8492ae','#333253','#0c1128'));
        glow(u+5,53,18,69,'#ff913858');r(u+4,19,2,64,'#ff9717');r(u+4,21,1,60,'#fff3c4');
        glow(u+5,117,13,58,'#ff944680')
      }
    }
    // The room and the neon sign are cached, the view through the glass is live.
    box(215,12,179,80,5,ink);box(217,14,175,76,4,'#70658a');
    c.clearRect(220,16,169,71);
    r(220,16,169,71,down(16,71,'#140c331c','#57367108','#170e302e'));
    for(const x of [233,301,347]){r(x,16,5,71,ink);r(x+1,16,1,71,'#5a6995')}
    r(219,87,171,3,'#438cb5');r(221,87,166,1,'#96ddff');
    if((level&4)){
     // Neon cat in the window.
     const neon=(...v)=>{line('#ff541e',4,...v);line('#fff6bc',1.8,...v)};
     glow(266,54,56,48,'#f8457185');c.save();c.shadowBlur=7;c.shadowColor='#ff3c23';c.lineJoin='round';c.lineCap='round';
     neon(246,52,246,32,258,41,273,41,285,32,285,52,288,59,286,65,278,71,267,73,255,72,246,67,243,60,246,52);
     neon(251,56,254,53,257,56);neon(274,56,277,53,280,56);
     neon(261,61,263,63,266,60,269,63,271,61);
     for(const x of [237,286]){neon(x,57,x+8,57);neon(x,63,x+8,62)}
     for(const [x,y] of [[315,43],[325,32],[312,62]]){line('#f6aaff',2,x-4,y,x+4,y);line('#fff',2,x,y-5,x,y+5)}
     c.restore();
    }
    }
    if(part==='window')return art;
    if((!part||part==='sofa')&&(level&1)){
     // Bookcase and sofa, with two cushions and a folded throw.
     for(const y of [46,76]){
       for(let x=20;x<91;){
         const w=4+rand(5),h=11+rand(11);
         r(x,y-h,w,h,['#ae5046','#915084','#c59455','#55749b','#537780'][rand(5)]);
         r(x+1,y-h,1,h,'#fff4c043');r(x+1,y-5,w-2,2,'#ffe19e');x+=w+1
       }
       r(16,y,85,7,down(y,7,'#ffd280','#7a4331','#201729'));r(19,y+7,77,1,'#fea851');
       glow(50,y+7,66,19,'#ff995e68')
     }
     glow(63,122,76,87,'#ff85346e');oval(62,152,60,11,'#101228ae');
    }
    const fabric=(x,y,w,h,a,b,d)=>{
      box(x,y,w,h,5,ink);box(x+2,y+2,w-4,h-4,4,down(y+2,h-4,a,b,d));
      r(x+6,y+3,w-12,1,'#ffeccc8c');r(x+5,y+5,1,h-10,'#ffb29a44')
    };
    if((!part||part==='sofa')&&(level&1)){
     for(const x of [24,97]){r(x,144,7,14,ink);r(x+1,146,3,11,'#b77951')}
     for(const x of [20,61])fabric(x,83,44,45,'#ffb17c','#c66562','#78384f');
     fabric(18,113,87,39,'#ff9770','#b55052','#5b2b42');
     for(const x of [25,62])fabric(x,117,39,21,'#ffbf84','#e38464','#9e4454');
     for(const x of [13,98])fabric(x,106,17,44,'#ffbc89','#dc6b5a','#742f4c');
     for(const x of [31,72]){
       c.save();c.translate(x,103);c.rotate(x===31?-.22:.22);
       fabric(0,0,23,22,'#98ead2','#46a298','#245462');line('#ffeebb99',2,6,10,11,6,16,10,11,14,6,10);c.restore()
     }
    }
    if(!part||part==='rug'){
    // Thick braided oval carpet. A thin brass inlay catches the light.
    oval(224,210,151,64,'#0a0e208c');
    oval(224,206,151,64,down(143,124,'#563156','#9e5165','#442444'));
    for(const [w,h,col,l] of [[150,63,'#db9263',2],[146,60,'#efb585',1],[133,51,'#e68a6a',1],[130,49,'#e7957050',2]])oval(224,206,w,h,col,l);
    for(let i=0;i<80;i++){
      const a=i*tau/80,x=224+140*Math.cos(a),y=206+55*sin(a);
      line(i%4?'#edab776c':'#ffd38ac4',1,x-4,y,x,y-3,x+4,y,x,y+3,x-4,y)
    }
    for(let i=0;i<1600;i++){
      const a=rand(360)*tau/360,k=Math.sqrt(rand(99)/100);
      r(round(224+127*k*Math.cos(a)),round(206+47*k*sin(a)),1+rand(3),1,rand(2)?'#f9c39616':'#331f4e17')
    }
    glow(241,198,132,65,'#ee805839');
    }
    if((!part||part==='tree')&&(level&2)){
     // Sisal cat tree, a round den and a dangling ball.
     oval(357,157,55,9,'#0c10279f');
     const plank=(x,y,w)=>fabric(x,y,w,14,'#ffe39d','#c97945','#783f38');
     plank(314,144,91);
     for(const [x,y,h] of [[331,77,70],[370,37,109]]){
       r(x,y,14,h,across(x,14,'#6a3c3a','#e39654','#ffcd85','#a9563e','#693439'));
       for(let j=y;j<y+h;j+=4)r(x,j,14,1,'#5e3438a8')
     }
     plank(349,30,54);plank(309,72,47);
     fabric(343,96,57,52,'#ffde91','#c58150','#82413c');
     oval(372,122,17,18,'#ffe9a1');oval(372,121,16,17,down(104,34,'#301429','#1b1127','#744650'));
     oval(372,132,11,4,'#ce7381');r(317,85,2,28,'#fee4a4');
     oval(318,115,6,6,'#511e35');oval(318,114,5,5,'#eb6b67');r(316,111,3,2,'#fff5c5');
    }
    if(part&&part!=='basket')return art;
    // Padded basket.
    oval(61,227,46,15,'#090f2185');
    for(const [y,w,h,col] of [[216,43,21,ink],[215,41,20,'#285167'],[209,42,19,ink],[209,40,17,'#58c4ba'],[208,38,16,'#28667b'],[211,33,12,'#eee3bb'],[211,26,8,'#cb9878']])oval(61,y,w,h,col);
    for(let x=31;x<95;x+=9)r(x,226-round((x-61)**2/170),2,6,'#ace3cf85');
    if(part)return art;
    // Floor lanterns, warm reflections and a fern in a ceramic pot.
    function lantern(x,y){
      glow(x,y,43,69,'#ff842394');oval(x,y+4,17,5,'#0e1426c4');
      box(x-11,y-43,22,45,3,ink);r(x-8,y-40,16,34,down(y-40,34,'#ff8938','#fffacf','#ff9e26'));
      r(x-5,y-36,10,24,'#fffde1');r(x-9,y-43,18,2,'#ffc377');r(x-8,y-3,16,1,'#f7b477');
      glow(x,y-26,29,43,'#ffa83384');glow(x,y+10,14,29,'#ffd16773')
    }
    if((level&4)){lantern(30,187);lantern(383,191)}
    if(!(level&1))return art;
    oval(378,247,27,6,'#0d1327a5');box(362,220,32,28,4,ink);
    box(364,222,28,24,2,across(364,28,'#483348','#a45f51','#de8c69','#804053','#36243d'));
    r(360,219,36,5,'#30172b');r(361,219,34,2,'#ffc388');
    for(let i=0;i<22;i++){
      const x=351+rand(54),y=184+rand(33);
      const middle=round((x+378)/2),high=Math.min(y,205)-rand(8);
      line('#173442',3,378,220,middle,high,x,y);
      for(let j=0;j<=10;j++){
        const p=j/10,a=round(middle+(x-middle)*p),b=round(high+(y-high)*p-4*sin(p*3.14));
        const w=round(3*sin(p*3.14));
        r(a,b-w,2,2*w+2,'#19484c');r(a,b-w,2,w+1,i%3?'#559658':'#3f9981');
        r(a,b-w,2,1,i%3?'#ccd977':'#9ee5ab')
      }
    }
    return art
  }

  const clamp=x=>Math.max(0,Math.min(x,1));
  function ease(x){const u=clamp(x);return u*u*(3-2*u)}
  const between=(u,a,b,d,e)=>ease((u-a)/(b-a))*ease((e-u)/(e-d));
  // Everything is a function of time, including the idle track. Blending back
  // into that moving track prevents a snap when the visitor leaves.
  function pose(t,action){
    const u=action?.kind==='cat'?clamp(action.u):0;
    const clock=t%24, away=between(clock,3,7,16,20);
    const visit=between(u,0,.25,.8,1);
    const jump=(start,end)=>{
      const p=clamp((u-start)/(end-start));return 4*p*(1-p)
    };
    const hop=jump(.30,.47)+jump(.55,.75);
    const swipe=between(u,.24,.30,.45,.52)+between(u,.52,.55,.76,.82);
    const sleep=between(clock,8,9,14,15)*(1-visit);
    const walking=between(clock,2.7,3.6,6.4,7.3)+between(clock,15.7,16.6,19.4,20.3);
    const stride=walking*(1-visit)+between(u,.01,.08,.17,.25)+between(u,.8,.86,.93,.99);
    const right=between(clock,2.7,3.2,14.6,15.8)*(1-visit);
    const x=(238+71*away)*(1-visit)+249*visit-10*hop;
    const y=(231-20*away)*(1-visit)+233*visit;
    return {x:round(x),y:round(y),u,hop,swipe,sleep,stride,right}
  }
  // Keep the markings on the cat itself, including a held or nuzzling pose.
  // Order: outline, coat, stripe, light, bib, bib shadow, collar, iris.
  const coats={
    orange:['#281026','#ff9637','#c85a25','#ffce67','#fff7de','#e8b591','#ff3a4d','#61dec5'],
    tux:['#0c1020','#24253a','#191b2f','#535474','#fffdfa','#c5c8df','#39e1eb','#ffca61'],
    cream:['#482434','#ffe4a6','#d39456','#fff3c9','#fff8e6','#f4c996','#ff6eaa','#6ec8ff'],
    smoke:['#14132b','#68678a','#434162','#9a9ab9','#b7bedb','#868baf','#93f8d1','#f9c256'],
    calico:['#22182e','#fff4d8','#b76c3a','#fffdf4','#fff9f4','#e2c8b6','#ff5f49','#9de778'],
    snowball:['#2a2550','#fafaff','#bbbfe0','#ffffff','#ffffff','#d0d9fe','#836efb','#58bfff'],
    tabby:['#251324','#af7651','#623834','#e8b275','#ffdea6','#c49468','#94ea42','#ffcf74'],
    lihua:['#211a23','#987656','#40302c','#c9a46d','#f6dbad','#c99b69','#f15346','#bafb64'],
    maine:['#171a30','#8b97aa','#4a536b','#c1cbda','#e4ecf5','#a6b5ca','#3cd6e5','#ffd269'],
    cindy:['#100f18','#222129','#18171e','#35333f','#25242c','#191821','#ed1647','#fffef6']
  };
  function kitten(c,t,{x,y,sleep,hop,swipe,right,stride,tux=false,coat=tux?'tux':'orange',
    lift=48*hop,bat=0,crouch=0,snuggle=0,shelf=0,tilt=0,pixels=null}){
    let {rect:r,oval}=tools(c);
    // Desktop art can rotate twice (body and head). Composite finished
    // layers so antialiasing never exposes seams between adjacent rows.
    function layer(buffer){
      if(!buffer)return;
      const target=c,rect=r;
      c=buffer;r=tools(c).rect;
      const {width,height}=c.canvas;
      c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,width,height);
      c.imageSmoothingEnabled=false;
      c.setTransform(4,0,0,4,width/2,height*3/4);
      return ()=>{
        target.drawImage(c.canvas,-width/8,-height*3/16,width/4,height/4);
        c=target;r=rect
      }
    }
    const [edge,orange,dark,light,cream,shade,collar,eye]=coats[coat]||coats.orange;
    tux=coat==='tux';
    const maine=coat==='maine',lihua=coat==='lihua',cindy=coat==='cindy';
    const patched=coat==='calico',plain=coat==='snowball'||coat==='smoke'||maine||cindy;
    // Pixel ellipses in two-pixel units.
    function disk(x,y,a,b,col){
      x=round(x);y=round(y);
      if(pixels?.fine){
        // Two steps per original pixel, centred on the same silhouette.
        for(let j=-2*b-1;j<=2*b;j++){
          const dy=(j+.5)/(2*b+1);
          const w=round((2*a+1)*Math.sqrt(1-dy*dy));
          r(x+.5-w/2,y+.5+j/2,w,.5,col)
        }
        return
      }
      for(let j=-b;j<=b;j++){
        const w=round(a*Math.sqrt(1-(j/(b+.28))**2));
        r(x-w,y+j,w*2+1,1,col)
      }
    }
    function paw(x,y){
      disk(x,y,3,2,edge);disk(x,y,2,1,shade);r(x-2,y-1,4,1,cream);r(x-1,y,3,1,cream)
    }
    oval(x+4,y,37-hop*11-shelf*11,7-shelf*4,'#170e2595');
    oval(x+2,y,27-hop*10-shelf*8,4-shelf*2,'#1f0f2870');
    c.save();c.translate(x,y-round(lift));c.rotate(tilt);c.scale(2,2);
    const bodyDone=layer(pixels?.body);
    const step=Math.sin(t*11),sway=round(1.5*stride*Math.abs(step));
    const side=2*right-1;
    const bodyX=round(-5*side),bodyY=-10+round(3*sleep+2*crouch)-sway;
    const headX=round(6*side),headY=-19+round(8*sleep+4*crouch)-sway-round(.55*sin(t*2)) -round(2*swipe);
    // Curled, striped tail with a pale tip. It uncurls on the floor at rest.
    const tail=[];
    for(let j=0;j<22;j++){
      const a=j/21;
      if(cindy){
        // Curl the tip back toward the paws, lifting the loop on each stride.
        const angle=a*3.65;
        const dx=11+7*sin(angle)+a*sin(t*2);
        const dy=7-7*Math.cos(angle)-a*(sleep*3+stride*2);
        tail.push([round(bodyX-side*dx),round(bodyY+dy)]);
        continue
      }
      const px=bodyX-side*(8+10*sin(a*2.1)+3*sin(t*2)*a*a);
      const py=bodyY-(1-sleep)*(15*a-3*sin(a*tau)+2*sin(t*2.6)*a)+sleep*4*a;
      tail.push([round(px),round(py)])
    }
    // A tapered plume follows the same curve as the short-haired tails.
    const radius=i=>maine?(i>18?3:i>13?4:5):2;
    tail.forEach(([x,y],i)=>{const a=radius(i)+1;disk(x,y,a,a,edge)});
    tail.forEach(([x,y],i)=>{
      if(cindy){
        disk(x,y,2,2,orange);
        return
      }
      if(maine){
        const a=radius(i);
        disk(x,y,a,a,dark);disk(x,y-1,a-1,a-1,orange);
        r(x-2,y-a,4,1,light);
        if(i%5===0)r(x-2*side-1,y-a+1,2,2,light);
        return
      }
      if(lihua){
        disk(x,y,2,2,i>17||i%6<3?dark:orange);
        if(i<18&&i%6>=3)r(x-1,y-2,2,1,light);
        return
      }
      disk(x,y,2,2,i>17?cream:patched?i>9?'#353047':'#f88b2c':i%7<3?dark:orange);
      r(x-1,y-2,2,1,i>17?cream:patched&&i>9?'#514861':light)
    });
    // Legs pass behind the shoulder. Opposite paws lead on alternating steps.
    const foot=round(2*step*stride);
    for(const i of [-1,1]){
      const x=i*8+foot*i,y=-2-round(Math.max(0,i*step)*stride*3)-round(hop*3);
      r(x-3,y-7,7,7,edge);r(x-2,y-6,5,5,dark);paw(x,y)
    }
    disk(bodyX,bodyY,13,9,edge);disk(bodyX,bodyY,12,8,dark);
    disk(bodyX,bodyY-1,12,7,orange);disk(bodyX,bodyY-3,10,5,light);
    if(tux){
      disk(bodyX,bodyY-1,11,6,cream);disk(bodyX-4,bodyY-3,6,5,orange);
      disk(bodyX-7,bodyY,3,3,dark);disk(bodyX+4,bodyY-5,3,2,dark)
    }else if(patched){
      disk(bodyX-4,bodyY-2,6,6,'#f69342');disk(bodyX+4,bodyY-3,5,4,'#383552');
      disk(bodyX-8,bodyY-1,3,3,'#383552')
    }else if(lihua){
      for(const d of [-8,-3,2,7]){
        const x=bodyX+d*side,y=bodyY-7+(Math.abs(d)>5?2:0);
        r(x-1,y,3,3,dark);r(x-side-1,y+3,2,3,dark);r(x-side*2,y+6,1,2,dark)
      }
    }else if(!plain)for(const d of [-5,0,5]){
      const x=bodyX+d;
      r(x-1,bodyY-7,3,4,dark);r(x,bodyY-3,1,2,dark)
    }
    disk(headX,bodyY+1,8,7,edge);disk(headX,bodyY+1,7,6,shade);
    disk(headX,bodyY,7,6,cream);
    if(maine){
      disk(headX,bodyY-1,10,8,edge);disk(headX,bodyY-1,9,7,shade);
      for(const s of [-1,1]){
        r(headX+s*6-1,bodyY,3,4,light);
        r(headX+s*4-1,bodyY,3,5,cream)
      }
      disk(headX,bodyY,5,5,cream);r(headX-1,bodyY+5,3,2,light)
    }
    if(bat<.05||side<0)paw(headX+4-foot,-2-round(hop*4));
    if(swipe<.05&&(bat<.05||side>=0))paw(headX-4+foot,-2-round(hop*4));
    c.save();c.translate(headX,headY);c.rotate(snuggle*side*.13);
    const headDone=layer(pixels?.head);
    const blink=sleep>.43||t%4.3>4.12||t%7.6>7.45;
    if(cindy){
      for(const sign of [-1,1]){
        c.save();c.scale(sign,1);
        for(let j=0;j<12;j++){
          const left=9-Math.floor(j*.7),right=10+Math.floor(j*.25);
          r(left,-16+j,right-left+1,1,edge);
          if(j>0)r(left+1,-16+j,right-left-1,1,orange);
          if(j>=4)r(left+2,-16+j,right-left-3,1,'#60404f')
        }
        c.restore()
      }
      disk(0,0,13,10,edge);disk(0,0,12,9,orange);
      const up=round(swipe*2);
      for(const sign of [-1,1]){
        const k=sign*6;
        if(snuggle>.6||blink){
          const bend=snuggle>.6?1:-1;
          r(k-3,0,7,1,eye);r(k-3,bend,1,1,eye);r(k+3,bend,1,1,eye)
        }else{
          disk(k,-up,4,4,eye);disk(k+round(side*.7),-up,1,2,edge);
          if(pixels?.fine)r(k+side-.5,-1-up,1,1,'#ffffff')
        }
      }
      r(-1,4-up,3,1,eye);r(0,5-up,1,1,eye);
      if(sleep<.55){
        r(-6,9,13,1,collar);r(-4,10,9,1,collar);
        disk(0,13,2,2,edge);disk(0,13,2,1,'#9799aa');
        disk(0,12,1,1,'#e6e7ef');r(-1,12,1,1,'#ffffff');r(0,14,1,1,edge);
          if(pixels?.fine){r(-1.5,13.5,4,.5,'#77798b');r(0,13,1,1,edge)}
      }
    }else{
      for(const s of [-1,1]){
        c.save();c.scale(s,1);
        if(maine){
          r(12,-17,1,2,edge);r(11,-15,3,9,edge);r(9,-13,4,6,edge);
          r(12,-14,1,7,light);r(10,-12,2,6,orange)
        }
        for(let j=0;j<11;j++){
          const left=10-Math.floor(j*.9);
          r(left,-13+j,13-left,1,edge);
          if(j>0)r(left+1,-13+j,11-left,1,patched?(s<0?'#f69342':'#383552'):light);
          if(j>2)r(left+2,-13+j,9-left,1,'#fb9178');
          if(j>4)r(left+2,-13+j,8-left,1,'#dc545b')
        }
        c.restore()
      }
      disk(0,0,13,10,edge);disk(0,0,12,9,dark);disk(0,-1,12,8,orange);
      disk(0,-3,10,6,light);disk(0,-2,10,6,orange);
      if(maine){
        // Layered cheek tufts move with the head when the cat leans in.
        for(const s of [-1,1]){
          c.save();c.scale(s,1);
          r(11,-3,4,8,edge);r(12,1,5,2,edge);r(8,4,6,4,edge);r(10,6,5,2,edge);
          r(10,-3,3,8,orange);r(12,-1,2,4,orange);r(13,1,3,1,light);
          r(9,3,4,4,light);r(11,5,3,2,shade);r(9,6,2,3,cream);
          r(3,-8,2,3,dark);r(3,-5,1,1,dark);r(7,-5,3,1,light);
          c.restore()
        }
        r(-1,-9,3,3,light);r(0,-6,1,3,light)
      }else if(lihua){
        for(const s of [-1,1]){
          c.save();c.scale(s,1);
          r(4,-8,2,5,dark);r(3,-8,1,2,dark);r(2,-7,1,2,dark);r(0,-6,2,2,dark);
          r(7,-6,3,2,dark);r(6,-4,2,1,dark);
          r(9,-3,3,2,dark);r(8,-2,2,2,dark);r(10,0,3,2,dark);
          c.restore()
        }
      }else if(tux){
        // An asymmetric cap, a white right cheek and one dark eye patch.
        disk(5,-1,7,6,cream);disk(0,-5,4,3,orange);
        r(-8,-7,6,1,light);r(-10,-5,3,1,light)
      }else if(patched){
        disk(-6,-3,5,5,'#f69342');disk(6,-4,4,4,'#383552');disk(-1,-7,3,1,'#ffa95c')
      }else if(!plain)for(const a of [-4,0,4]){
        const start=a?-8:-9;
        r(a-1,start,3,3,dark);r(a,start+3,1,a?1:2,dark)
      }
      for(const i of [-1,1]){
        if(!tux&&!plain&&!patched&&!lihua){r(i*11-1,-3,3,1,dark);r(i*11-1,0,3,1,dark)}
        disk(i*6,4,5,4,shade);disk(i*6,3,5,4,cream)
      }
      disk(0,6,7,3,shade);disk(0,5,7,3,cream);
      if(lihua){disk(0,4,4,3,cream);r(-1,0,3,2,light)}
      else{disk(0,2,3,5,cream);r(-1,-4,3,3,cream);r(0,-5,1,1,cream)}
      const look=round(side*.84),up=round(swipe*2);
      for(const sign of [-1,1]){
        const k=sign*6+look;
        if(snuggle>.6){
          const smile=tux&&sign<0?cream:edge;
          r(k-2,0,5,1,smile);r(k-2,1,1,1,smile);r(k+2,1,1,1,smile)
        }else if(blink){
          if(tux&&sign<0)r(k-2,2,5,1,light);
          r(k-2,1,5,1,edge);r(k-2,0,1,1,edge);r(k+2,0,1,1,edge)
        }else{
          if(tux&&sign<0)disk(k,0,3,3,light);
          disk(k,0-up,2,3,edge);r(k-1,1-up,3,2,'#21645e');r(k-1,2-up,3,1,coat==='snowball'&&sign>0?'#ffc155':eye);
          r(k-1,-1-up,3,3,'#1b152a');r(k-1,-2-up,2,2,'#ffffff');r(k+1,1-up,1,1,'#fff8dd')
        }
        r(sign*8-1,4,3,1,'#ff9385');r(sign*8-2,3,4,1,'#ffbfaa');
        for(const i of [0,1]){
          r(sign*12-1,3+i*2,3,1,edge);r(sign*14-1,2+i*4,3,1,edge)
        }
      }
      r(look-1,2-up,3,1,'#a94446');r(look,3-up,1,2,edge);
      r(look-2,5-up,2,1,edge);r(look+1,5-up,2,1,edge);
      r(look-3,4-up,1,1,edge);r(look+3,4-up,1,1,edge);
      if(sleep<.55){
        r(-6,10,13,2,edge);r(-5,10,11,1,collar);
        disk(0,12,2,2,edge);disk(0,12,1,1,'#ffbe29');r(-1,11,1,1,'#fff7a9')
      }
    }
    headDone?.();c.restore();
    if(bat>.02){
      const dir=side>0?1:-1,n=round(bat*10);
      for(const col of [edge,cream]){
        const a=col===edge?3:2;
        for(let j=0;j<=n;j++)disk(headX+dir*(4+j),-3-j*.4,a,a,col)
      }
      paw(headX+dir*(5+n),-3-round(4*bat))
    }
    if(swipe>.02){
      const reach=round(18*swipe);
      for(const col of [edge,cream]){
        const radius=col===edge?3:2;
        for(let j=0;j<=reach;j++)disk(headX-4-14*j/18,-4-j*1.06,radius,radius,col)
      }
      const px=headX-4-round(14*swipe),py=-4-round(19*swipe);
      disk(px,py,4,4,edge);disk(px,py,3,3,cream);r(px-1,py,3,2,'#fa947f');
      for(const d of [-2,0,2])r(px+d,py-2,1,1,'#fa947f')
    }
    bodyDone?.();c.restore()
  }
  function play(c,t,p,handle){
    const {x,y,u,hop,swipe,sleep}=p,{rect:r,glow,line}=tools(c);
    if(sleep>.3){
      c.save();c.globalAlpha=clamp((sleep-.3)*1.5);
      for(let n=0;n<2;n++){
        const k=1+n,a=x-25-10*n,b=round(y-51-11*n-3*sin(t*2));
        r(a,b,4*k,k,'#fffbea');r(a,b+3*k,4*k,k,'#fffbea');
        for(let j=1;j<3;j++)r(a+j*k,b+(3-j)*k,k,k,'#fffbea')
      }
      c.restore()
    }
    if(u<=0||u>=1)return;
    c.save();c.globalAlpha=between(u,0,.11,.78,.95);
    const tx=round(207+4*sin(36*u)-10*hop),ty=round(177+3*sin(31*u)-48*hop);
    const wand=[handle??171,205,tx+4,ty-29];
    line(ink,5,...wand);line('#ffb660',2,...wand);line('#fff4cd',1,tx+4,ty-29,tx+6,ty-16,tx,ty-3);
    glow(tx,ty,14,14,'#ffbb53ae');
    r(tx-2,ty-4,6,6,ink);r(tx-1,ty-3,4,4,'#ffe766');
    for(let i=0;i<6;i++){
      r(tx-2-i,ty+1+i*2,5,3,i<4?'#eb3f6f':'#ff96ab');
      r(tx+i,ty+1+i*2,3,3,i<4?'#27caae':'#b8fff4')
    }
    c.restore();
    for(const [start,dx,k] of [[.39,16,2],[.63,27,2],[.75,13,3]]){
      const f=(u-start)/.23;
      if(f<0||f>1)continue;
      const a=round(244+dx+sin(f*5)*4),b=round(149-50*f);
      heart(c,a,b,k,between(f,0,.1,.64,1))
    }
  }
  function heart(c,a,b,k,opacity){
    const {rect:r,glow}=tools(c);
    c.save();c.globalAlpha=opacity;glow(a+3*k,b+3*k,18,16,'#ff4776a5');
    ['.HH.HH.','HWHHHHH','HHHHHHH','.HHHHH.','..HHH..','...H...'].forEach((row,j)=>{
      for(let i=0;i<7;i++)if(row[i]!=='.')r(a+i*k,b+j*k,k,k,row[i]==='W'?'#fffde1':'#ff6286')
    });c.restore()
  }
  function sparkle(c,x,y,k){
    if(k<=0)return;
    const {rect:r,glow}=tools(c);
    const size=round(k*6);
    glow(x,y,14,14,'#ffe383b0');
    r(x-size,y-1,2*size+1,2,'#ffce41');r(x-1,y-size,2,2*size+1,'#ffce41');
    r(x-2,y-2,4,4,'#ffffde')
  }
  const phase=(u,a,b)=>clamp((u-a)/(b-a));
  const arc=(u,a,b)=>{const f=phase(u,a,b);return 4*f*(1-f)};
  const mix=(a,b,w)=>a+(b-a)*w;

  // The milestone scenes ride on top of the existing moving idle pose. Both
  // ends of each scene are exactly the idle frame, even in the middle of a nap.
  function diary(base,kind,u){
    const at=(a,b)=>ease(phase(u,a,b));
    const on=(a,b,d,e)=>between(u,a,b,d,e);
    let x,y,right=0,stride=0,crouch=0,bat=0,snuggle=0,hop=0,lift=0,shelf=0,tilt=0,weight;
    if(kind==='home'){
      // Curl up, breathe for a few seconds and wake up on the idle track.
      weight=on(0,.25,.76,1);
      const nap=on(.22,.36,.66,.78);
      return {...base,x:round(mix(base.x,309,weight)),y:round(mix(base.y,211,weight)),
        sleep:mix(base.sleep,nap,weight),right:mix(base.right,1,weight),
        stride:mix(base.stride,on(0,.04,.18,.25)+on(.76,.83,.97,1),weight)}
    }else if(kind==='yarn'){
      // A scoop, a running pounce, then a leap over the returning ball.
      weight=on(0,.17,.83,1);
      x=131+34*at(.185,.36)+99*at(.43,.60)-109*at(.64,.83);
      y=246-14*at(.21,.41)-8*at(.48,.6)+14*at(.62,.81);
      right=on(.2,.27,.58,.66)+at(.81,.86);
      bat=on(.125,.166,.183,.2)+on(.35,.41,.43,.46)+on(.55,.59,.6,.625);
      stride=on(0,.04,.125,.17)+on(.205,.28,.315,.36)+on(.45,.48,.54,.58)+on(.66,.7,.78,.82)+on(.83,.87,.94,1);
      crouch=on(.1,.15,.21,.28)+on(.43,.47,.49,.52);
      const first=arc(u,.355,.465),second=arc(u,.604,.71);
      hop=.48*first+.7*second;lift=14*first+30*second;
      tilt=.11*first-.15*second
    }else if(kind==='perch'){
      // The arc clears the lip of the upper usable shelf at (333,72).
      weight=on(0,.15,.82,1);
      const up=phase(u,.2,.33),down=phase(u,.69,.815);
      const leap=arc(u,.2,.33),drop=arc(u,.69,.815);
      shelf=up-down;hop=leap+drop;lift=39*leap+44*drop;
      x=269+65*up-102*down;y=182-110*up+149*down;
      right=on(0,.09,.23,.32);
      crouch=on(.125,.185,.2,.225)+on(.31,.33,.34,.38)+on(.62,.67,.69,.715)+on(.795,.815,.83,.87);
      crouch+=.52*on(.34,.38,.62,.67);
      stride=on(0,.04,.105,.165)+on(.85,.89,.935,1);
      tilt=-.1*leap-.18*drop
    }else if(kind==='friend'){
      weight=on(0,.28,.71,1);
      snuggle=on(.315,.4,.59,.675);
      x=260-12*snuggle;y=229;
      stride=on(.07,.115,.21,.28)+on(.75,.81,.9,.98);
      crouch=.2*snuggle
    }else return base;
    return {...base,x:round(mix(base.x,x,weight)),y:round(mix(base.y,y,weight)),
      sleep:base.sleep*(1-weight),stride:mix(base.stride,stride,weight),
      right:mix(base.right,right,weight),crouch,bat,snuggle,hop,lift,shelf,tilt}
  }
  function rollPosition(u){
    const roll=(a,b)=>{const f=phase(u,a,b);return f*(2-f)};
    return 80+134*roll(.175,.42)+98*roll(.42,.60)-232*roll(.60,.91)
  }
  function yarn(c,u){
    const {oval,line,glow}=tools(c);
    const active=between(u,.11,.18,.82,.93);
    const x=round(rollPosition(u));
    const floor=round(245-3*active-6*between(u,.18,.34,.49,.65));
    const y=round(floor-15*arc(u,.175,.26)-28*arc(u,.36,.48)-20*arc(u,.55,.65)-10*arc(u,.65,.74));
    const k=1+.49*active;
    if(active){
      oval(x,floor+8,13,4,'#21112e90');
      glow(x,y,28,28,'#ff604355');
      // The loose end follows the path a fraction of a second behind. At
      // a turn the thread bunches up, then follows the ball the other way.
      const thread=[x,y+4];
      for(let i=1;i<=10;i++){
        const old=rollPosition(u-i*.006);
        const rest=80+i*4.4;
        thread.push(mix(rest,Math.max(x-51,Math.min(x+51,old)),active),
          floor+4+4*sin(i*1.1-u*29))
      }
      line('#ffe3ac',1.5,...thread);
    }else line('#f99e85',1,92,251,108,252,116,247,125,250,119,253,103,246,82,247);
    c.save();c.translate(x,y);c.rotate((x-80)/12);c.scale(k,k);
    oval(0,1,9,9,ink);oval(0,0,8,8,'#ee7369');
    for(let i=0;i<3;i++)line('#ffbc90',1,-6+i*3,-3-i*2,1+i*3,4-i*2);
    if(active){
      line('#ffe2b3',1,-6,3,-4,-2,0,-6);line('#a83660',1,-5,5,1,3,6,-2);
      line('#ffcca6',1,-3,6,2,5,7,0)
    }
    c.restore();
    for(const hit of [.175,.42,.6]){
      const s=between(u,hit-.03,hit,hit+.01,hit+.08);
      sparkle(c,x+16,y-17,s);sparkle(c,x+24,y-6,.6*s)
    }
  }
  function friend(c,t,u,resident){
    // Normally she wakes up in the basket. A pre-unlock preview can also
    // enter from below the walkway without leaving a second kitten behind.
    const visit=between(u,.085,.34,.65,.91);
    const awake=between(u,0,.105,.9,1);
    const snuggle=between(u,.315,.4,.59,.675);
    const x=round(mix(resident?63:146,173,visit)+12*snuggle);
    const y=round(mix(resident?217:358,228,visit));
    const stride=between(u,.09,.13,.27,.34)+between(u,.65,.7,.84,.91);
    const right=1-between(u,.63,.7,.87,.95);
    const scale=.77+.14*awake;
    c.save();c.translate(x,y);c.scale(scale,scale);
    kitten(c,t+.58,{x:0,y:0,tux:true,sleep:1-awake,stride,right,swipe:0,snuggle,
      hop:.35*(arc(u,.095,.19)+arc(u,.81,.91))});
    c.restore()
  }
  const art=[];
  function draw(c,t,action,catDays=0,decor=3,sky=window.StudioGallery?.sky){
    const level=decor?.mask??((1<<decor)-1);
    c.save();c.imageSmoothingEnabled=false;
    // Overscan on the left keeps the view clear of the hanging sign.
    c.save();c.translate(185,16);
    Ambience.backdrop(c,206,71,t,sky||{phase:'night',weather:'clear'});
    c.restore();
    c.drawImage(art[level]??=backdrop(level),0,0);
    if(decor?.pieces)Furniture.draw(c,t,'cat',decor.pieces);
    if(decor?.empty){yarn(c,0);c.restore();return}
    const kind=action?.kind,u=clamp(action?.u??0),resident=catDays>=7;
    // A diary jump still needs a window ledge before the cat tree is built.
    if(kind==='perch'&&!(level&2)){
      c.fillStyle='#362143';c.fillRect(306,71,55,10);
      c.fillStyle='#da8a5e';c.fillRect(308,73,51,5);
      c.fillStyle='#ffe4a2';c.fillRect(308,72,51,2)
    }
    const p=diary(pose(t,action),kind,u);
    if(resident||kind==='friend'){
      c.save();c.beginPath();c.rect(0,0,418,287);c.clip();
      friend(c,t,kind==='friend'?u:0,resident);c.restore()
    }
    kitten(c,t,p);play(c,t,p,action?.handle);
    yarn(c,kind==='yarn'?u:0);
    if(kind==='perch'){
      const k=between(u,.36,.4,.54,.65);
      sparkle(c,290,18,k);sparkle(c,282,26,.6*k);sparkle(c,371,16,k)
    }else if(kind==='friend'){
      for(const [start,x,k] of [[.32,205,4],[.37,180,2],[.395,237,2],[.49,211,3]]){
        const f=phase(u,start,start+.21);
        if(f>0&&f<1)heart(c,x+round(3*sin(6*f)),round(149-42*f),k,between(f,0,.12,.63,1))
      }
    }
    c.restore()
  }
  const layers=new Map();
  function layer(g,level,part,x,y,sx=1,sy=sx){
    const key=part==='window'?part+(level&4):part;
    if(!layers.has(key))layers.set(key,backdrop(level,part));
    g.save();g.translate(x,y);g.scale(sx,sy);g.drawImage(layers.get(key),0,0);g.restore()
  }
  // Furniture stays upright. The side view has its own silhouette and
  // ledges, while the rear shows the seams, joints and backs of panels.
  // Paint once per view; tails, paws and toys stay on the animation clock.
  function turnedPiece(id,level,side){
    const sheet=document.createElement('canvas');
    sheet.width=288;sheet.height=264;
    const c=sheet.getContext('2d'),{rect:r,box,oval,down,across,line,glow}=tools(c);
    c.imageSmoothingEnabled=false;c.translate(144,196);
    const fabric=(x,y,w,h,top,mid,base)=>{
      box(x,y,w,h,5,ink);box(x+2,y+2,w-4,h-4,4,down(y+2,h-4,top,mid,base));
      r(x+5,y+3,w-10,1,'#ffeac8ba');r(x+4,y+6,1,h-12,'#ffd8ab63')
    };
    const coral=(...args)=>fabric(...args,'#ffb486','#d9655b','#772e48');
    const plank=(...args)=>fabric(...args,'#ffe39d','#ce7948','#773b36');
    function paw(x,y,k,col){
      c.save();c.translate(x,y);c.scale(k,k);
      oval(0,1,5,4,col);
      for(const i of [-1,1]){oval(6*i,-3,1.6,2,col);oval(2*i,-6,1.7,2.2,col)}
      c.restore()
    }
    if(id==='sofa'){
      if(level&1){
        if(side){
          // Reading shelf above the narrow end. The high right edge is
          // the backrest, the broad low seat opens towards the reader.
          for(const y of [-143,-115]){
            for(let i=0;i<8;i++){
              const x=-8+7*i,h=13+(i*5)%11;
              r(x,y-h,6,h,['#d86155','#925080','#d6a45a','#4d7da9','#419685'][i%5]);
              r(x,y-h,1,h,'#fff5bc72');r(x+1,y-5,4,2,'#fee69f')
            }
            r(-13,y,64,7,down(y,7,'#ffca78','#985935',ink));r(45,y,5,6,'#713645');
            glow(16,y+6,54,15,'#ff8a405e')
          }
          oval(2,-6,53,11,'#0c102784');
          for(const x of [-34,32]){r(x,-22,7,18,ink);r(x+1,-18,3,12,'#a4654e')}
          coral(9,-107,40,92);coral(29,-101,21,88);
          coral(-43,-68,78,52);
          fabric(-41,-64,70,30,'#ffcf93','#e58062','#894053');
          c.save();c.translate(14,-78);c.rotate(.24);
          fabric(-13,-10,28,27,'#98ead2','#46a298','#245462');
          line('#ffecaf',1.8,-7,2,1,-4,9,2,1,8,-7,2);c.restore();
          coral(-43,-40,90,30);
          r(-34,-25,70,1,'#ffc99d94');
          for(let x=-32;x<39;x+=13)r(x,-26,3,3,'#893648')
        }else{
          layer(c,level,'sofa',-77,-200,1.12);
          coral(-62,-102,114,78);
          box(-55,-95,100,65,4,'#752d47');
          box(-53,-93,96,61,4,down(-93,61,'#e07c65','#ba5257','#8c364b'));
          for(const y of [-76,-55])for(let x=-44;x<43;x+=21){
            line('#68243c5e',1,x-7,y-7,x+7,y+7);line('#68243c5e',1,x+7,y-7,x-7,y+7);
            r(x-1,y-1,3,3,'#642842');r(x,y-1,2,1,'#f2a77c')
          }
          // The folded throw hangs down the back of one cushion.
          fabric(-43,-110,31,49,'#9cead2','#469f99','#286071');
          for(let x=-40;x<-13;x+=5)r(x,-63,2,6,'#f7c480');
          line('#ffe69d',2,-36,-82,-28,-90,-20,-82,-28,-74,-36,-82);
          r(-40,-69,24,2,'#ffdf91')
        }
      }
      // Without an unlocked sofa the basket itself still turns.
      if(side)layer(c,level,'basket',-72,-190,.7,1);
      else layer(c,level,'basket',-8,-200);
    }else if(id==='tree'){
      if(side){
        oval(20,-14,41,10,'#110b2387');plank(-15,-29,72,15);
        for(const [x,y] of [[33,-135],[2,-91]]){
          r(x,y,15,-23-y,across(x,15,'#683539','#d78346','#ffd384','#884238',ink));
          for(let v=y;v<-23;v+=4)r(x,v,14,1,'#6932379c')
        }
        plank(21,-146,40,13);plank(-11,-100,54,14);
        plank(-2,-79,54,53);r(33,-77,2,48,'#85403e');
        oval(14,-53,13,18,'#ffdfab');oval(14,-54,12,17,down(-70,34,'#210f26','#411b32','#673144'));
        oval(14,-43,8,3,'#de8080');paw(43,-51,.83,'#7e393a');
        r(-8,-87,2,24,'#ffecb5');oval(-7,-60,6,6,'#4d1b36');
        oval(-7,-61,5,5,'#ef7664');r(-10,-64,3,3,'#fffacc')
      }else{
        layer(c,level,'tree',-357,-174);
        plank(-14,-78,57,52);
        for(let x=-6;x<41;x+=11){
          r(x,-73,1,41,'#62283160');r(x+1,-73,1,41,'#ffe9ae7c')
        }
        oval(14,-52,17,16,'#8f4536');oval(14,-53,15,14,'#f5b965');
        paw(14,-52,1.37,'#793938');
        for(const x of [-8,35])for(const y of [-71,-34])r(x,y,2,2,ink)
      }
    }else{
      // Only the carpet lies flat. Project the long axis along the
      // floor, with the tassels and embroidery on the far end.
      if(side){
        c.transform(1,.38,0,.83,0,0);
        layer(c,level,'rug',-86,-161,.385,.78);
        for(const sign of [-1,1])for(let x=-18;x<=18;x+=6){
          const y=sign*(49-round(x*x/165));
          r(x,y-(sign<0?6:0),3,7,'#e9a56a');r(x,y-(sign<0?6:0),1,6,'#fff1a0')
        }
        paw(-34,0,.94,'#fad38d');paw(34,0,.94,'#fad38d')
      }else{
        layer(c,level,'rug',-175,-154,.78);
        for(const x of [-68,68])paw(x,4,1.4,'#ffd58d');
        line('#ffcb84',1.5,-32,-22,-17,-25,0,-31,17,-25,32,-22)
      }
    }
    return sheet
  }
  function roomSet(g,plan,level,id){
    if(id==='wall'){
      if(!(level&4))return;
      g.save();g.beginPath();g.rect(295,21,160,78);g.clip();
      layer(g,level,'window',77,9);
      g.restore();return
    }
    if(id==='tree'&&!(level&2))return;
    const turn=plan.turns?.[id]||0;
    if(!turn){
      if(id==='sofa'&&(level&1))layer(g,level,'sofa',plan.sofa-77,12,1.12);
      if(id==='rug')layer(g,level,'rug',plan.rug-175,58,.78);
      if(id==='tree')layer(g,level,'tree',plan.tree-357,38);
      if(id==='sofa')layer(g,level,'basket',plan.sofa-8,12);
      return
    }
    const side=turn%2,key=id+':'+side+':'+(id==='sofa'?(level&1):0);
    if(!layers.has(key))layers.set(key,turnedPiece(id,level,side));
    g.save();g.translate(plan[id],212);
    if(turn>=2)g.scale(-1,1);
    g.drawImage(layers.get(key),-144,-196);g.restore()
  }
  function nuzzle(g,t,p,scale=1){
    const u=p.gestureTime,s=scale*(.73+.26*Math.abs(u-.5)*2);
    g.save();g.translate(p.x,p.y);g.scale(s,s);
    kitten(g,t,{x:0,y:0,tux:p.id==='pet:tux',coat:p.coat,right:p.right,sleep:0,hop:0,swipe:0,
      stride:p.stride,snuggle:p.snuggle,crouch:p.crouch,tilt:p.tilt});
    g.restore()
  }
  function roomPets(g,t,plan,level,clock,move,resident,playTime,tease,queue){
    const p=RoomPlan.catPose(plan,level,clock,move);
    const sofaTurn=plan.turns?.sofa||0,rugTurn=plan.turns?.rug||0;
    const [rx,ry]=RoomPlan.catSpot(plan,'rug'),side=rugTurn%2;
    if(resident){
      const age=move?.tuxAge??move?.age;
      const progress=move?Math.min(1,age/move.duration):1;
      const old=move?.layout||plan;
      const a=RoomPlan.catSpot(old,'basket'),b=RoomPlan.catSpot(plan,'basket');
      const walking=!FreePlan.same(a,b)&&progress<1;
      const via=walking&&plan.pets?.route(a,b,'sofa');
      const step=via?RoofDeck.walk(a,via,progress):{x:b[0],y:b[1],dir:sofaTurn>=2?-1:1};
      if(via)step.leg={points:[a,...via],age,duration:move.duration};
      queue.push(Object.assign(step,{id:'pet:tux',pet:true,nav:plan.pets,awake:!!via,paint(){
        if(step.gesture)return nuzzle(g,t,step);
        const size=.76-(sofaTurn%2 ? .1*ease((progress-.75)*4) : 0);
        g.save();g.translate(step.x,step.y);g.scale(size,size);
        kitten(g,t+.58,{x:0,y:0,tux:true,sleep:+!walking,stride:+walking,right:+(step.dir>0),swipe:0,hop:0});
        g.restore()
      }}))
    }
    queue.push(Object.assign(p,{id:'pet:orange',pet:true,nav:plan.pets,
      awake:!!p.leg||(!p.stride&&p.to==='rug'&&!tease),paint(){
      if(p.gesture)return nuzzle(g,t,p);
      g.save();
      const busy=p.to==='rug'&&!p.stride&&tease;
      if(busy){
        // The player and the paw move to opposite ends of the same
        // projected rug. Mirror the lure as well as the leading paw.
        const size=side ? .77 : 1;
        g.translate(rx,ry);g.scale(rugTurn>=2?-size:size,size);g.translate(-249,-233);
        const a=pose(t,{kind:'cat',u:.498+.247*sin(t*1.96)});
        kitten(g,t,a);
        if(side){
          const {line,oval,glow}=tools(g);
          const u=a.u,x=round(209+5*sin(36*u)-7*a.hop),y=round(178+2*sin(31*u)-42*a.hop);
          line(ink,5,218,145,x+15,y-28);line('#ffc27d',2,218,145,x+15,y-28);
          line('#ffeaba',1,x+15,y-28,x+7,y-15,x,y);
          glow(x,y,15,14,'#ff8799ad');oval(x,y,5,5,ink);oval(x,y,4,4,'#ffce63');
          line('#ee587b',4,x-1,y+4,x-4,y+11);line('#55dbd3',3,x+2,y+4,x+5,y+10);
          for(const start of [.39,.63]){
            const f=(u-start)/.18;
            if(f>0&&f<1)heart(g,253,151-34*f,2,sin(Math.PI*f))
          }
        }else play(g,t,a,181)
      }else{
        g.translate(p.x,p.y);
        // Ease into the rug or perch at any floor height.
        const turn=plan.turns?.[p.to]||0;
        const perched=clamp((p.foot[1]-p.y)/62);
        const nearRug=side?ease(1-Math.hypot(p.x-rx,p.y-ry)/54):0;
        const scale=1-Math.max((turn%2&&p.to==='sofa' ? .31 : .22)*perched,.23*nearRug);
        const right=p.stride?p.right:+(p.to==='sofa'&&turn%2?turn===1:turn>=2);
        g.scale(scale,scale);kitten(g,t,{...p,x:0,y:0,right})
      }
      g.restore()
    }}));
    g.save();g.translate(rx,ry);
    if(rugTurn>=2)g.scale(-1,1);
    if(side){
      // Shorten and tilt the path, keeping the ball round on the turns.
      const x=rollPosition(playTime);
      g.translate((x-196)*.27,(x-196)*.21+7);g.scale(.72,.72);g.translate(-x,-245)
    }else{g.translate(-157,-186);g.scale(.8,.8)}
    yarn(g,playTime);g.restore()
  }
  return {draw,kitten,roomSet,roomPets,nuzzle,heart}
})();
