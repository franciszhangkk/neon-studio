'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {kind,label,draw,action,history}=require('../Web/deskStatus');
const row=(step,source='codex')=>({source,state:'working',step});

// Actual normalized step names, including providers that don't tell us which
// tool they used. In particular, a command alone isn't evidence of a test.
const samples={
 read:row('查看了图片'),edit:row('处理了文件修改'),terminal:row('执行了本地命令'),
 team:row('分派了助手'),tool:row('处理工具步骤','antigravity'),work:row('分析任务','cindy'),
 wait:{state:'waiting',step:'等待处理',source:'antigravity'},
 unknown:{state:'unknown',step:'审批状态待确认',source:'cindy'},
 search:row('查找资料'),test:row('运行测试')
};
for(const [expected,p] of Object.entries(samples)){
 assert.equal(kind(p),expected);
 assert(label(p).length>0)
}
assert.equal(kind(row('收到了助手的回报')),'team');
assert.equal(kind(row('协作处理中','cindy')),'team');
assert.equal(kind({...row('分析任务'),discussion:{state:'asking'}}),'team');
assert.equal(kind({...row('分析任务'),discussion:{state:'closed'}}),'work');
assert.equal(kind(row('调用了工具','cindy')),'tool');
assert.equal(kind(row('收到了工具结果','cindy')),'tool');
assert.equal(kind(row('读取构图说明')),'read');
assert.equal(kind(row('编写人物对白','cindy')),'edit');
assert.equal(kind(row('保存检查点','antigravity')),'work');
assert.equal(kind(row('等待本轮结束','cindy')),'work');
assert.equal(kind(row('已结束等待','cindy')),'work');
assert.equal(kind({...row('更新任务进度'),log:[{step:'运行测试'}],title:'查找资料'}),'work');
assert.equal(kind(row('尚未运行测试')),'work');
assert.equal(kind(row('__proto__')),'work');
assert.equal(kind(null),'unknown');
assert.equal(kind({state:'activity',step:'读取资料'}),'unknown');
for(const state of ['done','failed','aborted','unknown']){
 assert.equal(kind({...samples.edit,state,waitingKind:'approval'}),'unknown')
}
for(const [waitingKind,name] of [['approval','待审批'],['input','等回答'],[undefined,'等确认']]){
 const p={...samples.edit,state:'waiting',waitingKind};
 assert.equal(kind(p),'wait');assert.equal(label(p),name)
}
console.log('PASS desk actions from normalized provider steps, explicit waits and unconfirmed state');
for(const [step,display] of [
 ['正在思考','想办法'],['更新文件','改文件'],['收到新任务','接到任务'],['保存检查点','存了进度'],
 ['编写人物对白','写对白'],['整理回复','整理回复'],['执行了本地命令','终端操作'],
 ['处理了文件修改','改了文件'],['更新了任务进展','更新进度'],['调用了工具','用了工具']
]){
 const a=action(row(step));
 assert.equal(a.text,display);
 assert(a.text.length<=4&&a.short.length<=2)
}
const personal={...row('private command'),title:'private prompt',name:'小澈',at:209,start:200,log:[
 {step:'处理了文件修改',at:160},{step:'分派了助手',at:201},
 {step:'查找资料',at:203},{step:'读取文件',at:204},{step:'查看文件',at:205},
 {step:'private path',at:207},{step:'运行测试',at:213}
]};
assert.equal(label(personal),'处理中');
assert.equal(action(personal).say,'我还在忙呀');
assert.equal(action(row('比对了代码改动')).say,'我对过改动啦');
assert.equal(action(row('运行测试')).say,'我在跑测试呀');
assert.equal(action(row('运行了测试')).say,'我跑了一轮测试');
assert.equal(action(row('操作未成功')).say,'这一步没成功');
for(const step of ['调用了工具','执行了本地命令','处理工具步骤']){
 const speech=action(row(step)).say;
 assert(speech.length>0&&speech.length<=8);
 assert.doesNotMatch(speech,/测试|通过|改动|文件|跑了命令|调用工具/);
}
assert.deepEqual(history(personal).split('\n').slice(1).map(t=>t.slice(7)),['处理中','读文件','查资料']);
assert(!history(personal).includes('private'));
assert.equal(kind(row('更新文件','deepseek')),'edit');
assert.equal(kind(row('调用工具','deepseek')),'tool');
for(const flags of [{state:'unknown'},{state:'waiting'},{state:'done'},{state:'failed'},{manager:true},{unread:true}]){
 const p={...personal,...flags};
 assert.equal(action(p),null);assert.equal(history(p),'')
}
console.log('PASS work bubbles, compact labels, newest three actions and stale/private event filtering');
const focused={...row('调用了工具'),taskFocus:{subject:'气泡',intent:'tune'}};
const voice=(step,fields={})=>action({...focused,step,...fields})?.say;
assert.equal(voice('执行了本地命令'),'我在给大家换新气泡啦');
assert.equal(voice('调用了工具'),'我在给大家换新气泡啦');
assert.equal(voice('更新文件'),'我在给大家换新气泡啦');
assert.equal(voice('运行测试'),'我在试新气泡呀');
assert.equal(voice('运行了测试'),'我给气泡跑了测试');
assert.equal(voice('命令返回异常'),'终端有点不对劲');
assert.equal(voice('更新文件',{taskFocus:{subject:'气泡',intent:'fix'}}),'我在给气泡找毛病');
assert.equal(voice('更新文件',{taskFocus:{subject:'头像',intent:'draw'}}),'我在画新头像啦');
assert.equal(voice('更新文件',{taskFocus:{subject:'小猫头像',intent:'draw'}}),'我在给小猫画头像');
assert.equal(voice('更新文件',{taskFocus:{subject:'短片字幕',intent:'make'}}),'我在给短片配字幕');
assert.equal(voice('更新文件',{parent:'p'}),'我在改文件呢');
assert.equal(voice('更新文件',{state:'waiting'}),undefined);
assert.equal(voice('更新文件',{guest:true}),'我在和同事聊呢');
assert.equal(voice('更新文件',{taskFocus:{subject:'/secret',intent:'write'}}),'我在改文件呢');
assert.equal(voice('更新文件',{taskFocus:{subject:'气泡',intent:'__proto__'}}),'我在改文件呢');
assert.equal(voice('unrecognized private step'),'我还在忙呀');
assert.equal(label(focused),'用了工具');
assert.doesNotMatch(history(focused),/气泡/);
assert.equal(action(focused),action({...focused}));
console.log('PASS same action with different goals, same task across phases, alerts and task privacy');

