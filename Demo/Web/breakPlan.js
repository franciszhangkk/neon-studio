'use strict';

// One clock per building. Archived employees and enrolled, fixed story residents may ride.
// Every trip reserves one activity area and its guests until return or immediate recall.
// The scheduler holds no references to live tasks and never writes the book.
const deckRules=typeof module==='object'?require('./roofDeck'):RoofDeck;
const roomRules=typeof module==='object'?require('./roomPlan'):RoomPlan;
const freeRules=typeof module==='object'?require('./freePlan'):FreePlan;
const roadVisits=typeof module==='object'?require('./walkSocial'):WalkSocial;
class BreakPlan {
 static storyRoster(book){
   return book?.story?.enrolled===true?[
     {id:'story:che',name:'小澈',source:'codex',style:0,hobby:'cat',state:'idle',story:true},
     {id:'story:man',name:'小满',source:'cindy',style:1,hobby:'ramen',state:'idle',story:true}
   ]:[]
 }
 constructor(random=Math.random){
   this.random=random;
   this.deck=this.desiredDeck=deckRules.original;
   this.interiors={...roomRules.defaults};this.requested={...this.interiors};
   this.plans={};this.wanted={};
   this.catClock=4;this.catMask=0;
   this.road=new roadVisits();this.roofRest=0;this.roofRestByCat=new Map();
   this.clock=0;this.nextOuting=8;
   this.trips=[];this.queue=[];this.idle=new Map();
   this.receipts=new Map();this.visits=new Map();this.cooldown=new Map();
   this.encounters=new Map();this.nextMeeting=new Map();this.lastMeeting=new Map();
   this.moments=new Map();this.nextMoment=new Map();
   this.nextGroup=1;this.auto=true;this.night=false;this.storyEnrolled=false;this.storyHeld=false
 }
 get trip(){return this.trips.at(-1)||null}
 get car(){return this.trips.find(t=>t.phase!=='rest')}
 at(room){return this.trips.find(t=>t.room===room)}
 passenger(id){return this.trips.find(t=>t.guests.some(p=>p.id===id))}
 free(id){return this.idle.has(id)&&!this.passenger(id)}
 // Reserve a physical activity area, including during the elevator ride.
 // A reservation is held by the trip, never by the currently selected floor.
 groups(room){return this.trips.filter(t=>t.room===room)}
 zones(room){
   if(!this.rooms.has(room))return [];
   if(room!=='garden')return ['main','window'];
   const spots=['bench','patio'];
   if(this.fish||this.levels.garden||this.scope)spots.unshift('pond');
   return spots
 }
 vacant(room,except,parties=this.trips){
   return this.zones(room).filter(z=>!parties.some(t=>t!==except&&t.room===room&&t.zone===z))
 }
 available(room){return this.vacant(room).length>0}
 placement(t){
   const open=this.vacant(t.room,t);
   if(open.includes(t.zone))return t.zone;
   if(t.room==='garden'){
     if(t.activity==='feed'&&open.includes('pond'))return 'pond';
     if(this.grill&&open.includes('patio')&&
         (this.at('garden')||!open.includes('pond')))return 'patio';
     if(!this.fish&&!this.levels.garden&&open.includes('bench'))return 'bench'
   }
   return open[0]
 }
 range(min,max){return min+Math.floor(this.random()*(max-min+1))}
 sync(book,idle,blockedIDs=[]){
   const blocked=new Set(blockedIDs),archived=new Set(),fresh=new Set();
   this.storyEnrolled=book.story?.enrolled===true;
   const auto=book.decor?.auto!==false;
   if(auto&&!this.auto)this.nextOuting=this.clock+8;
   this.auto=auto;
   this.bonds=book.social?.bonds||[];
   this.rooms=new Set(['garden']);
   const owned=book.social?.rooms||[];
   for(const k of ['cafe','games','spa'])if(owned.includes(k))this.rooms.add(k);
   if(book.leisure?.cat)this.rooms.add('cat');
   this.fish=!!book.leisure?.garden;this.terrace=owned.includes('roof');
   // Only the actual installed planter, sofa, pastry case or arcade enables its activity.
   this.levels={...book.decor?.levels};
   for(const [room,items] of Object.entries(book.decor?.layout||{})){
     const fixture=room==='games'?2:1;
     this.levels[room]=items[fixture]?fixture:0
   }
   this.scope=!!book.leisure?.scope;this.grill=!!book.leisure?.grill;
   for(const room in this.interiors)this.requested[room]=roomRules.order(book,room);
   const cat=book.decor?.layout?.cat;
   this.catMask=cat?(cat[1]?1:0)|(cat[2]?2:0):(1<<(book.decor?.levels?.cat||0))-1;
   this.desiredDeck=deckRules.order(book);
   for(const room of ['garden',...Object.keys(this.interiors)]){
     const pieces=book.decor?.layout?.[room]||{};
     if(!book.decor?.layout?.[room])for(let i=1;i<=Math.min(3,book.decor?.levels?.[room]||0);i++)pieces[i]=1;
     const data=freeRules.read(book,room,pieces);
     const version=JSON.stringify([data.order,freeRules.key(data.positions),freeRules.key(pieces),
       room==='garden'&&[this.fish,this.grill,this.scope,this.terrace]]);
     if(this.wanted[room]?.version===version)continue;
     const plan=freeRules.build(data);
     plan.version=version;plan.order=data.order;
     this.wanted[room]=plan;
     if(!this.plans[room])this.plans[room]=plan
   }
   if(!this.wanted.garden.flower)this.levels.garden=0;
   this.arrange(0,false);

   for(const p of book.parcels||[]){
     const key=p.key||p.id+'/'+p.turn;
     if(p.read){
       archived.add(p.id);
       if(this.receipts.get(key)===false)fresh.add(p.id);
       this.receipts.set(key,true)
     }else{
       blocked.add(p.id);
       if(!this.receipts.has(key))this.receipts.set(key,false)
     }
   }
   this.idle.clear();
   for(const p of idle){
     if(typeof p.id!=='string'||!p.id.trim()||(!archived.has(p.id)&&!this.isStoryActor(p.id))||blocked.has(p.id))continue;
     if(p.manager||p.parent||p.guest||p.unread||p.state&&!['done','idle'].includes(p.state))continue;
     this.idle.set(p.id,p)
   }
   this.trips=this.trips.filter(t=>{
     const remaining=t.guests.map(p=>this.idle.get(p.id)).filter(Boolean);
     if(!remaining.length||!this.rooms.has(t.room)){this.interrupt(t);return false}
     const changed=remaining.length!==t.guests.length;
     t.guests=remaining;
     if(changed||t.activity==='feed'&&!this.fish||t.activity==='roof'&&!this.terrace||
        !this.choices(t).some(a=>a.join()===t.actions.join())){
       t.activity=this.activity(t.room,remaining);
       if(!this.resetScene(t))return false
     }
     this.relationship(t);
     return true
   });
   for(const [room,e] of this.encounters){
     if(e.kind==='skewers'&&!this.grill||e.kind==='fish'&&!this.fish)this.endMeeting(room)
   }
   // A missing sprite may just be walking out of the office. Do not mistake
   // an active task, an approval or an unread follow-up for a departure.
   for(const id of fresh)if(!this.queue.includes(id))this.queue.push(id);
   this.queue=this.queue.filter(id=>this.auto&&archived.has(id)&&!blocked.has(id)&&!this.passenger(id));
   return this.trip
 }
 isStoryActor(id){return this.storyEnrolled&&(id==='story:che'||id==='story:man')}
 isStoryParty(t){return !!t?.guests?.length&&t.guests.every(p=>this.isStoryActor(p.id))}
 holdStory(value){
   const held=!!value;
   if(this.storyHeld&&!held)for(const t of this.trips){
     if(this.isStoryParty(t)&&t.phase==='rest'){t.duration=t.elapsed+this.duration(t);t.leaving=false}
   }
   this.storyHeld=held;
   return held
 }
 // Chapters use their own two residents. A full room never evicts an ordinary party.
 // Entering directly avoids waiting for the shared lift, while retaining real seats.
 placeStoryPair(room,action=''){
   const guests=['story:che','story:man'].map(id=>this.idle.get(id));
   if(!this.storyEnrolled||guests.some(p=>!p)||!this.rooms.has(room))return null;
   const previous=this.passenger(guests[0].id);
   if(previous&&previous===this.passenger(guests[1].id)&&previous.room===room&&
      previous.phase==='rest'&&!previous.leaving&&(!action||previous.actions[0]===action))return previous;
   const others=this.trips.filter(t=>t.guests.some(p=>!this.isStoryActor(p.id)));
   const zones=this.vacant(room,null,others);
   let chosen;
   for(const zone of zones){
     const probe={room,zone,guests,activity:this.activity(room,guests)};
     chosen=this.options(probe,others).find(o=>zones.includes(o.zone)&&(!action||o.actions[0]===action));
     if(chosen)break
   }
   if(!chosen)return null;
   // Detach only the residents if a manual outing previously paired one with an employee.
   const kept=[];
   for(const t of this.trips){
     if(!t.guests.some(p=>this.isStoryActor(p.id))){kept.push(t);continue}
     this.interrupt(t);
     t.guests=t.guests.filter(p=>!this.isStoryActor(p.id));
     if(t.guests.length){this.relationship(t);kept.push(t)}
   }
   this.trips=kept;
   for(const t of kept)if(t.actions.length!==t.guests.length){
     t.activity=this.activity(t.room,t.guests);this.resetScene(t)
   }
   const t={id:this.nextGroup++,guests,room,activity:this.activity(room,guests),reason:'story',auto:false,
     phase:'rest',elapsed:1,u:0,zone:chosen.zone,actions:chosen.actions,since:0,played:false,previous:null,transition:1.25};
   this.relationship(t);t.duration=this.duration(t);
   this.trips.push(t);this.queue=this.queue.filter(id=>!this.isStoryActor(id));
   return t
 }
 points(a,b){
   const x='employee:'+a,y='employee:'+b;
   return this.bonds.find(v=>v.a===x&&v.b===y||v.a===y&&v.b===x)?.points||0
 }
 relationship(t){
   const [a,b]=t.guests;
   t.points=b?this.points(a.id,b.id):0;
   t.friends=t.points>=3
 }
 ready(id){return this.free(id)&&(this.cooldown.get(id)||0)<=this.clock}
 friend(id,automatic=false){
   if(!this.free(id))return null;
   let best=null,score=2;
   const who='employee:'+id;
   for(const edge of this.bonds){
     if(edge.points<=score)continue;
     const other=edge.a===who?edge.b:edge.b===who?edge.a:'';
     if(!other.startsWith('employee:'))continue;
     const p=this.idle.get(other.slice(9));
     if(!p||id===p.id||!this.free(p.id))continue;
     if(automatic&&!this.ready(p.id)&&!this.queue.includes(p.id))continue;
     best=p;score=edge.points
   }
   return best
 }
 catPreference(id){
   const person=this.idle.get(id);
   if(!person)return 0;
   const key='employee:'+id;
   const played=this.bonds.some(e=>(e.a===key||e.b===key)&&e.today?.includes('cat'));
   return (person.hobby==='cat'?2:0)+Number(played)
 }
 activity(room,guests){
   const likes=h=>guests.some(p=>p.hobby===h);
   if(room==='garden'){
     if(this.fish&&(!this.terrace||likes('feed')))return 'feed';
     if(this.terrace)return 'roof';
     return guests.length===2?'chat':'rest'
   }
   if(room==='games'&&likes('arcade'))return 'arcade';
   if(room==='cafe'&&likes('ramen'))return 'ramen';
   return room
 }
 destination(guests){
   const count=this.visits.get(guests[0].id)||0;
   const match={cat:'cat',feed:'garden',arcade:'games',ramen:'cafe'};
   const likes=guests.map(p=>match[p.hobby]);
   const favorite=likes.find(k=>this.vacant(k).includes(k==='garden'?'pond':'main')&&(k!=='garden'||this.fish))
     ||likes.find(k=>this.available(k)&&(k!=='garden'||this.fish));
   const scenic=[];
   if(this.available('spa'))scenic.push({room:'spa',activity:'spa'});
   if(this.available('garden')&&this.terrace)scenic.push({room:'garden',activity:'roof'});
   if(favorite){
     if(scenic.length&&count%3===2)return scenic[Math.floor(count/3)%scenic.length];
     return {room:favorite,activity:this.activity(favorite,guests)}
   }
   const open=['garden','cat','cafe','games','spa'].filter(k=>this.available(k));
   if(!open.length)return null;
   const quiet=open.filter(k=>!this.at(k));
   const candidates=quiet.length?quiet:open;
   const room=candidates[count%candidates.length];
   return {room,activity:this.activity(room,guests)}
 }
 suggest(id){
   const p=this.idle.get(id);
   return p&&this.free(id)?this.destination([p]):null
 }
 // Each row describes both participants in one reserved activity area.
 options(t,parties=this.trips){
   const duo=t.guests.length===2,room=t.room,level=this.levels[room]||0;
   const result=[];
   const add=(zone,a,b=a)=>result.push({zone,actions:duo?[a,b]:[a]});
   if(room==='garden'){
     for(const zone of this.vacant(room,t,parties)){
       if(zone==='pond'){
         const side=level?'water':'look';
         if(this.fish){
           if(duo&&t.guests[1].hobby==='feed'&&t.guests[0].hobby!=='feed')add(zone,side,'feed');
           else add(zone,'feed',side);
           add(zone,'watch',side)
         }
         if(level){
           if(!result.some(o=>o.actions[0]==='water'))add(zone,'water',this.fish?'feed':'admire');
           add(zone,'flowers',this.fish?'feed':'admire')
         }
         if(this.scope&&this.night)add(zone,'scope','look');
         if(!this.fish&&!level)add(zone,'admire','look')
       }else if(zone==='bench'){
         add(zone,duo?'chat':this.terrace?'roof':'rest');
         add(zone,'tea')
       }else if(this.grill&&duo){
         add(zone,'grill','picnic');add(zone,'taste','picnic')
       }else{
         if(this.grill)add(zone,'roast');
         add(zone,'breeze')
       }
     }
   }else if(t.zone==='window'){
     switch(room){
       case 'cat':
         add('window','observe');
         if(level){add('window','read','observe');add('window','nap','observe')}
         break;
       case 'cafe':
         add('window','cafe');if(level)add('window','cake','cafe');
         break;
       case 'games':add('window','handheld');add('window','score','handheld');break;
       case 'spa':add('window','soak');add('window','onsenTea');break
     }
   }else{
     switch(room){
       case 'cat':
         add('main','cat','yarn');
         if(level){
           add('main','read','yarn');
           if(duo)add('main','yarn','read');
           add('main','nap','yarn')
         }
         break;
       case 'cafe':
         if(t.activity==='ramen')add('main','ramen','cafe');
         add('main','brew','cafe');add('main','cafe');
         if(duo)add('main','serve','cafe');
         break;
       case 'games':
         add('main','games');
         if(level>=2)add('main','arcade');
         break;
       case 'spa':add('main','spa');break
     }
   }
   return result
 }
 // Finish a handoff or a photograph using its original geometry. Repeated
 // feeds only update the requested order, never restart a walk or a reward.
 arrange(dt,reduced,stops=new Map()){
   for(const t of this.trips){
     if(!t.relocation)continue;
     const stop=stops.get(t.room);
     t.relocation.age+=dt-(stop&&(stop.a.owner===t||stop.b.owner===t)?stop.amount:0);
     if(reduced||t.relocation.age>=t.relocation.duration)delete t.relocation
   }
   const catStop=stops.get('cat');
   const catStep=dt-(catStop?.b.id==='pet:orange'?catStop.amount:0);
   const roofStop=stops.get('garden');
   if(roofStop?.kind==='pet'){
     this.roofRest+=roofStop.amount;
     const key=roofStop.b.id;
     this.roofRestByCat.set(key,(this.roofRestByCat.get(key)||0)+roofStop.amount)
   }
   this.catClock+=catStep;
   if(this.catMove){
     const move=this.catMove;
     move.tuxAge+=dt-(catStop?.b.id==='pet:tux'?catStop.amount:0);
     move.age+=catStep;
     if(reduced||Math.min(move.age,move.tuxAge)>=move.duration)this.catMove=null
   }
   for(const [room,plan] of Object.entries(this.wanted)){
     const roof=room==='garden',old=this.plans[room];
     const before=roof?this.deck:this.interiors[room],next=plan.order;
     if(old===plan&&before===next)continue;
     if(this.road.get(room)||this.meeting(room)||this.moment(room)||room==='cat'&&this.catMove)continue;
     const parties=this.groups(room).filter(t=>t.phase==='rest');
     if(parties.some(t=>t.relocation||!reduced&&(t.elapsed<.96||t.previous&&t.since<t.transition)))continue;
     const moved=id=>old[id]!==plan[id]||(old.dy[id]||0)!==(plan.dy[id]||0)||old.turns[id]!==plan.turns[id];
     if(!reduced)for(const t of parties){
       const changed=t.actions.some((action,i)=>{
         if(!roof)return moved(roomRules.target(room,t.zone,action));
         return !freeRules.same(deckRules.seat(old,t.actions,i,1),deckRules.seat(plan,t.actions,i,1))
       });
       if(changed){delete t.walkLead;t.relocation={before,layout:old,age:0,duration:2.6}}
     }
     if(room==='cat'&&this.loaded&&next.some(moved)){
       const pose=roomRules.catPose(old,this.catMask,this.catClock);
       this.catClock=moved('tree')&&this.catMask&2?8:moved('sofa')&&this.catMask&1?16:0;
       if(!reduced)this.catMove={start:[pose.x,pose.y-48*pose.hop],ground:pose.foot,before,layout:old,age:0,tuxAge:0,duration:2.6};
       else this.catClock+=3
     }
     this.plans[room]=plan;
     if(roof)this.deck=next;else this.interiors[room]=next
   }
   this.loaded=true
 }
 choices(t){return this.options(t).map(o=>o.actions)}
 resetScene(t){
   delete t.relocation;
   this.interrupt(t);
   t.zone=this.placement(t);
   if(!t.zone)return false;
   const options=this.options(t);
   t.scene=options.findIndex(o=>o.zone===t.zone);
   t.since=0;t.played=false;t.previous=null;t.transition=1.25;t.actions=options[t.scene].actions;
   return true
 }
 change(t,action){
   if(t?.phase!=='rest'||t.leaving||t.relocation||!this.trips.includes(t))return false;
   const options=this.options(t);
   // Avoid swapping seats with another group. A party on its own can roam.
   const pool=!action&&this.groups(t.room).length>1?options.filter(o=>o.zone===t.zone):options;
   const index=pool.findIndex(o=>o.actions[0]===t.actions[0]);
   const next=action?pool.find(o=>o.actions[0]===action):pool[(index+1)%pool.length];
   if(!next)return false;
   this.interrupt(t);
   t.previousZone=t.zone;t.previous=t.actions;t.actions=next.actions;t.zone=next.zone;
   const swap=t.room==='cat'&&t.zone==='main'&&t.actions.indexOf('yarn')!==t.previous.indexOf('yarn')&&
     [t.actions,t.previous].every(v=>v.includes('yarn')&&(v.includes('read')||v.includes('nap')));
   t.transition=swap?3.2:1.25;
   t.scene=options.indexOf(next);t.since=0;t.played=false;
   return true
 }
 duration(t){
   if(t.friends)return this.range(120,240);
   return this.range(90,180)
 }
 depart(guests,room,reason){
   if(this.car||room!=null&&!this.available(room))return false;
   const stop=room?{room,activity:this.activity(room,guests)}:this.destination(guests);
   if(!stop)return false;
   this.queue=this.queue.filter(id=>!guests.some(p=>p.id===id));
   const t={id:this.nextGroup++,guests,...stop,auto:reason!=='manual',reason,phase:'up',elapsed:0,duration:2.1,u:0};
   this.relationship(t);this.resetScene(t);this.trips.push(t);
   return true
 }
 invite(id,room,secondId){
   if(!this.free(id))return false;
   const guests=[this.idle.get(id)];
   if(secondId!=null){
     if(secondId===id||!this.free(secondId))return false;
     guests.push(this.idle.get(secondId))
   }
   return this.depart(guests,room,'manual')
 }
 join(id,t=this.trip){
   if(!t||!this.trips.includes(t)||t.phase==='down'||t.leaving||t.guests.length!==1||!this.free(id))return false;
   this.queue=this.queue.filter(k=>k!==id);
   t.guests.push(this.idle.get(id));
   t.activity=this.activity(t.room,t.guests);
   this.relationship(t);this.resetScene(t);
   if(t.phase==='rest')t.duration=Math.max(t.duration,t.elapsed+this.duration(t));
   return true
 }
 move(room,t=this.trip){
   if(t?.phase!=='rest'||t.leaving||!this.trips.includes(t)||t.room===room||!this.available(room))return false;
   this.interrupt(t);
   t.room=room;t.zone=null;t.activity=this.activity(room,t.guests);
   this.resetScene(t);
   return true
 }
 down(t=this.trip){
   if(!t||!this.trips.includes(t)||t.phase==='down')return false;
   this.interrupt(t);
   if(this.car&&this.car!==t){t.leaving=true;return true}
   t.u=t.phase==='up'?1-t.u:0;
   t.phase='down';t.duration=2.1;t.elapsed=t.u*t.duration;
   return true
 }
 // Encounters borrow the actors, never the seats. Retain IDs so a roster
 // refresh may replace employee records without interrupting a visit.
 meeting(room){return this.encounters.get(room)}
 involved(t){
   const e=this.meeting(t.room);
   return e&&(e.from===t.id||e.to===t.id)
 }
 // A completed activity earns at most one point per pair, category and
 // local day. The book owns that check. A friendship animation earns none.
 category(t){
   if(t.room!=='garden')return t.room;
   if(t.actions.some(k=>k==='feed'||k==='watch'))return 'feed';
   if(t.actions.some(k=>['grill','picnic','roast','taste'].includes(k)))return 'meal';
   return t.actions.includes('roof')?'roof':'chat'
 }
 moment(room){return this.moments.get(room)}
 performing(t){
   const m=this.moment(t.room);
   return m&&(m.from===t.id||m.to===t.id)
 }
 canPerform(a,b,kind){
   const required=kind==='plane'?3:kind==='photo'?5:0;
   if(!required||a===b||this.points(a,b)<required)return false;
   const from=this.passenger(a),to=this.passenger(b);
   const duration=kind==='plane'?3.6:4.8;
   if(!from||!to||from.room!==to.room||this.road.get(from.room)||this.meeting(from.room)||this.moment(from.room))return false;
   if([from,to].some(t=>t.phase!=='rest'||t.leaving||t.elapsed<1||t.duration-t.elapsed<duration||
     t.relocation||t.actions.includes('nap')||t.previous&&t.since<t.transition))return false;
   return duration
 }
 startMoment(a,b,kind,unlocked=false,manual=false){
   const duration=this.canPerform(a,b,kind);
   if(!duration)return false;
   const from=this.passenger(a),to=this.passenger(b);
   from.performed=to.performed=true;
   this.nextMoment.set(from.room,this.clock+45);
   this.moments.set(from.room,{room:from.room,from:from.id,to:to.id,host:a,guest:b,kind,age:0,duration,unlocked,manual});
   return true
 }
 invitations(room){
   if(this.road.get(room)||this.meeting(room)||this.moment(room))return [];
   const parties=this.groups(room).filter(t=>t.phase==='rest'&&!t.leaving&&!t.relocation&&t.elapsed>=1&&
     (!t.previous||t.since>=t.transition));
   if(parties.length<2)return [];
   const at=zone=>parties.find(t=>t.zone===zone);
   const choices=[];
   function offer(kind,from,to,duration,lead=0,other=0){
     if(!from||!to||[from,to].some(t=>t.duration-t.elapsed<duration+1))return;
     choices.push({kind,room,duration,from:from.id,to:to.id,host:from.guests[lead].id,
       guest:to.guests.at(other).id,guests:to.guests.map(p=>p.id),target:to.zone})
   }
   if(room==='garden'){
     const grill=at('patio'),bench=at('bench'),pond=at('pond');
     if(this.grill&&grill?.actions.some(a=>['grill','roast','taste'].includes(a)))
       offer('skewers',grill,bench,10.5,0,this.plans.garden.grill.x<this.plans.garden.bench.x?0:-1);
     const feeder=pond?.actions.findIndex(a=>a==='feed'||a==='watch')??-1;
     if(this.fish&&feeder>=0)offer('fish',pond,bench||grill,9,feeder,bench?-1:0);
     if(!choices.length&&bench)offer('hello',bench,grill||pond,5.5,bench.guests.length-1)
   }else{
     const main=at('main'),side=at('window');
     if(main&&side&&!main.actions.includes('nap')&&!side.actions.includes('nap')){
       const kind={cat:'yarn',cafe:'coffee',games:'match',spa:'toast'}[room];
       const plan=this.plans[room];
       const lead=kind==='coffee'&&main.actions[0]==='brew'?0:main.guests.length-1;
       const host=roomRules.seat(plan,room,main.zone,main.actions,lead);
       const recipient=roomRules.seat(plan,room,side.zone,side.actions,0);
       offer(kind,main,side,kind==='coffee'?7.5:6,lead,host[0]<recipient[0]?0:-1)
     }
   }
   return choices
 }
 startMeeting(room,kind){
   const option=this.invitations(room).find(e=>e.kind===kind);
   if(!option)return false;
   this.encounters.set(room,{...option,age:0});
   this.lastMeeting.set(room,kind);
   return true
 }
 endMeeting(room){
   const e=this.meeting(room);
   if(!e)return;
   this.encounters.delete(room);
   // The furnished rehearsal brings its two rooftop stories close together.
   const opening=this.showcase&&room==='garden';
   if(opening)this.showcase=false;
   const gap=opening&&e.kind==='skewers'&&e.age>=e.duration?2.5:18+(e.from*7+e.to*3)%13;
   this.nextMeeting.set(room,this.clock+gap)
 }
 interrupt(t){
   this.road.interrupt(t);delete t.walkLead;
   if(this.involved(t))this.endMeeting(t.room);
   if(this.performing(t))this.moments.delete(t.room)
 }
 meet(dt){
   for(const [room,m] of this.moments){
     const shutter=m.kind==='photo'&&m.age<.7;
     m.age+=dt;
     // Capture once at the flash, even if this floor isn't on screen.
     if(shutter&&m.age>=.7)this.onPhoto?.(m);
     if(m.age>=m.duration)this.moments.delete(room)
   }
   for(const [room,e] of this.encounters){
     e.age+=dt;
     if(e.age<e.duration)continue;
     this.endMeeting(room);
     // At the bench both guests eat or walk over. On the patio and
     // indoors the other member stays put and does not earn a point.
     const guests=e.target==='bench'&&['skewers','fish'].includes(e.kind)?
       [e.guest,...e.guests.filter(id=>id!==e.guest)]:[e.guest];
     const category={skewers:'meal',fish:'feed',yarn:'cat',coffee:'cafe',match:'games',toast:'spa',hello:'chat'}[e.kind];
     for(const guest of guests)this.onPlay?.(e.host,guest,category,room)
   }
   if(this.pauseAmbient||!this.trips.length)return;
   // Finish an ongoing interaction, then apply the saved layout before a
   // new invitation can take the same floor for another round.
   const changing=room=>this.plans[room]!==this.wanted[room];
   // Old friends can play their signature once per outing, including
   // days on which they already earned every available heart.
   if(this.auto)for(const t of this.trips){
     if(this.storyHeld&&this.isStoryParty(t)||changing(t.room)||!t.friends||t.performed||t.phase!=='rest'||t.elapsed<40||t.since<5||t.since>=11||
       this.clock<(this.nextMoment.get(t.room)||0))continue;
     const [g0,g1]=t.guests,sameLook=g0&&g1&&g0.source===g1.source&&g0.style===g1.style;
     this.startMoment(g0.id,g1.id,t.points===5&&!sameLook?'photo':'plane')
   }
   if(this.trips.length<2)return;
   for(const room of this.rooms){
     if(changing(room)||this.meeting(room)||this.clock<(this.nextMeeting.get(room)||0))continue;
     const options=this.invitations(room).filter(e=>{
       const a=this.passenger(e.host),b=this.passenger(e.guest);
       return !(this.storyHeld&&(this.isStoryParty(a)||this.isStoryParty(b)))&&a.since>=3.5&&b.since>=3.5
     });
     if(!options.length)continue;
     const last=this.lastMeeting.get(room);
     const pick=options.find(v=>v.kind!==last)||options[0];
     this.startMeeting(room,pick.kind)
   }
 }
 dispatch(){
   if(this.car)return;
   const leaving=this.trips.find(t=>t.leaving);
   if(leaving){this.down(leaving);return}
   if(!this.auto)return;
   const id=this.queue.find(id=>this.free(id));
   if(id){
     const buddy=this.friend(id,true);
     if(!this.depart([this.idle.get(id),buddy].filter(Boolean),null,'delivery')){
       // A full building yields its oldest ambient group to fresh work.
       const replace=this.trips.find(t=>t.reason==='idle'&&t.elapsed>=15);
       if(replace)this.down(replace)
     }
     return
   }
   if(this.clock<this.nextOuting||this.pauseAmbient||this.queue.length)return;
   this.nextOuting=this.clock+this.range(30,60);
   if(![...this.rooms].some(k=>this.available(k)))return;
   const pool=[...this.idle.values()].filter(p=>this.ready(p.id)&&!(this.storyHeld&&this.isStoryActor(p.id)));
   if(!pool.length)return;
   // Prefer the least travelled staff; break ties in delivery order.
   const p=pool.reduce((a,b)=>(this.visits.get(b.id)||0)<(this.visits.get(a.id)||0)?b:a);
   const friend=this.friend(p.id,true);
   this.depart([p,friend].filter(Boolean),null,'idle')
 }
 tick(dt,reduced=false){
   if(!Number.isFinite(dt)||dt<0)return this.trip;
   // Split at elevator boundaries so no group gains time on another floor.
   do {
     this.dispatch();
     const car=this.car;
     const step=Math.min(dt,car?reduced?0:Math.max(0,car.duration-car.elapsed):1);
     this.clock+=step;dt-=step;
     const stops=this.road.advance(step,reduced,e=>[e.a,e.b].every(p=>{
       const t=p.owner;
       return !t||this.passenger(p.who)===t&&t.actions===p.token&&t.phase==='rest'&&!t.leaving
     }));
     for(const t of this.trips){
       // A shared activity has one arrival deadline. Let the unoccupied
       // companion walk ahead while the other stops to pet a cat.
       const stop=stops.get(t.room);
       const held=stop&&(stop.a.owner===t||stop.b.owner===t)?stop.amount:0;
       if(held)for(const p of t.guests){
         if(p.id===stop.a.who||p.id===stop.b.who)continue;
         t.walkLead??=new Map();
         t.walkLead.set(p.id,(t.walkLead.get(p.id)||0)+held)
       }
       t.elapsed+=step-(t.elapsed<.96?held:0);t.u=Math.min(1,t.elapsed/t.duration);
       if(t.phase==='rest'){
         if(!t.relocation&&!this.involved(t)&&!this.performing(t)){
           t.since+=step-held;
           if(!this.pauseAmbient&&!t.leaving&&!t.played&&t.since>=12&&t.guests.length===2&&!t.actions.includes('nap')){
             t.played=true;
             this.onPlay?.(t.guests[0].id,t.guests[1].id,this.category(t),t.room)
           }
         }
         const storyHold=this.storyHeld&&this.isStoryParty(t);
         if(!storyHold&&t.since>=16||!this.night&&t.actions.includes('scope'))this.change(t);
         if(storyHold){t.duration=Math.max(t.duration,t.elapsed+30);t.leaving=false}
         else if(t.elapsed>=t.duration)t.leaving=true
       }
     }
     if(car&&(reduced||car.u>=1-1e-9)){
       if(car.phase==='up'){
         for(const p of car.guests)this.visits.set(p.id,(this.visits.get(p.id)||0)+1);
         car.phase='rest';car.duration=this.duration(car);car.elapsed=car.u=0;
         this.resetScene(car)
       }else{
         for(const p of car.guests)this.cooldown.set(p.id,this.clock+this.range(180,300));
         this.trips=this.trips.filter(t=>t!==car)
       }
     }
     this.meet(step);
     this.arrange(step,reduced,stops);
     this.dispatch()
   }while(dt>1e-9||reduced&&this.car);
   return this.trip
 }
}
if(typeof window==='object')window.BreakPlan=BreakPlan;
if(typeof module==='object')module.exports=BreakPlan;
