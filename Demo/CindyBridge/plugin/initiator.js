// The host injects session_context on each tool call. Only Neon Studio can
// verify project enrollment, current turn and internal child runs. No reading
// chat messages, dispatching in the background, or passing a Cindy callId on.
function createInitiator({ read, write, now }) {
  const request = 'outgoing.json', response = 'incoming.json';
  const issue = (errorCode, message) => ({ ok:false, errorCode, message });
  const busy = issue('BUSY', '已有邀请正在处理，请等待当前答复。');
  const unavailable = issue('UNAVAILABLE', '未能确认工作室的答复。请查看本机会议室，避免重复提交。');
  const offline = issue('UNAVAILABLE', '工作室协作服务未就绪，本次未提交。请独立继续。');
  const notLead = issue('NOT_LEAD', '仅已启用项目的本机主员工可以邀请同事。');
  const validEpoch = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
  let active = false;

  // Only consult the native listener on an explicit call. The plugin’s own
  // heartbeat proves nothing about whether the Studio app is running.
  async function listener() {
    const marker = await read('studio-listener.json');
    if (marker?.version !== 1 || Object.keys(marker).length !== 3 ||
        !validEpoch(marker.epoch) ||
        !Number.isFinite(marker.at)) return null;
    const age = now() - marker.at;
    return age >= -1 && age < 6 ? marker.epoch : null;
  }

  function payload(name, input) {
    const text = (s, limit) => typeof s === 'string' && s.trim() && s.length <= limit &&
      !/[\x00-\x08\x0b\x0c\x0e-\x1f]|\/Users\/|\/private\/var\/|-----BEGIN .*PRIVATE KEY|\b(?:sk-|ghp_|github_pat_|AIza)[\w.-]{12,}|\bbearer\s+\S{8,}|(?:api[_-]?key|password|access[_-]?token|secret)\s*[:=]\s*\S{4,}/i.test(s);
    const { mode, provider, topic, question, conclusion } = input;
    if (name === 'discussion_status') {
      // A status lookup is read-only. Never silently turn a partial review into a lookup.
      if (!('features' in input) && !('reason' in input)) return {};
      const { features, reason } = input;
      if (text(features,96) && text(reason,120)) return { features:features.trim(), reason:reason.trim() };
      return;
    }
    if (name === 'end_discussion' && text(conclusion,800)) return { conclusion:conclusion.trim() };
    if (name === 'ask_colleague' && ['B','C'].includes(mode)
        && ['codex','gemini','deepseek'].includes(provider) && text(topic,80) && text(question,1600))
      return { mode, provider, topic:topic.trim(), question:question.trim() };
  }

  async function exchange(name, input) {
    const ctx = input?.session_context;
    if (!ctx || ctx.workdir_is_local !== true || ctx.workspace_kind !== 'project'
        || !['chat','orca_lead'].includes(ctx.task_kind) || ctx.hidden || ctx.archived
        || typeof ctx.session_id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(ctx.session_id)
        || typeof ctx.workdir !== 'string' || !/^\/[^\x00-\x1f]{1,4095}$/.test(ctx.workdir))
      return notLead;
    const args = payload(name, input);
    if (!args) return issue('INVALID_ARGUMENT', '请核对工具参数，发言仅限可公开的匿名摘要。简单任务请独立完成。');

    const listenerEpoch = await listener();
    if (!listenerEpoch) return offline;
    // A plugin-created consultation must never invite another guest.
    const history = await read('meeting-tasks.json');
    if (history !== undefined && (history?.version !== 1 || !Array.isArray(history.tasks)
        || history.tasks.some(t => !t || t.id === ctx.session_id))) return notLead;
    const pending = await read(request);
    // A joint restart can strand an invitation for up to 110 seconds. Only
    // replace it if it belongs to a different, identifiable listener.
    if (pending?.id && (!Number.isFinite(pending.expires) || pending.expires > now()) &&
        (!validEpoch(pending.listenerEpoch) || pending.listenerEpoch === listenerEpoch)) return busy;
    // Host I/O can outlive the listener that accepted the call.
    if (await listener() !== listenerEpoch) return offline;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join('');
    const expires = now() + (name === 'ask_colleague' ? 110 : 12);
    try {
      await write(request, { id, expires, listenerEpoch, session:ctx.session_id, project:ctx.workdir,
        kind:ctx.task_kind, name, args });
      while (now() < expires) {
        await new Promise(done => setTimeout(done, 400));
        if (now() >= expires) break;
        if ((await read(request))?.id !== id) return unavailable;
        const reply = await read(response);
        // Reject even a matching late reply if Studio stopped or restarted.
        if (await listener() !== listenerEpoch) return unavailable;
        if (reply?.id !== id) continue;
        if (now() >= expires || typeof reply.error !== 'boolean'
            || typeof reply.text !== 'string' || !reply.text.trim() || reply.text.length > 32768)
          return unavailable;
        if (reply.error) return issue('DISCUSSION_FAILED', reply.text);
        return { ok:true, result:{ text:reply.text } };
      }
      return issue('TIMEOUT', '工作室未及时回复。请确认它已打开并查看会议室，不要重复提交。');
    } catch (_) {
      // A failed write or a lost reply might still mean Studio received it.
      return unavailable;
    } finally {
      // Leave unrelated (or replacement) mail alone even across restarts.
      for (const path of [request,response]) {
        try {
          if ((await read(path))?.id === id) await write(path, {});
        } catch (_) { /* The service also enforces expiry and deduplication. */ }
      }
    }
  }

  return async function invite(msg) {
    const callId = msg.callId;
    if (!(typeof callId === 'string' && callId) && !Number.isSafeInteger(callId)) return;
    let answer = busy;
    if (!active) {
      active = true;
      try { answer = await exchange(msg.tool, msg.args); }
      catch (_) { answer = offline; } // Preflight failed before a write was attempted.
      finally { active = false; }
    }
    try { await cindy.send({ type:'tool-result', callId, ...answer }); }
    catch (_) { /* The host may have canceled the call. Never resubmit. */ }
  };
}
