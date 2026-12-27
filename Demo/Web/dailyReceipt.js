'use strict';
// End-of-Day Studio Receipt: renders a shareable pixel thermal-paper summary
// of today's real work, cat companion and latest Polaroid.
window.DailyReceipt=(()=>{
 const root=document.createElement('section');
 root.id='dailyReceipt';root.hidden=true;
 root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
 root.setAttribute('aria-label','今日收工小票');
 document.body.append(root);

 const pad=n=>String(n).padStart(2,'0');
 const todayKey=(d=new Date())=>d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
 const dayFromEpoch=sec=>{const d=new Date(sec*1000);return todayKey(d)};
 const sourceLabels={codex:'Codex',antigravity:'Antigravity',cindy:'Cindy',deepseek:'DeepSeek'};

 function summarize(){
  const d=typeof data==='function'?data():{book:{},names:{}};
  const b=d.book||{};
  const now=new Date(),today=todayKey(now),hour=now.getHours();
  const parcels=(b.parcels||[]).filter(p=>p.at&&dayFromEpoch(p.at)===today);
  const bySource={},byStudio={};
  for(const p of parcels){
   const s=p.source||'codex';bySource[s]=(bySource[s]||0)+1;
   if(p.studio)byStudio[p.studio]=(byStudio[p.studio]||0)+1
  }
  const topProjects=Object.entries(byStudio).sort((a,c)=>c[1]-a[1]).slice(0,3)
   .map(([id,count])=>({name:typeof roomName==='function'?roomName(d,id):id,count}));
  const topSources=Object.entries(bySource).sort((a,c)=>c[1]-a[1])
   .map(([id,count])=>({name:sourceLabels[id]||id,count}));
  const rooms=['garden','cat','cafe','games','spa'].filter(k=>window.FloorShop?.owns?.(b,k)).length;
  const polaroids=b.polaroids||[];
  const shot=polaroids.findLast(p=>p.day===today)||polaroids.at(-1)||null;
  const sky=window.StudioGallery?.sky||{phase:'night',weather:'clear'};
  const phaseName=({dawn:'晨曦',day:'白昼',sunset:'黄昏',night:'夜晚'})[sky.phase]||'此刻';
  const weatherName=({clear:'晴',rain:'细雨',snow:'飘雪'})[sky.weather]||'晴';
  const catName=b.leisure?.catName||'年糕';
  let remark='今天也辛苦啦。楼上的热茶和沙发一直给你留着。';
  if(hour>=22||hour<5)remark='已经很晚了，楼下的电脑关掉吧，楼上热水还温着。';
  else if(parcels.length>=8)remark='今天这产出够吹一周的！今晚严禁在楼上再提需求。';
  else if(parcels.length>=3)remark='节奏很稳的一天。归档收工，上去摸两把'+catName+'吧。';
  else if(parcels.length===0)remark='没开工也没关系，上来吹吹风、听首曲子也算认真生活。';
  const growth=window.StudioGrowth?.level?.(b)||{lv:1,title:'刚租下的天台',claimedTrophies:0,activeDays:0};
  return {
   date:`${now.getFullYear()}.${pad(now.getMonth()+1)}.${pad(now.getDate())}`,
   time:`${pad(hour)}:${pad(now.getMinutes())}`,
   skyText:`${phaseName} · ${weatherName}`,
   studioLevel:`Lv.${growth.lv} ${growth.title}`,
   activeDays:growth.activeDays,
   claimedTrophies:growth.claimedTrophies,
   deliveries:parcels.length,
   earnedToday:parcels.length*10,
   totalParcels:(b.parcels||[]).length,
   credits:Number(b.credits)||0,
   rooms,
   polaroidCount:polaroids.length,
   shot,
   catName,
   topProjects,
   topSources,
   remark,
   isSim:typeof sim!=='undefined'&&!!sim
  }
 }

 function drawReceipt(canvas,info){
  const W=760,H=info.shot?1080:860;
  canvas.width=W;canvas.height=H;
  const g=canvas.getContext('2d');
  g.clearRect(0,0,W,H);

  // Paper body with serrated thermal-printer top & bottom edges
  const tooth=19,topY=16,botY=H-16;
  g.fillStyle='#fbf4e3';
  g.beginPath();
  g.moveTo(0,topY);
  for(let x=0;x<W;x+=tooth){g.lineTo(x+tooth/2,2);g.lineTo(x+tooth,topY)}
  g.lineTo(W,botY);
  for(let x=W;x>0;x-=tooth){g.lineTo(x-tooth/2,H-2);g.lineTo(x-tooth,botY)}
  g.closePath();
  g.fill();

  // Subtle warm paper grain stripes
  g.fillStyle='#ede1c533';
  for(let y=34;y<botY-10;y+=28)g.fillRect(28,y,W-56,1);

  const ink='#242138',sub='#6b647d',accent='#0d7a72',warm='#c46d1e';
  const padX=52;
  const dash=y=>{
   g.strokeStyle='#b9ab92';g.lineWidth=2;g.setLineDash([7,6]);
   g.beginPath();g.moveTo(padX,y);g.lineTo(W-padX,y);g.stroke();g.setLineDash([])
  };

  // Header
  let y=74;
  g.fillStyle=ink;g.font='700 32px -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
  g.textAlign='center';g.fillText('NEON STUDIO · 霓虹工作室',W/2,y);
  y+=34;
  g.fillStyle=sub;g.font='600 18px ui-monospace,SFMono-Regular,monospace';
  g.fillText(`RECEIPT  ${info.date}  ${info.time}  ·  ${info.skyText}`,W/2,y);
  y+=26;
  g.fillStyle=accent;g.font='700 17px -apple-system,sans-serif';
  g.fillText(`${info.studioLevel}  ·  已陪伴 ${info.activeDays} 天  ·  奖杯 ${info.claimedTrophies} 枚`,W/2,y);
  if(info.isSim){
   y+=24;g.fillStyle=warm;g.font='600 15px -apple-system,sans-serif';
   g.fillText('（模拟体验小票 · 非真实存档）',W/2,y)
  }
  y+=26;dash(y);

  // Core numbers grid (3 columns)
  y+=44;
  const stats=[
   ['今日交付',`${info.deliveries} 轮`,accent],
   ['今日积分',`+${info.earnedToday}`,warm],
   ['工作室余额',`${info.credits} 分`,ink]
  ];
  stats.forEach(([label,val,color],i)=>{
   const cx=padX+(W-padX*2)*(i+.5)/3;
   g.textAlign='center';
   g.fillStyle=sub;g.font='500 17px -apple-system,sans-serif';g.fillText(label,cx,y);
   g.fillStyle=color;g.font='700 34px ui-monospace,SFMono-Regular,monospace';g.fillText(val,cx,y+44)
  });
  y+=72;dash(y);

  // Detailed itemized lines
  const row=(left,right,color=ink)=>{
   y+=38;
   g.textAlign='left';g.fillStyle=sub;g.font='500 19px -apple-system,sans-serif';g.fillText(left,padX,y);
   g.textAlign='right';g.fillStyle=color;g.font='600 19px ui-monospace,-apple-system,sans-serif';g.fillText(right,W-padX,y)
  };
  const projText=info.topProjects.length?info.topProjects.map(p=>`${p.name}×${p.count}`).join(' · '):'今日暂未开工';
  row('今日活跃项目',projText.length>26?projText.slice(0,25)+'…':projText);
  const srcText=info.topSources.length?info.topSources.map(s=>`${s.name} ${s.count}`).join(' / '):'待命中';
  row('参与 AI 平台',srcText);
  row('累计完成交付',`${info.totalParcels} 轮`);
  row('已开放休息层',`${info.rooms} / 5 层 · 合影 ${info.polaroidCount} 张`);
  row('今日陪伴猫咪',`${info.catName}（在岗打呼噜中）`,accent);

  y+=30;dash(y);

  // Polaroid print preview + pixel cat cameo
  if(info.shot&&window.Polaroids?.paint){
   y+=132;
   g.save();
   g.translate(W/2-118,y);g.rotate(-0.045);g.scale(1.18,1.18);
   g.shadowColor='#241b2c38';g.shadowBlur=16;g.shadowOffsetY=6;
   window.Polaroids.paint(g,info.shot);
   g.restore();

   // Caption next to Polaroid
   g.textAlign='left';
   g.fillStyle=warm;g.font='700 16px ui-monospace,sans-serif';g.fillText('TODAY\'S MEMORY',W/2+20,y-48);
   g.fillStyle=ink;g.font='700 22px -apple-system,sans-serif';
   g.fillText(`${info.shot.a.name} ♥ ${info.shot.b.name}`,W/2+20,y-14);
   g.fillStyle=sub;g.font='500 16px -apple-system,sans-serif';
   g.fillText(window.Polaroids.rooms[info.shot.room]||'工作室',W/2+20,y+16);
   g.fillText(`${window.Polaroids.phases[info.shot.phase]||''} · ${window.Polaroids.weathers[info.shot.weather]||''}`,W/2+20,y+42);
   y+=112;
  }

  // Remark box with wrapped Chinese text
  y+=26;
  g.fillStyle='#f1e6cc';
  g.beginPath();g.roundRect(padX,y,W-padX*2,102,12);g.fill();
  g.strokeStyle='#d6c5a3';g.lineWidth=1.5;g.stroke();
  g.textAlign='left';g.fillStyle=accent;g.font='700 15px -apple-system,sans-serif';
  g.fillText('小满 & 小澈的收工留言',padX+20,y+30);
  g.fillStyle=ink;g.font='500 19px -apple-system,sans-serif';
  const maxChars=26,line1=info.remark.slice(0,maxChars),line2=info.remark.slice(maxChars);
  g.fillText(line1,padX+20,y+62);
  if(line2)g.fillText(line2,padX+20,y+88);

  // Draw cute pixel cat on the right side of the remark box if CatLounge is loaded
  if(window.CatLounge?.kitten){
   g.save();g.translate(W-padX-48,y+82);g.scale(0.85,0.85);g.imageSmoothingEnabled=false;
   window.CatLounge.kitten(g,1.4,{x:0,y:0,coat:'orange',right:-1,sleep:0,stride:0,hop:0,swipe:0,snuggle:.5,crouch:0,bat:0});
   g.restore()
  }

  // Decorative barcode footer
  y+=132;
  const barX=W/2-180,barW=360;
  g.fillStyle='#2b263d';
  let seed=info.deliveries*31+info.credits*7+17;
  for(let bx=barX;bx<barX+barW;){
   seed=(seed*1103515245+12345)&0x7fffffff;
   const w=2+(seed%5),gap=2+((seed>>4)%4);
   if(bx+w<=barX+barW)g.fillRect(bx,y,w,40);
   bx+=w+gap
  }
  g.textAlign='center';g.fillStyle=sub;g.font='600 14px ui-monospace,monospace';
  g.fillText('THANK YOU FOR WORKING & RESTING WELL · NEON STUDIO',W/2,y+64)
 }

 let lastCanvas=null,lastDate='';
 function open(){
  const menu=document.querySelector('#duplexMenu');if(menu)menu.open=false;
  window.StoryCampaign?.close?.();window.StudioGuide?.close?.();
  const info=summarize();lastDate=info.date.replaceAll('.','');
  root.innerHTML='<div class="receiptCard"><div class="receiptTop"><div><span>END OF DAY · 像素收工小票</span><h2>今日工作室小票</h2></div><button type="button" data-receipt="close" aria-label="关闭收工小票">×</button></div>'+
   '<div class="receiptPreviewWrap"><canvas class="receiptCanvas" aria-label="今日工作室收工小票"></canvas></div>'+
   '<div class="receiptBtns"><button type="button" class="primary" data-receipt="save">保存为图片 PNG</button><button type="button" class="secondary" data-receipt="copy">复制图片</button></div>'+
   '<p class="receiptFoot">小票仅汇总本机今日数据，可自由保存留念或分享。</p></div>';
  root.hidden=false;
  lastCanvas=root.querySelector('.receiptCanvas');
  drawReceipt(lastCanvas,info);
  window.StudioSFX?.play('page')
 }
 function close(){root.hidden=true;lastCanvas=null}
 function exportPng(mode){
  if(!lastCanvas)return;
  const dataUrl=lastCanvas.toDataURL('image/png');
  const native=window.webkit?.messageHandlers?.office;
  if(native){
   native.postMessage({action:mode==='copy'?'copyReceiptPng':'saveReceiptPng',value:dataUrl,name:`霓虹工作室-收工小票-${lastDate}.png`});
   window.StudioSFX?.play('shutter');
   return
  }
  if(mode==='copy'&&navigator.clipboard&&window.ClipboardItem){
   lastCanvas.toBlob(blob=>{
    if(!blob)return;
    navigator.clipboard.write([new ClipboardItem({'image/png':blob})])
     .then(()=>typeof toast==='function'&&toast('已复制小票图片到剪贴板'))
     .catch(()=>typeof toast==='function'&&toast('当前浏览器不支持复制图片，请点击保存'))
   },'image/png');
   return
  }
  const a=document.createElement('a');a.href=dataUrl;a.download=`霓虹工作室-收工小票-${lastDate}.png`;a.click();
  window.StudioSFX?.play('shutter');
  if(typeof toast==='function')toast('收工小票已开始下载')
 }

 root.addEventListener('click',e=>{
  if(e.target===root){close();return}
  const b=e.target.closest('[data-receipt]');if(!b)return;
  const act=b.dataset.receipt;
  if(act==='close')close();
  else if(act==='save')exportPng('save');
  else if(act==='copy')exportPng('copy')
 });
 window.addEventListener('keydown',e=>{
  if(!root.hidden&&e.key==='Escape'){e.preventDefault();close()}
 });
 window.receiptResult=(ok,msg)=>{if(typeof toast==='function')toast(msg||(ok?'操作完成':'操作未完成'))};

 function action(name){
  if(name==='receipt'){open();return true}
  if(name==='close'&&!root.hidden){close();return true}
  return false
 }
 return {open,close,action,summarize,isOpen:()=>!root.hidden}
})();
