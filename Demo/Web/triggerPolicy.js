'use strict';
// Local examples use the same conditions as the Python invitation gate.
const trialPolicy=(()=>{
 const options={
   choice:['方案取舍','需要在有明显利弊的方案之间做出选择。'],
   verify:['验证困难','缺少可靠的测试、数据或复现条件。'],
   coupled:['复杂联动','至少两项决策相互制约，需要一起设计。'],
   explore:['开放探索','只需发散思路、提出备选，暂时不用选出最佳。']
 };
 const features={impact:['重大影响','会改变真实权限、产生实际扣费、危及用户数据或影响线上关键流程。'],...options};
 const presets={quiet:[],balanced:['choice','verify','coupled'],active:Object.keys(options)};
 const cases=[
  ['为互邀功能选一种引导方式',['choice'],'在互邀关系图和首次使用教程之间选一种。前者常驻占空间，后者只在首次出现。',['Gemini','Cindy','Codex']],
  ['把「员工」按钮改为「成员」',[],'新文案已确定，改完可以直接在界面上核对。',['Codex','DeepSeek','Cindy']],
  ['迁移线上会议记录，旧版仍需可用',['impact','coupled'],'迁移涉及真实用户数据。新旧版本的读写顺序、兼容方式和回滚方案相互制约。',['Cindy','Gemini','DeepSeek']],
  ['改一行配置，收紧访客的默认权限',['impact'],'真实用户的访问权限会变化。范围和操作明确，可用测试账号核对，只有一处独立决策。',['DeepSeek','Codex','Cindy']],
  ['排查偶发的消息延迟',['verify'],'手头没有故障日志，测试环境也无法稳定复现，需要判断可能的成因。',['Gemini','DeepSeek','Cindy']],
  ['设计离线原型的双向选中逻辑',['coupled'],'地图选人与列表定位会互相触发，要一起定义事件顺序与去重逻辑。只用模拟数据。',['Codex','Cindy','Gemini']],
  ['给会议室想五个名字，先不评选',['explore'],'只收集灵感，不要求比较优劣或选出最终名字。',['Cindy','Gemini','Codex']],
  ['按同一规则替换 30 处图标名称',[],'虽然要改很多地方，但映射规则唯一，每处都可以独立核对。',['DeepSeek','Cindy','Gemini']]
 ];
 const blocked={none:'没有符合邀请权限且可用的同事。',private:'内容不宜外发。',solo:'你要求本轮独立完成。',paused:'自动邀请已暂停。',off:'项目未启用自动邀请。',junior:'只有主员工能发起讨论。'};
 function assess(flags,enabled,scene='two',ask=false){
   const impact=flags.includes('impact'),complex=flags.includes('coupled');
   const matched=Object.keys(options).filter(k=>flags.includes(k)&&enabled.includes(k));
   const grade=impact&&complex?'C':impact||matched.length?'B':'A';
   const wanted={A:0,B:1,C:2}[grade];
   const count=Math.min(wanted,scene==='two'?2:scene==='one'?1:0);
   const explanation=grade==='C'?'同时有重大影响和复杂联动。按重要复杂任务处理，依次听取两位同事的意见。':
     impact?'会造成重大影响，但没有复杂联动。即便选择「少开会」，也建议先复核一次。':
     matched.length?'命中「'+matched.map(k=>options[k][0]).join('、')+'」。由主员工先拟方案，再请一位同事复核。':
     flags.length?'没有重大影响，当前偏好也未开启对应的复核条件。':'目标明确，可以直接验证，也没有重大影响。';
   const limit=!wanted?'':!count?(blocked[scene]||'无法确认邀请条件。')+'本轮不发送问题。':
     wanted>count?'仅 1 位可用，听取意见后收尾，仍记为 C。':'';
   return {grade,wanted,count,explanation,limit,pending:ask&&count>0}
 }
 return {options,features,presets,cases,assess};
})();
if(typeof module!=='undefined')module.exports=trialPolicy;
