'use strict';

// JSONL <-> the official local app-server WebSocket. No native helper APIs,
// approval decisions, account data, frame logs, or third-party dependencies.
// argv: installed ws library path, previously validated actual Unix socket.
const net = require('net');
const {ws: WebSocket} = require(process.argv[2]);
const limit = 128 * 1024 * 1024;
const socket = new WebSocket('ws://localhost/rpc', {
  createConnection: () => net.createConnection({path: process.argv[3]}),
  perMessageDeflate: false, maxPayload: limit, handshakeTimeout: 15000
});
let buffer = Buffer.alloc(0), opened = false, sending = false, ended = false, stopped = false;
process.stdin.pause();
function fail() {
  if (stopped) return;
  stopped = true;
  process.stdin.pause();
  socket.terminate();
  process.stderr.write('Neon public WebSocket transport closed.\n');
  process.exitCode = 1;
  process.stdout.end(() => process.exit(1));
}
function pump() {
  if (!opened || sending || stopped) return;
  const boundary = buffer.indexOf(10);
  if (boundary < 0) {
    if (ended) { if (buffer.length) fail(); else socket.close(); }
    else process.stdin.resume();
    return;
  }
  const frame = buffer.subarray(0, boundary);
  buffer = buffer.subarray(boundary + 1);
  if (frame.length === 0) return pump();
  sending = true;
  process.stdin.pause();
  socket.send(frame, {binary: false}, error => {
    sending = false;
    if (error) return fail();
    pump();
  });
}
process.stdin.on('data', chunk => {
  process.stdin.pause();
  if (buffer.length + chunk.length > limit) return fail();
  buffer = Buffer.concat([buffer, chunk]);
  pump();
});
process.stdin.on('end', () => { ended = true; pump(); });
process.stdin.on('error', fail);
process.stdout.on('error', fail);
socket.on('open', () => { opened = true; pump(); });
socket.on('message', (data, binary) => {
  if (binary) return fail();
  if (!process.stdout.write(Buffer.concat([data, Buffer.from('\n')]))) {
    socket.pause();
    process.stdout.once('drain', () => { if (!stopped) socket.resume(); });
  }
});
socket.on('error', fail);
socket.on('close', () => {
  stopped = true;
  process.stdin.pause();
  process.stdout.end(() => process.exit(process.exitCode || 0));
});
process.on('SIGTERM', () => { stopped = true; socket.terminate(); process.exit(0); });
