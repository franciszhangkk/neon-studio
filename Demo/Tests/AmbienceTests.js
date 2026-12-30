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

// Album 1 + Album 2 catalogue, bundled M4A assets, native bridge roundtrip and Album 2 unlock UI.
{
 const album1Ids=['lofi','piano','drift','cafe','neon'];
 const album2Ids=['rainy','harbor','arcade','onsen','dawn'];
 const expectedIds=[...album1Ids,...album2Ids];
 assert.equal(ambience.musicAlbums.length,2);
 assert.deepEqual(ambience.musicTracks.map(t=>t.id),expectedIds);
 for(const id of expectedIds){
   const stat=fs.statSync(require('node:path').join(__dirname,'../Music/'+id+'.m4a'));
   assert(stat.size>500_000,'Bundled M4A too small: '+id);
 }
 // Verify native bridge protocol & studioMusicEvent end handling in an isolated VM.
 const posted=[],events=[];
 const win={
   addEventListener(){},
   dispatchEvent(ev){events.push(ev.type)},
   webkit:{messageHandlers:{office:{postMessage(m){posted.push(m)}}}}
 };
 const scope={window:win,document:{},Event:class{constructor(t){this.type=t}},Math,Object,Map,Set,Array,Promise,Number,JSON,setTimeout,clearTimeout,performance:{now:()=>0}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../Web/ambience'),'utf8'),scope);
 const A=scope.window.Ambience;
 // Idle stop/volume must not spam the native bridge before playback starts.
 A.stop();
 assert.equal(A.volume(.55),.55);
 assert.equal(posted.length,0);
 const playPromise=A.play('rainy',true);
 const playMsg=JSON.parse(posted.at(-1).value);
 assert.equal(playMsg.op,'play');assert.equal(playMsg.id,'rainy');assert.equal(playMsg.preview,true);assert.equal(playMsg.volume,.55);
 assert.equal(A.playing,'rainy');
 assert.equal(A.volume(.7),.7);
 assert.deepEqual(JSON.parse(posted.at(-1).value),{op:'volume',volume:.7});
 win.studioMusicEvent({playing:'rainy',preview:true,ok:true,ended:false,session:playMsg.session});
 playPromise.then(ok=>{
   assert.equal(ok,true);
   win.studioMusicEvent({playing:'',preview:false,ok:true,ended:true,session:playMsg.session});
   assert.equal(A.playing,'');
 });
 A.stop();
 assert.equal(JSON.parse(posted.at(-1).value).op,'stop');
 assert.equal(A.playing,'');
 const beforeIdleStop=posted.length;
 A.stop();
 assert.equal(posted.length,beforeIdleStop);
 // Verify LifeShop Album 1 -> Album 2 gating and full 10-track markup transitions.
 const shopScope=vm.createContext({
   window:{addEventListener(){}},document:{querySelectorAll:()=>[]},$:()=>null,Ambience:ambience,
   loungeOpen:false,panel:'shop',shopTab:'music',sim:null,renderPanel(){},
   btn:(a,l,k,c,d)=>`<button data-do="${a}" data-key="${k||''}" class="${c||''}"${d?' disabled':''}>${l}</button>`,
   icon:()=>'',escapeText:s=>s
 });
 vm.runInContext(fs.readFileSync(require.resolve('../Web/lifeShop'),'utf8'),shopScope);
 const Shop=shopScope.window.LifeShop;
 Shop.open('music');
 const partialHtml=Shop.markup({credits:500,life:{owned:['lofi','piano']}});
 assert(partialHtml.includes('data-album="album1"')&&partialHtml.includes('data-album="album2"'));
 assert(partialHtml.includes('已解锁 2 / 5')&&partialHtml.includes('需集齐专辑一 2 / 5'));
 assert(partialHtml.includes('需先集齐专辑一')&&!partialHtml.includes('data-do="lifeBuy" data-key="rainy"'));
 assert(expectedIds.every(id=>partialHtml.includes('data-id="'+id+'"')));
 const unlocked2Html=Shop.markup({credits:500,life:{owned:album1Ids}});
 assert(unlocked2Html.includes('✓ 已集齐 5 / 5')&&unlocked2Html.includes('unlockedBonus'));
 assert(album2Ids.every(id=>unlocked2Html.includes('data-do="lifeBuy" data-key="'+id+'"')));
 const all10Html=Shop.markup({credits:500,life:{owned:expectedIds}});
 assert.equal(all10Html.match(/✓ 已集齐 5 \/ 5/g).length,2);
 console.log('PASS Album 1 + Album 2 (10 M4A tracks), native studioMusic bridge and Album 2 unlock gating UI')
}
