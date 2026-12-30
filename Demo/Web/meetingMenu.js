'use strict';

// Only the switches in Automatic invitations can submit a change. The
// walkthrough reads the same directed rules but owns its own cast and floor.
function invitationPanel(ids, portrait, settings, lab=false){
 let host='', team=[], expanded='';
 const choices=from=>ids.filter(id=>id!==from);
 const permitted=from=>{
   const {inviteRules,inviteRulesError}=settings();
   if(inviteRulesError)return [];
   const row=inviteRules?.[from];
   return choices(from).filter(id=>row===undefined||row.includes(id))
 };
 const custom=()=>ids.some(id=>permitted(id).length!==ids.length-1);
 const count=()=>ids.reduce((sum,id)=>sum+permitted(id).length,0);
 const attr=(action,key)=>lab?`data-menu="${action}" data-value="${key}"`:`data-do="${action}" data-key="${key}"`;
 function rules(){
   if(settings().inviteRulesError)return '<div class="mt-rule-error" role="alert">邀请设置读取失败，已暂停邀请。请检查本机工作室的设置文件和目录权限。</div>';
   const total=count(),badge=total===0?'全部关闭':custom()?'已自定义':'全部互邀';
   const rows=ids.map(id=>{
     const allowed=permitted(id),name=meetingName(id),open=expanded===id;
     const text=allowed.length?'可邀请 '+allowed.map(meetingName).join('、'):'不发起邀请';
     const switches=choices(id).map(guest=>{
       const on=allowed.includes(guest),target=meetingName(guest);
       return `<button class="mt-permit" role="switch" aria-checked="${on}" aria-label="${name} 邀请 ${target}"
          ${attr('setInvitation',id+'/'+guest+'/'+(on?'no':'yes'))}>
         ${portrait(guest)}${target}<span class="mt-toggle"><i></i></span></button>`
     }).join('');
     return `<div class="mt-sender">
      <button class="mt-from" ${attr('inviteHost',id)} aria-expanded="${open}" aria-label="${name}，${text}">
       ${portrait(id)}<b>${name}</b><span class="mt-targets">${allowed.map(portrait).join('')}</span>
       <span class="mt-count">${allowed.length?allowed.length+' 位':'不发起'}</span>${icon('arrow')}
      </button>
      ${open?`<div class="mt-to" role="group" aria-label="${name} 的邀请对象">
        <div>${name} 可以邀请</div>${switches}
        <div>更改立即保存，不影响其他同事邀请 ${name}。</div>
       </div>`:''}</div>`
   }).join('');
   return `<section class="mt-rules">
    <div class="mt-heading ml-heading"><h3>谁可以邀请谁</h3><span class="mt-status ${total?'on':'warn'}">${badge}</span></div>
    <div class="mt-caption">所有已启用项目共用。点发起人，设置它能邀请的同事。</div>
    <div class="mt-senders">${rows}</div>
   </section>`
 }
 function expand(id){
   if(!ids.includes(id)||settings().inviteRulesError)return false;
   expanded=expanded===id?'':id;
   return true
 }
 function change(value){
   const [from,to,flag,...extra]=value.split('/');
   if(!expanded||expanded!==from||!choices(from).includes(to)||extra.length||
      settings().inviteRulesError||!['yes','no'].includes(flag))return;
   const selected=permitted(from);
   if(selected.includes(to)===(flag==='yes'))return;
   return {from,allowed:choices(from).filter(id=>id===to?flag==='yes':selected.includes(id))}
 }
 function select(id){
   if(!ids.includes(id))return;
   host=host===id?'':id;
   return true
 }
 function size(){
   return Math.min(2,host?permitted(host).length:Math.max(...ids.map(id=>permitted(id).length)))
 }
 function start(){
   const n=size();
   if(!n)return [];
   const hosts=host?[host]:ids.filter(id=>permitted(id).length>=n);
   team=[hosts[Math.floor(Math.random()*hosts.length)]];
   const pool=permitted(team[0]);
   while(team.length<=n)team.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
   host='';
   return team
 }
 function card(){
   const guests=host?permitted(host).map(meetingName):[];
   const members=ids.map(id=>{
     const name=meetingName(id);
     const action=attr('previewHost',id);
     return `<button class="mt-peer" ${action} aria-pressed="${host===id}" aria-label="查看 ${name} 发起邀请的示例">
       ${portrait(id)}<b>${name}</b></button>`
   }).join('');
   const targets=guests.length>1?guests.slice(0,-1).join('、')+' 或 '+guests.at(-1):guests[0];
   const summary=host?`<b>${meetingName(host)}</b> ${targets?'可邀请 '+targets:'暂不发起邀请'}`:
     custom()?'点头像查看邀请范围，前往「自动邀请」修改':'A 独立完成，B 请 1 位，C 依次请 2 位';
   return `<section class="mt-peers" aria-label="主员工互邀规则">
    <div class="mt-peers-title">
     <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg>
     ${custom()?'主员工邀请范围':'主员工可互相邀请'}<span>${host?'再点同一头像取消':'点头像看示例'}</span>
    </div>
    <div class="mt-peers-row" role="group" aria-label="选择演示发起人，仅影响试看">${members}</div>
    <div class="mt-peers-note" role="status">${summary}</div>
   </section>`
 }
 function intro(project){
   if(!size())return host?meetingName(host)+' 当前没有可邀请的同事。你可以在「自动邀请」里修改它的邀请范围。':'当前没有主员工可以发起邀请，请先设置邀请对象。';
   if(!host&&custom())return '接到任务的主员工只能邀请你允许的同事。点头像查看它可以邀请谁。';
   const where=project?'「'+escapeText(project)+'」':'已启用的项目';
   if(host==='gemini')return '在 Antigravity 中打开'+where+'；工作室识别主对话后，同一对话的新轮次可按项目许可发起讨论。';
   if(host==='cindy')return '在 Cindy 中打开'+where+'，使用霓虹工作室桥接插件 1.7.1 或更新版。启用项目后，在新轮次明确要求工作室复核。Cindy 自动受邀暂不可用。';
   if(host==='deepseek')return '在 DeepSeek Harness 中打开'+where+'，选择「霓虹工作室」预设；工作室识别主会话后，新轮次可按项目许可发起讨论。';
   if(host==='codex')return '在 Codex 中打开'+where+'；工作室识别主对话后，同一对话的新轮次可按项目许可发起讨论。';
   return '打开工作室并识别'+where+'的主对话后，同一对话的新轮次可按项目许可邀请其他平台的同事。'
 }
 const label=()=> (host?'试看 '+meetingName(host)+' 发起会议':size()===1?'试看双方会议':'试看三方会议')+'<span> · 不消耗额度</span>';
 return {rules,expand,change,custom,count,size,select,start,card,intro,label,get team(){return team},clear(){host=''}}
}

