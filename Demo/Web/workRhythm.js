'use strict';
// Seated gestures are presentation only. Keep the task, seat, path and alert
// pose owned by OfficeMotion, including when a fresh snapshot arrives.
class WorkRhythm {
  constructor(){this.states=new WeakMap()}
  create(a){
    let seed=2166136261;
    for(const c of a.p.source+'/'+a.p.id)seed=Math.imul(seed^c.charCodeAt(0),16777619);
    const random=()=>{
      seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
      return (seed>>>0)/4294967296
    };
    return {station:a.station,key:a.key,random,tempo:.86+random()*.28,time:random()*15,
      since:10,previous:'',pose:'',next:'',progress:0,coffee:0}
  }
  choose(s,group){
    // Never turn one's back on the other participants at a meeting table.
    const meeting=s.station==='meeting';
    const weights={laptop:5,desktop:meeting?0:5,think:2.6,notes:2.3,sip:s.coffee>0?0:1};
    // Prefer a different posture to the people sitting beside us.
    for(const other of group){
      const pose=other.next||other.pose;
      if(!pose)continue;
      const exclude=other===s||pose==='sip'||group.length<=(meeting?2:3);
      weights[pose]*=exclude ? 0 : .08
    }
    if(s.previous)weights[s.previous]*=.32;
    let n=s.random()*Object.values(weights).reduce((a,b)=>a+b);
    for(const pose in weights)if((n-=weights[pose])<0)return pose;
    return 'laptop'
  }
  begin(s,pose){
    const [min,range]=WorkRhythm.durations[pose];
    s.pose=pose;s.elapsed=0;s.duration=(min+range*s.random())/s.tempo;
    if(pose==='sip')s.coffee=34+45*s.random()
  }
  tick(actors,dt,quick=false,reduced=false){
    const bays=new Map();
    for(const a of actors){
      if(a.pose!=='sit'||a.p.state!=='working'||a.p.unread||a.p.manager||a.retiring||
         !['desk','shared','meeting'].includes(a.station)){
        this.states.delete(a);continue
      }
      let s=this.states.get(a);
      if(!s||s.key!==a.key||s.station!==a.station){
        s=this.create(a);this.states.set(a,s)
      }
      const bay=a.station+'/'+Math.floor(a.x/418)+(a.station==='meeting'?(a.dir>0?'/left':'/right'):'');
      if(!bays.has(bay))bays.set(bay,[]);
      bays.get(bay).push(s)
    }
    for(const group of bays.values()){
      // A busy table should not leave its last member waiting indefinitely.
      group.sort((a,b)=>(b.elapsed-b.duration||0)-(a.elapsed-a.duration||0));
      for(const s of group){
        if(!s.pose){
          // Walk-ins finish the original sit-down cel. Instant seating opens
          // straight into a varied office, even with reduced motion enabled.
          this.begin(s,quick||reduced?this.choose(s,group):'laptop');
          s.elapsed=s.duration*(reduced ? .5 : quick ? s.random()*.67 : .5+s.random()*.35)
        }
        if(!reduced){
          s.time+=dt*s.tempo;s.elapsed+=dt;s.since+=dt;s.coffee-=dt;
          if(s.elapsed>=s.duration){
            if(s.next){
              this.begin(s,s.next);s.next=''
            }else if(!group.some(o=>o!==s&&o.since<.85)){
              const pose=this.choose(s,group);
              s.previous=s.pose;s.since=0;
              if(s.pose==='desktop'||pose==='desktop'){
                s.next=pose;this.begin(s,'swivel')
              }else this.begin(s,pose)
            }
          }
        }
        s.progress=Math.min(1,s.elapsed/s.duration);
        if(s.pose==='swivel'&&s.next!=='desktop')s.progress=1-s.progress
      }
    }
  }
  get(actor){return this.states.get(actor)}
}
WorkRhythm.durations={laptop:[4,4],desktop:[5,5],think:[2.7,1.9],notes:[3.3,2.8],sip:[2.6,1.2],swivel:[.36,.12]};
if(typeof module==='object')module.exports=WorkRhythm;
