// The same little objects appear behind the glass and in the project detail.
window.TrophyCabinet=(()=>{
  'use strict';
  const {round,sin,cos,PI}=Math, turn=PI*2;
  const items=[
    {id:'rocket',name:'晨星号火箭',note:'点火的一瞬间，蓝色尾焰照亮了舷窗。',color:'#FF805D'},
    {id:'reef',name:'口袋珊瑚海',note:'瓶里的小鱼每天绕着珊瑚巡游。',color:'#49E6E7'},
    {id:'cinema',name:'黄铜放映机',note:'转动胶片，墙上就有了第一束光。',color:'#FFBC58'},
    {id:'tree',name:'萤火树',note:'夜色渐深，小小的萤火落满枝头。',color:'#89ED97'},
    {id:'arcade',name:'霓虹街机',note:'摇杆回到原位，屏幕上的爱心还在跳。',color:'#FF82DA'},
    {id:'orrery',name:'袖珍星轨仪',note:'黄铜圆环里，藏着一座小小的太阳系。',color:'#B5A6FF'},
    {id:'furnace',name:'算力熔炉',note:'炉芯每一次跳动，都是灵感化作算力的火光。',color:'#FF7B54'},
    {id:'hourglass',name:'时间沙漏',note:'慢工出细活，每一粒金沙都记着专注的时长。',color:'#6BE7FF'},
    {id:'chalice',name:'交付金杯',note:'把一件件想法真正落地，奖杯就会越擦越亮。',color:'#FFD154'},
    {id:'lighthouse',name:'守夜灯塔',note:'凌晨的窗外很安静，但塔顶的光一直亮着。',color:'#FFBA66'},
    {id:'crest',name:'多线徽章',note:'不同平台的伙伴各展所长，在同张桌上并肩作战。',color:'#C29BFF'},
    {id:'crystal',name:'满楼水晶',note:'从天台到汤池，整栋工作室的灯火都藏在瓶中。',color:'#65F4DD'}
  ];
  const width=480,height=320,frames=24;
  const centers=[86,240,394],rows=[18,166];
  const ink='#190f24',gold='#ffbc52',honey='#fff49f',cream='#fffbe2';
  function plane(w,h){
    const c=document.createElement('canvas');c.width=w;c.height=h;return c
  }
  function brushes(g){
    const r=(x,y,w,h,col)=>{g.fillStyle=col;g.fillRect(x,y,w,h)};
    const dot=(x,y,col,w=1,h=1)=>r(round(x),round(y),w,h,col);
    function ramp(x,y,x2,y2,...colors){
      const p=g.createLinearGradient(x,y,x2,y2);
      colors.forEach((c,i)=>p.addColorStop(i/(colors.length-1),c));return p
    }
    const across=(x,w,...colors)=>ramp(x,0,x+w,0,...colors);
    const down=(y,h,...colors)=>ramp(0,y,0,y+h,...colors);
    function glow(x,y,w,h,col){
      g.save();g.translate(x,y);g.scale(w,h);
      const p=g.createRadialGradient(0,0,0,0,0,1);
      p.addColorStop(0,col);p.addColorStop(1,col.slice(0,7)+'00');
      r(-1,-1,2,2,p);g.restore()
    }
    function box(x,y,w,h,k,col){
      r(x,y+k,w,h-2*k,col);
      for(let i=0;i<k;i++){
        const a=k-i;
        r(x+a,y+i,w-2*a,1,col);r(x+a,y+h-1-i,w-2*a,1,col)
      }
    }
    function oval(x,y,a,b,col){
      for(let j=-b;j<=b;j++){
        const h=round(a*Math.sqrt(1-(j/(b+.25))**2));
        dot(x-h,y+j,col,2*h+1)
      }
    }
    function line(col,...v){
      for(let j=2;j<v.length;j+=2){
        const x=v[j-2],y=v[j-1],dx=v[j]-x,dy=v[j+1]-y;
        const n=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))));
        for(let i=0;i<=n;i++)dot(x+i*dx/n,y+i*dy/n,col)
      }
    }
    function poly(col,...v){
      const ys=v.filter((_,i)=>i%2);
      for(let y=Math.min(...ys);y<Math.max(...ys);y++){
        const stops=[];
        for(let i=0,j=v.length-2;i<v.length;j=i,i+=2){
          const a=v[j+1],b=v[i+1];
          if((a>y)!==(b>y))stops.push(round(v[j]+(v[i]-v[j])*(y-a)/(b-a)))
        }
        stops.sort((a,b)=>a-b);
        for(let i=0;i<stops.length;i+=2)dot(stops[i],y,col,stops[i+1]-stops[i]+1)
      }
      line(col,...v,v[0],v[1])
    }
    function spark(x,y,w,col=cream){
      x=round(x);y=round(y);
      glow(x,y,w*3,w*3,col+'7e');r(x-w,y,1+2*w,1,col);
      r(x,y-w,1,1+2*w,col);r(x,y,1,1,'#fff')
    }
    return {r,dot,box,oval,line,poly,spark,across,down,glow}
  }

  function rocket(b,a){
    const {r,box,line,oval,poly,glow,spark}=b;
    const f=round(1.6*sin(a*3));
    glow(12,28,13,11,'#159affbe');
    poly('#2574db',11,20,19,27,12,35,11,32,4+f,36-f,6,30,4,31);
    poly('#46eeff',12,22,18,27,12,32,13,29,7+f,33-f,9,28,6,28);
    poly(cream,12,22,17,26,11,29,13,26,9,27);
    poly(ink,10,19,17,16,22,25,18,30,10,23);
    line('#b6ddff',11,21,18,28);line('#717195',12,21,18,27);
    // Swept fins and an enamel nose cone.
    poly(ink,12,21,4,20,11,13,23,12,23,24,29,24,29,31,22,38,20,29);
    poly('#e4354b',6,19,12,14,22,13,16,19);line('#ff9965',7,18,12,14,20,13);
    poly('#cf2543',22,27,28,22,28,30,23,36);line('#ff6553',24,28,24,33);
    poly(ink,10,19,17,11,28,5,40,2,38,13,31,23,21,30);
    poly('#6175a1',12,19,18,12,28,6,39,3,37,13,30,22,21,28);
    poly('#c6d9eb',12,19,18,12,28,6,39,3,36,12,29,20,19,26);
    poly('#fff9e6',12,19,18,12,27,7,34,7,24,18,16,23);
    poly('#e6393b',27,6,39,3,36,14,33,10);
    poly('#ff7351',27,6,38,3,32,9);line('#ffbe7f',29,6,36,4);
    line('#803144',12,18,22,28);line(gold,14,17,23,26);
    oval(26,15,5,5,ink);oval(26,15,4,4,gold);oval(26,15,3,3,'#086caf');
    oval(25,14,2,2,'#46eaff');r(24,13,2,2,cream);r(28,16,1,1,cream);
    poly(ink,19,20,21,21,17,26,9,30,14,23);
    poly('#ff4a37',19,21,16,25,11,28,15,23);
    line('#ffb87b',12,27,16,23,18,22);
    spark(37,23,1+round(.5+.5*cos(a)),honey);spark(14,6,1,'#a8faff');
    box(7,10,2,2,0,gold)
  }

  function reef(b,a){
    const {r,box,line,oval,poly,glow,spark,across,down}=b;
    // Stopper, thick glass and a moving water line.
    box(17,1,14,10,2,ink);r(18,2,12,8,across(18,12,'#d97538','#ffc75f','#a5482f'));
    r(19,2,9,1,'#ffec9b');r(21,4,1,2,'#b75738');r(26,3,1,1,'#7d4439');
    const bottle=(k,c)=>poly(c,16+k,8,31-k,8,31-k,11,38-k,16,40-k,20,40-k,31,
      36-k,37-k,11+k,37-k,7+k,31,7+k,20,9+k,16,16+k,11);
    bottle(0,ink);bottle(1,'#94f8ff');bottle(2,down(8,27,'#16305a','#256393','#0d335f'));
    poly(down(16,20,'#40eff3','#007cc3','#1c4287'),10,18,37,18,38,21,38,30,34,35,13,35,9,30,9,21);
    for(let x=11;x<37;x++)r(x,17+round(sin(a+x*.41)),1,2,'#95ffff');
    line('#ffffff',11,16,16,13);r(11,20,2,5,'#b6ffff');r(11,26,1,2,cream);
    r(36,21,1,7,'#73cfee');line('#b1ffff',38,30,34,35,30,35);
    box(13,6,22,4,1,ink);r(14,7,20,2,across(14,20,'#fb9137','#fffebd','#d87427',honey));
    line(gold,17,10,24,12,32,10,37,15);oval(36,15,2,2,'#8c402e');oval(36,15,1,1,gold);
    poly('#eebc72',12,31,20,29,27,31,36,31,34,34,13,34);
    r(15,30,4,1,'#fff6be');r(22,32,3,1,'#fff6be');
    // A branched coral fan, two tufts of kelp and a striped clownfish.
    for(const x of [15,31]){
      line('#3acf97',x,31,x-2,26,x-1,24);line('#bdf59d',x,31,x+2,27)
    }
    for(const path of [[22,31,22,23,20,21],[22,27,17,24,17,21],[22,29,27,26,27,23],[18,25,15,25,14,23]]){
      line('#982253',...path.map((v,i)=>i%2?v:v+1));line('#ff5d79',...path);
      r(path[path.length-2],path[path.length-1],1,2,'#ffd2ba')
    }
    const x=round(27+3*sin(a)),y=round(21+sin(a*2));
    oval(x,y,3,2,'#b83532');oval(x,y,3,1,'#ff9b25');r(x+3,y-1,2,3,'#ff782d');
    r(x,y-1,1,3,cream);r(x-2,y,1,1,ink);r(x+1,y-1,1,1,gold);
    for(let i=0;i<4;i++){
      const f=(i/4+a/turn)%1;r(15+(i*13)%17,28-round(f*10),1,1,'#cfffff')
    }
    glow(24,33,10,3,'#19f9fb8f');spark(9,17,2);spark(39,29,1)
  }

  function cinema(b,a){
    const {r,line,box,oval,poly,glow,across,down}=b;
    for(const x of [12,25]){
      poly(ink,x,28,x+4,28,x+7,37,x+1,37);
      line('#b47955',x+1,29,x+3,36)
    }
    glow(39,24,10,11,'#fff8a07d');
    poly('#ffd5685e',34,22,46,16,46,31,34,26);
    poly('#fff6a17a',36,23,46,20,46,27,36,25);
    box(5,16,26,16,2,ink);box(6,17,24,13,2,down(17,13,'#58bdb5','#295067','#192642'));
    r(6,20,2,9,'#f19843');r(7,18,21,1,'#ffea93');r(10,21,12,7,ink);
    for(let x=11;x<22;x+=3){r(x,22,1,5,'#7cb7b5');r(x,22,1,1,cream)}
    r(24,22,4,2,gold);r(25,26,2,2,'#ff633c');
    box(29,20,7,8,1,ink);r(30,21,5,6,down(21,6,honey,'#c96d29','#582632'));
    box(34,17,5,14,1,ink);r(35,18,3,12,across(35,3,'#e99032',honey,'#ba5329'));
    r(38,20,1,8,cream);glow(39,23,6,11,'#ffdd59c5');
    const metal=across(4,30,'#be5d34','#ffdc68','#f29c38','#fff1a2','#a75530');
    for(const x of [10,26]){
      const y=x===10?11:10;
      oval(x,y,8,8,ink);oval(x,y,7,7,metal);oval(x,y,6,6,'#693539');oval(x,y,5,5,'#ffc469');
      for(let i=0;i<5;i++){
        const p=i*turn/5+a;
        oval(x+3.7*cos(p),y+3.7*sin(p),1,1,'#26172b')
      }
      oval(x,y,1,1,'#774030');r(x,y-1,1,1,cream);
      line(cream,x-5,y-5,x-3,y-7,x+2,y-7)
    }
    r(5,31,26,1,'#b16a38');r(8,32,20,1,ink);
    r(41,23,2,1,cream);r(44,20,1,1,honey);r(43,27,1,1,honey);
    glow(43,24,5+2*sin(a),5,'#fff391bc')
  }

  function tree(b,a){
    const {r,dot,poly,line,oval,spark,glow,down}=b;
    oval(24,34,14,4,ink);oval(24,33,13,4,down(29,9,'#ffcd75','#dd7135','#6f3131'));
    oval(24,32,12,3,'#124351');oval(24,31,10,2,'#5dab5c');
    poly(ink,14,33,21,27,20,23,15,17,23,20,26,12,28,20,35,16,28,24,26,28,32,32);
    poly('#904331',16,32,23,27,22,23,18,20,24,22,26,16,27,22,31,20,26,24,25,28,29,32);
    line('#fdb853',17,32,23,28,25,22,26,19);line('#ffdb65',26,25,29,22);
    line('#ca7e36',22,32,24,28,26,31,30,32);
    const k=round(sin(a));
    for(const [x,y,w,h] of [[11,17,8,5],[34,16,9,5],[17,11,9,5],[29,9,8,5],[22,16,7,4],[23+k,7,7,4]]){
      oval(x,y,w,h,'#112a33');oval(x,y,w-1,h-1,'#087060');
      oval(x-1,y-1,w-2,h-2,'#30be78');oval(x-1,y-2,w-3,h-3,'#94e453');
      line('#e7fd88',x-w+3,y-2,x-w+5,y-4,x+1,y-4);
      for(let j=0;j<14;j++){
        const v=y-2+(j*13+x)%5;
        dot(x-w+2+(j*7+y)%(2*w-4),v,j%3?'#dcff8759':'#093c4969',2)
      }
    }
    for(const [x,y] of [[10,21],[17,18],[24,10],[34,19],[38,13],[12,13],[28,15]]){
      glow(x,y,4,4,'#fdf645e1');r(x-1,y-1,2,2,honey);r(x,y,1,1,cream)
    }
    for(let j=0;j<9;j++){
      const x=round(23+17*cos(a+j*2.4)),y=round(21+8*sin(a+j*1.31));
      if(y>21)spark(x,y,j%3===0?1:0,honey)
    }
  }

  function arcade(b,a){
    const {r,box,line,oval,poly,glow,spark,down,across}=b;
    poly(ink,8,3,32,1,39,4,39,35,31,38,9,38,9,29,6,28,6,24,10,20,11,10,8,10);
    poly('#541568',31,4,38,5,38,34,31,37);line('#f381de',38,6,38,33,31,36);
    poly('#f24bbb',32,3,37,5,37,10,31,8);
    poly('#ffac31',34,14,37,12,35,19,37,18,33,26,34,21,32,22);
    r(10,3,22,7,down(3,7,'#ffa2f0','#e8299f','#ba1b64'));
    r(11,4,20,4,ink);
    const lit=round(2+2*sin(a));
    for(let i=0;i<5;i++){
      r(12+i*4,5,2,2,i===lit?cream:i%2?gold:'#ff57be');
      if(i===lit)glow(13+i*4,6,5,4,'#ffde7ec2')
    }
    r(12,10,19,12,'#916cff');r(13,10,17,11,'#081239');
    r(14,11,15,9,'#14234e');r(15,12,1,2,'#7ef8ff');r(16,11,2,1,'#7ef8ff');
    const y=round(12+.7*sin(a*2));
    for(const [i,row] of ['0110110','1111111','1111111','0111110','0011100','0001000'].entries()){
      for(let j=0;j<7;j++)if(row[j]==='1')r(18+j,y+i,1,1,i<4?'#ff4298':'#f82273')
    }
    r(19,y+1,1,1,cream);glow(21,15,9,7,'#fb359c83');
    poly('#2ac4fe',11,21,31,21,31,25,7,25);r(7,26,25,2,'#cf2275');r(8,26,22,1,'#ff73da');
    r(10,29,21,8,across(10,21,'#351949','#a338bc','#662582','#351949'));
    r(14,29,12,7,'#16162f');r(18,31,5,3,'#cd6223');r(19,32,3,1,honey);
    r(11,35,18,1,'#ee75e9');r(11,37,19,1,ink);
    const stick=14+round(1.6*sin(a));
    line(ink,14,24,stick,21);oval(stick,21,2,2,ink);oval(stick,21,1,1,'#ff4873');r(stick,20,1,1,cream);
    r(22,23,3,2,ink);r(22,23,3,1,gold);r(26,22,3,2,ink);r(26,22,3,1,'#ff4d91');
    spark(31,4,2);spark(9,25,1,'#54edff')
  }

  function orrery(b,a){
    const {r,dot,line,oval,box,glow,spark,down,across}=b;
    box(21,25,6,12,1,ink);r(22,26,4,10,across(22,4,'#ad652f',honey,'#934824'));
    box(14,33,20,5,2,ink);r(16,33,16,2,gold);r(15,35,18,2,'#a34f2c');r(17,35,8,1,honey);
    function orbit(theta,rx,ry,slant){
      const x=rx*cos(theta),y=ry*sin(theta);
      return [23+x*cos(slant)-y*sin(slant),17+x*sin(slant)+y*cos(slant)]
    }
    const rings=[[20,7,-.41],[15,9,.72],[13,13,0]];
    function arcs(front){
      for(const [i,ring] of rings.entries()){
        let prev=orbit(front?0:-PI,...ring);
        for(let k=1;k<=44;k++){
          const p=orbit(PI*(k/44+(front?0:-1)),...ring);
          line(ink,prev[0],prev[1]+1,p[0],p[1]+1);
          line(i===2?'#ffe88e':front?gold:'#b16a35',...prev,...p);prev=p
        }
      }
    }
    arcs(false);
    oval(23,17,7,7,'#6b2548');oval(23,17,6,6,down(11,12,honey,'#ff982a','#f64155'));
    glow(23,17,12,12,'#ff9739ce');oval(21,15,3,2,honey);
    r(20,14,2,1,cream);line('#ff673d',19,20,24,21,27,19);
    arcs(true);
    for(const [i,ring] of rings.entries()){
      const p=a*(i===1?-1:1)+i*2.2;
      const [x,y]=orbit(p,...ring).map(round);
      const col=['#6cefff','#ca88ff','#ff8480'][i];
      oval(x,y,3,3,ink);oval(x,y,2,2,col);
      line(['#2983d5','#7940cc','#bd264e'][i],x-1,y+1,x+1,y+1,x+2,y);
      dot(x-1,y-1,cream);
      if(i===1)line('#ecd5ff',x-4,y+2,x+4,y-2)
    }
    spark(10,6,1);spark(36,28,1,honey)
  }

  function furnace(b,a){
    const {r,box,oval,poly,line,glow,spark,across,down}=b;
    const pulse=round(1.5*sin(a*2));
    glow(24,18,16+pulse,14+pulse,'#ff7a3dc4');
    glow(24,17,10,9,'#5bf6ffb0');
    // Stepped crucible pedestal
    box(11,31,26,7,2,ink);
    r(13,32,22,2,across(13,22,'#8d462b',honey,'#ffac45','#823c26'));
    r(12,34,24,3,across(12,24,'#4d2430','#a35234','#3c1c28'));
    // Twin brass energy pillars & coils
    for(const x of [11,33]){
      box(x,11,5,21,1,ink);
      r(x+1,12,3,19,across(x+1,3,'#9e522e',gold,'#6b3124'));
      for(const y of [14,19,24])r(x,y,5,1,honey);
      r(x+1,9,3,3,ink);r(x+2,10,1,1,cream)
    }
    // Glass plasma chamber
    box(15,8,18,24,3,ink);
    box(16,9,16,22,2,down(9,22,'#192b4e','#271b3d','#4a1d2d'));
    // Animated plasma flame core
    poly('#ff5338',18,28,18,19,21,13+pulse,24,10-pulse,27,13+pulse,30,19,30,28);
    poly('#ffbc42',20,28,20,20,24,13-pulse,28,20,28,28);
    oval(24,22,4,5,'#4ef2ff');oval(24,21,2,3,cream);
    // Chamber cap & glass sheen
    box(16,5,16,5,2,ink);r(17,6,14,3,across(17,14,'#a95730',honey,'#df8534'));
    r(22,3,4,3,ink);r(23,4,2,1,'#7df8ff');
    line('#c8ffff99',18,11,18,24);r(30,13,1,8,'#ffd39980');
    // Rising embers
    for(let i=0;i<5;i++){
      const p=((i/5+a/turn)%1);
      const ex=round(20+(i*7)%9+sin(a+i)*1.5),ey=round(27-p*18);
      r(ex,ey,1,1,i%2?'#8efaff':honey)
    }
    spark(9,13,1,'#ffbe6b');spark(39,10,1+round(.5+.5*cos(a)),'#7ff8ff')
  }

  function hourglass(b,a){
    const {r,box,poly,line,oval,glow,spark,across,down}=b;
    // Top & bottom ornate brass caps
    box(11,3,26,5,2,ink);r(12,4,24,3,across(12,24,'#914b2c',honey,'#e99b3c','#7d3b27'));
    r(15,2,18,2,ink);r(16,2,16,1,cream);
    box(11,32,26,6,2,ink);r(12,33,24,4,across(12,24,'#874428',honey,'#d98834','#6d3222'));
    r(13,36,22,1,'#532325');
    // Side brass struts
    for(const x of [13,33]){
      r(x,8,2,24,ink);r(x,8,1,24,gold);
      r(x-1,19,4,2,ink);r(x,19,2,1,honey)
    }
    // Hourglass crystal bulbs
    poly(ink,16,8,32,8,31,15,26,20,31,25,32,32,16,32,17,25,22,20,17,15);
    poly(down(8,24,'#255482','#142c54','#1d4675'),17,9,31,9,30,15,25,20,30,25,31,31,17,31,18,25,23,20,18,15);
    // Upper sand level + lower growing pyramid
    const drip=(a/turn)%1;
    poly('#f7b541',19,12,29,12,28,15,24,19,20,15);
    r(20,12,8,1,honey);
    poly('#e89931',18,31,30,31,27,26,24,24,21,26);
    poly(honey,21,30,27,30,24,25);
    // Falling stream of golden sand
    r(24,19,1,7,honey);
    for(let i=0;i<3;i++){
      const sy=20+round(((drip+i/3)%1)*5);
      r(24,sy,1,1,cream)
    }
    // Center waist ring & glass highlights
    r(21,19,6,2,ink);r(22,19,4,1,gold);
    line('#b8fbff',18,10,19,14);line('#b8fbff',18,26,18,30);
    r(29,11,1,3,'#88e7ff88');
    glow(24,20,11,13,'#ffd66b68');
    spark(8,16,1,'#8df8ff');spark(39,23,1+round(.5+.5*sin(a)),honey)
  }

  function chalice(b,a){
    const {r,box,poly,line,oval,glow,spark,across,down}=b;
    glow(24,16,17,14,'#ffca4494');
    // Winged handles
    poly(ink,14,10,7,11,6,17,11,21,16,20,16,18,11,18,9,15,10,13,14,13);
    poly(gold,14,11,8,12,8,16,12,19,15,19,15,18,11,17,10,15,11,13,14,12);
    poly(ink,34,10,41,11,42,17,37,21,32,20,32,18,37,18,39,15,38,13,34,13);
    poly(gold,34,11,40,12,40,16,36,19,33,19,33,18,37,17,38,15,37,13,34,12);
    // Cup bowl
    poly(ink,13,6,35,6,34,18,29,24,19,24,14,18);
    poly(across(14,20,'#b55d27','#ffc446',cream,'#f2a031','#8a3d24'),14,7,34,7,33,17,28,23,20,23,15,17);
    r(14,7,20,2,honey);r(16,7,9,1,cream);
    // Stem & stepped base
    box(21,23,6,8,1,ink);r(22,24,4,6,across(22,4,'#a85626',honey,'#873e24'));
    box(15,30,18,4,1,ink);r(16,31,16,2,across(16,16,'#a35125',honey,'#d47f2d'));
    box(12,33,24,5,2,ink);r(13,34,22,3,across(13,22,'#512332','#7b3746','#3a1828'));
    r(16,35,16,1,gold);
    // Center neon gem star
    poly(ink,24,10,28,14,24,18,20,14);
    poly('#46f0ff',24,11,27,14,24,17,21,14);
    r(23,13,2,1,cream);
    // Animated laurel glints
    const gleam=round(14+((a/turn)*20)%20);
    r(gleam,9,2,1,cream);
    spark(11,6,1+round(.5+.5*sin(a)),honey);
    spark(37,8,1+round(.5+.5*cos(a)),cream);
    spark(24,3,1,'#7df8ff')
  }

  function lighthouse(b,a){
    const {r,box,poly,line,oval,glow,spark,across,down}=b;
    // Sweeping searchlight beams
    const sweep=sin(a)*5;
    poly('#ffe68a44',24,10,4,4+sweep,4,16+sweep,24,13);
    poly('#ffe68a44',24,10,44,4-sweep,44,16-sweep,24,13);
    poly('#fff8c466',24,10,8,7+sweep*.6,8,13+sweep*.6,24,12);
    poly('#fff8c466',24,10,40,7-sweep*.6,40,13-sweep*.6,24,12);
    // Moonlit sea & rocky reef base
    oval(24,35,16,3,'#14355e');oval(24,34,14,2,'#266899');
    poly(ink,10,34,14,29,21,28,28,28,35,30,38,34);
    poly('#46516d',11,34,15,30,22,29,28,29,34,31,37,34);
    r(16,30,9,1,'#7889ab');
    // Striped lighthouse tower
    poly(ink,18,14,30,14,32,30,16,30);
    poly(across(17,14,'#d8dee8','#fffdf2','#bcc8db'),19,15,29,15,31,29,17,29);
    // Red signal bands
    poly('#e3444b',18,19,30,19,30,22,18,22);
    poly('#d43442',17,25,31,25,31,28,17,28);
    r(22,20,4,1,'#ff877c');r(22,26,4,1,'#ff7a70');
    // Door & tiny warm window
    r(23,26,2,3,ink);r(23,27,2,2,'#ffcf6e');
    r(23,16,2,2,ink);r(23,16,1,1,honey);
    // Gallery deck & glowing lantern room
    r(16,13,16,2,ink);r(17,13,14,1,gold);
    box(19,8,10,6,1,ink);r(20,9,8,4,down(9,4,cream,honey,'#ffac3b'));
    glow(24,11,11,9,'#ffd966d0');
    // Roof dome & finial
    poly(ink,18,8,24,3,30,8);poly('#d93848',20,8,24,4,28,8);
    r(24,2,1,2,gold);
    spark(11,6,1,'#9fe6ff');spark(37,5,1,honey)
  }

  function crest(b,a){
    const {r,box,poly,line,oval,glow,spark,across}=b;
    // Pedestal stand
    box(15,33,18,5,2,ink);r(16,34,16,3,across(16,16,'#6b3d6d','#b378d6','#482654'));
    r(22,28,4,6,ink);r(23,29,2,4,gold);
    // Outer brass compass ring
    oval(24,18,13,13,ink);oval(24,18,12,12,'#8d5736');
    oval(24,18,11,11,gold);oval(24,18,9,9,ink);
    oval(24,18,8,8,'#1a1736');
    // Four-point crest star
    poly(ink,24,4,27,14,37,18,27,22,24,32,21,22,11,18,21,14);
    poly('#ffcf62',24,6,26,15,35,18,26,21,24,30,22,21,13,18,22,15);
    poly(cream,24,8,25,16,32,18,25,20,24,28,23,20,16,18,23,16);
    // Center glowing diamond core
    glow(24,18,10,10,'#b388ffbe');
    oval(24,18,4,4,ink);oval(24,18,3,3,'#9e7aff');r(23,17,2,2,cream);
    // Four orbiting AI platform nodes
    const cols=['#ffb954','#5ceeff','#ff7eb6','#7ff5a8'];
    for(let i=0;i<4;i++){
      const th=a+i*PI/2;
      const nx=round(24+15*cos(th)),ny=round(18+11*sin(th));
      glow(nx,ny,5,5,cols[i]+'a0');
      oval(nx,ny,3,3,ink);oval(nx,ny,2,2,cols[i]);r(nx-1,ny-1,1,1,cream)
    }
    spark(8,7,1,'#7df8ff');spark(40,28,1,honey)
  }

  function crystal(b,a){
    const {r,box,poly,line,oval,glow,spark,across,down}=b;
    // Wooden & brass bell-jar base
    box(9,32,30,6,2,ink);
    r(10,33,28,2,across(10,28,'#8e482b',honey,'#e6983b','#773824'));
    r(11,35,26,2,across(11,26,'#471f2e','#7d3b46','#361726'));
    // Glass bell dome
    poly(ink,11,32,11,15,15,8,21,5,27,5,33,8,37,15,37,32);
    poly(down(6,26,'#18365b','#132245','#1b2f57'),12,31,12,15,16,9,21,6,27,6,32,9,36,15,36,31);
    // Miniature 5-story neon studio tower inside
    box(16,12,16,19,1,ink);
    r(17,13,14,17,down(13,17,'#2c3c66','#1e2a4b','#151d36'));
    // 5 lit floor strips (rooftop garden, cat, cafe, games, spa)
    const floors=[
      {y:14,c:'#88f09c'},
      {y:17,c:'#ffbe73'},
      {y:20,c:'#ffe28a'},
      {y:23,c:'#ff7ed8'},
      {y:26,c:'#5cf0ff'}
    ];
    for(const [idx,fl] of floors.entries()){
      r(18,fl.y,12,2,fl.c);
      r(21,fl.y,1,2,'#1e2742');r(26,fl.y,1,2,'#1e2742');
      if((idx+round(a*2))%5===0)r(19,fl.y,2,1,cream)
    }
    // Rooftop neon beacon & tiny garden tree
    r(17,11,14,2,'#46c485');r(23,8,2,4,ink);r(23,8,2,2,'#65f4dd');
    glow(24,9,8+round(sin(a*2)),7,'#65f4ddc0');
    // Dome glass reflection & crown
    line('#c8ffff',14,15,16,10,20,8);r(14,18,1,8,'#9fefff88');
    r(34,17,1,9,'#86d8ff55');
    r(22,3,4,3,ink);r(23,4,2,1,honey);
    glow(24,22,14,12,'#65f4dd50');
    spark(9,10,1,'#7df8ff');spark(39,14,1+round(.5+.5*sin(a)),honey)
  }

  const artists=[rocket,reef,cinema,tree,arcade,orrery,furnace,hourglass,chalice,lighthouse,crest,crystal];
  const cells=new Map(),dimCells=new Map();
  function artwork(type,t,dim=false){
    const i=((round(t*10)%frames)+frames)%frames,key=type*frames+i;
    const cache=dim?dimCells:cells;
    if(cache.has(key))return cache.get(key);
    if(!dim){
      const art=plane(96,80),g=art.getContext('2d');
      g.scale(2,2);
      artists[type](brushes(g),i/frames*turn);
      cells.set(key,art);return art
    }
    // Unlit frosted silhouette for locked 0-star achievement trophies
    const src=artwork(type,0,false);
    const sil=plane(96,80),g=sil.getContext('2d');
    g.drawImage(src,0,0);
    g.globalCompositeOperation='source-in';
    const grad=g.createLinearGradient(0,0,0,80);
    grad.addColorStop(0,'#425175');
    grad.addColorStop(.55,'#252e4a');
    grad.addColorStop(1,'#14192c');
    g.fillStyle=grad;g.fillRect(0,0,96,80);
    g.globalCompositeOperation='source-atop';
    g.globalAlpha=.22;g.drawImage(src,0,0);
    g.globalAlpha=1;g.globalCompositeOperation='source-over';
    dimCells.set(key,sil);return sil
  }
  function portrait(g,t,slot){
    if(!artists[slot?.type])return;
    g.clearRect(0,0,96,80);
    g.drawImage(artwork(slot.type,t,slot.level===0),0,0)
  }

  // Baked woodgrain, recessed velvet backs, bevels, hinges and lamp shades.
  function cabinet(){
    const base=plane(width,height),g=base.getContext('2d');
    const {r,box,poly,line,glow,across,down}=brushes(g);
    let seed=41;
    const rand=n=>Math.floor(n*((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296));
    const brass=['#70372a','#ffb449','#fff1a0','#b46b32','#753526'];
    const wood=['#271225','#884531','#5e2b2b','#36202b','#180e1e'];
    box(0,0,480,320,5,ink);box(2,2,476,316,3,across(2,476,...wood));
    for(let j=0;j<450;j++)r(3+rand(454),5+rand(307),3+rand(18),1,'#ffba8930');
    for(const y of [2,150,298]){
      box(2,y,476,17,3,ink);
      box(3,y+1,474,15,2,down(y,14,...wood));
      for(let j=0;j<220;j++)r(5+rand(422),y+4+rand(9),1+rand(44),1,j%3?'#ff8f6520':'#180b1d30');
      r(5,y+2,470,3,down(y+2,3,...brass));r(7,y+12,466,2,'#c57243');
      for(const x of [9,163,317,471]){
        box(x-6,y+2,12,12,2,'#39212a');
        box(x-5,y+3,10,10,2,down(y+3,10,...brass));
        r(x-2,y+6,4,4,'#7d3f28');r(x-1,y+6,2,2,honey)
      }
      for(const x of centers){
        for(const s of [-1,1]){
          line('#db925d',x+s*8,y+8,x+s*28,y+8,x+s*32,y+6);
          r(x+s*35,y+6,2,2,'#ffbe69')
        }
        poly('#b46934',x-6,y+8,x,y+3,x+6,y+8,x,y+13);
        poly('#ffe49b',x-3,y+8,x,y+5,x+3,y+8,x,y+11)
      }
    }
    for(const y of rows){
      for(const x of [9,163,317,471]){
        r(x-7,y,14,132,across(x-7,14,...wood));
        r(x-5,y,2,132,'#bc7045');r(x+2,y,2,132,'#944830');
        for(const pos of [y,y+122])r(x-7,pos,14,10,down(pos,10,...brass))
      }
      for(const x of centers){
        g.save();g.translate(x,y);
        r(-70,0,140,132,ink);
        box(-68,2,136,128,5,down(2,128,'#af6643','#482328','#341a25','#bd7547'));
        box(-66,4,132,124,4,down(4,124,'#1a1021','#342037','#211833','#111324'));
        r(-63,9,126,102,across(-63,126,'#0d091636','#732f281e','#0d091636'));
        for(let k=0;k<36;k++)r(-61+rand(118),15+rand(94),1,1,'#ffe8a634');
        for(const s of [-1,1]){
          r(s*65,9,1,110,'#ffd18575');r(s*62,11,1,104,'#ff995f38');
          line('#9a563a',s*62,25,s*62,19,s*49,6,s*42,6);
          line('#ffd081',s*64,27,s*64,21,s*49,6);
          line('#e79557',s*62,106,s*62,112,s*50,124);
          r(s*58,12,2,2,'#ffe4b1')
        }
        // Spotlight fades into the side walls, above the dark floor.
        poly(down(9,100,'#ffe7a742','#ffb85c0c'),-16,10,16,10,60,110,-60,110);
        glow(0,17,59,77,'#ffb15484');glow(0,10,38,19,'#ffac27e0');
        box(-23,3,46,8,2,ink);r(-21,4,42,5,down(4,5,...brass));
        r(-18,9,36,2,'#ffb750');r(-16,9,32,1,cream);
        r(-64,110,128,17,down(110,17,'#281624','#573039','#211024'));
        line('#a3674e',-65,111,65,111);
        glow(0,109,60,16,'#ff99435c');
        g.restore()
      }
    }
    r(7,314,466,3,down(314,3,...brass));return base
  }

  function stars(b,level,maxStars=3,readyStars=0,phase=0){
    const {r,glow}=b;
    const step=maxStars===4?16:18,start=maxStars===4?-24:-18;
    const pulse=.55+.45*sin(phase*2.2);
    for(let j=0;j<maxStars;j++){
      const x=start+j*step,on=j<level,ready=!on&&j<readyStars;
      if(on)glow(x,117,10,9,maxStars===4&&level>=4?'#65f4ddaa':'#ffc02b9a');
      else if(ready)glow(x,117,round(8+3*pulse),round(7+2*pulse),'#ffd96699');
      for(const [i,w] of [0,0,1,1,5,4,3,2,3,3].entries()){
        const col=on?(i<5?honey:i<8?'#ffc043':'#e78229'):
          ready?(pulse>.6?(i<5?'#fff2b2':'#ffbf47'):'#b98645'):'#5b3d42';
        r(x-w,112+i,1+w*2,1,col)
      }
      r(x,120,1,2,'#422431');r(x-1,121,3,1,'#422431')
    }
  }
  const tierColors=['#5d6988','#ffaa6b','#9ed4ff','#ffd766','#65f4dd'];
  let base;
  function draw(g,t,slots,selected=-1,compact=false){
    base??=cabinet();
    g.save();g.imageSmoothingEnabled=compact;g.drawImage(base,0,0);
    const b=brushes(g),{r,box,line,oval,glow,down,across,spark}=b;
    for(let i=0;i<6;i++){
      const slot=slots?.[i],filled=!!artists[slot?.type],picked=selected===i;
      const phase=t*2.6+i;
      g.save();g.translate(centers[i%3],rows[Math.floor(i/3)]);
      if(picked){
        for(const s of [-1,1]){
          r(65*s,9,2,114,'#ffcf75');r(63*s,16,1,99,'#ffb23e');
          r(-59,s<0?5:126,118,2,'#ffe29d')
        }
        glow(0,68,76,75,'#ffad3873')
      }
      if(filled){
        const item=items[slot.type],maxStars=slot.maxStars||3;
        const level=Math.max(0,Math.min(maxStars,slot.level??(maxStars===3?1:0)));
        const readyStars=Math.max(level,Math.min(maxStars,slot.readyStars??level));
        const canLight=readyStars>level;
        const accent=maxStars===4?tierColors[level]:(slot.color||item.color);
        if(level===0){
          r(-64,10,128,99,canLight?'#0b0d2044':'#0b0d2080');
          if(canLight)glow(0,58,58,54,'#ffd16658');
          box(-49,102,98,22,5,ink);
          box(-47,104,94,18,4,down(104,18,canLight?'#b58b55':'#5c607a',canLight?'#6b4832':'#33354a','#1c1b2c',canLight?'#8a633b':'#454861'));
          box(-43,107,86,15,3,across(-43,86,'#2b2236','#1a1729','#2e243a'));
          oval(0,103,44,4,'#120f21');r(-39,102,78,2,canLight?'#ffd269':'#4d5773');
          for(const s of [-1,1]){r(s*38-1,114,3,3,canLight?gold:'#676e88');r(s*38,114,1,1,canLight?cream:'#98a2bd')}
          stars(b,0,maxStars,readyStars,phase);
          g.drawImage(artwork(slot.type,t,true),-56,10,112,94);
          if(canLight){
            for(let j=0;j<3;j++){
              const k=sin(phase+2.2*j);
              if(k>.15)spark((j%2?1:-1)*(35+6*(j%2)),28+(j*31+i*11)%58,round(1+k*2),honey)
            }
          }
        }else{
          glow(0,67,61,58,accent+'68');
          glow(0,100,48,15,accent+'9c');
          box(-49,102,98,22,5,ink);
          box(-47,104,94,18,4,down(104,18,level>=4?'#b7fff2':'#ffe693',level>=4?'#3db3a9':'#bb6e30','#56292f',level>=4?'#73f2dc':'#ffb246'));
          box(-43,107,86,15,3,across(-43,86,'#4b2230','#29182a','#542634'));
          oval(0,103,44,4,'#120f21');r(-39,102,78,2,accent);
          glow(0,102,39,4,accent+'a8');
          for(const s of [-1,1]){r(s*38-1,114,3,3,gold);r(s*38,114,1,1,cream)}
          stars(b,level,maxStars,readyStars,phase);
          const hover=slot.type===0||slot.type===5||slot.type===10?round(2*sin(phase)):0;
          g.drawImage(artwork(slot.type,t,false),-56,10+hover,112,94);
          for(let j=0;j<level+(picked?3:0)+(canLight?2:0);j++){
            const k=sin(phase+2.4*j);
            if(k>.22)spark((j%2?1:-1)*(39+5*(j%3)),25+(j*43+i*13)%63,round(1+k*(picked?3:1)),level>=4&&j%2?'#8efcf0':honey)
          }
        }
        if(canLight&&!compact){
          const bx=49,by=18,bp=1+round(.5+.5*sin(phase*2));
          glow(bx,by,12,12,'#ffd863b8');
          spark(bx,by,bp+1,honey)
        }
      }else{
        r(-64,10,128,99,'#0b0d205c');
        box(-39,104,78,15,4,ink);box(-37,105,74,12,4,down(105,12,'#885640','#432734','#27172b'));
        r(-31,107,62,1,'#b78353');r(-9,111,18,1,'#b37b55')
      }
      if(!compact){
        line('#ffffea4a',-62,55,-62,25,-53,16);
        line('#ffffea27',44,11,22,54);line('#ffffea17',49,11,29,51);
        line('#fff4dc3e',61,74,61,103,57,107)
      }
      if(picked){
        for(const s of [-1,1]){
          const y=round(66+44*sin(phase+s));
          glow(65*s,y,9,33,'#ffb83fce');
          r(65*s,y-8,2,16,cream);
          spark(65*s,y,3,honey)
        }
      }
      g.restore()
    }
    g.restore()
  }
  function hit(x,y){
    const col=centers.findIndex(cx=>Math.abs(x-cx)<70);
    const row=rows.findIndex(top=>y>=top&&y<top+132);
    return col<0||row<0?-1:row*3+col
  }
  return {items,draw,portrait,hit}
})();