// The launcher reads local task connectivity. Guest readiness comes from
// discussionStatus separately, since a CLI login may differ from the desktop.
const meetingMenu=(()=>{
 const providers=Object.keys(platforms).map(id=>id==='antigravity'?'gemini':id);
 const looks={codex:0,gemini:1,cindy:3,deepseek:2};
 const tabs=[['meetings','会议动态'],['invites','自动邀请'],['meetingModels','讨论模型']];
 const localPages=['sources','sourceAdd','sourceDetail'];
 let detailID='', origin='sources', detailAdvanced=false, projectID='', projectDraft=null, pendingPolicy=null;
 const face=id=>avatar({source:discussionSource(id),style:looks[id]??0});
 const demo=invitationPanel(providers,face,()=>current());
 const arrow=()=>icon('arrow');
 const help=t=>`<p class="mt-help">${t}</p>`;
 const tag=(t,kind='')=>`<span class="mt-status ${kind}">${t}</span>`;
 const heading=(t,extra='')=>`<div class="mt-heading"><h3>${t}</h3>${extra}</div>`;
 const muted=id=>live.disabledSources?.includes(id);
 const online=id=>!muted(id)&&!!live.online?.includes(id);
 const connected=()=>Object.keys(platforms).filter(online);
 const current=()=>live.discussionStatus||{};
 const geminiReady=s=>s.gemini&&!usageData?.platforms?.antigravity?.login;
 const roomPage=()=>['conferenceList','conference','invites','strategy','strategyTrial','meetingModels'].includes(panel)||
   panel==='common'&&plan.commons.some(c=>c.id===meetingKey&&c.conference);
 const localPage=()=>localPages.includes(panel);
 function nav(){
   const active=['strategy','strategyTrial'].includes(panel)?'invites':['invites','meetingModels'].includes(panel)?panel:'meetings';
   return `<div class="mt-tabs" role="group" aria-label="会议室栏目">${tabs.map(([id,title])=>
    `<button data-do="${id}" aria-pressed="${active===id}">${title}</button>`).join('')}</div>`
 }
 const authorized=p=>p.connectorInstalled&&p.policy?.enabled===true;
 const canEnable=(p,c)=>c.runtimeRunning!==false&&p.connectorReady!==false;
 const readyForInvite=(p,c)=>p.active&&canEnable(p,c)&&
   Object.values(p.policy?.invitations||{}).some(guests=>guests.some(id=>c.guestProviders?.includes(id)));
 function activity(){
   const c=current().collaboration,enabled=c?.projects?.filter(authorized)||[];
   const title=enabled.length?'项目 AI 协作 · 自动邀请已授权':'按项目开启自动邀请';
   const detail=enabled.length?(enabled.some(p=>readyForInvite(p,c))?'想请同事复核时，在主对话说「请用霓虹工作室复核这个方案」。日常对话无需调用工作室。':'授权已保存，协作尚未就绪。请在自动邀请中查看项目状态。基础监控正常工作。'):
     '已有任务和助手会自动显示。跨平台邀请需要你单独选择项目和参与范围。手动交接与派工在项目档案室单独授权。';
   return `<section class="mt-invite"><h2>${title}</h2><p>${detail}</p>${demo.card()}
    ${btn('invites',enabled.length?'管理自动邀请 · '+enabled.length+' 个项目':'选择自动邀请范围','','mt-main')}
    ${demo.size()?btn('meetingGuide',icon('play')+' '+demo.label(),'','mt-link mt-try'):''}</section>`
 }
 const projectEntry=id=>current().collaboration?.projects?.find(p=>p.id===id);
 function loadProject(p){
   projectID=p?.id||'';
   pendingPolicy=null;
   if(!p){projectDraft=null;return}
   const policy=p.policy;
   projectDraft={expected_revision:policy?.revision||0,
     participants:(policy?.participants||providers).filter(id=>id!=='cindy'),conditions:[...(policy?.conditions||['choice','verify','coupled'])],
     confirm:policy?.confirm===true};
 }
 function editProject(id){
   const p=projectEntry(id);
   if(sim||!p?.connectorInstalled)return;
   loadProject(projectID===id?null:p);
   renderPanel(true)
 }
 function updateConnector(action,id){
   const c=current().collaboration;
   if(sim||!bridge||!c||c.busy||action==='installProjectConnector'&&c.runtimeRunning===false)return;
   if(projectID===id)loadProject(null);
   send(action,id)
 }
 // Accept only the exact policy just submitted. A different revision or
 // different contents must keep the conflict warning and the user's draft.
 function syncProject(c){
   if(!projectDraft||c.busy)return;
   const p=projectEntry(projectID);
   if(!p?.connectorInstalled){loadProject(null);return}
   const saved=p.policy,submitted=pendingPolicy;
   if(!submitted||saved?.revision===submitted.expected_revision)return;
   pendingPolicy=null;
   const same=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((id,i)=>b[i]===id);
   if(saved?.revision===submitted.expected_revision+1&&saved.enabled===submitted.enabled&&saved.confirm===submitted.confirm&&
      same(submitted.participants,saved.participants)&&same(submitted.conditions,saved.conditions)&&
      submitted.participants.every(id=>same(submitted.invitations[id],saved.invitations?.[id])))loadProject(p)
 }
 const presets={
   calm:['choice'],
   balanced:['choice','verify','coupled'],
   active:['choice','verify','coupled','explore']
 };
 function presetName(conds){
   const key=[...new Set(conds)].sort().join(',');
   for(const [name,list] of Object.entries(presets))if([...list].sort().join(',')===key)return name;
   return 'custom'
 }
 function projectSetting(value){
   if(sim||panel!=='invites'||!projectDraft||current().collaboration?.busy)return;
   const [kind,item,...rest]=value.split('/');
   if(rest.length)return;
   if(kind==='participant'&&providers.includes(item)&&item!=='cindy'){
     const selected=projectDraft.participants;
     projectDraft.participants=selected.includes(item)?selected.filter(p=>p!==item):[...selected,item]
   }else if(kind==='preset'&&presets[item]){
     projectDraft.conditions=[...presets[item]]
   }else if(kind==='condition'&&['choice','verify','coupled','explore'].includes(item)){
     const selected=projectDraft.conditions;
     projectDraft.conditions=selected.includes(item)?selected.filter(p=>p!==item):[...selected,item]
   }else if(kind==='confirm'&&item==='toggle')projectDraft.confirm=!projectDraft.confirm;
   else return;
   renderPanel(true)
 }
 function saveProject(value){
   const p=projectEntry(projectID),c=current().collaboration;
   if(sim||!bridge||panel!=='invites'||!p?.connectorInstalled||!projectDraft||c.busy||
      ['invalid','unavailable'].includes(p.policyStatus)||
      (p.policy?.revision||0)!==projectDraft.expected_revision||!['on','off'].includes(value))return;
   const selected=providers.filter(id=>id!=='cindy'&&projectDraft.participants.includes(id));
   if(value==='on'&&(!canEnable(p,c)||selected.length<2))return;
   if(value==='off'&&!authorized(p))return;
   // Disabling does not save any unconfirmed edits to the invitation scope.
   const settings=value==='off'?{enabled:false,expected_revision:p.policy.revision,participants:p.policy.participants,
     invitations:p.policy.invitations,conditions:p.policy.conditions,confirm:p.policy.confirm}:
     {...projectDraft,enabled:true,participants:selected,
     invitations:Object.fromEntries(selected.map(host=>[host,selected.filter(peer=>peer!==host)]))};
   pendingPolicy=settings;
   send('setProjectCollaboration',JSON.stringify({id:p.id,settings}))
 }
 function editor(p,c){
   if(projectID!==p.id||!projectDraft)return '';
   const stale=(p.policy?.revision||0)!==projectDraft.expected_revision;
   const invalid=['invalid','unavailable'].includes(p.policyStatus);
   const toggles=providers.map(id=>`<button class="mt-permit mt-platform-choice" role="switch" aria-label="${meetingName(id)} 参与协作" aria-checked="${projectDraft.participants.includes(id)}" data-do="projectSetting" data-key="participant/${id}"${id==='cindy'?' disabled aria-disabled="true"':''}>
      ${face(id)}<span class="mt-choice-copy"><strong>${meetingName(id)}</strong>${id==='cindy'?'<small>暂不可用</small>':c.guestProviders?.includes(id)?'':'<small>受邀未就绪</small>'}</span><span class="mt-toggle" aria-hidden="true"><i></i></span></button>`).join('');
   const labels={choice:'方案有取舍',verify:'缺少可靠验证',coupled:'多项决策相互制约',explore:'探索备选方案'};
   const mode=presetName(projectDraft.conditions);
   const modeButtons=[['calm','保守','仅重大取舍'],['balanced','平衡','推荐默认'],['active','积极','多探索方案']].map(([id,name,sub])=>
     `<button class="mt-preset-btn" aria-pressed="${mode===id}" data-do="projectSetting" data-key="preset/${id}"><b>${name}</b><small>${sub}</small></button>`).join('');
   const conditions=Object.entries(labels).map(([id,label])=>`<button class="mt-permit mt-condition-choice" role="switch" aria-checked="${projectDraft.conditions.includes(id)}" data-do="projectSetting" data-key="condition/${id}"><span>${label}</span><span class="mt-toggle" aria-hidden="true"><i></i></span></button>`).join('');
   const unavailable=projectDraft.participants.filter(id=>!c.guestProviders?.includes(id));
   return `<section class="mt-rules mt-project-editor" aria-label="${escapeText(p.name)} 的协作设置">`+
     `<div class="mt-setting-section">${heading('1. 参与平台',tag('已选 '+projectDraft.participants.length+' 个'))}<p class="mt-setting-caption">至少选 2 个平台。你提出复核要求后，主员工可邀请其他已选平台。</p><div class="mt-platform-grid">${toggles}</div></div>`+
     `<div class="mt-setting-section">${heading('2. 复核频率',tag(mode==='custom'?'自定义':({calm:'保守',balanced:'平衡',active:'积极'})[mode]))}<div class="mt-preset-row" role="group" aria-label="复核频率预设">${modeButtons}</div>`+
     `<details class="mt-policy-note mt-custom-conds"><summary>细调触发条件（已选 ${projectDraft.conditions.length}/4）</summary><div class="mt-condition-list">${conditions}</div></details></div>`+
     `<div class="mt-setting-section">${heading('3. 确认方式')}<button class="mt-permit mt-confirm-choice" role="switch" aria-checked="${projectDraft.confirm}" data-do="projectSetting" data-key="confirm/toggle"><span class="mt-choice-copy"><strong>每场开会前先问我</strong><small>${projectDraft.confirm?'你确认后，才会发出本次邀请。':'关闭时，你提出复核要求后，主员工可按项目设置直接邀请。'}</small></span><span class="mt-toggle" aria-hidden="true"><i></i></span></button></div>`+
     (unavailable.length?help(unavailable.map(meetingName).join('、')+' 的受邀执行尚未就绪；其他已就绪平台仍可协作。'):'')+
     (stale?help('项目设置已在别处更新，请关闭并重新打开本项目设置。'):'')+
     (invalid?help('项目协作设置无法验证，已禁止邀请；请先检查本机设置文件，工作室不会覆盖未知的授权。'):'')+
     (p.connectorReady===false?help('连接器尚未恢复。请先检查项目配置，重新安装后需再次开启自动邀请。')+
       btn('installProjectConnector','重新安装高级连接器',p.id,'mt-link',c.busy||c.runtimeRunning===false):'')+
     '<div class="mt-policy-actions">'+btn('saveProjectPolicy','保存并开启 AI 协作','on','mt-main',c.busy||stale||invalid||!canEnable(p,c)||projectDraft.participants.length<2)+
     (authorized(p)?btn('saveProjectPolicy','关闭此项目 AI 协作','off','mt-muted',c.busy||stale||invalid):'')+
     '</div><details class="mt-connector-options"><summary>高级说明与连接器管理</summary>'+
     help('采用互邀模板：所选平台的主任务可邀请其他所选平台；子任务和受邀者不能继续拉人。只发送公开摘要，可能消耗受邀账号额度。')+
     help('卸载连接器会关闭本项目协作并保留参与范围，基础任务监控不受影响。')+
     btn('removeProjectConnector','卸载本项目高级连接器',p.id,'mt-link',c.busy)+'</details></section>'
 }
 function invites(){
   const c=current().collaboration;
   if(!c)return help('正在读取项目设置…');
   syncProject(c);
   const order=(a,b)=>a.name.localeCompare(b.name,'zh-CN')||a.studio.localeCompare(b.studio);
   const rows=[...c.projects.slice().sort(order),...c.suggested.slice().sort(order)];
   const n=c.projects.filter(authorized).length;
   return heading('项目 AI 协作 · 自动邀请',tag(n+' 个已授权',c.projects.some(p=>readyForInvite(p,c))?'on':''))+
     help('只有你明确要求用工作室复核时，主员工才按项目设置邀请同事。手动交接与派工请在「项目档案室」单独授权。')+
     `<div class="mt-runtime-pill ${c.runtimeRunning?'on':'warn'}">${c.runtimeRunning?'协作服务运行中 · 收起到菜单栏仍可协作':escapeText(c.runtimeMessage||'协作服务尚未就绪 · 基础监控正常工作')}</div>`+
     rows.map((p,i)=>{
       const style=live.book.themes?.[p.studio]??i%5;
       const unavailable=authorized(p)?!readyForInvite(p,c):p.connectorReady===false;
       const state=p.connectorInstalled?(['invalid','unavailable'].includes(p.policyStatus)?'自动邀请设置不可读 · 已禁止邀请':
         (authorized(p)?'自动邀请已授权':'自动邀请未开启')+(unavailable?' · 未就绪':'')):p.legacy?'旧连接器待迁移':'高级连接器未安装';
       const action=p.connectorInstalled?'editProjectCollaboration':'installProjectConnector';
       const label=p.connectorInstalled?'设置协作':p.legacy?'迁移高级连接器':'安装高级连接器';
       return `<div class="mt-project"><i class="tile t${Number(style)}"></i><div><strong>${escapeText(p.name)}</strong><small>${escapeText(p.parent)} · ${state}</small></div>`+
         btn(action,label,p.id||p.studio,'mt-small',c.busy||!p.connectorInstalled&&c.runtimeRunning===false,label+' '+p.parent+' / '+p.name)+'</div>'+
         (p.migrationError?help(escapeText(p.migrationError)):'')+(p.connectorInstalled?editor(p,c):'')
     }).join('')+
     btn('installProjectConnector',c.busy?'正在更新…':'选择其他项目…','','mt-link',c.busy||c.runtimeRunning===false)+
     (c.message?'<p class="gold" role="status">'+escapeText(c.message)+'</p>':'')+
     '<details class="mt-policy-note"><summary>基础监控与协作边界说明</summary>'+
     help('基础监控只读取本机任务，无需安装连接器。启动时，工作室会清理可核验的旧版 AGENTS 规则，保留你修改过的内容。')+
     help('启动、重开或刚识别会话时，当前轮次先建立基线，同一会话的后续新轮次才可申请邀请。')+
     help('正常退出时，工作室会移除项目中的连接器注册。重开后恢复已授权的注册。请重新加载旧会话或新开主对话，避免沿用旧规则。')+'</details>'
 }
 function models(){
   const s=current(),legacy=s.cindyMode==='opus',available=hasCindyModels(s);
   const opusNote=({ready:'Opus 5.5 · 已找到分享',checking:'正在核对分享',SHARE:'请检查 Claude-UG 分享',
      MODEL:'分享中未找到 Opus 5.5',PERMISSION_DENIED:'请在 Cindy 授权任务',CAPABILITY:'请检查 Cindy 版本及授权'})[s.cindyRoute]||'暂时无法核对分享';
   function card(id,model,note,action,cls=''){
     const title=meetingName(id);
     const detail=face(id)+'<div><strong>'+title+'</strong><p>'+escapeText(model)+'</p><small>'+escapeText(note)+'</small></div>';
     return action?btn(action,detail+arrow(),action==='sourceAdvanced'?discussionSource(id):'','mt-model '+cls,false,
       title+(action==='sourceAdvanced'?' 高级操作':' 讨论模型')+' · '+model+' · '+note):'<div class="mt-model">'+detail+tag('默认')+'</div>'
   }
   const gemini=s.geminiModelError?'请重新选择':s.geminiModel?geminiTitle(s.geminiModel):'自动选择';
   const choice=cindyDetails(s.cindyLabel||s.cindyModel||'选择型号',s.cindyEffort);
   const cindyHint=available?cindyDetails(s.cindySource,!s.cindy?cindyRouteNote(s):'')||'当前 Cindy 账号':
     legacy?opusNote:s.cindy?'快问快答 · 更新插件后可选型号':'前往高级操作检查插件';
   return heading('下场讨论使用的模型')+
    card('codex','跟随 Codex','使用本机 CLI 的默认设置')+
    card('gemini',geminiReady(s)?gemini:'需要登录 Gemini',geminiReady(s)?'Google 账号':'前往高级操作',
      geminiReady(s)?'geminiModels':'sourceAdvanced','geminiLink')+
    card('cindy','自动受邀暂不可用',(available?'已存型号：'+choice+' · ':'')+cindyHint,available?'cindyModels':'sourceAdvanced','cindyLink')+
    (platforms.deepseek?card('deepseek',s.deepseek?s.deepseekModel||'deepseek-flash':'待登录',s.deepseek?'Harness CLI · 使用账号额度':'请在 Harness 桌面版登录','deepseekOpen'):'')+
    help('仅影响下场受邀发言，本场追问沿用原型号。日常工作仍用各自应用里的模型。')+
    help('Cindy 的已存型号和手动功能继续保留，自动受邀尚未开放。仅安装插件不会授予项目协作许可。')
 }
 function sourceState(id){
   if(muted(id))return {label:'已断开',note:'已主动停止读取本机任务',kind:'warn'};
   // Some older readers mix an optional approval bridge warning into notes.
   // It is not a task-reading failure and belongs to advanced operations only.
   const raw=live.notes?.[id];
   const note=typeof raw==='string'&&raw!=='未接入 Cindy 审批事件'?raw:'';
   if(!online(id))return {label:note&&!note.startsWith('未找到')?'读取异常':'尚未识别',
     note:note||'尚未读取到本机任务记录',kind:'warn'};
   const active=(live.rows||[]).filter(r=>r.source===id&&['working','waiting'].includes(r.state));
   const guests=active.filter(r=>r.guest).length;
   const main=active.filter(r=>!r.guest&&!r.parent).length,helpers=active.length-main-guests;
   return {label:active.length?'工作中':'当前空闲',
     note:note|| (active.length?main+' 个主任务 · '+helpers+' 位助手'+(guests?' · '+guests+' 位受邀同事':''):'本机任务记录可读取'),kind:'on'}
 }
 function sourceRow(id){
   const {label,note,kind}=sourceState(id);
   return `<div class="source" data-source="${id}">${btn('sourceDetail',
    face(id==='antigravity'?'gemini':id)+`<div><strong>${platforms[id].title}</strong><small>${escapeText(note)}</small></div>`+
    tag(label,kind)+arrow(),id,'mt-source')}</div>`
 }
 // Older plugins can host discussions without permission to dispatch tasks.
 const pluginReady=s=>s.cindyInitiator&&s.cindyDispatch&&s.cindyListenerRequired;
 const pluginPresent=s=>s.cindyMode||s.cindyUnified||s.cindyInitiator;
 const canSetupCindy=()=>!sim&&!muted('cindy')&&!pluginReady(current())&&
   panel==='sourceDetail'&&detailID==='cindy'&&detailAdvanced;
 function pluginAction(s){
   if(pluginReady(s))return btn('refresh','重新检测插件','','mt-main');
   return btn('cindySetup',pluginPresent(s)?'更新霓虹工作室插件':'导入霓虹工作室插件','','mt-main')
 }
 function sources(){
   const adding=panel==='sourceAdd';
   const rows=Object.keys(platforms).map(sourceRow).join('');
   if(adding)return btn('sources','‹ 本机连接','','mt-link')+heading('选择本机应用')+rows+
     help('工作室自动读取支持的本机任务。已有 Agent 无需重新接入；此前主动断开的平台可在详情恢复读取。');
   return `<div class="mt-flex mt-connect"><strong>已识别 ${connected().length} 个平台</strong><span class="spacer"></span>${btn('refresh',icon('sync')+' 重新检测','','mt-link')}</div>`+
     rows+btn('sourceAdd',icon('plus')+' 查看支持的 Agent','','mt-main')+
     (sim?help('模拟回放中，退出后可管理本机连接。')+btn('replay','退出回放','','mt-link'):'')+
     help('打开工作室即可监控已有的本机任务，无需重新接入。高级操作可在平台详情中按需设置。')+
     help('点员工或交付后才读取原对话。Antigravity 部分记录只有状态，授权辅助功能后可定位到主对话。')
 }
 function detail(){
   const id=detailID,s=current(),ok=online(id),off=muted(id);
   const back=({meetingModels:'讨论模型',invites:'自动邀请',sourceAdd:'支持的本机 Agent'})[origin]||'本机连接';
   const state=sourceState(id);
   const line=(title,value)=>`<div class="mt-line"><strong>${title}</strong><span>${value}</span></div>`;
   let body=btn(origin,'‹ '+back,'','mt-link')+
    `<div class="mt-picker">${face(id==='antigravity'?'gemini':id)}<strong>${platforms[id].title}</strong><span class="spacer"></span>${tag(state.label,state.kind)}</div>`;
   if(sim)return body+btn('replay','退出回放以管理连接','','mt-main');
   if(off)return body+help('已按你的选择停止读取此应用的本机任务。')+btn('connectSource','恢复读取 '+platforms[id].title,id,'mt-main');
   body+=heading('本机任务监控')+line('任务记录',ok?'读取正常':'尚未读取')+help(escapeText(state.note))+
     help('已有任务会自动显示，助手分工也会一起呈现。')+
     btn('refresh','重新检测 '+platforms[id].title,'','mt-main')+
     `<button data-do="sourceAdvanced" data-key="${id}" class="mt-link" aria-expanded="${detailAdvanced}">${detailAdvanced?'收起':'展开'}高级操作 · 会议、派工与审批${arrow()}</button>`;
   if(detailAdvanced){
    body+=heading('高级操作')+help('按需要设置会议发言、派工或审批。基础任务监控独立运行。');
    if(id==='antigravity')body+=line('Gemini 账号',geminiReady(s)?'已登录':'需登录')+
     btn('geminiLogin',s.gemini?'重新登录 Gemini':'登录 Gemini','','mt-main')+help('会议室和用量面板共用这次 Gemini 登录。');
    else if(id==='cindy')body+=line('审批提醒',live.cindyBridge?'已接入':'未接入')+
     line('霓虹工作室插件',pluginReady(s)?'已启用':s.cindyInitiator&&!s.cindyDispatch?'派工需更新':pluginPresent(s)?'需要更新':'等待接入')+
     pluginAction(s)+(pluginPresent(s)&&!pluginReady(s)?btn('showCindyPackage','显示更新包','','mt-link'):'')+
     help('自动派工需要 Cindy 的目标投递权限。请在 Cindy 确认插件权限并处理审批。');
    else if(id==='deepseek')body+=line('会议发言',s.deepseek?'CLI · 使用桌面账号':'请登录桌面账号')+
     btn('deepseekOpen',s.deepseek?'打开 Harness 桌面版':'登录 Harness 桌面版','','mt-main')+
     help('受邀时通过 Harness CLI 单独发言，使用桌面账号额度。要发起讨论，请在已启用自动邀请的项目中新建会话，选择「霓虹工作室」预设。');
    else {
    const approvals=live.codexDesktopApprovals||{},connected=approvals.connected>0;
    body+=line('原对话审批',connected?'实验连接已就绪':approvals.connecting>0?'正在连接':'未连接')+
      help(connected?'已启用项目的受支持审批会出现在员工卡片；Codex 中仍可处理同一请求。':
        '结束正在运行的任务并完全退出 Codex 后，可用实验启动器重新打开。已挂起的审批不会迁移。')+
      btn('showCodexApprovalLauncher','显示实验启动器','','mt-link');
    }
    body+=btn('meetingModels','设置讨论模型'+arrow(),'','mt-link');
   }
   return body+btn('disconnectSource','断开本机任务连接',id,'mt-muted mt-mid')+
     help('断开只停止读取此应用的本机任务，保留登录、历史记录和项目邀请设置。')
 }
 // The tutorial owns an isolated floor. It never submits a question or setup request.
 function play(stage=1){
   if(stage===1&&!demo.size())return;
   if(stage===2&&demo.team.length===2)stage=3;
   clearTimeout(replayTimer);
   if(stage===1){demoFloor=new FloorPlan();$('#toast').hidden=true}
   const [host,first,second]=stage===1?demo.start():demo.team,at=Date.now()/1000;
   const guests=stage===1||!second?[first]:[first,second];
   const text=['这次更新会改变存档方式。我打算弹窗提醒所有人，有什么风险？',
     '弹窗会打断游戏。可以在进入游戏前提醒，先让玩家备份。',
     '还要考虑老存档。先自动备份，迁移失败时允许恢复。',
     '采用进入游戏前提醒、自动备份和失败恢复。先小范围验证，再全量上线。'];
   const d={id:'guide',host,provider:first,guests,target:guests.at(-1),mode:second?'C':'B',state:stage===3?'closed':'replied',at,
     topic:'升级存档时，怎样避免玩家丢失进度？',guestIDs:Object.fromEntries(guests.map(id=>[id,'guide-'+id])),
     messages:[host,first,second,host].slice(0,stage+1).map((speaker,i)=>({speaker,text:text[i],at})).filter(m=>m.speaker)};
   const row={id:'lead',source:discussionSource(host),studio:'play',parent:'',turn:'lead',start:at,at,state:'working',step:'讨论存档升级方案',log:[]};
   const rows=[{...row,discussion:d},...guests.map(id=>({...row,id:d.guestIDs[id],source:discussionSource(id),
     parent:row.id,guest:id,state:stage===3?'done':'working'}))];
   sim={guide:stage,staff:new Map(),names:{play:'像素城计划'},rows,
     book:{...blank(),recent:['play'],themes:{play:0},looks:Object.fromEntries(rows.map(r=>[r.id,looks[r.guest||host]]))}};
   panel='';render();scene.zoom('meetings');openDiscussion('lead/lead')
 }
 function guide(d){
   const stage=sim.guide,pair=demo.team.length===2;
   const reason=['','主员工先请一位同事复核','任务重要且复杂，再听取第二位意见','主员工综合意见，给出结论'][stage];
   const chat=d.messages.map(({speaker,text},i)=>
     `<div class="mt-speech">${face(speaker)}<div><strong style="color:${platforms[discussionSource(speaker)].color}">${meetingName(speaker)}</strong><small>${i===0?'发起人':speaker===d.host?'结论':'受邀同事'}</small><p>${escapeText(text)}</p></div></div>`).join('');
   return `<div class="mt-flex mt-demo-head">${tag('演示 '+(pair?Math.min(stage,2)+' / 2':stage+' / 3'),'on')}<small>不消耗额度</small><span class="spacer"></span>${btn('exitGuide','退出演示','','mt-link')}</div>
     <section class="mt-room mt-demo">
      <div class="mt-flex mt-team">${[d.host,...d.guests].map(face).join('')}<small>${meetingName(d.host)} 邀请了 ${d.guests.map(meetingName).join(' 和 ')}</small></div>
      <h2>${d.topic}</h2><div class="mt-chat" role="log">${chat}</div>
     </section>
     <div class="mt-progress" aria-live="polite"><p>${reason}</p>
       ${btn(stage===3?'exitGuide':'nextGuide',(stage===3?'返回会议动态':(pair||stage===2)?'查看结论':'继续演示')+arrow(),'','mt-main')}
       ${stage===3?btn('invites','设置自动邀请','','mt-link mt-try'):''}</div>`
 }
 return {nav,localPage,roomPage,activity,invites,models,sources,detail,connected,play,guide,canSetupCindy,editProject,projectSetting,saveProject,updateConnector,
   previewHost(id){
    if(!demo.select(id))return;
    renderPanel(true);
    $('#panel [data-do=previewHost][data-key="'+id+'"]')?.focus?.({preventScroll:true})
   },
   clearPreview:demo.clear,
   expand(id){
    if(panel!=='invites'||sim||!demo.expand(id))return;
    renderPanel(true);
    const button=$('#panel [data-do=inviteHost][data-key="'+id+'"]');
    button?.focus?.({preventScroll:true});
    button?.parentElement?.scrollIntoView?.({block:'nearest'})
   },
   setInvitation(value){
    return; // Legacy global directions are no longer a writable authorization path.
   },
   inspect(id,advanced=false){
    if(!Object.hasOwn(platforms,id))return;
    detailID=id;detailAdvanced=advanced;
    if(panel!=='sourceDetail')origin=['sources','sourceAdd','meetingModels','invites'].includes(panel)?panel:'sources';
    panel='sourceDetail';renderPanel()
   },
   advanced(id){
    if(sim||!Object.hasOwn(platforms,id))return;
    if(panel==='sourceDetail'&&detailID===id){detailAdvanced=!detailAdvanced;renderPanel()}
    else this.inspect(id,true)
   },
   toggle(action,id){
    if(panel!=='sourceDetail'||id!==detailID||sim||!bridge)return;
    send(action,id);
    toast(action==='connectSource'?'正在连接本机任务':'已停止读取本机任务')
   }
 }
})();
