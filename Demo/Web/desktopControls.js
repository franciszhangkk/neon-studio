// Installed by the native host only. Keep the real thread, drafts and all
// approval checks in the original view even when it moves to the small panel.
(() => {
  const menu=document.querySelector('#duplexMenu'), sheet=document.querySelector('#panel');
  if(!menu || !sheet) return;
  const css=document.createElement('style');
  css.textContent=`
    #zones #chooseDisplay{grid-column:1/-1;color:#85f6e4;background:#123444;justify-content:center}
    #returnDesktop{flex:none;border:1px solid #367672;background:#10333c;color:#85f6e4;white-space:nowrap}
    body.onDesktop header .brand,body.onDesktop header .divider{display:none}
    body.quickRequest{display:block;min-width:0}
    body.quickRequest>header,body.quickRequest>footer{display:none}
    body.quickRequest #view{position:fixed;inset:0;width:100%;height:100%;min-width:0}
    body.quickRequest #view>:not(#panel,#toast){visibility:hidden;pointer-events:none}
    body.quickRequest #view #panel{inset:0!important;width:100%!important;max-width:none!important;height:100%;max-height:none;border-radius:12px}
    body.quickRequest #view #toast{z-index:999;max-width:94vw}
  `;
  document.head.append(css);
  const choose=document.createElement('button'), back=document.createElement('button');
  choose.id='chooseDisplay';
  choose.onclick=()=>{menu.open=false;send('displayMenu')};
  menu.querySelector('#zones').prepend(choose);
  back.id='returnDesktop';
  back.title='回到桌面 (Esc)';
  back.textContent='↙ 桌面';
  back.onclick=()=>send('returnDesktop');
  document.querySelector('header .brand').after(back);
  window.setStudioDisplay=(title,desktop)=>{
    document.body.classList.toggle('onDesktop',desktop);
    back.hidden=!desktop;
    choose.textContent='显示模式　'+title+'  ›';
  };
  window.setStudioDisplay('窗口',false);
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.isComposing||window.StudioGuide?.isOpen||window.StudioOnboarding?.isOpen||menu.open||!sheet.hidden||back.hidden||
       e.target.closest('textarea,input,[contenteditable]'))return;
    e.stopImmediatePropagation();
    send('returnDesktop');
  },true);
  let peek=false;
  window.peekStudioRequest=(open,key)=>{
    peek=false;
    document.body.classList.remove('quickRequest');
    if(!open)return;
    if(sim)act('replay');
    if(open==='meeting'&&meetingStrategy.requests().some(r=>r.leadID+'/'+r.turn===key))act('reviewLive');
    else if(open==='delivery'&&deliveries.some(p=>p.key===key))act('delivery',key);
    else if(open==='waiting'&&people.some(p=>p.key===key&&p.state==='waiting'))act('person',key);
    else return false;
    peek=!sheet.hidden;
    document.body.classList.toggle('quickRequest',peek);
    return peek;
  };
  new MutationObserver(()=>{
    if(peek && sheet.hidden){peek=false;send('dismissRequest')}
  }).observe(sheet,{attributes:true,attributeFilter:['hidden']});
  window.openStudioCompanionRequest=(action,key)=>{
    const opened=window.peekStudioRequest(action,key);
    peek=false;document.body.classList.remove('quickRequest');
    return opened;
  };
})();
