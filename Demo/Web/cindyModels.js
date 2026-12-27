'use strict';

// The catalogue belongs to one open panel and one Cindy profile. Native
// replies have no request token, so never overlap a list, save or picker.
let cindyPicker=null,cindyRequest=null;
const hasCindyModels=s=>s?.cindyMode==='models'&&s.cindyUnified===true;
const cindyProfile=s=>hasCindyModels(s)?s.cindyProfile||'':null;
const cindyPage=40;
function cindyRouteNote(s){
 if(s.cindy)return '可邀请';
 return ({checking:'正在核对型号',PERMISSION_DENIED:'请在 Cindy 授权任务',CAPABILITY:'请检查 Cindy 版本和授权',
   MODEL:'请重新选择型号',SHARE:'请检查分享来源',ROUTE_UNAVAILABLE:'来源不可用，请重新选择',
   SELECTION:'请选择讨论模型',CATALOGUE:'暂时无法读取型号'})[s.cindyRoute]||'请检查模型及来源'
}
function cindyDetails(...parts){
 return [...new Set(parts.filter(Boolean).flatMap(part=>part.split(' · ')))].join(' · ')
}
function requestCindy(action,value=''){
 if(!bridge||sim||panel!=='cindyModels'||!cindyPicker||cindyRequest||
    cindyPicker.profile===null||cindyPicker.profile!==cindyProfile(live.discussionStatus))return;
 cindyRequest={token:cindyPicker.token,action,selection:live.discussionStatus.cindySelection};
 cindyPicker.error='';
 send(action,value)
}
function openCindyModels(){
 if(!bridge||sim||!hasCindyModels(live.discussionStatus))return;
 if(panel==='cindyModels'){
   if(cindyRequest)return;
   requestCindy('cindyModels');renderPanel(true);return
 }
 panel='cindyModels';renderPanel()
}
function chooseCindyModel(value){
 const p=cindyPicker;
 if(!p||sim||panel!=='cindyModels'||cindyRequest)return;
 let entry;
 try{entry=JSON.parse(value)}catch{return}
 const model=p.models.find(m=>m.key===entry?.key),effort=entry?.effort;
 if(!model||typeof effort!=='string'||effort!==''&&!model.efforts.some(e=>e.id===effort))return;
 if(model.key===p.activeKey&&(effort||model.defaultEffort)===p.activeEffort&&live.discussionStatus?.cindy)return;
 requestCindy('cindyModel',JSON.stringify({key:model.key,effort}));
 renderPanel(true)
}
function pickInCindy(){
 if(sim||panel!=='cindyModels'||!cindyPicker?.native||cindyRequest)return;
 requestCindy('cindyPick');renderPanel(true)
}

// Keep the real input (and the macOS input method's marked text), focused
// button and scrollbar intact during unrelated two-second floor changes.
function cindyPanelStable(keep){
 if(sim||panel!=='cindyModels'){cindyPicker=null;return false}
 const s=live.discussionStatus||{},profile=cindyProfile(s);
 if(!cindyPicker||cindyPicker.profile!==profile){
   cindyPicker={profile,token:{},selection:s.cindySelection,models:[],activeKey:'',activeEffort:s.cindyEffort||'',
      query:'',source:'',limit:cindyPage,showHidden:false,native:false,error:'',partial:false};
   requestCindy('cindyModels')
 }
 const p=cindyPicker;
 // cindySelection identifies a saved preference, not a catalogue entry.
 // A successful save and its heartbeat can arrive in either order.
 if(p.selection!==s.cindySelection){
   if(!p.awaitingHeartbeat&&!cindyRequest){
     p.activeKey='';p.activeEffort=s.cindyEffort||'';requestCindy('cindyModels')
   }
   p.selection=s.cindySelection;
   p.awaitingHeartbeat=false
 }
 const stamp=JSON.stringify([p.selection,s.cindy,s.cindyRoute,s.cindyLabel,s.cindySource,s.cindyModel,s.cindyEffort,cindyRequest?.action]);
 const stable=keep&&stamp===p.stamp;
 p.stamp=stamp;
 return stable
}
window.cindyModelFeed=report=>{
 const sent=cindyRequest,p=cindyPicker;
 if(!sent)return;
 cindyRequest=null;
 if(sim||panel!=='cindyModels'||!p)return;
 if(sent.token!==p.token||p.profile!==cindyProfile(live.discussionStatus)){
   requestCindy('cindyModels');renderPanel(true);return
 }
 p.error=report.error||'';
 if(report.saved)p.awaitingHeartbeat=p.selection===sent.selection;
 if(!p.error||report.models?.length){
   p.models=report.models||[];
   p.native=!!report.native;p.partial=!!report.partial;
   if(!p.models.some(m=>m.source===p.source))p.source='';
   p.activeKey=report.activeKey??p.activeKey;p.activeEffort=report.activeEffort??p.activeEffort
 }else if(report.native)p.native=true;
 p.stamp=null;
 renderPanel(true);
 if(report.saved)toast('Cindy 讨论模型已保存')
};

