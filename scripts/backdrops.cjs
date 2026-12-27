'use strict';
// The web registry owns the artwork and shop metadata. Compile the unlock
// allowlist into the host so it never trusts a price supplied by WebKit.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {backdrops}=require('../Demo/Web/ambience');

function nativeTable(list){
  const ids=new Set(['orange','tux','cream','smoke','calico','snowball','tabby','lihua','maine',
    'clear','rain','snow','lofi','piano','drift']);
  const names=new Set();
  assert.equal(list[0]?.id,'city','Keep the original free default for existing saves');
  const entries=list.map(({id,name,price,draw,paint,animate,sun,focus},i)=>{
    assert(typeof id==='string'&&/^[a-z][a-z0-9_]{0,31}$/.test(id)&&!ids.has(id)&&!(id in Object.prototype),
      'Invalid, duplicate or reserved backdrop ID: '+id);
    assert(typeof name==='string'&&name.trim()===name&&name&&!names.has(name),'Missing or duplicate name: '+id);
    assert(Number.isSafeInteger(price)&&(i?price>0:price===0),'Invalid price: '+id);
    if(!i)assert.equal(typeof draw,'function','Missing default skyline');
    else {
      assert(!draw&&typeof paint==='function'&&typeof animate==='function','Missing panorama or animation: '+id);
      assert([sun,focus].every(x=>Number.isFinite(x)&&x>0&&x<1),'Missing sky anchor: '+id);
    }
    ids.add(id);names.add(name);
    return '("'+id+'",'+price+')';
  });
  return '    static let backdrops:[(id:String,price:Int)] = ['+entries.join(',')+']';
}

function sync(write){
  const file=path.resolve(__dirname,'../Demo/Native/StudioBook.swift');
  const source=fs.readFileSync(file,'utf8');
  const line=/^    static let backdrops:\[\(id:String,price:Int\)\] = .*$/gm;
  assert.equal(source.match(line)?.length,1,'Missing native backdrop table');
  const updated=source.replace(line,nativeTable(backdrops));
  if(updated!==source){
    assert(write,'Backdrop catalogue changed. Run node scripts/backdrops.cjs --write and review the native table.');
    fs.writeFileSync(file,updated);
  }
  console.log('PASS',backdrops.length,'backdrop renderers, shop metadata and compiled native prices');
}
if(require.main===module)sync(process.argv[2]==='--write');
module.exports={nativeTable,sync};

