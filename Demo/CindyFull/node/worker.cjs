'use strict';
const { createInterface } = require('node:readline');
const path = require('node:path');
const fs = require('node:fs');
const { createManager } = require('./manager.cjs');
// Cindy loads this entry through its bootstrap. Always register stdio handlers.
  const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../runtime.json'), 'utf8'));
  const manager = createManager({ executable: path.resolve(__dirname, '../native/NeonStudio.app/Contents/MacOS/Studio'), arch: config.arch });
  const input = createInterface({ input: process.stdin });
  let closing = false;
  const close = async () => { if (closing) return; closing = true; await manager.stop(); process.exit(0); };
  input.on('close', close);
  process.on('SIGTERM', close); process.on('SIGINT', close);
  input.on('line', async line => {
    let request;
    try {
      if (line.length > 8192) throw new Error('INVALID_REQUEST');
      request = JSON.parse(line);
      if (closing || request.jsonrpc !== '2.0' || !['studio/start', 'studio/stop', 'studio/status'].includes(request.method))
        throw new Error('INVALID_REQUEST');
      const method = request.method.slice(7);
      const result = await manager[method]();
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }) + '\n');
    } catch (error) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: request?.id ?? null,
        error: { code: -32000, message: error.message } }) + '\n');
    }
  });
