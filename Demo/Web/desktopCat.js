(() => {
  'use strict';
  const canvas=document.querySelector('#cat'),g=canvas.getContext('2d');
  let state={coat:'orange',phase:'idle',right:1,playing:false,reduced:false},frame=0,clock=0,last=0,started=0;
  // Local coordinates in kitten() range from -36 to +12 vertically.
  // Keep enough room for raised paws, tilted ears and the low tail.
  function buffer(width,height){
    const layer=document.createElement('canvas');
    layer.width=width;layer.height=height;
    return layer.getContext('2d')
  }
  const pixels={body:buffer(280,224),head:buffer(160,256),fine:false};
  let resolution;
  function resize(){
    const ratio=window.devicePixelRatio||1;
    // Moving a window across displays can change density without resizing it.
    if(!resolution?.matches){
      resolution?.removeEventListener('change',resize);
      resolution=window.matchMedia('(resolution: '+ratio+'dppx)');
      resolution.addEventListener('change',resize)
    }
    const width=Math.max(1,Math.round(canvas.clientWidth*ratio));
    const height=Math.max(1,Math.round(canvas.clientHeight*ratio));
    const fine=canvas.clientWidth>112;
    if(canvas.width===width&&canvas.height===height&&pixels.fine===fine)return;
    pixels.fine=fine;
    canvas.width=width;canvas.height=height;
    if(state.playing&&!frame)frame=requestAnimationFrame(draw)
  }
  new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize',resize);
  resize();
  const colors={o:'#231b39',w:'#fff7d7',p:'#ff739b',r:'#bb426d',y:'#ffbe54',a:'#60e7d8',b:'#298ab1'};
  const sprites={
    heart:['.ww.pp.','wpppppp','ppppppp','.ppppp.','..prr..','...r...'],
    star:['..w..','.wyw.','wyyyw','.wyw.','..w..'],
    yarn:['..ooo..','.oawao.','oaaabwo','obbaabo','oaabbbo','.obaao.','..ooo..'],
    fish:['..ooo....','.oyyyo..o','oywyyyooy','oyoyyyyyo','owwwwwoyo','.ooooo..o'],
    wings:['pp...pp','prp.prp','.rporp.','..pop..','.ppopp.'],
    closed:['..p.p..','..r.r..','..pop..','...o...','..pop..'],
    z:['yyyy','..y.','.y..','yyyy']
  };
  function sprite(id,x,y,k=2){
    const rows=sprites[id],left=Math.round(x-rows[0].length*k/2),top=Math.round(y-rows.length*k/2);
    const px=n=>Math.round((left+n*k)*canvas.width/112);
    const py=n=>Math.round((top+n*k)*canvas.height/92);
    rows.forEach((row,j)=>[...row].forEach((key,i)=>{
      if(!colors[key])return;
      g.fillStyle=colors[key];g.fillRect(px(i),py(j),px(i+1)-px(i),py(j+1)-py(j))
    }))
  }
  function draw(now){
    frame=0;
    if(!state.playing)return;
    if(last&&now-last<32){frame=requestAnimationFrame(draw);return}
    clock+=last?Math.min(100,Math.max(0,now-last))/1000:0;last=now;
    const {phase,reduced,right,coat}=state,side=right?1:-1;
    const t=reduced?2.35:clock,u=reduced?1.25:clock-started;
    const moving=phase==='walk'||phase==='run',wave=(1+Math.sin(u*5))/2;
    const pose={x:0,y:0,coat,right,sleep:0,stride:moving&&!reduced?1:0,hop:0,swipe:0,bat:0,tilt:0,crouch:0,snuggle:0};
    let prop=null,heart=false,offset=0;
    const front=d=>56+side*d;
    switch(phase){
      case 'head': pose.snuggle=.9;pose.crouch=.35*wave;heart=true;break;
      case 'back': pose.snuggle=.85;pose.crouch=.3+.6*wave;pose.tilt=side*.08*wave;heart=true;break;
      case 'paw': pose.bat=.7+.3*wave;prop=()=>sprite('star',front(43),63-wave*6);break;
      case 'tail': pose.hop=.15*wave;pose.tilt=-side*.12*wave;prop=()=>sprite('star',front(-40),30-wave*7);break;
      case 'lick': pose.swipe=.24*wave;break;
      case 'peek': pose.tilt=side*.13*Math.sin(u*2);pose.crouch=.6*wave;break;
      case 'sleep': case 'nap':
        pose.sleep=1;
        prop=()=>sprite('z',front(23+4*Math.sin(u*3)),32-17*(u%2)/2);
        break;
      case 'stretch': {
        const reach=Math.sin(Math.PI*Math.min(1,u/3))**2;
        pose.crouch=reach;pose.bat=reach;pose.snuggle=reach;pose.tilt=side*reach*.12;
        break
      }
      case 'fish': {
        const bite=Math.max(0,Math.sin(u*8));
        pose.crouch=.5+.5*bite;pose.tilt=side*.13*bite;pose.snuggle=.8;
        heart=u>2.2;
        if(!heart)prop=()=>sprite('fish',front(30),71-bite*5,u<1.4?2:1);
        break
      }
      case 'yarn': {
        // Contact at the start of each bounce, then a short arc and return.
        const arc=Math.abs(Math.sin(Math.PI*u/1.25));
        pose.bat=(1-arc)**2;offset=side*3*(1-arc);
        prop=()=>sprite('yarn',front(40+7*arc),70-19*arc);
        break
      }
      case 'butterfly': {
        const leap=Math.max(0,Math.cos(u*4)),flap=Math.sin(u*18);
        pose.hop=.32*leap;pose.bat=leap;pose.crouch=.7*(1-leap);
        offset=side*4*leap;
        prop=()=>sprite(flap>0?'wings':'closed',front(40+5*Math.sin(u*3)),19+30*leap);
        break
      }
    }
    if(reduced){pose.hop=pose.tilt=offset=0}
    const sx=canvas.width/140,sy=canvas.height/115;
    g.clearRect(0,0,canvas.width,canvas.height);
    g.save();g.imageSmoothingEnabled=false;
    g.setTransform(sx,0,0,sy,Math.round((70+offset*1.25)*sx),Math.round((coat==='cindy'?94:100)*sy));
    CatLounge.kitten(g,phase==='run'?t*1.6:t,{...pose,pixels});g.restore();
    if(heart)sprite('heart',56,15-wave*5);
    if(prop)prop();
    if(!reduced)frame=requestAnimationFrame(draw)
  }
  window.paintDesktopCat=next=>{
    const old=state.playing;
    if(next.phase!==state.phase||next.interaction!==state.interaction)started=clock;
    state={...state,...next};
    if(!state.playing){cancelAnimationFrame(frame);frame=0;last=0;return}
    if(!old||state.reduced)last=0;
    if(!frame)frame=requestAnimationFrame(draw);
  };
  window.desktopCatSnapshot=()=>({...state,clock});
})();
