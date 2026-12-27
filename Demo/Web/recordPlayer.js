'use strict';
// Ambient records are always silent. Synthesize only the short phrase the
// listener picks, in this window, after an explicit click on the speaker.
const RecordPlayer=(()=>{
 const markup=`<div id="leaderPlayer">
   <button class="vinyl" data-do="playRecord" aria-label="开始跳舞"><i></i></button>
   <div><small>黑胶点唱机</small><strong></strong></div>
   <button data-do="recordSound" aria-pressed="false" aria-label="开启点唱声音"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9H7L13 4V20L7 15H3Z"/><path class="off" d="M17 10L22 15M17 15L22 10"/><path class="on" d="M16 8Q20 12 16 16M19 5Q26 12 19 19"/></svg></button>
   <button class="playSong" data-do="playRecord">跳支舞</button>
 </div>`;
 const phrases=[
   [[72,76,79,81,79,0,76,74,72,0,69,72,74,76,79,0,77,81,84,81,79,76,74,72,69,0,71,74,72,0,0,0],[48,45,41,43]],
   [[76,79,83,0,79,0,74,78,81,0,76,0,72,76,79,0,76,72,71,74,78,81,83,0,79,76,72,74,78,0,76,0,0,0,0,0],[52,50,48,47,45,52]],
   [[69,0,76,0,81,79,76,72,74,76,79,0,76,0,74,72,69,72,76,79,81,0,84,0,83,81,79,76,74,0,72,0,69,72,76,81,83,81,79,76,74,76,72,71,69,0,0,0],[45,43,41,43,41,45]]
 ];
 let audio,bus,sound=false;
 function silence(){
   if(bus)bus.disconnect();
   bus=null
 }
 function mute(){sound=false;silence()}
 function play(motion){
   silence();
   if(!sound)return;
   window.Ambience?.stop();
   const song=motion.record,[notes,bass]=phrases[song.index];
   const step=30/song.bpm,start=audio.currentTime+.03,offset=motion.beat*2;
   bus=audio.createGain();bus.gain.value=.045;bus.connect(audio.destination);
   function tone(n,i,length,wave){
     if(!n||i<offset)return;
     const t=start+(i-offset)*step,o=audio.createOscillator(),v=audio.createGain();
     o.type=wave;o.frequency.value=440*2**((n-69)/12);
     v.gain.setValueAtTime(0,t);
     v.gain.linearRampToValueAtTime(.8,t+.012);
     v.gain.exponentialRampToValueAtTime(.001,t+length*step);
     o.connect(v);v.connect(bus);o.start(t);o.stop(t+length*step)
   }
   notes.forEach((n,i)=>tone(n,i,notes[i+1]?1.3:2,song.index===1?'sine':'triangle'));
   bass.forEach((n,i)=>tone(n,i*notes.length/bass.length,3.2,'sine'))
 }
 function action(action,motion,key){
   if(action==='stopRecord'){silence();motion.stopRecord();return}
   if(action==='recordSound'){
     if(sound){sound=false;silence();return}
     try{
       audio??=new AudioContext();audio.resume().catch(()=>{sound=false;silence()});
       sound=true
     }catch{toast('当前设备无法播放声音');return}
   }
   if(action!=='recordSound'||!motion.record)motion.playRecord(true,key);
   play(motion)
 }
 function update(motion){
   const el=document.getElementById('leaderPlayer');
   if(!el)return;
   const song=motion.record,next=OfficeMotion.records[motion.nextRecord];
   const key=(song?.index??'idle'+motion.nextRecord)+'/'+sound;
   if(el.dataset.state!==key){
     el.dataset.state=key;
     el.style.setProperty('--tone',(song||next).color);
     el.classList.toggle('spinning',!!song);
     el.querySelector('strong').textContent=(song||next).name;
     el.querySelector('small').textContent=song?'正在播放':'黑胶点唱机';
     const disc=el.querySelector('.vinyl'),button=el.querySelector('[data-do=recordSound]');
     disc.dataset.do=song?'stopRecord':'playRecord';
     disc.title=song?'停止播放':'开始跳舞';disc.setAttribute('aria-label',disc.title);
     button.title=sound?'关闭点唱声音':'开启点唱声音';button.setAttribute('aria-label',button.title);
     button.setAttribute('aria-pressed',String(sound));
     el.querySelector('.playSong').textContent=song?'换一首':'跳支舞'
   }
   const progress=song?Math.floor(motion.beat/song.beats*100)+'%':'0%';
   if(el.style.getPropertyValue('--played')!==progress)el.style.setProperty('--played',progress)
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)silence()});
 return {markup,action,update,silence,mute}
})();
