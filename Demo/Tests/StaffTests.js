// Run from any directory with: node Demo/Tests/StaffTests.js
// The cel painter only uses integer fillRect calls; no browser is required.
'use strict';
const assert=require('node:assert/strict');
let live=0,peak=0,painted=0,last=null;
global.document={createElement(type){
  assert.equal(type,'canvas');
  const canvas={
    set width(value){
      if(value===0){live--;this.pixels=null}
      this.w=value;
    },
    getContext(mode){
      assert.equal(mode,'2d');
      peak=Math.max(peak,++live);painted++;
      canvas.pixels=new Uint32Array(canvas.height*canvas.w);
      return {
        fillRect(x,y,w,h){
          if(!(Number.isInteger(x)&&Number.isInteger(y)&&Number.isInteger(w)&&Number.isInteger(h)
             &&w>0&&h>0&&x>=0&&y>=0&&x+w<=canvas.w&&y+h<=canvas.height)){
             throw Error('Cel outside integer bounds: '+[x,y,w,h]);
          }
          const color=parseInt(this.fillStyle.slice(1),16);
          if(!Number.isFinite(color))throw Error('Missing fill');
          for(let yy=y;yy<y+h;yy++)canvas.pixels.fill(color,yy*canvas.w+x,yy*canvas.w+x+w);
        }
      };
    }
  };
  return canvas;
}};
global.window=global;
require('../Web/staff.js');
const ctx={save(){},restore(){},translate(){},scale(){},drawImage(c,x,y){
  assert.equal(x,-30);assert.equal(y+c.height,3);last=c;
}};
function cell(provider,manager,slot,pose,frame=0,time=0,cute=false){
  drawCrew(ctx,50,100,55,slot,pose,time,1,frame/16,provider,manager,cute);
  assert.equal(last.w,60);
  assert.equal(last.height,manager&&pose!=='chair'?67:59);
  return Buffer.from(last.pixels.buffer).toString('base64');
}
const apps=['codex','antigravity','cindy','deepseek'];
const walk=['walk','walkUp','walkDown','deliver','deliverUp','deliverDown'];
const poses=['idle','wait','hold','chair','sit','settle',...walk];
const controls=cell(undefined,false,0,'sit');
assert.equal(controls,cell('codex',false,0,'sit'));
for(const pose of poses){
  const distinct=new Set();
  for(const app of apps){
    const staff=new Set([0,1,2].map(s=>cell(app,false,s,pose)));
    assert.equal(staff.size,pose==='chair'?1:3);
    const manager=cell(app,true,0,pose);
    const cute=cell(app,true,0,pose,0,0,true);
    assert.equal(manager,cell(app,true,1,pose));
    assert.equal(cute,cell(app,true,1,pose,0,0,true));
    assert.equal(manager===cute,pose==='chair');
    assert.equal(cell(app,false,1,pose),cell(app,false,1,pose,0,0,true));
    assert.equal(staff.has(manager),pose==='chair');
    assert.equal(staff.has(cute),pose==='chair');
    distinct.add(manager);
    distinct.add(cute);
    distinct.add(cell(app,false,0,pose));
    for(const [supervisor,preview] of [[false,false],[true,false],[true,true]])for(const slot of supervisor?[0]:[0,1,2]){
      const frames=new Set();
      for(let i=0;i<32;i++){
        const frame=cell(app,supervisor,slot,pose,i%17,i*.171,preview);
        if(i<16)frames.add(frame);
      }
      if(walk.includes(pose))assert.equal(frames.size,16);
    }
  }
  assert.equal(distinct.size,pose==='chair'?4:12);
}
// Office actions keep the chair on the same floor line throughout a turn.
const desk=['desktop','swivel','laptop','think','notes','sip'];
for(const app of apps)for(const slot of [0,1,2]){
  cell(app,false,slot,'sit');
  const casters=last.pixels.slice(54*60);
  const distinct=new Set();
  for(const pose of desk){
    distinct.add(cell(app,false,slot,pose,8));
    const frames=new Set();
    for(let i=0;i<=16;i++){
      frames.add(cell(app,false,slot,pose,i,i/8));
      assert.deepEqual(last.pixels.subarray(54*60),casters);
    }
    assert(frames.size>=3,pose+' should move');
    if(['sip','think','swivel'].includes(pose)){
      assert.equal(cell(app,false,slot,pose,0),cell(app,false,slot,pose,16));
      assert.notEqual(cell(app,false,slot,pose,0),cell(app,false,slot,pose,8));
    }
  }
  assert.equal(distinct.size,desk.length);
}
// Switching styles during a walk keeps every boot contact in the same
// place. Sample the floor around the soles, excluding the small pet at left.
function soles(app,pose,frame,cute){
  cell(app,true,0,pose,frame,0,cute);
  const band=[];
  for(let y=59;y<67;y++)band.push(...last.pixels.subarray(y*60+18,y*60+47));
  return band;
}
for(const app of apps)for(const pose of ['walk','walkUp','walkDown'])for(let i=0;i<16;i++){
  assert.deepEqual(soles(app,pose,i,false),soles(app,pose,i,true));
}
assert(peak<=384);
assert.equal(controls,cell('codex',false,0,'sit'));
console.log('PASS 4 apps, 12 employees, 4 supervisors in 2 styles, '+(poses.length+desk.length)+' poses, '+painted+' cels, peak cache '+peak);
