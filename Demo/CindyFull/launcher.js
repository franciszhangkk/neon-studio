// Appended to the unchanged bridge. Messages carry actions, never commands or paths.
(() => {
  const channel = new BroadcastChannel('neon-studio-launcher-v1');
  const pending = new Map();
  channel.onmessage = async ({ data }) => {
    if (!data || data.type !== 'request' || !/^[a-zA-Z0-9-]{1,80}$/.test(data.id) ||
        !['start', 'stop', 'status'].includes(data.action)) return;
    if (!pending.has(data.id)) {
      if (pending.size >= 128) pending.delete(pending.keys().next().value);
      pending.set(data.id, (async () => {
        if (typeof cindy.node?.request !== 'function') return { ok: false, message: 'HOST_UNSUPPORTED' };
        try {
          return await cindy.node.request({ method: 'studio/' + data.action, params: {}, timeoutMs: 120000 });
        } catch (_) { return { ok: false, message: 'HOST_REQUEST_FAILED' }; }
      })());
    }
    channel.postMessage({ type: 'response', id: data.id, response: await pending.get(data.id) });
  };
})();
