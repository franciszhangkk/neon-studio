'use strict';

// Cindy Desktop's metadata-only events. No message, tool, history or control hooks.
function createApprovalHandler() {
  const sessions = new Map();
  const names = new Set(['did-turn-start', 'did-turn-end', 'did-approval-start',
    'did-approval-end', 'did-user-input-start', 'did-user-input-end']);
  let dirty = false, writing = false, droppedAt = 0;
  const fresh = () => ({
    startedAt: 0, previousStart: 0, endedAt: 0, reason: '', askedAt: 0, resolvedAt: 0,
    approval: new Set(), input: new Set()
  });

  // One writer, and at most one pending write. A slow host must never replace
  // the latest state with an earlier response. Request IDs stay in RAM only.
  async function publish() {
    dirty = true;
    if (writing) return;
    writing = true;
    try {
      while (dirty) {
        dirty = false;
        const now = Date.now(), rows = [];
        for (const [id, s] of sessions) {
          const { startedAt, endedAt, reason, askedAt, resolvedAt } = s;
          const approvals = s.approval.size, inputs = s.input.size;
          if (!approvals && !inputs && now - Math.max(startedAt, endedAt, resolvedAt) > 86400000) {
            sessions.delete(id);
            continue;
          }
          rows.push({ id, startedAt, endedAt, reason, askedAt, resolvedAt, approvals, inputs });
        }
        const content = JSON.stringify({ version: 1, writtenAt: now, droppedAt, sessions: rows });
        await cindy.fs({ op: 'write', root: 'data', path: 'status.json', content });
      }
    } catch (_) {
      // Never log event data. A later heartbeat retries the latest snapshot.
    } finally {
      writing = false;
    }
  }

  function receive(msg) {
    if (!msg || msg.type !== 'event') return;
    if (msg.dropped > 0) {
      // The missing event could be an end. No earlier pairing is reliable.
      sessions.clear();
      droppedAt = Date.now();
      publish();
    }
    if (!names.has(msg.name) || !msg.data) return;
    const id = msg.data.sessionId;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return;
    const now = Date.now();
    const at = Number.isSafeInteger(msg.ts) && msg.ts > 0 && msg.ts <= now + 10000 ? msg.ts : now;
    const s = sessions.get(id) || fresh();

    if (msg.name === 'did-turn-start') {
      if (at <= s.startedAt || at < s.endedAt) return;
      s.previousStart = s.startedAt;
      s.startedAt = at;
      s.endedAt = s.resolvedAt = 0;
      s.reason = '';
      if (!s.approval.size && !s.input.size) s.askedAt = 0;
    } else if (msg.name === 'did-turn-end') {
      if (at < s.startedAt || at < s.endedAt) return;
      if (!['completed', 'interrupted', 'error'].includes(msg.data.endReason)) return;
      const start = msg.data.turnStartedAt;
      if (Number.isSafeInteger(start) && start > 0 && start <= at) {
        // Keep the one-second timing tolerance, but never let a known older
        // turn close a fast follow-up. Validate before changing the next snapshot.
        if (start <= s.previousStart || start + 1000 < s.startedAt) return;
        s.startedAt = start;
      }
      s.endedAt = at;
      s.reason = msg.data.endReason;
      // A plan review can start *after* the end of its generating turn.
    } else {
      const request = msg.data.requestId;
      if (typeof request !== 'string' || !request || request.length > 512) return;
      const pending = msg.name.startsWith('did-approval-') ? s.approval : s.input;
      if (msg.name.endsWith('-start')) {
        if (pending.has(request)) return;
        pending.add(request);
        s.askedAt = at;
      } else {
        if (!pending.delete(request)) return;
        if (!s.approval.size && !s.input.size) s.resolvedAt = at;
      }
    }
    sessions.set(id, s);
    publish();
  }
  receive.busySince = (id, since) => {
    const s = sessions.get(id);
    return droppedAt >= since || !!s && (s.startedAt > s.endedAt ||
      s.startedAt >= since || s.approval.size > 0 || s.input.size > 0);
  };
  publish();
  setInterval(publish, 15000);
  return receive;
}
