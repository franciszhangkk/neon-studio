'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
const root=path.join(__dirname,'../Web');
let fallback=0;
const sandbox={
 console,Event,Image:class{
   async decode(){
     const png=fs.readFileSync(path.join(root,this.src));
     this.naturalWidth=png.readUInt32BE(16);
     this.naturalHeight=png.readUInt32BE(20);
     assert.equal(png[25],6,'expected RGBA sheet');
   }
 },window:{dispatchEvent(){},drawCrew(){fallback++}}
};
vm.createContext(sandbox);
for(const file of ['atlas','ensemble'])vm.runInContext(fs.readFileSync(path.join(root,file+'.js'),'utf8'),sandbox);
async function run(){
 const {crewReady,drawCrew}=sandbox.window;
 assert.equal(await crewReady,true);
 const atlas=vm.runInContext('crewRects',sandbox);
 const sources=['codex','antigravity','cindy','deepseek'];
 let current,slot,manager,used=new Set(),ct=0,depth=0;
 const ctx={save(){depth++},restore(){depth--},scale(){},translate(){},beginPath(){},fillRect(){},ellipse(){},stroke(){},
   drawImage(sheet,x,y,w,h,dx,dy,dw,dh){
     const name=sheet.src.split('.')[0];
     const i=atlas[name].findIndex(f=>f[0]===x&&f[1]===y);
     const rect=atlas[name][i];
     assert.ok(rect);
     assert.equal(rect[2],w);assert.equal(rect[3],h);
     if(manager&&current===3)assert.equal(name,'whale');else if(manager){
       assert.ok(name==='leads'||name==='patrol');
       assert.equal(current,Math.floor(i/4),'incorrect provider');
     }else{
       assert.ok(name.startsWith(['codex','anti','cindy','deep'][current]));
       assert.equal(i%5,slot,'identity changed with action')
     }
     assert.ok(x>=0&&y>=0&&x+w<=sheet.naturalWidth&&y+h<=sheet.naturalHeight);
     assert.ok(Math.abs(dy+dh*rect[5]/h)<.001,'feet slipped');
     assert.ok(Math.abs(dh*rect[6]/h-100)<.001,'non-normalized size');
     assert.ok(Math.abs(w/h-dw/dh)<.00001,'stretched cel');
     assert.ok(rect[4]>0&&rect[4]<w&&rect[5]<=h);
     used.add(name+'/'+i);ct++;
   }
 };
 for(const [i,app] of sources.entries()){
   current=i;
   for(const boss of [true,false])for(const pose of ['idle','walk','walkUp','walkDown','wait','hold','deliver','deliverUp','deliverDown','sit','settle']){
     for(let j=0;j<96;j++){
       const before=ct;slot=j%5;manager=boss;
       drawCrew(ctx,70,110,boss?112:106,slot,pose,j/18,j%2===0?-1:1,(j%16)/16,app,boss,true);
       assert.equal(ct,before+1);
       assert.equal(depth,0)
     }
   }
   if(i===3)assert.ok(used.has('whale/5'));else for(const s of ['leads','patrol'])assert.ok(used.has(s+'/'+4*i));
 }
 for(const k of Object.keys(atlas).filter(k=>/Desk|Move/.test(k))){
   assert.equal(atlas[k].length,20);
   for(let i=0;i<20;i++)assert.ok(used.has(k+'/'+i),'unused cel '+k+'/'+i)
 }
 assert.equal(fallback,0);
 drawCrew(ctx,0,0,100,0,'idle',0,1,0,'codex',false,false);
 assert.equal(fallback,1);
 console.log('PASS '+used.size+' distinct Q cels, '+ct+' pose samples, 4 teams, original proportions and foot anchors');
}
run().catch(e=>{console.error(e);process.exitCode=1});
