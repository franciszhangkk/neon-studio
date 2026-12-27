// Local coordinates for a complete lower-floor bay. Only the floor layer
// is cached; titles, people and the four shared office chairs are live.
function drawCommons(g,mapArt,i,conference,occupied){
  'use strict';
  g.save();
  g.beginPath();g.rect(0,0,418,700);g.clip();
  g.imageSmoothingEnabled=false;
  const warm=i%2===1;
  const ink='#0b1028',gold='#ffae49',cream='#fff6c9';
  const light=conference?(warm?'#ff9970':'#5edaff'):(warm?'#ffb576':'#53ecce');
  const pale=warm?'#ffe8b4':'#cefffe';
  let seed=1973+i;
  const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
  function r(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
  function ramp(x,y,u,v,...colors){
    const p=g.createLinearGradient(x,y,u,v);
    colors.forEach((c,n)=>p.addColorStop(n/(colors.length-1),c));return p
  }
  const down=(y,h,...colors)=>ramp(0,y,0,y+h,...colors);
  const across=(x,w,...colors)=>ramp(x,0,x+w,0,...colors);
  function glow(x,y,w,h,c){
    g.save();g.translate(x,y);g.scale(w,h);
    const p=g.createRadialGradient(0,0,0,0,0,1);
    p.addColorStop(0,c);p.addColorStop(1,c.slice(0,7)+'00');
    r(-1,-1,2,2,p);g.restore()
  }
  function oval(x,y,w,h,c,stroke=0){
    g.beginPath();g.ellipse(x,y,w,h,0,0,2*Math.PI);
    if(stroke){g.lineWidth=stroke;g.strokeStyle=c;g.stroke()}else{g.fillStyle=c;g.fill()}
  }
  function line(c,width,...v){
    g.beginPath();g.moveTo(v[0],v[1]);
    for(let j=2;j<v.length;j+=2)g.lineTo(v[j],v[j+1]);
    if(width){g.lineWidth=width;g.strokeStyle=c;g.stroke()}else{g.closePath();g.fillStyle=c;g.fill()}
  }
  function bevel(x,y,w,h,b,c){
    line(c,0,x+b,y,x+w-b,y,x+w,y+b,x+w,y+h-b,x+w-b,y+h,x+b,y+h,x,y+h-b,x,y+b)
  }
  function led(x,y,w,h,c=light,core=pale){
    glow(x+w/2,y+h/2,w+13,h+12,c+'82');r(x,y,w,h,c);
    if(w>h)r(x+1,y,w-2,1,core);else r(x,y+1,1,h-2,core)
  }
  function grain(x,y,w,h,n){
    for(let j=0;j<n;j++)r(x+rand(w-8),y+rand(h),1+rand(8),1,rand(2)?'#ffffdc1d':'#11102825')
  }
  function trim(x,y,w,h){
    bevel(x,y,w,h,3,ink);
    bevel(x+1,y+1,w-2,h-2,2,down(y,h,'#8a90b2','#423e68','#282841','#171729'));
    r(x+4,y+2,w-8,1,'#e9edff4f');
    for(const u of [x+4,x+w-6]){
      r(u,y+5,2,2,ink);r(u,y+7,2,1,'#a9b2d5')
    }
  }
  function chevron(x,y){
    for(let j=0;j<2;j++){
      const v=y+6*j;
      line('#101931a6',3,x-7,v,x,v+4,x+7,v);
      line(light+'bb',1.5,x-7,v,x,v+4,x+7,v)
    }
  }
  function hall(){
    // Continue the polished floor already visible above the join. Its first
    // row is the lobby's last row, so the warm reflections meet exactly.
    for(let y=0;y<118;y+=26)g.drawImage(mapArt,i%2?834:418,710,418,26,0,y,418,26);
    if(i<4){
      g.save();
      for(let y=0;y<34;y++){
        g.globalAlpha=1-y/34;
        g.drawImage(mapArt,i*418,940-y,418,1,0,y,418,1)
      }
      g.restore()
    }
    r(0,0,418,118,down(0,118,'#111c3800','#19254534','#27375157','#090f2dba'));
    for(const y of [25,83]){
      r(0,y,418,1,'#121834b8');r(0,y+1,418,1,'#b9cdf24a');
      for(const x of [39,147,255,363]){
        r(x-9,y-1,18,3,'#121938');r(x-7,y,14,1,'#8dc5f8a1')
      }
    }
    for(let x=7;x<416;x+=19)r(x,54,7,2,'#c9e2ff30');
    r(0,109,418,9,down(109,9,'#14192a','#6a728b','#181f35','#0c1121'));
    for(const x of [3,356]){
      r(x,111,59,5,'#0b1126');
      for(let k=0;k<14;k++)r(x+2+k*4,112,2,3,'#657591')
    }
  }
  function entrance(x,w){
    // A floor-level opening through the header, never an overlay on a walker.
    const a=x-w/2,b=x+w/2;
    const end=conference?251:308;
    g.save();g.beginPath();g.rect(a,92,w,end-92);g.clip();
    if(conference){
      for(let y=92;y<end;y+=47)g.drawImage(mapArt,682,693,w,47,a,y,w,47);
      r(a,92,w,end-92,across(a,w,'#090c1abb','#344c763f','#405b8133','#344c763f','#090c1abb'))
    }else g.drawImage(mapArt,682,719,w,9,a,109,w,9);
    r(a,92,w,end-92,down(92,end-92,'#242e4400','#12172bba','#272c4d8b','#11153300'));
    for(const y of [108,118,135,177,218]){
      r(a,y,w,1,'#101a35');r(a,y+1,w,1,'#859bc455')
    }
    for(const u of [a,b-4]){
      r(u,113,4,end-113,ink);r(u+1,113,2,end-113,'#6e7599');
      led(u+1,119,2,43);led(u+1,190,2,29)
    }
    for(const y of [112,end-9])led(x-12,y,24,2);
    g.restore();
    glow(x,108,w,38,light+'39');chevron(x,94);
    for(const u of [a-3,b-3]){
      bevel(u,111,6,31,2,ink);led(u+2,115,2,21)
    }
  }
  function sides(){
    for(const x of [0,403]){
      g.drawImage(mapArt,431,301,15,365,x,118,15,549);
      r(x,118,15,549,warm?'#5c2f4380':'#25325792');
      r(x===0?15:401,118,2,549,ink);
      for(let y=146;y<660;y+=116){
        r(x+3,y,9,28,ink);led(x+6,y+3,3,22)
      }
    }
  }
  function base(){
    r(0,667,418,33,down(667,33,'#101531','#4b567a','#1b263d','#15172d','#090e1d'));
    trim(5,668,408,25);
    for(const x of [8,320]){
      r(x,673,90,14,'#101730');
      for(let k=0;k<21;k++)r(x+4+4*k,675,2,10,'#444c68')
    }
    for(const x of [105,283]){
      bevel(x,670,30,23,3,ink);r(x+3,672,24,16,'#474963');r(x+5,673,20,3,'#858ba2');
      led(x+5,684,20,2)
    }
    bevel(150,670,118,16,4,ink);r(157,674,104,8,'#2e354d');
    for(const x of [162,242])r(x,676,14,3,'#6874a2');
    led(184,676,50,3);
    r(0,696,418,4,'#090d20')
  }

  function emptyChair(x,y){
    const left=x<209;
    g.save();g.translate(x,y);g.scale(left?1:-1,1);
    oval(0,-2,26,6,'#08091b80');
    r(-4,-21,8,16,ink);r(-2,-18,4,11,'#808ca7');
    for(const dx of [-15,1,15]){
      line(ink,4,0,-9,dx,-4);line('#8894b4',1,0,-10,dx,-5);
      bevel(dx-3,-5,6,5,1,ink);r(dx-1,-4,3,2,'#68748a')
    }
    bevel(-17,-35,41,20,5,ink);
    bevel(-15,-34,37,14,4,down(-34,14,...(warm?['#cf6c62','#934559','#5d3045']:['#628dc2','#39477b','#242750'])));
    r(-10,-33,27,1,light);r(-7,-20,25,2,'#9199b9');
    bevel(-22,-63,20,44,5,ink);bevel(-20,-61,16,40,4,across(-20,16,'#32364e','#5f6383','#263050'));
    bevel(-14,-60,12,35,4,warm?'#a6494d':'#4d71aa');r(-8,-56,3,27,warm?'#d27362':'#79a1d5');
    r(-20,-50,2,18,light);
    line(ink,6,-9,-28,0,-22,10,-24,12,-36);
    line('#8794af',2,-8,-28,0,-22,10,-24,12,-36);
    bevel(-7,-39,24,6,2,ink);r(-4,-38,18,1,'#b7c6e1');
    g.restore()
  }
  function blossom(){
    // A small illuminated bonsai inlaid in the second conference table.
    bevel(146,326,126,146,15,'#180f27');bevel(148,328,122,142,14,'#d29169');
    bevel(149,329,120,140,13,down(329,140,'#3c2448','#683561','#36203c'));
    g.save();g.clip();
    for(let x=149;x<270;x+=7)r(x,331,2,135,'#cf915121');
    glow(209,391,77,70,'#ff418096');
    oval(209,390,49,49,'#fbac6e',1.5);oval(209,390,46,46,'#ffcf987a',.7);
    for(let k=0;k<88;k++)r(150+rand(118),337+rand(121),1+rand(2),1,'#ffe7b77b');
    for(let j=0;j<3;j++){
      oval(209,447-j*5,36-j*3,11,ink);oval(209,445-j*5,35-j*3,9,j===2?gold:'#9f5f6b');
      oval(209,443-j*5,34-j*3,8,'#ffda96',1)
    }
    glow(209,431,51,26,'#ffd67e77');
    for(let j=0;j<20;j++)r(186+rand(47),411+rand(13),1,15,down(412,24,'#ffe76400','#ffda897a'));
    oval(210,420,31,6,'#45192e');oval(209,418,30,5,'#ffb977');
    for(const [x,y,u,v] of [[170,379,184,395],[189,365,201,392],[218,360,210,389],[241,379,217,394],[234,365,219,388]]){
      const branch=[210,417,198,403,u,v,x,y];
      line('#36162d',7,...branch);line('#ae5560',4,...branch);line('#ffc194',1,...branch)
    }
    for(const [x,y,n] of [[173,379,16],[193,369,21],[219,363,17],[240,378,16],[214,382,14],[186,390,11]]){
      oval(x,y,n,8,'#813052');
      for(let j=0;j<35;j++){
        const u=x+rand(n*2)-n,v=y+rand(13)-9;
        r(u-2,v,5,4,'#e75685');r(u-1,v-2,4,3,'#fd94ac');
        r(u,v-2,2,1,'#fff3d5')
      }
    }
    for(let j=0;j<34;j++)r(158+rand(98),387+rand(45),2,2,'#ffbcb7');
    g.restore();
    for(const u of [155,261])for(const v of [335,460]){
      r(u,v,3,3,'#531d38');r(u+1,v,2,1,cream)
    }
  }
  function discussion(){
    g.drawImage(mapArt,1257,118,415,549,0,118,418,549);
    drawMeetingRoom(g,mapArt);
    if(warm){
      r(16,229,385,437,down(229,437,'#9c472f49','#8f344744','#8842355f'));
      // Replace the panoramic display with a sunset and warm the table rails.
      g.drawImage(mapArt,548,199,183,90,92,144,234,77);
      glow(212,211,103,41,'#ff934650');
      for(const x of [80,336])led(x,153,2,49,gold,cream);
      for(const x of [36,380])for(const y of [270,360,477,584])led(x,y,2,33);
      for(const x of [136,280])for(const y of [258,345,463,541])led(x,y,2,29);
      led(178,225,62,2);led(177,599,64,2);
      blossom()
    }
    sides();
    for(const x of [43,375])entrance(x,56);
    for(const side of [0,1]){
      const x=side?331:87;
      for(const y of [285,402,519,636]){
        glow(x,y-27,46,55,light+'14');
        r(x-11,y,22,1,light+'55');
        if(!occupied)emptyChair(x,y)
      }
    }
  }

  function plant(x,y,flowers=false){
    oval(x,y,18,4,'#1d172884');bevel(x-10,y-18,20,18,2,ink);
    r(x-8,y-17,16,15,across(x-8,16,'#8d5660','#fff4c3','#b48274','#7c5760'));
    r(x-11,y-18,22,3,'#ffe4b1');oval(x,y-17,9,2,'#493535');
    for(let j=-2;j<=2;j++){
      const dx=j*6,dy=31+rand(10)-Math.abs(j)*3;
      line('#1e3828',3,x,y-17,x+dx*.4,y-27,x+dx,y-dy);
      line('#b2d633',1,x,y-17,x+dx*.4,y-27,x+dx,y-dy);
      for(const d of [-1,1]){
        const a=x+dx,b=y-dy;
        line('#193831',6,a,b,a+d*4,b-3,a+d*9,b);
        line(j%2?'#6aa836':'#92bd24',4,a,b,a+d*4,b-3,a+d*9,b);
        line('#d4eb58',1,a,b-2,a+d*4,b-5,a+d*8,b-3)
      }
      if(flowers&&j%2===0){
        const u=x+dx,v=y-dy-4;
        r(u-4,v-2,9,5,'#ff6583');r(u-2,v-4,5,9,'#ff8db6');r(u-1,v-1,3,3,cream)
      }
    }
  }
  function wallUnit(x,side){
    g.save();g.translate(x,0);
    const base=warm?'#965145':'#357672';
    bevel(0,125,149,181,5,ink);
    bevel(2,127,145,176,4,across(2,145,'#595063',base,'#463853'));
    for(let u=6;u<144;u+=6)r(u,131,3,159,'#2b1c35aa');
    if(!warm){
      // Book stacks, seedling jars and a reading lamp from the library bay.
      g.drawImage(mapArt,side?1115:865,147,108,169,11,142,127,155);
      r(11,142,127,155,'#2460502c');
      for(const u of [8,138]){
        r(u,141,3,158,ink);r(u+1,144,1,153,'#dfb673')
      }
    }else if(side){
      // Hardware workbench and its pegboard.
      g.drawImage(mapArt,243,188,171,117,6,166,137,130);
      r(6,164,137,5,ink);led(47,166,55,2);
      for(let u=14;u<133;u+=12)r(u,151,6,5,'#c07c53')
    }else{
      // A magnetic planning board over flat files.
      bevel(8,150,133,108,5,ink);bevel(10,152,129,104,4,'#e9b88c');
      r(13,156,123,96,'#553c54');grain(13,156,123,96,800);
      for(let j=0;j<3;j++){
        const u=20+j*38;
        r(u,171,31,4,['#7bafff','#ff826a','#65e3ae'][j]);
        for(let k=0;k<(j===1?2:3);k++){
          const v=181+22*k;
          r(u+2,v+2,31,18,'#1f132f90');
          r(u,v,31,18,['#ffd184','#fff0c3','#92dbe5','#ec9daa'][(j+k)%4]);
          r(u+4,v+5,14+rand(9),2,'#855570');
          r(u+4,v+10,13,1,'#684c67');r(u+4,v+13,19,1,'#906574');
          r(u+14,v-1,4,3,'#da4c48')
        }
      }
      g.drawImage(mapArt,866,294,189,35,8,259,133,38);
      plant(115,269,true)
    }
    r(5,298,139,6,down(298,6,'#211933','#573f4d','#1a1732'));
    bevel(34,132,81,9,3,ink);led(40,136,69,3,gold,cream);
    glow(75,158,79,78,'#ffbc5763');
    led(37,303,75,2);
    for(const u of [3,141])for(const v of [138,283])r(u,v,3,4,'#d4b9ac');
    g.restore()
  }
  function outlet(x,y){
    bevel(x,y,34,16,3,ink);bevel(x+1,y+1,32,14,2,'#a59f9b');
    for(const u of [x+8,x+20]){
      oval(u,y+8,5,5,'#e5dede');r(u-2,y+6,1,4,ink);r(u+1,y+6,1,4,ink)
    }
    r(x+27,y+4,4,8,ink);r(x+28,y+5,2,3,'#47fade')
  }
  function cup(x,y){
    oval(x,y,11,4,'#32273877');oval(x+7,y-6,4,4,ink,3);oval(x+7,y-6,4,4,cream,1);
    bevel(x-7,y-14,15,15,3,ink);
    r(x-5,y-12,11,11,across(x-5,11,'#b58480',cream,'#ffdc96','#b66b37'));
    oval(x,y-12,7,3,cream);oval(x,y-12,5,2,'#6a3728');r(x-3,y-13,4,1,'#d58e4c');
    line('#fff7d791',1,x-2,y-17,x+1,y-21,x-1,y-24)
  }
  function lamp(x,y,d){
    g.save();g.translate(x,y);g.scale(d,1);
    // Task lights clamp to the outside of each bench.
    oval(0,0,13,4,ink);oval(0,-2,11,3,'#b4b6c8');
    line(ink,7,0,-3,-5,-28,14,-47,24,-47);
    line('#c9b9ac',3,0,-4,-5,-28,14,-47,24,-47);
    for(const [u,v] of [[-5,-28],[14,-47]]){
      oval(u,v,5,5,ink);oval(u,v,3,3,'#a59ba8');r(u-1,v-2,2,2,cream)
    }
    line(ink,0,11,-40,16,-51,30,-51,37,-40,37,-36,10,-36);
    line(warm?'#e98055':'#36c6b8',0,13,-40,17,-49,29,-49,34,-40);
    r(15,-45,12,2,pale);led(12,-39,23,3,gold,cream);
    line(down(-35,43,'#ffe99a72','#ffdb6b00'),0,12,-35,35,-35,48,8,4,8);
    glow(25,-31,35,35,'#ffc949a2');g.restore()
  }
  function laptop(x,y,n){
    // The display includes the live region (seat.x-31, seat.y-105).
    g.save();g.translate(x,y);
    const tint=warm?'#f68e93':'#6beac9';
    glow(0,0,63,37,tint+'50');
    oval(0,5,45,8,'#2616337f');
    bevel(-40,-45,80,47,4,ink);
    bevel(-38,-43,76,42,3,'#787e9a');
    r(-36,-41,72,38,'#10162f');r(-34,-39,68,34,down(-39,34,warm?'#46294b':'#123952','#131937'));
    r(-31,-36,32,3,tint);r(7,-36,22,2,'#8290b8');
    for(let j=0;j<6;j++){
      r(-31,-29+4*j,9+rand(20),1,j%3===0?'#ffd569':tint);
      r(-31,-28+4*j,6+rand(17),1,tint+'62')
    }
    if(n%2){
      for(let u=3;u<=29;u+=4){
        const h=4+rand(18);r(u,-8-h,3,h,tint);r(u,-8-h,3,2,cream)
      }
    }else{
      oval(17,-20,11,11,'#4d6489',4);
      g.beginPath();g.arc(17,-20,11,-1.57,n?2.8:1.75);g.strokeStyle=tint;g.lineWidth=4;g.stroke();
      r(13,-21,8,2,'#ebfeff')
    }
    for(let v=-39;v<-6;v+=3)r(-34,v,68,1,'#0b18302a');
    r(-2,-44,4,1,'#d3defe');
    line(ink,0,-40,0,40,0,44,16,43,19,-43,19,-44,16);
    line('#9ca8be',0,-38,1,38,1,42,16,-42,16);
    r(-34,3,68,9,'#29334b');
    for(let u=-32;u<31;u+=5)for(let v=4;v<11;v+=3)r(u,v,4,1,'#abc3dd');
    r(-9,12,18,4,'#777f9c');r(-41,16,82,1,'#d7ecff');
    r(27,17,5,1,tint);g.restore()
  }
  function bench(side,row){
    const x=side?247:21,y=row?526:375,seat=side?299:119;
    const top=warm?['#fff0c6','#e2b088','#f5d4a3']:['#def6e5','#97cbc4','#d3efdb'];
    glow(x+74,y+59,100,49,'#080a20c9');
    for(const u of [x+6,x+127]){
      bevel(u,y+18,17,51,2,ink);
      r(u+2,y+22,13,44,across(u+2,13,'#415065','#a3acb0','#515469'));
      r(u+4,y+53,9,7,'#343748')
    }
    r(x+18,y+39,116,10,ink);
    led(x+32,y+43,86,2);
    bevel(x,y+1,150,45,5,ink);
    bevel(x+1,y+2,148,41,4,down(y+2,41,'#bd9c7c','#725067','#4e3953'));
    bevel(x,y-7,150,47,4,ink);bevel(x+2,y-5,146,42,3,down(y-5,42,...top));
    grain(x+2,y-4,145,37,360);
    r(x+4,y+35,142,2,cream);
    r(x+4,y-5,142,6,'#37405a');
    for(const u of [x+6,x+116])r(u,y-4,27,2,'#abb9b7');
    bevel(seat-45,y+2,91,31,3,warm?'#976266':'#407274');
    laptop(seat,y+12,row*2+side);
    const outer=side?372:46;
    if(row===side){
      lamp(outer,y+7,side?-1:1);
      cup(outer+(side?-7:7),y+29)
    }else{
      plant(outer,y+17,warm);
      const u=outer+(side?-24:2);
      r(u,y+21,23,10,'#322941');r(u+1,y+20,21,9,'#f7ca59');
      r(u+1,y+20,21,2,'#ee8f43');r(u+4,y+24,13,1,'#91604f')
    }
  }
  function workroom(){
    if(warm){
      for(let v=118;v<667;v+=50)g.drawImage(mapArt,842,607,392,50,0,v,418,50);
      r(0,118,418,549,down(118,549,'#4717336c','#7934454a','#41264766'))
    }else{
      for(let v=118;v<667;v+=96){
        g.drawImage(mapArt,1307,251,300,96,0,v,300,96);
        g.drawImage(mapArt,1307,251,118,96,300,v,118,96)
      }
      r(0,118,418,549,across(0,418,'#12455c8a','#416e765c','#304c667a','#416e765c','#12455c8a'))
    }
    for(const x of [24,246]){
      bevel(x,319,148,331,8,'#0f102743');
      bevel(x+2,321,144,327,7,warm?'#f8c07950':'#89e3dd56');
      bevel(x+4,323,140,323,6,warm?'#562c41bc':'#1a4055c6');
      grain(x+4,323,140,323,1900)
    }
    for(const x of [176,240]){
      r(x,288,2,358,'#0f172aac');
      for(let y=328;y<651;y+=88)led(x,y,2,22)
    }
    // Separate long service rails link the outer ends of each pair of desks.
    for(const side of [0,1]){
      const x=side?353:21;
      bevel(x,399,44,156,5,ink);
      bevel(x+2,400,40,152,3,across(x+2,40,'#5d505b','#c8b698','#806e63'));
      r(x+4,409,35,130,'#4e3a43');
      for(let u=x+6;u<x+38;u+=4)r(u,411,2,125,'#835d51');
      outlet(x+5,444);
      if(!side)plant(x+22,495,true);
      else{
        for(let k=0;k<4;k++){
          r(x+7,486-k*7,30,8,ink);
          r(x+8,486-k*7,28,6,[light,'#d87267','#7484ae',gold][k]);
          r(x+11,488-k*7,25,3,cream)
        }
      }
      for(const row of [0,1])bench(side,row);
      const u=x+22;
      if(side===Number(warm))plant(u,638,warm);
      else{
        bevel(u-19,606,38,32,3,ink);
        r(u-17,608,34,28,across(u-17,34,'#67566b','#a89689','#564452'));
        r(u-15,613,30,4,ink);r(u-11,614,16,1,light);
        for(let k=0;k<3;k++)r(u-11,621+4*k,22,2,'#513e50');
        r(u-9,602,22,10,ink);r(u-8,603,20,8,'#efe4d2');
        r(u-5,605,14,1,'#9a8aa0');r(u-5,607,9,1,'#9a8aa0')
      }
    }
    sides();wallUnit(21,0);wallUnit(248,1);
    entrance(209,76);
    for(const x of [61,309])led(x,655,48,2)
  }

  r(0,0,418,700,ink);
  hall();
  if(conference)discussion();else workroom();
  base();
  g.restore()
}
