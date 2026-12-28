'use strict';
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
let pending=null,now=100,pose;
const colors=new Set();
const ctx={fillRect(){colors.add(this.fillStyle)},clearRect(){colors.clear()},setTransform(){},save(){},restore(){},translate(){}};
const canvas={clientWidth:112,clientHeight:92,getContext:()=>ctx};
let resize,densityChange;
const scope={
  document:{querySelector:()=>canvas,createElement:()=>({getContext:()=>ctx})},
  window:{devicePixelRatio:2,addEventListener(){},matchMedia(){
    const dpr=this.devicePixelRatio;
    return {get matches(){return scope.window.devicePixelRatio===dpr},
      addEventListener(_,cb){densityChange=cb},removeEventListener(){densityChange=null}}
  }},
  ResizeObserver:class {constructor(fn){resize=fn}observe(){}},
  requestAnimationFrame(fn){assert.equal(pending,null);pending=fn;return 1},
  cancelAnimationFrame(){pending=null},
  CatLounge:{kitten(g,t,p){pose=p}}
};
vm.runInNewContext(fs.readFileSync(require.resolve('../Web/desktopCat.js'),'utf8'),scope);
const paint=scope.window.paintDesktopCat;
function step(){
  const draw=pending;pending=null;
  now+=50;draw(now);
  assert(Object.values(pose).every(v=>typeof v!=='number'||Number.isFinite(v)))
}
paint({playing:true,phase:'yarn',interaction:1});
step();assert.equal(pose.bat,1);assert(colors.has('#60e7d8'));
for(let i=0;i<10;i++)step();
assert(pose.bat<.1);
paint({phase:'yarn',interaction:2});step();assert(pose.bat>.7);
paint({phase:'fish'});step();assert(colors.has('#ffbe54'));
for(let i=0;i<46;i++)step();
assert(colors.has('#ff739b')&&!colors.has('#ffbe54'));
paint({phase:'butterfly'});step();assert(pose.hop>.2);
paint({phase:'nap'});step();assert.equal(pose.sleep,1);
paint({phase:'head'});step();assert.equal(pose.sleep,0);assert(pose.snuggle>0);
for(const phase of ['paw','tail','back','nap','stretch','butterfly','fish','yarn']){
  paint({phase,reduced:true});step();
  assert.equal(pending,null);assert.equal(pose.hop,0);assert.equal(pose.tilt,0)
}
for(const dpr of [1,2])for(const scale of [.75,1,1.25,1.5,2]){
  scope.window.devicePixelRatio=dpr;
  canvas.clientWidth=112*scale;canvas.clientHeight=92*scale;
  resize();step();
  assert.equal(canvas.width,112*scale*dpr);assert.equal(canvas.height,92*scale*dpr);
  assert.equal(pose.pixels.fine,scale>1);assert.equal(pending,null)
}
for(const dpr of [1,2]){
  scope.window.devicePixelRatio=dpr;densityChange();step();
  assert.equal(canvas.width,224*dpr);assert.equal(canvas.height,184*dpr)
}
paint({phase:'walk',reduced:false});step();assert.equal(pose.stride,1);
paint({playing:false});assert.equal(pending,null);
console.log('PASS 1x/2x backing resolution, display changes, desktop toys, replay, wake, reduced motion and animation suspension');
