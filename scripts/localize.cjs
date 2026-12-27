'use strict';
// Generate a parallel set of static English resources. Both languages share
// the same WebKit origin, CSP, native bridge, persistence and application logic.
// Never run replacement over a live document, a transcript or a user payload.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const base = path.resolve(__dirname, '../Demo');
const loc = path.join(base, 'Localization');
const out = path.resolve(process.argv[2] || path.join(base,'../.build/localized'));
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const maps = new Map();
for (const filename of fs.readdirSync(loc).filter(f => f.endsWith('.json')).sort()) {
  for (const [target, entries] of Object.entries(JSON.parse(read(loc,filename)))) {
    if(!/^[\w.-]+\.(js|html|css)$/.test(target)) throw Error('Invalid resource: '+target);
    if(maps.has(target)) throw Error('Duplicate translation table: '+target);
    maps.set(target,entries);
  }
}
function translate(name,source) {
  const table = maps.get(name);
  const keys = Object.keys(table).sort((a,b) => b.length-a.length);
  for (const key of keys) {
    if(!key || typeof table[key] !== 'string' || !source.includes(key)) throw Error('Stale translation in '+name+': '+key);
  }
  // One pass, longest first. Inserted text must never be translated again.
  if(!keys.length) return source;
  const pattern = keys.map(k=>k.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  return source.replace(new RegExp(pattern,'gu'), key=>table[key]);
}
const generated = new Map();
for (const name of maps.keys()) {
  generated.set(name, translate(name,read(base,'Web',name)));
}
generated.set('guideContent.js',read(loc,'guideContent.js'));
generated.set('english.css',read(loc,'english.css'));
for (const name of ['index.html','desktop.html','desktopCat.html']) {
  const page=generated.get(name).replace('lang="zh-CN"', 'lang="en"')
    .replace(/(src|href)="([\w.-]+\.(?:js|css))"/g,(all,attr,file)=>
        generated.has(file)?attr+'="en-'+file+'"':all);
  generated.set(name,name==='index.html'?page.replace('<body>','<link rel="stylesheet" href="en-english.css">\n<body>'):page);
}
fs.mkdirSync(out,{recursive:true});
for(const [name,source] of generated) {
  if(name.endsWith('.js')) new vm.Script(source,{filename:name});
  fs.writeFileSync(path.join(out,'en-'+name),source);
}
console.log('English resources:',generated.size);
