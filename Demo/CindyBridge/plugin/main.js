'use strict';

// One mailbox per Cindy owner and plugin instance. The host provides all I/O.
(() => {
  const validID = id => typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
  const now = () => Date.now() / 1000;
  const responder = createResponder({ read, write, now, validID });
  const initiator = typeof cindy.onHostMessage === 'function';
  let dispatch;
  if (initiator) {
    const receive = createApprovalHandler();
    if (typeof createDispatcher === 'function' && typeof cindy.targets?.list === 'function' &&
        typeof cindy.targets.resolve === 'function' && typeof cindy.targets.send === 'function') {
      dispatch = createDispatcher({ read, write, now, validID, busySince:receive.busySince });
    }
    const invite = createInitiator({ read, write, now });
    cindy.onHostMessage(msg => {
      if (msg?.type === 'tool-call') return invite(msg);
      receive(msg);
      return responder.onEvent?.(msg);
    });
  }
  let publishing = false;

  async function read(path) {
    const result = await cindy.fs({ op: 'read', root: 'data', path });
    if (!result.ok && result.errorCode === 'NOT_FOUND') return undefined;
    if (!result.ok || typeof result.content !== 'string') throw new Error('read');
    return JSON.parse(result.content);
  }

  async function write(path, data) {
    const r = await cindy.fs({ op: 'write', root: 'data', path, content: JSON.stringify(data) });
    if (!r.ok) throw new Error('write');
  }

  // Monitoring and local settings remain independent of App collaboration.
  async function heartbeat() {
    if (publishing) return;
    publishing = true;
    try {
      await write('heartbeat.json', { version: 1, connectorVersion: 2, guestNativeRequired: true, at: now(), ...responder.diagnostics(),
        ...(initiator ? { initiator: true, listenerRequired: true } : {}), ...(dispatch ? {dispatch:true,summarySupplement:true} : {}) });
    } catch (_) {
      // The bridge treats stale heartbeats as offline. Never log message data.
    } finally {
      publishing = false;
    }
  }

  // request.json is a retired executable mailbox. Do not read, claim or
  // consume it, even after plugin/App restart. Only the App owns invitations.
  const tick = async () => {
    await responder.initialized;
    return Promise.all([heartbeat(), dispatch?.(), responder.modelPoll?.().then(changed => changed && heartbeat())]);
  };
  tick();
  setInterval(tick, 2000);
})();
