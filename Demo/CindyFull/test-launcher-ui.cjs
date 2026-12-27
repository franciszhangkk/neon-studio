'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('./launcher-ui.js'), 'utf8');
async function flush() { for (let n = 0; n < 20; n++) await Promise.resolve(); }
function harness() {
  let now = 0, sequence = 0, channel;
  const timers = new Map(), requests = [], fetchCalls = [], listeners = {}, windowListeners = {};
  const elements = Object.fromEntries(['title','intro','start','stop','note','status'].map(id => [id, {textContent:'',disabled:false}]));
  const document = { hidden:false, documentElement:{},
    getElementById:id => elements[id], querySelectorAll:() => [elements.start,elements.stop],
    addEventListener:(event, callback) => {listeners[event]=callback;} };
  let fetchHandler = async url => ({ok:true, json:async()=>({context:{locale:'en'}})});
  class Channel {
    constructor() {channel=this;}
    postMessage(value) {if(this.closed) throw new Error('closed channel'); requests.push(value);}
    close() {this.closed=true;}
  }
  const schedule = (callback, delay, interval) => {
    const id = ++sequence; timers.set(id, {callback, at:now + delay, interval}); return id;
  };
  vm.runInNewContext(source, {
    document, window:{addEventListener:(event, callback)=>{windowListeners[event]=callback;}},
    BroadcastChannel:Channel, AbortController,
    crypto:{randomUUID:()=> 'request-' + (++sequence)},
    fetch:(url, options)=>{fetchCalls.push({url,options});return fetchHandler(url, options);},
    setTimeout:(callback,delay)=>schedule(callback,delay,0), clearTimeout:id=>timers.delete(id),
    setInterval:(callback,delay)=>schedule(callback,delay,delay), clearInterval:id=>timers.delete(id)
  });
  async function advance(ms) {
    const end = now + ms;
    while (true) {
      const next = [...timers.entries()].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];
      if (!next) break;
      const [id,timer]=next; now=timer.at;
      if(timer.interval) timer.at += timer.interval; else timers.delete(id);
      timer.callback(); await flush();
    }
    now=end; await flush();
  }
  async function answer(request, result) {
    channel.onmessage({data:{type:'response',id:request.id,response:{ok:true,result}}}); await flush();
  }
  return { elements,document,requests,fetchCalls,timers,advance,answer,
    latest:()=>requests.at(-1),
    setFetch:handler=>{fetchHandler=handler;},
    click:action=>elements[action].onclick(),
    visibility:async hidden=>{document.hidden=hidden;listeners.visibilitychange();await flush();},
    hide:async()=>{windowListeners.pagehide();await flush();},
    error:async request=>{channel.onmessage({data:{type:'response',id:request.id,response:{ok:false,message:'test failure'}}});await flush();}
  };
}

test('visible idle polling tracks native exit without disabling buttons or flashing busy', async () => {
  const h=harness(); await flush();
  assert.equal(h.latest().action,'status');
  assert.equal(h.elements.start.disabled,false);
  await h.answer(h.latest(),{ready:true});
  assert.equal(h.elements.status.textContent,'Studio is running.');
  await h.advance(3000);
  assert.equal(h.elements.status.textContent,'Studio is running.');
  assert.equal(h.elements.stop.disabled,false);
  await h.answer(h.latest(),{ready:false});
  assert.equal(h.elements.status.textContent,'Studio is closed.');
  const count=h.requests.length;
  await h.visibility(true); await h.advance(9000);
  assert.equal(h.requests.length,count);
  await h.visibility(false);
  assert.equal(h.latest().action,'status');
  assert(h.requests.length>count);
  await h.hide();
});

test('polling is single-flight and stale responses cannot overwrite an in-progress user action', async () => {
  const h=harness(); await flush(); const stale=h.latest();
  h.click('start'); await flush(); const start=h.latest();
  assert.equal(start.action,'start');
  assert.equal(h.elements.start.disabled,true);
  await h.answer(stale,{ready:false});
  assert.equal(h.elements.status.textContent,'Please wait…');
  await h.advance(3000);
  assert(h.requests.filter(r=>r.action==='status').every(r=>r.id===stale.id));
  await h.answer(start,{ready:true});
  assert.equal(h.elements.status.textContent,'Studio is running.');
  assert.equal(h.elements.start.disabled,false);
  await h.advance(3000); const pending=h.latest();
  await h.advance(3000);
  assert(h.requests.filter(r=>r.action==='status' && r.id!==stale.id).every(r=>r.id===pending.id));
  await h.hide();
});

test('a stalled wake does not block broadcasts or override a successful resident response', async () => {
  const h=harness(); await flush(); await h.answer(h.latest(),{ready:false});
  h.setFetch(()=>new Promise(()=>{})); h.click('start'); await flush();
  const wake=h.fetchCalls.at(-1), request=h.latest();
  assert.equal(request.action,'start');
  assert.equal(wake.url,'/wake');
  assert.equal(wake.options.signal.aborted,false);
  await h.answer(request,{ready:true});
  assert.equal(h.elements.start.disabled,false);
  assert.equal(h.elements.status.textContent,'Studio is running.');
  // Polling may run again while the old best-effort wake is still pending.
  await h.advance(3000);
  assert.equal(h.latest().action,'status');
  await h.answer(h.latest(),{ready:true});
  await h.visibility(true);
  await h.advance(5000);
  assert.equal(wake.options.signal.aborted,true);
  assert.equal(h.elements.status.textContent,'Studio is running.');
  assert.equal(h.elements.start.disabled,false);
  await h.hide();
});

test('a missing resident reply still reports timeout even if best-effort wake stalls', async () => {
  const h=harness(); await flush(); await h.answer(h.latest(),{ready:false});
  h.setFetch(()=>new Promise(()=>{}));
  await h.advance(3000);
  const request=h.latest(), wake=h.fetchCalls.at(-1);
  assert.equal(request.action,'status');
  await h.advance(8000);
  assert.equal(wake.options.signal.aborted,true);
  assert.equal(h.elements.status.textContent,'Studio is closed.');
  assert.equal(h.elements.start.disabled,false);
  await h.advance(2000);
  assert.match(h.elements.status.textContent,/Unable to complete/);
  assert.equal(h.elements.start.disabled,false);
  await h.hide();
});

test('status broadcasts time out at 10 seconds while start retains its 125-second window', async () => {
  const h=harness(); await flush();
  await h.advance(10000);
  assert.match(h.elements.status.textContent,/Unable to complete/);
  assert.equal(h.elements.start.disabled,false);
  h.click('start'); await flush();
  await h.advance(124999); assert.equal(h.elements.start.disabled,true);
  await h.advance(1); assert.equal(h.elements.start.disabled,false);
  await h.hide();
});

test('background status errors remain visible and page removal cancels polling and retries', async () => {
  const h=harness(); await flush(); await h.error(h.latest());
  assert.match(h.elements.status.textContent,/Unable to complete/);
  await h.advance(3000);
  await h.hide(); const count=h.requests.length;
  await h.advance(130000);
  assert.equal(h.requests.length,count);
  assert.equal(h.timers.size,0);
});
