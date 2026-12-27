'use strict';
// The planner holds only short-lived trips. Breaks never create tasks or
// archive a result. A live invitation uses the same ledger as the friends tab.
window.AfterHours=(()=>{
 const home=new BreakPlan();
 let portraitStyle=true,storyHolding=false;
 let schedule=home,source,model,selectedId='',inviteRoom='',last='',firstAvailable,page=0,dirty=true;
 const verb={cat:'逗猫',feed:'给锦鲤喂食',ramen:'吃宵夜',arcade:'玩街机',cafe:'喝咖啡',games:'打游戏',spa:'泡脚',rest:'吹风',chat:'聊天',roof:'赏景'};
 const hobbyItem={feed:'pond',cat:'cat',arcade:'games',ramen:'cafe'};
 Object.assign(verb,{water:'浇花',watch:'看锦鲤',flowers:'赏花',scope:'观星',grill:'烤串',picnic:'分享烤串',read:'读书',nap:'打盹',brew:'冲咖啡',serve:'分享咖啡',yarn:'玩毛线球'});
 Object.assign(verb,{roast:'烤串',look:'看风景',admire:'赏景',tea:'喝茶',breeze:'吹风',taste:'尝烤串',observe:'看猫咪',
   cake:'吃蛋糕',handheld:'玩掌机',score:'挑战高分',soak:'泡脚',onsenTea:'喝热茶'});
 const place=t=>t.room==='garden'?
   ({bench:'长椅',patio:t.actions.includes('picnic')||t.actions.includes('roast')?'烧烤架':'露台',pond:t.actions.includes('scope')?'望远镜':t.actions.includes('feed')||t.actions.includes('watch')?'锦鲤池':'花园小径'})[t.zone]:
   t.zone==='window'&&t.actions.includes('onsenTea')?'茶歇桌':
   t.zone==='window'?({cat:'窗边坐垫',cafe:'窗边茶座',games:'掌机角',spa:'小汤池'})[t.room]:
   ({cat:'猫咪客厅',cafe:'吧台',games:'对战区',spa:'足汤池'})[t.room];
 const current=()=>panel==='breakHub'&&selectedId?schedule.passenger(selectedId):
     schedule.at(Duplex.room)||schedule.car||schedule.trip;
 const activity=(t,p)=>t.actions[t.guests.indexOf(p)]||t.activity;
 const enabled=()=>!source||source.duplexDemo;
 function remaining(t){
   const s=Math.max(0,Math.ceil(t.duration-t.elapsed));
   return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')
 }
 const clockLabel=t=>t.phase==='rest'&&!t.leaving&&!(schedule.storyHeld&&schedule.isStoryParty(t))?
     '<span class="breakTime" data-left="'+t.id+'" title="剩余休息时间">'+remaining(t)+'</span>':'';
 function outingNote(){
   let earliest=Infinity;
   for(const {id} of schedule.idle.values()){
     if(schedule.free(id))earliest=Math.min(earliest,schedule.cooldown.get(id)||0)
   }
   if(!Number.isFinite(earliest))return '大家都在休息。';
   if(earliest>schedule.clock)return '同事刚休息过，最快 '+Math.ceil(earliest-schedule.clock)+' 秒后可以再次出游。';
   return '约 '+Math.max(0,Math.ceil(schedule.nextOuting-schedule.clock))+' 秒后安排下一次出游'
 }
 const short={feed:'喂鱼',yarn:'玩毛线',cafe:'喝咖啡',picnic:'吃烤串'};
 function choiceLabel(a){
   if(a[0]==='games'&&a.length>1)return '双人对战';
   if(a.length===1||a[0]===a[1])return verb[a[0]];
   if(a[0]==='grill')return '一起烤串';
   if(a[0]==='yarn'&&a[1]==='read')return '交换书和毛线球';
   if(a[0]==='serve')return '分享咖啡';
   return a.map(k=>short[k]||verb[k]).join(' · ')
 }
 const present=id=>!!schedule.passenger(id);
 const together=t=>t.guests.map(p=>p.name).join('和');
 function doing(t,p){
   const e=schedule.road.get(t.room);
   if(e&&(p.id===e.a.who||p.id===e.b.who)){
     if(e.kind==='pet')return '蹲下摸猫';
     const other=schedule.idle.get(p.id===e.a.who?e.b.who:e.a.who);
     return '跟'+(other?.name||'同事')+'打招呼'
   }
   const action=activity(t,p),key=t.room==='garden'?null:RoomPlan.target(t.room,t.zone,action);
   const lead=t.walkLead?.get(p.id)||0;
   if(key&&t.previous&&t.since+lead<t.transition&&
      RoomPlan.target(t.room,t.previousZone,t.previous[t.guests.indexOf(p)])!==key)return '走向'+RoomPlan.names[key];
   if(t.relocation&&lead<t.relocation.duration&&key){
     const before=t.relocation.before.indexOf(key),now=schedule.interiors[t.room].indexOf(key);
     const plan=schedule.plans[t.room],old=t.relocation.layout;
     if(before!==now||old&&(!FreePlan.same(old.points[key],plan.points[key])||old.turns[key]!==plan.turns[key]))return '走向'+(t.zone==='window'?place(t):RoomPlan.names[key])
   }else if(t.relocation&&lead<t.relocation.duration)return '走向'+place(t);
   return Encounters.role(schedule.meeting(t.room),p.id)||verb[action]
 }
 const description=(t,p=t.guests[0])=>t.phase==='up'?'正在上楼':t.phase==='down'?'正在下楼':t.leaving?'等电梯下楼':'正在'+doing(t,p);
 const roomTitle=k=>FloorShop.roomLabel(k);
 function sync(d){
   if(source!==sim){
     source=sim;schedule=source?new BreakPlan():home;
     selectedId=inviteRoom=last='';page=0;firstAvailable=undefined;
     pending.clear();gains.clear();schedule.onPlay=earn;schedule.onPhoto=takePhoto;
     schedule.holdStory(storyHolding&&d.book.story?.enrolled===true)
   }
   model=d;dirty=true;
   // Keep the guided first delivery together while the player is shopping.
   schedule.pauseAmbient=!!source?.duplexDemo&&!source.lifeDemo&&d.book.parcels.some(p=>p.key==='a/garden'&&!p.read)
 }
 function takePhoto(m){
   const a=schedule.idle.get(m.host),b=schedule.idle.get(m.guest);
   if(a&&b&&!model.issue&&schedule.points(m.host,m.guest)>=5)
     Polaroids.capture(m,a,b,portraitStyle,StudioGallery.sky)
 }
 function roster(){
   if(!model||!enabled())return;
   const pool=model.issue?[]:[...scene.duplexRoster().filter(p=>!['story:che','story:man'].includes(p.id)),...BreakPlan.storyRoster(model.book)];
   if(dirty||pool.length!==schedule.idle.size||pool.some(p=>!schedule.idle.has(p.id))){
     schedule.sync(model.book,pool,scene.duplexBlocked);
     if(!sim)acknowledge();
     dirty=false
   }
   firstAvailable=schedule.idle.get(schedule.queue.find(id=>schedule.free(id)))||pool.find(p=>schedule.free(p.id));
   const next=Array.from(schedule.idle.keys()).join('|')+'#'+schedule.queue.join('|');
   if(last!==next&&panel==='breakHub')renderPanel(true);
   last=next
 }
 function start(id,room,second,quick=false){
   roster();
   if(room&&!schedule.available(room))return toast('这里已坐满，请换个地方');
   if(schedule.car)return toast('电梯正在运行，稍等一下再邀请吧');
   if(quick&&schedule.queue.includes(id))second=schedule.friend(id)?.id;
   if(!enabled()||!schedule.invite(id,room,second))return toast('同事的状态变了，请重新选择');
   panel='';Duplex.reveal(schedule.passenger(id).room);renderPanel()
 }
 function toggle(value){
   if(!['yes','no'].includes(value)||!enabled())return;
   if(!sim){send('autoBreak',value);return}
   sim.book.decor.auto=value==='yes';render()
 }
 // Use the same employee identities and daily activity categories as
 // the friends panel. In live mode only a confirmed book update earns UI.
 const actionFor=t=>schedule.category(t);
 const bond=t=>edgeFor(t.guests[0].id,t.guests[1].id);
 function edgeFor(x,y){
   const [a,b]=['employee:'+x,'employee:'+y].sort();
   return model.book.social?.bonds?.find(e=>e.a===a&&e.b===b||e.a===b&&e.b===a)||{a,b,today:[],points:0}
 }
 const pending=new Map(),gains=new Map();
 let revision=0;
 function confirm({x,y,room,activity},points){
   const a=schedule.passenger(x),b=schedule.passenger(y);
   if(!a||!b||a.room!==room||b.room!==room||a.phase!=='rest'||b.phase!=='rest')return;
   if(a===b)schedule.relationship(a);
   const kind=points===3?'plane':points===5?'photo':'';
   const at=schedule.clock,previous=gains.get(room);
   const rows=previous&&at-previous.at<.8?previous.rows:[];
   rows.push({x,y,points,activity,kind,from:a.id,to:b.id});
   gains.set(room,{rows,at});
   if(kind)schedule.startMoment(x,y,kind,true);
   revision++
 }
 function acknowledge(){
   for(const [id,item] of pending){
     const edge=edgeFor(item.x,item.y);
     if(edge.today.includes(item.activity)&&edge.points>item.before){
       pending.delete(id);confirm(item,edge.points)
     }else if(schedule.clock-item.at>12)pending.delete(id)
   }
 }
 function earn(x,y,activity,room){
   if(x===y||!schedule.idle.has(x)||!schedule.idle.has(y)||model.issue)return;
   const edge=edgeFor(x,y);
   if(edge.points>=5||edge.today.includes(activity))return;
   const item={x,y,activity,room,at:schedule.clock,before:edge.points};
   if(sim){
     if(!edge.points&&!schedule.bonds.includes(edge))schedule.bonds.push(edge);
     edge.points++;edge.today.push(activity);
     confirm(item,edge.points)
   }else{
     const id=JSON.stringify([edge.a,edge.b,activity]);
     if(pending.has(id)&&schedule.clock-pending.get(id).at<12)return;
     pending.set(id,item);send('bond',id)
   }
 }
 function pairAction(t){
   if(!t||t.phase!=='rest'||t.leaving||t.relocation||t.guests.length!==2)return;
   earn(t.guests[0].id,t.guests[1].id,actionFor(t),t.room);
   play(t)
 }
 function play(t){
   panel='';Duplex.reveal(t.room);renderPanel();
   const action=t.room!=='garden'?'play':t.actions.includes('water')?'water':t.actions.includes('feed')?'feed':'chat';
   if(t.zone!=='window')Duplex.play(action);
   Duplex.reply(t);
 }
 function meter(n){
   return '<span class="bondScore" aria-label="'+n+' 心">'+'♥'.repeat(n)+'<i>'+'♥'.repeat(5-n)+'</i></span>'
 }
 function activities(q,n){
   const action=(k,title)=>btn('breakMoment',title,k+'/'+q.id,'friendAct',!schedule.canPerform(selectedId,q.id,k));
   const status=n<3?'再得 '+(3-n)+' 心解锁纸飞机':n<5?'还差 '+(5-n)+' 心合影':'';
   return '<div class="friendActs">'+(n>=3?action('plane','传纸飞机'):'')+
     (n>=5?action('photo','拍立得合影'):'')+(status?'<small>'+status+'</small>':'')+'</div>'
 }
 function neighbours(p,t){
   const list=schedule.groups(t.room).filter(v=>v!==t&&v.phase==='rest'&&!v.leaving)
     .flatMap(v=>v.guests).map(q=>({q,b:edgeFor(p.id,q.id)}))
     .filter(({b})=>b.points).sort((a,b)=>b.b.points-a.b.points);
   if(!list.length)return '';
   const rows=list.map(({q,b})=>'<div class="friendEntry">'+
     btn('breakHub',avatar(q)+'<span><b>'+escapeText(q.name)+'</b>'+meter(b.points)+'</span>',q.id,'friendName')+
     activities(q,b.points)+'</div>').join('');
   return '<section class="friendList"><h4>同层好友 <small>每对同事每天每类活动可加一心</small></h4>'+rows+'</section>'
 }
 function recent(room){
   const latest=gains.get(room);
   if(!latest)return '';
   return latest.rows.map(({x,y,points,kind,from,to})=>{
     const p=schedule.idle.get(x),q=schedule.idle.get(y);
     const a=schedule.passenger(x),b=schedule.passenger(y);
     if(!p||!q||a?.id!==from||b?.id!==to||a.room!==room||b.room!==room||a.phase!=='rest'||b.phase!=='rest')return '';
     return btn('breakVisit','<b>'+escapeText(p.name)+' × '+escapeText(q.name)+'</b> '+meter(points)+
       '<small>'+(kind?'解锁'+Friendship.title[kind]:'好感 +1')+' ›</small>',x,'friendNews')
   }).join('')
 }
 function encounterControls(room,t){
   const moment=schedule.moment(room);
   if(moment)return '<div class="neighborLine">'+icon('heart')+' '+Friendship.title[moment.kind]+' · 进行中</div>';
   const e=schedule.meeting(room);
   if(e){
     if(t&&!schedule.involved(t))return '';
     const who=key=>escapeText(schedule.idle.get(key)?.name||'');
     return '<div class="neighborLine">'+icon('heart')+'<span>'+who(e.host)+' · '+who(e.guest)+'<small>'+Encounters.title[e.kind]+'</small></span></div>'
   }
   const options=schedule.invitations(room).filter(o=>!t||o.from===t.id||o.to===t.id);
   if(!options.length)return '';
   return '<div class="neighbors">'+options.map(o=>btn('breakMeet',icon('heart')+Encounters.title[o.kind],
     room+'/'+o.kind,'secondary')).join('')+'</div>'
 }
 function markup(){
   const book=model.book,t=selectedId?schedule.passenger(selectedId):null,list=Array.from(schedule.idle.values());
   const stops=[...schedule.rooms].filter(k=>k!==t?.room&&schedule.available(k));
   const nameOf=p=>escapeText(p.name);
   if(!t)selectedId='';
   const active=t?.guests||[];
   const auto=schedule.auto;
   let html='<div class="breakCard"><div class="breakSwitch"><div><b>自主休息</b><small>归档后优先上楼，空闲时也会约伴</small></div>'+
     btn('breakAuto',auto?'已开启':'已关闭',auto?'no':'yes',auto?'isOn':'')+'</div>';
   if(!t){
     const count=schedule.trips.reduce((n,v)=>n+v.guests.length,0);
     html+='<h3>各层动态 · '+count+' 人</h3>';
     const rooms=['garden','spa','games','cafe','cat'];
     const top=Duplex.room;
     for(const room of [top,...rooms.filter(k=>k!==top)]){
       const groups=schedule.groups(room);
       if(!groups.length)continue;
       const people=groups.reduce((sum,g)=>sum+g.guests.length,0);
       html+='<div class="stopHead"><b>'+roomTitle(room)+'</b><span>'+people+' 人 · '+groups.length+' 组</span></div>';
       for(const v of groups){
         const text=v.phase==='rest'&&!v.leaving?v.guests.map(p=>nameOf(p)+' '+escapeText(doing(v,p))).join(' · '):escapeText(together(v))+' '+escapeText(description(v));
         html+=btn('breakVisit','<b>'+place(v)+'</b><div><small>'+text+'</small></div>'+clockLabel(v)+icon('arrow'),v.guests[0].id,'stopRow')
       }
       if(room===top)html+=recent(room)+encounterControls(room)
     }
     if(auto&&list.some(p=>schedule.free(p.id))&&!schedule.queue.length&&stops.length){
       html+=schedule.pauseAmbient?'<p class="chatNote">先查收阿栗的交付，她会和小满结伴。</p>':
         '<p class="chatNote" data-outing>'+outingNote()+'</p>'
     }
   }
   if(t){
     html+=btn('breakHub','‹ 各层动态','','link');
     const p=active.find(p=>p.id===selectedId)||active[0];
     const lastParcel=book.parcels.find(x=>x.id===p.id&&x.read);
     const project=p.story?'常驻生活伙伴':lastParcel?.studio?roomName(model,lastParcel.studio):'已归档';
     html+='<div class="restPortrait">'+avatar(p)+'<div><b>'+nameOf(p)+'</b><small>'+software(p).title+' · '+escapeText(project)+'</small>'+
       '<small>喜欢'+hobbyName(p.hobby)+' · '+escapeText(description(t,p))+'</small></div></div>';
     html+='<div class="restLocation">'+roomTitle(t.room)+' · '+place(t)+'<span>'+({idle:'空闲出游',delivery:'交付后休息',manual:'手动邀请',story:'共同休息'}[t.reason])+'</span>'+clockLabel(t)+'</div>';
     if(t.phase==='rest'&&book.leisure.cat&&['cat','garden'].includes(t.room)&&schedule.catPreference(p.id))
       html+='<small>'+escapeText(book.leisure.catName||'年糕')+'喜欢亲近'+nameOf(p)+'，路上碰见时会过来蹭蹭。</small>';
     if(t.phase==='rest')html+=encounterControls(t.room,t)+neighbours(p,t);
     const wishlist=hobbyItem[p.hobby];
     if(wishlist&&!FloorShop.owns(book,wishlist))html+=btn('floorShop',icon('shop')+' '+nameOf(p)+'想去'+hobbyName(p.hobby)+' · 查看'+FloorShop.title(wishlist)+' ›',wishlist,'wishLink');
     if(active.length===2){
       const other=active.find(q=>q!==p),b=bond(t),k=actionFor(t),earned=b.today.includes(k);
       const hearts=meter(b.points);
       html+=btn('breakHub',avatar(other)+'<div><b>'+nameOf(other)+' · '+(b.points>=5?'默契搭档':b.points>=3?'好朋友':b.points?'熟人':'初识')+'</b>'+hearts+'</div>'+icon('arrow'),other.id,'companion');
       if(t.phase==='rest'&&!t.leaving&&!t.relocation){
         html+=activities(other,b.points);
         const label=({grill:'烤串',taste:'吃烤串',tea:'喝茶',breeze:'吹风',observe:'看猫咪',cake:'吃蛋糕',handheld:'玩掌机',score:'挑战高分',onsenTea:'喝热茶',scope:'看星星',brew:'冲咖啡',serve:'分享咖啡',watch:'看鱼',read:'看书',flowers:'赏花',water:'浇花'})[t.actions[0]]||({chat:'聊天',roof:'赏景',feed:'喂锦鲤',cat:'逗猫',games:'玩一局',cafe:'喝咖啡',spa:'泡脚'})[k];
         html+=btn('breakPair','一起'+label+(b.points>=5?'':earned?' · 今天已加心':'  +1 ♥'),'', 'primary');
         if(earned&&b.points<5)html+='<small>每天每种活动可加一颗心，换个楼层再试试。</small>'
       }
     }else if(t.phase==='rest'&&!t.leaving&&!t.relocation)html+=btn('breakPlay','陪'+nameOf(p)+verb[activity(t,p)],'','primary');
     if(t.phase==='rest'&&!t.leaving){
       const choices=t.relocation?[]:schedule.choices(t);
       if(choices.length>1){
         html+='<h3>'+(active.length===2?escapeText(together(t))+'的活动':'这里可以做什么')+'</h3><div class="changeStop">'+choices.map(a=>
           btn('breakActivity',choiceLabel(a),a[0],a[0]===t.actions[0]?'isActive':'')).join('')+'</div>';
       }
       const see=t.room!==Duplex.room?btn('breakFollow','去看同事','','secondary'):'';
       html+='<div class="breakActions">'+see+btn('duplexStaff','坐电梯下楼','down','secondary')+'</div>';
       if(stops.length)html+='<h3>带'+(active.length>1?'两人':nameOf(p))+'换个地方</h3><div class="changeStop">'+stops.map(k=>btn('breakMove',roomTitle(k),k,'')).join('')+'</div>'
     }
   }else if(schedule.queue.length)html+='<p class="chatNote">同事正在收拾工位，离开座位后就会去乘梯。</p>';
   const shift=Duplex.nextShift();
   if(shift)html+='<h3>再体验一个交付日</h3>'+
     btn('duplexShift','模拟'+nameOf(employee(shift.id))+'交付 · +10 积分',shift.id,'primary')+
     '<small>喜欢'+hobbyName(hobbyFor(shift))+'，查收后看看这次会去哪儿。</small>';
   const others=list.filter(p=>!present(p.id));
   if(!t&&stops.length||t&&t.guests.length<2&&t.phase==='rest'&&!t.leaving){
     html+='<h3>'+(t?'约一位同事一起玩':'邀请空闲同事')+'</h3>';
     if(!t&&others.length){
       const here=Duplex.room,open=schedule.available(here);
       if(inviteRoom!==here||!open)inviteRoom='';
       html+='<div class="changeStop inviteTarget">'+btn('breakTarget','按爱好安排','',!inviteRoom?'isActive':'')+
         btn('breakTarget',roomTitle(here)+(open?'':' · 已满'),here,inviteRoom?'isActive':'',!open)+'</div>'
     }
     if(!others.length)html+='<p class="chatNote">'+(t?'其他同事忙完就能加入。':'还没有空闲员工。查收并归档主任务，员工离开工位后会出现在这里。')+'</p>';
     const pages=Math.ceil(others.length/6);
     page=Math.max(0,Math.min(page,pages-1));
     for(const p of others.slice(page*6,page*6+6)){
       const suggestion=schedule.suggest(p.id),friend=schedule.friend(p.id);
       const affinity=t?schedule.points(p.id,t.guests[0].id):0;
       const sub=t?(affinity?'与'+nameOf(t.guests[0])+' '+affinity+' 心':'一起认识一下'):inviteRoom?roomTitle(inviteRoom):suggestion?roomTitle(suggestion.room):'各层均有人休息';
       html+=btn(t?'breakJoin':'breakInvite',avatar(p)+'<div><b>'+nameOf(p)+' · 喜欢'+hobbyName(p.hobby)+'</b><small>'+sub+'</small></div><span>'+(t?'加入':'上楼')+' ›</span>',p.id,'restChoice');
       if(!t&&friend)html+=btn('breakTogether','♥ 约'+nameOf(friend)+'一起去',p.id,'wishLink')
     }
     if(pages>1)html+='<div class="breakActions">'+btn('breakPage','上一页',String(page-1),'secondary',!page)+
       '<small>'+(page+1)+' / '+pages+'</small>'+btn('breakPage','下一页',String(page+1),'secondary',page===pages-1)+'</div>'
   }
   if(!sim&&!t)html+=btn('duplexLife',icon('play')+' 试玩多层出游','','secondary');
   if(!t&&schedule.scope&&!schedule.night)html+='<p class="chatNote">夜幕降临后，屋顶的望远镜就可以观星了。</p>';
   return html+'<p class="chatNote">新任务会叫回对应员工。休息不花积分，也不会代你查收或调用模型。</p></div>'
 }
 function action(name,k){
   if(!['breakHub','breakVisit','breakMoment','breakMeet','breakActivity','breakTarget','breakPage','breakAuto','breakInvite','breakTogether','breakJoin','breakMove','breakPlay','breakPair','breakFollow'].includes(name))return false;
   if(!enabled())return true;
   roster();
   const t=current();
   switch(name){
     case 'breakTarget':inviteRoom=k;renderPanel(true);break;
     case 'breakHub':selectedId=k;inviteRoom='';page=0;panel='breakHub';renderPanel();break;
     case 'breakVisit':{
       const group=schedule.passenger(k);
       if(group){Duplex.reveal(group.room);selectedId=k;panel='breakHub';renderPanel()}
       break
     }
     case 'breakMoment':{
       const slash=k.indexOf('/');
       if(slash<0||!selectedId||!t||!schedule.startMoment(selectedId,k.slice(slash+1),k.slice(0,slash),false,true)){
         toast('等两位同事都空下来再试吧');renderPanel(true);break
       }
       panel='';Duplex.reveal(t.room);renderPanel();break
     }
     case 'breakMeet':{
       const [room,kind]=k.split('/');
       if(room!==(t?.room||Duplex.room)||!schedule.startMeeting(room,kind)){
         toast('同事正在换活动，稍后再试吧');renderPanel(true);break
       }
       panel='';Duplex.reveal(room);renderPanel();break
     }
     case 'breakActivity':
       if(t&&schedule.change(t,k)){panel='';Duplex.reveal(t.room);renderPanel();Duplex.reply(t)}
       break;
     case 'breakPage':page=parseInt(k,10)||0;renderPanel();break;
     case 'breakAuto':toggle(k);break;
     case 'breakInvite':start(k,inviteRoom||undefined);break;
     case 'breakTogether':{
       const buddy=schedule.friend(k);
       if(buddy)start(k,inviteRoom||undefined,buddy.id);
       break
     }
     case 'breakJoin':
       if(schedule.join(k,t)){selectedId=k;panel='';Duplex.reveal(t.room);renderPanel();toast(together(t)+'一起去'+place(t))}
       break;
     case 'breakMove':
       if(schedule.move(k,t)){panel='';Duplex.reveal(k);renderPanel()}
       break;
     case 'breakFollow':if(t){panel='';Duplex.reveal(t.room);renderPanel()}break;
     case 'breakPlay':if(t?.phase==='rest')play(t);break;
     case 'breakPair':pairAction(t);break
   }
   return true
 }
 // A chapter receives an explicit result; it never needs a random outing or a timer.
 function storyState(){
   roster();
   const t=schedule.passenger('story:che');
   const paired=!!t&&t===schedule.passenger('story:man')&&t.phase==='rest'&&!t.leaving;
   return {enrolled:!!model?.book.story?.enrolled,held:schedule.storyHeld,paired,
     room:paired?t.room:null,activity:paired?t.actions[0]:null,
     availableRooms:[...schedule.rooms||[]].filter(r=>schedule.available(r)||paired&&t.room===r),
     points:model?schedule.points('story:che','story:man'):0}
 }
 function storyInvite(room,activity='',options={}){
   roster();
   if(!model||model.issue||!enabled()||!model.book.story?.enrolled)return {ok:false,reason:'unavailable'};
   if(!schedule.rooms.has(room))return {ok:false,reason:'locked'};
   let t=schedule.placeStoryPair(room,activity);
   if(!t&&options.fallback)for(const candidate of ['garden','cat','cafe','games','spa']){
     if(candidate===room)continue;
     t=schedule.placeStoryPair(candidate);if(t)break
   }
   if(!t)return {ok:false,reason:schedule.rooms.has(room)?'occupied-or-activity':'locked',...storyState()};
   selectedId='story:che';Duplex.reveal(t.room);revision++;
   return {ok:true,room:t.room,activity:t.actions[0],fallback:t.room!==room}
 }
 function storyActivity(room,activity){return storyInvite(room,activity)}
 function storyHold(value){storyHolding=!!value;return schedule.holdStory(storyHolding)}
 function storyMoment(kind,options={}){
   roster();
   const t=schedule.passenger('story:che');
   if(!t||t!==schedule.passenger('story:man')||!schedule.isStoryParty(t))return {ok:false,reason:'not-together'};
   // Settle a chapter's entry transition without skipping the requested performance.
   // Explicit instant mode additionally skips that performance (e.g. reduced-motion shutter).
   if(options.instant||options.settle){
     schedule.interrupt(t);delete t.relocation;t.previous=null;t.elapsed=Math.max(1,t.elapsed);
     t.duration=Math.max(t.duration,t.elapsed+10);t.since=Math.max(t.since,t.transition)
   }
   if(!schedule.startMoment('story:che','story:man',kind,false,true))return {ok:false,reason:'unavailable'};
   const m=schedule.moment(t.room);
   if(options.instant){
     if(kind==='photo')takePhoto(m);
     m.age=m.duration;schedule.moments.delete(t.room)
   }
   return {ok:true,room:t.room,shot:m.shot||null}
 }
 // A deliberately posed print is separate from occupying the normal activity seats.
 // The native ledger still validates identities, ownership, relationship and save success.
 function storyPortrait(room){
   roster();
   const actors=BreakPlan.storyRoster(model?.book);
   if(model?.issue||!enabled()||actors.length!==2||!schedule.rooms.has(room)||schedule.points(actors[0].id,actors[1].id)<5)
     return {ok:false,reason:'unavailable'};
   const m={room,kind:'photo',manual:true};
   Polaroids.capture(m,actors[0],actors[1],portraitStyle,StudioGallery.sky);
   return {ok:true,room,shot:m.shot,pending:!sim}
 }
 return {sync,roster,markup,action,start,present,description,together,
   storyState,storyInvite,storyActivity,storyHold,storyMoment,storyPortrait,
   down:()=>!!current()&&schedule.down(current()),at:k=>schedule.at(k),groups:k=>schedule.groups(k),
   road:room=>schedule.road.get(room),
   roomLayout(room){
     const stroll=source?.passingDemo&&!source?.strollDemo?null:schedule.road;
     return {stroll,points:(a,b)=>schedule.points(a,b),likes:id=>schedule.catPreference(id),
       roofRestByCat:schedule.roofRestByCat,roofClock:schedule.clock-schedule.roofRest,floorClock:schedule.clock,layout:schedule.plans[room],interior:schedule.interiors[room],catClock:schedule.catClock,catMove:schedule.catMove}
   },
   roomWaiting(room){return schedule.plans[room]!==schedule.wanted[room]},
   get deck(){return schedule.deck},
   get deckWaiting(){return schedule.deck.join()!==schedule.desiredDeck.join()},
   meeting:k=>schedule.meeting(k),moment:k=>schedule.moment(k),
   points:(x,y)=>schedule.points(x,y),
   get revision(){return revision},
   gain(room){
     const v=gains.get(room);
     if(v&&schedule.clock-v.at<3.55)return {rows:v.rows,age:schedule.clock-v.at}
   },
   resting:k=>schedule.groups(k).filter(t=>t.phase==='rest'),
   tick(dt,reduced,sky,cute=true){
     if(!enabled())return null;
     portraitStyle=cute;
     schedule.night=sky.phase==='night';
     // In the guided layout demo, keep the three demonstration groups
     // available while the player considers the first placement.
     if(source?.freeDemo&&panel==='freeLayout'||source?.roomDemo&&panel==='shop'&&shopTab==='floors')return schedule.car;
     if(source?.deckDemo&&panel==='shop'&&shopTab==='floors'&&!schedule.deckStarted)return schedule.car;
     if(source?.deckDemo)schedule.deckStarted=true;
     if(source?.passingDemo&&source.passes?.length){
       const [at,action]=source.passes[0],pair=schedule.at('cat');
       if(schedule.clock>=at){
         source.passes.shift();
         if(pair?.guests.length===2&&pair.zone==='main'&&!schedule.involved(pair)&&!schedule.performing(pair))
           schedule.change(pair,action)
       }
     }
     schedule.tick(dt,reduced);
     return schedule.car
   },
   countdown(){
     const el=document.querySelector('#panel [data-outing]');
     if(el)el.textContent=outingNote();
     for(const label of document.querySelectorAll('#panel [data-left]')){
       const t=schedule.trips.find(v=>v.id===Number(label.dataset.left));
       if(t)label.textContent=remaining(t)
     }
   },
   get trips(){return schedule.trips},get car(){return schedule.car},get auto(){return schedule.auto},
   // Warm up a furnished rehearsal through the same reservations, elevator
   // and activity rules as a live visit. The last rider arrives on screen.
   preview(){
     if(!source?.lifeDemo)return;
     schedule.night=true;schedule.pauseAmbient=true;
     const cast=[['cat','ef'],['cafe','dh'],['games','cg'],['spa','i'],['cat','n'],['cafe','o'],
       ['games','q'],['garden','ba'],['garden','jk'],['garden','lm'],['spa','r']];
     for(const [room,ids] of cast){
       const people=[...ids].map(id=>schedule.idle.get(id));
       if(people.every(Boolean))schedule.depart(people,room,'idle');
       if(ids!=='r')schedule.tick(3.6)
     }
     if(source.roomDemo||source.freeDemo||source.passingDemo){
       schedule.tick(3.6);
       for(const [room,action] of Object.entries({cat:'read',cafe:'brew',games:'arcade',spa:'spa'})){
         schedule.change(schedule.at(room),action);
         for(const t of schedule.groups(room)){t.previous=null;t.since=0}
       }
       schedule.catClock=5
     }
     if(source.deckDemo||source.freeDemo){
       const group=schedule.at('garden');
       schedule.change(group,'scope');
       for(const t of schedule.groups('garden')){t.previous=null;t.since=0}
     }
     if(source.passingDemo){
       schedule.catClock=source.strollDemo?16.05:13.5;
       const passes=source.strollDemo?[[1.1,'yarn'],[6.8,'read']]:[[1.4,'yarn'],[9.4,'read'],[17.4,'yarn']];
       source.passes=passes.map(([delay,key])=>[schedule.clock+delay,key]);
       schedule.nextMoment.set('cat',schedule.clock+22);
       schedule.nextMeeting.set('cat',schedule.clock+22)
     }
     schedule.showcase=true;schedule.pauseAmbient=false;schedule.nextOuting=schedule.clock+30
   },
   get trip(){return current()},get free(){return firstAvailable},
   get waiting(){return !!schedule.queue.length},get enabled(){return enabled()}}
})();
