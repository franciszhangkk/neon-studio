'use strict';
// Wishes refer to existing shop entries. Recipes use permanent furniture IDs,
// never screen coordinates, prices, preview slots or a visitor's schedule.
window.Pastimes=(()=>{
 const wishes={
   cafe:['man','想留一扇亮着的窗。晚归的人，也能吃上热乎的面。','第一碗面给你，煎蛋是双黄的！','cup'],
   cat:['che','想在窗边铺一块晒得暖暖的毯子，听猫咪打呼噜。','它把最暖的那块晒太阳位分了我一半。','paw'],
   pond:['che','想试试在水面轻敲两下，看看谁会最先游过来。','红白那条又抢先了，我们叫它闪电吧。','fish'],
   games:['man','一个人打不出双人合击。来当我的二号玩家吧！','第二个手柄是你的。按一下，我们一起出招！','stick'],
   spa:['man','下班想把脚泡进热水里，听大家讲今天的糗事。','热气漫上来了，今天的不顺都先留在楼下。','duck'],
   scope:['che','想知道天晴的时候，从屋顶能不能顺着天际线找到猎户座。','调好焦了——今晚的星光比楼下屏幕亮得多。','moon'],
   grill:['man','想办一次完全不写计划的夏夜加餐，连玉米也烤得焦香。','这回没写流程，反而每串火候都刚刚好。','orange'],
   roof:['che','想在屋顶搭一座挂满暖灯的花亭，风大的傍晚也能坐会儿。','灯笼亮起来了，整座天台像飘在城市上空。','lantern']
 };
 // These are authored story wishes, never inferred thoughts of live employees.
 const residents={che:{name:'小澈',source:'codex',style:0,badge:0},man:{name:'小满',source:'cindy',style:1,badge:0}};
 // Append only. Each story has a permanent bit for discovery and one for its ending.
 const tales={
   garden:{bit:1,items:[4,6],hint:'白色花瓣在等一阵薄荷味的风。',title:'风写的那一页',prop:'wheel',gift:'雏菊书签',
     start:'风车停了，叶片上托着一朵雏菊。窗边正好摊着一本读到一半的书。',play:'轻轻拨一下风车',end:'花瓣打着旋落在上次停下的那一页。以后见到这朵小花，就知道从哪里读起了。'},
   cat:{bit:2,items:[1,4],hint:'沙发上有人读书，脚边有一团会跑的彩虹。',title:'谁偷走了第七页',prop:'yarn',gift:'猫爪线穗',
     start:'小猫叼走了书签。沙发底下，一根彩色的线还在往里缩。',play:'拉一拉线头',end:'一只小爪子按住了线。松开时，书签上多了一条歪歪扭扭的彩虹尾巴。'},
   cafe:{bit:4,items:[1,6],hint:'玻璃柜里，红色浆果在等一杯咖啡。',title:'今天换我请你',prop:'cake',gift:'莓果糖纸',
     start:'每天送咖啡的人又把最后一杯让了出来。橱窗里还剩一块莓果蛋糕。',play:'把蛋糕推回去',end:'“这块给我？”对方小心地把糖纸压平，折成一颗心，藏进了围裙口袋。'},
   games:{bit:8,items:[2,5],hint:'老机器旁边，还有一颗没用掉的心。',title:'接关还有三秒',prop:'heart',gift:'双人接关币',
     start:'一号玩家只差一下就能打倒首领，二号的屏幕却暗了。要把最后一颗心给谁？',play:'分给二号玩家',end:'两人各剩半颗心。摇杆同时向前一推，屏幕上跳出了从没见过的合击技！'},
   spa:{bit:16,items:[4,5],hint:'黄色的小船在长着青苔的石头间迷了路。',title:'汤池摆渡员',prop:'duck',gift:'小鸭船票',
     start:'小黄鸭卡在石缝里，背上顶着一片叶子。仔细一看，叶子上还写着“对岸收”。',play:'掬一捧水送它出发',end:'小鸭摇摇晃晃靠了岸。收件人翻过叶子，背面写着“明天还一起泡脚吗？”'}
 };
 const ids=Object.keys(tales),keys=Object.keys(wishes);
 const rehearsal=new WeakMap();
 const acts=['执行测试','处理了音视频','查找资料','编译了代码','绘制场景','编辑文稿','加入协作'];
 function switchJobs(){
   if(!sim?.playDemo)return;
   const at=Date.now()/1000;
   sim.rows.slice(0,2).forEach((p,i)=>{
     if(p.state!=='working')return;
     const step=acts[(sim.pair+i)%acts.length];
     p.step=step;p.at=at;p.log=[{at,step}]
   });
   sim.pair=(sim.pair+2)%acts.length
 }
 let home,mem,source,view='',detail='',sceneCard=null;
 // Keep the legacy four-field format; the old employee badge no longer assigns a voice.
 function restore(raw=''){
   const [key,,found,read]=raw.split('.');
   const safe=n=>Number.isSafeInteger(+n)&&+n>=0?+n:0;
   const mask=ids.reduce((v,r)=>v|tales[r].bit,0);
   return {goal:keys.includes(key)?key:'',badge:0,found:safe(found)&mask,read:safe(read)&safe(found)&mask}
 }
 function save(){
   if(!sim&&ready&&bridge)send('playMemory',[mem.goal,mem.badge,mem.found,mem.read].join('.'))
 }
 function missing(b,r){
   if(!FloorShop.owns(b,r))return 0;
   const pieces=Furniture.layout(b,r);
   return tales[r].items.find(i=>!(pieces[i]>0))
 }
 const achieved=b=>mem.goal&&FloorShop.owns(b,mem.goal);
 const news=b=>achieved(b)||mem.found!==mem.read;
 function sync(){
   if(!sim&&!ready&&bridge)return;
   const b=data().book;
   if(sim){
     if(!rehearsal.has(sim))rehearsal.set(sim,restore());
     mem=rehearsal.get(sim)
   }else mem=home??=restore(live.prefs?.playMemory);
   const changed=source!==sim;
   if(changed){source=sim;view='wish';detail='';sceneCard=null}
   const fresh=ids.filter(r=>!(mem.found&tales[r].bit)&&missing(b,r)===undefined);
   if(fresh.length){
     for(const r of fresh)mem.found|=tales[r].bit;
     save();
     if(!changed&&!sim?.playDemo&&!window.StoryCampaign?.isActive())toast(FloorShop.roomLabel(fresh[0])+' 有新奇遇，去「心愿」看看')
   }
   const button=$('#wishButton');
   if(achieved(b)&&!changed&&!button.dataset.letter&&!window.StoryCampaign?.isActive())toast(FloorShop.title(mem.goal)+' 心愿实现啦，去「心愿」收回信');
   if(achieved(b))button.dataset.letter=mem.goal;
   else delete button.dataset.letter;
   button.classList.toggle('hasNews',!!news(b));
   button.title=achieved(b)?'心愿实现了，来收一张回信':mem.found!==mem.read?'发现了新的家具奇遇':mem.goal&&!FloorShop.storyExclusive?.(b,mem.goal,0)?'共同目标 · '+FloorShop.title(mem.goal)+' · '+b.credits+' / '+FloorShop.basePrice(b,mem.goal)+' 积分':'心愿与奇遇 · 攒分实现心愿、发现 5 层家具奇遇'
 }
 function cast(_b,k,index=0){
   const owner=wishes[k]?.[0]||'che';
   return residents[index?(owner==='che'?'man':'che'):owner]
 }
 function diary(b,k){
   const p=cast(b,k),cost=FloorShop.basePrice(b,k),active=mem.goal===k;
   const done=active&&achieved(b),lock=!sim&&FloorShop.storyExclusive?.(b,k,0);
   let html='<article class="wishNote'+(active?' pinned':'')+'"><div class="wishVoice">'+avatar(p)+'<div><strong>'+escapeText(p.name)+'</strong><span class="wishRole">故事伙伴</span> · '+FloorShop.title(k)+'<p>'+wishes[k][done?2:1]+'</p></div></div>';
   if(done){
     sceneCard={k,person:p,prop:wishes[k][3],final:true};
     html+=canvas('心愿实现')+btn('wishClear','收下回信，看看下一个心愿','','primary')
   }else if(lock){
     html+='<p class="wishRoute">故事'+lock+'专属解锁（商店不售），完成这幕故事就会实现。</p>'+
       '<div class="wishActions">'+btn('story','去故事'+lock+'解锁','','primary')+(active?btn('wishClear','取消目标'):'')+'</div>'
   }else if(active){
     const left=Math.max(0,cost-b.credits);
     html+='<div class="wishMeter"><b>'+b.credits+' / '+cost+' 积分</b><span>'+(left?'还差 '+left+' 分，约 '+Math.ceil(left/10)+' 次主任务交付':'攒够啦，去商店看看')+'</span></div>'+
       '<div class="wishTrack"><i style="width:'+Math.min(100,100*b.credits/cost)+'%"></i></div>'+
       '<div class="wishActions">'+btn('wishShop','去商店',k,'primary')+btn('wishClear','取消目标')+'</div>'+
       (sim?.playDemo?btn('wishDay','模拟交付 +10','','wishLink'):'')
   }else{
     html+='<div class="wishMeter"><b>'+cost+' 积分</b>'+btn('wishPin',mem.goal?'换成这个目标':'设为共同目标',k,'wishSelect')+'</div>'
   }
   return html+'</article>'
 }
 function wishList(b){
   const available=keys.filter(k=>k!==mem.goal&&!FloorShop.owns(b,k));
   const done=achieved(b);
   let html=mem.goal?'<h3>'+(done?'心愿实现 · 给你的回信':'我们的共同目标')+'</h3>'+diary(b,mem.goal):'';
   if(!done&&available.length)html+='<p class="wishHint">选一个心愿一起攒分，楼下完成主任务每次 +10 积分；故事专属设施完成对应主线即可解锁。</p>'+available.map(k=>diary(b,k)).join('');
   if(!mem.goal&&!available.length)html+='<p class="wishHint">所有心愿都实现啦。去看看各层家具之间的小秘密吧。</p>'+btn('pastimes','翻开奇遇簿','tales','primary');
   const built=keys.filter(k=>k!==mem.goal&&FloorShop.owns(b,k));
   if(built.length)html+='<h3>已经实现 · '+built.length+'</h3><div class="wishStamps">'+built.map(k=>'<span>✓ '+FloorShop.title(k)+'</span>').join('')+'</div>';
   return html
 }
 const canvas=label=>'<canvas id="wishScene" width="640" height="232" aria-label="'+label+'"></canvas>';
 function story(b,r){
   const s=tales[r],found=mem.found&s.bit,read=mem.read&s.bit,open=detail===r;
   const floor=FloorShop.roomLabel(r);
   let html='<article class="wishNote'+(found&&!read?' pinned':'')+'">'+btn('wishPage','<span>'+floor+'</span><b>'+(found?s.title:'未解之谜')+'</b><em>'+(open?'收起':read?'重温 ›':found?'新故事 ›':'线索 ›')+'</em>',r,'wishChapter');
   if(!found){
     html+='<p>'+s.hint+'</p>';
     if(open){
       const n=missing(b,r),pieces=Furniture.layout(b,r);
       html+='<div class="wishRecipe">'+s.items.map(i=>'<span>'+(pieces[i]>0?'✓ ':'')+FloorShop.title(r,i)+'</span>').join(' ＋ ')+'</div>';
       const lock=!sim&&n!==undefined&&(n===0?FloorShop.storyExclusive?.(b,r,0):pieces[n]==null&&FloorShop.storyExclusive?.(b,r,n));
       if(lock)html+=btn('story','去故事'+lock+'解锁'+FloorShop.title(r,n),'','primary');
       else if(n!==undefined)html+=btn('wishShop',(!n?'去开启':pieces[n]===0?'去摆回':'去商店看看')+FloorShop.title(r,n),r,'secondary')
     }
   }else if(open){
     const final=view==='ending';
     sceneCard={k:r,prop:s.prop,final,person:cast(b,r),buddy:cast(b,r,1)};
     html+=canvas(s.title)+'<p>'+(final?s.end:s.start)+'</p>'+
       (final?'<div class="wishGift">已收藏 · '+s.gift+'</div>'+btn('pastimes','回到奇遇簿','tales'):btn('wishEnd',s.play,r,'primary'))
   }else if(read)html+='<div class="wishGift">✦ '+s.gift+'</div>';
   return html+'</article>'
 }
 function markup(b){
   sceneCard=null;
   const daily=view==='daily',wish=view==='wish',count=ids.filter(r=>mem.read&tales[r].bit).length;
   const claimableDaily=(window.StudioGrowth?.dailyList?.(b)||[]).some(t=>t.ready&&!t.claimed);
   return '<section class="wishIntro"><span>楼下攒分养成 · 5 层家具奇遇</span><h3>每日手账、伙伴心愿与家具奇遇</h3><p>6 幕成长故事解锁专属设施；商店其余楼层与装饰随时可自由买。把有缘的两件家具摆在同一层，还能触发隐藏奇遇并收藏纪念品。</p>'+btn('story','去看看 6 幕成长主线','','wishStoryLink')+'</section>'+
     '<div class="tabs shopTabs">'+
     btn('pastimes','今日手账'+(claimableDaily?' ✦':''),'daily',daily?'active':'')+
     btn('pastimes','伙伴心愿','wish',wish?'active':'')+
     btn('pastimes','奇遇簿 '+count+' / '+ids.length+(mem.read!==mem.found?' ✦':''),'tales',!daily&&!wish?'active':'')+'</div>'+
     '<div class="wishBook">'+(sim?.playDemo?btn('wishJobs','切换工位演示 · 看一楼','','wishSelect'):'')+
     (daily?(window.StudioGrowth?.dailyMarkup?.(b)||''):wish?wishList(b):'<p class="wishHint">把有缘的两件家具同时摆在同一层。发现的故事会一直留在这里。</p>'+
       (detail?[detail,...ids.filter(r=>r!==detail)]:ids).map(r=>story(b,r)).join(''))+
     (sim?.playDemo?btn('wishDemo','重置本次试玩','','wishLink'):!sim?btn('wishDemo','独立试玩 · 不影响实况','','wishLink'):'')+'</div>'
 }
 function demo(){
   act('duplexDemo');
   if(!sim?.duplexDemo)return;
   sim.playDemo=true;sim.pair=0;
   const b=sim.book;
   b.credits=20;b.leisure.cat=true;b.social.rooms=['games','spa'];
   b.decor.layout={garden:{4:1,6:2},cat:{1:1},cafe:{},games:{2:1},spa:{4:1}};
   b.decor.levels.cat=1;
   switchJobs();
   render();action('pastimes','wish')
 }
 function action(name,k){
   if(name==='wishDemo'){demo();return true}
   if(name==='pastimes'){
     sync();if(!mem)return true;
     window.StoryCampaign?.close();
     $('#duplexMenu').open=false;
     view=k==='daily'?'daily':k==='tales'||!k&&!achieved(data().book)&&mem.found!==mem.read?'tales':'wish';
     detail='';loungeOpen=false;panel='pastimes';renderPanel();return true
   }
   if(panel!=='pastimes'||!mem)return false;
   const b=data().book;
   switch(name){
     case 'wishJobs':
       if(sim?.playDemo){switchJobs();render()}
       return true;
     case 'wishPin':
       if(!keys.includes(k)||FloorShop.owns(b,k)||achieved(b)||(!sim&&FloorShop.storyExclusive?.(b,k,0)))return true;
       mem.badge=cast(b,k).badge;mem.goal=k;save();break;
     case 'wishClear':mem.goal='';mem.badge=0;save();break;
     case 'wishDay':
       if(sim?.playDemo&&FloorShop.simulateDelivery({id:'b',studio:'film',source:'antigravity'},true))render();
       return true;
     case 'wishShop':{
       const n=view==='wish'&&k===mem.goal?0:ids.includes(k)?missing(b,k):undefined;
       if(n!==undefined){FloorShop.action('floorShop',k);FloorShop.action('floorPick',k+'/'+n)}
       return true
     }
     case 'wishPage':
       if(!ids.includes(k))return true;
       detail=detail===k?'':k;view='tales';break;
     case 'wishEnd':
       if(!ids.includes(k)||detail!==k||!(mem.found&tales[k].bit))return true;
       view='ending';mem.read|=tales[k].bit;save();break;
     default:return false
   }
   sync();renderPanel();return true
 }
 function frame(t,cute){
   if(!sceneCard||panel!=='pastimes')return;
   const el=$('#wishScene');
   if(el)WishArt.draw(el,sceneCard,t,cute)
 }
 // The campaign presents the same encounter inline. Reading it still requires
 // the placed recipe and an explicit action; no hidden panel clicks are used.
 function storyEncounter(room,{finish=false}={}){
   const tale=tales[room];if(!tale)return null;
   sync();if(!mem||!(mem.found&tale.bit)||missing(data().book,room)!==undefined)return null;
   if(finish&&!(mem.read&tale.bit)){mem.read|=tale.bit;save()}
   return {title:tale.title,start:tale.start,end:tale.end,play:tale.play,gift:tale.gift,prop:tale.prop}
 }
 return {sync,markup,action,frame,storyEncounter}
})();
