'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {nativeTable,sync}=require('../../scripts/backdrops.cjs');
const Ambience=require('../Web/ambience'),StudioCollection=require('../Web/collection');
sync(false);
const {backdrops,defaultBackdrop,selectedBackdrop}=Ambience;
const ids=backdrops.map(item=>item.id),owned=ids.slice(1);
assert.equal(selectedBackdrop(),defaultBackdrop);
assert.equal(selectedBackdrop({owned:['missing'],backdrop:'missing'}),defaultBackdrop);
for(const item of backdrops){
  assert.equal(selectedBackdrop({backdrop:item.id,owned:[]}),defaultBackdrop);
  assert.equal(selectedBackdrop({backdrop:item.id,owned}),item.id);
}
const extra={...backdrops[1],id:'test_only',name:'测试远景',price:71};
assert.match(nativeTable([...backdrops,extra]),/\("test_only",71\)/);
for(const broken of [{id:ids[1]},{id:'rain'},{name:''},{name:backdrops[0].name},{price:0},
  {price:-1},{sun:NaN},{paint:null},{animate:null}]){
  assert.throws(()=>nativeTable([...backdrops,{...extra,...broken}]),assert.AssertionError);
}
console.log('PASS missing layers, invalid anchors, prices, duplicate IDs and legacy selections');

const events={addEventListener(){}},button={style:{},setAttribute(){}};
const scope=vm.createContext({window:{...events},document:events,$:()=>button,Ambience,StudioCollection,
  loungeOpen:false,panel:'',shopTab:'',sim:null,renderPanel(){},btn:()=>'',icon:()=>'',escapeText:s=>s});
for(const file of ['lifeShop','studioGallery'])
  vm.runInContext(fs.readFileSync(require.resolve('../Web/'+file),'utf8'),scope);
const {StudioGallery:gallery,LifeShop:shop}=scope.window;
shop.open('backdrop');
const book={credits:1000};
const html=shop.markup(book);
assert.deepEqual([...html.matchAll(/data-land="([^"]+)"/g)].map(m=>m[1]),ids);
for(const {id,name} of backdrops){
  assert(html.includes(name));
  book.life={owned:[...owned,'rain'],weather:'rain',backdrop:id};
  gallery.sync({book});
  const previous=gallery.sky;
  assert.equal(previous.backdrop,id);
  assert.equal(previous.weather,'rain');
  gallery.sync({book});
  assert.equal(gallery.sky,previous,'Unchanged feeds should not invalidate cached previews');
}
scope.sim={};
gallery.sync({book:{life:{backdrop:defaultBackdrop}}});
assert.equal(gallery.sky.backdrop,defaultBackdrop);
scope.sim=null;gallery.sync({book});
assert.equal(gallery.sky.backdrop,ids.at(-1));
console.log('PASS complete shop previews, backdrop-only refresh, stable sky and replay isolation');

