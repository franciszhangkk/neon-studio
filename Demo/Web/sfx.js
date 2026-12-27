'use strict';
// Lightweight Web Audio API micro-SFX. Zero external files, soft volume, opt-out mute.
window.StudioSFX=(()=>{
 let ctx=null,muted=false;
 try{muted=localStorage.getItem('studioSfxMuted')==='1'}catch{}
 function audio(){
  if(muted||typeof window==='undefined')return null;
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC)return null;
  if(!ctx||ctx.state==='closed')ctx=new AC();
  if(ctx.state==='suspended')ctx.resume().catch(()=>{});
  return ctx
 }
 function tone(c,type,f0,f1,dur,vol,delay=0){
  const t=c.currentTime+delay,osc=c.createOscillator(),g=c.createGain();
  osc.type=type;osc.frequency.setValueAtTime(f0,t);
  if(f1!==f0)osc.frequency.exponentialRampToValueAtTime(Math.max(20,f1),t+dur);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(vol,t+Math.min(0.014,dur*.25));
  g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  osc.connect(g);g.connect(c.destination);
  osc.start(t);osc.stop(t+dur+0.02)
 }
 function noise(c,dur,vol,freq,delay=0){
  const t=c.currentTime+delay,len=Math.max(1,Math.floor(c.sampleRate*dur));
  const buf=c.createBuffer(1,len,c.sampleRate),ch=buf.getChannelData(0);
  for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*(1-i/len);
  const src=c.createBufferSource(),filt=c.createBiquadFilter(),g=c.createGain();
  src.buffer=buf;filt.type='bandpass';filt.frequency.setValueAtTime(freq,t);filt.Q.value=1.4;
  g.gain.setValueAtTime(vol,t);g.gain.exponentialRampToValueAtTime(0.0001,t+dur);
  src.connect(filt);filt.connect(g);g.connect(c.destination);
  src.start(t);src.stop(t+dur+0.02)
 }
 function play(kind){
  if(muted||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return false;
  try{
   const c=audio();if(!c)return false;
   if(kind==='page'){tone(c,'triangle',520,660,0.065,0.045)}
   else if(kind==='choice'){tone(c,'sine',523.25,523.25,0.11,0.06,0);tone(c,'sine',659.25,659.25,0.16,0.065,0.065)}
   else if(kind==='plane'){noise(c,0.22,0.055,1400,0);tone(c,'sine',440,880,0.18,0.03,0.02)}
   else if(kind==='shutter'){noise(c,0.045,0.09,2400,0);noise(c,0.055,0.075,1800,0.065);tone(c,'triangle',900,420,0.05,0.035,0.06)}
   else if(kind==='deliver'){tone(c,'sine',587.33,587.33,0.14,0.06,0);tone(c,'sine',880,880,0.22,0.065,0.09)}
   else if(kind==='purr'){tone(c,'sine',392,440,0.13,0.05,0);tone(c,'sine',523.25,587.33,0.18,0.055,0.09);tone(c,'sine',659.25,659.25,0.24,0.05,0.19)}
   else return false;
   return true
  }catch{return false}
 }
 function setMuted(v){
  muted=!!v;
  try{localStorage.setItem('studioSfxMuted',muted?'1':'0')}catch{}
  return muted
 }
 return {play,setMuted,toggle:()=>setMuted(!muted),get muted(){return muted}}
})();
