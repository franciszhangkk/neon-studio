// Passive scene with one cosmetic pet bridge. The native app supplies shared
// geometry and a read-only team summary; pet input never enters task actions.
(() => {
'use strict';
const canvas=name=>document.querySelector('.'+name).getContext('2d');
const sky=canvas('sky'), g=canvas('floor');
const floor=new Image(), reduced=matchMedia('(prefers-reduced-motion: reduce)');
const pet=DesktopPets.create();
const office=DesktopOffice.create();
let state, timer, petLayoutKey='', petSnapshot, petReportKey='';
function reportPet(visible){
  const message={epoch:state?.petEpoch,visible:!!visible};
  if(visible&&petSnapshot){
    Object.assign(message,{rect:petSnapshot.rect,zones:petSnapshot.zones,
      region:petSnapshot.region,label:petSnapshot.label});
  }
  const key=JSON.stringify(message);
  if(key===petReportKey)return;
  petReportKey=key;
  window.webkit?.messageHandlers?.desktopPet?.postMessage(message);
}
// Geometry is supplied once by AppKit. Text, artwork and the native mouse
// regions share these point coordinates; neither orientation rotates the art.
function miniShell(c,layout,t){
 const rooms=layout.rooms, first=rooms[0]?.rect;
 if(!first)return;
 const r=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(Math.round(x),Math.round(y),Math.round(w),Math.round(h))};
 const minX=Math.min(...rooms.map(o=>o.rect[0])),maxX=Math.max(...rooms.map(o=>o.rect[0]+o.rect[2]));
 const minY=first[1],maxY=Math.max(...rooms.map(o=>o.rect[1]+o.rect[3]));
 const dark='#10182b',edge='#34405d',rim='#8497af';
 // Each floor has its own slab and pillars; the vertical shell is a small
 // building, while the horizontal shell shares one continuous roof garden.
 r(minX-6,minY-7,maxX-minX+12,maxY-minY+14,dark);
 r(minX-4,minY-5,maxX-minX+8,maxY-minY+10,edge);
 for(const {rect:[x,y,w,h]} of rooms){
   r(x-4,y-4,w+8,4,rim);r(x-4,y,w+8,3,'#3c506c');
   r(x-4,y+h,w+8,7,dark);r(x-4,y+h,w+8,2,'#8b9bac');
   r(x-4,y,4,h,'#29354f');r(x+w,y,4,h,'#29354f');
   r(x-3,y+4,1,h-8,'#8d9aa9');r(x+w+1,y+4,1,h-8,'#8d9aa9');
 }
 r(minX-7,maxY+7,maxX-minX+14,5,'#172239');
 r(minX-4,maxY+7,maxX-minX+8,1,'#61d7d1');
 // Roof deck, railing and planters are kept above the first floor so they
 // never overlap the notification anchors.
 const deck=minY-9;
 r(minX-8,deck,maxX-minX+16,6,dark);
 r(minX-7,deck,maxX-minX+14,2,'#a2acba');
 r(minX-5,deck+3,maxX-minX+10,2,'#41526b');
 for(let x=minX+4;x<maxX-4;x+=18){r(x,deck-13,2,13,'#283950');r(x,deck-12,1,10,'#8b9cab')}
 r(minX+3,deck-14,maxX-minX-6,2,'#7792a3');
 function planter(x,y,wide){
   r(x-wide/2,y-7,wide,8,'#281c2d');r(x-wide/2+1,y-6,wide-2,5,'#ac6e67');r(x-wide/2,y-8,wide,2,'#e5a891');
   for(let j=0;j<wide-3;j+=4){const h=7+(j*7)%9;
     r(x-wide/2+j+2,y-8-h,3,h,'#205341');r(x-wide/2+j+1,y-10-h,4,5,'#4d9e69');
     r(x-wide/2+j+2,y-11-h,2,3,j%8?'#a3cc7a':'#ff94ad')}
 }
 const [px,py,pw,ph]=layout.pet;
 // The reserved pet island remains free of plants and decorative machinery.
 for(const x of [minX+16,maxX-16])if(x<px-14||x>px+pw+14)planter(x,deck,23);
 if(maxX-minX>480)for(const x of [minX+(maxX-minX)*.28,minX+(maxX-minX)*.75])
   if(x<px-15||x>px+pw+15)planter(x,deck,32);
 r(px-3,py+ph-5,pw+6,5,'#355d63');r(px-4,py+ph-6,pw+8,2,'#92c8a7');
 // Small warm bulbs outline the roof without adding another animation loop.
 for(let x=minX+14;x<maxX-8;x+=28){
   if(x>=px-5&&x<=px+pw+5)continue;
   r(x,deck-5,1,5,'#14152b');r(x-1,deck-3,3,3,state.waiting?'#ffd464':'#ffe5b0');
 }
}

// Same amber desk lamp and room art as the full-size studio.
function glow(c,x,y,r,rgba){
  const gr=c.createRadialGradient(x,y,0,x,y,r);
  gr.addColorStop(0,rgba);gr.addColorStop(1,'rgba(255,142,45,0)');
  c.fillStyle=gr;c.fillRect(x-r,y-r,r*2,r*2);
}
function drawLamp(c,x,y,k,on=true) {
 c.save();c.translate(x,y);c.scale(k,k);
 if(on) {glow(c,0,-49,105,'rgba(255,160,44,.58)');glow(c,0,-3,62,'rgba(255,168,44,.52)')}
 const r=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)};
 r(-23,-7,46,9,'#160f21');r(-18,-10,36,10,'#64364a');r(-16,-9,32,4,'#f7944b');
 r(-6,-53,12,45,'#291934');r(-3,-53,6,45,'#d76b34');r(-3,-47,3,35,'#ffbd46');
 r(-11,-80,22,13,'#362232');r(-7,-77,14,11,'#ffa142');
 r(-21,-72,42,9,'#512036');r(-26,-64,52,10,'#512036');r(-31,-54,62,12,'#512036');
 r(-17,-69,34,9,'#ff8d2d');r(-22,-62,44,10,'#ffa532');r(-26,-55,52,9,'#ffd75c');
 r(-13,-65,6,12,'#ffe785');r(-27,-49,54,4,'#fffba9');r(-9,-45,18,6,'#fffbd2');
 c.restore();
}

