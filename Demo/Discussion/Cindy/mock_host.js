'use strict';

// test_roundtrip.py launches this process with a disposable working directory.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = ['../../CindyBridge/plugin/main.js', 'quick_fixture.js'].map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n');
const paths = new Set(['request.json', 'response.json', 'heartbeat.json', 'claimed.json']);
if (path.basename(process.cwd()) !== '_ns__local__studio-discussion') {
  throw new Error('Expected the temporary mailbox created by test_roundtrip.py');
}

const cindy = {
  async fs({ op, root, path: file, content }) {
    if (root !== 'data' || !paths.has(file)) throw new Error('Unexpected Cindy file access');
    if (op === 'read') {
      try {
        return { ok: true, content: fs.readFileSync(file, 'utf8') };
      } catch (error) {
        if (error.code === 'ENOENT') return { ok: false, errorCode: 'NOT_FOUND' };
        throw error;
      }
    }
    if (op !== 'write' || file === 'request.json') throw new Error('Unexpected Cindy write');
    fs.writeFileSync(file + '.tmp', content);
    fs.renameSync(file + '.tmp', file);
    return { ok: true };
  },
  async send() { throw new Error('Retired mailbox must never execute a model'); }
};

// Accelerate the polling interval without changing the production plugin.
vm.runInNewContext(source, { cindy, setInterval: fn => setInterval(fn, 50) });
