// Cosmetic desktop companion. The owner supplies one clock and geometry;
// neither roaming nor touch input writes to tasks, preferences or the ledger.
window.DesktopPets=(()=>{
  'use strict';
  const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
  const finite=x=>Number.isFinite(x);
  const parts=new Set(['head','back','paw','tail']);
  const durations={head:1700,back:2200,paw:1800,tail:1700,knead:2200,find:3000,play:2400,social:2100};
  const replies={
    roof:{head:'晒太阳也要贴贴',back:'暖暖的，再揉一下',paw:'阳光下击个掌',tail:'尾巴在晒太阳呢',knead:'揉成一团小太阳',find:'在屋顶看风景呢'},
    desk:{head:'陪你工作，蹭蹭手',back:'工位上的呼噜声',paw:'击掌，今天也加油',tail:'键盘边的小尾巴',knead:'陪你加班，呼噜呼噜',find:'来工位陪你啦'},
    corridor:{head:'巡逻暂停，蹭蹭你',back:'走累了，揉揉背',paw:'巡逻员和你击掌',tail:'回头看看是谁呀',knead:'巡逻员被揉成团',find:'正在巡视大家的工位'},
    stairs:{head:'先站稳，再蹭蹭你',back:'爬楼辛苦，揉揉背',paw:'这一层也击个掌',tail:'尾巴帮我保持平衡',knead:'楼梯间也能呼噜',find:'等我一下，正在串门'}
  };
  function geometryKey(layout,orientation='horizontal'){
    // AppKit dictionaries may reach JavaScript with a different key order on
    // each roster update. Only values that affect the route or hit bounds can
    // start a new journey; titles, seat labels and other roster data cannot.
    return JSON.stringify([orientation,layout?.width,layout?.height,layout?.controlY,
      layout?.pet,(layout?.rooms||[]).map(room=>room.rect)]);
  }
  function routeFor(layout,orientation){
    const rooms=layout?.rooms||[],width=layout?.width||1,height=layout?.height||1;
    if(!rooms.length)return [];
    const first=rooms[0].rect,pet=layout.pet||[width/2-35,4,70,55];
    const scale=Math.min(.64,Math.max(.42,first[2]/418)),w=128*scale,h=96*scale;
    const ground=Math.min(height,(layout.controlY||height)-2);
    const node=(x,y,region,room=-1,wait=1200)=>({
      x:clamp(x,w/2,Math.max(w/2,width-w/2)),
      y:clamp(y,h-7*scale,Math.max(h-7*scale,ground-7*scale)),region,room,wait
    });
    const route=[node(pet[0]+pet[2]/2,pet[1]+pet[3]-6,'roof',-1,3000)];
    route.push(node(first[0]+first[2]-18,pet[1]+pet[3]-6,'roof',-1,900));
    rooms.forEach(({rect:[x,y,rw,rh]},i)=>{
      const corridor=y+rh-5,desk=y+rh*.84;
      // Side landings join the floors. On a horizontal row, corridors join
      // directly; a tower uses the same right-hand landing on each level.
      route.push(node(x+rw-18,corridor,'corridor',i,850));
      route.push(node(x+rw*.73,desk,'desk',i,3100));
      route.push(node(x+rw*.29,desk,'desk',i,3500));
      route.push(node(x+18,corridor,'corridor',i,1000));
      if(orientation==='vertical')route.push(node(x+rw-18,corridor,'corridor',i,600));
    });
    // Retrace the building instead of teleporting from its bottom to the roof.
    return route.concat(route.slice(1,-1).reverse()).map(p=>({...p,scale}));
  }
  function create(){
    let layout=null,orientation='horizontal',route=[],index=0,travel=0,dwell=0;
    let location={x:35,y:47,region:'roof',room:-1,scale:.55};
    let lastNow=null,clock=0,action=null,held=false,holdPart='head',rub=0,rest=0,facing=1;
    let playing=true,reduced=false,moving=false,hop=0,game=null,tosses=0;
    const currentAction=()=>action&&clock-action.start<action.duration?action:null;
    function stamp(kind){action={kind,start:clock,duration:durations[kind]||1800,region:location.region};rest=0;}
    function startGame(){
      const scale=location.scale,half=64*scale,width=layout.width;
      let left=half,right=width-half;
      if(location.region==='roof'){
        // The roof's leftmost stop is also the boundary reserved by native
        // reminder controls. Playing never expands that rooftop route.
        left=Math.min(route[0].x,route[1]?.x??route[0].x);
        right=Math.max(route[0].x,route[1]?.x??route[0].x);
      }else if(layout.rooms[location.room]){
        const [x,,w]=layout.rooms[location.room].rect;
        left=Math.max(half,x+Math.min(half,w/2));
        right=Math.min(width-half,x+w-Math.min(half,w/2));
      }
      // At a narrow edge, a stationary paw tap is better than crossing a wall.
      left=Math.min(left,location.x);right=Math.max(right,location.x);
      const distance=Math.min(54,Math.max(20,(right-left)*.35));
      const direction=right-location.x>=distance?1:location.x-left>=distance?-1:
        right-location.x>=location.x-left?1:-1;
      const target=reduced?location.x:clamp(location.x+direction*distance,left,right);
      game={phase:reduced?'hug':'roll',elapsed:0,origin:{...location},from:location.x,
        target,dir:direction,facing,quiet:reduced,cancelled:false,toss:++tosses};
      facing=direction;moving=false;hop=0;
    }
    function cancelGame(){
      if(!game)return;
      if(game.phase==='waiting'||Math.abs(location.x-game.origin.x)<.01){game=null;return;}
      // Keep the original route cursor frozen until this short return ends.
      // Cancellation and touch-down never snap the cat back to its old point.
      game.phase='return';game.elapsed=0;game.from=location.x;game.cancelled=true;
    }
    function gameDuration(){
      if(!game)return 0;
      if(game.phase==='roll')return 650;
      if(game.phase==='chase')return Math.max(600,Math.abs(game.target-game.origin.x)/64*1000);
      if(game.phase==='pounce')return 520;
      if(game.phase==='hug')return game.quiet?1600:1500;
      return Math.max(300,Math.abs(game.from-game.origin.x)/60*1000);
    }
    function advanceGame(dt){
      if(!game||game.phase==='waiting')return;
      game.elapsed+=dt;
      const duration=gameDuration(),u=clamp(game.elapsed/duration);
      if(game.phase==='chase'){
        location.x=game.origin.x+(game.target-game.origin.x)*u;
        moving=Math.abs(game.target-game.origin.x)>.1;facing=game.dir;
      }else if(game.phase==='return'){
        location.x=game.from+(game.origin.x-game.from)*u;
        moving=Math.abs(game.from-game.origin.x)>.1;
        if(moving)facing=game.origin.x>game.from?1:-1;
      }else if(game.phase==='pounce')hop=game.quiet?0:Math.sin(Math.PI*u)*.14;
      if(u<1)return;
      const phase=game.phase;
      game.elapsed=0;
      if(phase==='roll')game.phase='chase';
      else if(phase==='chase')game.phase='pounce';
      else if(phase==='pounce')game.phase='hug';
      else if(phase==='hug'){
        if(game.quiet){facing=game.facing;game=null;return;}
        game.phase='return';game.from=location.x;
      }else{
        location={...game.origin};facing=game.facing;game=null;rest=500;moving=false;hop=0;
      }
    }
    function advance(now,options){
      if(!finite(now))return;
      const wasPlaying=playing;
      if(options){playing=options.playing!==false;reduced=!!options.reduced;}
      const elapsed=lastNow===null?0:Math.max(0,now-lastNow);
      lastNow=now;
      // A suspended frame resets the timestamp. Resuming cannot make the cat
      // leap across a screen, nor finish a touch animation in the background.
      const elapsedActive=playing&&wasPlaying?elapsed:0;
      const dt=Math.min(250,elapsedActive);
      clock+=elapsedActive;
      if(action&&!currentAction())action=null;
      moving=false;hop=0;
      if(!route.length||!playing||held||action)return;
      if(game&&game.phase!=='waiting'){
        // Enabling reduced motion during a chase leaves the cat where it is.
        // Its silent return waits until motion is allowed again.
        if(reduced&&!game.quiet){cancelGame();return;}
        advanceGame(game.quiet?elapsedActive:dt);return;
      }
      if(!dt||reduced)return;
      if(rest>0){rest=Math.max(0,rest-dt);return;}
      if(dwell>0){dwell=Math.max(0,dwell-dt);return;}
      const from=route[index],to=route[(index+1)%route.length];
      const dx=to.x-from.x,dy=to.y-from.y;
      const stairs=Math.abs(dy)>Math.max(30,from.scale*60);
      const speed=stairs?62:37;
      const duration=Math.max(600,Math.hypot(dx,dy)/speed*1000);
      travel=Math.min(duration,travel+dt);
      const u=travel/duration;
      const ease=stairs?u*u*(3-2*u):u;
      const arch=stairs?Math.sin(Math.PI*u)*Math.min(20,Math.abs(dy)*.14):0;
      location={...to,x:from.x+dx*ease,y:from.y+dy*ease-arch,
        region:stairs?'stairs':(to.region==='desk'&&u>.66?'desk':from.region),room:u>.5?to.room:from.room};
      if(Math.abs(dx)>1)facing=dx>0?1:-1;
      moving=true;hop=stairs?Math.sin(Math.PI*u)*.12:0;
      if(u>=1){
        index=(index+1)%route.length;travel=0;dwell=to.wait;location={...to};moving=false;hop=0;
        if(game?.phase==='waiting')startGame();
      }
    }
    function snapshot(){
      const active=currentAction(),playKind=game?.phase||'';
      const gameKind=!game||game.cancelled?'idle':playKind==='waiting'?'ball-wait':
        playKind==='chase'?'chase':playKind==='pounce'?'pounce':playKind==='hug'?'hug':playKind==='roll'?'watch':'idle';
      const kind=held?(rub>5?'knead':holdPart):(active?.kind||gameKind);
      const phase=held?clamp((clock-(active?.start||clock))/1800):active?clamp((clock-active.start)/active.duration):0;
      const scale=location.scale||.55,w=128*scale,h=96*scale;
      const width=layout?.width||w,height=Math.min(layout?.height||h,layout?.controlY||Infinity);
      const x=clamp(location.x-w/2,0,Math.max(0,width-w));
      const y=clamp(location.y-h+7*scale,0,Math.max(0,height-h));
      const baseTime=clock/1000;
      const tailEnergy=kind==='tail'&&!reduced?(held?1:Math.sin(Math.PI*phase)):0;
      const t=baseTime+tailEnergy*.8*Math.sin(baseTime*13);
      const pulse=reduced ? .65 : .6+.4*Math.sin(t*6);
      const activeTouch=!!active||held,settled=reduced ? .6 : Math.sin(Math.PI*phase);
      const stride=moving&&!held&&!activeTouch?1:0;
      const pose={x:0,y:0,sleep:0,hop:activeTouch?0:hop,swipe:0,right:facing>0?1:0,stride,
        snuggle:0,bat:0,crouch:0,tilt:0};
      if(kind==='head')pose.snuggle=held ? .8 : Math.max(.3,settled);
      if(kind==='back'){pose.snuggle=.7;pose.crouch=.18*pulse;}
      if(kind==='paw'||kind==='play'){pose.bat=.85*(held ? .8 : Math.max(.2,settled));pose.swipe=.25*pose.bat;}
      if(kind==='tail')pose.snuggle=.25;
      if(kind==='knead'){pose.snuggle=1;pose.crouch=.28*pulse;}
      if(kind==='find')pose.snuggle=.4;
      if(kind==='pounce'){pose.bat=.85;pose.swipe=.2;pose.crouch=.18;}
      if(kind==='hug'){pose.snuggle=.9;pose.crouch=.28;pose.bat=.45;}
      if(kind==='watch')pose.crouch=.2;
      if(kind==='social'){pose.snuggle=.85;pose.crouch=.16*pulse;}
      // Keep the rendered body and the native hit ellipses on the exact same
      // pose. CatLounge uses a two-pixel body grid inside the supplied scale.
      const ax=w/2,ay=h-7*scale,lift=48*pose.hop*scale;
      const sway=Math.round(1.5*stride*Math.abs(Math.sin(t*11)));
      const bx=Math.round(-5*facing),by=-10+Math.round(2*pose.crouch)-sway;
      const hx=Math.round(6*facing),hy=-19+Math.round(4*pose.crouch)-sway-Math.round(.55*Math.sin(t*2))-Math.round(2*pose.swipe);
      function zone(part,cx,cy,rx,ry){
        const left=ax+(cx-rx)*2*scale,top=ay-lift+(cy-ry)*2*scale;
        return {part,shape:'ellipse',rect:[clamp(left,0,w),clamp(top,0,h),Math.min(rx*4*scale,w-Math.max(0,left)),Math.min(ry*4*scale,h-Math.max(0,top))]};
      }
      const pawX=hx+(pose.bat>.05?facing*(5+Math.round(pose.bat*10)):0);
      const pawY=pose.bat>.05?-3-Math.round(4*pose.bat):-2;
      const zones=[zone('head',hx,hy,12,11),zone('paw',pawX,pawY,5.5,3.5),
        zone('back',bx-facing*3,by-1,10,6.5),zone('tail',bx-facing*18,by-9,5,10)];
      const region=active?.region||location.region;
      const gameLabels={'ball-wait':'等我站稳，再追纸球',watch:'发现小纸球！',chase:'追到你啦',pounce:'扑！',hug:game?.toss%2?'抱住了，先归我啦':'小纸球，抓到了',social:'顺手摸摸，呼噜呼噜'};
      const label=kind==='idle'?'':gameLabels[kind]||(replies[region]||replies.corridor)[kind]||(replies[region]||replies.corridor).paw;
      let ball=null;
      if(game&&playKind!=='waiting'&&!game.cancelled&&playKind!=='return'){
        const radius=4.5,front=game.dir*16*scale;
        const u=playKind==='roll'?clamp(game.elapsed/650):1;
        const bx=game.origin.x+(game.target-game.origin.x)*(1-Math.pow(1-u,3))+front;
        ball={x:clamp(bx,radius,(layout?.width||w)-radius),
          y:clamp(game.origin.y-radius+4*scale,radius,Math.min(layout?.controlY||h,layout?.height||h)-radius),
          radius,phase:playKind,turn:reduced?0:u*Math.PI*3};
      }
      return {rect:[x,y,w,h],zones,region,room:location.room,kind,phase,facing,stride,held,
        moving:!!stride,reduced,playing,label,scale,anchor:[ax,ay],pose,time:t,
        bounds:[layout?.width||w,layout?.height||h],rub,tailEnergy,ball,playKind,
        remaining:active?Math.max(0,active.duration-clock+active.start):game&&game.phase!=='waiting'?Math.max(0,gameDuration()-game.elapsed):0};
    }
    return {
      configure(next,direction='horizontal'){
        const key=geometryKey(next,direction);
        if(key===this.geometryKey)return;
        this.geometryKey=key;layout=next;orientation=direction;route=routeFor(layout,orientation);
        index=0;travel=0;dwell=route[0]?.wait||0;location={...(route[0]||location)};
        action=null;held=false;rub=0;rest=0;moving=false;hop=0;lastNow=null;game=null;
      },
      step(now,options={}){advance(now,options);return snapshot();},
      sample(){return snapshot();},
      input(event,now){
        if(!event||!['down','drag','up','cancel'].includes(event.type)||!finite(now))return false;
        advance(now);
        if(event.type==='cancel'){cancelGame();held=false;rub=0;action=null;rest=750;return true;}
        if(!playing)return false;
        if(event.type==='down'){
          if(!parts.has(event.part))return false;
          cancelGame();
          held=true;holdPart=event.part;rub=0;moving=false;hop=0;stamp(event.part);return true;
        }
        if(!held)return false;
        if(event.type==='drag'){
          rub+=finite(event.distance)?Math.min(100,Math.max(0,event.distance)):0;
          if(rub>5)stamp('knead');
          return true;
        }
        held=false;
        stamp(rub>5?'knead':holdPart);rest=1400;
        return true;
      },
      find(now){
        if(!finite(now)||!route.length)return false;
        advance(now);cancelGame();held=false;rub=0;moving=false;hop=0;stamp('find');return true;
      },
      throwBall(now){
        if(!finite(now)||!route.length)return false;
        advance(now);
        if(!playing||held||game||currentAction())return false;
        if(location.region==='stairs'&&!reduced)game={phase:'waiting'};
        else startGame();
        return true;
      },
      cancelPlay(now){
        if(!finite(now))return false;
        advance(now);cancelGame();
        if(action?.kind==='social')action=null;
        return true;
      },
      social(now){
        if(!finite(now)||!route.length)return false;
        advance(now);
        if(!playing||held||game||currentAction()||location.region!=='desk'||moving||travel>0)return false;
        stamp('social');return true;
      },
      reset(){cancelGame();action=null;held=false;rub=0;rest=0;moving=false;hop=0;lastNow=null;},
      remaining(){const a=currentAction();return a?Math.max(0,a.duration-clock+a.start):game&&game.phase!=='waiting'?Math.max(0,gameDuration()-game.elapsed):0;}
    };
  }
  function draw(c,t,state){
    if(!state?.rect)return;
    const [x,y,w,h]=state.rect,scale=state.scale,kind=state.kind;
    if(state.ball){
      const ball=state.ball;
      c.save();c.fillStyle='#07152165';c.beginPath();c.ellipse(ball.x,ball.y+ball.radius,ball.radius+2,2,0,0,Math.PI*2);c.fill();
      c.translate(ball.x,ball.y);c.rotate(ball.turn);c.fillStyle='#fff6db';
      c.beginPath();c.moveTo(-4,-3);c.lineTo(1,-5);c.lineTo(5,-1);c.lineTo(3,4);c.lineTo(-3,4);c.lineTo(-5,0);c.closePath();c.fill();
      c.strokeStyle='#a2a8b0';c.lineWidth=1;c.beginPath();c.moveTo(-3,-2);c.lineTo(1,0);c.lineTo(-1,3);c.moveTo(1,0);c.lineTo(3,-2);c.stroke();c.restore();
    }
    c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
    c.translate(x+state.anchor[0],y+state.anchor[1]);c.scale(scale,scale);
    CatLounge.kitten(c,state.time??t,state.pose);
    c.restore();
    if(!state.label)return;
    if(kind==='tail'){
      // The tail's pose clock flicks quickly; these two tiny strokes make its
      // response readable even at the smallest studio scale.
      const tail=state.zones.find(z=>z.part==='tail').rect;
      const tx=x+tail[0]+(state.facing>0?-3:tail[2]+2),ty=y+tail[1]+3;
      c.save();c.fillStyle='#ffe7ad';
      const sway=state.reduced?0:Math.sin(state.time*9)*2;
      c.fillRect(tx,ty+sway,1,5);c.fillRect(tx+(state.facing>0?-3:3),ty+6+sway,1,4);
      c.restore();
    }
    const active=kind==='head'||kind==='back'||kind==='knead'||kind==='social';
    if(active){
      c.save();c.fillStyle='#ff9cbd';
      const beat=state.reduced?0:Math.sin((state.time||0)*6)*1.5;
      const hx=x+w*.7,hy=y+2-beat;
      for(const [a,b,rw,rh] of [[1,0,2,1],[4,0,2,1],[0,1,7,2],[1,3,5,1],[2,4,3,1],[3,5,1,1]])c.fillRect(hx+a,hy+b,rw,rh);
      c.restore();
    }
    // An employee encounter already has a small foot-level cue. Keep the
    // heart, without covering the colleague's face with a second caption.
    if(kind==='social')return;
    // Feedback stays visual only: it never enlarges the native mouse region.
    c.save();c.font='500 10px -apple-system, sans-serif';
    const measured=c.measureText(state.label).width;
    const bw=Math.min(Math.max(74,measured+14),(state.bounds?.[0]||w)-4),bh=21;
    const bx=clamp(x+w/2-bw/2,2,Math.max(2,(state.bounds?.[0]||w)-bw-2));
    const by=y>=bh+4?y-bh-4:Math.min(y+h+3,(state.bounds?.[1]||h)-bh-2);
    c.fillStyle='#102738f0';c.fillRect(bx,by,bw,bh);
    c.fillStyle='#9af6dc';c.fillRect(bx,by,bw,1);
    c.fillStyle='#effff8';c.textAlign='center';c.textBaseline='middle';c.fillText(state.label,bx+bw/2,by+bh/2,bw-8);
    c.restore();
  }
  return {create,draw,routeFor,geometryKey};
})();
