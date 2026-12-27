'use strict';
// Per-visit index, not part of the persistent ledger. A conversation may
// change direction. Its original topic, working turn and latest completed
// delivery are separate facts, regardless of archive pinning.
class WorkFiles {
 constructor(studio,rows,parcels,metadata=new Map()){
   this.studio=studio;this.metadata=metadata;
   this.workers=new Map();
   const blocked=new Set(rows.filter(d=>!this.accepts(d)).map(d=>d.id));
   const newest=(a,b)=>(b.at||0)-(a.at||0);
   this.documents=parcels.filter(d=>this.accepts(d)).sort(newest);
   for(const row of rows.filter(d=>this.accepts(d)).sort(newest)){
     if(!this.workers.has(row.id))this.workers.set(row.id,{row,docs:[],id:row.id,source:row.source||'codex'})
   }
   for(const d of this.documents){
     // A current row in another project takes precedence for routing.
     if(blocked.has(d.id)&&!this.workers.has(d.id))continue;
     if(!this.workers.has(d.id))this.workers.set(d.id,{docs:[],id:d.id,source:d.source||'codex'});
     this.workers.get(d.id).docs.push(d)
   }
   this.archive=[...this.documents].sort((a,b)=>Number(!!b.archiveLabel)-Number(!!a.archiveLabel)||newest(a,b))
 }
 accepts(d){return !!this.studio&&d.studio===this.studio&&!d.parent&&!d.guest&&!d.temporary&&!!d.id}
 key(d){return d?.key||(d?.turn?d.id+'/'+d.turn:'')}
 info(d){return this.metadata.get(this.key(d))||{}}
 description(d){
   const m=this.info(d),title=d.archiveLabel||m.title||d.discussion?.topic;
   const unknown=m.unavailable?'点开查看交付':this.metadata.has(this.key(d))?'暂无可用摘要':'正在整理标题…';
   return {title:title||unknown,topic:m.topic||'',excerpt:m.excerpt||'',files:(m.filenames||[]).join(' · ')}
 }
 profile(id){
   const w=this.workers.get(id);
   if(!w)return null;
   const {row,docs}=w,latest=docs[0],current=this.info(row),done=this.info(latest);
   const status=({working:'working',waiting:'waiting',done:'idle',failed:'idle',aborted:'idle'})[row?.state]||'unknown';
   const state=({working:'工作中',waiting:'等你确认',idle:'空闲',unknown:row?'待确认':'仅有档案'})[status];
   const topic=current.topic||done.topic||row?.discussion?.topic||'';
   // Only the native catalogue can authorize showing a work subject.
   // Live rows might still contain a stale taskFocus after a disconnect.
   const subject=current.title||'';
   const title=topic||subject||latest?.archiveLabel||done.title||latest?.discussion?.topic||'未命名对话';
   const last=latest&&(latest.archiveLabel||done.title||latest.discussion?.topic);
   const excerpt=last&&last!==title?last:done.excerpt;
   const now=status==='working'&&subject&&subject!==title?'正在做 · '+subject:'';
   return {...w,title,state,status,topic,now,excerpt:excerpt?'上次 · '+excerpt:'',
     at:Math.max(row?.at||0,latest?.at||0),turn:row?.turn||latest?.turn||''}
 }
 static matches(query,fields){
   const fold=s=>String(s).normalize('NFKC').toLowerCase();
   if(!query.trim())return true;
   const text=fold(fields.filter(Boolean).join(' '));
   return fold(query.trim()).split(/\s+/).every(term=>text.includes(term))
 }
 static materialKey(kind,d){return kind+'/'+d.key}
}
if(typeof module==='object')module.exports=WorkFiles;
