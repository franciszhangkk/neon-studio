'use strict';
let loungeOpen=false,shopTab='leisure',loungeFocus='cat',loungeGuide=null;
function freshLounge(){
 return {cat:false,catDays:0,catName:'年糕',garden:false,days:0,style:'wisteria',catPrice:60,gardenPrice:120}
}
function leisureShop(b){
 const l=b.leisure;
 const card=(item,name,line,h)=>{
   const owned=l[item],cost=l[item+'Price'],missing=cost-b.credits;
   const price=owned?'已布置':cost+' 积分';
   const action=owned?btn('relax',item==='cat'?'去逗猫':'去喂鱼',item==='cat'?'cat':'feed'):
     btn('leisure',missing>0?'还差 '+missing+' 分':'购入',item,'primary',missing>0);
   return '<section class="amenity"><canvas width="418" height="'+h+'" data-item="'+item+'"></canvas>'+
     '<div class="flex"><div><strong>'+name+'</strong><small class="'+(owned?'green':'gold')+'">'+price+'</small></div><span class="spacer"></span>'+action+'</div><p>'+line+'</p></section>'
 };
 return (sim?.loungeDemo?'<div class="flex"><b class="green">试玩中 · '+b.credits+' 模拟积分</b><span class="spacer"></span>'+btn('resetLounge','重新试购','','link')+'</div>':
   btn('loungeDemo',icon('play')+'免费试玩 · 逗猫和喂鱼','','primary'))+
   card('cat','办公室猫窝',l.cat?'累计交付 '+l.catDays+' 天 · '+escapeText(l.catName)+' 的日记已收录 '+catStories.filter(s=>s.day<=l.catDays).length+' 幕。':'给橘猫起个名字。第 1 天玩毛线，第 3 天爬猫架，累计 7 个交付日后会多一只奶牛猫。',287)+
   (l.cat?btn('catJournal','查看猫咪日记 ›','','link'):'')+
   card('garden','锦鲤庭院',l.garden?'已累计 '+l.days+' 个交付日。可在休息区免费换景。':'从一尾红白锦鲤养起。累计 3、7、10、15 个交付日，鱼池会添新成员，最后迎来发光的月光蝶鲤。',225)+
   (l.garden?btn('koiAlbum','查看锦鲤图鉴 ›','','link'):'')+
   '<p class="chatNote">全公司共用 · 每轮主任务成功交付获得 10 积分。'+(sim?'回放不会扣除真实积分。':'')+'</p>'
}
function paintLeisureShop(b){
 for(const c of document.querySelectorAll('#panel canvas[data-item]')){
   const g=c.getContext('2d'),v=b.leisure,sky=StudioGallery.sky;
   if(c.dataset.item==='cat')CatLounge.draw(g,1,null,v.catDays,window.Furniture?Furniture.scene(Furniture.layout(b,'cat')):b.decor?.levels?.cat??0,sky);
   else KoiGarden.draw(g,1,v.style,v.garden?v.days:0,null,sky)
 }
}
function showLounge(kind,play=true,guide=null){
 window.Duplex?.full();
 const l=data().book.leisure;
 if(!kind)kind=l.cat?'cat':l.garden?'feed':'ramen';
 if(kind==='cat'&&!l.cat||kind==='feed'&&!l.garden)return openLeisureShop();
 if(!catStory(kind))catJournal.leave();
 panel='';loungeOpen=true;loungeFocus=kind;loungeGuide=guide;
 renderPanel();
 if(!scene.loungeView(kind,play,guide))toast('同事们都在忙，稍后再来休息吧')
}
function openLeisureShop(){
 shopTab='leisure';panel='shop';renderPanel()
}
function loungeControls(){
 const dock=$('#loungeBar');
 dock.hidden=!loungeOpen||!!panel;
 if(dock.hidden)return;
 const l=data().book.leisure,demo=sim?.loungeDemo;
 const journal=!!catStory(loungeFocus);
 dock.classList.toggle('journal',journal);
 dock.classList.toggle('guide',!!loungeGuide);
 if(loungeGuide)return leisureGuides.draw(dock,l,loungeGuide);
 if(journal)return catJournal.markup(dock,l);
 const diary='<div class="guideLinks">'+(l.cat?btn('catJournal',icon('paw')+'猫咪日记','','catLink'):'')+
   (l.garden?btn('koiAlbum',icon('fish')+'锦鲤图鉴','','fishLink'):'')+
   btn('hobbies',icon('heart')+'员工爱好','','hobbyLink')+'</div>';
 const control=(name,kind,owned=true)=>btn(owned?'relax':'leisureShop',name+(owned?'':' ＋'),kind,'restButton'+(kind===loungeFocus&&owned?' chosen':''));
 const next=leisureGuides.stages.find(d=>d>l.days);
 const toggle=(action,text,key,active)=>btn(action,text,String(key),active?'active':'');
 const title=demo?'休息区试玩':'员工休息区';
 const garden=l.garden?'<div class="gardenAge"><b>锦鲤庭院</b><span>'+l.days+' / 15 天</span></div>'+
    '<div class="meter"><i style="width:'+(100*l.days/15)+'%"></i></div>'+
    (demo?leisureGuides.dayTabs(l.days):
     '<p>'+(next?'再有 '+(next-l.days)+' 个交付日解锁'+({3:'石灯',7:'花树小桥',10:'琉金',15:'夜景'})[next]:'夜景已解锁')+'</p>')+
    '<div class="tabs">'+toggle('leisure','月下紫藤','wisteria',l.style==='wisteria')+toggle('leisure','樱花夜祭','sakura',l.style==='sakura')+'</div>':'';
 const body='<div class="flex"><h2>'+title+'</h2><span class="spacer"></span><button title="回到工作室" data-do="original">'+icon('close')+'</button></div>'+
   '<div class="restActions">'+control('逗猫','cat',l.cat)+control('喂鱼','feed',l.garden)+control('玩街机','arcade')+control('吃拉面','ramen')+'</div>'+
   diary+garden+'<div class="flex restFoot">'+btn('leisureShop','休息区商店','','link')+'<span class="spacer"></span>'+
   (demo?btn('resetLounge','模拟购买','','link'):btn('loungeDemo','免费试玩','','link'))+'</div>';
 if(dock.dataset.content!==body){dock.innerHTML=body;dock.dataset.content=body}
}
function loungeDemo(){
 clearTimeout(replayTimer);panel='';demoFloor=new FloorPlan();
 $('#toast').hidden=true;
 const at=Date.now()/1000,rows=[],looks={};
 const names={play:'像素城计划',film:'夜航短片',garden:'灵感资料库'};
 for(const [i,studio] of Object.keys(names).entries()){
   const source=['codex','antigravity','cindy'][i];
   looks[studio]=i;
   rows.push({id:studio,turn:studio,source,studio,parent:'',start:at,at,state:'working',step:'整理项目资料',log:[]})
 }
 sim={loungeDemo:true,expanded:true,staff:new Map(),names,rows,
   book:{...blank(),looks,themes:{play:0,film:1,garden:2},leisure:{...freshLounge(),cat:true,catDays:7,garden:true,days:15}}};
 render();showLounge('cat')
}
function resetLounge(){
 if(!sim?.loungeDemo)return;
 sim.book.leisure=freshLounge();sim.book.credits=90;
 loungeOpen=false;panel='shop';shopTab='leisure';scene.zoom('original');render()
}
function updateLeisure(key){
 const b=data().book,l=b.leisure;
 const purchase=key==='cat'||key==='garden';
 if(purchase){
   if(l[key]||b.credits<l[key+'Price']||panel!=='shop'||shopTab!=='leisure')return;
 }else if(!l.garden||!['sakura','wisteria'].includes(key)||key===l.style)return;
 if(!sim){send('leisure',key);return}
 if(purchase){b.credits-=l[key+'Price'];l[key]=true}
 else l.style=key;
 render();
 if(purchase)showLounge(key==='cat'?'cat':'feed');
 else if(!loungeGuide&&!['cat','feed'].includes(loungeFocus))showLounge('feed')
}
