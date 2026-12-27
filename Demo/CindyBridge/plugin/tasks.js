// Preserve visibility of historical consultations without executing new ones.
function createResponder(bridge) {
  const { read } = bridge;
  const models = createModels(bridge);
  const revealed = new Set();

  async function reveal(taskId) {
    if (!taskId || revealed.has(taskId)) return;
    revealed.add(taskId);
    if (revealed.size > 512) revealed.delete(revealed.values().next().value);
    try { await cindy.tasks.setHidden({ taskId, hidden: false }); }
    catch (_) { /* Still accessible from the plugin's background task list. */ }
  }

  // Includes late plan approvals and events received after a plugin restart.
  // Match only our recorded consultations; normal chats and dispatches stay alone.
  async function onEvent(msg) {
    if (msg?.type !== 'event' || !msg.data) return;
    const attention = ['did-approval-start', 'did-user-input-start'].includes(msg.name)
      || (msg.name === 'did-turn-end' && ['error', 'interrupted'].includes(msg.data.endReason))
      || (msg.name === 'did-task-state-changed'
        && ['needs-interaction', 'error'].includes(msg.data.state?.activity?.phase));
    const taskId = msg.data.sessionId;
    if (!attention || typeof taskId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(taskId)) return;
    try {
      const history = await read('meeting-tasks.json');
      if (history?.version === 1 && Array.isArray(history.tasks)
          && history.tasks.some(t => t.id === taskId)) await reveal(taskId);
    } catch (_) { /* Never interrupt approval reporting or inspect message data. */ }
  }

  return { onEvent, diagnostics:models.diagnostics, modelPoll:models.poll, initialized:models.initialized };
}