// Draw with a tiny recording context. The common inset lies inside both
// painted monitors and the shared laptops. No text or live data is drawn.
function frame(p,x,y,t){
 const calls=[];
 let depth=0;
 const ctx={save(){depth++},restore(){depth--},fillRect(u,v,w,h){
   assert.equal(depth,1);
   assert.match(this.fillStyle,/^#[a-f0-9]{6}([a-f0-9]{2})?$/i);
   assert(u>=x-34&&u+w<=x+34&&v>=y-126&&v+h<=y-94);
   calls.push([this.fillStyle,u-x,v-y,w,h])
 }};
 draw(ctx,{x,y,p:Object.freeze(p)},t);
 assert.equal(depth,0);assert(calls.length>6);
 return calls
}
const patterns=new Set();
for(const p of Object.values(samples)){
 const still=frame(p,119,474,0);
 patterns.add(JSON.stringify(still.map(r=>r.slice(1))));
 frame(p,299,625,1.4);
 assert.deepEqual(frame(p,299+3*418,625+941,0),still)
}
assert.equal(patterns.size,Object.keys(samples).length);
assert.notDeepEqual(frame(samples.terminal,119,474,1.1),frame(samples.terminal,119,474,0));
const page={window:{}};
vm.runInNewContext(fs.readFileSync(require.resolve('../Web/deskStatus'),'utf8'),page);
for(const p of Object.values(samples)){
 assert.equal(page.window.DeskStatus.kind(p),kind(p));
 assert.equal(page.window.DeskStatus.label(p),label(p))
}
console.log('PASS distinct pixel shapes at both desk types, frozen reduced-motion frame and WebKit API');
