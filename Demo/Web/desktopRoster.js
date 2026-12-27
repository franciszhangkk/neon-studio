// Runs in the interactive studio, where the real ledger and task routing live.
// Only display fields reach the desktop. The native buttons retain the keys.
function desktopRoster(model,mini,identity,requests){
  const {book,rows}=model, limit=mini?2:4, groups=new Map();
  const invitations=new Map(requests.map(r=>[r.leadID+'/'+r.turn,r]));
  const incoming=readyDeliveries(book.parcels,rows);
  const liveActors=rows.filter(busy);
  const rank={approval:0,input:1,confirm:1,meeting:1,delivery:2,working:3};
  function group(id){
    if(!groups.has(id)){
      const style=book.themes?.[id]??0;
      const title=id?roomName(model,id):'临时工作区';
      groups.set(id,{title:title.split('/').pop()||'临时工作区',style,
        tint:designs[style]?.accent||designs[0].accent,lamp:book.lamps?.includes(id)??false,team:[]});
    }
    return groups.get(id);
  }
  function add(p,state,key){
    const actor=identity(p), label=state==='delivery'?'待查收':state==='meeting'?'会议确认':
      state==='waiting'?waitingLabel(p):DeskStatus.label(p);
    const action=state==='working'?DeskStatus.action(p):null;
    const attention=state==='waiting'?(['approval','input'].includes(p.waitingKind)?p.waitingKind:'confirm'):
      state==='meeting'||state==='delivery'?state:'';
    group(p.studio||'').team.push({state,key,attention,priority:rank[attention||state]??4,source:p.source||'codex',name:actor.name,
      slot:actor.style,label,flair:globalThis.WorkFlair?.style(model.prefs?.taskSpeech===false?{...p,taskFocus:null}:p,action),say:action?.say,brief:action?.brief,provider:software(p).title});
  }
  for(const p of liveActors){
    const key=p.id+'/'+p.turn;
    const invite=invitations.has(key)&&p.state!=='waiting';
    // A real approval/question takes precedence over a meeting invitation for
    // the same turn, and still consumes it so the employee is not duplicated.
    invitations.delete(key);
    add(p,invite?'meeting':p.state,key);
  }
  for(const [key,r] of invitations){
    const p=rows.find(p=>p.id===r.leadID&&p.turn===r.turn);
    add(p||{id:r.leadID,source:r.host},'meeting',key);
  }
  for(const p of incoming)add(p,'delivery',p.key);
  // The compact desktop paginates alerts and shared staff too. Reserve all
  // their pages before adding any idle wings to the four resident slots.
  const needed=new Map();
  for(const [id,r] of groups)needed.set(id,Math.ceil(r.team.length/limit));
  const zones=planZones(book,needed);
  for(const id of zones.keys())group(id);
  const titles=[...groups.values()].map(r=>r.title);
  const rooms=[],roomIDs=new Map();
  for(const [id,room] of groups){
    if(titles.filter(t=>t===room.title).length>1)room.title+=' · '+id.slice(-4);
    // Put every actionable employee ahead of staff still working before
    // splitting the office into wings, so alerts cannot fall behind busy seats.
    room.team.sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key));
    for(let i=0;i<zones.get(id)*limit;i+=limit){
      const team=room.team.slice(i,i+limit);
      const wing={...room,team,wing:i/limit,priority:team[0]?.priority??4};
      rooms.push(wing);roomIDs.set(wing,id);
    }
  }
  rooms.sort((a,b)=>a.priority-b.priority||a.wing-b.wing||a.title.localeCompare(b.title)||roomIDs.get(a).localeCompare(roomIDs.get(b)));
  // The city follows the saved roof even during a replay. Include the selection
  // in the snapshot so a scenery-only change also refreshes an idle desktop.
  const prefs=model.prefs||{};
  return {rooms,manager:liveActors.find(p=>!p.parent)?.source||model.online?.[0]||'',
    prefs:mini?prefs:{...prefs,backdrop:Ambience.selectedBackdrop(book.life)}};
}
if(typeof window==='object')window.studioDesktopSnapshot=mini=>desktopRoster(live,mini,p=>{
  const person=!sim&&people.find(a=>a.id===p.id);
  return person||{name:software(p).title,style:live.book.looks?.[p.id]??0};
},meetingStrategy.requests());
