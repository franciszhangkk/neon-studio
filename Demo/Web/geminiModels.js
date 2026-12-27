'use strict';

// Group only the options actually returned by the CLI. Unknown naming patterns
// remain selectable by their full ID, so new families need no app update.
const geminiPicker={models:[],automatic:'',busy:false,error:''};
const geminiLevels={low:'Low',medium:'Medium',high:'High',xhigh:'XHigh'};
function geminiTitle(id){
 return id.split('-').map(part=>geminiLevels[part]||part.slice(0,1).toUpperCase()+part.slice(1)).join(' ')
}
function geminiModelPanel(){
 const s=live.discussionStatus||{},g=geminiPicker;
 const chosen=s.geminiModelError?null:s.geminiModel||'';
 const missing=chosen&&g.models.length&&!g.models.includes(chosen);
 const warning=g.error||(s.geminiModelError?'设置读取失败，请重新选择。':missing?'指定型号已不可用，请重新选择。':'');
 function option(id,label,style=''){
   return '<button class="gmChoice '+style+'" data-do="geminiChoose" data-key="'+escapeText(id)+
     '" title="'+escapeText(id||'自动选择')+'" aria-pressed="'+(chosen===id)+'" '+(g.busy?'disabled':'')+'>'+label+'</button>'
 }
 let html='<div class="flex gmTools">'+btn('meetingModels','‹ 讨论模型','','link')+'<span class="spacer"></span>'+
   btn('geminiModels',icon('sync')+' 刷新型号','','link',g.busy)+'</div>'+
   '<div class="gmHeader"><span>下场讨论</span><b>'+escapeText(chosen===null?'待设置':chosen||'自动选择')+'</b></div>'+
   '<p>点选即保存，同一场讨论的追问沿用原型号。</p>';
 if(warning)html+='<p class="gold" role="alert">'+escapeText(warning)+'</p>';
 if(!s.gemini||g.error&&!g.models.length)html+=btn('geminiLogin',s.gemini?'重新登录 Gemini':'登录 Gemini','','link');
 html+=option('','<i></i><span>自动选择'+(g.automatic?'<small>当前为 '+escapeText(g.automatic)+'</small>':'')+'</span>','gmAuto');
 if(g.busy&&!g.models.length)return html+'<p role="status" class="chatNote">正在读取当前账号的可用型号…</p>';
 const groups=new Map(),other=[];
 for(const id of g.models){
   const match=id.match(/^(gemini-[0-9][a-z0-9.-]*)-(low|medium|high|xhigh)$/);
   if(!match){other.push(id);continue}
   if(!groups.has(match[1]))groups.set(match[1],new Map());
   groups.get(match[1]).set(match[2],id)
 }
 for(const [family,levels] of groups){
   const title=escapeText(geminiTitle(family));
   html+='<section class="gmFamily"><h3>'+title+'</h3><div role="group" aria-label="'+title+'">'+
     Object.entries(geminiLevels).map(([key,label])=>levels.has(key)?option(levels.get(key),label):'').join('')+'</div></section>'
 }
 if(other.length)html+='<div class="gmExtra">'+other.map(id=>option(id,escapeText(id))).join('')+'</div>';
 if(g.models.length)html+='<p class="chatNote">共 '+g.models.length+' 个可用型号。指定型号失效时会停止邀请，等你重新选择。</p>';
 return html
}
function openGeminiModels(){
 if(!bridge||sim||geminiPicker.busy&&panel==='geminiModels')return;
 panel='geminiModels';
 if(!geminiPicker.busy){
   Object.assign(geminiPicker,{models:[],automatic:'',error:'',busy:true});
   send('geminiModels')
 }
 renderPanel()
}
function chooseGeminiModel(id){
 const g=geminiPicker;
 if(!bridge||sim||panel!=='geminiModels'||g.busy||id!==''&&!g.models.includes(id))return;
 if(!live.discussionStatus?.geminiModelError&&id===(live.discussionStatus?.geminiModel||''))return;
 g.busy=true;
 send('geminiModel',id)
}
window.geminiModelFeed=report=>{
 Object.assign(geminiPicker,{models:report.models,automatic:report.automatic,error:report.error,busy:false});
 if(panel==='geminiModels'&&!sim)renderPanel(true);
 if(report.saved)toast('Gemini 模型已保存，下场讨论生效');
 else if(report.error&&panel!=='geminiModels')toast(report.error)
};
