'use strict';
// Load the same browser bundle as the native WebView, with no network or clipboard.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const copies=[];
const ctx=vm.createContext({URL,bridge:{},send:(action,value)=>copies.push({action,value})});
ctx.window=ctx;
for(const file of ['markdown-it.min','chatMarkdown']){
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../Web',file+'.js'),'utf8'),ctx)
}
const body=(message,format=true)=>vm.runInContext('chatMarkdown',ctx).body(message,format);
const render=(text,format=true)=>body({text},format);
const common=render(['# 今日计划','**进度：**完成 *初稿* ~~过期~~','下一行','',
 '> 引用一段文字','','- [x] 完成','- [ ] 未完成','  - 子项','','1. 顺序','2. 顺序',
 '','分隔线','','---','','行内 `<a>`'].join('\n'));
for(const expr of [/<h1>今日计划/,/<strong>进度：<\/strong>完成/,/<em>初稿/,/<s>过期/,/<br>\n下一行/,
 /<blockquote>/,/class="mdTask mdDone"/,/class="mdTask"/,/<li>子项/,/<ol>/,/<hr>/,/<code>&lt;a&gt;/]){
 assert.match(common,expr)
}
const table=render('| 区域 | 状态 |\n| :--- | ---: |\n| A\\|B | 可用 |');
assert.match(table,/class="mdTable".*<table>/);
assert.match(table,/text-align:right/);
assert.match(table,/A\|B/);
const snippet='```js\n    const x = "<script>";\n```';
const shown=render(snippet);
assert.match(shown,/class="mdCopy"/);
assert.match(shown,/<code>    const x = &quot;&lt;script&gt;&quot;;\n<\/code>/);
assert.match(render(snippet,false),/class="rawText">```js\n    const/);
assert.match(render('```swift\nlet text = "*unfinished*"'),/<pre[^>]*><code>let text = &quot;\*unfinished\*&quot;/);
assert.match(render('    1 < 2'),/<code>1 &lt; 2/);
assert.match(render('```md\n**进度：**完成\n```'),/\*\*进度：\*\*完成/);
const links=render('[网页](https://example.org/a?q=2&lang=zh) [文件](/tmp/夜景%20A) ![缩略图](https://example.org/art.jpg)');
assert.match(links,/href="https:\/\/example.org\/a\?q=2&amp;lang=zh"/);
assert.match(links,/data-location="\/tmp\/夜景 A"/);
assert.match(links,/图片 · 缩略图/);
assert.doesNotMatch(links,/<img|href="\/tmp/);
// Antigravity uses file URLs for source files as well as media. Show their
// labels, keeping the full location only in the copy action and tooltip.
const sourceLinks=[
 ['StudioBook.swift','file:///Users/demo/Desktop/mac%20智能桌面/StudioBook.swift#L42','SWIFT'],
 ['storyCatalog.js','file:///Users/demo/Desktop/mac%20智能桌面/storyCatalog.js','JS'],
 ['使用指南.md','file://localhost/Users/demo/Desktop/%E4%BD%BF%E7%94%A8%20%E6%8C%87%E5%8D%97.md#L2','MD']
];
for(const [name,url,type] of sourceLinks){
 const text='已更新 ['+name+']('+url+')。',html=render(text);
 assert.match(html,/class="mdRef mdFileRef"/);
 assert.ok(html.includes('data-location="'+decodeURI(url)+'"'));
 assert.ok(html.includes('class="mdFileType" aria-hidden="true">'+type+'</span>'+name+'</a>'));
 assert.doesNotMatch(html,/<a\b[^>]*\bhref=/);
 const visible=html.replace(/<[^>]*>/g,'');
 assert.ok(visible.includes(name));
 assert.doesNotMatch(visible,/file:|\/Users\/|%20|\]\(/);
 assert.equal(render(text,false),'<div class="rawText">'+text+'</div>');
 const inline=render('`'+text+'`'),fenced=render('```md\n'+text+'\n```');
 for(const codeHTML of [inline,fenced]){
  assert.ok(codeHTML.includes('<code>'+text));
  assert.doesNotMatch(codeHTML,/class="mdRef|class="mdFileType"/);
 }
}
for(const destination of ['file://remote/share/notes.md','javascript:alert%281%29','vbscript:run','data:text/html,hello']){
 assert.doesNotMatch(render('[不跳转]('+destination+')'),/<a\b[^>]*\bhref=|<(?:img|iframe|script)\b/);
}
console.log('PASS Antigravity file labels, encoded locations, line fragments, raw/code preservation and inert schemes');
const unsafe=['<button data-do="archive">危险</button>','[危险](javascript:alert%281%29)',
 '[文件](file:///etc/hosts)','[协议](custom:run)','[骗取点击](https://test@evil.invalid)',
 '<script>alert(1)</script>','![X](data:image/png;base64,YQ==)','<iframe src="http://example.org"></iframe>',
 '```"><img/onerror=alert(1)>\n<script>alert(1)</script>\n```'].join('\n\n');
for(const format of [true,false]){
 const html=render(unsafe,format);
 assert.doesNotMatch(html,/<(?:script|img|iframe)\b|<[^>]*\s(?:data-do|onerror)=/i);
 // A bare HTTP URL in escaped markup can become a normal web link.
 for(const match of html.matchAll(/<a href="([^"]*)"/g))assert.equal(match[1],'http://example.org/');
}
const code='  demo("<title>")\n';
ctx.copyMarkdownPart({closest:()=>({querySelector:()=>({textContent:code})})});
ctx.copyMarkdownPart({closest:()=>null,dataset:{location:'/tmp/夜景 A'}});
assert.deepEqual(copies,[{action:'copyMarkdown',value:code},{action:'copyMarkdown',value:'/tmp/夜景 A'}]);
console.log('PASS Markdown formatting, CJK, task lists, tables, partial code, links, inert HTML, raw mode and copy');

const movieId='aa'.repeat(16);
for(const text of ['![夜景短片](night.mp4)','[成片](night.mp4)','![竖屏](file:///tmp/night.mp4)']){
 const file=text.includes('file:')?'/tmp/night.mp4':'night.mp4';
 const message={text,pictures:[{id:movieId,kind:'video',name:'night.mp4',ref:file}]};
 const html=body(message);
 assert.equal((html.match(/class="chatVideo"/g)||[]).length,1);
 assert.match(html,new RegExp('data-video="'+movieId+'"'));
 assert.doesNotMatch(html,/<video|<source|href="file:|class="chatPicture"/);
 assert.doesNotMatch(body(message,false),/data-video/);
}
assert.doesNotMatch(render('![网址](https://example.org/file.mp4)'),/chatVideo|<video|<img/);
console.log('PASS local video references, mixed media and untrusted URLs');

const pictureId='bb'.repeat(16);
for(const [kind,id,name,ref,destination] of [
 ['image',pictureId,'场景 A.png','/Users/demo/Pictures/场景 A.png','file://localhost/Users/demo/Pictures/%E5%9C%BA%E6%99%AF%20A.png'],
 ['image',pictureId,'cover.png','cover.png','cover.png'],
 ['video',movieId,'night.mp4','/Users/demo/Movies/night.mp4','file:///Users/demo/Movies/night.mp4']
]){
 const mediaClass=kind==='video'?'chatVideo':'chatPicture',attribute=kind==='video'?'data-video':'data-picture';
 const picture={id,kind,name,ref};
 for(const mark of ['','!']){
  const text='前文 '+mark+'[预览]('+destination+') 后文',html=body({text,pictures:[picture]});
  assert.equal((html.match(new RegExp('class="'+mediaClass+'"','g'))||[]).length,1);
  assert.ok(html.includes(attribute+'="'+id+'"'));
  assert.ok(html.indexOf('前文')<html.indexOf('class="'+mediaClass+'"'));
  assert.ok(html.indexOf('class="'+mediaClass+'"')<html.indexOf('后文'));
  assert.doesNotMatch(html,/class="mdRef|<img|<video|<source|href="file:/);
  assert.equal(body({text,pictures:[picture]},false),'<div class="rawText">'+text+'</div>');
 }
 const unverified=render('[预览]('+destination+')');
 assert.match(unverified,/class="mdRef/);
 assert.doesNotMatch(unverified,/chatPicture|chatVideo|data-picture|data-video|<img|<video/);
}
for(const id of ['',pictureId.slice(1),pictureId+'0','not-an-id','" onclick="run()']){
 const html=body({text:'[图片](cover.png)',pictures:[{id,kind:'image',name:'cover.png',ref:'cover.png'}]});
 assert.match(html,/class="mdRef/);
 assert.doesNotMatch(html,/chatPicture|chatVideo|data-picture|data-video|onclick=/);
}
const linkedThumbnail=body({text:'[![封面](cover.png)](https://example.org/)',
 pictures:[{id:pictureId,kind:'image',name:'cover.png',ref:'cover.png'}]});
assert.equal((linkedThumbnail.match(/class="chatPicture"/g)||[]).length,1);
for(const anchor of linkedThumbnail.matchAll(/<a\b[^>]*>([\s\S]*?)<\/a>/g)){
 assert.doesNotMatch(anchor[1],/<button/);
}
const mediaExample='[图片](file:///Users/demo/Pictures/cover.png)';
for(const codeHTML of [render('`'+mediaExample+'`'),render('```md\n'+mediaExample+'\n```')]){
 assert.ok(codeHTML.includes('<code>'+mediaExample));
 assert.doesNotMatch(codeHTML,/chatPicture|chatVideo|class="mdRef/);
}
console.log('PASS inline local media links, single thumbnails, native IDs, raw/code mode and linked-image nesting');
