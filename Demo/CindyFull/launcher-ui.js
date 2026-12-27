'use strict';
const strings = {
  en: { title:'Neon Studio', intro:'Open the complete native studio, including desktop scenes, pets and your existing app features.', start:'Open studio', stop:'Quit studio', idle:'Studio is closed.', running:'Studio is running.', busy:'Please wait…', note:'macOS 14+ · This build targets Apple silicon. Closing this page leaves the studio running. Saves remain on this Mac. Python is included; no separate installation is needed. Provider apps, sign-in and quota are still required.', error:'Unable to complete this action. Check plugin permissions and Cindy 0.1.200 or later.', ALREADY_RUNNING:'Another studio is already open. Quit it first, then try again.', UNSUPPORTED_PLATFORM:'This package requires an Apple silicon Mac.', START_TIMEOUT:'Studio startup timed out and was stopped. Open it again and complete any save selection promptly.' },
  zh: { title:'霓虹工作室', intro:'打开完整原生工作室，继续使用桌面场景、桌宠与 App 的全部功能入口。', start:'打开工作室', stop:'退出工作室', idle:'工作室尚未打开。', running:'工作室正在运行。', busy:'正在处理…', note:'macOS 14 及以上 · 本包适用于 Apple 芯片。关闭此页面不退出工作室，存档保留在本机。已内置 Python，无需另外安装；模型接入仍需要相应客户端、登录和额度。', error:'操作未完成，请检查插件权限及 Cindy 0.1.200 或更新版本。', ALREADY_RUNNING:'已有工作室正在运行，请先退出原工作室，再从这里打开。', UNSUPPORTED_PLATFORM:'此安装包需要 Apple 芯片的 Mac。', START_TIMEOUT:'启动等待超时，工作室已停止。请重新打开，并及时完成存档选择。' }
};
let t = strings.en;
let acting = false, refreshing = false, revision = 0, disposed = false;
let actionError = '';
let pollTimer;
const fetches = new Set();

// A stalled host endpoint must not leave the page permanently busy.
async function hostFetch(url, json = false) {
  const controller = new AbortController();
  fetches.add(controller);
  let timer;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('HOST_REQUEST_FAILED');
        return json ? await response.json() : response;
      })(),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error('HOST_TIMEOUT'));
        }, 8000);
      })
    ]);
  } finally { clearTimeout(timer); fetches.delete(controller); }
}

const channel = new BroadcastChannel('neon-studio-launcher-v1');
const pending = new Map();
channel.onmessage = ({data}) => {
  if (data?.type === 'response') pending.get(data.id)?.(data.response);
};
async function request(action) {
  if (disposed) throw new Error('PAGE_CLOSED');
  // The resident background may already be running. A stalled wake response
  // must not block delivery over its public, same-origin channel.
  void hostFetch('/wake').catch(() => {});
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    const send = () => channel.postMessage({type:'request', id, action});
    const retry = setInterval(send, 600);
    const timer = setTimeout(() => { cleanup(); reject(new Error('HOST_TIMEOUT')); }, action === 'start' ? 125000 : 10000);
    function cleanup() { clearInterval(retry); clearTimeout(timer); pending.delete(id); }
    const receive = r => { cleanup(); resolve(r); };
    receive.cancel = () => { cleanup(); reject(new Error('PAGE_CLOSED')); };
    pending.set(id, receive);
    send();
  });
}
function resultState(response) {
  if (!response?.ok) {
    const message = String(response?.message || response?.error?.message || response?.error || '');
    throw new Error(Object.keys(t).find(k => /^[A-Z_]+$/.test(k) && message.includes(k)) || 'error');
  }
  return response.result?.ready ? t.running : t.idle;
}
function errorText(error) { return t[error.message] || t.error; }

async function refresh() {
  if (disposed || document.hidden || acting || refreshing) return;
  refreshing = true;
  const version = revision;
  try {
    const state = resultState(await request('status'));
    if (!disposed && !acting && revision === version)
      document.getElementById('status').textContent = actionError ? state + ' ' + actionError : state;
  } catch (error) {
    if (!disposed && !acting && revision === version)
      document.getElementById('status').textContent = errorText(error);
  } finally { refreshing = false; }
}
async function act(action) {
  if (disposed || acting) return;
  acting = true;
  revision++;
  actionError = '';
  document.querySelectorAll('button').forEach(b => b.disabled = true);
  document.getElementById('status').textContent = t.busy;
  try {
    const state = resultState(await request(action));
    if (!disposed) document.getElementById('status').textContent = state;
  } catch (error) {
    actionError = errorText(error);
    if (!disposed) document.getElementById('status').textContent = actionError;
  } finally {
    acting = false;
    if (!disposed) document.querySelectorAll('button').forEach(b => b.disabled = false);
  }
}
(async () => {
  try { const r = await hostFetch('/app-context', true); t = /^zh\b/i.test(r.context?.uiLocale ?? r.context?.locale ?? '') ? strings.zh : strings.en; } catch (_) {}
  if (disposed) return;
  document.documentElement.lang = t === strings.zh ? 'zh-CN' : 'en';
  for (const id of ['title','intro','start','stop','note']) document.getElementById(id).textContent = t[id];
  document.getElementById('start').onclick = () => act('start');
  document.getElementById('stop').onclick = () => act('stop');
  document.getElementById('status').textContent = t.idle;
  pollTimer = setInterval(refresh, 3000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  refresh();
})();
window.addEventListener('pagehide', () => {
  disposed = true;
  clearInterval(pollTimer);
  fetches.forEach(controller => controller.abort());
  [...pending.values()].forEach(receive => receive.cancel());
  channel.close();
});
