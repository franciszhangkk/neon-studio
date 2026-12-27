'use strict';
// Keep the standalone handbook in sync with the in-app source.
// Run from any directory: node scripts/export-user-guide.cjs
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),context={window:{}};
const docs=path.join(root,'文档'),web=path.join(root,'Demo/Web');
const imageDir=path.relative(docs,web).split(path.sep).join('/');
vm.runInNewContext(fs.readFileSync(path.join(web,'guideContent.js'),'utf8'),context);
const {groups,topics}=context.window.StudioGuideContent;
const lines=['# 霓虹工作室 · 使用指南','','先把这里用起来，再在愿意休息的时候认识生活故事。',
 '','首次欢迎可以选择连接工作应用、先逛庭院，或者直接关闭。基础工作功能、免费庭院与环境、显示设置和基础曲已经可用；生活故事由你主动打开，不要求积分、工作时长或AI交付。',
 '','想查操作：打开「更多 → 使用指南」，按「开始使用 / 空间与生活 / 协作与交接」选择需要的内容，也可从「更多 → 查找功能说明」搜索。这里的分类不是故事章节，不要求依次完成。',
 '','连接页有持续更新的起步指引，关闭后可从起步便笺进入主线；便笺可收起、可从指南恢复，开始第一章后自动让位。归档、购物、扩建、会议和交接的模拟练习仍然保留，不改变真实任务和积分。结果操作说明留在结果页；购物、扩建和协作在主动打开对应页面时解释，不在剧情结束后补弹一串教学。',
 '','故事是 6 幕经营成长主线，心愿与今日手账是日常养成与可选支线；顶部并列显示。6 幕故事解锁专属启动设施与阶段回礼，商店其余楼层、天气、远景、音乐与装饰随时可自由添置；收藏柜还提供单日 Token 燃烧与长任务马拉松等阶梯成就奖杯。',
 '','帮助中心支持搜索、标注截图和直接打开功能。本手册与应用内共用同一份内容。','','## 目录',''];
const images={connect:'connect',delivery:'delivery',shop:'shop',rooms:'expand',meeting:'meeting',leisure:'rest'};
for(const group of groups){
 lines.push('- **'+group+'**：'+topics.filter(t=>t.group===group).map(t=>'['+t.title+'](#'+t.id+')').join(' · '));
}
for(const group of groups){
 lines.push('','## '+group);
 for(const t of topics.filter(t=>t.group===group)){
  lines.push('','<a id="'+t.id+'"></a>','','### '+t.title,'',t.summary,'');
  if(t.when)lines.push('**什么时候用**：'+t.when,'');
  if(t.outcome)lines.push('**你会得到什么**：'+t.outcome,'');
  if(t.scenario)lines.push('**'+t.scenario.title+'**：'+t.scenario.text,'');
  if(t.flow?.length)lines.push(t.flow.map(f=>'**'+f.label+'**：'+f.description).join(' → '),'');
  if(t.modes?.length){
   lines.push('| 使用方式 | 会发生什么 |','| --- | --- |');
   for(const m of t.modes)lines.push('| '+m.title+' | '+m.description+' |');
   lines.push('');
  }
  if(images[t.id])lines.push('![带操作标记的示范界面 · 模拟数据]('+imageDir+'/guide-'+images[t.id]+'.png)','');
  t.steps.forEach((s,i)=>lines.push((i+1)+'. '+s));
  if(t.note)lines.push('','> 使用提示：'+t.note);
  if(t.goLabel)lines.push('','应用内快捷入口：**'+t.goLabel+'**。');
  if(t.related?.length)lines.push('','继续阅读：'+t.related.map(id=>topics.find(q=>q.id===id)).filter(Boolean).map(q=>'['+q.title+'](#'+q.id+')').join(' · '));
 }
}
fs.mkdirSync(docs,{recursive:true});
fs.writeFileSync(path.join(docs,'霓虹工作室 · 使用指南.md'),lines.join('\n')+'\n');
console.log('已导出 '+topics.length+' 篇指南。');
