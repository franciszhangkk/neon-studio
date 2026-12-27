// All coordinates are in G3 floor pixels. Desks share a vertical passage
// per studio. The horizontal corridor stays in public space even when a
// studio closes and its old room is immediately assigned to a new project.
class OfficeMotion {
  static leaderSeats=[59,159,259,359];
  // Two rows, facing in. Each side has an aisle past the instruments.
  static corners=[[76,388],[65,565],[342,388],[353,565]];
  static records=[
    {name:'蜜桃汽水',bpm:120,beats:16,color:'#ff7ba6'},
    {name:'深海圆舞曲',bpm:108,beats:18,color:'#51f4ed'},
    {name:'流星快车',bpm:144,beats:24,color:'#ffbc43'}
  ];
  constructor(disableMotion=false){
    this.people=new Map();
    this.quiet=disableMotion;
    this.seats=[[119,474],[299,474],[119,625],[299,625]];
    // The two strips share column numbers but use opposite entrances.
    this.upperHall=709;
    this.lowerHall=996;
    this.lowerOffset=941;
    this.connector=278;
    this.meetingSeats=[[87,402],[331,402],[87,285],[331,285],
                       [87,519],[331,519],[87,636],[331,636]];
    this.reset();
  }
  reset(){
    for(const a of this.people.values())a.label?.remove();
    this.people.clear();this.road=null;
    this.nextTransfer=new Map();
    this.clock=this.lift=this.nextArrival=0;
    this.list=[];
    this.outings=new Map();
    this.nextOuting=14;
    this.nextLeader=1;
    this.record=null;
    this.nextRecord=0;
    this.partyAt=4;
    this.visit=null;
    this.visitAt=35;
    this.visitTurn=this.pairTrip=0;
  }
  forget(a){
    this.leaveVisit(a);
    this.endOuting(a);
    a.label?.remove();
    this.people.delete(a.p.id);
  }
  room(i){return Number.isInteger(i)&&i>=0}
  routes(p){
    const rooms=Array.isArray(p.routeRooms)?p.routeRooms:[p.roomIndex];
    return [...new Set(rooms.filter(i=>this.room(i)))].sort((a,b)=>a-b)
  }
  pending(p){
    return !p.manager&&!p.parent&&p.state==='done'&&!!p.unread
  }
  active(p){
    if(p.manager)return this.room(p.homeColumn)||this.routes(p).length>0;
    if(!['working','waiting'].includes(p.state)&&!this.pending(p))return false;
    if(this.room(p.meetingIndex))return this.room(p.meetingSeat)&&p.meetingSeat<this.meetingSeats.length;
    if(this.room(p.sharedIndex))return this.room(p.sharedSeat)&&p.sharedSeat<this.seats.length;
    return this.room(p.roomIndex)&&(p.deskSlot==null||this.room(p.deskSlot)&&p.deskSlot<this.seats.length)
  }
  positionKey(p){
    if(this.room(p.meetingIndex))return 'meeting:'+p.meetingIndex+':'+p.meetingSeat;
    if(this.room(p.sharedIndex))return 'shared:'+p.sharedIndex+':'+p.sharedSeat;
    return 'desk:'+p.roomIndex+':'+(p.deskSlot??'*')
  }
  seatedList(list){
    // Live work has first claim. Retain the people already at their desks
    // before restoring older unread results to any remaining free seats.
    const used=new Map(),held=[],restored=[],overflow=new Set();
    const reserve=p=>{
      const key=this.positionKey(p);
      const n=used.get(key)||0;
      if(n>=(key.endsWith(':*')?this.seats.length:1))return false;
      used.set(key,n+1);
      return true
    };
    for(const p of list){
      if(p.manager||!this.active(p))continue;
      if(!this.pending(p)){
        if(!reserve(p))overflow.add(p);
        continue
      }
      const a=this.people.get(p.id);
      if(a&&this.assigned(a,p))held.push(p);
      else restored.push(p);
    }
    for(const p of [...held,...restored])if(!reserve(p))overflow.add(p);
    return overflow.size?list.filter(p=>!overflow.has(p)):list
  }
  seat(room,slot){
    const [u,y]=this.seats[slot];
    return {x:418*room+u,y}
  }
  meetingSeat(index,seat){
    const [x,y]=this.meetingSeats[seat];
    return {x:418*index+x,y:y+this.lowerOffset,dir:x<209?1:-1}
  }
  meetingLane(x){
    // The chairs lie outside the normal desk paths (local x=119..299).
    // Their outer aisles remain usable even after the room was released.
    const origin=Math.floor(x/418)*418;
    if(x-origin<=87.1)return origin+43;
    if(x-origin>=330.9)return origin+375;
    return null
  }
  assigned(a,p){
    if(a.retiring||a.studio!==p.studio)return false;
    if(this.room(p.meetingIndex))return a.meetingIndex===p.meetingIndex&&a.meetingSeat===p.meetingSeat;
    if(this.room(p.sharedIndex))return a.sharedIndex===p.sharedIndex&&a.sharedSeat===p.sharedSeat;
    return !a.released&&a.roomIndex===p.roomIndex&&(p.deskSlot==null||p.deskSlot===a.slot)
  }
  release(a){
    a.released=true;a.slot=a.meetingIndex=a.meetingSeat=a.sharedIndex=a.sharedSeat=-1;
  }
  booking(p,except){
    const place={};
    this.release(place);
    if(p.manager)return place;
    if(this.room(p.meetingIndex)){
      for(const b of this.people.values()){
        if(b!==except&&b.meetingIndex===p.meetingIndex&&b.meetingSeat===p.meetingSeat)return null;
      }
      return {...place,meetingIndex:p.meetingIndex,meetingSeat:p.meetingSeat}
    }
    if(this.room(p.sharedIndex)){
      for(const b of this.people.values()){
        if(b!==except&&b.sharedIndex===p.sharedIndex&&b.sharedSeat===p.sharedSeat)return null;
      }
      return {...place,sharedIndex:p.sharedIndex,sharedSeat:p.sharedSeat}
    }
    const slot=this.available(p,except);
    return slot<0?null:{...place,released:false,slot}
  }
  available(p,except){
    if(!this.room(p.roomIndex))return -1;
    const used=new Set();
    for(const b of this.people.values()){
      if(b===except||b.released||b.roomIndex!==p.roomIndex)continue;
      if(b.studio!==p.studio)return -1;
      used.add(b.slot);
    }
    if(p.deskSlot!=null)return used.has(p.deskSlot)?-1:p.deskSlot;
    return (p.parent?[1,2,3,0]:[0,1,2,3]).find(i=>!used.has(i))??-1
  }
  // Keep the former duration argument for callers that still pass it.
  sync(list,_stay=-1,quick=false){
    this.quick=this.quiet||quick;
    list=this.seatedList(list);
    this.list=list;
    const byId=new Map(list.map(p=>[p.id,p])),transfers=[];
    // Release the old room first, independently of the input order. The
    // physical position remains on the actor until it reaches the hallway.
    for(const a of this.people.values()){
      const p=byId.get(a.p.id);
      // A completed helper can disappear from the next snapshot before
      // finishing its handoff. Track the recipient until the parcel lands.
      if(a.station==='transfer'&&(!p||!this.active(p))&&a.path.some(s=>s.fx==='pass')){
        const lead=byId.get(a.p.parent);
        if(!lead||!this.active(lead)||lead.studio!==a.studio||a.passKey!==lead.key)this.leave(a);
        else if(!a.fx&&a.passPlace!==this.positionKey(lead))transfers.push(a);
        continue
      }
      if(!p){
        if(!a.retiring)this.leave(a);
        continue
      }
      if(p.manager)continue;
      if(this.active(p)){
        if(!this.assigned(a,p))this.release(a);
        continue
      }
      a.p=p;a.key=p.key;
      if(a.retiring)continue;
      if(p.state==='done'&&p.parent){
        this.release(a);
        transfers.push(a);
      }else if(p.state!=='unknown'||!this.room(p.roomIndex)||a.released||p.deskSlot===-1)this.leave(a);
    }
    for(const p of list){
      const a=this.people.get(p.id);
      if(!a)continue;
      if(p.manager){
        if(!this.active(p)){if(!a.retiring)this.leave(a);continue}
        const old=a.p;
        a.p=p;a.key=p.key;
        if(this.atLeisure(p)){
          if(p.state!=='idle')this.leaveVisit(a);
          if((a.station==='dance'||a.station==='visiting')&&p.state==='idle'){
            // Preserve steps inside the room through polling and expansion.
            const shift=(p.homeColumn-old.homeColumn)*418;
            if(shift){
              a.x+=shift;
              for(const s of a.path){s.x+=shift;if(s.length)s.fromX+=shift}
            }
          }else if(a.station==='home'&&!a.path.length){
            Object.assign(a,this.homeSpot(a));
          }else if(old.state!==p.state||a.retiring||old.homeColumn!==p.homeColumn&&a.station!=='outing'){
            this.goHome(a,old.state==='working');
          }
        }else if(a.station!=='patrol'||!this.routes(p).includes(a.destination)){
          if(a.inside){this.forget(a);continue}
          this.patrol(a,true);
        }
        continue
      }
      if(!this.active(p))continue;
      a.p=p;a.key=p.key;
      if(!this.assigned(a,p)){
        const place=this.booking(p,a);
        if(!place){if(!a.retiring)this.leave(a);continue}
        if(a.retiring&&a.inside){this.forget(a);continue}
        this.redirect(a,'arriving');
        Object.assign(a,place);
        a.studio=p.studio;a.roomIndex=p.roomIndex;
        this.toSeat(a);
      }else{
        // Expansion can change the project column without moving a lower seat.
        a.roomIndex=p.roomIndex;
        if(['desk','meeting','shared'].includes(a.station))this.deskPose(a);
      }
      // Short questions and approvals can end before a move finishes.
      if(a.path.length&&p.state==='waiting')this.restoreSeat(a);
    }
    this.fill();
    // Seat everyone first: the last assistant can close a meeting and needs
    // the lead's *new* desk, regardless of which record arrived first.
    for(const a of transfers)this.handoff(a,byId);
  }
  fill(){
    for(const p of this.list){
      if(this.people.has(p.id))continue;
      if(!this.active(p))continue;
      const place=this.booking(p);
      if(!place)continue;
      const a={p,key:p.key,...place,roomIndex:p.roomIndex,studio:p.studio,
        x:145,y:867,dir:1,pose:'idle',cycle:0,path:[],visible:false,
        station:'queue',inside:true,retiring:false};
      this.people.set(p.id,a);
      if(p.manager){
        const index=this.managerIndex(a);
        a.inside=false;a.visible=true;
        if(this.atLeisure(p)){
          Object.assign(a,this.homeSpot(a));
          this.route(a,'home');this.finish(a);continue
        }
        const rooms=this.routes(p);
        a.x=418*rooms[index%rooms.length]+[30,144,260,382][index];a.y=713;
        this.patrol(a,true);
      }else if(this.pending(p)||p.state==='waiting'){
        this.restoreSeat(a);
      }else{
        const start=Math.max(this.clock,this.nextArrival);
        this.nextArrival=start+.97;
        this.hold(a,start-this.clock,'idle',{hidden:true});
        this.hold(a,.31,'idle',{gate:true,inside:true});
        this.walk(a,145,894,false,{gate:true,emerge:true});
        this.walk(a,this.connector,894,false,{gate:true});
        this.toSeat(a);
      }
    }
  }
  route(a,station){
    if(a.p.manager){
      this.leaveVisit(a);
      if(!['dance','home','visiting'].includes(station))a.arrived=null
    }
    a.station=station;a.path=[];a.retiring=false;
    a.elapsed=0;a.fx=null;a.caption=null;a.settle=undefined;
  }
  last(a){return a.path.at(-1)||a}
  hold(a,seconds,pose,opts={}){
    if(seconds<=0)return;
    const {x,y}=this.last(a);
    a.path.push({x,y,seconds,pose,...opts});
  }
  walk(a,x,y,box=false,opts={}){
    const from=this.last(a),vx=x-from.x,vy=y-from.y;
    if(Math.abs(vx)>1e-5&&Math.abs(vy)>1e-5)throw Error('Office paths must turn at aisle corners');
    const length=Math.hypot(vx,vy);
    if(length<1e-5)return;
    const vertical=Math.abs(vy)>1e-5;
    const pose=(box?'deliver':'walk')+(vertical?(vy>0?'Down':'Up'):'');
    const speed=a.p.manager&&!a.retiring?
      (opts.recall?320:a.station==='visiting'||a.station==='dance'?202:a.station==='patrol'?88:vertical?116:165):vertical?109:194;
    const ramp=Math.min(.105,length/speed*.36);
    a.path.push({x,y,fromX:from.x,fromY:from.y,vx,vy,pose,length,
      seconds:length/speed+ramp,ramp,vertical,...opts});
  }
  // Infer the current aisle from the actual feet, not the new booking. This
  // also works midway through a column change, or after a room was reused.
  aisle(x,y){
    const meeting=y>this.lowerHall?this.meetingLane(x):null;
    return meeting??(Math.floor(x/418)*418+209)
  }
  toHall(a,box=false){
    const from=this.last(a);
    // A follow-up may reverse an exit while the actor is crossing the lift.
    // Walk back through the threshold before turning into the connector.
    if(from.x<this.connector&&from.y>760&&from.y<894){
      this.walk(a,from.x,894,box,{gate:true,emerge:true});
      return
    }
    if(from.y>=this.upperHall&&from.y<=this.lowerHall)return;
    const center=this.aisle(from.x,from.y);
    this.walk(a,center,from.y,box);
    this.walk(a,center,from.y<this.upperHall?this.upperHall:this.lowerHall,box);
  }
  destinationSeat(a){
    if(this.room(a.meetingIndex))return this.meetingSeat(a.meetingIndex,a.meetingSeat);
    if(this.room(a.sharedIndex)){
      const {x,y}=this.seat(a.sharedIndex,a.sharedSeat);
      return {x,y:y+this.lowerOffset,dir:a.sharedSeat%2?-1:1}
    }
    return {...this.seat(a.roomIndex,a.slot),dir:a.slot%2?-1:1}
  }
  toAisle(a,{x,y},box=false){
    const center=this.aisle(x,y);
    const lower=y>this.lowerHall,hall=lower?this.lowerHall:this.upperHall;
    const from=this.last(a);
    if((lower?from.y>hall:from.y<hall)&&this.aisle(from.x,from.y)===center){
      this.walk(a,center,from.y,box);
    }else{
      this.toHall(a,box);
      const start=this.last(a);
      if(Math.abs(start.y-hall)>1e-5){
        this.walk(a,this.connector,start.y,box);
        this.walk(a,this.connector,hall,box);
      }
      this.walk(a,center,hall,box);
    }
    this.walk(a,center,y,box);
  }
  toSeat(a){
    const seat=this.destinationSeat(a);
    const {x,y,dir}=seat;
    this.toAisle(a,seat);
    this.walk(a,x,y);
    this.hold(a,.42,'settle',{sit:true,dir});
  }
  restoreSeat(a){
    const {x,y}=this.destinationSeat(a);
    this.route(a,'arriving');
    a.doorStep=null;a.inside=false;a.visible=true;a.x=x;a.y=y;
    this.deskPose(a);
  }
  deskPose(a){
    a.station=this.room(a.meetingIndex)?'meeting':this.room(a.sharedIndex)?'shared':'desk';
    a.pose=a.p.state==='waiting'?'wait':'sit';
    a.dir=this.destinationSeat(a).dir;
  }
  managerIndex(a){
    return Math.max(0,Math.floor(Number(a.p.providerIndex)||0))%OfficeMotion.leaderSeats.length
  }
  atLeisure(p){
    return this.room(p.homeColumn)&&p.state!=='working'
  }
  homeSpot(a,dance=false){
    const i=this.managerIndex(a),[x,y]=OfficeMotion.corners[i];
    const lane=i<2?150:268;
    return {x:a.p.homeColumn*418+(dance?lane:x),y:dance?(i%2?575:425):y}
  }
  inSuite(a){
    return a?.p.manager&&a.p.state==='idle'&&!a.retiring&&
      (a.station==='dance'||a.station==='visiting'||a.station==='home'&&a.y<630&&Math.floor(a.x/418)===a.p.homeColumn)
  }
  playRecord(manual=true,first=''){
    const ready=[...this.people.values()].filter(a=>this.inSuite(a)&&(manual||!a.path.length));
    if(!manual&&ready.length<2){this.partyAt=this.clock+12;return}
    this.visit=null;
    const lineup=ready.map(a=>a.p.id);
    if(first&&lineup.includes(first))lineup.unshift(...lineup.splice(lineup.indexOf(first),1));
    const index=this.nextRecord,track=OfficeMotion.records[index];
    this.nextRecord=(index+1)%OfficeMotion.records.length;
    this.record={...track,index,start:this.clock,lineup};
    this.partyAt=this.clock+52+Math.random()*18;
    for(const a of ready){
      if(a.station==='dance')continue;
      const {x,y}=this.homeSpot(a,true);
      this.route(a,'dance');
      if(first!==a.p.id)this.hold(a,this.managerIndex(a)*.09,'idle');
      this.walk(a,x,a.y);this.walk(a,x,y);
      if(!a.path.length)this.finish(a)
    }
    return this.record
  }
  stopRecord(){
    this.record=null;
    for(const a of this.people.values())if(a.station==='dance')this.goHome(a)
  }
  get beat(){
    return this.record?(this.clock-this.record.start)*this.record.bpm/60:0
  }
  get danceLead(){
    if(!this.record)return;
    const order=this.record.lineup,turn=this.quiet?0:Math.floor(this.beat/4);
    for(let i=0;i<order.length;i++){
      const a=this.people.get(order[(turn+i)%order.length]);
      if(a?.station==='dance')return a
    }
  }
  // Each encounter uses the real actors. A poll may replace their task
  // data, but not the two people, their paths or the shared invitation.
  roomPair(guest){
    if(this.record||this.visit)return;
    const atHome=[];
    for(const a of this.people.values()){
      if(this.inSuite(a)&&a.station==='home'&&!a.path.length)atHome[this.managerIndex(a)]=a
    }
    const choices=[[2,1],[0,3],[1,2],[3,0],[2,3],[1,0],[0,1],[3,2],[1,3],[0,2],[3,1],[2,0]];
    for(let n=0;n<choices.length;n++){
      const [i,j]=choices[(this.visitTurn+n)%choices.length];
      if(atHome[i]&&atHome[j]&&(!guest||guest===atHome[i]))return {guest:atHome[i],host:atHome[j]}
    }
  }
  startVisit(pair,invite=false,manual=false){
    if(!pair)return false;
    const {host,guest}=pair;
    const i=this.managerIndex(host),x=host.p.homeColumn*418+(i<2?204:214);
    this.route(guest,'visiting');
    this.walk(guest,x,guest.y);
    this.walk(guest,x,host.y+(i%2?10:23));
    this.visit={guest,host,invite,manual,age:0};
    this.visitTurn++;
    this.visitAt=this.clock+43+Math.random()*30;
    this.partyAt=Math.max(this.partyAt,this.clock+25);
    this.nextOuting=Math.max(this.nextOuting,this.clock+20);
    return true
  }
  leaveVisit(a){
    const v=this.visit;
    if(!v||a!==v.guest&&a!==v.host)return;
    this.visit=null;
    if(a===v.host)this.goHome(v.guest)
  }
  visitTick(lounge,blocked,dinerBusy){
    const v=this.visit;
    if(v.guest.path.length)return;
    v.age=this.clock-v.guest.arrived+(v.invite&&v.manual?5:0);
    if(v.age<(v.invite?8:6))return;
    this.visit=null;
    if(!v.invite||blocked||!this.goTogether(v,lounge,dinerBusy))this.goHome(v.guest)
  }
  pairOptions(lounge,dinerBusy){
    const busy=new Set([...this.outings.values()].map(o=>o.kind));
    if(dinerBusy)busy.add('ramen');
    busy.add(lounge.occupiedKind);
    return ['cat','ramen','feed','arcade'].filter(k=>lounge.place(k)&&!busy.has(k))
  }
  goTogether({host,guest},lounge,dinerBusy){
    const options=this.pairOptions(lounge,dinerBusy);
    if(!options.length)return false;
    const kind=options[this.pairTrip++%options.length];
    const travelers=host.x<guest.x?[host,guest]:[guest,host];
    // Walk down two aisles, wait at the doorway and cover the corridor
    // together. The pair reserves one amenity with two distinct foot marks.
    const passages=travelers.map((a,slot)=>{
      const spot=lounge.place(kind,slot);
      this.outings.set(a,{actor:a,kind,spot,u:0,slot,buddy:travelers[1-slot]});
      this.route(a,'outing');
      const lane=a.p.homeColumn*418+(slot?269:149);
      this.walk(a,lane,a.y);this.walk(a,lane,713);
      return a.path.reduce((sum,s)=>sum+s.seconds,0)
    });
    travelers.forEach((a,slot)=>{
      this.hold(a,Math.max(...passages)-passages[slot],'idle',{dir:slot?-1:1});
      this.toAmenity(a,this.outings.get(a))
    });
    return true
  }
  // The two lobby counters face south. Use the gaps beside the counters on
  // both legs, also when a task interrupts a walk before the visitor arrives.
  toPromenade(a,recall=false){
    const opts={recall};
    if(a.y<630&&Math.floor(a.x/418)===a.p.homeColumn){
      this.walk(a,this.homeSpot(a,true).x,a.y,false,opts)
    }
    if(a.y>713&&a.x>this.connector){
      const lane=a.x<1200?1046:1467;
      this.walk(a,lane,a.y,false,opts)
    }
    this.walk(a,this.last(a).x,713,false,opts)
  }
  endOuting(a){
    const trip=this.outings.get(a);
    if(!trip)return;
    const other=this.outings.get(trip.buddy);
    if(other)other.buddy=null;
    this.outings.delete(a);
    if(trip.slot!=null)this.partyAt=Math.max(this.partyAt,this.clock+14);
    this.nextOuting=this.clock+18+Math.random()*19
  }
  goHome(a,pause=false){
    const local=a.station==='dance'||a.station==='visiting';
    this.endOuting(a);
    this.route(a,'home');
    if(pause)this.hold(a,2.5,'idle');
    const {x,y}=this.homeSpot(a);
    if(!local){
      const lane=this.homeSpot(a,true).x;
      this.toPromenade(a);
      this.walk(a,lane,713);
    }
    this.walk(a,this.last(a).x,y);
    this.walk(a,x,y);
    if(!a.path.length)this.finish(a)
  }
  // Space out spontaneous trips. A click can redirect a returning supervisor
  // immediately, or follow a trip already underway without restarting it.
  takeBreak(a,lounge,{manual=false,dinerBusy=false}={}){
    if(!a?.p.manager||a.p.state!=='idle'||a.retiring)return false;
    if(this.outings.has(a))return manual;
    if(a.station!=='home'&&!(manual&&this.inSuite(a)))return false;
    if(!manual&&(a.path.length||this.outings.size||lounge.visit||this.record||this.visit))return false;
    const i=this.managerIndex(a);
    const options=[
      ['ramen','feed','arcade','cat'],['arcade','feed','ramen','cat'],['cat','ramen','feed','arcade'],['feed','cat','arcade','ramen']
    ][i].filter(kind=>lounge.place(kind)&&kind!==lounge.occupiedKind&&!(dinerBusy&&kind==='ramen'));
    const busy=new Set(Array.from(this.outings.values(),v=>v.kind));
    const free=options.filter(kind=>!busy.has(kind));
    a.trips??=0;
    // At capacity, free the oldest supervisor's spot for the latest click.
    // An employee already using an amenity always gets to finish.
    let kind=free.length?free[a.trips%free.length]:null;
    if(!kind){
      const first=[...this.outings.values()].find(v=>!v.buddy)||this.outings.values().next().value;
      if(!manual||!first)return false;
      kind=first.kind;
      if(first.buddy)this.goHome(first.buddy);
      this.goHome(first.actor)
    }
    a.trips++;
    this.nextLeader=(i+1)%OfficeMotion.leaderSeats.length;
    this.routeOuting(a,kind,lounge.place(kind));
    return true
  }
  routeOuting(a,kind,spot,prior={}){
    const trip={actor:a,kind,spot,u:0,slot:prior.slot,buddy:prior.buddy};
    this.outings.set(a,trip);
    this.route(a,'outing');
    this.toPromenade(a);
    this.toAmenity(a,trip)
  }
  toAmenity(a,{kind,spot,slot}){
    const lane=kind==='ramen'?(slot===1?1107:1046):kind==='arcade'?(slot===0?1429:1467):spot.x;
    this.walk(a,lane,713);
    this.walk(a,lane,spot.y);
    this.walk(a,spot.x,spot.y);
    if(!a.path.length)this.finish(a)
  }
  breaks(lounge,blocked=false,ambientBusy=false,{dinerBusy=false,choosing=false}={}){
    if(this.visit)this.visitTick(lounge,blocked,dinerBusy);
    for(const v of this.outings.values()){
      const spot=lounge.place(v.kind,v.slot);
      if(blocked||v.kind===lounge.occupiedKind||!spot){this.goHome(v.actor);continue}
      if(spot.x!==v.spot.x){this.routeOuting(v.actor,v.kind,spot,v);continue}
      if(v.start!=null){
        if(v.buddy&&v.buddy.path.length)continue;
        const elapsed=this.clock-v.start;
        v.u=this.quiet?.42:Math.min(1,elapsed/8);
        if(elapsed>=8+(v.slot===1?.8:0))this.goHome(v.actor)
      }
    }
    if(this.quiet||blocked||choosing||this.outings.size||this.record||this.visit)return;
    if(this.clock>=this.visitAt){
      if(this.startVisit(this.roomPair(),this.visitTurn%2===0))return;
      this.visitAt=this.clock+6
    }
    if(ambientBusy||lounge.visit)return;
    if(this.clock>=this.partyAt&&this.clock<this.nextOuting)this.playRecord(false);
    if(this.clock<this.nextOuting)return;
    const count=OfficeMotion.leaderSeats.length;
    for(let j=0;j<count;j++){
      const i=(this.nextLeader+j)%count;
      const p=this.list.find(p=>p.manager&&p.providerIndex===i&&p.state==='idle');
      const a=p&&this.people.get(p.id);
      if(a&&this.clock-a.arrived>=10&&this.takeBreak(a,lounge))return
    }
    this.nextOuting=this.clock+4
  }
  patrol(a,reset=false){
    const rooms=this.routes(a.p);
    if(!rooms.length){this.leave(a);return}
    const i=this.managerIndex(a);
    const current=rooms.indexOf(a.destination);
    // Spread leaders across their own projects on a busy shared floor.
    const next=reset||current<0?i%rooms.length:(current+1)%rooms.length;
    a.destination=rooms[next];
    a.round=reset?0:(a.round||0)+1;
    // Keep four single-room patrols in separate lanes, even when their
    // pauses fall on different beats. Neighbouring rooms have the same gap.
    const side=rooms.length===1&&a.round%2?[-14,-5,5,14][i]:0;
    const x=418*a.destination+OfficeMotion.leaderSeats[i]+side;
    const recall=a.station==='home'||a.station==='outing'||a.station==='dance'||a.station==='visiting';
    this.endOuting(a);
    this.route(a,'patrol');
    if(a.y>713&&a.x<this.connector){
      this.toHall(a);
      this.walk(a,this.connector,this.last(a).y,false,{gate:true});
    }
    if(recall)this.toPromenade(a,true);
    else this.walk(a,this.last(a).x,713);
    this.walk(a,x,713,false,{recall});
    if(!a.path.length)this.watch(a);
  }
  watch(a){
    a.station='patrol';a.pose='idle';a.dir=this.managerIndex(a)>=2?-1:1;
    a.nextPatrol=this.clock+3.45+this.managerIndex(a)*.71;
  }
  getUp(a,station){
    const sitting=a.pose==='sit'||a.pose==='settle'||
      (a.pose==='wait'&&['desk','meeting','shared'].includes(a.station));
    this.route(a,station);
    this.release(a);
    if(sitting)this.hold(a,.37,'settle',{sit:false});
  }
  redirect(a,station){
    // A group may form, dissolve or finish while an employee is still in
    // the lift. Keep the current entrance and only change what follows it.
    const entrance=a.retiring?[]:a.path.filter(s=>s.hidden||s.gate);
    if(!entrance.length){this.getUp(a,station);return}
    const elapsed=a.elapsed;
    this.route(a,station);this.release(a);
    a.path=entrance;a.elapsed=elapsed;
  }
  handoff(a,byId){
    if(!a.visible||a.inside){this.forget(a);return}
    const lead=this.people.get(a.p.parent),next=byId.get(a.p.parent);
    if(!lead||!next||!this.active(next)||!this.assigned(lead,next)||next.studio!==a.studio){
      this.leave(a);return
    }
    this.getUp(a,'transfer');
    a.retiring=true;
    a.passKey=next.key;a.passPlace=this.positionKey(next);
    const meeting=this.room(lead.meetingIndex);
    const {x,y}=this.destinationSeat(lead);
    const current=Math.floor(a.x/418);
    // Only pass across a table if both people actually occupy it. A studio
    // upstairs with the same column number is a different destination.
    const sameTable=meeting&&current===lead.meetingIndex&&a.y>this.lowerHall&&this.meetingLane(a.x)!=null;
    if(!sameTable)this.toAisle(a,{x,y},true);
    const dir=Math.sign(x-this.last(a).x)||a.dir;
    const lane=meeting?'meeting:'+lead.meetingIndex:
      this.room(lead.sharedIndex)?'shared:'+lead.sharedIndex:'desk:'+lead.roomIndex;
    const remaining=b=>b.path.reduce((s,v)=>s+v.seconds,0)-(b.elapsed||0);
    const ready=this.clock+remaining(a);
    const pass=Math.max(ready,this.clock+remaining(lead),this.nextTransfer.get(lane)||0);
    this.nextTransfer.set(lane,pass+1.22);
    if(pass>ready)a.path.unshift({x:a.x,y:a.y,seconds:pass-ready,pose:'idle'});
    this.hold(a,.66,'hold',{dir,fx:'pass',toX:x,toY:y-43,caption:'交给你啦'});
    this.hold(a,.18,'idle',{dir});
    this.out(a);
  }
  leave(a){
    this.endOuting(a);
    if(!a.visible||a.inside){this.forget(a);return}
    this.getUp(a,'exit');
    this.out(a);
  }
  out(a){
    a.retiring=true;
    const from=this.last(a);
    const crossingDoor=Math.abs(from.x-145)<1e-5&&from.y>=867&&from.y<=894;
    if(!crossingDoor){
      if(from.x>=this.connector||Math.abs(from.y-894)>1e-5){
        this.toHall(a);
        this.walk(a,this.connector,this.last(a).y);
        this.walk(a,this.connector,894);
      }
      this.hold(a,.21,'idle',{dir:-1,gate:true,caption:'下班啦'});
      this.walk(a,145,894,false,{gate:true});
    }
    this.walk(a,145,867,false,{gate:true,enter:true});
    this.hold(a,.34,'idle',{inside:true,close:true});
  }
  finish(a){
    if(a.retiring){this.forget(a);return}
    if(a.station==='visiting'){
      a.pose='idle';a.arrived=this.clock;
      a.dir=Math.sign(this.visit.host.x-a.x);
      return
    }
    if(a.station==='home'||a.station==='outing'||a.station==='dance'){
      if(a.station!=='outing')a.arrived??=this.clock;
      a.pose='idle';
      const v=this.outings.get(a);
      if(a.station==='outing'&&v){
        v.start=this.clock;
        const other=this.outings.get(v.buddy);
        if(other?.start!=null)other.start=this.clock;
        a.dir=v.slot!=null?(v.slot?-1:1):v.kind==='arcade'?-1:1
      }else a.dir=this.managerIndex(a)>=2?-1:1;
      return
    }
    if(a.p.manager){this.watch(a);return}
    this.deskPose(a)
  }
  static progress(s,m){
    const r=s.ramp,left=s.seconds-m;
    return (m<r?m*m/(2*r):left<r?s.seconds-r-left*left/(2*r):m-r/2)/(s.seconds-r)
  }
  // The desk allocator uses exact aisle centres and right-angle turns.
  // Resolve the visible feet separately so a task interruption still starts
  // on the booked aisle and cannot accidentally route through a desk.
  canWave(a){
    const leg=a.path[0];
    return leg?.length&&!leg.gate&&leg.pose==='walk'&&!a.inside&&!a.fx&&!a.retiring&&
      !a.p.manager&&!a.p.parent&&!a.p.unread&&!['waiting','unknown'].includes(a.p.state)&&a.station!=='transfer'
  }
  passing(visible,traffic,points){
    const feet=new Map(),poses=[];
    if(!this.quiet&&!this.quick)for(const a of visible){
      const s=a.path[0];
      if(!s?.length||s.gate||a.inside)continue;
      const hall=!s.vertical&&[this.upperHall,713,this.lowerHall].includes(s.y);
      const aisle=s.vertical&&(s.x===this.connector||s.x%418===209);
      if(!hall&&!aisle)continue;
      const open=([x,y])=>hall?Math.abs(y-s.y)<=32:Math.abs(x-s.x)<=40;
      const p={id:a.p.id,x:a.x,y:a.y,nav:{open,clear:()=>true},leg:{
        points:[[s.fromX,s.fromY],[s.x,s.y]],token:s,age:a.elapsed,duration:s.seconds,
        ease:u=>OfficeMotion.progress(s,u*s.seconds)
      }};
      if(points&&this.canWave(a)){p.who=a.p.id;p.owner=a;p.task=a.key}
      poses.push(p);feet.set(a,p)
    }
    traffic.resolve(this,poses,this.clock);
    if(points&&!this.road){
      const Visits=typeof module==='object'?require('./walkSocial'):WalkSocial;
      this.road=new Visits()
    }
    this.road?.pose('office',this,poses,this.clock,points,()=>0,!!points)
    return feet
  }
  step(a,delta){
    if(a.station==='patrol'&&!a.path.length&&!this.quick&&this.clock>=a.nextPatrol)this.patrol(a);
    if(!a.path.length)return;
    let dt=this.quick?Infinity:delta;
    while(a.path.length){
      const s=a.path[0];
      // Yield to an employee crossing the threshold in the opposite direction.
      if(!this.quick&&!a.elapsed&&s.gate&&[...this.people.values()].some(b=>
        b!==a&&b.path[0]?.gate&&b.elapsed>0&&(b.retiring!==a.retiring||b.retiring)))return;
      const spent=Math.min(dt,s.seconds-(a.elapsed||0));
      a.elapsed=(a.elapsed||0)+spent;
      dt-=spent;
      const u=Math.min(1,a.elapsed/s.seconds);
      a.visible=!s.hidden;a.inside=!!s.inside;
      a.doorStep=s.emerge?u:s.enter?1-u:null;
      a.fx=s.fx?{...s,u}:null;
      a.caption=s.caption;a.pose=s.pose;
      a.settle=s.pose==='settle'?(s.sit?u:1-u):undefined;
      if(s.dir)a.dir=s.dir;
      if(s.length){
        const distance=OfficeMotion.progress(s,a.elapsed);
        const x=s.fromX+s.vx*distance,y=s.fromY+s.vy*distance;
        a.cycle=(a.cycle+Math.hypot(x-a.x,y-a.y)/((a.p.manager?112:106)*(s.vertical?.42:.77)))%1;
        a.x=x;a.y=y;
        if(s.vx)a.dir=Math.sign(s.vx);
      }
      if(u<1-1e-7)break;
      a.path.shift();a.elapsed=0;
      a.caption=null;a.fx=null;a.doorStep=null;a.inside=false;
      if(!a.path.length)this.finish(a);
      if(dt<=0)break;
    }
  }
  tick(dt){
    this.clock+=dt;
    if(this.record&&this.beat>=this.record.beats)this.stopRecord();
    const n=this.people.size;
    const greeting=this.road?.advance(dt,this.quick||this.quiet,e=>[e.a,e.b].every(p=>
      this.people.get(p.who)===p.owner&&p.owner.key===p.task&&this.canWave(p.owner)&&p.owner.path[0]===p.token)).get('office');
    for(const a of [...this.people.values()]){
      const hold=greeting&&(greeting.a.owner===a||greeting.b.owner===a)?greeting.amount:0;
      if(dt>hold||this.quick)this.step(a,dt-hold)
    }
    // Instant paths leave no one waiting at the lift or handoff point.
    if(this.quick){this.nextArrival=this.clock;this.nextTransfer.clear()}
    if(this.people.size<n)this.fill();
    const open=[...this.people.values()].some(a=>a.path[0]?.gate&&a.elapsed>0);
    this.lift=Math.min(1,Math.max(0,this.lift+(open?1:-1)*dt*3.5));
  }
}
if(typeof module==='object')module.exports=OfficeMotion;
