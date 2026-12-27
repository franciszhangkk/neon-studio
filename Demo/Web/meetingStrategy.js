'use strict';
const meetingStrategy=(()=>{
 const {options,features,presets,cases,assess}=trialPolicy;
 const modes={quiet:'少开会',balanced:'平衡',active:'多复核'};
 const scenes={two:'两位可用',one:'一位可用',none:'无人可用',paused:'已暂停',private:'禁止外发',solo:'要求独立',off:'未启用',junior:'子员工'};
 const titles={A:'独立完成',B:'建议请 1 位复核',C:'建议请 2 位复核'};
 let index=0,flags=cases[0][1],sceneID='two';
 const same=(a,b)=>a.length===b.length&&a.every(k=>b.includes(k));
 const preset=enabled=>Object.keys(presets).find(k=>same(enabled,presets[k]));
 const mode=enabled=>modes[preset(enabled)]||'自定义';
 const gradeMark=g=>`<b class="ms-grade ms-${g}">${g}</b>`;
 const settings=()=>live.discussionStatus||{};
 const enabled=()=>settings().conditions??presets.balanced;
 const requests=()=>settings().confirmations||[];
 const link=()=>btn('strategy','<strong>会议触发策略</strong><span class="spacer"></span>'+
    (settings().inviteRulesError?'读取失败':mode(enabled())+(settings().confirm?' · 会前确认':''))+icon('arrow'),'','ms-entry');
 const toggle=(key,title,text,on)=>`<button class="ms-rule mt-permit" role="switch" aria-checked="${on}" data-do="setStrategy" data-key="${key}/${on?'no':'yes'}">
    <span><strong>${title}</strong><small>${text}</small></span><span class="mt-toggle"><i></i></span></button>`;
 function page(){
    const back=btn('invites','‹  自动邀请','','mt-link');
    return `<div class="ms-bar">${back}${btn('strategyTrial','试判任务'+icon('arrow'),'','mt-link')}</div>
     <div class="ms-title"><strong>会议触发策略</strong><small>按项目单独设置</small></div>
     <p class="ms-note">参与平台、触发条件和会前确认，已移到每个项目的协作设置。旧全局策略不再授予邀请权限。</p>
     ${btn('invites','打开项目协作设置','','mt-main')}
     <div class="ms-fixed">${gradeMark('A')}<span>普通任务未命中，独立完成</span>
       ${gradeMark('B')}<span>命中任一项或有重大影响，请 1 位</span>
       ${gradeMark('C')}<span>重大影响且复杂联动，依次请 2 位</span></div>
     <p class="ms-note">重大影响包括真实权限变更、实际扣费、难以恢复的数据改动或线上关键流程变化。项目中的触发条件只影响普通任务。</p>
     <p class="ms-note">试判任务仅在本机演示，不修改项目授权、不发送邀请。每轮最多一场，共三问。</p>`
 }
 function trial(){
    const [name,original,why,team]=cases[index],changed=!same(flags,original);
    const result=assess(flags,enabled(),sceneID,!!settings().confirm);
    const {grade,count,explanation,limit,pending}=result;
    return `<div class="ms-bar">${btn('strategy','‹  触发策略','','mt-link')}<small>本机模拟 · 不消耗额度</small></div>
    <div class="ms-title"><strong>试判任务</strong><small>${mode(enabled())}模式</small></div>
    <section class="ms-block ms-example">
      <div class="ms-bar">${btn('trialStep','‹','prev','mt-link',false,'上一个示例')}示例 ${index+1} / ${cases.length}${btn('trialStep','›','next','mt-link',false,'下一个示例')}</div>
      <strong>${name}</strong><p>${why}</p>
    </section>
    <div class="ms-bar ms-sub"><span>调整任务特征</span>${btn('trialStep','还原示例','reset','mt-link',!changed)}</div>
    <div class="ms-chips">${Object.keys(features).map(k=>`<button title="${features[k][1]}" data-do="trialFlag" data-key="${k}" aria-pressed="${flags.includes(k)}">${flags.includes(k)?'✓':'+'} ${features[k][0]}</button>`).join('')}</div>
    <div class="ms-bar ms-sub"><span>模拟邀请条件</span>${btn('trialStep',scenes[sceneID]+'  ›','scene','mt-link')}</div>
    <section class="ms-block ms-trial"><div class="ms-bar">${gradeMark(grade)}<strong>${titles[grade]}</strong><span class="spacer"></span>可请 ${count} 位</div>
      <p>${explanation}</p>${limit?'<p>'+limit+'</p>':''}
      <div class="ms-route">${team[0]}${count?' → '+team.slice(1,1+count).join(' + '):' · 独立完成'}${pending?' · 待确认':''}</div>
    </section>`
 }
 function step(action,k){
    if(panel!=='strategyTrial')return;
    if(action==='trialFlag'&&Object.hasOwn(features,k)){
       flags=flags.includes(k)?flags.filter(x=>x!==k):[...flags,k]
    }else if(k==='scene'){
       const ids=Object.keys(scenes);
       sceneID=ids[(ids.indexOf(sceneID)+1)%ids.length]
    }else{
       index=(index+cases.length+(k==='next'?1:k==='prev'?-1:0))%cases.length;
       flags=cases[index][1];
       if(k==='reset')sceneID='two'
    }
    renderPanel(true)
 }
 function confirmations(key){
    if(sim)return '';
    return requests().filter(r=>!key||r.leadID+'/'+r.turn===key).map(r=>
     `<section class="ms-confirm"><div class="ms-bar">${gradeMark(r.grade)}<strong>等待你确认开会</strong><span class="spacer"></span><small>${clock(r.expires)} 前</small></div>
      <div class="ms-route">${meetingName(r.host)} → ${r.roster.map(meetingName).join(' + ')}</div>
      <strong>${escapeText(r.topic)}</strong><p>${escapeText(r.preview)}</p>
      <small>本场会分享脱敏议题与公开发言，最多三问，可能消耗账号或分享额度。确认仅用于本场讨论，超时不发送。</small>
      <div class="ms-buttons">${btn('answerInvitation','独立完成',r.id+'/no','secondary')}${btn('answerInvitation','确认邀请',r.id+'/yes','primary')}</div>
     </section>`).join('')
 }
 function detail(p,includeConfirmations=true){
    if(sim)return '';
    if(p.parent)return '<div class="ms-muted">'+(p.guest?'受邀参会 · 不再发起邀请':'子员工 · 由主员工判定是否开会')+'</div>';
    const a=p.assessment,d=p.discussion;
    if(!a||!titles[a.grade]){
       const projects=settings().collaboration?.projects;
       const enabled=projects?.some(item=>item.active&&item.studio===p.studio);
       const why=d||!busy(p)?'本轮无判定记录':projects&&!enabled?'项目未启用自动邀请':'等待主员工上报';
       return '<div class="ms-muted">会议判定 · 待判断　'+why+'</div>'
    }
    const sent=d?discussionGuests(d).filter(g=>d.messages?.some(m=>m.speaker===g)):[];
    let result=d?(d.state==='asking'?'正在请 '+guestName(d)+' 复核':d.state==='failed'?'邀请未完成':sent.length?'已听取 '+sent.map(meetingName).join('、')+' 的意见':'会议已结束'):
      a.state==='pending'?'等待会前确认':a.state==='approved'?'已确认，等待首问':a.grade==='A'?'独立完成':a.available&&busy(p)?'可邀请 '+a.available+' 位，尚未发出':'未邀请同事';
    if(!d&&a.note&&a.available&&busy(p)&&!a.state)result='尚未发出邀请';
    if(a.note&&a.note!==result)result=escapeText(a.note)+' · '+result;
    const signals=a.flags.map(k=>features[k]?.[0]+(k!=='impact'&&!a.conditions.includes(k)&&!(k==='coupled'&&a.grade==='C')?' · 未开启':''));
    return `<section class="ms-report"><div class="ms-bar">${gradeMark(a.grade)}<strong>会议判定 · ${titles[a.grade]}</strong><span class="spacer"></span><small>${mode(a.conditions)}</small></div>
     ${signals.length?'<div class="ms-signals">'+signals.map(label=>'<span>'+label+'</span>').join('')+'</div>':''}
     <p>${escapeText(a.reason)}</p><div class="ms-result">${result}</div></section>`+(includeConfirmations?confirmations(p.key):'')
 }
 return {link,page,trial,step,detail,requests,confirmations}
})();
