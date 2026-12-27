// Only the local handoff form can prepare a delivery. It is not exposed as
// an agent-callable tool. Never list targets, steer a turn, or change a task's route.
function createDispatcher({read, write, now, validID, busySince}) {
  const file = 'dispatch.json', reply = 'dispatch-result.json';
  const taskID = s => typeof s === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(s);
  const same = (a,b) => a && b && ['id','project','session','expected','created','expires']
    .every(k => a[k] === b[k]);
  const current = job => Number.isFinite(job.created) && job.created <= now() + 1 &&
    Number.isFinite(job.expires) && job.expires > now() && job.expires - job.created <= 30;
  const valid = job => job && validID(job.id) && current(job) &&
    typeof job.project === 'string' && job.project.startsWith('/') &&
    !job.project.includes('\0') &&
    (job.session === '' ? job.expected === '' : taskID(job.session) && taskID(job.expected));
  const fail = code => { throw Object.assign(new Error('dispatch'), {code}); };
  const bytes = text => {
    let count = 0;
    for (const ch of text) {
      const n = ch.codePointAt(0);
      if (n >= 0xd800 && n <= 0xdfff) fail('INVALID_PARAMS');
      count += n <= 0x7f ? 1 : n <= 0x7ff ? 2 : n <= 0xffff ? 3 : 4;
    }
    return count;
  };
  function validText(job) {
    if (typeof job.text !== 'string' || !job.text.startsWith('接手任务\n') ||
        !job.text.slice(5).trim() || job.text.includes('\0')) return false;
    if (job.purpose === undefined) return bytes(job.text) <= 12000;
    if (job.purpose !== 'handoffSummary' || !job.session ||
        typeof HANDOFF_SUMMARY !== 'object' || bytes(job.text) > HANDOFF_SUMMARY.maxText) return false;
    if (job.text === HANDOFF_SUMMARY.prompt) return true;
    const prefix = HANDOFF_SUMMARY.prompt + HANDOFF_SUMMARY.header;
    if (!job.text.startsWith(prefix)) return false;
    // Exactly two string members; duplicated keys cannot silently overwrite
    // a prior value. Instructions inside either string remain quoted data.
    const string = '"(?:[^"\\\\\\u0000-\\u001f]|\\\\(?:["\\\\/bfnrt]|u[0-9a-fA-F]{4}))*"';
    const pair = '('+string+')\\s*:\\s*('+string+')';
    const match = new RegExp('^\\s*\\{\\s*'+pair+'\\s*,\\s*'+pair+'\\s*\\}\\s*$').exec(job.text.slice(prefix.length));
    if (!match) return false;
    let values;
    try { values = match.slice(1).map(value => JSON.parse(value)); } catch (_) { return false; }
    const [first, a, second, b] = values;
    return ((first === 'task' && second === 'materials') || (first === 'materials' && second === 'task')) &&
      !a.includes('\0') && !b.includes('\0') && bytes(a) + bytes(b) <= HANDOFF_SUMMARY.maxSupplement;
  }
  const known = new Set(['PERMISSION_DENIED','TARGET_UNAVAILABLE','ROUTE_UNAVAILABLE',
    'DELIVERY_REJECTED','INVALID_PARAMS','TASK_BUSY','UNSUPPORTED','EXPIRED']);
  let working = false, prepared, last;

  async function resolve(job) {
    const target = job.session ? {kind:'task',id:job.session} : {kind:'project',id:job.project};
    if (!job.session && (await cindy.tasks.capabilities()).createPermissionMode !== true) fail('UNSUPPORTED');
    const actual = await cindy.targets.resolve(job.session ? {session:job.session} : {target});
    if (!actual || actual.kind !== target.kind || actual.id !== target.id ||
        (actual.detail?.startsWith('/') && actual.detail.normalize('NFC') !== job.project.normalize('NFC'))) {
      fail('TARGET_UNAVAILABLE');
    }
    return target;
  }

  async function poll() {
    if (working) return;
    working = true;
    let job, sending = false;
    try {
      job = await read(file);
      if (!valid(job)) return;
      // A restarted plugin cannot send a commit left over from an old instance.
      if (job.phase === 'prepare') {
        if (last === job.id || (await read(reply))?.id === job.id) return;
        last = job.id;
        prepared = null;
        await resolve(job);
        const fresh = await read(file);
        if (!same(job,fresh) || fresh.phase !== 'prepare' || !current(job)) return;
        prepared = job;
        await write(reply,{id:job.id,state:'ready'});
        return;
      }
      if (job.phase !== 'send' || !same(prepared,job)) return;
      prepared = null;
      if (!validText(job) ||
          !Number.isFinite(job.until) || job.until > now() + 6) fail('INVALID_PARAMS');
      if (now() >= job.until) fail('EXPIRED');
      const target = await resolve(job);
      const input = {target, requestKey:'neon-dispatch-' + job.id, text:job.text, delivery:'queue'};
      if (!job.session) {
        input.permissionMode = 'ask';
        input.title = Array.from(job.text.slice(5).trim().split(/[\r\n]/,1)[0]).slice(0,48).join('');
      }
      const fresh = await read(file);
      if (!same(fresh,job) || fresh.phase !== 'send' || fresh.text !== job.text ||
          fresh.until !== job.until || fresh.purpose !== job.purpose || !current(job) || now() >= job.until) fail('EXPIRED');
      if (job.session && busySince(job.session, job.created * 1000)) fail('TASK_BUSY');
      sending = true;
      const result = await cindy.targets.send(input);
      if (result?.accepted !== true || result.delivery !== 'queue' || !taskID(result.taskId) ||
          (job.session && result.taskId !== job.session)) fail('DELIVERY_UNCERTAIN');
      await write(reply,{id:job.id,state:'accepted',session:result.taskId});
    } catch (error) {
      if (!validID(job?.id)) return;
      const code = known.has(error?.code) ? error.code : sending ? 'DELIVERY_UNCERTAIN' : 'UNAVAILABLE';
      try {
        await write(reply,{id:job.id,state:code === 'DELIVERY_UNCERTAIN' ? 'unknown':'refused',code});
      } catch (_) { /* The client treats a missing receipt as uncertain. */ }
    } finally {
      working = false;
    }
  }
  return poll;
}
