'use strict';
// Cats have stable identities. Moving one from one floor to the other
// transfers its coat and name, never a temporary slot or animation state.
const CompanionCats=(()=>{
 const deck=typeof module==='object'?require('./roofDeck'):null;
 const names={orange:'年糕',tux:'黑豆',cream:'奶糖',smoke:'墨鱼',calico:'花卷',snowball:'雪球',tabby:'松饼',lihua:'皮蛋',maine:'雪糕',cindy:'cindy'};
 const scale=id=>id==='maine'?1.15:1;
 const name=(id,leisure)=>id==='orange'&&leisure?.catName||names[id]||'小猫';
 const clamp=u=>Math.min(1,Math.max(0,u));
 const smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
 // Distance per second, resting time, animation phase.
 const habits={orange:[82,4,0],tux:[73,6,1.2],cream:[65,10,4.2],smoke:[90,2,1.5],
   calico:[95,3,.4],snowball:[64,7,2.2],tabby:[108,2.5,.6],lihua:[101,2.8,1.8],maine:[68,6.5,3.1],cindy:[88,5,2.7]};
 function groups(book){
   if(!book?.leisure?.cat)return {roof:[],work:[]};
   const l=book.life;
   const available=new Set(l?.owned||Object.keys(names));
   // A weather or music purchase can precede the first cat house.
   // Only auto-place the original pet on acquisition, not after storage.
   const welcome=!available.has('orange');
   available.add('orange');
   function list(ids){
     const out=[];
     for(const id of ids)if(Object.hasOwn(names,id)&&available.delete(id)){
       out.push(id);if(out.length===3)break
     }
     return out
   }
   return {roof:list(welcome?['orange',...(l?.roof||[])]:l?.roof||['orange']),work:list(l?.work||[])}
 }
 function portrait(canvas,id){
   if(!canvas||!Object.hasOwn(names,id))return;
   const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
   g.save();g.clearRect(0,0,w,h);
   g.translate(w*.5,h*(id==='cindy' ? .81 : .9));
   // Pose the tail inward so even the Maine Coon's plume fits the tile.
   const k=id==='cindy'?Math.min(w/100,h/90):id==='maine'?Math.min(w/104,h/84):Math.min(w/100,h/78);
   g.scale(k,k);g.imageSmoothingEnabled=false;
   CatLounge.kitten(g,2.35,{x:3,y:0,coat:id,right:1,sleep:0,hop:0,stride:0,swipe:0});
   g.restore()
 }
 function draw(g,t,cat,pat,reduced,size){
   const {x,y,coat}=cat;
   const factor=scale(coat);
   size*=factor;
   if(cat.gesture==='rub')CatLounge.nuzzle(g,t,cat,factor);
   else{
     const u=reduced?0:pat;
     const bounce=u<.5?Math.sin(u*4*Math.PI)**2:0;
     const cuddle=smooth((u-.27)*6)*(1-smooth((u-.77)*5));
     g.save();g.translate(x,y);g.scale(size,size);
     CatLounge.kitten(g,t,{x:0,y:0,coat,right:cat.right,sleep:pat?0:cat.sleep,hop:.33*bounce,
       snuggle:cuddle,crouch:.46*cuddle,stride:cat.stride,swipe:.9*bounce});
     g.restore()
   }
   if(pat>0&&pat<1){
     if(reduced)CatLounge.heart(g,x-6,y-76*size,1.8,1);
     else for(let i=0;i<3;i++){
       const f=(pat-i*.14)*1.4;
       if(f>0&&f<1)CatLounge.heart(g,x-8+20*(i-1),y-size*(57+54*f),2.4*Math.sin(Math.PI*f),1)
     }
   }
 }

 // Pick a clear patch for each bed and a second one for its stroll.
 // Cache by the exact furniture plan, so turning a planter or moving
 // the pond invalidates all six endpoints and the routes between them.
 const paths=new WeakMap();
 const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
 function routes(plan){
   const cached=paths.get(plan);if(cached)return cached;
   const nav=plan.pets,occupied=Object.values(plan.seats||{}).flat().filter(Boolean);
   if(plan.entry)occupied.push(plan.entry);
   const spots=[];
   for(let x=-304;x<1160;x+=40)for(let y=208;y<=376;y+=28){
     const p=[x,y];
     if(nav&&!nav.open(p))continue;
     // A cat sitting behind a flower bed can be reachable but invisible.
     const blocked=plan.rects?.some(r=>x>=r.l-25&&x<=r.r+25&&y>r.t-58&&y<r.b+12);
     const near=occupied.some(q=>distance(p,q)<90);
     spots.push({p,weight:(blocked?180:0)+(near?195:0)})
   }
   const chosen=[];
   function pick(x,y,from){
     function rank(s){
       return distance(s.p,[x,y])+s.weight+(chosen.some(p=>distance(p,s.p)<128)?300:0)
     }
     const best=spots.map(s=>[rank(s),s.p]).sort((a,b)=>a[0]-b[0]);
     for(const [,point] of best){
       const via=nav&&from?nav.shortest(from,point):[point];
       if(via){chosen.push(point);return via}
     }
     return [from||[x,y]]
   }
   const b=plan.bench;
   const destinations=[[85,365,b.x,b.y+39],[1040,339,719,347],[-218,332,-90,238]];
   const result=destinations.map(([x,y,u,v])=>{
     const start=pick(x,y,plan.entry).at(-1);
     const points=[start,...pick(u,v,start)];
     let length=0;
     for(let i=1;i<points.length;i++)length+=distance(points[i-1],points[i]);
     return {points,length}
   });
   paths.set(plan,result);return result
 }
 function pose(route,id,time,reduced){
   const [speed,delay,offset]=habits[id];
   const duration=route.length/speed;
   const cycle=2*(duration+delay);
   const phase=reduced?0:(time+offset)%cycle;
   const back=phase>=cycle/2;
   const age=phase-(back?cycle/2:0)-delay;
   const points=back?route.points.slice().reverse():route.points;
   const [x,y]=points[0];
   const moving=age>=0&&duration>0;
   const state=moving?(deck||RoofDeck).walk([x,y],points.slice(1),age/duration):
     {x,y,dir:Math.sign(points.at(-1)[0]-x)||1};
   const sleep=back&&!moving?.94*smooth((delay+age)*2)*smooth(-age*2):0;
   const cat={...state,sleep,stride:+moving,right:+(state.dir>0),coat:id};
   if(moving)cat.leg={points,duration,age,token:route};
   return cat
 }
 function roof(g,t,fx,plan,anchors,point,leisure){
   if(fx.editFree||fx.editDeck||fx.editing)return;
   if(!leisure.cat){anchors.pet=point(59,387);return}
   const ids=groups(fx.book||{leisure}).roof;
   for(let i=0;i<ids.length;i++){
     const id=ids[i],key='pet:roof:'+id;
     const pat=fx.pats?.[id]||0;
     const time=fx.roofRestByCat&&fx.floorClock!=null?
       fx.floorClock-(fx.roofRestByCat.get(key)||0):fx.roofClock??t;
     const cat=pose(routes(plan)[i],id,time,fx.reduced);
     const slot=i?'pet'+i:'pet';
     cat.id=key;cat.pet=true;cat.nav=plan.pets;cat.awake=!pat&&cat.sleep<.1;
     cat.paint=()=>{
       const a=point(cat.x,cat.y+22);
       a.id=id;a.reach=Math.max(32,a.y-point(cat.x,cat.y-55*scale(id)).y);
       anchors[slot]=a;
       draw(g,fx.reduced?0:t+habits[id][2],cat,pat,fx.reduced,.94)
     };
     fx.queue.push(cat)
   }
 }

 // Work cats use the spaces between pairs of desks, one patrol per
 // column. Keep them out of the handoff animation and the lift queue.
 class Office{
   constructor(){this.sync({},true)}
   sync(book,reset){
     this.ids=groups(book).work;
     this.leisure=book.leisure;
     if(reset){this.last=[];this.pats=new Map();this.offsets=new Map()}
     for(const id of this.pats.keys())if(!this.ids.includes(id))this.pats.delete(id);
     this.last=this.last.filter(p=>this.ids.includes(p.coat))
   }
   hit(x,y){
     return this.last.findLast(cat=>{
       const k=scale(cat.coat);
       return Math.abs(cat.x-x)<35*k&&y>=cat.y-51*k&&y<=cat.y+8
     })?.coat
   }
   pat(id,clock){
     if(this.ids.includes(id))this.pats.set(id,clock)
   }
   paint(g,clock,columns,walkers,reduced,dt){
     this.last=[];
     for(let i=0;i<this.ids.length;i++){
       const coat=this.ids[i],col=i%columns,center=209+col*418;
       const [speed,delay,offset]=habits[coat];
       const phase=reduced?0:(clock+offset+i*4)%(delay*2+5);
       const elapsed=phase%(delay+2.5)-delay,back=phase>=delay+2.5;
       const u=back?1-smooth(elapsed/2.5):smooth(elapsed/2.5);
       const share=col+columns<this.ids.length;
       // Stand just in front of the desk, then curl up in the other
       // row. Avoid drawing an idle cat in mid air over a planter.
       const y=(i!==col?538:458)+u*(share||i!==col?31:90);
       let evade=0;
       for(const person of walkers){
         const dx=person.x-center;
         if(Math.abs(dx)>65)continue;
         evade=Math.max(evade,smooth((140-Math.abs(person.y-y))/98)*smooth((65-Math.abs(dx))/40))
       }
       const side=i%2?-1:1;
       const old=this.offsets.get(coat)||0;
       const shift=reduced?0:old+(evade*50*side-old)*Math.min(1,dt*12);
       this.offsets.set(coat,shift);
       const x=center+shift+u*31*side;
       const since=clock-(this.pats.get(coat)??-Infinity);
       const pat=since>=0&&since<1.85?Math.max(.001,since/1.85):0;
       const sleep=back&&elapsed<0?smooth((delay+elapsed)*2)*smooth(-elapsed*2):0;
       const cat={x,y,coat,sleep,right:+((back?-1:1)*side>0),stride:+(elapsed>=0||Math.abs(shift-old)>1)};
       this.last.push(cat);
       draw(g,reduced?0:clock*speed/85+offset,cat,pat,reduced,.74);
       if(pat){
         g.save();g.font='bold 14px -apple-system, sans-serif';g.textAlign='center';
         const label=name(coat,this.leisure)+'  ♥',w=g.measureText(label).width+18;
         g.fillStyle='#0d112ae5';g.beginPath();g.roundRect(x-w/2,y+7,w,22,8);g.fill();
         g.fillStyle='#ffe0ad';g.fillText(label,x,y+23);g.restore()
       }
     }
   }
 }
 return {groups,name,portrait,roof,Office}
})();
if(typeof window==='object')window.CompanionCats=CompanionCats;
if(typeof module==='object')module.exports=CompanionCats;
