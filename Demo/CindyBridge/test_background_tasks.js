'use strict';

// Exercise consultation visibility with a fake public SDK and in-memory metadata.
// No installed Cindy instance, user messages, or model requests are accessed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, 'plugin/tasks.js'), 'utf8');
const copy = value => JSON.parse(JSON.stringify(value));
const failure = code => Object.assign(new Error('private failure detail'), { code });

function fixture(options = {}, disk = new Map()) {
  let clock = 1800000000, serial = 0, reads = 0;
  const calls = { create: [], send: [], reveal: [], cancel: [], pin: [] };
  const route = { model: 'test-model', agentKind: 'cc', providerId: 'test-provider' };
  const read = async name => {
    if (options.storageFails) throw failure('STORAGE');
    return disk.has(name) ? copy(disk.get(name)) : undefined;
  };
  const write = async (name, value) => { disk.set(name, copy(value)); };
  const bridge = { read, write, now: () => clock,
    current: async () => !(options.withdrawnBeforeCreate || options.withdrawnAfterCreate && calls.create.length) };
  const task = id => ({ taskId: id, revision: 9, permissionMode: 'ask',
    hidden: options.visibleResult ? false : true, resolvedConfig: route });
  const run = status => ({ runId: 'run-1', acceptedConfig: route, status, outputMessageId: 'final' });
  const cindy = { tasks: {
    async capabilities() { return { hiddenTasks: true, operations: ['create', 'setHidden'] }; },
    async create(args) {
      calls.create.push(copy(args));
      if (options.createFails) throw failure('PERMISSION_DENIED');
      return task('consultation-' + ++serial);
    },
    async send(args) {
      calls.send.push(copy(args));
      // The durable ownership record must exist before work begins.
      assert(disk.get('meeting-tasks.json').tasks.some(item => item.id === args.taskId));
      if (options.sendFails) throw failure('INTERNAL');
      return run('running');
    },
    async getRun() {
      if (options.pollFails) throw failure('INTERNAL');
      if (options.timeout) { clock += 100; return run('running'); }
      return run(options.terminal || 'completed');
    },
    async readMessages() {
      reads++;
      return { items: [
        { role: 'assistant', id: 'draft', content: 'Unrelated draft' },
        { role: 'assistant', id: 'final', content: options.noText ? '' : 'Consultation answer' }
      ] };
    },
    async setHidden(args) {
      calls.reveal.push(copy(args));
      if (options.revealWait) await options.revealWait;
      if (options.revealFails) throw failure('PERMISSION_DENIED');
      return { taskId: args.taskId, hidden: false };
    },
    async cancel(args) { calls.cancel.push(copy(args)); }
  } };
  const models = {
    async forJob() {
      if (options.capabilityFails) throw failure('CAPABILITY');
      return { route, label: 'Test model' };
    },
    same: (left, right) => left?.model === right?.model,
    routeOf: value => value,
    async pin(...args) { calls.pin.push(copy(args)); },
    diagnostics: () => ({}), poll: async () => {}, initialized: Promise.resolve()
  };
  const responder = vm.runInNewContext(source + '\ncreateResponder(bridge);', {
    cindy, bridge, createModels: () => models,
    setTimeout: callback => setImmediate(callback)
  });
  const job = () => ({ id: 'job-' + (serial + 1), prompt: 'Public consultation question',
    expires: clock + 90, selection: 'selection-1' });
  const event = (name, id = 'consultation-1', fields = {}) => ({
    type: 'event', name, ts: clock * 1000,
    data: { sessionId: id, requestId: 'request-1', ...fields,
      get text() { throw Error('Event text must not be read'); },
      get content() { throw Error('Event content must not be read'); }
    }
  });
  return { responder, calls, disk, job, event, reads: () => reads };
}

async function testBackgroundTasks() {
  // A loaded v2 responder has no invitation execution entry point.
  const success = fixture();
  assert.equal(success.responder.answer, undefined);
  success.disk.set('meeting-tasks.json', {version:1, tasks:[
    {id:'consultation-1',at:1800000000}, {id:'consultation-2',at:1800000000}
  ]});
  assert.deepEqual(success.calls.create, []);
  assert.deepEqual(success.calls.send, []);

  // A deferred approval or question can arrive after completion or a plugin restart.
  // Only IDs in the consultation ledger qualify; names and message contents do not.
  for (const [name, fields] of [
    ['did-approval-start', {}], ['did-user-input-start', {}],
    ['did-turn-end', { endReason: 'error' }], ['did-turn-end', { endReason: 'interrupted' }],
    ['did-task-state-changed', { state: { activity: { phase: 'needs-interaction' } } }],
    ['did-task-state-changed', { state: { activity: { phase: 'error' } } }]
  ]) {
    const state = fixture({}, success.disk);
    await state.responder.onEvent(state.event(name, 'ordinary-user-task', fields));
    assert.deepEqual(state.calls.reveal, []);
    await state.responder.onEvent(state.event(name, 'consultation-1', fields));
    assert.deepEqual(state.calls.reveal, [{ taskId: 'consultation-1', hidden: false }]);
    assert.equal(state.reads(), 0);
    assert.equal(state.calls.create.length, 0);
    assert.equal(state.calls.send.length, 0);
  }

  const ignored = fixture({}, success.disk);
  for (const msg of [null, {}, { type: 'tool-call', name: 'did-approval-start' },
    ignored.event('did-turn-start'), ignored.event('did-turn-end', 'consultation-1', { endReason: 'completed' }),
    ...['completed', 'running', 'idle'].map(phase => ignored.event('did-task-state-changed',
      'consultation-1', { state: { activity: { phase } } })),
    ignored.event('did-approval-end'), ignored.event('did-user-input-end'),
    ignored.event('did-approval-start', '../other-task')]) await ignored.responder.onEvent(msg);
  assert.deepEqual(ignored.calls.reveal, []);

  // Duplicate overlapping events cannot loop a permission request or hide a task again.
  let finishReveal;
  const revealWait = new Promise(resolve => { finishReveal = resolve; });
  const duplicate = fixture({ revealWait, revealFails: true }, success.disk);
  const pending = duplicate.responder.onEvent(duplicate.event('did-approval-start'));
  await new Promise(resolve => setImmediate(resolve));
  await duplicate.responder.onEvent(duplicate.event('did-user-input-start'));
  finishReveal();
  await pending;
  await duplicate.responder.onEvent(duplicate.event('did-approval-start'));
  assert.deepEqual(duplicate.calls.reveal, [{ taskId: 'consultation-1', hidden: false }]);

  const corrupt = fixture();
  corrupt.disk.set('meeting-tasks.json', { version: 1, tasks: 'invalid' });
  await corrupt.responder.onEvent(corrupt.event('did-approval-start'));
  assert.deepEqual(corrupt.calls.reveal, []);
  const unreadable = fixture({ storageFails: true });
  await unreadable.responder.onEvent(unreadable.event('did-approval-start'));
  assert.deepEqual(unreadable.calls.reveal, []);
  console.log('PASS Cindy retired guest execution, historical consultation visibility, deferred interactions and ownership');
}

module.exports = testBackgroundTasks;
if (require.main === module) testBackgroundTasks().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