function cindyEffortName(m,id){
 return m?.efforts.find(e=>e.id===id)?.name||id||'默认'
}
function cindyModelCard(m,p){
 const chosen=m.key===p.activeKey;
 const button=(effort,label)=>{
   const selected=chosen&&(effort===p.activeEffort||!effort&&m.defaultEffort===p.activeEffort);
   const value=escapeText(JSON.stringify({key:m.key,effort}));
   return '<button class="gmChoice" data-do="cindyChoose" data-key="'+value+'" aria-pressed="'+selected+'" '+
     (cindyRequest?'disabled':'')+'>'+escapeText(label)+'</button>'
 };
 const detail=['供应商 '+(m.provider||'未标明'),'引擎 '+(m.agent||'未标明')].join(' · ');
 const basic=m.defaultEffort?'默认 · '+cindyEffortName(m,m.defaultEffort):m.efforts.length?'默认':chosen?'已选择':'使用此型号';
 return '<section class="cmCard'+(chosen?' cmSelected':'')+'">'+
   '<div class="cmTitle"><strong>'+escapeText(m.name||m.id)+'</strong>'+(chosen?'<span>已选</span>':'')+'</div>'+
   (m.id&&m.id!==m.name?'<code>'+escapeText(m.id)+'</code>':'')+
   '<p><b>'+escapeText(m.source||'来源未标明')+'</b>'+(m.visible===false?' · 已折叠':'')+'</p>'+
   '<p>'+escapeText(detail)+'</p>'+
   '<div class="cmEfforts" role="group" aria-label="'+escapeText((m.name||m.id)+' · '+m.source+' · 推理强度')+'">'+
     button('',basic)+m.efforts.filter(e=>e.id&&e.id!==m.defaultEffort).map(e=>button(e.id,e.name||e.id)).join('')+'</div></section>'
}
function cindyResults(p){
 const words=p.query.toLowerCase().split(/\s+/).filter(Boolean);
 const found=p.models.filter(m=>{
   if(p.source&&p.source!==m.source)return false;
   const text=[m.name,m.id,m.source,m.provider,m.agent].join(' ').toLowerCase();
   return words.every(word=>text.includes(word))
 });
 const folded=found.filter(m=>m.visible===false&&m.key!==p.activeKey);
 const shown=p.showHidden?found:found.filter(m=>m.visible!==false||m.key===p.activeKey);
 const toggle=folded.length?btn('cindyHidden',p.showHidden?'收起折叠项':'显示折叠项 · '+folded.length,'','link'):'';
 return '<div class="flex cmCount"><span role="status">'+shown.length+' 个型号</span><span class="spacer"></span>'+toggle+'</div>'+
   shown.slice(0,p.limit).map(m=>cindyModelCard(m,p)).join('')+
   (shown.length>p.limit?btn('cindyMore','查看更多 · 还有 '+(shown.length-p.limit)+' 个'):
    !shown.length?'<p class="chatNote">'+(folded.length?'匹配的型号已折叠。':'没有匹配的型号，请调整搜索词或来源。')+'</p>':'')
}
function cindyModelPanel(){
 const s=live.discussionStatus||{},p=cindyPicker;
 const back=btn('meetingModels','‹ 讨论模型','','link');
 if(p.profile===null)return back+'<p class="chatNote">Cindy 连接已变化。请检查当前账号的霓虹工作室插件。</p>';
 const active=p.models.find(m=>m.key===p.activeKey);
 const model=active?.name||s.cindyLabel||s.cindyModel||'尚未选择';
 const detail=cindyDetails(active?.source||s.cindySource,active?.provider,active?.agent,
   p.activeEffort?cindyEffortName(active,p.activeEffort):'');
 let html='<div class="flex gmTools">'+back+'<span class="spacer"></span>'+
   btn('cindyModels',icon('sync')+' 刷新型号','','link',!!cindyRequest)+'</div>'+
   '<div class="gmHeader cmCurrent"><span>讨论模型</span><b>'+escapeText(model)+
   (detail?'<small>'+escapeText(detail)+'</small>':'')+'</b></div>'+
   '<p>点选型号或推理强度即保存，下场讨论生效。同名型号请核对来源。</p>';
 if(p.native)html+=btn('cindyPick',icon('open')+' 在 Cindy 选择型号或智能路由','','link cmPick',!!cindyRequest);
 const warning=p.error||(!s.cindy?cindyRouteNote(s):'');
 if(warning)html+='<p class="gold" role="alert">'+escapeText(warning)+'</p>';
 if(p.partial)html+='<p class="gold">仅显示部分型号，请刷新或在 Cindy 中查看。</p>';
 if(cindyRequest)html+='<p role="status" class="cmBusy">'+
   (cindyRequest.action==='cindyPick'?'请在 Cindy 窗口中选择…':cindyRequest.action==='cindyModel'?'正在保存…':'正在读取当前账号的型号…')+'</p>';
 if(!p.models.length)return html+(!cindyRequest&&!warning?'<p class="chatNote">当前账号暂无可用型号。</p>':'');
 const sources=[...new Set(p.models.map(m=>m.source).filter(Boolean))];
 return html+'<div class="cmFilters"><input id="cindySearch" type="search" maxlength="120" autocomplete="off" '+
   'aria-label="搜索型号、供应商或引擎" placeholder="搜索型号、供应商或引擎" value="'+escapeText(p.query)+'">'+
   '<select id="cindySource" aria-label="按来源筛选"><option value="">全部来源</option>'+
   sources.map(source=>'<option value="'+escapeText(source)+'" '+(source===p.source?'selected':'')+'>'+escapeText(source)+'</option>').join('')+
   '</select></div><div id="cindyResults">'+cindyResults(p)+'</div>'
}
function filterCindy(field,value){
 const p=cindyPicker;
 if(!p||sim||panel!=='cindyModels')return;
 if(field==='more')p.limit+=cindyPage;
 else {
   if(field==='query')p.query=value;
   else if(field==='source')p.source=value;
   else p.showHidden=!p.showHidden;
   p.limit=cindyPage;
   if(field!=='hidden')$('#panel').scrollTop=0
 }
 const target=$('#cindyResults');
 if(target)target.innerHTML=cindyResults(p)
}
document.addEventListener('input',e=>{if(e.target.id==='cindySearch')filterCindy('query',e.target.value)});
document.addEventListener('change',e=>{if(e.target.id==='cindySource')filterCindy('source',e.target.value)});
