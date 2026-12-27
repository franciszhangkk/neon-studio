(() => {
  'use strict';
  const canvas=document.querySelector('#cat'),g=canvas.getContext('2d');
  let state={coat:'orange',phase:'idle',right:1,playing:false,reduced:false},frame=0,clock=0,last=0;
  function draw(now){
    frame=0;
    if(!state.playing)return;
    if(last&&now-last<32){frame=requestAnimationFrame(draw);return}
    clock+=last?Math.min(100,Math.max(0,now-last))/1000:0;last=now;
    const t=state.reduced?2.35:clock,phase=state.phase;
    const moving=phase==='walk'||phase==='run',touch=['head','back','paw','tail'].includes(phase);
    const wave=state.reduced?0.5:(1+Math.sin(t*5))/2;
    const pose={x:0,y:0,coat:state.coat,right:state.right,sleep:phase==='sleep'?1:0,
      stride:moving&&!state.reduced?1:0,hop:phase==='play'&&!state.reduced?Math.max(0,Math.sin(t*7))*.2:0,
      swipe:phase==='lick'?.18*wave:0,snuggle:touch?.75:0,crouch:phase==='back'?.25*wave:0,
      bat:phase==='paw'||phase==='play'?.8*wave:0};
    g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,112,92);
    g.save();g.translate(56,80);g.scale(.8,.8);g.imageSmoothingEnabled=false;
    CatLounge.kitten(g,phase==='run'?t*1.6:t,pose);g.restore();
    if(touch){
      g.save();g.translate(49,14-wave*4);
      ['.##.##.','#######','#######','.#####.','..###..','...#...'].forEach((row,y)=>{
        [...row].forEach((pixel,x)=>{if(pixel==='#'){g.fillStyle=x===1&&y===1?'#fff6db':'#ff789b';g.fillRect(x*2,y*2,2,2)}});
      });g.restore();
    }
    frame=requestAnimationFrame(draw);
  }
  window.paintDesktopCat=next=>{
    const old=state.playing;state={...state,...next};
    if(!state.playing){cancelAnimationFrame(frame);frame=0;last=0;return}
    if(!old)last=0;
    if(!frame)frame=requestAnimationFrame(draw);
  };
  window.desktopCatSnapshot=()=>({...state,clock});
})();
