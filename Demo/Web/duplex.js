'use strict';
// View state is local to the building. Only the existing shop and delivery
// actions can change the ledger, and only the task feed can create a worker.
window.Duplex=(()=>{
 const el=id=>document.getElementById(id);
 const view=el('view'),canvas=el('terraceArt'),g=canvas.getContext('2d');
 const rail=el('lift'),car=el('liftCar'),menu=el('duplexMenu'),staff=el('duplexStaff');
 const floors={garden:'屋顶庭院',spa:'温泉足汤',games:'双人游戏厅',cafe:'咖啡厅',cat:'猫咪客厅'};
 const buttons=[...rail.querySelectorAll('[data-do=duplexFloor]')];
 const playNames={cat:'滚毛线球',games:'来一局',spa:'泡泡脚',cafe:'喝杯咖啡'};
 const beam=el('duplexBeam'),speech=el('breakSpeech');
 function resize(percent){
   const height=Math.min(55,Math.max(35,Math.round(percent)));
   beam.setAttribute('aria-valuenow',String(height));
   view.style.setProperty('--roof',height+'%')
 }
 beam.onpointerdown=e=>{if(!e.button)beam.setPointerCapture(e.pointerId)};
 beam.onpointermove=e=>{
   if(!beam.hasPointerCapture(e.pointerId))return;
   const b=view.getBoundingClientRect();resize((e.clientY-b.top)/b.height*100)
 };
 beam.ondblclick=()=>resize(43);
 beam.onkeydown=e=>{
   const step={ArrowUp:-1,ArrowDown:1}[e.key];
   if(step){e.preventDefault();resize(Number(beam.getAttribute('aria-valuenow'))+step)}
 };
 const spots={},fx={pats:{}};
 const catKeys=['pet','pet1','pet2'];
 for(const key of ['feed',...catKeys,'water','play','guest0','guest1','guest2','guest3','guest4','guest5']){
   const b=document.createElement('button');
   b.hidden=true;b.dataset.do='duplexPlay';b.dataset.key=key;
   el('terraceSpots').append(b);spots[key]=b
 }
 document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false});
 document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false});
 let source,model,mode='both',room='garden',liveView,age=0,shutter=0;
 let lastKey='',stamp='',lastRide='',carFace='',answer=null,lastCar=null,lastSecond=-1;
 const active=()=>!source||source.duplexDemo;
 const owns=k=>FloorShop.owns(model.book,k);
 const clearFx=()=>{fx.feed=fx.water=fx.play=shutter=0;fx.pats={};answer=null;speech.hidden=true};
 function sign(){
   lastKey='';
   const button=buttons.find(b=>b.dataset.key===room);

   const area=el('terrace');
   area.querySelector('.floorSign b').textContent=button.firstChild.textContent;
   area.querySelector('.floorSign span').textContent=floors[room];
   area.querySelector('.floorSign').title=room==='cat'?'查看猫咪日记':'查看员工休息安排';
   canvas.setAttribute('aria-label',floors[room]);
   for(const b of buttons){
     const k=b.dataset.key,locked=!owns(k);
     b.classList.toggle('locked',locked);
     b.querySelector('small')?.remove();
     if(locked){
       const price=document.createElement('small');
       price.textContent=FloorShop.basePrice(model.book,k)+' 分';b.append(price)
     }
     b.setAttribute('aria-pressed',String(k===room));
     b.title=floors[k]+(locked?' · 查看建造条件':' · 已收藏 '+FloorShop.progress(model.book,k))
   }
   const l=model.book.leisure;
   spots.feed.textContent=l.garden?'喂锦鲤':'建鱼池 ＋';
   spots.water.textContent='浇花';
   const cats=CompanionCats.groups(model.book).roof;
   catKeys.forEach((key,i)=>{
     const b=spots[key],id=cats[i],cat=CompanionCats.name(id,l);
     b.dataset.cat=id||'';
     b.textContent=id?(Array.from(cat).length>4?'摸摸猫咪':'摸摸'+cat):'添猫窝 ＋';
     b.title=id?'摸摸'+cat:'去休息区商店'
   });
   el('floorTools').hidden=!active();
   spots.play.textContent=playNames[room]||'';
   for(const b of Object.values(spots))b.hidden=true
 }
 function switchView(next,reframe=true){
   const changed=next!==mode;
   mode=next;view.dataset.view=mode;
   for(const b of el('duplexViews').children)b.setAttribute('aria-pressed',String(b.dataset.key===mode));
   for(const b of view.querySelectorAll('.floorExpand')){
     const work=b.parentNode.id==='workViewport';
     b.dataset.key=mode==='both'?(work?'work':'rest'):'both';
     b.title=mode==='both'?'放大'+(work?'工作区':'休息区'):'恢复同屏';
     b.setAttribute('aria-label',b.title)
   }
   if(changed&&reframe)scene.duplexLayout()
 }
 function full(){if(mode!=='work')switchView('work')}
 function sync(d){
   if(source!==sim){
     if(source===null)liveView={mode,room};
     source=sim;
     const home=!source&&liveView;
     room=home?.room||'garden';
     clearFx();car.hidden=true;
     switchView(home?.mode||(active()?'both':'work'),false);
     stamp=lastKey=lastRide=carFace='';lastCar=null
   }
   model=d;
   AfterHours.sync(d);
   if(!owns(room))room='garden';
   const l=d.book.leisure;
   const key=[room,l.garden,l.cat,l.catName,d.book.life?.roof?.join(),d.book.social?.rooms.join(),JSON.stringify(d.book.decor?.layout||d.book.decor?.levels)].join('/');
   if(stamp!==key){stamp=key;sign()}
 }
 function roster(){
   if(!model)return;
   AfterHours.roster();
   controls()
 }
 function controls(){
   const trip=AfterHours.trip,free=AfterHours.free;
   let key='',label='',name='';
   if(active()&&!model.issue){
     if(deliveries.length){key='claim';label='查收交付';name=employee(deliveries[0].id).name}
     else if(AfterHours.resting(room).length>1){
       const here=AfterHours.resting(room);
       key='groups';label=here.reduce((n,t)=>n+t.guests.length,0)+' 人休息中 · 查看'
     }else if(trip){
       name=trip.guests[0].name+(trip.guests.length>1?'等 2 人':'');
       if(trip.phase!=='rest'){key='ride';label=trip.phase==='up'?'上楼中…':'下楼中…'}
       else if(mode==='work'||trip.room!==room){key='follow';label='去看看'}
       else {key='down';label='下楼'}
     }else if(free){
       key='up';label=AfterHours.waiting?'现在上楼':'上楼休息';name=free.name
     }else if(AfterHours.waiting){key='ride';label='收拾工位…'}
   }
   const occupancy=AfterHours.trips.map(t=>[t.id,t.room,t.phase,t.guests.length,t.leaving].join(':')).join('|');
   const state=[key,label,name,room,occupancy].join('/');
   if(lastKey===state)return;
   lastKey=state;staff.hidden=!key;staff.dataset.key=key;staff.disabled=key==='ride';
   staff.title=name?name+' · '+label:label;
   staff.textContent=['up','down','follow'].includes(key)?name+' · '+label:label;
   for(const b of buttons){
     const k=b.dataset.key,groups=AfterHours.resting(k);
     const count=groups.reduce((n,t)=>n+t.guests.length,0);
     b.classList.toggle('occupied',count>0);
     if(count)b.dataset.people=count;
     else delete b.dataset.people;
     const detail=count?' · '+count+' 人 · '+groups.map(AfterHours.together).join('、'):!owns(k)?' · 查看建造条件':' · 已收藏 '+FloorShop.progress(model.book,k);
     b.title=floors[k]+detail;b.setAttribute('aria-label',b.firstChild.textContent+' '+b.title)
   }
 }
 function travel(dt,reduced,cute,sky){
   const trip=AfterHours.tick(dt,reduced,sky,cute);
   const phase=trip?.phase||'',ids=trip?.guests.map(p=>p.id).join('|')||'';
   const changes=AfterHours.trips.map(t=>[t.id,t.phase,t.room,t.leaving,t.guests.map(p=>p.id).join('/'),t.actions.join('/'),!!t.relocation,AfterHours.meeting(t.room)?.kind,AfterHours.moment(t.room)?.kind,AfterHours.road(t.room)?.kind,AfterHours.revision,t.elapsed>=1&&t.since>=t.transition].join(':')).join('|');
   if(changes!==lastRide){
     // Ambient visits only light the elevator. Preserve the floor the
     // player is decorating, including during reduced-motion arrivals.
     for(const t of AfterHours.trips){
       if(t.announced)continue;
       t.announced=true;
       if(t.reason==='delivery'&&mode!=='work'&&!panel)floor(t.room)
     }
     lastRide=changes;
     controls();if(panel==='breakHub')renderPanel(true)
   }
   if(panel==='breakHub'&&lastSecond!==Math.floor(performance.now()/1000)){
     lastSecond=Math.floor(performance.now()/1000);
     AfterHours.countdown()
   }
   if(lastCar!==trip){lastCar=trip;carFace=''}
   const riding=!!trip&&mode!=='work';
   if(car.hidden===riding)car.hidden=!riding;
   if(!riding)return;
   const tag=[phase,ids,cute].join('/');
   if(tag!==carFace){
     carFace=tag;
     const c=car.querySelector('canvas').getContext('2d'),two=trip.guests.length===2;
     c.clearRect(0,0,100,100);
     trip.guests.forEach((p,i)=>drawCrew(c,two?26+48*i:50,cute?two?97:121:104,two?73:112,p.style,'idle',0,i?-1:1,0,p.source,false,cute));
     car.querySelector('span').textContent=(two?'一起':trip.guests[0].name)+(phase==='up'?' ↑':' ↓')
   }
   const target=buttons.find(b=>b.dataset.key===trip.room);
   const base=rail.clientHeight-car.offsetHeight-6;
   const end=Math.min(base,target.offsetTop+(target.offsetHeight-car.offsetHeight)/2);
   const u=trip.u,f=u*u*(3-2*u);
   car.style.transform='translateY('+Math.round(base+(end-base)*(phase==='up'?f:1-f))+'px)'
 }
 // Short lines follow the character's head. No timers survive a floor change,
 // a recall, or switching between a rehearsal and the live office.
 const remarks={
   cat:['它又盯上毛线球啦！','快看，接住了！'],
   feed:['鱼群游过来了。','那条红白的好漂亮！'],
   ramen:['面要趁热吃！','汤也好香。'],
   cafe:['闻到咖啡香了吗？','下次还坐这儿吧。'],
   games:['再来一局？','这次换我先手！'],
   arcade:['差一点就破纪录啦。','再试一次！'],
   spa:['脚底暖和起来了。','今天辛苦啦。'],
   rest:['吹吹风，舒服多了。'],roof:['这里看得好远。','下次还来吧。'],
   water:['花苞都打开了！','这盆也要喝水。'],flowers:['又开了一朵！','好香呀。'],watch:['看那条鱼的尾巴。','它游过来啦！'],
   scope:['看见那颗星了吗？','像一小颗糖。'],grill:['烤好了，趁热吃！','给我留一串！'],picnic:['好香呀！','我来尝尝！'],
   read:['这章好有意思。','下次借我看看。'],nap:['呼……','嘘，小声点。'],yarn:['接住啦！','看它跑得多快。'],
   brew:['刚磨好的豆子。','真香！'],serve:['这杯给你。','谢谢，刚好想喝。'],
   roast:['烤得刚刚好！'],breeze:['吹吹风真舒服。','这边好凉快。'],tea:['我带了热茶。','谢谢！'],taste:['火候刚刚好！','我再来一串。'],
   look:['看那边的灯！','好漂亮。'],admire:['今天的风好轻。','嗯，真舒服。'],
   observe:['它的小尾巴又动了。','猜它要扑哪边？'],cake:['尝一口小蛋糕。','给我也留一块！'],
   handheld:['就差一关啦！','我来帮你！'],score:['破纪录啦！','好厉害！'],
   soak:['好暖和……','不想走了。'],onsenTea:['正好喝杯热茶。','嗯！'],
   chat:['明天还来吗？','好呀，老地方见！']
 };
 const wishes={cat:['cat','好想养只小猫啊。'],feed:['pond','这里有鱼池就好了。'],
   ramen:['cafe','有点想吃碗热面。'],arcade:['games','好想玩一局街机。']};
 function reply(group){answer=group?{group,at:group.elapsed}:null}
 function conversation(groups,anchors,w,h,meeting){
   speech.hidden=true;
   if(!groups.length||shutter||h<108||panel)return;
   const road=AfterHours.road(room);
   if(road){
     const pet=road.kind==='pet',u=road.age/road.duration;
     if(u<.05||u>.95||!pet&&Math.abs(.49-u)<.035)return;
     const first=pet||u<.49,who=first?road.a.who:road.b.who;
     const group=groups.find(q=>q.visitors.some(p=>p.id===who));
     if(!group)return;
     const pos=anchors['guest'+(group.offset+group.visitors.findIndex(p=>p.id===who))];
     const name=CompanionCats.name(road.b.id.split(':').at(-1),model.book.leisure);
     const line=pet?(u<.38?name+'，来啦？':'好乖，摸摸头。'):first?'嗨，好巧呀！':'嗨！一会儿见。';
     if(pos)bubble(pos,line,w,h);
     return
   }
   if(meeting){
     const line=Encounters.line(meeting);
     if(!line)return;
     const speaker=groups.find(v=>v.visitors.some(p=>p.id===line.id));
     if(!speaker)return;
     const pos=anchors['guest'+(speaker.offset+speaker.visitors.findIndex(p=>p.id===line.id))];
     if(pos)bubble(pos,line.text,w,h);
     return
   }
   if(h<142)return;
   // Keep one speaking bubble. A click has priority over ambient chatter.
   const ordered=groups.slice().sort((a,b)=>Number(b.trip===answer?.group)-Number(a.trip===answer?.group));
   for(const group of ordered){
     if(group.arrive<1||group.trip.relocation||group.previous&&group.since<group.trip.transition)continue;
     if(speak(group.trip,group.visitors,anchors,w,h,group.offset))break
   }
 }
 function speak(trip,visitors,anchors,w,h,offset){
   const manual=answer?.group===trip&&trip.elapsed-answer.at<7;
   const age=manual?trip.elapsed-answer.at:trip.since-2.6;
   if(!manual&&trip.scene%2&&trip.elapsed>12){speech.hidden=true;return}
   const i=age<3.6?0:1,p=visitors[i],pos=anchors['guest'+(i+offset)];
   if(!p||!pos||age<0||age>6.8||(age>3.2&&age<3.6)){speech.hidden=true;return}
   const wish=wishes[p.hobby];
   const text=!manual&&trip.elapsed<12&&wish&&!owns(wish[0])?wish[1]:remarks[trip.actions[i]]?.[i];
   if(!text){speech.hidden=true;return}
   const line=(manual&&visitors.length===2?'♥ ':'')+text;
   return bubble(pos,line,w,h)
 }
 function bubble(pos,line,w,h){
   if(speech.textContent!==line)speech.textContent=line;
   const left=Math.min(w-95,Math.max(95,Math.round(pos.x)));
   const top=Math.max(h<190?27:38,Math.round(pos.y-(pos.above?18:pos.reach)-7));
   speech.style.left=left+'px';speech.style.top=top+'px';speech.hidden=false;return true
 }
 function frame(dt,t,sky,cute,reduced){
   if(!model)return;
   age+=dt;
   if(age>.32){age=0;roster()}
   travel(dt,reduced,cute,sky);
   if(mode==='work')return;
   const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
   if(!w||!h)return;
   const pw=Math.round(w*ratio),ph=Math.round(h*ratio);
   if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
   g.setTransform(ratio,0,0,ratio,0,0);
   for(const k of ['feed','water','play'])if(fx[k]&&(fx[k]+=dt/3.2)>=1)fx[k]=0;
   for(const id in fx.pats)if((fx.pats[id]+=dt/1.85)>=1)delete fx.pats[id];
   const visitors=[];
   const groups=AfterHours.resting(room).map(trip=>{
     const offset=visitors.length;
     for(const person of trip.guests)visitors.push({trip,person});
     return {trip,offset,zone:trip.zone,visitors:trip.guests,arrive:reduced?1:Math.min(1,trip.elapsed/.96),
       actions:trip.actions,previous:trip.previous,since:trip.since,activity:trip.activity}
   });
   const meeting=AfterHours.meeting(room),moment=AfterHours.moment(room);
   const anchors=Rooftop.draw(g,w,h,t,room,sky,model.book.leisure,{...fx,groups,cute,reduced,meeting,moment,allowVisit:!panel&&!shutter&&!model.issue,deck:AfterHours.deck,...AfterHours.roomLayout(room),
     book:model.book,pieces:Furniture.layout(model.book,room),lanterns:owns('roof')});
   const gain=AfterHours.gain(room);
   // Move the name above a seated guest when a passing cat would be
   // covered by it. Keep the employee's actual body clickable.
   if(room==='garden'&&!moment&&!gain)for(const [key,a] of Object.entries(anchors)){
     if(!key.startsWith('guest')||a.above||a.y-a.reach<27)continue;
     if(catKeys.some(k=>{
       const c=anchors[k];
       return c?.id&&Math.abs(c.x-a.x)<43&&c.y>a.y&&c.y-c.reach-7<a.y
     })){
       a.y-=a.reach+13;a.reach=-a.reach+5;a.above=true
     }
   }
   if(moment||gain)speech.hidden=true;
   else conversation(groups,anchors,w,h,meeting);
   Friendship.draw(g,w,h,visitors,anchors,shutter?null:moment,shutter?null:gain,cute,reduced);
   // Drive the doors from the same clock as the room, even when WebKit
   // throttles document animations. The lower floor never pauses.
   if(shutter){
     shutter=reduced?0:Math.max(0,shutter-dt/.32);
     const side=Math.round(w*.5*shutter*shutter);
     if(side>0){
       g.fillStyle='#1b2e49';g.fillRect(0,0,side,h);g.fillRect(w-side,0,side,h);
       g.fillStyle='#4e6885';g.fillRect(side-4,0,4,h);g.fillRect(w-side,0,4,h)
     }
   }
   for(const [key,b] of Object.entries(spots)){
     const p=anchors[key],guest=key.startsWith('guest')?visitors[Number(key.slice(5))]:null;
     const {trip,person}=guest||{};
     const meetingNow=person&&AfterHours.road(room);
     const stopped=meetingNow&&(person.id===meetingNow.a.who||person.id===meetingNow.b.who);
     if(!p||shutter>.6||key.startsWith('guest')&&(!person||!reduced&&!stopped&&trip.elapsed+(trip.walkLead?.get(person.id)||0)<.96)){if(!b.hidden)b.hidden=true;continue}
     if(person){
       if(b.dataset.person!==person.id)b.dataset.person=person.id;
       if(b.textContent!==person.name)b.textContent=person.name;
       const info=person.name+' · '+AfterHours.description(trip,person)+' · 查看爱好与同伴';
       if(b.title!==info){b.title=info;b.setAttribute('aria-label',info)}
     }
     const x=Math.round(Math.min(w-31,Math.max(31,p.x))),y=Math.round(p.y);
     const marker=[x,y,h,p.reach,p.radius,p.above].join();
     if(b.dataset.position!==marker){
       b.toggleAttribute('data-above',!!p.above);
       b.dataset.position=marker;b.style.left=x+'px';b.style.top=y+'px';
       b.style.setProperty('--reach',(p.reach||Math.min(135,Math.round(h*(key==='play'?.5:.22))))+'px');
       b.style.setProperty('--hit',Math.max(40,2*(p.radius||0))+'px')
     }
     if(b.hidden)b.hidden=false
   }
 }
 // One rehearsal per hobby. Each shift has its own delivery and desk exit
 // and runs through the same unread -> archived edge as the live view.
 const shifts=[
   {id:'b',source:'antigravity',studio:'film',step:'夜景镜头已校对好'},
   {id:'c',source:'codex',studio:'play',step:'街机音效已调试好'},
   {id:'d',source:'cindy',studio:'garden',step:'街景参考图已归类'},
   {id:'a',source:'cindy',studio:'garden',step:'灵感资料已整理好'}
 ];
 function nextShift(){
   if(!sim?.duplexDemo||sim.lifeDemo||deliveries.length||AfterHours.trip||AfterHours.waiting)return null;
   return shifts[sim.shift%shifts.length]
 }
 function finishShift(id){
   const shift=nextShift();
   if(!shift||shift.id!==id||panel!=='breakHub')return;
   const receipt=FloorShop.simulateDelivery(shift,false);
   if(!receipt)return;
   const {at,turn}=receipt;
   sim.shift++;
   sim.rows=sim.rows.filter(p=>p.id!==id);
   sim.rows.push({...shift,turn,start:at-60,at,parent:'',state:'done',log:[{at,step:shift.step}]});
   panel='';render();toast(employee(id).name+' 已交付 · 模拟积分 +10')
 }
 function demo(life=false,deck=false,rooms=false,free=false,passing=false,stroll=false,world=false){
   clearTimeout(replayTimer);panel='';loungeOpen=false;demoFloor=new FloorPlan();
   el('toast').hidden=true;
   const at=Date.now()/1000;
   const rows=[['play','codex','play','调试角色动作'],['film','antigravity','film','校对夜景镜头'],['a','cindy','garden','灵感资料已整理好']].map(([id,source,studio,step],i)=>
     ({id,source,studio,turn:studio,step,start:at-120+i*10,at,parent:'',state:i===2?'done':'working',log:[{at,step}]}));
   sim={duplexDemo:true,expanded:true,shift:0,staff:new Map([['play',0],['film',2],['a',3],['b',4],['c',5],['d',6]]),
     prefs:{phase:'night',weather:'clear'},names:{play:'像素城计划',film:'夜航短片',garden:'灵感资料库'},rows,
     book:{...blank(),credits:30,recent:['play','film','garden'],looks:{play:0,film:2,a:0,b:3,c:1,d:4},themes:{play:0,film:1,garden:2},
       leisure:freshLounge(),decor:FloorShop.fresh(),
       social:{rooms:[],prices:{...FloorShop.demoPrices},bonds:[{a:'employee:a',b:'employee:b',today:[],points:3}]},
       parcels:[{id:'a',source:'cindy',turn:'garden',studio:'garden',key:'a/garden',at,assistants:0,read:false},
         {id:'b',source:'antigravity',turn:'edit',studio:'film',key:'b/edit',at:at-3600,assistants:0,read:true}]}};
   if(life){
     // An independent, mature save for reviewing all five floors. Every
     // visitor has a real rehearsal identity, badge and archived receipt.
     const b=sim.book;
     sim.lifeDemo=true;sim.rows.pop();
     b.leisure={...b.leisure,cat:true,catDays:7,garden:true,days:15,scope:true,grill:true};
     b.social.rooms=['roof','cafe','games','spa'];
     for(const k in b.decor.levels)b.decor.levels[k]=3;
     sim.strollDemo=stroll||!passing&&!deck&&!rooms&&!free&&location.search==='?stroll';
     sim.passingDemo=sim.strollDemo||passing||!free&&!deck&&!rooms&&location.search==='?passing';
     sim.freeDemo=free||!sim.passingDemo&&!deck&&!rooms&&location.search==='?free';
     if(sim.passingDemo)b.decor.positions={cat:{sofa:[125,185],tree:[sim.strollDemo?570:382,146],rug:[548,235]}};
     if(sim.freeDemo){
       b.decor.layout={};
       for(const k in b.decor.levels)b.decor.layout[k]={1:1,2:1,3:1,4:1,5:2}
     }
     sim.worldDemo=world||location.search==='?world'&&!deck&&!rooms&&!free&&!passing&&!stroll;
     if(sim.worldDemo)LifeShop.demo(b);
     // Reserve a distinct outfit for each rehearsal employee, including 1F.
     const crew=[
       ['b','antigravity',3],['a','cindy',0],['e','codex',4],['f','deepseek',0],
       ['d','cindy',4],['h','antigravity',1],['c','codex',1],['g','deepseek',4],
       ['j','cindy',1],['k','codex',3],['l','deepseek',2],['m','antigravity',4],
       ['i','cindy',2],['n','codex',2],['o','antigravity',0],['q','deepseek',1],['r','cindy',3]
     ];
     b.parcels=crew.map(([id,source,style],i)=>{
       if(!sim.staff.has(id))sim.staff.set(id,sim.staff.size+1);
       b.looks[id]=style;
       return {id,source,turn:'break',studio:['film','garden','play'][i%3],key:id+'/break',at:at-60*(i+1),assistants:0,read:true}
     });
     b.social.bonds=[];
     for(let i=0;i<12;i+=2){
       const [a,buddy]=crew.slice(i,i+2).map(v=>v[0]).sort();
       const activity=['feed','cat','cafe','games','meal','chat'][i/2];
       b.social.bonds.push({a:'employee:'+a,b:'employee:'+buddy,today:[activity],points:3})
     }
     // Two near-threshold friendships demonstrate both milestones using
     // normal completed visits, without giving live employees free points.
     b.social.bonds.push({a:'employee:j',b:'employee:m',today:[],points:2},
       {a:'employee:b',b:'employee:m',today:[],points:4})
   }
   render();
   if(life){
     sim.roomDemo=rooms||!deck&&location.search==='?rooms';
     sim.deckDemo=deck||!rooms&&location.search==='?deck';
     AfterHours.preview();controls();
     if(sim.worldDemo){
       reveal('garden');switchView('both');
       toast('模拟收藏 · 点「布置」移动家具，点「商店 → 生活收藏」解锁')
     }else if(sim.passingDemo){
       reveal('cat');switchView('rest')
     }else if(sim.freeDemo){
       FreeEditor.open('cat','tree')
     }else if(sim.roomDemo){
       act('floorShop','cat');act('floorStation','tree')
     }else if(sim.deckDemo){
       act('floorShop','garden');act('floorFilter','deck')
     }else if(location.search==='?decorate'){
       sim.book.credits=180;
       sim.book.decor=FloorShop.fresh();
       render();act('floorShop','garden');act('floorPick','garden/6')
     }
   }
 }
 function floor(k){
   if(!Object.hasOwn(floors,k))return;
   if(!owns(k)){act('floorShop',k);return}
   if(room===k)return;
   room=k;clearFx();shutter=1;sign();controls();
   if(panel==='breakHub')renderPanel(true)
 }
 function reveal(k){
   if(mode==='work')action('duplexView','both');
   floor(k);controls()
 }
 function play(k){
   if(k.startsWith('guest')){
     const id=spots[k]?.dataset.person;
     if(id&&AfterHours.resting(room).some(t=>t.guests.some(p=>p.id===id)))act('breakHub',id);
     return
   }
   if(k==='feed'&&!model.book.leisure.garden){act('floorShop','pond');return}
   if(catKeys.includes(k)){
     if(!model.book.leisure.cat){act('floorShop','cat');return}
     const id=spots[k].dataset.cat;
     if(room==='garden'&&id&&CompanionCats.groups(model.book).roof.includes(id))fx.pats[id]=.001;
     return
   }
   if(k==='water'&&room==='garden'&&Furniture.layout(model.book,room)[1]){fx.water=.001;return}
   if(['play','feed'].includes(k))fx[k]=.001
 }
 function cheer(key){
   const p=people.find(p=>p.key===key&&p.state==='working');
   if(!p||panel!=='person'||selected!==key)return;
   const label=Array.from(el('overlay').children).find(b=>b.dataset.key===key&&!b.hidden);
   if(!label)return toast(p.name+' 收到了鼓励！');
   const box=el('workViewport'),r=box.getBoundingClientRect(),a=label.getBoundingClientRect();
   const mark=document.createElement('span');
   box.querySelector('.cheerMark')?.remove();
   mark.className='cheerMark';mark.textContent='♥  '+p.name+' 加油！';
   mark.style.left=Math.min(r.width-64,Math.max(64,a.x+a.width/2-r.x))+'px';
   mark.style.top=Math.min(r.height-4,Math.max(58,a.top-r.y-5))+'px';
   box.append(mark);
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
     mark.animate([{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 -5px',offset:.18},{opacity:1,translate:'0 -12px',offset:.72},{opacity:0,translate:'0 -20px'}],1650);
   setTimeout(()=>mark.remove(),1650)
 }
 const mapActions=new Set(['original','lounge','loungeDemo','catJournal','relax','hobbies','hobby','koiAlbum','fish','catMoment','meetings','shared','fit','locate','leaders','manager','stroll','discussion','conference','discussionDemo','expand','zoneDemo','deskDemo','cabinet','cabinetDemo','viewPhoto','photoDemo','social','socialRoom','socialDemo','briefDemo','quote']);
 function action(name,k){
   menu.open=false;
   if(mapActions.has(name))full();
   if(mode==='rest'&&['person','delivery','focus','letter','sample','plus','minus'].includes(name))switchView('both');
   if(!name.startsWith('duplex'))return false;
   if(name==='duplexShift'){finishShift(k);return true}
   if(name==='duplexDetails'){
     if(room==='cat')act('catJournal');
     else if(active())act('breakHub');
     else act('social')
     return true
   }
   if(name==='duplexCheer'){cheer(k);return true}
   if(name==='duplexFloor'){floor(k);return true}
   if(name==='duplexPlay'){play(k);return true}
   if(name==='duplexStaff'){
     roster();
     if(!active()||model.issue)return true;
     if(k==='claim'&&deliveries.length){
       act(sim?.duplexDemo?'archive':'delivery',deliveries[0].key);return true
     }
     if(k==='groups'){act('breakHub');return true}
     if(k==='up'&&AfterHours.free&&!AfterHours.trip)AfterHours.start(AfterHours.free.id,null,null,true);
     else if(k==='down'&&AfterHours.down()){
       if(panel==='breakHub'){panel='';renderPanel()}
       controls()
     }else if(k==='follow')act('breakFollow');
     return true
   }
   SocialLife.action('close','');StudioGallery.action('close','');
   const wasCloseUp=loungeOpen||panel==='leaders'||panel==='manager';
   const inspecting=name==='duplexView'&&k!=='rest'&&panel==='person';
   panel='';loungeOpen=false;renderPanel();
   if(wasCloseUp)scene.zoom('original');
   if(name==='duplexWorld'){demo(true,false,false,false,false,false,true);return true}
   if(name==='duplexPassing'||name==='duplexStroll'){
     demo(true,false,false,false,name==='duplexPassing',name==='duplexStroll');return true
   }
   if(name==='duplexDemo'||name==='duplexLife'||name==='duplexDeck'||name==='duplexRooms'||name==='duplexFree')demo(name!=='duplexDemo',name==='duplexDeck',name==='duplexRooms',name==='duplexFree');
   else if(name==='duplexReturn'){
     switchView('both');
     if(owns(k))floor(k);
     renderTutorial()
   }
   else if(name==='duplexView'&&['both','rest','work'].includes(k)){
     const enter=k==='work'&&mode!=='work';
     switchView(k);
     if(enter)scene.duplexWork();
     if(inspecting)act('person',selected);
     renderTutorial()
   }
   return true
 }
 return {sync,roster,action,frame,full,reveal,play,reply,nextShift,
   sample:id=>shifts.find(p=>p.id===id)?.step||'本轮工作已完成',
   get split(){return mode==='both'},get mode(){return mode},get room(){return room},get guestId(){return AfterHours.trip?.guests[0]?.id},get guests(){return AfterHours.trips.flatMap(t=>t.guests)}}
})();
