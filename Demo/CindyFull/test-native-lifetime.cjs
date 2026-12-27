'use strict';
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const assert = require('node:assert/strict');
const path = require('node:path');
const executable = path.resolve('.build/plugin-lifetime-harness');
const wait = ms => new Promise(r => setTimeout(r, ms));
const alive = pid => { try {process.kill(pid,0); return true;} catch (_) {return false;} };
async function exited(pid) {
  for(let n=0;n<60;n++) {if(!alive(pid)) return; await wait(100);}
  throw new Error('Native process did not exit');
}
(async () => {
  for (const mode of ['graceful','pipe-close','parent-kill']) {
    const parent = spawn(process.execPath, ['-e', `
      const child = require('node:child_process').spawn(${JSON.stringify(executable)}, ['--cindy-managed'], {stdio:['pipe','pipe','ignore']});
      child.stdout.on('data', d=>{if(d.toString().includes('NEON_PLUGIN:ready')) console.log(child.pid);});
      require('node:readline').createInterface({input:process.stdin}).on('line', line=>{
        if(line==='graceful') child.stdin.end('quit\\n');
        if(line==='pipe-close') child.stdin.end();
      });
      child.on('exit',()=>process.exit(0));
    `], {stdio:['pipe','pipe','inherit']});
    let pid;
    try {
      pid = await new Promise((resolve,reject) => {
        const timer = setTimeout(()=>reject(new Error('Native readiness timeout')),10000);
        createInterface({input:parent.stdout}).once('line', line=>{clearTimeout(timer);resolve(Number(line));});
      });
      assert(pid > 1); assert(alive(pid));
      if(mode==='parent-kill') parent.kill('SIGKILL'); else parent.stdin.write(mode+'\n');
      await exited(pid);
      console.log('PASS native lifetime: '+mode);
    } finally { parent.kill('SIGKILL'); if(pid && alive(pid)) process.kill(pid,'SIGKILL'); }
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
