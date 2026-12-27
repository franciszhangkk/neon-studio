'use strict';

// Local markdown-it browser build. Only picture IDs from the native transcript
// reader can produce thumbnails. Message URLs never become image sources.
const chatMarkdown=(()=>{
 const md=window.markdownit({html:false,breaks:true,linkify:true,typographer:false});
 md.linkify.set({fuzzyLink:false,fuzzyEmail:false});
 const esc=md.utils.escapeHtml, rules=md.renderer.rules;
 const cache=new WeakMap();
 const validLink=md.validateLink;
 // Accept local file references as Markdown, including source files and line
 // fragments. The renderer below never turns them into navigable file URLs.
 md.validateLink=url=>validLink(url)||/^file:\/\/(?:localhost)?\/(?!\/)[^\s<>]+$/i.test(url);

 // Chinese prose often places a bold label, including its punctuation, right
 // next to the following words. Only adjust ** delimiter pairs in inline text.
 md.inline.ruler2.before('balance_pairs','chinese_labels',state=>{
   const marks=state.delimiters,tokens=state.tokens;
   for(let i=0;i+1<marks.length;i++){
     const a=marks[i],b=marks[i+1];
     if(a.marker!==42||a.length!==2||b.token!==a.token+1||b.marker!==42)continue;
     const before=tokens[a.token-1]?.content||'',after=tokens[b.token+1]?.content||'';
     if(/[：，。！？；、”’」）》】]$/.test(before)&&/^[\p{L}\p{N}]/u.test(after))a.close=b.close=true;
     if(/[\p{L}\p{N}]$/u.test(before)&&/^[“‘「（《【]/.test(after))a.open=b.open=true;
     i++
   }
 });

 // A list item's first text token can be a task marker. Never interpret a
 // checkbox inside a code span or convert it into a live task action.
 md.core.ruler.after('inline','task_markers',state=>{
   const t=state.tokens;
   for(let i=2;i<t.length;i++){
     if(t[i].type!=='inline'||t[i-1].type!=='paragraph_open'||t[i-2].type!=='list_item_open')continue;
     const first=t[i].children[0];
     if(first?.type!=='text')continue;
     const marker=first.content.match(/^\[([ xX])\](?:[ \t]+|$)/);
     if(!marker)continue;
     t[i-2].attrSet('class',marker[1]===' '?'mdTask':'mdTask mdDone');
     first.content=first.content.slice(marker[0].length)
   }
 });
 rules.table_open=()=>'<div class="mdTable" tabindex="0" role="region" aria-label="表格"><table>';
 rules.table_close=()=>'</table></div>';
 rules.fence=rules.code_block=(tokens,i)=>{
   const t=tokens[i],lang=t.info.trim().split(/\s+/)[0];
   const label=/^[a-zA-Z0-9.+#_-]{1,30}$/.test(lang)?lang:'代码';
   return '<div class="mdCode"><div><span>'+esc(label)+'</span>'+
     '<button type="button" class="mdCopy" aria-label="复制代码">复制</button></div>'+
     '<pre tabindex="0"><code>'+esc(t.content)+'</code></pre></div>'
 };

 function webAddress(raw){
   if(!/^https?:\/\//i.test(raw))return '';
   try{
     const u=new URL(raw);
     return u.hostname&&!u.username&&!u.password?u.href:''
   }catch{return ''}
 }
 function locationText(raw){
   try{return decodeURI(raw)}catch{return raw}
 }
 function pictureFor(raw,env){
   let ref=raw.replace(/^file:\/\/(?:localhost)?/i,'');
   try{ref=decodeURIComponent(ref)}catch{}
   return env.pictures?.find(p=>p.ref===ref)
 }
 // Antigravity also writes ordinary [caption](image) links. Use the same
 // native-issued media IDs as image syntax, at their place in the message.
 md.core.ruler.after('inline','local_media_links',state=>{
   for(const block of state.tokens){
     if(block.type!=='inline')continue;
     const tokens=block.children;
     for(let i=0;i<tokens.length;i++){
       const t=tokens[i],raw=t.attrGet('href');
       if(t.type!=='link_open'||t.level!==0||!raw||!pictureFor(raw,state.env))continue;
       let end=i+1;
       while(end<tokens.length&&tokens[end].type!=='link_close')end++;
       const label=tokens.slice(i+1,end);
       if(end===tokens.length||label.some(t=>t.type==='image'||t.type==='html_inline'))continue;
       t.type='image';t.tag='img';t.nesting=0;t.attrs=[['src',raw]];t.children=label;
       tokens.splice(i+1,end-i)
     }
   }
 });
 function fileType(raw){
   if(!/^(?:file:\/\/(?:localhost)?\/|\.{0,2}\/|~\/)/i.test(raw))return '';
   const ext=raw.split(/[?#]/,1)[0].match(/\.([a-z0-9]{1,10})$/i)?.[1].toLowerCase();
   return ({swift:'SWIFT',js:'JS',mjs:'JS',cjs:'JS',ts:'TS',tsx:'TS',jsx:'JS',
     py:'PY',md:'MD',pdf:'PDF',png:'PNG',jpg:'JPG',jpeg:'JPG',svg:'SVG'})[ext]||'文件'
 }
 // A non-web destination is only a label with a copyable location. In
 // particular it cannot navigate the WebView to another local file.
 rules.link_open=(tokens,i)=>{
   const raw=tokens[i].attrGet('href')||'',url=webAddress(raw);
   if(url)return '<a href="'+esc(url)+'" rel="noreferrer noopener" title="'+esc(url)+'">';
   const path=esc(locationText(raw)),type=fileType(raw);
   return '<a class="mdRef'+(type?' mdFileRef':'')+'" role="button" tabindex="0" data-location="'+path+'" title="复制地址 · '+path+'">'+
     (type?'<span class="mdFileType" aria-hidden="true">'+type+'</span>':'')
 };
 rules.link_close=()=>'</a>';
 function thumbnail(p,alt=''){
   if(p.kind==='video'){
     return '<button type="button" class="chatVideo" data-video="'+p.id+'" aria-label="播放视频 · '+esc(p.name)+'">'+
       '<span class="pictureFrame"><span>正在提取视频封面…</span></span>'+
       '<span class="pictureInfo"><span>'+esc(alt||p.name)+'</span><small>本地视频</small></span></button>'
   }
   return '<button type="button" class="chatPicture" data-picture="'+esc(p.id)+'" aria-label="放大预览 · '+esc(p.name)+'">'+
     '<span class="pictureFrame"><span>正在载入图片…</span></span>'+
     '<span class="pictureInfo"><span>'+esc(alt||p.name)+'</span><small>放大查看</small></span></button>'
 }
 rules.image=(tokens,i,opts,env,renderer)=>{
   const t=tokens[i],raw=t.attrGet('src')||'';
   const alt=renderer.renderInlineAsText(t.children||[],opts,env);
   if(!t.level&&env.pictures?.length){
     const p=pictureFor(raw,env);
     if(p){env.shown.add(p.id);return thumbnail(p,alt)}
   }
   const label='<span class="mdImage">图片'+(alt?' · '+esc(alt):'')+'</span>';
   // Linked thumbnails already have a surrounding link.
   if(t.level>0||!raw||/^data:/i.test(raw))return label;
   const url=webAddress(raw);
   if(url)return '<a href="'+esc(url)+'" rel="noreferrer noopener" title="'+esc(url)+'">'+label+'</a>';
   const path=esc(locationText(raw));
   return '<button class="mdRef" data-location="'+path+'" title="复制地址 · '+path+'">'+label+'</button>'
 };

 function body(message,formatted){
   const text=String(message.text??'');
   if(formatted){
     // Message objects live only as long as the current transcript/feed.
     const previous=cache.get(message);
     if(previous?.text===text)return previous.html;
     try{
       const pictures=(message.pictures||[]).filter(p=>/^[a-f0-9]{32}$/.test(p.id));
       const env={pictures,shown:new Set()};
       const source=pictures.length?text.replace(/\]\(([^<>\[\]()\n\r"']{1,2048}\.(?:png|jpe?g|webp|gif|heic|heif|mov|mp4|m4v))\)/gi,
          (s,path)=>path.includes(' ')&&pictures.some(p=>p.ref===path)?'](<'+path+'>)':s):text;
       const rendered=md.render(source,env);
       const extra=pictures.filter(p=>!env.shown.has(p.id)).map(p=>thumbnail(p)).join('');
       const html='<div class="rawText mdBody">'+rendered+extra+'</div>';
       cache.set(message,{text,html});
       return html
     }catch{ /* Malformed or incomplete messages remain readable verbatim. */ }
   }
   return '<div class="rawText">'+esc(text)+'</div>'
 }
 return {body}
})();

function copyMarkdownPart(button){
 const code=button.closest('.mdCode')?.querySelector('pre > code');
 const value=code?code.textContent:button.dataset.location;
 if(!value)return;
 if(bridge){send('copyMarkdown',value);return}
 if(!navigator.clipboard?.writeText){toast('请选中文字后复制');return}
 navigator.clipboard.writeText(value).then(()=>toast('已复制'),()=>toast('请选中文字后复制'))
}