const interior=document.createElement('canvas');
interior.width=1254;interior.height=616;
let artKey='';
function prepareFloor(rooms){
  const stamp=JSON.stringify(rooms.map(r=>[r.style,r.lamp]));
  if(stamp===artKey)return;
  const ctx=interior.getContext('2d');
  for(let i=0;i<3;i++){
    const r=rooms[i];
    const art=paintOfficeColumn(floor,i,r,{conference:false,team:[]},false);
    if(r?.lamp)drawLamp(art.getContext('2d'),173,405,.62);
    ctx.drawImage(art,0,112,418,616,i*418,0,418,616);
  }
  ctx.fillStyle='#11173628';ctx.fillRect(0,0,1254,616);
  artKey=stamp;
}

function signs(rooms,mini,width,layout){
  const boards=document.querySelector('.boards');
  boards.replaceChildren();
  function tag(parent,type,text){
    const el=document.createElement(type);el.textContent=text;parent.append(el);return el;
  }
  for(let i=0;i<(mini?layout.rooms.length:3);i++){
    const r=rooms[i], team=r?.team||[], working=team.filter(p=>p.state==='working');
    const approvals=team.filter(p=>p.state==='waiting'&&p.attention==='approval').length;
    const pending=team.filter(p=>p.state==='meeting'||p.state==='waiting').length-approvals;
    const mail=team.filter(p=>p.state==='delivery').length;
    const geometry=mini?layout.rooms[i]:null;
    const plate=tag(boards,'div','');
    plate.className='plate'+(team.length?'':' idle');
    if(geometry){
      const [x,y,w]=geometry.title;
      Object.assign(plate.style,{left:x+'px',top:y+'px',maxWidth:w+'px',width:w+'px'});
    }else plate.style.left=(i+.5)*100/3+'%';
    plate.style.setProperty('--tint',r?.tint||'#bbcce8');
    const fullTitle=r?r.title+(r.wing?' ('+(r.wing+1)+')':''):'空置';
    tag(plate,'b',fullTitle);plate.title=fullTitle;
    if(!r)continue;
    const statuses=[];
    if(approvals)statuses.push(approvals+' 待审批');
    if(pending)statuses.push(pending+' 待回应');
    if(mail)statuses.push(mail+' 待查收');
    if(working.length)statuses.push(working.length+' 人工作中');
    if(!mini&&width<610&&statuses.length>1)statuses.splice(1);
    const summary=tag(plate,'em',statuses.join(' · ')||'休息中');
    summary.title=statuses.join(' · ');
    const name=plate.querySelector('b');
    if(mini||name.scrollWidth>name.clientWidth||statuses.length>1){
      plate.classList.add('stack');
      if(summary.scrollWidth>summary.clientWidth)summary.textContent=statuses[0];
    }
    team.forEach((p,j)=>{
      if(p.state!=='working'||(mini&&!geometry.seats[j]))return;
      const el=tag(boards,'div','');el.className='activity';
      if(geometry){
        const [x,y]=geometry.seats[j].bubble;
        Object.assign(el.style,{left:x+'px',top:y+'px',maxWidth:Math.min(134,geometry.rect[2]*.44)+'px'});
      }else{
        el.style.left=(i*418+(j%2===0?110:308))*100/1254+'%';
        el.style.top=j<2?'62.5%':'37%';
      }
      if((mini?geometry.rect[2]:width/3)>=226)tag(el,'strong',p.name+' · ');
      const caption=tag(el,'span',p.say||p.label);
      el.title=p.name+' · '+(p.say||p.label);
      if(p.brief&&el.scrollWidth>el.clientWidth+1)caption.textContent=p.brief;
      if(el.scrollWidth>el.clientWidth+1)caption.textContent=p.label;
    });
  }
}
function drawMini(t,now,rooms,prefs,manager){
  const layout=state.miniLayout,ratio=Math.min(2,devicePixelRatio||1);
  const playing=!!state.playing&&!!state.interacting&&!document.hidden;
  petSnapshot=pet.step(now,{reduced:reduced.matches,playing});
  const activity=office.step(now,petSnapshot,{playing,reduced:reduced.matches,onEncounter:()=>pet.social(now)});
  if(activity.encounter)petSnapshot=pet.sample();
  const strokes=[];
  g.setTransform(ratio,0,0,ratio,0,0);
  g.clearRect(0,0,layout.width,layout.height);
  miniShell(g,layout,t);
  layout.rooms.forEach((geometry,i)=>{
    const [x,y,w,h]=geometry.rect;
    // The same single-office crop used by the horizontal miniature, laid out
    // independently for every floor. Art never stretches across a floor gap.
    g.drawImage(interior,i*418,0,418,384,x,y,w,h*384/425);
    g.drawImage(interior,i*418,342,418,39,x,y+h*384/425,w,h*41/425);
    const scale=w/418,team=rooms[i]?.team||[];
    geometry.seats.forEach(({foot:[sx,sy]},j)=>{
      const person=team[j];
      const reaction=[activity.activeGreeting,activity.encounter].find(e=>e?.room===i&&e.seat===j);
      const pose=reaction?.kind||(!person?'chair':['waiting','meeting'].includes(person.state)?'wait':person.state==='working'?(prefs.cute?'sit':'desktop'):'idle');
      let px=sx,py=sy;
      if(reaction?.kind==='pet'){
        const head=petSnapshot.zones.find(z=>z.part==='head')?.rect;
        if(head){
          const u=reaction.progress,dir=reaction.dir,factor=144/100*scale;
          const palmX=-42+5*Math.sin((u-.32)*Math.PI*9),palmY=-25+2.8*Math.cos((u-.32)*Math.PI*9);
          const targetX=petSnapshot.rect[0]+head[0]+head[2]/2,targetY=petSnapshot.rect[1]+head[1]+head[3]/2;
          const smooth=v=>{v=Math.max(0,Math.min(1,v));return v*v*(3-2*v)};
          const lean=smooth(u/.18)*smooth((1-u)/.18);
          // Step inward beside the kitten, align the animated palm with its
          // live head, then ease back to the unchanged workstation anchor.
          px+=(targetX+dir*palmX*factor-sx)*lean;
          py+=(targetY-palmY*factor-sy)*lean;
          strokes.push({x:px,y:py,h:144*scale,dir,u});
        }
      }
      g.save();g.translate(px,py);g.scale(scale,scale);
      g.fillStyle='#02092593';g.beginPath();g.ellipse(0,0,45,9,0,0,Math.PI*2);g.fill();
      const flair=!reaction&&person?.flair;
      drawCrew(g,0,0,144,person?.slot||0,WorkFlair.pose(flair,pose,prefs.cute),t+i*1.9+j,reaction?.dir||1,reaction?.progress,person?.source,false,prefs.cute);
      WorkFlair.draw(g,0,0,144,flair,t);
      g.restore();
    });
    // A manager walks in the lowest corridor in a tower, or across the
    // horizontal ground floor. Keeping one walker avoids cloned managers.
    if(manager&&((state.orientation==='vertical'&&i===layout.rooms.length-1)||state.orientation!=='vertical')){
      const route=state.orientation==='vertical'?418:1254;
      const travel=(t*67+100)%(2*(route-100));
      const walk=50+Math.min(travel,2*(route-100)-travel);
      if(state.orientation==='vertical'||Math.floor(walk/418)===i){
        const sx=x+(walk%418)*scale,sy=y+h*413/425;
        g.save();g.translate(sx,sy);g.scale(scale,scale);
        drawCrew(g,0,0,106,0,'walk',t,travel<route-100?1:-1,travel/63,manager,true,prefs.cute);g.restore();
      }
    }
  });
  DesktopPets.draw(g,t,petSnapshot);
  for(const stroke of strokes)WorkArt.strokeCat(g,stroke.x,stroke.y,stroke.h,stroke.dir,stroke.u);
  for(const event of [activity.activeGreeting,activity.encounter])if(event)DesktopOffice.drawCue(g,event,layout.rooms[event.room],reduced.matches);
  reportPet(state.interacting&&state.playing&&!document.hidden);
}
function draw() {
  clearTimeout(timer);timer=undefined;
  if (!state || !floor.naturalWidth) {reportPet(false);return;}
  const {mini,rooms=[],prefs={},manager}=state;
  prepareFloor(rooms);
  const now=performance.now(),t=reduced.matches?2:now*.001*(prefs.quick?1.5:1);
  g.imageSmoothingEnabled=false;
  if(mini){
    if(!state.miniLayout)return;
    drawMini(t,now,rooms,prefs,manager);
  }else{
    reportPet(false);
    g.setTransform(1,0,0,1,0,0);
    const w=Math.round(640*innerWidth/Math.max(1,innerHeight*.58));
    if(sky.canvas.width!==w) sky.canvas.width=w;
    if(!state.floating)Ambience.backdrop(sky,w,640,t,StudioCollection.skyAt(new Date(),prefs.weather),prefs.backdrop,788-w*.23);
    g.drawImage(interior,0,0);
    const shadow=(x,y)=>{g.fillStyle='#02092593';g.beginPath();g.ellipse(x,y,45,9,0,0,Math.PI*2);g.fill()};
    function seat(i,x,y,h,person){
      const pose=!person?'chair':['waiting','meeting'].includes(person.state)?'wait':person.state==='working'?(prefs.cute?'sit':'desktop'):'idle';
      shadow(x,y);drawCrew(g,x,y,h,person?.slot||0,WorkFlair.pose(person?.flair,pose,prefs.cute),t+i*1.9,1,undefined,person?.source,false,prefs.cute);
      WorkFlair.draw(g,x,y,h,person?.flair,t);
    }
    for(let i=0;i<3;i++){
      const team=rooms[i]?.team||[];
      for(let j=0;j<2;j++){
        const x=418*i+(j?296:122);seat(i*4+j+2,x,346,102,team[j+2]);seat(i*4+j,x,514,116,team[j]);
      }
    }
    if(manager){
      const d=(t*67+390)%2160,x=94+Math.min(d,2160-d);shadow(x,606);
      drawCrew(g,x,606,100,0,'walk',t,d<1080?1:-1,d/63,manager,true,prefs.cute);
    }
  }
  if(state.playing && !document.hidden){
    // Pet locomotion and touch responses use this existing scene loop. There
    // is no extra per-pet timer or global mouse listener.
    const remaining=Math.max(petSnapshot?.remaining||0,office.sample().remaining);
    timer=setTimeout(draw,reduced.matches?(remaining>0?Math.max(16,remaining):60000):state.lowPower?200:85);
  }
}
window.paintDesktop=scene=>{
  if(office.configure(scene))pet.cancelPlay?.(performance.now());
  if(!scene.mini){pet.reset();petLayoutKey='';petSnapshot=undefined;}
  if(scene.mini&&scene.miniLayout){
    const key=DesktopPets.geometryKey(scene.miniLayout,scene.orientation);
    if(key!==petLayoutKey){
      pet.configure(scene.miniLayout,scene.orientation);
      petLayoutKey=key;
    }
  }
  state=scene;
  const [x,y,width,height]=scene.room;
  document.body.hidden=false;
  document.body.classList.toggle('mini',scene.mini);
  document.body.classList.toggle('floating',!!scene.floating);
  document.body.classList.toggle('vertical',scene.mini&&scene.orientation==='vertical');
  document.body.classList.toggle('interacting',!!scene.interacting);
  Object.assign(document.querySelector('.building').style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});
  const ratio=Math.min(2,devicePixelRatio||1);
  const widthNeeded=scene.mini?Math.round(width*ratio):1254;
  const heightNeeded=scene.mini?Math.round(height*ratio):616;
  if(g.canvas.width!==widthNeeded)g.canvas.width=widthNeeded;
  if(g.canvas.height!==heightNeeded)g.canvas.height=heightNeeded;
  if(!scene.mini||scene.miniLayout)signs(scene.rooms||[],scene.mini,width,scene.miniLayout);
  draw();
};
window.interactDesktopPet=input=>{
  if(!state?.mini||!state.interacting)return false;
  const accepted=pet.input(input,performance.now());
  if(accepted){
    // Release must refresh the native zones even when reduced motion leaves
    // the same pose on screen: the receiver froze its geometry while held.
    if(input.type==='up'||input.type==='cancel')petReportKey='';
    draw();
  }
  return accepted;
};
window.findDesktopPet=()=>{
  if(!state?.mini||!state.interacting)return false;
  pet.find(performance.now());draw();return true;
};
window.interactDesktopOffice=input=>{
  if(!state?.mini||!state.interacting||!state.playing||document.hidden)return false;
  const now=performance.now();
  const accepted=office.input(input,now,()=>pet.throwBall(now));
  if(accepted)draw();
  return accepted;
};
window.desktopOfficeSnapshot=()=>office.sample();
window.desktopPetSnapshot=()=>petSnapshot?JSON.parse(JSON.stringify(petSnapshot)):null;
window.resetDesktopPet=()=>{pet.input({type:'cancel'},performance.now());draw()};
document.addEventListener('visibilitychange',draw);
window.addEventListener('cast-loaded',draw);
reduced.addEventListener('change',draw);
floor.onload=draw;
floor.src='floor.png';
})();
