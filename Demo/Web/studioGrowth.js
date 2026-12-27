'use strict';
// Studio Level (Lv.1-Lv.5), Daily Journal (3 cozy daily tasks) and
// 6 Physical Star-Tiered Achievement Trophies (6 trophies × 4 stars = 24 stars).
window.StudioGrowth=(()=>{
 const LEVELS=[
  {lv:1,title:'刚租下的天台',min:0},
  {lv:2,title:'暖灯初亮',min:15},
  {lv:3,title:'咖啡与猫毛',min:35},
  {lv:4,title:'不夜游乐场',min:65},
  {lv:5,title:'霓虹地标',min:100}
 ];

 const STAR_NAMES=['未点亮','铜星 · 1★','银星 · 2★','金星 · 3★','霓虹满星 · 4★'];
 const LEGACY_ALIAS={night_owl:'night_1',multi_ai:'multi_2',full_house:'tower_4'};
 const canonical=id=>LEGACY_ALIAS[id]||id;

 // Six physical trophies matching TrophyCabinet.items[6..11] on the 6 glass shelves.
 const CABINET_TROPHIES=[
  {
   id:'tok',type:6,name:'算力熔炉',subtitle:'单日 Token 燃烧峰值',
   how:'统计任意自然日内所有 AI 平台合计消耗的最高 Token 峰值，历史最高纪录永久保留。',
   note:'炉芯每一次跳动，都是灵感化作算力的火光。',color:'#FF7B54',metric:'tokens',
   tiers:[
    {id:'tok_1',star:1,title:'点火试车',target:100_000,label:'单日 ≥ 100K'},
    {id:'tok_2',star:2,title:'算力全开',target:1_000_000,label:'单日 ≥ 1M'},
    {id:'tok_3',star:3,title:'百万火力',target:5_000_000,label:'单日 ≥ 5M'},
    {id:'tok_4',star:4,title:'烧穿机房',target:20_000_000,label:'单日 ≥ 20M'}
   ]
  },
  {
   id:'dur',type:7,name:'时间沙漏',subtitle:'单次长任务时长',
   how:'统计单轮 AI 任务从开始执行到完成交付的最长持续时间，越持久星级越高。',
   note:'慢工出细活，每一粒金沙都记着专注的时长。',color:'#6BE7FF',metric:'duration',
   tiers:[
    {id:'dur_1',star:1,title:'小试牛刀',target:180,label:'单次 ≥ 3 分钟'},
    {id:'dur_2',star:2,title:'深度攻坚',target:600,label:'单次 ≥ 10 分钟'},
    {id:'dur_3',star:3,title:'马拉松选手',target:1800,label:'单次 ≥ 30 分钟'},
    {id:'dur_4',star:4,title:'跨夜史诗',target:3600,label:'单次 ≥ 60 分钟'}
   ]
  },
  {
   id:'del',type:8,name:'交付金杯',subtitle:'累计真实交付轮数',
   how:'统计工作室累计完成的真实 AI 工作交付总轮数，每次真实交付都会自动累加。',
   note:'把一件件想法真正落地，奖杯就会越擦越亮。',color:'#FFD154',metric:'deliveries',
   tiers:[
    {id:'del_1',star:1,title:'首单入账',target:1,label:'累计 1 轮'},
    {id:'del_2',star:2,title:'高效流水线',target:10,label:'累计 10 轮'},
    {id:'del_3',star:3,title:'王牌工作室',target:50,label:'累计 50 轮'},
    {id:'del_4',star:4,title:'百战老兵',target:100,label:'累计 100 轮'}
   ]
  },
  {
   id:'night',type:9,name:'守夜灯塔',subtitle:'深夜加班交付次数',
   how:'统计在本机 23:00 至次日 05:00 之间完成并入账的真实交付总次数。',
   note:'凌晨的窗外很安静，但塔顶的光一直亮着。',color:'#FFBA66',metric:'night',
   tiers:[
    {id:'night_1',star:1,title:'初夜微光',target:1,label:'深夜 1 次'},
    {id:'night_2',star:2,title:'常亮守夜',target:5,label:'深夜 5 次'},
    {id:'night_3',star:3,title:'午夜航标',target:15,label:'深夜 15 次'},
    {id:'night_4',star:4,title:'不眠灯塔',target:30,label:'深夜 30 次'}
   ]
  },
  {
   id:'multi',type:10,name:'多线徽章',subtitle:'协同交付的 AI 平台数',
   how:'统计历史上完成过真实交付的不同 AI 平台数量（Codex / Antigravity / Cindy / DeepSeek）。',
   note:'不同平台的伙伴各展所长，在同张桌上并肩作战。',color:'#C29BFF',metric:'providers',
   tiers:[
    {id:'multi_1',star:1,title:'初次搭档',target:1,label:'1 个平台'},
    {id:'multi_2',star:2,title:'双核协同',target:2,label:'2 个平台'},
    {id:'multi_3',star:3,title:'三路齐发',target:3,label:'3 个平台'},
    {id:'multi_4',star:4,title:'全员集结',target:4,label:'4 个平台'}
   ]
  },
  {
   id:'tower',type:11,name:'满楼水晶',subtitle:'开放楼上休息空间',
   how:'统计已开放的休息楼层总数（含默认天台，以及猫屋、咖啡厅、游戏厅、温泉汤池）。',
   note:'从天台到汤池，整栋工作室的灯火都藏在瓶中。',color:'#65F4DD',metric:'rooms',
   tiers:[
    {id:'tower_1',star:1,title:'楼上亮灯',target:2,label:'开放 2 层'},
    {id:'tower_2',star:2,title:'暖屋成群',target:3,label:'开放 3 层'},
    {id:'tower_3',star:3,title:'四层烟火',target:4,label:'开放 4 层'},
    {id:'tower_4',star:4,title:'五层全开',target:5,label:'5 层全开'}
   ]
  }
 ];

 const TOTAL_STARS=CABINET_TROPHIES.reduce((sum,t)=>sum+t.tiers.length,0);
 const TROPHIES=CABINET_TROPHIES.flatMap(t=>t.tiers.map(tier=>({
  id:tier.id,group:t.id,star:tier.star,title:tier.title,name:t.name,target:tier.target,metric:t.metric
 })));

 const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 function todayKey(d=new Date()){return String(d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate())}
 function dayFromEpoch(sec){const d=new Date(sec*1000);return todayKey(d)}
 function fmtTokens(n){
  if(n>=1_000_000)return (n/1_000_000).toFixed(n>=10_000_000?1:2).replace(/\.0+$/,'')+'M';
  if(n>=1_000)return Math.round(n/1_000)+'K';
  return String(n)
 }
 function fmtDuration(sec){
  if(sec>=3600){const h=Math.floor(sec/3600),m=Math.floor((sec%3600)/60);return m?`${h}小时${m}分`:`${h}小时`}
  if(sec>=60){const m=Math.floor(sec/60),s=sec%60;return s?`${m}分${s}秒`:`${m}分钟`}
  return `${sec}秒`
 }
 function fmtMetric(metric,val){
  if(metric==='tokens')return fmtTokens(val);
  if(metric==='duration')return fmtDuration(val);
  if(metric==='deliveries')return `${val} 轮`;
  if(metric==='night')return `${val} 次`;
  if(metric==='providers')return `${val} 个`;
  if(metric==='rooms')return `${val} 层`;
  return String(val)
 }

 function metricsOf(book){
  const m=book?.metrics||{};
  const parcels=book?.parcels||[];
  const providers=new Set(parcels.map(p=>p.provider||p.source||'codex'));
  const rooms=1+(book?.leisure?.cat?1:0)+(book?.social?.rooms?.includes('cafe')?1:0)+
   (book?.social?.rooms?.includes('games')?1:0)+(book?.social?.rooms?.includes('spa')?1:0);
  let parcelNights=0;
  for(const p of parcels){
   if(!p.at)continue;
   const h=new Date(p.at*1000).getHours();
   if(h>=23||h<5)parcelNights++
  }
  let livePeak=0;
  if(typeof usageData!=='undefined'&&usageData?.platforms){
   const sums={};
   for(const p of Object.values(usageData.platforms)){
    for(const [d,v] of Object.entries(p?.days||{}))if(v>0)sums[d]=(sums[d]||0)+v
   }
   livePeak=Math.max(0,...Object.values(sums))
  }
  const claimed=new Set((m.claimedTrophies||[]).map(canonical));
  return {
   tokens:Math.max(Number(m.maxDailyTokens)||0,livePeak),
   duration:Number(m.maxTaskDurationSec)||0,
   deliveries:parcels.length,
   night:Math.max(Number(m.nightDeliveries)||0,m.hasNightDelivery?1:0,parcelNights),
   providers:providers.size,
   rooms,
   claimed
  }
 }

 function trophyEntries(book){
  const val=metricsOf(book);
  return CABINET_TROPHIES.map(t=>{
   const cur=val[t.metric]||0;
   const tiers=t.tiers.map(tier=>{
    const reached=cur>=tier.target;
    const claimed=val.claimed.has(tier.id);
    return {...tier,reached,claimed,claimable:reached&&!claimed}
   });
   const earnedStars=tiers.filter(x=>x.reached).length;
   const litStars=tiers.filter(x=>x.claimed).length;
   const nextClaim=tiers.find(x=>x.claimable)||null;
   const nextUnreached=tiers.find(x=>!x.reached)||null;
   const barTarget=nextUnreached?nextUnreached.target:tiers[tiers.length-1].target;
   const pct=nextUnreached?Math.min(100,Math.round(cur/barTarget*100)):100;
   return {
    ...t,cur,tiers,earnedStars,litStars,
    level:litStars,
    readyStars:earnedStars,
    maxStars:4,
    nextClaim,nextUnreached,pct,
    starName:STAR_NAMES[litStars],
    currentText:fmtMetric(t.metric,cur)
   }
  })
 }

 function cabinetSlots(book){
  return trophyEntries(book).map(e=>({
   id:e.id,type:e.type,name:e.name,subtitle:e.subtitle,color:e.color,
   level:e.litStars,readyStars:e.earnedStars,maxStars:4,
   claimable:!!e.nextClaim
  }))
 }

 function achievements(book){
  return trophyEntries(book).flatMap(e=>e.tiers.map(tier=>({
   ...tier,group:e.id,name:e.name,metric:e.metric,cur:e.cur,unlocked:tier.reached
  })))
 }

 function unclaimedTrophyCount(book){
  return achievements(book).filter(t=>t.claimable).length
 }

 function level(book={}){
  const layout=book.decor?.layout||{};
  const rooms=1+(book.leisure?.cat?1:0)+(book.social?.rooms?.includes('cafe')?1:0)+
   (book.social?.rooms?.includes('games')?1:0)+(book.social?.rooms?.includes('spa')?1:0);
  const litFloors=Object.values(layout).filter(pieces=>
   Object.entries(pieces||{}).filter(([k,v])=>Number(k)>3&&v>0).length>=3).length;
  const talesBits=Number((typeof live!=='undefined'?live.prefs?.playMemory:'')?.split?.('.')[3])||0;
  let tales=0;for(let b=talesBits;b;b&=b-1)tales++;
  const catDays=Number(book.leisure?.catDays)||0;
  const gardenDays=Number(book.leisure?.days)||0;
  const collections=(book.life?.owned||[]).filter(id=>id!=='orange'&&id!=='lofi').length;
  const storyDone=Number(book.story?.completed)||0;
  const polaroids=(book.polaroids||[]).length;
  const claimedSet=new Set((book.metrics?.claimedTrophies||[]).map(canonical));
  const claimedTrophies=claimedSet.size;
  const score=rooms*8+litFloors*8+tales*10+Math.min(7,catDays)*2+Math.min(15,gardenDays)+
   collections*4+storyDone*5+Math.min(10,polaroids)*2+claimedTrophies*3;
  let cur=LEVELS[0],next=LEVELS[1];
  for(let i=0;i<LEVELS.length;i++){
   if(score>=LEVELS[i].min){cur=LEVELS[i];next=LEVELS[i+1]||null}
  }
  const pct=next?Math.min(100,Math.round((score-cur.min)/(next.min-cur.min)*100)):100;
  return {
   lv:cur.lv,title:cur.title,score,nextMin:next?.min||cur.min,nextTitle:next?.title||'',pct,
   rooms,litFloors,tales,collections,storyDone,claimedTrophies,totalStars:TOTAL_STARS,
   activeDays:Number(book.activeDays)||0
  }
 }

 function cardMarkup(book){
  const g=level(book);
  return `<div class="growthCard"><div class="growthHead"><div><span class="growthBadge">Lv.${g.lv}</span><strong>${esc(g.title)}</strong></div><small>已陪伴 ${g.activeDays} 天 · 成长值 ${g.score}${g.nextTitle?' / '+g.nextMin:''}</small></div>`+
   `<div class="growthBar"><i style="width:${g.pct}%"></i></div>`+
   `<div class="growthStats"><span>楼层 ${g.rooms}/5</span><span>特效 ${g.litFloors}/5</span><span>奇遇 ${g.tales}/5</span><span>奖杯 ${g.claimedTrophies}/${TOTAL_STARS}★</span></div></div>`
 }

 function dailyList(book){
  const key=todayKey();
  const claimed=new Set(book?.dailyClaims?.[key]||[]);
  const workedToday=(book?.parcels||[]).some(p=>p.at&&dayFromEpoch(p.at)===key);
  return [
   {id:'work',title:'工作小步',desc:'今日完成 1 轮真实交付',reward:10,ready:workedToday,claimed:claimed.has('work'),go:'crew',goLabel:'看在岗员工'},
   {id:'rest',title:'楼上透口气',desc:'安排伙伴休息、摸摸猫或听一首工作音乐',reward:5,ready:true,claimed:claimed.has('rest'),go:'breakHub',goLabel:'去楼上'},
   {id:'space',title:'打理小空间',desc:'布置家具、翻看收藏柜或生成今日收工小票',reward:5,ready:true,claimed:claimed.has('space'),go:'receipt',goLabel:'收工小票'}
  ]
 }

 function dailyMarkup(book){
  const tasks=dailyList(book),done=tasks.filter(t=>t.claimed).length;
  const rows=tasks.map(t=>`<article class="dailyRow${t.claimed?' done':''}"><div><strong>${esc(t.title)} <em>+${t.reward} 分</em></strong><p>${esc(t.desc)}</p></div>`+
   (t.claimed?'<span class="dailyDone">已领 ✓</span>':
    t.ready?`<button type="button" class="primary dailyClaim" data-do="claimDailyTask" data-key="${t.id}">领取 +${t.reward}</button>`:
    `<button type="button" class="secondary dailyGo" data-do="${t.go}">${esc(t.goLabel)}</button>`)+
   '</article>').join('');
  return cardMarkup(book)+`<div class="dailyWrap"><div class="dailyHead"><h3>今日手账 · ${done} / ${tasks.length}</h3><span>完成任意 1 条即计 1 个活跃日</span></div>${rows}</div>`
 }

 function trophyDetailMarkup(book,index=0){
  const list=trophyEntries(book);
  const idx=Math.max(0,Math.min(list.length-1,Number(index)||0));
  const e=list[idx];
  const totalLit=list.reduce((s,x)=>s+x.litStars,0);
  const totalReady=list.reduce((s,x)=>s+x.tiers.filter(t=>t.claimable).length,0);
  const starsHtml='★'.repeat(e.litStars)+
   (e.earnedStars>e.litStars?'<em class="readyStar">'+'★'.repeat(e.earnedStars-e.litStars)+'</em>':'')+
   '<i>'+'★'.repeat(4-Math.max(e.litStars,e.earnedStars))+'</i>';
  const nextLabel=e.nextClaim?`已达 ${e.nextClaim.star}★ · 待点亮`:
   e.nextUnreached?`下一星 ${e.nextUnreached.star}★：${e.nextUnreached.label}`:'已点亮满星 4★';
  const ladder=e.tiers.map(tier=>{
   const state=tier.claimed?'lit':tier.claimable?'ready':'locked';
   const badge=tier.claimed?'已点亮 ✓':tier.claimable?'可点亮 +10':'未达成';
   return `<div class="achTierRow ${state}">`+
    `<span class="achStarTag">${'★'.repeat(tier.star)}</span>`+
    `<span class="achTierName" title="${esc(tier.title)}">${esc(tier.title)}</span>`+
    `<small>${esc(tier.label)}</small>`+
    `<em class="achTierState">${badge}</em></div>`
  }).join('');
  const cta=e.nextClaim
   ?`<button type="button" class="achClaim" data-do="claimTrophy" data-key="${e.nextClaim.id}">✦ 点亮 ${e.nextClaim.star}★ 奖杯 · 领 +10 积分</button>`
   :(e.litStars>=4?'<div class="achMaxed">✦ 满星荣耀 · 展柜已全部点亮</div>':'');
  const nav=`<div class="caseNav">`+
   `<button type="button" data-do="exhibitAch" data-key="${(idx+list.length-1)%list.length}">‹ 上一座</button>`+
   `<span>${idx+1} / ${list.length}</span>`+
   `<button type="button" data-do="exhibitAch" data-key="${(idx+1)%list.length}">下一座 ›</button></div>`;
  return `<div class="achSummary"><strong>成就星数 · ${totalLit} / ${TOTAL_STARS} ★</strong>`+
   `<span>${totalReady?`有 ${totalReady} 颗星可点亮`:'点右侧奖杯查看'}</span></div>`+
   `<div class="relic achRelic${e.litStars===0?' unlit':''}${e.litStars>=4?' maxStar':''}">`+
   `<canvas width="96" height="80"></canvas>`+
   `<div><span class="achRank rank-${e.litStars}">${esc(e.starName)}</span>`+
   `<strong>${esc(e.name)}</strong>`+
   `<span class="caseStars achStars" aria-label="${e.litStars} 星">${starsHtml}</span></div></div>`+
   `<h3>${esc(e.subtitle)}</h3>`+
   `<p class="achHow">${esc(e.how)}</p>`+
   `<p class="relicNote achQuote">“${esc(e.note)}”</p>`+
   `<div class="relicProgress"><span>当前 ${esc(e.currentText)}</span><span>${esc(nextLabel)}</span></div>`+
   `<div class="relicLine"><i style="width:${e.pct}%"></i></div>`+
   cta+
   `<div class="achLadder">${ladder}</div>`+
   nav
 }

 let lastLv=0;
 function sync(book){
  if(!book)return;
  const g=level(book);
  if(lastLv>0&&g.lv>lastLv&&typeof toast==='function'){
   window.StudioSFX?.play?.('purr');
   toast(`工作室升到 Lv.${g.lv}「${g.title}」！`)
  }
  lastLv=g.lv
 }

 function action(name,key){
  if(name==='claimDailyTask'){
   if(typeof sim!=='undefined'&&sim){
    const k=todayKey();
    sim.book.dailyClaims??={};sim.book.dailyClaims[k]??=[];
    if(!sim.book.dailyClaims[k].includes(key)){
     sim.book.dailyClaims[k].push(key);
     sim.book.credits+=(key==='work'?10:5);
     sim.book.activeDays=(sim.book.activeDays||0)+1;
     window.StudioSFX?.play?.('choice');
     if(typeof toast==='function')toast('试玩手账奖励已领取');
     if(typeof render==='function')render()
    }
    return true
   }
   window.StudioSFX?.play?.('choice');
   if(typeof send==='function')send('claimDailyTask',key);
   return true
  }
  if(name==='claimTrophy'){
   if(typeof sim!=='undefined'&&sim){
    sim.book.metrics??={maxDailyTokens:0,maxTaskDurationSec:0,hasNightDelivery:false,nightDeliveries:0,claimedTrophies:[]};
    const cid=canonical(key);
    const claimed=new Set((sim.book.metrics.claimedTrophies||[]).map(canonical));
    if(!claimed.has(cid)){
     sim.book.metrics.claimedTrophies.push(cid);sim.book.credits+=10;
     window.StudioSFX?.play?.('purr');
     window.StudioGallery?.sparkle?.();
     if(typeof toast==='function')toast('奖杯星级已点亮，获得 +10 积分');
     if(typeof render==='function')render()
    }
    return true
   }
   window.StudioSFX?.play?.('purr');
   window.StudioGallery?.sparkle?.();
   if(typeof send==='function')send('claimTrophy',key);
   return true
  }
  return false
 }

 return {
  level,cardMarkup,dailyList,dailyMarkup,
  trophyEntries,cabinetSlots,achievements,unclaimedTrophyCount,
  trophyDetailMarkup,trophyMarkup:trophyDetailMarkup,
  sync,action,TROPHIES,CABINET_TROPHIES
 }
})();
