'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, 'plugin/approvals.js'), 'utf8')
  + '\ncindy.onHostMessage(createApprovalHandler());';
const manifest = require('./plugin/ghost.json');
assert.deepEqual(manifest.subscribe, { topics: ['turn','activity','task-state'] });
assert.equal(manifest.fs, true);
assert.equal(manifest.launch, 'resident');
assert.deepEqual(manifest.agent, { tasks: true, targets: true, hiddenTasks: true });
assert.equal(manifest.showTaskPreferences, true);
assert(!('network' in manifest || 'hooks' in manifest || 'systemPrompt' in manifest));
assert.equal(manifest.sessionContext, true);
assert.deepEqual(manifest.tools.map(t=>t.name), ['discussion_status','ask_colleague','end_discussion']);
assert(manifest.tools.every(t=>t.exposure === 'startup' && !('approval' in t)));

let event, timer, clock = 2000000, pendingWrite, fail = false, block = false;
const writes = [];
const cindy = {
  onHostMessage(callback) { event = callback; },
  async fs(request) {
    assert.equal(request.op, 'write');
    assert.equal(request.root, 'data');
    assert.equal(request.path, 'status.json');
    if (fail) throw Error('fixture host unavailable');
    if (block) {
      block = false;
      await new Promise(resolve => { pendingWrite = resolve; });
    }
    writes.push(JSON.parse(request.content));
    return { ok:true };
  }
};
vm.runInNewContext(source, { cindy, Date: { now: () => clock },
  setInterval(callback, ms) { assert.equal(ms, 15000); timer = callback; } });
const send = (name, requestId, extra = {}, meta = {}) => event({
  type: 'event', name, ts: ++clock, ...meta,
  data: { sessionId: 'sid', requestId, ...extra, model: 'excluded', usage: { requests:['excluded'] },
    get text() { throw Error('body must not be read'); } }
});
const flush = () => new Promise(resolve => setImmediate(resolve));
const current = () => writes.at(-1).sessions[0];

(async () => {
  await flush();
  assert.equal(writes.at(-1).sessions.length, 0);
  send('did-turn-start');
  send('did-approval-start','opaqueA');
  send('did-approval-start','opaqueA');
  send('did-approval-start','opaqueB');
  send('did-user-input-start','opaqueQ');
  await flush();
  assert.equal(current().approvals, 2);
  assert.equal(current().inputs, 1);
  send('did-approval-end','opaqueQ'); // different signal type
  send('did-approval-end','opaqueA');
  send('did-turn-end', null, {endReason:'completed', turnStartedAt:2000001});
  await flush();
  assert.equal(current().approvals, 1);
  assert.equal(current().inputs, 1);
  assert.equal(current().reason, 'completed');
  send('did-approval-end','opaqueB');
  send('did-user-input-end','opaqueQ');
  await flush();
  assert.equal(current().resolvedAt, clock);
  send('did-approval-start','opaquePlan');
  await flush();
  assert.equal(current().approvals, 1);
  clock += 86400000 * 3;
  timer();
  await flush();
  assert.equal(current().approvals, 1);
  assert.equal(writes.at(-1).writtenAt, clock);
  send('did-thinking-start',null,{}, {dropped:1});
  await flush();
  assert.equal(writes.at(-1).sessions.length, 0);
  assert.equal(writes.at(-1).droppedAt, clock);
  const before = writes.length;
  block = true;
  send('did-turn-start');
  send('did-approval-start','opaqueC');
  send('did-approval-end','opaqueC');
  send('did-turn-end',null,{endReason:'interrupted'});
  await flush();
  assert.equal(writes.length, before);
  pendingWrite();
  await flush();
  assert.equal(writes.length, before+2);
  assert.equal(current().reason, 'interrupted');
  assert.equal(current().approvals, 0);
  fail = true;
  send('did-turn-start');
  await flush();
  fail = false;
  timer();
  await flush();
  assert.equal(current().reason, '');
  send('did-turn-end',null,{turnStartedAt:2000000,endReason:'completed'});
  await flush();
  assert.equal(current().reason, '');
  // Fast follow-up: a delayed end for the previous turn must not end this one.
  const previousStart = current().startedAt;
  send('did-turn-end',null,{turnStartedAt:previousStart,endReason:'interrupted'});
  send('did-turn-start');
  const followupStart = clock;
  send('did-turn-end',null,{turnStartedAt:previousStart,endReason:'interrupted'});
  await flush();
  assert.equal(current().reason, '', 'A previous turn cannot interrupt its follow-up');
  assert.equal(current().startedAt, followupStart);
  // Discarded events must not mutate the status published on the next heartbeat.
  send('did-turn-end',null,{turnStartedAt:clock,endReason:'unknown'});
  timer();
  await flush();
  assert.equal(current().startedAt, followupStart);
  send('did-turn-end',null,{turnStartedAt:followupStart,endReason:'completed'});
  await flush();
  assert.equal(current().reason, 'completed');
  assert(!/excluded|opaque/.test(JSON.stringify(writes)));
  console.log('PASS Cindy event pairing, overlap, dropped events, plan review, heartbeat, write ordering, no payload');
  await require('./test_initiator.js')();
  await require('./test_summary_dispatch.js')();
})().catch(error => { console.error(error); process.exitCode = 1; });
