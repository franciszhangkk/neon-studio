'use strict';
// Both pages use the real map. A guide points at a fish or visitor, never a
// separate inventory or employee record. Only loungeDemo lets time be changed.
const leisureGuides=(()=>{
 const stages=KoiGarden.species.map(s=>s.day);
 const unlocked=days=>KoiGarden.species.filter(s=>s.day<=days);
 const dayTabs=days=>'<div class="tabs" aria-label="模拟庭院交付天数">'+stages.map(d=>
    btn('gardenDay',d?d+' 天':'初建',String(d),days===d?'active':'')).join('')+'</div>';
 const header=(title,amount)=>'<div class="guideTitle">'+btn('lounge','‹ 休息区','','link')+
    '<h2>'+title+'</h2><span>'+amount+'</span></div>';
 function album(id='',feed=false){
   const l=data().book.leisure;
   if(!l.garden)return openLeisureShop();
   const school=unlocked(l.days);
   const fish=id?school.find(s=>s.id===id):school.at(-1);
   if(!fish)return;
   if(feed&&!scene.loungeRoster().length){
     toast('大家都在忙，先看看它跃出水面吧');
     feed=false
   }
   showLounge(feed?'feed':'koi',true,{page:'album',fish:fish.id})
 }
 function day(key){
   if(!sim?.loungeDemo||!sim.book.leisure.garden||!stages.includes(Number(key)))return;
   sim.book.leisure.days=Number(key);
   if(loungeGuide?.page==='album')loungeGuide.fish=unlocked(Number(key)).at(-1).id;
   render();
   if(loungeGuide?.page==='album')album();
   else if(!['cat','feed'].includes(loungeFocus))showLounge('feed')
 }
 function fishPage(l,guide){
   const school=unlocked(l.days);
   const fish=school.find(s=>s.id===guide.fish)||school.at(-1);
   const cards=KoiGarden.species.map(s=>{
     const locked=s.day>l.days;
     const image=locked?'<span class="fishLock">'+icon('lock')+'</span>':
       '<canvas width="160" height="80" data-fish="'+s.id+'"></canvas>';
     const status=s.day?'第 '+s.day+' 天':'初建';
     return btn('fish',image+'<strong>'+s.name+'</strong><small>'+status+'</small>',
        s.id,'fishCard'+(s.id===fish.id?' playing':''),locked)
   }).join('');
   const age=sim?.loungeDemo?dayTabs(l.days):'<span>累计交付 '+l.days+' 天</span>';
   return header('锦鲤图鉴',school.length+' / '+KoiGarden.species.length)+
     '<div class="fishAge">'+(l.style==='sakura'?'樱花夜祭':'月下紫藤')+age+'</div>'+
     '<div class="guideList fishList">'+cards+'</div>'+
     '<p class="guideNote" aria-live="polite">'+fish.note+'</p>'+
     '<div class="guideActions">'+btn('fish',icon('play')+'看跃水',fish.id,loungeFocus==='koi'?'active':'')+
     btn('koiFeed',icon('fish')+'喂这条鱼','',loungeFocus==='feed'?'active':'')+'</div>'+
     btn('hobbies','看看谁喜欢喂鱼 ›','feed','guideNext')
 }
 const keyFor=p=>[p.source,p.style,p.id||''].join('/');
 const labels={cat:'猫窝',feed:'庭院'};
 const ready=(k,l)=>k==='cat'?l.cat:k==='feed'?l.garden:true;
 const accents={cat:'#ffcf87',feed:'#76eddc',arcade:'#c4a3ff',ramen:'#ff9b97'};
 const symbols={cat:'paw',feed:'fish',arcade:'game',ramen:'bowl'};
 const pageSize=4;
 // Show different pastimes on the first page. Recheck availability on click.
 function roster(){
   const all=scene.loungeRoster(),seen=new Set();
   const first=[],rest=[];
   for(const p of all){
     (seen.has(p.hobby)?rest:first).push(p);seen.add(p.hobby)
   }
   return first.concat(rest)
 }
 function choose(p,page){
   const l=data().book.leisure;
   if(p&&!ready(p.hobby,l))return openLeisureShop();
   const fish=p?.hobby==='feed'&&loungeOpen?loungeGuide?.fish:null;
   showLounge(p?.hobby||'ramen',!!p,{page:'hobbies',person:p,index:page,fish})
 }
 function hobbies(prefer='',index=0){
   const all=roster(),l=data().book.leisure;
   const page=Math.max(0,Math.min(index,Math.ceil(all.length/pageSize)-1));
   const group=all.slice(page*pageSize,(page+1)*pageSize);
   const usable=group.filter(p=>ready(p.hobby,l));
   choose(usable.find(p=>p.hobby===prefer)||usable[0],page)
 }
 function visit(key){
   const all=roster(),i=all.findIndex(p=>keyFor(p)===key);
   if(i<0){loungeControls();toast('这位同事已经回工位了');return}
   choose(all[i],Math.floor(i/pageSize))
 }
 function staffPage(l,guide){
   const all=roster(),pages=Math.ceil(all.length/pageSize);
   const active=guide.person&&keyFor(guide.person);
   const i=all.findIndex(p=>keyFor(p)===active);
   const page=i>=0?Math.floor(i/pageSize):Math.max(0,Math.min(guide.index,pages-1));
   const cards=all.slice(page*pageSize,(page+1)*pageSize).map(p=>{
     const k=p.hobby,key=keyFor(p),match=active===key;
     return '<button class="hobbyCard'+(match?' playing':'')+'" data-do="hobby" data-key="'+escapeText(key)+
       '" data-kind="'+k+'" style="--hue:'+accents[k]+'">'+avatar(p)+
       '<span class="hobbyWho"><strong>'+escapeText(p.name)+'</strong><small>'+
       (p.id||sim?software(p).title:'休息区同事')+'</small></span>'+
       '<b>'+icon(symbols[k])+(ready(k,l)?hobbyName(k):'添置'+labels[k])+'</b></button>'
   }).join('');
   const note=i>=0?escapeText(all[i].name)+' 最爱'+hobbyName(all[i].hobby)+'，点头像再看一次。':
      active?'同事回工位了，选一位空闲的同事吧。':all.length?'添置对应家具后就能一起玩了。':'大家都在忙，等会儿再来看看。';
   const pager=pages>1?'<div class="hobbyPager">'+btn('hobbyPage','‹ 上一组',String(page-1),'',!page)+
      '<span>'+(page+1)+' / '+pages+'</span>'+btn('hobbyPage','下一组 ›',String(page+1),'',page+1===pages)+'</div>':'';
   return header('员工爱好',all.length+' 人')+'<div class="guideList hobbyList">'+cards+'</div>'+
     pager+'<p class="guideNote" aria-live="polite">'+note+'</p>'+
     (l.garden?btn('koiAlbum','去看锦鲤图鉴 ›',guide.fish||'','guideNext'):'')
 }
 function draw(dock,l,guide){
   const body=guide.page==='album'?fishPage(l,guide):staffPage(l,guide);
   if(dock.dataset.content===body)return;
   dock.dataset.content=body;dock.innerHTML=body;
   for(const c of dock.querySelectorAll('canvas[data-fish]')){
     KoiGarden.portrait(c.getContext('2d'),c.dataset.fish,1)
   }
 }
 return {stages,dayTabs,album,day,hobbies,visit,draw}
})();
