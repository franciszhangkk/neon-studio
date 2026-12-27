'use strict';
// A catalog tile is a quote. The preview gets a copy of the room state.
// Only the native ledger can accept a live quote and change the balance.
window.FloorShop=(()=>{
 const floors={
   garden:['RF','庭院','屋顶庭院','花木盆栽','暖光灯串','花藤与流萤'],
   cat:['2F','猫屋','猫咪客厅','阅读沙发','猫爬乐园','猫咪霓虹窗'],
   cafe:['3F','咖啡','咖啡厅','甜点橱窗','皮椅与绿植','爱心咖啡灯'],
   games:['4F','游戏','双人游戏厅','双人光圈','复古街机','星轨灯阵'],
   spa:['5F','足汤','温泉足汤','竹林小径','和风灯笼','花月山景']
 };
 const basics={
   cat:['办公室猫窝','年糕住进屋顶，喜欢逗猫的同事还可以来 2F 陪它玩。'],
   pond:['锦鲤庭院','从一尾红白锦鲤开始，喜欢喂鱼的同事会来池边。'],
   bench:['木质长椅','同事可以在长椅上聊天、喝茶和接烤串。'],
   scope:['观星望远镜','夜晚，员工会走到望远镜旁观星。白天可以先布置。'],
   grill:['庭院烧烤架','员工可以独自烤串，也可以和朋友分享。'],
   roof:['天台花园','添一座花亭和两盏灯笼，好友可以一起登高看夜景。'],
   cafe:['咖啡厅','同事可以磨咖啡、给朋友送一杯，或来吃宵夜。'],
   games:['双人游戏厅','开放 4F，喜欢街机的同事会约朋友来对战。'],
   spa:['温泉足汤','开放 5F，常来的同事偶尔会换个地方泡脚。']
 };
 const details={
   garden:['沿栏杆摆上花箱。点「浇花」能看见花朵绽放。','把灯串挂在花丛上方，照亮木平台。','让花藤垂到屋檐下，晴夜有流萤飞过。'],
   cat:['同事可以窝在沙发上读书、打盹。','搭起猫爬架，挂上小球，留一间猫咪小屋。','点亮窗边的猫咪灯牌和两盏暖色地灯。'],
   cafe:['把今日甜点摆进吧台的玻璃橱窗。','添上皮椅和绿植，留一个靠窗的座位。','点亮爱心霓虹灯，夜里也能看见咖啡厅。'],
   games:['让两位玩家各有一圈专属灯光。','休息的同事可以轮流打街机或双人对战。','点亮星轨灯阵，跟着对战节奏闪动。'],
   spa:['让竹林和灌木沿着池边生长。','挂起纸灯笼，点亮池边的石灯。','推开圆窗，边泡脚边欣赏天台选中的远景。']
 };
 const demoPrices={cafe:60,roof:90,games:150,spa:180};
 function storyExclusive(b,k,n=0){
   if(n===0){
     if(k==='grill')return '第 3 幕';
     if(k==='scope')return '第 4 幕';
     if(k==='spa')return '第 6 幕';
     if((k==='cat'||k==='cafe')&&!['cat','cafe'].includes(b?.story?.firstRoom))return '第 1 幕';
     return ''
   }
   return k==='garden'&&(n===4||n===6)?'第 4 幕':''
 }
 const fresh=()=>({levels:{garden:0,cat:0,cafe:0,games:0,spa:0},
   prices:{garden:[10,20,40],cat:[10,20,30],cafe:[10,20,30],games:[10,20,30],spa:[10,20,30]},auto:true});
 const fallback=fresh();
 const destination=k=>['pond','roof','scope','grill','bench'].includes(k)?'garden':k;
 const owns=(b,k)=>k==='garden'||k==='bench'||(['cat','scope','grill'].includes(k)?!!b.leisure?.[k]:k==='pond'?!!b.leisure?.garden:!!b.social?.rooms?.includes(k));
 const basePrice=(b,k)=>k==='scope'?b.leisure.scopePrice??80:k==='grill'?b.leisure.grillPrice??80:k==='cat'?b.leisure.catPrice??60:k==='pond'?b.leisure.gardenPrice??120:b.social?.prices?.[k]??demoPrices[k];
 const progress=(b,room)=>Object.keys(Furniture.layout(b,room)).length+' / '+(3+Furniture.designs[room].length);
 const roomLabel=k=>floors[k][0]+' '+floors[k][2];
 const price=(b,k,n)=>n>3?Furniture.price(b,k,n):n?(b.decor?.prices||fallback.prices)[k][n-1]:basePrice(b,k);
 const title=(k,n)=>n>3?Furniture.designs[k][n-4][0]:n?floors[k][2+n]:basics[k][0];
 let station='',selected='garden',pick=1,slot=0,compare=false,pending=null,filter='all',scroll=0;
 const inStore=()=>panel==='shop'&&shopTab==='floors';
 const ids=room=>Array.from({length:3+Furniture.designs[room].length},(_,i)=>i+1);
 function select(k,n){
   if(!Object.hasOwn(floors,k)&&!Object.hasOwn(basics,k))return;
   const b=data().book,room=destination(k),pieces=Furniture.layout(b,room);
   if(n==null){scroll=0;filter='all'}
   station='';selected=k;
   pick=n??(owns(b,k)&&floors[k]?(ids(room).find(i=>pieces[i]==null)||4):0);
   slot=RoofDeck.isItem(k)?RoofDeck.order(b).indexOf(k)+1:pick>3?(pieces[pick]||Furniture.sites[room].findIndex((_,i)=>!Furniture.at(pieces,i+1))+1||1):1;
   compare=false
 }
 function open(k){
   const retain=inStore()&&filter==='deck';
   select(k||Duplex.room);
   if(retain)largeTab();
   loungeOpen=false;panel='shop';shopTab='floors';renderPanel()
 }
 function installed(item,pieces){
   const id=RoomPlan.fixtures[item];
   return !id||!!pieces[id]
 }
 function chooseStation(room,item){
   if(!RoomPlan.defaults[room]?.includes(item))return;
   const b=data().book;
   if(!owns(b,room)){select(room,0);return}
   if(!installed(item,Furniture.layout(b,room))){select(room,RoomPlan.fixtures[item]);return}
   select(room,0);station=item;slot=RoomPlan.order(b,room).indexOf(item)+1
 }
 function largeTab(){
   const room=destination(selected);
   if(room==='garden'){
     if(!RoofDeck.isItem(selected))select('grill',0)
   }else{
     const pieces=Furniture.layout(data().book,room);
     chooseStation(room,RoomPlan.defaults[room].find(id=>installed(id,pieces)))
   }
   filter='deck'
 }
 function quote(b){
   const k=selected,n=pick,room=destination(k),pieces=Furniture.layout(b,room);
   if(station){
     const deck=RoomPlan.order(b,room),dest=deck[slot-1];
     const occupant=dest!==station&&installed(dest,pieces)?dest:null;
     return {k,n,room,pieces,station,from:deck.indexOf(station)+1,occupant,large:true,
       deck,cost:0,key:room+'/'+station,name:RoomPlan.names[station]}
   }
   const large=RoofDeck.isItem(k),deck=RoofDeck.order(b);
   const from=n?pieces[n]??-1:owns(b,k)?large?deck.indexOf(k)+1:1:-1;
   const cost=from<0?price(b,k,n):0;
   const occupant=large?(k!==deck[slot-1]&&owns(b,deck[slot-1])?deck[slot-1]:null):n>3&&slot!==from?Furniture.at(pieces,slot):0;
   return {k,n,room,pieces,from,occupant,large,deck,cost,key:k+'/'+n,name:title(k,n)}
 }
 const filters={all:'全部',deck:'大件',move:'摆件',fixed:'装修',built:'已拥有'};
 function catalog(b,q){
   const {room,pieces,key}=q;
   const furniture=ids(room).sort((a,c)=>price(b,room,a)-price(b,room,c));
   const extras=room==='garden'?['grill','scope','bench','pond','roof']:owns(b,room)?[]:[room];
   function tile(k,n){
     const id=k+'/'+n,have=n?pieces[n]:owns(b,k)?1:undefined;
     const large=RoofDeck.isItem(k);
     if(filter==='deck'&&!large||filter==='built'&&have==null||filter==='move'&&n<=3||filter==='fixed'&&(n>3||large))return '';
     const type=large?'大件':n>3?'':n?'装修':'设施';
     const exclusive=have==null&&!sim&&storyExclusive(b,k,n);
     const note=exclusive?'故事'+exclusive+'解锁':have==null?(type?type+' · ':'')+price(b,k,n)+' 分':large?b.decor?.positions?.garden?.[k]?'自由摆放':RoofDeck.names[q.deck.indexOf(k)]:have?'已摆放':'已收纳';
     const art=n>3?'<canvas width="84" height="84" aria-hidden="true" data-piece="'+n+'"></canvas>':
       '<canvas class="fixtureArt" data-detail="'+id+'" width="84" height="84" aria-hidden="true"></canvas>';
     return btn('floorPick',art+'<span>'+title(k,n)+'</span><small>'+note+'</small>',id,
       'pieceTile'+(key===id?' chosen':'')+(have!=null?' owned':''),!!pending)
   }
   const stock=furniture.map(i=>tile(room,i)).join('');
   const facilities=extras.map(k=>tile(k,0)).join('');
   const cards=filter==='deck'&&room!=='garden'?RoomPlan.defaults[room].map(item=>{
     const id=RoomPlan.fixtures[item],have=installed(item,pieces);
     const note=!owns(b,room)?'待开放':have?b.decor?.positions?.[room]?.[item]?'自由摆放':RoomPlan.pads[RoomPlan.order(b,room).indexOf(item)]+' · 免费换位':
       pieces[id]===0?'已收纳 · 摆回':price(b,room,id)+' 分 · 购买';
     const image='<canvas class="fixtureArt" data-station="'+item+'" width="84" height="84" aria-hidden="true"></canvas>';
     return btn('floorStation',image+'<span>'+RoomPlan.names[item]+'</span><small>'+note+'</small>',item,
       'pieceTile'+(station===item||id===pick?' chosen':'')+(have?' owned':''),!!pending)
   }).join(''):facilities+stock;
   return '<div class="stock"><div class="stockTop">'+
     Object.entries(filters).map(([k,v])=>btn('floorFilter',v,k,k===filter?'chosen':'',!!pending)).join('')+
     '</div><div class="stockGrid'+(filter==='deck'?' bigStock':'')+'">'+(cards||'<div class="emptyShelf">这里会收好你买下的每一件物品。</div>')+
     (filter==='deck'?'<div class="deckNote">拖动选中的家具，或点场景中的位置。<br>脚印标出员工会走到的地方。</div>':'')+'</div></div>'
 }
 function markup(b){
   const q=quote(b),{room,k,n,from,occupant,cost,key,name,pieces,large}=q;
   const movable=n>3,have=from>=0,built=owns(b,room),placed=from>0;
   const missing=cost-b.credits,locked=n&&!built,same=from===slot;
   const custom=Object.keys(b.decor?.positions?.[room]||{}).length>0;
   const overview=custom&&large&&have;
   const conflict=custom&&!compare&&!overview&&placement(b,q)?.errors[0];
   const other=occupant?(station?RoomPlan.names[occupant]:large?title(occupant):title(room,occupant)):'';
   const padNames=station?RoomPlan.pads:RoofDeck.names;
   const label=locked?'先开放 '+floors[room][0]:missing>0?'还差 '+missing+' 分':
     !have?(n||room==='garden'?'买下并摆放':'开放房间')+' · '+cost+' 分':
     same?(large?'请选择新位置':'已摆放'):occupant&&placed?'确认互换':placed?'确认移动':'摆回原层';
   const tabs=Object.entries(floors).map(([id,info])=>
     btn('floorShop','<b>'+info[0]+'</b>'+info[1]+(owns(b,id)?'':icon('lock')),id,room===id?'chosen':'',!!pending)).join('');
   const count=Furniture.count(pieces);
   const effect=(count>=3?'已点亮 · ':'摆件联动 · ')+Furniture.effects[room]+(count>=3?'':' ('+count+'/3)');
   const info=overview?'当前使用自由布置。拖动场景中的家具可以调整位置。':conflict?conflict.message+'，请先调整位置。':station?(compare?'查看换位前的布置':same?'拖动「'+name+'」或点选位置，换位免费。':
     padNames[slot-1]+(other?' · 和「'+other+'」互换位置':' · 移到空位')+'，确认后员工会跟过去。'):
     large?(compare?basics[k][1]:same?'拖动大件或点地名换位，员工会跟着走过去。':
     RoofDeck.names[slot-1]+(other?' · 和「'+other+'」互换位置':' · '+(k==='scope'?'入夜后同事会来观星。':k==='grill'?'同事会来烤串、分享美食。':'同事会来聊天、喝茶。'))):compare&&!from?'已收纳，选择「试摆」可免费摆回。':movable?(other?(placed?'与「'+other+'」交换位置':'「'+other+'」将免费收回'):
     '点选圆点或拖动摆件，确认后保存'):n?details[room][n-1]:basics[k][1];
   const movableFixture=n&&placed&&RoomPlan.defaults[room]?.find(item=>RoomPlan.fixtures[item]===n);
   let focus;
   if(placed&&(same||overview)){
     if(room==='garden')focus=n>3?'p'+n:n?['','pot1','string1','vine1'][n]:k==='roof'?'arch':k;
     else{
       const fixture=station||(n>3?'p'+n:movableFixture);
       if(fixture)focus=room+'/'+fixture
     }
   }
   const storyLock=!have&&!sim&&storyExclusive(b,k,n);
   const main=storyLock?btn('story','去故事'+storyLock+'解锁','','primary',!!pending):focus?btn('freeArrange','自由摆放与转向',focus,'primary',!!pending):overview?btn('freeOpen','自由摆放',room,'primary',!!pending):have&&!n&&!large?btn('duplexReturn','去看看',room,'primary'):
     btn(have?'floorPlace':'floorBuy',label,key,'primary',!!locked||same||compare||missing>0||!!pending||!!conflict);
   const take=n&&placed?btn('floorStore','收回',key,'takePiece',compare||!!pending):'';
   const arrange=movableFixture?btn('floorStation','换位',movableFixture,'takePiece',!!pending):'';
   const demo=sim?.duplexDemo?btn('floorEarn','模拟交付 +10','','earnDay',!!pending):'';
   const preview=overview?'已摆放':large&&!compare?padNames[slot-1]:compare&&!from?'已收纳':compare?'当前布置':same?'已摆放':'试摆中';
   return '<div class="floorStore">'+
     '<div class="floorTabs">'+tabs+'</div>'+
     '<div class="studioBench">'+
       '<div class="benchTop"><strong>'+roomLabel(room)+'</strong><small>收藏 '+progress(b,room)+'</small>'+
         '<span>'+icon('coin')+(sim?'模拟 ':'')+b.credits+'</span></div>'+
       '<div class="placeScene"><canvas aria-label="'+roomLabel(room)+'试摆"></canvas><div class="placePoints"></div></div>'+
       '<div class="benchFoot"><small class="'+(count>=3?'sparked':'')+'">'+effect+'</small>'+
         (built?btn('freeOpen','自由布置',room,'earnDay',!!pending):'')+
         (demo||btn('duplexDemo','试玩','','earnDay'))+
         (built?btn('duplexReturn','完成布置 ›',room,'returnFloor',!!pending):'')+'</div>'+
       '<div class="pieceInfo"><div><strong>'+name+'</strong><em>'+preview+'</em>'+
          (!same&&built?btn('floorCompare',compare?'试摆':'看原样','','seeBefore',!!pending):'')+
          '</div><p>'+info+'</p>'+(storyLock?'<p class="storyShopRoute">这项内容由故事'+storyLock+'解锁，不能直接购买。</p>':'')+'</div><div class="buyRow">'+take+arrange+main+'</div>'+
     '</div>'+catalog(b,q)+'</div>'
 }
 // Preview is a copy. Moving onto another item swaps them; taking an item
 // from storage onto an occupied location sends the old piece to storage.
 function placement(b,q,view=preview(b,q)){
   const {room,n,occupant}=q,saved={...b.decor?.positions?.[room]};
   if(!Object.keys(saved).length)return null;
   if(n>3&&!compare&&q.from!==slot){
     delete saved['p'+n];if(occupant)delete saved['p'+occupant]
   }
   const leisure={...view.leisure,terrace:view.lanterns};
   if(room==='garden')FreePlan.fitDecor(FreePlan.home(room,view.deck,view.pieces,leisure),saved);
   return FreePlan.make(room,view.interior||view.deck,saved,view.pieces,leisure)
 }
 function preview(b,q){
   const {k,n,pieces}=q,l={...b.leisure};
   if(!compare&&!n){
     if(k==='pond')l.garden=true;
     if(['cat','scope','grill'].includes(k))l[k]=true
   }
   const interior=q.room==='garden'?null:station&&!compare?RoofDeck.swap(q.deck,station,slot):RoomPlan.order(b,q.room);
   return {leisure:l,interior,deck:q.large&&!station&&!compare?RoofDeck.swap(q.deck,k,slot):q.deck,pieces:compare||!n?pieces:Furniture.placed(pieces,n,slot),
     lanterns:owns(b,'roof')||k==='roof'&&!compare}
 }
 // A fixture card shows a detail from its own renderer, including the actual
 // current art. Keep only the small crops for the current sky and backdrop.
 const crops={
   garden:[[226,149,112],[132,40,110],[130,71,140]],
   cat:[[107,140,140],[625,116,170],[342,60,86]],
   cafe:[[625,81,147],[299,177,100],[375,57,98]],
   games:[[307,200,110],[44,125,154],[45,50,92]],
   spa:[[210,103,129],[270,55,78],[375,76,150]],
   bench:[104,228,138],pond:[418,274,193],scope:[419,128,104],roof:[91,104,189],grill:[743,274,122]
 };
 const samples=new Map();
 let sampleSky;
 function stationDetail(c,room,item){
   if(!samples.has(item)){
     const art=document.createElement('canvas');
     art.width=750;art.height=280;
     Rooftop.draw(art.getContext('2d'),750,280,4,room,sampleSky,{},{level:3});
     const x=RoomPlan.layout(RoomPlan.defaults[room])[item];
     const mini=document.createElement('canvas');mini.width=mini.height=84;
     mini.getContext('2d').drawImage(art,x-122,16,244,244,0,0,84,84);
     samples.set(item,mini)
   }
   c.getContext('2d').drawImage(samples.get(item),0,0)
 }
 function detail(c,k,n){
   const id=k+'/'+n,room=destination(k),roof=room==='garden';
   if(!samples.has(id)){
     const art=document.createElement('canvas');
     art.width=roof?928:750;art.height=roof?418:280;
     const l={cat:k==='cat',scope:k==='scope',grill:k==='grill',garden:k==='pond'};
     Rooftop.draw(art.getContext('2d'),art.width,art.height,1.46,room,sampleSky,l,
       {pieces:n?{[n]:1}:{},lanterns:k==='roof',detail:true});
     const [x,y,s]=n?crops[room][n-1]:roof?crops[k]:[375,art.height/2,art.height];
     const mini=document.createElement('canvas');mini.width=mini.height=84;
     mini.getContext('2d').drawImage(art,Math.max(0,x+(roof?46:0)-s/2),Math.max(0,y-s/2),s,s,0,0,84,84);
     samples.set(id,mini)
   }
   c.getContext('2d').drawImage(samples.get(id),0,0)
 }
 let frame=0;
 function paint(b){
   const root=$('.floorStore'),c=root?.querySelector('.placeScene canvas');if(!c)return;
   if(sampleSky!==StudioGallery.sky){samples.clear();sampleSky=StudioGallery.sky}
   const q=quote(b),{room,pieces,n}=q;
   const stock=root.querySelector('.stockGrid');
   stock.scrollTop=scroll;stock.onscroll=()=>{if(stock.isConnected)scroll=stock.scrollTop};
   for(const thumb of stock.querySelectorAll('[data-piece]')){
     const design=Furniture.designs[room][Number(thumb.dataset.piece)-4];
     Furniture.sprite(thumb.getContext('2d'),design[1],42,76,2.8,0)
   }
   for(const c of stock.querySelectorAll('[data-detail]')){
     const [k,n]=c.dataset.detail.split('/');
     detail(c,k,Number(n))
   }
   for(const c of stock.querySelectorAll('[data-station]'))stationDetail(c,room,c.dataset.station);
   const points=root.querySelector('.placePoints'),buttons=[];
   const arranged=q.large&&q.from>0&&Object.keys(b.decor?.positions?.[room]||{}).length;
   if((n>3||q.large)&&!compare&&!arranged){
     if(q.large)points.classList.add('deckPoints');
     const sites=q.large?(station?RoomPlan.pads:RoofDeck.names):Furniture.sites[room];
     sites.forEach((_,i)=>{
       const id=i+1,occupant=station?(installed(q.deck[i],pieces)?q.deck[i]:null):q.large?(owns(b,q.deck[i])?q.deck[i]:null):Furniture.at(pieces,id);
       const hint=q.large?sites[i]+' · '+(occupant?station?RoomPlan.names[occupant]:title(occupant):'空位'):'位置 '+id+(occupant?' · '+title(room,occupant):'');
       const node=document.createElement('button');
       if(q.large)node.dataset.label=sites[i];
       node.title=hint;node.setAttribute('aria-label',hint);
       node.dataset.do='floorSlot';node.dataset.key=String(id);
       node.disabled=!!pending;node.className=slot===id?'target':occupant?'taken':'';
       node.setAttribute('aria-pressed',String(slot===id));
       if(slot===id)node.onpointerdown=e=>drag(e,c,buttons);
       points.append(node);buttons.push(node)
     })
   }
   const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
   const g=c.getContext('2d'),view=preview(b,q);
   const layout=placement(b,q,view)||(room==='garden'?FreePlan.make(room,view.deck,{},view.pieces,{...view.leisure,terrace:view.lanterns}):null);
   let last=-Infinity,width,height;
   function show(time){
     if(!c.isConnected)return;
     if(time-last>=50||c.clientWidth!==width||c.clientHeight!==height){
       width=c.clientWidth;height=c.clientHeight;last=time;
       if(width&&height){
         if(c.width!==2*width||c.height!==2*height){c.width=2*width;c.height=2*height}
         const anchors=Rooftop.draw(g,c.width,c.height,time/1000,room,StudioGallery.sky,view.leisure,
           {layout,book:b,pieces:view.pieces,lanterns:view.lanterns,deck:view.deck,reduced,
            interior:view.interior,editRoom:!compare&&!arranged?q.station:null,editDeck:q.large&&!compare&&!arranged?q.k:null,editing:n>3&&buttons.length>0});
         buttons.forEach((node,i)=>{
           const {x,y}=q.large?anchors.pads[i]:anchors.sites[i];
           node.style.left=x/2+'px';node.style.top=y/2+'px';
           if(q.large)node.style.setProperty('--pad',(q.station?Math.min(width/750,height/280)*208:Math.min(width/928,height/418)*200)+'px')
         })
       }
     }
     frame=requestAnimationFrame(show)
   }
   cancelAnimationFrame(frame);show(performance.now())
 }
 function drag(e,c,buttons){
   if(e.button||pending)return;
   const target=e.currentTarget;
   target.setPointerCapture(e.pointerId);
   const ghost=document.createElement('canvas');ghost.width=ghost.height=84;
   if(station)stationDetail(ghost,selected,station);
   else if(RoofDeck.isItem(selected))detail(ghost,selected,0);
   else Furniture.sprite(ghost.getContext('2d'),Furniture.designs[selected][pick-4][1],42,76,2.8,0);
   target.append(ghost);
   const rect=c.getBoundingClientRect();
   let next=slot;
   target.onpointermove=move=>{
     if(!target.hasPointerCapture(move.pointerId))return;
     let distance=Infinity;
     buttons.forEach((node,i)=>{
       const d=Math.hypot(parseFloat(node.style.left)+rect.left-move.clientX,parseFloat(node.style.top)+rect.top-move.clientY);
       if(d<distance){distance=d;next=i+1}
     });
     for(const node of buttons)node.classList.toggle('snap',+node.dataset.key===next&&next!==slot);
     target.style.translate=(move.clientX-e.clientX)+'px '+(move.clientY-e.clientY)+'px'
   };
   target.onlostpointercapture=()=>{
     ghost.remove();target.style.translate='';
     for(const node of buttons)node.classList.remove('snap')
   };
   target.onpointerup=up=>{
     if(!target.isConnected||next===slot||up.clientX<rect.left||up.clientX>rect.right||up.clientY<rect.top||up.clientY>rect.bottom)return;
     slot=next;renderPanel(true)
   }
 }
 function simulateDelivery({id,studio,source},read){
   if(!sim?.duplexDemo||pending)return;
   const b=sim.book,l=b.leisure,day=sim.day=(sim.day||0)+1;
   b.credits+=10;
   if(l.cat)l.catDays=Math.min(7,l.catDays+1);
   if(l.garden)l.days=Math.min(15,l.days+1);
   for(const bond of b.social.bonds)bond.today=[];
   const turn='day'+day;
   const receipt={id,studio,source,turn,key:id+'/'+turn,at:Date.now()/1000,assistants:0,read};
   b.parcels.unshift(receipt);
   return receipt
 }
 function demoDay(){
   // Store fast-forward never queues another trip or settles an open receipt.
   if(panel==='shop'&&shopTab==='floors'&&simulateDelivery({id:'b',studio:'film',source:'antigravity'},true))render()
 }
 function apply(key,action){
   if(!inStore()||pending||compare)return;
   const b=data().book,q=quote(b),{k,n,room,cost,pieces,from}=q;
   const to=action==='floorStore'?0:slot;
   if(key!==q.key||!Number.isSafeInteger(cost)||cost<0||b.credits<cost||from===to)return;
   if((action==='floorBuy')!==(from<0)||!to&&from<=0||n&&!owns(b,room)||!n&&!q.large&&from>=0)return;
   if(action==='floorBuy'&&!sim&&storyExclusive(b,k,n)){toast('这项内容由故事'+storyExclusive(b,k,n)+'解锁，不能直接购买');return}
   if(q.large&&(!to||!q.deck[to-1]))return;
   if(station&&(!owns(b,room)||!installed(station,pieces)))return;
   if(!sim&&!bridge)return;
   if(to&&placement(b,q)?.errors.length){toast('当前位置有冲突，请先自由布置');return}
   if(q.large&&from>0&&Object.keys(b.decor?.positions?.[room]||{}).length)return;
   const occupant=to?q.occupant:0;
   pending={...q,to,source:sim,book:b};
   if(!sim){
     if(station)send('arrangeRoom',JSON.stringify({room,item:station,before:q.deck,to}));
     else if(q.large)send('arrangeDeck',JSON.stringify({item:k,before:q.deck,to,price:cost}));
     else if(n)send('furnish',JSON.stringify({room,item:n,from,to,occupant,price:cost}));
     else if(['cat','pond','grill','scope'].includes(k))send('leisure',k==='pond'?'garden':k);
     else send('buildRoom',k);
     renderPanel(true);return
   }
   if(station){
     const d=b.decor??=fresh();
     (d.interiors??={})[room]=RoofDeck.swap(q.deck,station,to)
   }else if(q.large){
     (b.decor??=fresh()).deck=RoofDeck.swap(q.deck,k,to);
     if(k!=='bench')b.leisure[k]=true
   }else if(n){
     const d=b.decor??=fresh();
     d.layout??={};
     d.layout[room]=Furniture.placed(pieces,n,to);
     if(n>3&&d.positions?.[room]){
       delete d.positions[room]['p'+n];if(occupant)delete d.positions[room]['p'+occupant]
     }
     if(room==='garden'&&!to&&n<=3&&d.positions?.garden){
       const removed=RoofDeck.fixtures({[n]:1},{});
       for(const id of Object.keys(removed))delete d.positions.garden[id]
     }
     if(room==='games'&&n===2&&!to&&d.positions?.games)delete d.positions.games.arcade;
     d.levels[room]=[1,2,3].reduce((v,i)=>v===i-1&&d.layout[room][i]?i:v,0)
   }else if(['cat','pond','grill','scope'].includes(k))b.leisure[k==='pond'?'garden':k]=true;
   else b.social.rooms.push(k);
   b.credits-=cost;render()
 }
 // Wait for the ledger to acknowledge both the purchase and the position.
 function settle(b){
   const q=pending;
   if(!q)return false;
   if(q.source!==sim){pending=null;return false}
   if(!sim&&b===q.book)return false;
   pending=null;
   if(!(q.n?Furniture.layout(b,q.room)[q.n]===q.to:owns(b,q.k)))return false;
   if(q.station?RoomPlan.order(b,q.room)[q.to-1]!==q.station:q.large&&RoofDeck.order(b)[q.to-1]!==q.k)return false;
   if(inStore()&&quote(b).key===q.key){
     if(q.large||q.n<4&&q.from<0){
       panel='';Duplex.reveal(q.room);
       if(q.room==='garden'&&q.n===1)Duplex.play('water')
     }else{
       select(q.k,q.n);
       if(!q.to)compare=true
     }
     if(q.station?AfterHours.roomWaiting(q.room):q.large&&AfterHours.deckWaiting)toast('已保存，当前互动结束后换位');
     else if(!inStore())toast(q.name+(q.to?' 已摆放':' 已收纳')+(q.cost?' · 剩余 '+b.credits+' 积分':' · 未扣积分'))
   }
   return true
 }
 function action(name,k){
   switch(name){
     case 'floorShop':open(k);break;
     case 'floorPick':{
       const [id,stage]=k.split('/'),n=Number(stage);
       if(!inStore()||pending||!Number.isInteger(n)||!(n?Object.hasOwn(floors,id)&&ids(id).includes(n):Object.hasOwn(basics,id)))break;
       select(id,n);renderPanel(true);break
     }
     case 'floorStation':
       if(inStore()&&!pending&&RoomPlan.defaults[destination(selected)]?.includes(k)){
         filter='deck';scroll=0;chooseStation(destination(selected),k);renderPanel(true)
       }
       break;
     case 'floorFilter':
       if(inStore()&&!pending&&Object.hasOwn(filters,k)){
         if(k==='deck')largeTab();
         else if(station)select(selected);
         filter=k;scroll=0;renderPanel(true)
       }break;
     case 'floorSlot':
       if(inStore()&&!compare&&!pending&&Number.isInteger(+k)&&
           (station?RoomPlan.pads[+k-1]:RoofDeck.isItem(selected)?RoofDeck.names[+k-1]:pick>3&&Furniture.sites[selected][+k-1])){
         slot=+k;renderPanel(true)
       }break;
     case 'floorCompare':compare=!compare;renderPanel(true);break;
     case 'floorStore':case 'floorPlace':case 'floorBuy':apply(k,name);break;
     case 'floorEarn':demoDay();break;
     default:return false
   }
   return true
 }
 return {action,markup,paint,select,settle,progress,owns,roomLabel,fresh,demoPrices,title,basePrice,simulateDelivery,storyExclusive,
   get buyingAmenity(){return !!pending&&!pending.n&&['pond','cat'].includes(pending.k)}}
})();
