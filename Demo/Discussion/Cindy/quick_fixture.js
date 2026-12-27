function createResponder() {
  async function answer({ id, prompt }) {
    let result;
    try {
      result = await cindy.send({
        type: 'cindy-request', kind: 'oneshot_text', prompt, maxTokens: 1200
      });
    } catch (_) {
      return { id, error: 'Cindy 讨论中断，请检查插件状态。' };
    }
    if (!result?.ok) {
      const messages = {
        NO_CANDIDATE: '请在 Cindy 插件详情的「模型与任务」中选择可用模型。',
        TIMEOUT: 'Cindy 回复超时。',
        RATE_LIMITED: 'Cindy 正忙，请稍后再邀请。',
        PERMISSION_DENIED: '请检查 Cindy 讨论插件是否已授权并启用。'
      };
      const code = result?.errorCode;
      return { id, error: Object.hasOwn(messages, code) ? messages[code] : 'Cindy 暂时无法回复，请检查模型设置。' };
    }
    const text = typeof result.text === 'string' ? result.text.trim() : '';
    if (!text) return { id, error: 'Cindy 没有返回文字。' };
    const reply = { id, text };
    if (typeof result.model === 'string' && result.model.length <= 128) reply.model = result.model;
    return reply;
  }

  return { answer, diagnostics: () => ({}) };
}
