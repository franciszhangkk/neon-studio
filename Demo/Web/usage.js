'use strict';

// All daily figures arrive in one local-calendar snapshot. Selecting a day
// never rewinds the account balance, whose own observation time stays visible.
let usageData=null,usageDay='',usageDetail='',usageMore=false,usageBusy=false;
let usageTimer=0,usageMode='',usageTimeout=0,usageDelayed=false;
const usageNumber=n=>Number.isSafeInteger(n)&&n>=0?n.toLocaleString('en-US'):'—';
function usageStamp(at){
 const d=new Date(at*1000),now=new Date();
 const pad=n=>String(n).padStart(2,'0');
 const clock=pad(d.getHours())+':'+pad(d.getMinutes());
 return d.toDateString()===now.toDateString()?clock:(d.getMonth()+1)+'/'+d.getDate()+' '+clock
}
function usageRequest(mode){
 if(!bridge||sim)return;
 usageBusy=true;usageDelayed=false;
 clearTimeout(usageTimeout);
 usageTimeout=setTimeout(()=>{
   usageBusy=false;usageDelayed=true;
   if(usageMode)renderPanel(true)
 },23000);
 send('usage',mode)
}
function usageWatch(){
 const mode=sim?'':panel==='usage'?'open':panel==='manager'||panel==='person'&&tab==='work'?'local':'';
 if(mode===usageMode)return;
 clearTimeout(usageTimer);
 usageMode=mode;
 if(!mode||!bridge)return;
 const tick=()=>{
   if(usageMode!==mode)return;
   if(!document.hidden&&!usageBusy)usageRequest(mode);
   usageTimer=setTimeout(tick,60000)
 };
 // Switching from an employee to the full panel also requests the CLI balance.
 usageRequest(mode);
 usageTimer=setTimeout(tick,60000)
}
window.usageFeed=report=>{
 if(!report?.days?.length||!report.platforms)return;
 const wasToday=!usageDay||usageDay===usageData?.days.at(-1);
 usageData=report;
 if(wasToday||!report.days.includes(usageDay))usageDay=report.days.at(-1);
 usageBusy=!!report.busy;
 if(!usageBusy)clearTimeout(usageTimeout);
 usageDelayed=false;
 if(usageMode&&!sim)renderPanel(true)
};
function usageLink(p){
 if(sim||p.guest)return '';
 const today=usageData?.days.at(-1),r=usageData?.platforms[p.source];
 const value=p.manager?r?.days[today]:r?.threads[p.id]?.[today];
 const shown=value!=null?usageNumber(value)+' Token':usageBusy?'读取中…':'暂无记录';
 return `<button class="usageLink" data-do="usage" data-key="${p.source}">${icon('usage')}<span>${p.manager?'平台':'对话'}今日用量</span><b>${shown}</b>${icon('arrow')}</button>`
}
function usagePeople(source,record,count){
 const entries=Object.entries(record.threads).filter(([,v])=>v[usageDay]!=null)
    .map(([id,values])=>({id,value:values[usageDay]})).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
 const items=usageMore?entries:entries.slice(0,5);
 let body=items.map(({id,value})=>{
   const now=people.find(p=>p.id===id),old=live.book.parcels.find(p=>p.id===id);
   const who=now||{...employee(id),source};
   const where=now?.studio||old?.studio;
   const note=where?escapeText(roomName(live,where)):live.book.badges?.[id]!=null?'主对话':'助手';
   const inner=avatar(who)+`<b>${escapeText(who.name)}</b><span>${note}</span><strong>${usageNumber(value)}</strong>`;
   return now?`<button class="usageStaff" data-do="person" data-key="${escapeText(now.key)}">${inner}</button>`:`<div class="usageStaff">${inner}</div>`
 }).join('');
 if(entries.length>5)body+=btn('usageMore',usageMore?'收起名单':'查看全部 '+entries.length+' 位员工','','link');
 const rest=count-entries.reduce((s,e)=>s+e.value,0);
 if(rest>0)body+=`<div class="usageStaff"><span>其他本机记录</span><strong>${usageNumber(rest)}</strong></div>`;
 if(rest<0)body+='<p>平台日账和对话明细尚未同步，合计以日账为准。</p>';
 const cache=record.cached?.[usageDay];
 const part=cache!=null&&cache<=count?`<div class="usageParts"><div><span>其中缓存${source==='codex'?'读取':'读写'}</span><b>${usageNumber(cache)}</b></div><div><span>其余 Token</span><b>${usageNumber(count-cache)}</b></div></div>`:'';
 return `<div class="usageBreakdown">${part}${body||'<p>没有可对应到员工的记录</p>'}<p>${escapeText(record.tokenNote)}。每位员工按当天整段对话统计。</p></div>`
}
function usageCard(source,meta){
 const record=usageData.platforms[source];
 if(!record)return '';
 const {days,quotas,balanceNote,login}=record,count=days[usageDay];
 const expanded=usageDetail===source;
 const max=Math.max(1,...Object.values(days));
 const bars=usageData.days.map(d=>{
   const n=days[d],selected=usageDay===d;
   const pct=n?Math.max(9,Math.round(n/max*100)):0;
   return `<button data-do="usageDay" data-key="${d}" aria-pressed="${selected}" aria-label="${d} ${meta.title} ${usageNumber(n)} Token" title="${d} · ${usageNumber(n)}"><i class="${n==null?'missing':''}" style="height:${pct}%"></i></button>`
 }).join('');
 const header=`<div class="usageTop"><button data-do="usageDetail" data-key="${source}" aria-expanded="${expanded}">
   ${avatar({source,style:0,manager:true})}<div><b>${meta.title}</b>
   <strong>${count==null?'暂无记录':usageNumber(count)}</strong>${count==null?'':'<small> Token</small>'}</div>${icon('arrow')}</button>
   <div class="usageBars">${bars}</div></div>`;
 const current=quotas.filter(q=>!q.resetsAt||q.resetsAt>Date.now()/1000);
 const balance=current.map(q=>{
   const pct=q.fraction==null?null:Math.min(100,Math.max(0,q.fraction*100));
   const meter=pct==null?'':`<div class="usageMeter"><i style="width:${pct}%"></i></div>`;
   return `<div class="usageQuota${pct!=null&&pct<=10?' low':''}"><div><span>${escapeText(q.title)}</span>${meter}<b>${escapeText(q.value)}</b></div>
   <small>${q.resetsAt?usageStamp(q.resetsAt)+' 重置　':''}${usageStamp(q.asOf)} 记录</small></div>`
 }).join('');
 const note=quotas.length&&!current.length?'上次额度已过重置时间，请刷新':balanceNote;
 const showOrigin=source==='antigravity'&&current.length>0&&!login;
 const hint=count==null&&!Object.keys(days).length||record.tokenNote.includes('部分')?`<p>${escapeText(record.tokenNote)}</p>`:'';
 return `<section class="usageCard" style="--tint:${meta.color}">
   ${header}${expanded?usagePeople(source,record,count):hint}
   ${showOrigin?`<div class="usageNote"><span>${escapeText(note)}</span></div>`:''}
   ${balance}${showOrigin?'':`<div class="usageNote"><span>${escapeText(note||'')}</span>${login?btn('sources','去连接','','link'):''}</div>`}
 </section>`
}
function usagePanel(){
 if(sim)return showEmpty('usage','模拟回放不计用量','回到实况后可查看本机最近七天的记录。')+btn('usageLive','回到实况查看','','primary');
 if(!bridge)return showEmpty('usage','请打开 Mac 应用','用量数据只在本机读取。');
 const status=usageDelayed?'同步超时':usageBusy?'正在同步…':usageData?usageStamp(usageData.at)+' 已读取':'正在读取…';
 const toolbar=`<div class="usageToolbar"><b>近 7 天</b><span>${status}</span>${btn('usageRefresh',icon('sync')+'刷新','','link',usageBusy)}</div>`;
 if(!usageData)return toolbar+showEmpty('usage',usageDelayed?'暂时无法同步':'正在汇总本机用量','对话较多时首次读取可能需要几秒。');
 const dates=usageData.days.map((d,i)=>{
   const day=new Date(d+'T12:00:00');
   const label=i===6?'今天':i===5?'昨天':'周'+'日一二三四五六'[day.getDay()];
   return `<button aria-pressed="${d===usageDay}" data-do="usageDay" data-key="${d}"><span>${label}</span><b>${day.getMonth()+1}/${day.getDate()}</b></button>`
 }).join('');
 return toolbar+`<div class="usageDates">${dates}</div><div class="usageHelp">点平台看员工明细 · 余额始终显示最近读数</div>`+
  Object.entries(platforms).map(([id,meta])=>usageCard(id,meta)).join('')+
  '<p class="usageFoot">按本机日期汇总，含缓存。柱形按各平台的七天峰值缩放。缺少记录时不计作零。Token 数不等于实际扣费，游戏积分单独结算。</p>'
}
function usageAction(action,k){
 switch(action){
 case 'usageLive':act('replay');return act('usage');
 case 'usage':
   panel=panel==='usage'?'':'usage';usageDay=usageData?.days.at(-1)||'';
   usageDetail=k;usageMore=false;break;
 case 'usageDay':if(usageData?.days.includes(k)){usageDay=k;usageMore=false}break;
 case 'usageDetail':usageDetail=usageDetail===k?'':k;usageMore=false;break;
 case 'usageMore':usageMore=!usageMore;break;
 case 'usageRefresh':if(!usageBusy)usageRequest('refresh');break;
 }
 renderPanel(action!=='usage')
}
