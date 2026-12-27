// Cosmetic office gestures. This model only reads the displayed staff and
// shares the scene clock; it has no task keys, storage, DOM or event listeners.
window.DesktopOffice=(()=>{
  'use strict';
  const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
  function create(){
    let scene=null,token='',clock=0,lastNow=null,wasPlaying=false,reduced=false;
    let greeting=null,encounter=null,nextEncounter=0;
    let counts={greetings:0,encounters:0,balls:0},turns=new Map();
    const enabled=()=>!!scene?.mini&&!!scene?.playing&&!!scene?.interacting;
    function clear(){greeting=null;encounter=null;nextEncounter=clock+1200;turns.clear();counts={greetings:0,encounters:0,balls:0};}
    function advance(now,playing=enabled()){
      if(!Number.isFinite(now))return;
      if(lastNow!==null&&playing&&wasPlaying)clock+=Math.max(0,now-lastNow);
      lastNow=now;wasPlaying=playing;
      if(greeting&&clock>=greeting.until)greeting=null;
      if(encounter&&clock>=encounter.until)encounter=null;
    }
    function sampleEvent(event){
      if(!event)return null;
      return {...event,progress:reduced?.5:clamp((clock-event.start)/(event.until-event.start)),remaining:Math.max(0,event.until-clock)};
    }
    function snapshot(){
      return {epoch:scene?.officeEpoch??0,activeGreeting:sampleEvent(greeting),encounter:sampleEvent(encounter),
        counts:{...counts},clock,reduced,remaining:Math.max(0,greeting?.until-clock||0,encounter?.until-clock||0)};
    }
    return {
      configure(next){
        const geometry=next.miniLayout;
        const key=JSON.stringify([next.officeEpoch,next.petEpoch,next.mini,next.orientation,
          geometry?.width,geometry?.height,(geometry?.rooms||[]).map(r=>r.rect)]);
        const changed=key!==token||scene?.interacting&&!next.interacting;
        scene=next;
        if(changed){token=key;clear();lastNow=null;wasPlaying=false;}
        return changed;
      },
      input(input,now,onBall){
        advance(now);
        if(!enabled()||!input||input.epoch!==(scene.officeEpoch??0))return false;
        if(input.type==='ball'){
          if(!onBall?.())return false;
          counts.balls++;return true;
        }
        if(input.type!=='greet'||!Number.isInteger(input.room)||greeting||encounter)return false;
        const geometry=scene.miniLayout?.rooms?.[input.room],team=scene.rooms?.[input.room]?.team||[];
        const seats=team.map((person,seat)=>({person,seat})).filter(p=>p.person&&geometry?.seats?.[p.seat]);
        if(!seats.length)return false;
        const turn=turns.get(input.room)||0,{person,seat}=seats[turn%seats.length];
        turns.set(input.room,turn+1);
        // Stable alternating gestures give repeated visits a little variety.
        // Urgent staff keep the shorter wave; the task state never changes.
        const kind=scene.prefs?.cute===false||person.state==='working'||person.state==='waiting'||person.state==='meeting'||turn%2===0?'hello':'sip';
        greeting={room:input.room,seat,kind,label:kind==='sip'?'举杯，陪你一会儿':'嗨，看到你啦',start:clock,until:clock+2200};
        counts.greetings++;nextEncounter=clock+4000;return true;
      },
      step(now,pet,options={}){
        reduced=!!options.reduced;
        const playing=enabled()&&options.playing!==false;
        advance(now,playing);
        if(encounter&&pet&&(pet.held||pet.ball||!['idle','social'].includes(pet.kind)))encounter=null;
        if(!playing||reduced||greeting||encounter||clock<nextEncounter||!pet||pet.region!=='desk'||
          pet.moving||pet.held||pet.ball||pet.kind!=='idle')return snapshot();
        const room=pet.room,geometry=scene.miniLayout?.rooms?.[room],team=scene.rooms?.[room]?.team||[];
        if(!geometry||!pet.rect?.every(Number.isFinite)||!pet.anchor?.every(Number.isFinite))return snapshot();
        const x=pet.rect[0]+pet.anchor[0],y=pet.rect[1]+pet.anchor[1];
        const nearest=geometry.seats.map((seat,i)=>({seat:i,foot:seat.foot,distance:Math.abs(seat.foot[0]-x)}))
          .filter(p=>team[p.seat]).sort((a,b)=>a.distance-b.distance)[0];
        if(!nearest||nearest.distance>Math.max(22,geometry.rect[2]*.12)||Math.abs(nearest.foot[1]-y)>geometry.rect[3]*.18)return snapshot();
        if(options.onEncounter?.()!==true)return snapshot();
        encounter={room,seat:nearest.seat,kind:'pet',label:'顺手摸摸，继续加油',dir:nearest.foot[0]<geometry.rect[0]+geometry.rect[2]/2?-1:1,
          start:clock,until:clock+2000};
        counts.encounters++;nextEncounter=clock+15000;
        return snapshot();
      },
      sample:snapshot,
      reset(){clear();lastNow=null;wasPlaying=false;}
    };
  }
  // Small visual feedback stays below the task anchors and does not create a
  // hit target. The native doorbell remains the only greeting click receiver.
  function drawCue(c,event,geometry,reduced=false){
    if(!event||!geometry?.seats?.[event.seat])return;
    const [sx,sy]=geometry.seats[event.seat].foot,[x,y,w,h]=geometry.rect;
    const fade=reduced?1:Math.min(1,event.progress*8,(1-event.progress)*8);
    const message=event.kind==='pet'?'摸摸～':event.kind==='sip'?'陪你喝一口':'嗨，你来啦';
    const cy=Math.min(y+h-8,sy+Math.min(21,h*.08)),maxWidth=Math.min(90,w*.54);
    c.save();c.globalAlpha*=Math.max(0,fade);
    c.font='600 10px -apple-system,"PingFang SC",sans-serif';
    const width=Math.min(maxWidth,c.measureText(message).width+14);
    const left=clamp(sx-width/2,x+30,Math.max(x+30,x+w-width-5));
    c.fillStyle='#151b34ed';c.beginPath();c.roundRect(left,cy-13,width,18,5);c.fill();
    c.strokeStyle=event.kind==='pet'?'#ffb9cf':'#c5b6ff';c.lineWidth=1;c.stroke();
    c.fillStyle=event.kind==='pet'?'#ffd7e5':'#e8e0ff';c.textAlign='center';c.textBaseline='middle';
    c.fillText(message,left+width/2,cy-4,width-8);c.restore();
  }
  return {create,drawCue};
})();
