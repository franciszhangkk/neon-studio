'use strict';
// The work floor owns seats. The social wing is appended only after its
// meeting, overflow and lounge columns have been laid out.
window.SocialLife=(()=>{
 const titles={chat:'聊天',meal:'吃拉面',cheer:'庆祝',cafe:'咖啡厅',roof:'天台花园',games:'双人游戏厅',spa:'温泉足汤'};
 const prices={cafe:60,roof:90,games:150,spa:180};
 const kinds=Object.keys(prices),free=['chat','meal','cheer'];
 const blank=()=>({rooms:[],prices:{...prices},bonds:[]});
 const key=p=>p.id?'employee:'+p.id:'cast:'+p.source+':'+p.style;
 const title=k=>titles[k];
 const socialActions=new Set(['social','socialRoom','socialPreview','hangout','socialDemo','buildRoom','changeFriend','friend']);
 const level=n=>n>=5?'默契搭档':n>=3?'好朋友':n?'熟人':'初识';
 const roomArt=k=>k==='roof'||k==='spa'?SocialTerrace:SocialCafe;
 let decor={};
 const roomLevel=k=>k==='roof'?3:decor[k]??0;
 const firstOf=pair=>pair.map(key).sort();
 let ledger=blank(),source=null,base=4,open=false,choice='chat',selecting=-1;
 let pair=[],visit=null,opening=null,idle=18,turn=0;
 function bond(duo){
   const [a,b]=firstOf(duo);
   return ledger.bonds.find(v=>v.a===a&&v.b===b||v.a===b&&v.b===a)||{a,b,points:0,today:[]}
 }
 function sync(d){
   if(source!==sim){
     source=sim;pair=[];opening=visit=null;idle=18;turn=0;selecting=-1
   }
   const next=d.book.social||blank();
   decor=window.Furniture?Object.fromEntries(kinds.map(k=>[k,Furniture.scene(Furniture.layout(d.book,k))])):d.book.decor?.levels||{};
   if(sim)sim.book.social=next;
   if(open&&kinds.includes(choice)&&next.rooms.includes(choice)&&!ledger.rooms.includes(choice))opening=choice;
   ledger=next
 }
 function extend(commons){
   base=commons.length;
   const result=commons.slice();
   for(let i=0;i<ledger.rooms.length;i+=2){
     const social=ledger.rooms.slice(i,i+2);
     result.push({index:result.length,id:'social/'+i,social,reserved:true,team:[],title:social.map(title).join(' · ')})
   }
   return result
 }
 function spot(k){
   if(free.includes(k))return k==='meal'?{x:838,y:895}:{x:1306,y:870};
   const index=ledger.rooms.indexOf(k),i=index===-1?ledger.rooms.length:index;
   return {x:(base+Math.floor(i/2))*418+209,y:149+i%2*259+217}
 }
 function focus(){
   if(!open)return null;
   const p=spot(choice);
   return {x:p.x,y:p.y-88}
 }
 function hit(x,y){
   if(open&&free.includes(choice)){
     const p=spot(choice);
     if(Math.abs(x-p.x)<209&&y>=p.y-217&&y<p.y+42)return ['hangout',choice]
   }
   if(x<base*418||y<149||y>=667)return null;
   const i=(Math.floor(x/418)-base)*2+(y>=408?1:0);
   if(open&&kinds.includes(choice)&&!ledger.rooms.includes(choice)&&i===ledger.rooms.length)return ['socialRoom',choice];
   const k=ledger.rooms[i]||kinds.find(k=>!ledger.rooms.includes(k));
   return k&&x<(base+Math.ceil(ledger.rooms.length/2))*418?['socialRoom',k]:null
 }
 function availablePair(all,duo){
   return !!(duo[0]&&duo[1]&&key(duo[0])!==key(duo[1])&&
     duo.every(p=>all.some(q=>sameVisitor(q,p))))
 }
 function choosePair(){
   const all=scene.loungeRoster();
   if(availablePair(all,pair))return;
   const active=pair.filter(p=>all.some(q=>sameVisitor(q,p)));
   const first=active[0]||all[0];
   if(!first){pair=[];return}
   const others=all.filter(p=>!sameVisitor(p,first));
   others.sort((a,b)=>bond([first,b]).points-bond([first,a]).points);
   pair=[first,...others.slice(0,1)]
 }
 function start(k,build=false,award=true){
   if(!free.includes(k)&&!ledger.rooms.includes(k))return;
   if(!availablePair(scene.loungeRoster(),pair)){
     visit=null;
     if(!build)toast('需要两位空闲同事，稍后再来吧');
     return
   }
   visit={kind:k,duo:pair.slice(),age:build?-1.05:0,build,award,earned:false,points:bond(pair).points}
 }
 function show(k,play=false,award=true){
   if(!Object.hasOwn(titles,k))return;
   open=true;panel='';loungeOpen=false;choice=k;selecting=-1;
   visit=null;opening=null;
   choosePair();
   if(play&&pair.length===2)start(k,false,award);
   scene.socialFocus();renderPanel();renderTutorial()
 }
 function demo(){
   loungeDemo();sim.socialDemo=true;
   sim.book.social=blank();sim.book.credits=180;
   sim.prefs={phase:'night',weather:'clear'};
   render();show('chat',true)
 }
 function build(k){
   if(!open||k!==choice||!kinds.includes(k)||ledger.rooms.includes(k))return;
   const b=data().book,cost=ledger.prices[k];
   if(b.credits<cost)return;
   if(!sim){send('buildRoom',k);return}
   b.credits-=cost;ledger.rooms.push(k);opening=k;render()
 }
 function award(v){
   const b=bond(v.duo);
   if(b.points>=5||b.today.includes(v.kind))return;
   if(sim){
     if(!b.points)ledger.bonds.push(b);
     b.points++;b.today.push(v.kind)
   }else send('bond',JSON.stringify([b.a,b.b,v.kind]))
 }
 function action(name,k){
   if(!socialActions.has(name)){
     if(open){
       open=false;selecting=-1;opening=null;idle=10;
       if(visit&&name==='fit'&&ledger.rooms.includes(visit.kind))visit.award=false;
       else visit=null;
       $('#socialDock').hidden=true;scene.zoom('original')
     }
     return false
   }
   StudioGallery.action('close','');
   switch(name){
   case 'socialDemo':demo();break;
   case 'social':show('chat',true,false);break;
   case 'socialPreview':show(k,ledger.rooms.includes(k),false);break;
   case 'socialRoom':show(k,ledger.rooms.includes(k));break;
   case 'hangout':if(open&&(free.includes(k)||ledger.rooms.includes(k)))show(k,true);break;
   case 'buildRoom':build(k);break;
   case 'changeFriend':
     if(open&&(k==='0'||k==='1')){
       selecting=selecting===Number(k)?-1:Number(k);
       controls()
     }
     break;
   case 'friend':{
     if(!open||![0,1].includes(selecting))return true;
     const p=scene.loungeRoster().find(a=>key(a)===k);
     if(!p||pair.some(q=>sameVisitor(p,q)))return true;
     pair[selecting===1&&pair[0]?1:0]=p;show(choice,free.includes(choice)||ledger.rooms.includes(choice),false);
     break
   }}
   return true
 }
 function cards(all){
   const other=pair[1-selecting];
   const choices=all.filter(p=>!other||!sameVisitor(other,p));
   if(!choices.length)return '<div class="pickTitle">暂无空闲同事'+btn('changeFriend','返回',String(selecting),'link')+'</div>';
   return '<div class="pickTitle">选择空闲同事'+btn('changeFriend','返回',String(selecting),'link')+'</div>'+
     '<div class="friendChoices">'+choices.map(p=>{
       const points=other?bond([p,other]).points:0;
       const blocked=pair.some(q=>sameVisitor(p,q));
       return btn('friend',avatar(p)+'<strong>'+escapeText(p.name)+'</strong><small>'+hobbyName(p.hobby)+' · ♥ '+points+'</small>',key(p),'friendOption',blocked)
     }).join('')+'</div>'
 }
 let cardSky;
 function controls(){
   const dock=$('#socialDock');dock.hidden=!open||!!panel;
   if(dock.hidden)return;
   const roster=scene.loungeRoster(),valid=availablePair(roster,pair);
   const inviting=valid&&visit?.award&&!visit.earned&&visit.kind===choice;
   const b=bond(pair),n=b.points;
   const head='<div class="duoHead"><h2>员工关系</h2><span>'+level(n)+'</span>'+btn('original',icon('close'),'','leaveDuo')+'</div>';
   const person=(p,i)=>btn('changeFriend',(p?avatar(p)+'<strong>'+escapeText(p.name)+'</strong>':'选同事')+
       '<small>换人</small>',String(i),'friendFace'+(selecting===i?' active':''));
   const hearts='<div class="duoMeter" aria-label="关系 '+n+' 颗心">'+
     [1,2,3,4,5].map(i=>'<span class="'+(i<=n?'lit':'')+'">'+icon('heart')+'</span>').join('')+'</div>';
   const progress=pair.every(p=>p?.id)?
     (n===5?'已解锁拍立得合影':n>=3?'纸飞机已解锁 · 5 心合影':'3 心解锁纸飞机'):
     (n===5?'搭档满级':n>=3?'5 心 · 默契搭档':n?'3 心 · 好朋友':'1 心 · 熟人');
   const info='<div class="duoPortraits">'+person(pair[0],0)+'<div class="duoProgress">'+hearts+'<small>'+progress+'</small></div>'+person(pair[1],1)+'</div>';
   const freeActions='<div class="duoFree">'+free.map(k=>btn('hangout',title(k),k,choice===k?'active':'',!valid)).join('')+'</div>';
   const rooms='<div class="buildLabel"><b>办公室扩建</b><span>'+(sim?'模拟积分 ':'积分 ')+data().book.credits+'</span></div>'+
    '<div class="duoRooms">'+kinds.map(k=>{
      const status=ledger.rooms.includes(k)?'已建成':ledger.prices[k]+' 积分';
      return btn('socialRoom','<canvas data-room="'+k+'" width="418" height="259"></canvas><strong>'+title(k)+'</strong><small>'+status+'</small>',k,choice===k?'active':'')
    }).join('')+'</div>';
   const locked=kinds.includes(choice)&&!ledger.rooms.includes(choice);
   const cost=ledger.prices[choice],short=cost-data().book.credits;
   const note=locked?'建成后，两位空闲同事会来这里玩。':!valid?'同事正在忙，请重新选两位空闲同事。':
     n===5?'默契搭档有了专属对话，去聊聊吧。':b.today.includes(choice)?'今天已一起'+({chat:'聊过天',meal:'吃过面',cheer:'庆祝过',cafe:'喝过咖啡',roof:'看过风景',games:'玩过游戏',spa:'泡过脚'})[choice]+'，换个活动还能加心。':'同一对同事，每天每种活动可加一颗心。';
   const cta=locked?btn('buildRoom',short>0?'还差 '+short+' 积分':'花 '+cost+' 积分扩建'+title(choice),choice,'duoPlay',short>0):
     btn('hangout',icon('heart')+(inviting?'两人正在见面…':b.today.includes(choice)||n===5?'再约一次':'邀请两人一起'+({cafe:'喝咖啡',roof:'看风景',games:'玩游戏',spa:'泡脚'}[choice]||title(choice))),choice,'duoPlay',!valid||inviting);
   const destination=choice==='roof'?'garden':choice;
   const footer='<div class="duoBottom">'+btn('duplexReturn','回到同屏',destination,'link')+btn('socialDemo',sim?.socialDemo?'重新试玩':'免费试玩扩建','','link')+'</div>';
   const body=head+info+(selecting>=0?cards(roster):freeActions+rooms+'<p aria-live="polite">'+note+'</p>'+cta+footer);
   if(dock.dataset.content===body&&cardSky===StudioGallery.sky)return;
   cardSky=StudioGallery.sky;
   dock.dataset.content=body;dock.innerHTML=body;
   for(const c of dock.querySelectorAll('[data-room]')){
     const k=c.dataset.room;roomArt(k).draw(c.getContext('2d'),0,k,cardSky,null,roomLevel(k))
   }
   portraits()
 }
 // After an invitation the two employees may meet on their own. Only a
 // deliberate invitation earns a heart, even when the animation repeats.
 function wander(all){
   idle=19;
   if(all.length<2)return;
   const byKey=new Map(all.map(p=>[key(p),p]));
   const friends=ledger.bonds.filter(b=>(ledger.rooms.length||b.points>=3)&&byKey.has(b.a)&&byKey.has(b.b));
   if(!ledger.rooms.length&&!friends.length)return;
   const b=friends.length?friends[turn%friends.length]:null;
   const duo=b?[byKey.get(b.a),byKey.get(b.b)]:[all[turn%all.length],all[(turn+1)%all.length]];
   const options=b?.points>=3?[...ledger.rooms,'chat','meal','cheer']:ledger.rooms;
   const kind=options[turn++%options.length];
   visit={kind,duo,age:0,points:b?.points||0,award:false}
 }
 function tick(dt,lounge,actors,reduced,watch){
   if(opening){
     if(open&&choice===opening){start(opening,true);controls()}
     opening=null
   }
   if(!open&&watch)visit=null;
   if(!open&&!visit&&!watch&&!reduced&&(ledger.rooms.length||ledger.bonds.length)&&(lounge.live||lounge.demo)){
     idle-=dt;
     if(idle<=0&&!lounge.visit)wander(lounge.available(actors))
   }
   if(visit&&!availablePair(lounge.available(actors),visit.duo)){
     visit=null;idle=10;
     if(open)controls()
   }
   const v=visit;
   if(v){
     v.age+=dt;
     v.reduced=reduced;
     v.u=reduced?.52:Math.max(0,Math.min(1,v.age/6.8));
     if(v.award&&!v.earned&&v.age>=2.05){v.earned=true;award(v);controls()}
     if(v.age>=6.8){
       if(open){v.age=0;v.points=bond(v.duo).points;v.build=false}
       else visit=null
     }
   }
   if(!open&&!visit)return false;
   lounge.visit=null;
   lounge.clock+=dt;
   return true
 }
 function draw(g,t,sky,cute,start,end){
   const preview=open&&kinds.includes(choice)&&!ledger.rooms.includes(choice);
   const rows=preview?[...ledger.rooms,choice]:ledger.rooms;
   for(let i=0;i<rows.length+(rows.length%2&&!preview?1:0);i++){
     const k=rows[i],col=base+Math.floor(i/2);
     if((col<start||col>=end)&&!(open&&k===choice))continue;
     g.save();g.translate(col*418,149+i%2*259);
     g.beginPath();g.rect(0,0,418,259);g.clip();
     if(!k)PairArt.vacant(g);
     else {
       const v=visit?.kind===k?visit:null;
       roomArt(k).draw(g,t,k,sky,v?.u??null,roomLevel(k));
       if(v){
         if(v.build&&v.age<0&&!v.reduced)PairArt.construction(g,1+v.age/1.05);
         else PairArt.draw(g,t,v,cute,bond(v.duo).points)
       }
       if(preview&&choice===k)PairArt.preview(g,title(k),ledger.prices[k])
     }
     g.restore()
   }
   if(visit&&free.includes(visit.kind)){
     const p=spot(visit.kind);
     g.save();g.translate(p.x-209,p.y-217);
     PairArt.draw(g,t,visit,cute,bond(visit.duo).points);
     g.restore()
   }
 }
 return {sync,extend,title,action,controls,focus,hit,tick,draw,
   get dinerBusy(){return visit?.kind==='meal'},
   get rooms(){return ledger.rooms},get open(){return open},get active(){return open||!!visit}}
})();
