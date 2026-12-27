'use strict';
const assert = require('node:assert/strict');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const web = path.join(root, 'Demo/Web');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'neon-language-'));
const read = (dir, name) => fs.readFileSync(path.join(dir, name), 'utf8');
const extract = (s, pattern) => Array.from(s.matchAll(pattern), m => m[0]);
function topics(dir, name) {
  const context = {window: {}};
  vm.runInNewContext(read(dir, name), context, {filename: name});
  return JSON.parse(JSON.stringify(context.window.StudioGuideContent.topics));
}
try {
  execFileSync(process.execPath, [path.join(root, 'scripts/localize.cjs'), out]);
  const status = require(path.join(out, 'en-deskStatus.js'));
  assert.equal(status.focusTitle({subject:'工位',intent:'fix'}), 'Fixing desks');
  assert.equal(status.focusTitle({subject:'气泡',intent:'tune'}), 'Tuning bubbles');
  assert.equal(status.focusTitle({subject:'custom text',intent:'fix'}), '');
  for (const name of ['index.html', 'desktop.html', 'desktopCat.html']) {
    const zh = read(web, name), en = read(out, 'en-' + name);
    assert.match(zh, /<html lang="zh-CN"/);
    assert.match(en, /<html lang="en"/);
    for (const re of [/<meta http-equiv="Content-Security-Policy"[^>]*>/g, /\b(?:id|data-do|data-action)="[^"]*"/g]) {
      assert.deepEqual(extract(en, re), extract(zh, re), name);
    }
    for (const [, file] of en.matchAll(/(?:src|href)="([\w.-]+)"/g)) {
      assert.ok(fs.existsSync(path.join(web, file)) || fs.existsSync(path.join(out, file)), file);
      if (fs.existsSync(path.join(out, 'en-' + file))) assert.fail('Untranslated dependency: ' + file);
    }
  }
  const protocol = ['仅分享资料，供当前任务参考。', '接手任务', '随附资料（仅作参考，以接手任务为准）'];
  for (const marker of protocol) assert.ok(read(out, 'en-handoff.js').includes(marker), marker);
  const zh = topics(web, 'guideContent.js'), en = topics(out, 'en-guideContent.js');
  const routes = list => list.map(({id, go, related}) => ({id, go, related}));
  assert.deepEqual(routes(en), routes(zh));
  assert.equal(en.length, 30);
  const manual = read(root, '文档/guide-en.md');
  for (const topic of en) {
    assert.ok(manual.includes('id="' + topic.id + '"'), topic.id);
    assert.equal(topic.steps.length, zh.find(t => t.id === topic.id).steps.length, topic.id);
  }
  for (const [, file] of manual.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
    assert.ok(fs.existsSync(path.resolve(root, '文档', file)), file);
  }
  console.log('PASS bilingual HTML, WebKit resources, handoff markers and ' + en.length + ' guide topics');
} finally {
  fs.rmSync(out, {recursive: true, force: true});
}
