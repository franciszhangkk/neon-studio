'use strict';
// The two planes let koi pass behind the lanterns and under the arch.
// The tile artwork uses the annex lobby's original map coordinates.
window.KoiGarden=(()=>{
 const {sin,cos,round,PI}=Math;
 const W=418,H=225,top=696;
 const scenes=new Map();
 function plane(w=W,h=H){
   const c=document.createElement('canvas');
   c.width=w;c.height=h;
   return c
 }
 function build(violet,stage){
  const water=plane(),bank=plane(),firefly=plane(12,12);
  let g=water.getContext('2d'),seed=348;
  g.translate(0,-top);
  const gold=violet?'#76effb':'#ffa536',cream=violet?'#e4feff':'#fff5be',ink='#110f24';
  const tint=violet?'#8caeff':'#ff85ac', flower=violet?'#c8bdff':'#ffacc6';
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)};
  function fade(x,y,a,b,...stops){
    const p=g.createLinearGradient(x,y,a,b);
    stops.forEach((c,n)=>p.addColorStop(n/(stops.length-1),c));return p
  }
  const down=(y,h,...stops)=>fade(0,y,0,y+h,...stops);
  const across=(x,w,...stops)=>fade(x,0,x+w,0,...stops);
  function glow(x,y,w,h,color){
    g.save();g.translate(x,y);g.scale(w,h);
    const p=g.createRadialGradient(0,0,0,0,0,1);
    p.addColorStop(0,color);p.addColorStop(1,color.slice(0,7)+'00');r(-1,-1,2,2,p);g.restore()
  }
  function oval(x,y,w,h,color,stroke=0){
    g.beginPath();g.ellipse(x,y,w,h,0,0,2*Math.PI);
    if(stroke){g.lineWidth=stroke;g.strokeStyle=color;g.stroke()}else{g.fillStyle=color;g.fill()}
  }
  function path(color,width,...xy){
    g.beginPath();g.moveTo(xy[0],xy[1]);
    for(let j=2;j<xy.length;j+=2)g.lineTo(xy[j],xy[j+1]);
    if(width){g.lineWidth=width;g.strokeStyle=color;g.stroke()}
    else{g.closePath();g.fillStyle=color;g.fill()}
  }
  function box(x,y,w,h,b,color){
    path(color,0,x+b,y,x+w-b,y,x+w,y+b,x+w,y+h-b,x+w-b,y+h,x+b,y+h,x,y+h-b,x,y+b)
  }
  function reflection(x,y,color,width){
    glow(x,y,width,64,color+'67');
    for(let k=0;k<75;k++){
      const u=x-width*.5+rand(width),v=y-26+rand(69);
      r(Math.round(u),v,2+rand(14),1,color+(rand(3)?'24':'4b'))
    }
  }
  function windowFrame(){
    // The glass stays transparent. Keep the pond, blossoms and mullions
    // cached independently from the live view beyond them.
    r(0,696,418,72,'#0b102434');
    for(let x of [6,97,205,313,403]){
      r(x,696,9,82,'#060b20');r(x+1,696,2,82,'#283054');r(x+7,696,1,82,'#475779');
    }
    r(0,768,418,15,down(768,15,'#7980ab','#10182a','#050c1f','#444662','#161e39'));
    r(0,772,418,2,'#0c1429');
    for(let i=0;i<4;i++){r(14+i*104,772,75,1,'#59b4de');glow(49+i*104,771,57,7,'#4eebff52')}
    r(0,781,418,141,down(781,141,'#192341','#39405e','#161c39'));
    for(let y=781;y<=921;y+=14){
      r(0,y,418,1,'#0d132db3');r(0,y+1,418,1,'#c3a8ca25');
      for(let x=y%28;x<418;x+=51)r(x,y,1,14,'#0a102571');
    }
    for(let j=0;j<1000;j++)r(rand(418),781+rand(140),rand(12)+1,1,rand(2)?'#9aabcf18':'#010c251e');
    for(let x of [14,146,263,393])reflection(x,799,x<180?'#5cbaef':'#997bfa',16);
    glow(209,869,232,76,'#070d22d9');
  }
  function rock(x,y,w){
    const h=Math.floor(w*.73);
    oval(x,y+1,w+2,h*.48,'#0d152699');
    path(ink,0,x-w,y-2,x-w+3,y-h,x+2,y-h-2,x+w-2,y-h+1,x+w,y,x,y+2);
    path('#535674',0,x-w+1,y-2,x-w+4,y-h+1,x+2,y-h-1,x+w-3,y-h+1,x+w-1,y-1,x,y);
    path('#858896',0,x-w+4,y-h+1,x+2,y-h-1,x+w-3,y-h+2,x-2,y-3);
    r(x-w+4,y-h,w-3,1,'#c9afad')
  }
  function grass(x,y){
    for(let k=0;k<14;k++){
      const dx=rand(35)-17,h=10+rand(20);
      const mid=x+Math.round(dx*.5);
      path('#133132',3,x,y,mid,y-h+3,x+dx,y-h+rand(7));
      path(k%2?'#85b632':'#527c26',2,x,y,mid,y-h+3,x+dx,y-h);
      r(mid,y-h+2,2,2,'#d8ec58')
    }
  }
  function cherry(x,y){
    // Branches remain visible between the scalloped crowns.
    for(const [u,v,a,b] of [[-51,-54,-17,-32],[-30,-60,-14,-41],[39,-56,13,-41],
                             [66,-49,24,-30],[15,-62,1,-45],[-62,-40,-30,-27]]){
      const pts=[x,y,x-9,y-13,x+a,y+b,x+u,y+v];
      path(ink,8,...pts);path('#673045',5,...pts);path('#bd6062',1,...pts)
    }
    path('#28152e',0,x-17,y+1,x-8,y-10,x-13,y-20,x-5,y-31,x+6,y-19,x+2,y-10,x+13,y+1);
    path('#995653',3,x+9,y-1,x,y-11,x-7,y-20,x-4,y-29);
    for(const [u,v,w] of [[-49,-49,23],[-6,-54,29],[42,-47,30],[-32,-61,23],[16,-65,25],
                            [66,-43,20],[-65,-38,19],[-27,-40,18],[10,-45,16],[40,-36,15]]){
      const cx=x+u,cy=y+v;
      oval(cx,cy,w,10,violet?'#232052':'#4f193d');
      for(let j=0;j<19;j++){
        const px=cx+rand(w*2)-w,py=cy+rand(14)-8;
        oval(px,py,6,5,violet?'#543691':'#9d2961');oval(px,py-2,5,4,violet?'#9168d9':'#de4583');
        r(px-3,py-5,6,3,violet?'#a693fb':'#fe7ead')
      }
      for(let j=0;j<86;j++){
        const px=cx+rand(w*2)-w,py=cy+rand(17)-12;
        r(px,py,1+rand(4),1+rand(2),rand(3)?flower:'#ffe8da')
      }
      glow(cx,cy-6,w,20,tint+'3c')
    }
  }
  function lantern(x,y){
    oval(x,y,18,5,'#1010268a');
    for(const [w,v,h] of [[24,9,8],[10,24,15],[26,28,6],[32,49,5]]){
      box(x-w/2,y-v,w,h,2,ink);
      r(x-w/2+2,y-v+1,w-4,h-3,across(x-w/2,w,'#3a3949','#9b8792','#554751'));
      r(x-w/2+2,y-v+1,w-4,1,'#b79e8b')
    }
    r(x-11,y-45,22,17,ink);r(x-9,y-45,18,15,gold);r(x-7,y-44,14,13,cream);
    r(x-1,y-44,2,15,'#774024');r(x-9,y-38,18,2,'#80472a');
    path(ink,0,x-17,y-48,x,y-60,x+17,y-48);
    path('#827587',0,x-13,y-49,x-1,y-58,x+11,y-49);
    r(x-2,y-62,4,5,'#cc9b61');glow(x,y-36,48,50,gold+'bf');
    glow(x,y-36,20,25,gold+'a4')
  }
  function tree(){
    let k=[.52,.82,1,1.17][stage];
    g.save();g.translate(116,827);g.scale(k,k);
    if(stage<2){
      path(ink,8,0,0,-9,-18,0,-45);
      path('#964847',4,0,0,-9,-18,0,-45);
      for(let s of [-1,1]){
        path('#693a46',4,-6,-18,s*26,-42,s*42,-45);
        for(let j=0;j<50;j++){
          let x=s*27+rand(46)-23,y=rand(18)-60;
          oval(x,y,6,5,'#195052');
          r(x-4,y-6,9,4,stage&&j%4===0?flower:j%3?'#57a263':'#b0cf67');
        }
      }
    }else{
      cherry(0,0);
      if(violet)for(let j=0;j<42;j++){
        const x=rand(147)-73,y=-47+rand(12),h=10+rand(23);
        for(let v=0;v<h;v+=3){
          r(x+rand(3)-1,y+v,v<h-5?3:2,3,v>h-8?'#f0ccff':rand(2)?'#bca2ff':'#7964dc')
        }
      }
    }
    g.restore()
  }
  function celebration(){
    if(violet){
      glow(274,753,85,78,'#488bffbf');
      oval(274,758,43,43,'#0c174b99');
      for(let w of [41,43,47])oval(274,758,w,w,'#83ebff',w===43?2:1);
      glow(275,752,43,43,'#96cbffbb');
      oval(274,752,27,27,'#e0fbff');oval(282,746,24,24,'#354a8d');
      for(let j=0;j<18;j++){
        const x=233+rand(85), y=728+rand(50);
        r(x,y,2,1,'#edfdff');r(x,y-1,1,3,'#edfdff')
      }
      for(let x of [203,339]){
        path(ink,5,x,791,x,745);path('#64c8ee',2,x,791,x,745);
        for(let j=0;j<4;j++){glow(x,746+j*11,13,13,'#4991ffeb');oval(x,746+j*11,3,4,cream)}
      }
    }else{
      let prev=0;
      for(let n=0;n<=10;n++){
        let x=5+41*n,y=699+round(18*sin(Math.PI*n/10));
        if(n)path('#392038',2,x-41,prev,x,y);
        prev=y;
        if(!n||n===10)continue;
        let v=y+10+(n%2)*7;
        r(x,y,1,v-y,ink);glow(x,v,25,30,'#ff5424ce');
        r(x-4,v-9,9,21,ink);oval(x,v,7,9,'#bd273d');oval(x,v,5,9,'#ff6027');
        r(x-3,v-7,6,14,'#ffb32c');r(x-2,v-7,4,14,'#fff4a3');
        for(let u of [-7,7])r(x-5,v+u,11,2,'#ca4230');
        r(x,v+10,1,7,gold);
      }
    }
  }
  function pond(){
    reflection(174,907,'#19cef9',35);
    if(stage)for(const x of [53,348])reflection(x,907,gold,35);
    // Elevated slate rim and a low, glassy pool with ripples and petals.
    box(22,794,374,113,24,ink);box(24,796,370,109,23,'#3e334e');
    box(23,789,372,111,22,'#171425');box(25,791,368,107,20,'#878092');
    box(27,792,364,104,20,down(792,104,'#534658','#40364d','#766378'));
    for(let u=55;u<380;u+=28){
      r(u,889,2,14,ink);r(u+2,890,1,8,'#a59491')
    }
    box(35,799,348,92,22,'#11192e');box(38,801,342,87,21,down(801,87,'#0e2540','#075672','#137d8d','#122342'));
    g.save();g.clip();
    for(let j=0;j<450;j++){
      const u=40+rand(333),v=800+rand(90);
      r(u,v,1+rand(13),1,rand(2)?'#66deeb55':'#06264e7f')
    }
    if(stage>=2){
      glow(113,842,80,48,tint+'67');
      for(let j=0;j<75;j++)r(41+rand(165),812+rand(69),2+rand(3),2,flower+'93')
    }
    if(stage===3)glow(279,858,60,52,gold+'66');
    g.restore();
  }
  function shore(){
    seed=544;
    for(const x of [42,66,135,180,216,282,353,370])grass(x,814+rand(11));
    for(let j=0;j<18;j++)rock(44+rand(331),810+rand(14),6+rand(7));
    tree();rock(97,831,12);rock(118,830,10);
    grass(361,861);grass(374,867);grass(41,873);
    for(const x of [39,61,83,201,327,345,371])rock(x,879+rand(8),8+rand(6));
    if(stage){lantern(65,879);lantern(344,838)}
    if(stage<2)return;
    // Arched lacquered bridge. The posts follow the tangents of its deck.
    function arch(j){return Math.round(20*Math.sin(Math.PI*j/24))}
    for(let j=0;j<24;j++){
      const x=207+j*5,y=856-arch(j);
      r(x,y,6,28,'#471628');r(x,y+1,5,21,'#bc5a36');
      r(x,y+1,4,19,violet?'#acc1db':'#e98c51');r(x,y+3,1,19,violet?'#eefaff':'#ffa56a');
      r(x,y+23,5,3,'#9a2430')
    }
    for(const v of [854,879]){
      for(let k=0;k<=24;k+=4){
        const x=207+k*5,y=v-arch(k);
        r(x-2,y-18,6,22,ink);r(x-1,y-17,4,20,violet?'#457bbe':'#cc323e');r(x,y-17,1,17,'#f77b48');
        r(x-2,y-19,6,3,gold);r(x-2,y-20,5,1,cream)
      }
      for(let j=0;j<24;j++){
        const x=207+j*5,y=v-12-arch(j),z=v-12-arch(j+1);
        path('#540e2c',6,x,y,x+5,z);path(violet?'#579dec':'#ff5144',3,x,y-1,x+5,z-1);
        path(violet?cream:'#ffae65',1,x,y-2,x+5,z-2)
      }
    }
  }
  windowFrame();
  if(stage===3)celebration();
  pond();
  g=bank.getContext('2d');
  g.translate(0,-top);
  shore();
  g=firefly.getContext('2d');
  glow(6,6,6,6,gold+'88');r(6,6,2,2,cream);
  const motes=Array.from({length:[0,0,19,58][stage]},(_,i)=>({
    x:35+rand(stage===2?170:335), y:rand(128),speck:violet||i%4===1
  }));
  return {water,bank,firefly,motes,flower,cream}
 }

 const species=[
   {id:'kohaku',name:'红白锦鲤',day:0,note:'雪白的背上落了几片朱红，像水面漂过的花瓣。',color:'#FF654E'},
   {id:'asagi',name:'浅葱锦鲤',day:3,note:'青蓝的鳞片编成细网，腹下藏着一线晚霞。',color:'#58CAFF'},
   {id:'showa',name:'昭和三色',day:7,note:'墨色绕过白鳞，额前一抹丹红格外醒目。',color:'#FF9983'},
   {id:'gold',name:'琉金',day:10,note:'圆鼓鼓的金色肚皮，转个弯就抖开一把折扇。',color:'#FFBD32'},
   {id:'moon',name:'月光蝶鲤',day:15,note:'长鳍像两缕月光，在水下慢慢舒展开。',color:'#BAABFF'}
 ];
 const frames=new Map(), TAU=PI*2;
 // Each fish is painted at 80×40, including the highlights and fin rays.
 // The portrait and the swimmers share the same bounded set of motion cels.
 const pearl=['#ffffff','#fff8e9','#ffeddc','#ffcab1','#bc7978'];
 const red=['#ffbb68','#ff773c','#ff432d','#d82327','#8a2137'];
 const black=['#839bbd','#455678','#20263f','#171a32','#0c1029'];
 const blue=['#bcfdff','#72e8ff','#3194ec','#3651b9','#232360'];
 const amber=['#fff6a4','#ffce37','#ff9123','#eb5114','#991e22'];
 const silver=['#ffffff','#e5ffff','#a8faff','#a393ff','#7451c4'];
 const lilac=['#ffffff','#f6e6ff','#e0b0ff','#ab77ee','#644db2'];
 const ink='#1a1532';
 function fishFrame(id,t){
   const frame=((round(t*20)%20)+20)%20,key=id+'-'+frame;
   if(frames.has(key))return frames.get(key);
   const cel=plane(80,40),g=cel.getContext('2d'),a=TAU*frame/20;
   const moon=id==='moon',gold=id==='gold',asagi=id==='asagi',showa=id==='showa';
   const fins=moon?silver:gold?amber:asagi?blue:showa?black:red;
   const white=moon?silver:pearl;
   function dot(x,y,col,w=1,h=1){g.fillStyle=col;g.fillRect(round(x),round(y),w,h)}
   function stroke(col,...v){
     for(let j=2;j<v.length;j+=2){
       const x=v[j-2],y=v[j-1],dx=v[j]-x,dy=v[j+1]-y;
       const n=Math.max(Math.abs(dx),Math.abs(dy),1);
       for(let k=0;k<=n;k++)dot(x+k*dx/n,y+k*dy/n,col)
     }
   }
   // Scanline fill keeps the stepped outlines sharp at portrait scale.
   function fin(pal,...v){
     for(let y=0;y<40;y++){
       let bounds=[];
       for(let i=0,j=v.length-2;i<v.length;j=i,i+=2){
         const h=v[i+1],k=v[j+1];
         if((y<h)!==(y<k))bounds.push(round(v[i]+(v[j]-v[i])*(y-h)/(k-h)))
       }
       bounds.sort((a,b)=>a-b);
       for(let i=0;i<bounds.length;i+=2){
         const start=bounds[i],width=bounds[i+1]-start;
         if(width<1)continue;
         dot(start,y,pal[3],width);
         if(width>2)dot(start+1,y,pal[2],Math.ceil(width*.67));
         if(width>4)dot(start+1,y,pal[1],2)
       }
     }
     stroke(pal[4],...v,v[0],v[1])
   }
   // The wave moves from the back toward the fork. The two lobes flex
   // separately, and the butterfly koi trails long translucent ribbons.
   const wave=round(3*sin(a)),tip=round(3*sin(a-.6)),flap=round(2*sin(a+.9));
   const root=moon?31:gold?27:23,cy=20+round(wave/2);
   for(const side of [-1,1]){
     const y=h=>20+side*h+tip;
     if(moon||gold){
       const col=moon&&side===1?lilac:fins;
       fin(col,root+5,cy,root-3,cy+side*5,18,y(11),10,y(12),3,y(15),
         7,y(9),15,y(5),6,y(7),11,y(3),20,y(1),root,cy);
       stroke(col[0],root,cy,17,y(8),9,y(10),5,y(13));
       stroke(col[1],root,cy,16,y(4),10,y(5));
       stroke(col[0],18,y(10),12,y(11));
       if(moon){
         stroke('#e8deff',24,cy,17,y(2),9,y(1),4,y(3));
         dot(6,y(6),'#fff4ff',2)
       }
     }else{
       const col=asagi?blue:pearl;
       fin(col,root+5,cy,root-3,cy+side*4,13,y(9),6,y(11),9,y(5),14,y(2),18,cy);
       fin(fins,root+2,cy,16,y(5),9,y(9),13,y(4),18,y(1));
       stroke(col[0],21,cy+side*2,14,y(6),8,y(10));
       stroke(col[1],11,y(4),17,y(2));
       if(showa)dot(11,y(7),'#e8f8ff',3)
     }
   }
   // Dorsal sail, pelvic fins and a lower fin forming the silhouette.
   if(gold){
     fin(amber,34,13,26,7+flap,32,7,42,2,50,3,57,10);
     for(let j=0;j<4;j++)stroke('#ffe271',37+j*4,10,30+j*5,7-j)
   }else{
     const p=moon?lilac:asagi?blue:showa?black:pearl;
     fin(p,29,17,34,9,30,6+flap,38,7,48,4,56,10,54,15);
     for(let j=0;j<4;j++)stroke(p[0],37+j*4,12,34+j*4,8-j%2*2)
   }
   fin(fins,root+1,cy+1,root-4,cy+8,root+5,cy+6,root+9,cy);
   if(!gold)fin(fins,39,24,32,33+flap,41,31+flap,47,25);
   const outline=gold?
     [[27,17,23],[32,14,27],[38,8,31],[45,5,33],[51,5,33],[56,8,32],[63,11,30],[69,14,26],[73,18,23],[74,20,21]]:
     [[root,17,23],[root+5,16,24],[39,13,27],[48,10,29],[55,10,29],[61,11,28],[67,13,26],[72,16,24],[75,20,22]];
   function pigment(x,y){
     if(moon)return y>23&&x<57?lilac:silver;
     if(gold)return y>29&&x>44?pearl:amber;
     if(asagi)return y>23+(x%5===0)?red:x>57?pearl:blue;
     if(showa){
       if(x<32||x>36&&x<44+round(2*sin(y*.5))||x>50&&x<56&&y>16||x>=62&&y>21&&x<69)return black;
       if(x>55&&y<16+(x%3)||x>43&&x<53&&y<23||x<36&&y>18)return red;
       return pearl
     }
     return x>56&&x<69&&y<19+round(2*sin(x*.6))||
       x>39&&x<53&&y<22+round(2*sin(x*.8))||x<34&&x>27&&y<22?red:pearl
   }
   for(let i=1;i<outline.length;i++){
     const [start,t0,b0]=outline[i-1],[end,t1,b1]=outline[i];
     for(let x=start;x<=end;x++){
       const m=(x-start)/(end-start);
       const upper=round(t0+(t1-t0)*m),lower=round(b0+(b1-b0)*m);
       const bend=round(wave*.5*Math.max(0,(42-x)/(42-root)));
       for(let v=upper;v<=lower;v++){
         const f=(v-upper)/(lower-upper);
         const pal=pigment(x,v);
         let col=pal[f<.12?1:f<.23?0:f<.45?1:f<.72?2:f<.89?3:4];
         if(v===upper||v===lower)col=ink;
         else if(v===upper+1)col=pal[1];
         else if(v===lower-1&&x%4!==0)col=pal[2];
         else if(x<57&&x>root+6&&f>.19&&f<.76){
           const row=Math.floor(v/3),column=(x+row%2*2)%5;
           if(asagi&&pal===blue){
             if(column===0||v%3===0&&column<3)col='#9feaff';
             else if(column===2&&v%3===1)col='#253994';
             else col=f<.5?'#387ce3':'#3175c2'
           }else if(column===1&&v%3===0)col=pal[0];
           else if(column===0&&v%3===1)col=pal[3]
         }
         dot(x,v+bend,col)
       }
     }
   }
   // Pectoral fin with a bright leading edge, a curved operculum and barbels.
   const p=moon?lilac:showa?pearl:asagi?red:fins;
   if(moon){
     fin(p,57,22,51,30+flap,40,34+flap,30,36+flap,39,30,46,27);
     stroke('#fff',56,23,49,29+flap,37,34+flap);
     stroke('#d9fcff',46,31+flap,37,34+flap,27,34+flap);
     stroke('#fff6ff',53,26,45,31,37,33+flap)
   }else{
     fin(p,57,22,54,29+flap,49,32+flap,43,32+flap,47,26,53,22);
     stroke(p[0],55,23,45,31+flap);stroke(p[1],54,26,50,30+flap)
   }
   stroke(moon?'#976acc':gold?'#da521a':'#af6a81',58,17,57,20,59,24,62,25);
   stroke(white[0],59,18,59,21,61,23);
   const ex=66,ey=gold?19:18;
   dot(ex-3,ey-2,ink,7,5);dot(ex-2,ey-3,ink,5,7);
   dot(ex-2,ey-2,moon?'#6f5bca':'#ffae38',5,5);dot(ex-1,ey-2,ink,4,4);
   dot(ex-1,ey-2,'#ffffff',2,2);dot(ex+1,ey+1,'#fff');
   stroke('#451839',74,21,71,21,70,20);
   if(!gold)stroke(white[1],71,22,73,25,76,25+round(sin(a)));
   if(moon){
     for(const [x,y] of [[43,17],[30,22],[13,12+tip],[59,13]]){
       dot(x-1,y,'#fff',3);dot(x,y-2,'#fff',1,5)
     }
   }
   frames.set(key,cel);return cel
 }
 function portrait(g,id,t=0){
   const fish=species.find(f=>f.id===id)||species[0];
   g.save();g.imageSmoothingEnabled=false;
   g.drawImage(fishFrame(fish.id,t),0,0,160,80);
   g.restore()
 }
 // Short, staggered swimming paths keep the smaller fish visible between
 // the cherry trunk, stone rim and bridge. Before the bridge they roam farther.
 const openWater=[
   [204,858,104,9,.36,-.35],
   [208,836,91,5,.42,.7]
 ];
 const routes=[
   [143,856,36,2,.46,0],
   [161,836,21,3,.60,2.3],
   [166,873,14,2,.74,.6],
   [111,873,11,2,.72,4.7],
   [108,839,10,2,.56,1.2]
 ];
 const clamp=x=>Math.max(0,Math.min(1,x));
 function ease(u){
   const p=clamp(u);
   return p*p*(3-2*p)
 }
 const mix=(a,b,k)=>a+(b-a)*k;
 function oval(g,x,y,w,h,c,ring=false){
   g.beginPath();g.ellipse(x,y,w,h,0,0,PI*2);
   if(ring){g.strokeStyle=c;g.lineWidth=1;g.stroke()}
   else{g.fillStyle=c;g.fill()}
 }
 function ripple(g,x,y,p){
   if(p<=0||p>=1)return;
   g.save();g.globalAlpha*=1-p;
   oval(g,x,y,4+30*p,1+10*p,'#caffff',true);
   if(p>.24)oval(g,x,y,20*p,6*p,'#71dfff',true);
   g.restore()
 }
 function halo(g,x,y,w,h,color){
   g.save();g.translate(x,y);g.scale(w,h);
   const fill=g.createRadialGradient(0,0,0,0,0,1);
   fill.addColorStop(0,color);fill.addColorStop(1,color.slice(0,7)+'00');
   g.fillStyle=fill;g.fillRect(-1,-1,2,2);g.restore()
 }
 function swim(g,fish){
   const {x,y,w,angle,dir,art}=fish;
   g.save();g.translate(x,y);g.rotate(angle);
   // Narrow the profile while turning at either end of a channel.
   g.scale((dir<0?-1:1)*(.46+.54*Math.abs(dir)),1);
   g.imageSmoothingEnabled=w<80;
   g.drawImage(art,-w/2,-w/4,w,w/2);
   g.restore()
 }
 function school(g,t,stage,days,u,feeding,id){
   const locked=species.findIndex(s=>s.day>days);
   const count=locked<0?species.length:Math.max(1,locked);
   const index=species.findIndex(s=>s.id===id&&s.day<=days);
   const target=index<0?0:index,near=ease(u/.21)*ease((1-u)/.22);
   const p=clamp((u-.29)/.26),height=4*p*(1-p);
   let star;
   for(let i=0;i<count;i++){
     const item=species[i];
     const [cx,cy,rx,ry,speed,offset]=(stage<2?openWater:routes)[i];
     const a=t*speed+offset;
     const x0=cx+rx*sin(a),y0=cy+ry*cos(a);
     const dir=clamp(.5+3*cos(a))*2-1;
     const angle=-.14*sin(a)*dir+.04*sin(t*4+i);
     const w=stage<2?47:count===3?42:39;
     const art=fishFrame(item.id,t*(.78+i*.06)+.16*i);
     const fish={x:x0,y:y0,dir,angle,w,art};
     if(i!==target||!near){
       g.save();
       g.globalAlpha*=1-near*(feeding?.28:.65);
       oval(g,x0,y0+5,w*.37,3,'#04263895');
       oval(g,x0,y0,w*.49,4.5,'#a7f6ff45',true);
       swim(g,fish);g.restore();
       continue
     }
     // The selected fish glides into the clear left pool. Launch and landing
     // are both within the water, even when all the scenery has been unlocked.
     const follow=feeding?165:145;
     // Leave clearance for the leftmost bridge post as the nose comes down.
     const tx=follow+10*(2*p-1)+4*sin(u*14)+height*(feeding?41:21)-8*ease((p-.61)/.28);
     const ty=(feeding?840:853)+2*cos(u*23);
     const x=mix(x0,tx,near),surface=mix(y0,ty,near);
     const width=mix(w,feeding?55:88,near);
     const y=surface-(feeding?73:82)*height;
     const arc=height*(1.19*(2*p-1)-.2);
     const tilt=-.075+.055*sin(24*u)-.34*ease((u-.21)/.08)*(1-p)**3+
       .38*p**3*ease((.64-u)/.09)+arc;
     star={x,y,surface,w:width+(feeding?44:66)*height,angle:mix(angle,tilt,near),
       dir:mix(dir,1,near),art,color:item.color,height,near};
   }
   return star
 }
 function splash(g,x,y,p,power){
   if(p<=0||p>=1)return;
   const scale=power*(1-p),rise=4*p*(1-p);
   g.save();g.globalAlpha*=ease((1-p)/.45);
   for(const v of [0,.16]){
     const r=p-v;if(r<0)continue;
     oval(g,x,y,10+42*r,3+11*r,'#8ef1ff',true);
     oval(g,x+3,y-1,7+41*r,2+9*r,'#ffffffa6',true)
   }
   // Staggered fans of spray, with white caps and darker refractions.
   for(let i=0;i<28;i++){
     const sign=i%2?-1:1,speed=20+(i*31)%53;
     const a=i*2.4,dx=cos(a)*8+sign*speed*p;
     const px=round(x+dx),py=round(y+sin(a)*p*12-(11+(i*19)%39)*rise*power);
     const w=1+round(2*scale);
     g.fillStyle=i%3?'#51cbff':'#a9ecff';
     g.fillRect(px,py,w,1+round(scale*5));g.fillStyle='#f5ffff';g.fillRect(px,py,w,2);
     if(i%4===0)g.fillRect(px-sign*3,py+9,1,2)
   }
   g.restore()
 }
 function showcase(g,fish,u,feeding){
   const {x,y,surface,w,color,height,near}=fish;
   g.save();
   g.globalAlpha*=near;
   if(!feeding){
     g.fillStyle='#050a2059';g.fillRect(0,top,W,H);
     halo(g,x,y,w*.88,w*.46,color+'73')
   }
   oval(g,x,surface+5,Math.min(42,w*.38),5,'#03193199');
   oval(g,x,surface,Math.min(45,w*.48),8,'#89faff85',true);
   if(height>0){
     // Suspended droplets trace the jump between takeoff and re-entry.
     halo(g,x,y,w*.69,w*.41,'#b7f8ff9c');
     for(let j=0;j<21;j++){
       const a=j*2.4+.9*u;
       const px=round(x+w*(.49+.05*(j%3))*cos(a));
       const py=round(y+w*(.22+.05*(j%4))*sin(a));
       const k=height*(j%4?1:3);
       g.fillStyle='#d1ffff';g.fillRect(px-k,py,2*k,1.5);g.fillRect(px,py-k,1.5,2*k);
       if(j%4===0)halo(g,px,py,9,9,color+'9c')
     }
   }
   g.restore();
   splash(g,feeding?152:130,feeding?841:853,(u-.286)/.24,.95);
   swim(g,fish);
   splash(g,feeding?171:151,feeding?841:853,(u-.534)/.212,1.1)
 }
 function feed(g,u){
   // The employee stands at (156,262), with the hand near the right shoulder.
   for(const release of [.045,.25,.57]){
     for(let j=0;j<7;j++){
       const p=(u-release-j*.009)/.128;
       const ex=183+j*4,ey=830+(j*7)%17;
       if(p>0&&p<=1){
         const x=round(181+(ex-181)*p+sin(p*PI)*j*3);
         const y=round(895+(ey-895)*p-(44+j*2)*4*p*(1-p));
         g.fillStyle='#9f4121';g.fillRect(x-1,y-1,5,5);
         g.fillStyle='#ffbf39';g.fillRect(x,y,3,3);
         g.fillStyle='#fffac9';g.fillRect(x,y,2,1)
       }else if(p>1&&p<1.62){
         g.fillStyle='#ffda56';g.fillRect(ex,ey,2,2)
       }
       if(j===2||j===6)ripple(g,ex,ey,p-1)
     }
   }
 }
 function draw(g,t,style,days=0,action,sky=window.StudioGallery?.sky){
   const stage=days>=15?3:days>=7?2:days>=3?1:0;
   const violet=style==='wisteria',key=stage+(violet?4:0);
   if(!scenes.has(key))scenes.set(key,build(violet,stage));
   const {water,bank,firefly,motes,flower,cream}=scenes.get(key);
   const feeding=action?.kind==='feed';
   const u=feeding||action?.kind==='koi'?clamp(action.u||0):0;
   Ambience.backdrop(g,W,73,t,sky||{phase:'night',weather:'clear'});
   g.save();g.translate(0,-top);
   g.drawImage(water,0,top);
   const jumper=school(g,t,stage,days,u,feeding,action?.fish);
   g.drawImage(bank,0,top);
   if(feeding&&u>0)feed(g,u);
   if(jumper)showcase(g,jumper,u,feeding);
   for(let j=0;j<motes.length;j++){
     const m=motes[j],x=round(m.x+8*cos(j+t*1.3)),y=round(754+(m.y+t*(5+j%5))%128);
     if(m.speck)g.drawImage(firefly,x-6,y-6);
     else{
       g.fillStyle=cream;g.fillRect(x,y,3,1);
       g.fillStyle=flower;g.fillRect(x+1,y+1,2,1)
     }
   }
   g.restore()
 }
 return {draw,species,portrait,fishFrame,swim,ripple}
})();
