// Model-free EOF reproduction. The local broker implements capabilities only.
// Never connects to Cindy, an API endpoint, a project connector or a model.
'use strict';
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../..');
const python=process.argv.includes('--python');
const quote=s=>"'"+s.replaceAll("'","'\\''")+"'";
async function run(delay) {
  const directory=fs.mkdtempSync('/private/tmp/neon-eof-');fs.chmodSync(directory,0o700);
  const nonce='a'.repeat(32),events=[],children=[];let received=0,complete=false,receiver;
  const started=performance.now(),emit=(event,extra={})=>events.push({ms:Math.round(performance.now()-started),event,...extra});
  const timer=setTimeout(()=>{for(const child of children)child.kill('SIGKILL');},8000);
  try {
    receiver=python?spawn('/usr/bin/python3',['-I',path.join(__dirname,'eof_receiver.py'),directory,nonce,'test-target','test-schedule'],{stdio:['pipe','pipe','pipe']}):spawn(path.join(root,'.build/cindy-native-probe'),[directory,nonce,'test-target','test-schedule'],{stdio:['pipe','pipe','pipe']});children.push(receiver);
    receiver.stderr.resume();
    const lines=createInterface({input:receiver.stdout});
    let helper,helperDone;
    for await(const line of lines) {
      const data=JSON.parse(line);emit('receiver',data);
      if(data.event==='LISTENING') {
        // Match the official runner transport, including Node/libuv stdio sockets.
        const command='exec /usr/bin/python3 -I '+quote(path.join(root,'Demo/Tests/CindyAdmission/pipe_helper.py'))+' --socket '+quote(directory+'/admission.sock')+' --nonce '+quote(nonce);
        helper=spawn(command,{shell:true,cwd:directory,detached:true,stdio:['pipe','pipe','pipe']});children.push(helper);
        helper.stdin.on('error',e=>emit('host-input-error',{code:e.code}));
        helper.stdin.on('close',()=>emit('host-input-close'));
        helper.stdout.on('end',()=>emit('host-output-end'));
        helper.stderr.on('data',b=>emit('helper-diagnostic',{stage:b.toString().trim()}));
        helperDone=new Promise(resolve=>helper.on('close',(code,signal)=>{emit('helper-close',{code,signal});resolve();}));
        let buffered='';
        helper.stdout.on('data',chunk=>{
          buffered+=chunk;
          while(buffered.includes('\n')) {
            const at=buffered.indexOf('\n'),frame=JSON.parse(buffered.slice(0,at));buffered=buffered.slice(at+1);
            emit('host-frame',{type:frame.type,method:frame.method??''});
            if(frame.type==='complete'){complete=true;helper.stdin.end();continue;}
            assert.equal(frame.type,'call');assert.equal(frame.method,'host.capabilities');received++;
            const answer={protocol:'cindy-script/1',type:'call_result',id:frame.id,ok:true,result:{protocol:'cindy-script/1',granted:['sessions.dispatch'],methods:[{method:'sessions.dispatch',available:true}]}};
            setTimeout(()=>{emit('host-answer');helper.stdin.write(JSON.stringify(answer)+'\n');},delay);
          }
        });
        helper.stdin.write(JSON.stringify({protocol:'xdt-maker-script/1',type:'start',context:{scheduleId:'test-schedule',targetSessionId:'test-target',runId:'test-run'}})+'\n');
      } else if(data.event==='READY')receiver.stdin.write('capabilities\n');
      else if(['CAPABILITIES','REJECTED','STOPPED'].includes(data.event))receiver.stdin.write('quit\n');
    }
    if(helperDone)await helperDone;
    return {receiver:python?'python':'native',delay,received,complete,events};
  } finally {
    clearTimeout(timer);for(const child of children)if(child.exitCode===null)child.kill('SIGKILL');
    fs.rmSync(directory,{recursive:true,force:true});
  }
}
(async()=>{for(const delay of [0,40])console.log(JSON.stringify(await run(delay)));})().catch(e=>{console.error(e);process.exitCode=1;});
