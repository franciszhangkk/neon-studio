'use strict';
// The retired mailbox must remain inert, including for a pre-v2 responder.
const {strict:assert}=require('node:assert');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../CindyBridge/plugin/main.js'),'utf8');
const files=new Map(),accesses=[],calls=[];
let now=1810000000,tick;
const get=file=>JSON.parse(files.get(file)??'null');
async function start(){
  const cindy={async fs(op){
    accesses.push([op.op,op.path]);
    assert.equal(op.path,'heartbeat.json');
    assert.equal(op.op,'write');
    files.set(op.path,op.content);return {ok:true};
  }};
  vm.runInNewContext(source,{cindy,Date:{now:()=>now*1000},
    createResponder:()=>({answer:job=>calls.push(job),diagnostics:()=>({})}),
    setInterval(fn,ms){assert.equal(ms,2000);tick=fn;}});
  await new Promise(resolve=>setImmediate(resolve));
}
(async()=>{
  files.set('request.json',JSON.stringify({id:'a'.repeat(32),expires:now+90,prompt:'公开问题'}));
  for(let i=0;i<3;i++){
    await start();
    await tick();
    now+=2;
    await tick();
    assert.deepEqual(get('heartbeat.json'),{version:1,connectorVersion:2,guestNativeRequired:true,at:now});
    assert.deepEqual(calls,[]);
    assert.equal(get('response.json'),null);
    assert.equal(get('claimed.json'),null);
  }
  assert(accesses.length>=6);
  assert.equal(get('request.json').prompt,'公开问题');
  console.log('PASS Cindy heartbeat and old invitation mailbox ignored across resident ticks and restarts');
})().catch(error=>{console.error(error);process.exitCode=1;});
