'use strict';
const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const path = require('node:path');
function createManager({ executable, arch, platform = process.platform, machine = process.arch,
                         spawnApp = spawn, timeout = 110000 }) {
  let child, starting, stopping, ready = false, lastExit = null;
  const status = () => ({ running: !!child, ready, lastExit, platform, arch });
  async function start() {
    if (stopping) await stopping;
    if (starting) return starting;
    if (child && ready) { child.stdin.write('show\n'); return status(); }
    if (platform !== 'darwin' || machine !== arch) throw new Error('UNSUPPORTED_PLATFORM');
    starting = new Promise((resolve, reject) => {
      let settled = false;
      const finish = (error) => {
        if (settled) return;
        settled = true; clearTimeout(timer);
        error ? reject(new Error(error)) : resolve(status());
      };
      const timer = setTimeout(() => { finish('START_TIMEOUT'); stop(); }, timeout);
      try {
        child = spawnApp(executable, ['--cindy-managed'], {
          cwd: path.dirname(executable), stdio: ['pipe', 'pipe', 'ignore'],
          detached: false, env: { ...process.env }
        });
        const current = child;
        // Never propagate raw application output or private activity data.
        current.stdin.on('error', () => {});
        createInterface({ input: current.stdout }).on('line', line => {
          if (line === 'NEON_PLUGIN:ready') { ready = true; finish(); }
          if (line === 'NEON_PLUGIN:already-running') finish('ALREADY_RUNNING');
        });
        current.once('error', () => { if (child === current) child = undefined; finish('START_FAILED'); });
        current.once('exit', (code, signal) => {
          if (child === current) { child = undefined; ready = false; lastExit = { code, signal }; }
          finish('APP_EXITED');
        });
      } catch (_) { child = undefined; finish('START_FAILED'); }
    });
    try { return await starting; } finally { starting = undefined; }
  }
  async function stop() {
    if (stopping) return stopping;
    const current = child;
    if (!current) return status();
    stopping = new Promise(resolve => {
      const timer = setTimeout(() => current.kill('SIGKILL'), 5000);
      current.once('exit', () => { clearTimeout(timer); resolve(status()); });
      current.stdin.end('quit\n');
    });
    try { return await stopping; } finally { stopping = undefined; }
  }
  return { start, stop, status };
}

module.exports = { createManager };
