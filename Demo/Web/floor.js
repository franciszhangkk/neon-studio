'use strict';
const platforms={
 codex:{title:'Codex',color:'#7bcaff',role:'机械龙娘'},
 antigravity:{title:'Antigravity',color:'#62ffda',role:'悬浮猫耳主管'},
 cindy:{title:'Cindy',color:'#ff8889',role:'黑猫搭档'},
 deepseek:{title:'DeepSeek',color:'#a6adff',role:'大肥鱼娘'}
};
const designs=[
 {title:'量子工坊',accent:'#60e5ff'},
 {title:'霓虹片场',accent:'#ff90dd'},
 {title:'森光书房',accent:'#ffce72'},
 {title:'星港指挥室',accent:'#a9a2ff'},
 {title:'珊瑚工坊',accent:'#ff9676'}
];
const busy=p=>p.state==='working'||p.state==='waiting';
// The visiting Gemini colleague borrows the green uniform, not an
// Antigravity Desktop conversation, account or supervisor.
const gemini={...platforms.antigravity,title:'Gemini'};
const software=p=>p.guest==='gemini'?gemini:platforms[p.source]||platforms.codex;
const discussionSource=platform=>platform==='gemini'?'antigravity':platform;
const discussionGuests=d=>d.guests||[d.provider];
// A guest's short opinion travels in the same public message as the reasoning.
// Keep the original message intact for the transcript and any follow-up.
function guestViewpoint(raw){
 const first=raw.trim().split(/[\r\n\u2028\u2029]/,1)[0].replace(/\*\*/g,'');
 const header=first.match(/^观点[ \t]*[：:][ \t]*(.*)$/u);
 if(!header)return null; // Older replies can still use a labelled extract.
 const line=header[1].trim();
 // Never shorten a declared position to make it fit. Splitting the line
 // at punctuation could lose the very condition that qualifies the answer.
 if(!line||Array.from(line).length>24||!/[\p{L}\p{N}]/u.test(line)||
    /[。！？!?].|[，,、：:；;…]$|[\u0000-\u001f\u202a-\u202e\u2066-\u2069<>\[\]`@/\\]/u.test(line))return '';
 return line
}
// The local reader can close an inactive meeting after a guest has spoken.
// That guest's last suggestion is still an opinion, not the host's decision.
function meetingBrief(d){
 const clean=value=>typeof value==='string'?value.replace(/[\u202a-\u202e\u2066-\u2069]/g,'')
   .replace(/\s+/g,' ').trim():'';
 const topic=clean(d?.topic);
 if(!topic||!['asking','replied','closed','failed'].includes(d.state))return null;
 const messages=Array.isArray(d.messages)?d.messages:[],last=messages.at(-1);
 const host=d.host||'codex',speaker=last?.speaker||'';
 const kind=d.state==='failed'?'failed':d.state==='asking'?'question':
   d.state==='closed'&&speaker===host&&messages.length>=3?'conclusion':'opinion';
 const brief={topic,kind,speaker,excerpt:''};
 if(!last||!speaker||speaker==='system'||kind==='failed'||
    (kind==='question'&&speaker!==host)||(kind==='opinion'&&speaker===host))return brief;
 if(kind==='opinion'){
   const position=guestViewpoint(String(last.text||''));
   if(position!==null){
     if(position){brief.excerpt=position;brief.authored=true}
     return brief
   }
 }
 // Preserve negation and attribution. Do not turn code blocks, links,
 // private paths, or model metadata into a billboard in the room.
 const source=String(last.text||'').split('```')[0].replace(/!?(?:\[([^\]]*)\])\([^)]+\)/g,'$1')
   .replace(/^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.、]\s*)/gm,'').replace(/\*\*|__/g,'');
 const text=clean(source);
 if(!text||/(?:https?:\/\/|file:\/\/|~\/|\/Users\/|\/private\/|\S+@\S+|`)/i.test(text))return brief;
 const lines=text.match(/[^。！？!?]+[。！？!?]?/gu)||[];
 // Skip an isolated salutation or tag, never an arbitrary preceding clause.
 const first=lines.length>1&&/^(?:好的|好|会|是的|收到|明白)[。！!]$/.test(lines[0])?1:0;
 const line=(kind==='question'?lines.find(s=>/[？?]$/.test(s)):null)||lines[first]||text;
 const chars=Array.from(line.trim());
 brief.excerpt=chars.length>48?chars.slice(0,47).join('')+'…':chars.join('');
 return brief
}
const discussionGuestID=(d,platform)=>d.guestIDs?.[platform]||
  (platform===d.provider?d.guestID||'guest:'+d.id:'guest:'+d.id+':'+platform);
function invitedTo(lead,p){
 const d=lead.discussion;
 return d&&lead.source===discussionSource(d.host||'codex')&&p.source===discussionSource(p.guest)&&
   discussionGuests(d).includes(p.guest)&&p.id===discussionGuestID(d,p.guest)&&(!d.guests||p.turn===lead.turn)
}
const roomName=(model,id)=>model.names?.[id]||model.book.roomNames?.[id]||('工作室 '+id.slice(-4).toUpperCase());
const waitingLabel=p=>p.waitingKind==='approval'?'待审批':p.waitingKind==='input'?'等回答':'等确认';

// The ledger stores one receipt per turn, newest first. A conversation has a
// single on-screen alert, held back while its next turn is in progress.
function readyDeliveries(parcels,rows){
 const taken=new Set(rows.filter(busy).map(p=>p.parent||p.id));
 return parcels.filter(p=>{
   if(p.read||taken.has(p.id))return false;
   taken.add(p.id);return true
 })
}
function archiveGroup(parcels,key){
 const i=parcels.findIndex(p=>p.key===key);
 if(i<0||parcels[i].read)return [];
 return parcels.slice(i).filter(p=>p.id===parcels[i].id&&!p.read&&p.at<=parcels[i].at)
}

// Keep in-use slots stable. Reclaim outlying bays only when a floor shrinks.
function assignSlots(slots,ids,limit){
 const wanted=new Set(ids);
 for(const [id,n] of slots)if(!wanted.has(id)||n>=limit)slots.delete(id);
 const filled=new Set(slots.values());
 let n=0;
 for(const id of ids)if(!slots.has(id)){
   while(filled.has(n))n++;
   slots.set(id,n);filled.add(n)
 }
}
const residentZones=4;
const validDesks=n=>Number.isSafeInteger(n)&&n>=4&&n%4===0;
const deskCapacity=(book,id)=>validDesks(book.desks?.[id])?book.desks[id]:4;
function selectedDesks(book,id){
 const max=deskCapacity(book,id),choice=book.deskSelection?.[id];
 return validDesks(choice)&&choice<=max?choice:max
}

// Reserve a home for every active project (including those in meetings).
// Only occupied wings may overflow. Use recent projects to fill any gaps,
// keeping each project's wings contiguous and its paid limit untouched.
function planZones(book,required,receipts=[]){
 const zones=new Map(required);
 let space=residentZones;
 for(const count of zones.values())space-=count;
 for(const id of new Set([...(book.recent||[]),...required.keys(),...receipts])){
   if(space<=0)break;
   if(!id)continue;
   const used=zones.get(id)||0,add=Math.max(0,Math.min(space,selectedDesks(book,id)/4-used));
   if(add){zones.set(id,used+add);space-=add}
 }
 return zones
}
const meetingColumn=i=>i<2?i:2*i;
const sharedColumn=i=>i<2?i+2:2*i+1;
class FloorPlan {
 constructor(){
   this.slots=new Map();this.tables=new Map();this.seats=new Map();
   this.offices=new Map();this.shared=new Map()
 }
 // Store the office seat independently of its map column. Growing a studio
 // to the left can move an entire project without shuffling its employees.
 workstations(rooms){
   const extra=[];
   for(const id of this.offices.keys())if(!this.slots.has(id))this.offices.delete(id);
   for(const r of rooms){
     const assigned=this.offices.get(r.id)??new Map();
     const desks=r.capacity,staff=r.team.filter(p=>p.meetingIndex<0);
     const held=r.ready.filter(p=>p.meetingIndex<0&&!this.shared.has(p.id));
     const key=p=>p.id??p;
     // Returning staff keep their seat before new arrivals compete for it.
     // Live work takes priority over results awaiting review.
     // When a wing closes, leave everyone in surviving seats in place.
     const rank=p=>!assigned.has(key(p))?2:assigned.get(key(p))<desks?0:1;
     const priority=group=>group.sort((a,b)=>rank(a)-rank(b));
     const ranked=[...priority(staff),...priority(held)];
     const seated=ranked.slice(0,desks);
     assignSlots(assigned,seated.map(key),desks);
     this.offices.set(r.id,assigned);
     for(const p of seated){
       const seat=assigned.get(key(p));
       p.roomIndex=r.index+Math.floor(seat/4);p.deskSlot=seat%4;
     }
     r.seated=seated;
     r.shared=[...ranked.slice(desks),...r.ready.filter(p=>p.meetingIndex<0&&this.shared.has(p.id))];
     extra.push(...r.shared);
   }
   const limit=Math.max(8,Math.ceil(extra.length/4)*4);
   assignSlots(this.shared,extra.map(p=>p.id??p),limit);
   for(const p of extra){
     const n=this.shared.get(p.id??p);
     p.sharedIndex=sharedColumn(Math.floor(n/4));p.sharedSeat=n%4;
   }
   return extra
 }
 compose(model,people){
   const working=people.filter(busy);
   const ready=people.filter(p=>p.unread&&!p.parent&&p.state==='done'&&p.id);
   for(const p of people)p.deskSlot=p.sharedIndex=p.sharedSeat=p.meetingIndex=p.meetingSeat=-1;
   // A booking belongs to one main turn, never to the platform or the whole folder.
   const meetings=[];
   for(const lead of working.filter(p=>!p.parent&&p.id)){
     const group=[lead,...working.filter(p=>p.parent===lead.id&&p.studio===lead.studio&&
       (p.guest ? invitedTo(lead,p) : p.source===lead.source))];
     if(group.length===1)continue;
     const key=lead.id+'/'+lead.turn;
     const seats=this.seats.get(key)||new Map();
     // Leave gaps only within the last table, keeping the lead at seat zero.
     assignSlots(seats,group.map(p=>p.id),Math.ceil(group.length/8)*8);
     this.seats.set(key,seats);
     for(let i=0;i<Math.ceil(group.length/8);i++){
       const team=group.filter(p=>Math.floor(seats.get(p.id)/8)===i);
       for(const p of team)p.meetingSeat=seats.get(p.id)%8;
       const title=(lead.name||software(lead).title)+'的讨论室'+(group.length>8?' · '+(i+1):'');
       meetings.push({id:'meeting/'+key+'/'+i,key,lead,team,title,studio:lead.studio,conference:true});
     }
   }
   const demand=new Map();
   for(const p of working)demand.set(p.studio,(demand.get(p.studio)||0)+Number(p.meetingSeat<0));
   // Work beyond the selected size uses the free shared desks downstairs.
   for(const [id,n] of demand)demand.set(id,Math.min(selectedDesks(model.book,id)/4,Math.max(1,Math.ceil(n/4))));
   const zones=planZones(model.book,demand,ready.map(p=>p.studio));
   const ids=[...zones.keys()],zoneCount=[...zones.values()].reduce((a,b)=>a+b,0);
   // The slot map stores project order, not a physical column. Allow a
   // gap on a small floor to avoid moving a neighbor when a room vanishes.
   assignSlots(this.slots,ids,ids.length+Math.max(0,residentZones-zoneCount));
   const rooms=ids.map(id=>{
     const team=working.filter(p=>p.studio===id),name=roomName(model,id);
     const span=zones.get(id);
     return {id,name,index:this.slots.get(id),span,capacity:span*4,
       selected:selectedDesks(model.book,id)/4,unlocked:deskCapacity(model.book,id)/4,
       style:model.book.themes?.[id]??0,lamp:model.book.lamps?.includes(id),team,
       ready:ready.filter(p=>p.studio===id),
       title:ids.some(k=>k!==id&&roomName(model,k)===name)?name+' · '+id.slice(-4):name}
   }).sort((a,b)=>a.index-b.index);
   let offset=0;
   const starts=new Map();
   for(const r of rooms){
     r.index+=offset;offset+=r.span-1;
     starts.set(r.id,r.index)
   }
   for(const p of people)p.roomIndex=starts.get(p.studio)??-1;
   // When the whole group finishes on one poll, keep the lead at the same
   // table for review. Never create a new conference from a saved receipt.
   for(const lead of ready){
     const key=lead.id+'/'+lead.turn,id='meeting/'+key+'/0';
     if(lead.roomIndex<0||!this.tables.has(id))continue;
     lead.meetingSeat=0;
     meetings.push({id,key,lead,team:[lead],title:lead.name+'的讨论室',
       studio:lead.studio,conference:true,review:true})
   }
   for(const key of this.seats.keys())if(!meetings.some(m=>m.key===key))this.seats.delete(key);
   assignSlots(this.tables,meetings.map(m=>m.id),Math.max(2,meetings.length));
   for(const m of meetings){
     m.index=meetingColumn(this.tables.get(m.id));
     for(const p of m.team)p.meetingIndex=m.index;
   }
   meetings.sort((a,b)=>a.index-b.index);
   for(const r of rooms)r.discussing=r.team.filter(p=>p.meetingIndex>=0).length;
   const shared=this.workstations(rooms);
   // The first two meeting rooms and two shared work areas are permanent.
   // Additional columns alternate so a new booking cannot evict a desk.
   const commons=[];
   // A supervisor suite is always free. Keep the purchased lounge alongside
   // it, with no change to project, meeting or shared seat assignments.
   const leaderColumn=Math.max(2,...rooms.map(r=>r.index+r.span));
   const furnished=model.book.leisure?.cat||model.book.leisure?.garden;
   const count=Math.max(4,leaderColumn+(furnished?2:1),...meetings.map(m=>m.index+1),...shared.map(p=>p.sharedIndex+1));
   for(let i=0;i<count;i++){
     const conference=i<2||(i>=4&&i%2===0);
     const number=i<4?i%2+1:Math.floor(i/2)+1;
     const name=(conference?'会议室 ':'共享工位 ')+String(number).padStart(2,'0');
     const meeting=meetings.find(m=>m.index===i);
     if(meeting)meeting.name=name;
     const guests=conference?[]:shared.filter(p=>p.sharedIndex===i);
     commons.push(meeting??{index:i,id:'common/'+i,title:name,name,conference,
       reserved:i>=4&&!guests.length,team:guests});
   }
   const leaders=Object.keys(platforms).map((source,i)=>{
     const team=working.filter(p=>!p.guest&&p.source===source);
     const projectRooms=rooms.filter(r=>r.team.some(p=>!p.guest&&p.source===source)).map(r=>r.index);
     const routeRooms=[...new Set(team.map(p=>p.roomIndex))].sort((a,b)=>a-b);
     const id='manager:'+source;
     const offline=model.issue||model.online&&!model.online.includes(source);
     return {id,key:id,providerIndex:i,source,routeRooms,projectRooms,roomIndex:routeRooms[0]??-1,manager:true,
       homeColumn:leaderColumn,name:platforms[source].title,style:0,color:platforms[source].color,
       state:offline?'unknown':team.length?'working':'idle'}
   });
   // Existing workload counts refer only to supervisors on patrol.
   const managers=leaders.filter(p=>p.state==='working');
   return {rooms,meetings,managers,leaders,leaderColumn,commons,shared,zoneCount,overflow:Math.max(0,zoneCount-residentZones)};
 }
}
if(typeof module==='object')module.exports={FloorPlan,platforms,readyDeliveries,archiveGroup};
