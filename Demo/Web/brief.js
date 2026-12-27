'use strict';
// One temporary receipt in the existing footer. The ledger and approvals
// remain independent of opening, closing or dismissing this receipt.
window.StudioBrief=(()=>{
 function duration(seconds){
   const minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60);
   return hours?hours+' 小时'+(minutes%60?' '+minutes%60+' 分钟':''):minutes?minutes+' 分钟':'不到 1 分钟'
 }
 function timeRange(a,b){
   const day=t=>new Date(t*1000).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'});
   const h=t=>clock(t).slice(0,5);
   return day(a)===day(b)?h(a)+' – '+h(b):day(a)+' '+h(a)+' – '+day(b)+' '+h(b)
 }
 function update(r){
   const slip=$('#awaySlip');
   slip.hidden=!r;
   if(!r)return;
   const n=r.waits.length+r.deliveries.length+r.errors.length;
   $('#awaySlip b').textContent=n;
   const hint='离开汇报 · '+n+' 件新事项';
   slip.title=hint;
   slip.setAttribute('aria-label',hint)
 }
 function body(r){
   const items=deliveries.filter(p=>r.deliveries.includes(p.key));
   const waiting=r.waits.map(w=>people.find(p=>p.key===w.key&&p.state==='waiting'))
     .filter(Boolean).sort((a,b)=>Number(b.waitingKind==='approval')-Number(a.waitingKind==='approval'));
   const title='<div class="briefPeriod"><strong>离开了 '+duration(r.until-r.since)+'</strong><time>'+timeRange(r.since,r.until)+'</time></div>';
   const waits=waiting.map(p=>{
     const waitingFor=duration(r.until-p.at);
     const row='<button class="row" data-do="person" data-key="'+escapeText(p.key)+'">'+avatar(p)+
       '<div><strong>'+p.name+' · '+escapeText(roomName(data(),p.studio))+'</strong><small>'+software(p).title+' · 返回时已等 '+waitingFor+'</small></div>'+
       '<span class="spacer"></span><span class="gold">'+waitingLabel(p)+'</span>'+icon('arrow')+'</button>'
     return sim?row:'<div class="requestItem">'+row+requestUI.jump(p)+'</div>'
   }).join('');
   const errors=r.errors.map(e=>{
     const p=people.find(p=>p.key===e.key&&p.state===e.state);
     if(p)return personRow(p);
     // A failure can age out of the five-minute floor snapshot. Do not
     // point the user at a newer turn or invent a conversation to open.
     return '<div class="row"><div><strong>'+escapeText(roomName(data(),e.studio))+'</strong><small>'+
       software(e).title+' · '+clock(e.at)+'</small></div><span class="spacer"></span>'+
       '<span class="muted">'+(e.state==='aborted'?'已中断':'失败')+'</span></div>'
   }).join('');
   return '<section class="briefBody">'+title+
     (waits?'<h3>等你处理 · '+waiting.length+'</h3>'+waits:'')+
     (items.length?'<h3>新交付 · '+items.length+'</h3>'+deliveryRows(items):'')+
     (errors?'<h3>未完成 · '+r.errors.length+'</h3>'+errors:'')+
     '<div class="actions">'+btn('dismissAway','知道了',r.id)+'</div><p class="chatNote">只收起汇报，待办和交付会留在工位。</p></section>'
 }
 function files(list,sample=false){
   if(!list?.length)return '';
   return '<section class="resultFiles" aria-label="交付文件">'+list.map(f=>{
     const name=escapeText(f.name),kind=escapeText(f.kind),label=f.canPreview?'预览':'定位';
     const key=escapeText(f.id);
     return '<div class="resultFile"><button title="'+label+' · '+name+'" data-do="'+
       (sample?'sampleFile':f.canPreview?'previewFile':'revealFile')+'" data-key="'+key+'">'+
       (sample?'<img src="roster.png" alt="">':'<b>'+kind+'</b>')+
       '<span>'+name+'</span><small>'+label+'</small></button>'+
       (sample||!f.canPreview?'':'<button title="在访达中显示" aria-label="在访达中显示 '+name+'" data-do="revealFile" data-key="'+key+'">'+icon('open')+'</button>')+
       '</div>'
   }).join('')+'</section>'
 }
 function start(){
   clearTimeout(replayTimer);panel='';demoFloor=new FloorPlan();
   $('#toast').hidden=true;
   const names={play:'像素城计划',film:'夜航短片',garden:'灵感资料库'};
   const now=Date.now()/1000,rows=[],staff=new Map();
   const book={...blank(),credits:10,recent:Object.keys(names),themes:{play:0,film:1,garden:2}};
   function add(id,studio,source,style,step,ago,state='working'){
     const at=now-ago*60;
     staff.set(id,rows.length);book.looks[id]=style;
     rows.push({id,studio,source,parent:'',turn:'one',at,start:now-1800+rows.length*15,step,state,log:[{at,step}]})
   }
   add('art','play','codex',0,'员工原画已整理好',3,'done');
   add('p','play','cindy',1,'请求读取角色设定',7,'waiting');
   rows[1].waitingKind='approval';
   add('script','play','codex',2,'处理了文件修改',1);
   rows.at(-1).taskFocus={subject:'气泡',intent:'tune'};
   rows.at(-1).log.unshift({step:'查看了代码',at:now-420},{step:'比对了代码改动',at:now-180});
   add('check','play','antigravity',3,'运行测试',2);
   rows.at(-1).taskFocus={subject:'工位',intent:'fix'};
   add('story','film','cindy',2,'编写人物对白',1);
   rows.at(-1).log.unshift({step:'查找资料',at:now-480},{step:'读取文件',at:now-240});
   add('light','film','antigravity',4,'读取构图说明',2);
   add('shot','film','codex',1,'分派了助手',1);
   rows.at(-1).taskFocus={subject:'分镜',intent:'draw'};
   add('notes','garden','codex',3,'查找资料',1);
   rows.at(-1).taskFocus={subject:'竞品',intent:'research'};
   add('ref','garden','cindy',4,'查看图片',1);
   book.parcels.push({key:'art/one',id:'art',turn:'one',studio:'play',source:'codex',at:rows[0].at,read:false,assistants:0});
   sim={briefDemo:true,expanded:true,followed:true,staff,names,rows,book,
     away:{id:'sample',since:now-23*60,until:now,waits:[{key:'p/one',at:rows[1].at}],deliveries:['art/one'],errors:[]}};
   render();scene.zoom('original')
 }
 function resolve(approve){
   if(approve){
     const p=sim.rows.find(p=>p.state==='waiting');
     if(!p)return;
     const step='读取资料',at=Date.now()/1000;
     Object.assign(p,{state:'working',step,at,waitingKind:''});
     p.log.push({step,at})
   }
   if(sim.away){
     sim.away[approve?'waits':'deliveries']=[];
     if(!sim.away.waits.length&&!sim.away.deliveries.length)delete sim.away
   }
   panel='';render()
 }
 return {update,body,files,start,resolve}
})();
