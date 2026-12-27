'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ambience=require('../Web/ambience'),collection=require('../Web/collection');

// The office and gallery share the selected, paid weather and the local
// clock. A legacy fixed phase or an unowned forecast must have no effect.
{
 let time=new Date(2026,10,12,4,59,59).getTime(),opened='';
 const button={style:{},setAttribute(k,v){this[k]=v}};
 const events={addEventListener(){}};
 const scope={window:{...events},document:events,StudioCollection:collection,Ambience:ambience,sim:null,$:()=>button,
   Date:class Clock extends Date{
     constructor(){super(time)}
     static now(){return time}
   }};
 scope.window.LifeShop=scope.LifeShop={open(tab){opened=tab}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../Web/studioGallery'),'utf8'),scope);
 const gallery=scope.window.StudioGallery;
 const load=life=>gallery.sync({book:{life}}, {phase:'day',weather:'snow'});
 load();
 assert.equal(gallery.sky.phase,'night');assert.equal(gallery.sky.weather,'clear');
 for(const [hour,phase] of [[5,'dawn'],[8,'day'],[17,'sunset'],[19,'night'],[10,'day']]){
   time=new Date(2026,10,12,hour).getTime();gallery.advance(.2,false);
   assert.equal(gallery.sky.phase,phase)
 }
 load({weather:'snow',owned:['rain']});assert.equal(gallery.sky.weather,'clear');
 load({weather:'rain',owned:['rain']});assert.equal(gallery.sky.weather,'rain');
 scope.sim={prefs:{phase:'night',weather:'rain'}};
 load({weather:'snow',owned:['snow']});
 assert.equal(gallery.sky.weather,'snow');assert.equal(gallery.sky.phase,'day');
 gallery.action('phase','sunset');gallery.action('weather','rain');
 assert.equal(gallery.sky.phase,'day');assert.equal(gallery.sky.weather,'snow');
 scope.sim=null;load({weather:'clear',owned:['snow']});
 assert.equal(gallery.sky.weather,'clear');
 gallery.action('sky');assert.equal(opened,'weather');
 console.log('PASS local daylight, clock correction, purchased weather, gallery and rehearsal isolation')
}

assert.equal(ambience.playing,'');
assert.equal(ambience.volume(0),0);assert.equal(ambience.volume(2),1);
const tags=new Set();
for(const id of ['lofi','piano','drift']){
 const render=ambience.compose(id);
 let result;
 do{result=render.next()}while(!result.done);
 const {left,right,rate}=result.value;
 assert.equal(left.length,right.length);assert(left.length/rate>=80);
 let level=0,width=0,peak=0;
 for(let i=0;i<left.length;i++){
   const l=left[i],r=right[i];
   level+=l*l+r*r;width+=Math.abs(l-r);
   peak=Math.max(peak,Math.abs(l),Math.abs(r))
 }
 const rms=Math.sqrt(level/(2*left.length));
 assert(rms>.055&&rms<.22&&peak<.91,'Unsafe level or silent render '+id);
 assert(width/left.length>.005,'Collapsed stereo image '+id);
 for(const channel of [left,right])assert(Math.abs(channel[0]-channel.at(-1))<.008,'Abrupt seam '+id);
 tags.add(Math.round(rms*10000));
 console.log('PASS',id,Math.round(left.length/rate)+' seconds of continuous, unclipped stereo')
}
assert.equal(tags.size,3);
