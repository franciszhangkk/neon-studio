'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createManager } = require('./node/manager.cjs');
const fs = require('node:fs');
const vm = require('node:vm');

function fixture(script, options = {}) {
  let launches = 0, process;
  const manager = createManager({ executable: '/relocated path/NeonStudio.app/Contents/MacOS/Studio',
    arch:'arm64', machine:'arm64', platform:'darwin', timeout:1500,
    spawnApp(exe, args, opts) {
      launches++;
      assert.equal(exe, '/relocated path/NeonStudio.app/Contents/MacOS/Studio');
      assert.deepEqual(args, ['--cindy-managed']);
      assert.equal(opts.detached, false);
      process = spawn(global.process.execPath, ['-e', script], { stdio: ['pipe','pipe','ignore'] });
      return process;
    }, ...options });
  return { manager, launches: () => launches, child: () => process };
}
const app = `console.log('NEON_PLUGIN:ready'); require('node:readline').createInterface({input:process.stdin}).on('line', line => { if(line==='quit') process.exit(0); }).on('close',()=>process.exit(0));`;

test('concurrent open is idempotent; reopen focuses; stop waits for actual exit', async () => {
  const f = fixture(app);
  try {
    const results = await Promise.all([f.manager.start(), f.manager.start(), f.manager.start()]);
    assert(results.every(r => r.ready)); assert.equal(f.launches(), 1);
    await f.manager.start(); assert.equal(f.launches(), 1);
    const pid = f.child().pid;
    const stopped = await f.manager.stop();
    assert.equal(stopped.running, false);
    assert.throws(() => process.kill(pid, 0));
    await f.manager.start(); assert.equal(f.launches(), 2);
  } finally { await f.manager.stop(); }
});
test('reject unsupported hardware before launching', async () => {
  const f = fixture(app, { machine:'x64' });
  await assert.rejects(f.manager.start(), /UNSUPPORTED_PLATFORM/);
  assert.equal(f.launches(), 0);
});
test('existing standalone app is reported, not claimed or terminated', async () => {
  const f = fixture(`console.log('NEON_PLUGIN:already-running');`);
  await assert.rejects(f.manager.start(), /ALREADY_RUNNING/);
  await f.manager.stop();
});
test('startup timeout closes only the launched child', async () => {
  const f = fixture(`require('node:readline').createInterface({input:process.stdin}).on('line',()=>process.exit(0));`, {timeout:200});
  await assert.rejects(f.manager.start(), /START_TIMEOUT/);
  await f.manager.stop(); assert.equal(f.manager.status().running, false);
});
test('early native failure never reports ready', async () => {
  const f = fixture('process.exit(2)');
  await assert.rejects(f.manager.start(), /APP_EXITED/);
  assert.equal(f.manager.status().ready, false);
});
test('page retries are deduplicated and arbitrary commands are ignored', async () => {
  let channel, calls = 0; const responses = [];
  class Channel { constructor() {channel=this;} postMessage(data) {responses.push(data);} }
  vm.runInNewContext(fs.readFileSync(require.resolve('./launcher.js'),'utf8'), {
    BroadcastChannel:Channel, cindy:{node:{request:async request => {
      calls++; assert.equal(request.method, 'studio/start'); return {ok:true,result:{ready:true}};
    }}}
  });
  const data = {type:'request',id:'repeat-1',action:'start'};
  await Promise.all([channel.onmessage({data}), channel.onmessage({data})]);
  assert.equal(calls,1); assert.equal(responses.length,2);
  await channel.onmessage({data:{...data,id:'bad',action:'exec'}});
  assert.equal(calls,1);
});
