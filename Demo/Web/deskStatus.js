'use strict';
(() => {
 // Keep feed and history labels factual. Only speech uses the turn's topic.
 const steps=new Map();
 function group(kind,text,short,say,...events){
   const action={kind,text,short,say};
   for(const step of events)steps.set(step,action)
 }
 group('read','看了图片','看图','我瞧过图片啦','查看了图片');
 group('read','看图片','看图','这张图我瞧瞧','查看图片');
 group('read','读文件','阅读','我在翻文件呢','读取文件','查看文件');
 group('read','读了文件','阅读','我翻过文件啦','读取了文件');
 group('read','文件信息','信息','我查了文件信息','查看了文件信息');
 group('read','读资料','阅读','我在读资料呀','读取资料','阅读资料');
 group('read','看目录','目录','我翻了翻目录','查看了目录');
 group('read','看代码','代码','我翻了翻代码','查看了代码');
 group('read','看文档','文档','我去翻了文档','查看了文档');
 group('read','看样式','样式','我瞧过样式表啦','查看了样式表');
 group('read','对改动','比对','我对过改动啦','比对了代码改动');
 group('read','查状态','版本','我查了改动清单','查看了版本状态');
 group('read','查提交','版本','我翻了提交记录','查看了提交记录');
 group('read','查分支','分支','我去看了分支','查看了分支');
 group('edit','改了文件','编辑','我改了下文件','处理了文件修改');
 group('edit','改文件','编辑','我在改文件呢','修改文件','编辑文件','写入文件','更新文件');
 group('edit','理文件','整理','我整理了文件','整理了文件');
 group('edit','理目录','整理','我整理了目录','整理了目录');
 group('terminal','终端操作','终端','我去终端忙了趟','执行了本地命令');
 group('terminal','用终端','终端','我在终端忙呢','执行本地命令','运行命令');
 group('terminal','跑脚本','脚本','我跑了段脚本','执行了脚本');
 group('terminal','编译代码','编译','我编译了代码','编译了代码');
 group('terminal','构建项目','构建','我跑了次构建','构建了项目');
 group('terminal','装依赖','依赖','我去装了依赖包','处理了项目依赖');
 group('terminal','查环境','环境','我核对了环境','检查了开发环境');
 group('terminal','终端异常','异常','终端有点不对劲','命令返回异常');
 group('tool','操作中断','中断','这一步停下啦','操作已中断');
 group('tool','操作失败','失败','这一步没成功','操作未成功','遇到错误');
 group('test','跑测试','测试','我在跑测试呀','运行测试','执行测试','运行单元测试');
 group('test','跑了测试','测试','我跑了一轮测试','运行了测试');
 group('test','查代码','检查','我检查了代码','检查了代码');
 group('test','查类型','类型','我核对了类型','检查了代码类型');
 group('test','验签名','验签','我核验了签名','核验了应用签名');
 group('search','查资料','查找','我去翻翻资料','查找资料','搜索资料','搜索网页','检索资料');
 group('search','搜网页','搜索','我上网搜了搜','搜索了网页');
 group('read','读网页','网页','我去看了网页','查看了网页');
 group('search','搜页内','页内','我在网页里找呢','在网页中查找');
 group('search','找文件','查找','我在找文件呀','搜索文件');
 group('search','搜文件','查找','我搜了下文件','搜索了文件');
 group('team','分派助手','分工','我喊来帮手啦','分派了助手','分派了两位助手');
 group('team','收到回报','回报','助手回我啦','收到了助手的回报');
 group('team','助手中断','中断','助手那边停啦','助手任务中断');
 group('team','协作中','协作','我和同事一起忙','加入协作','协作处理中','协调助手');
 group('team','核对建议','核对','我在核对建议呢','核对同事的建议');
 group('team','看同事','同事','我看了谁在线','查看了同事状态');
 group('team','问同事','请教','我去问同事啦','向同事请教');
 group('team','已散会','散会','我们聊完啦','结束了讨论');
 group('team','看答复','答复','我去看了回复','查看了答复');
 group('tool','看界面','界面','我去操作界面啦','操作了应用界面');
 group('read','查图像','图像','我检查了图片','检查了图像');
 group('read','查媒体','媒体','我看了媒体参数','检查了媒体信息');
 group('edit','音视频','媒体','我处理了音视频','处理了音视频');
 group('tool','压缩包','压缩','我处理了压缩包','处理了压缩包');
 group('tool','看配置','配置','我查了下配置','处理了配置文件');
 group('tool','数据库','数据','我去数据库忙啦','操作了数据库');
 group('tool','用了工具','工具','我刚用上小工具','调用了工具');
 group('tool','用工具','工具','我在用小工具呢','调用工具','处理工具步骤');
 group('tool','收到结果','结果','工具回信啦','收到了工具结果');
 group('tool','检查结果','检查','我在核对结果呢','检查执行结果');
 group('work','想办法','思考','让我想想办法','分析任务','正在思考');
 group('work','整理回复','回复','我在写回复呀','整理回复');
 group('work','理思路','整理','我理了理思路','整理了上下文');
 group('work','存了进度','保存','我存好进度啦','保存检查点');
 group('work','更新进度','进度','我来报进度啦','更新任务进度','更新了任务进展');
 group('work','接到任务','开工','收到，开工啦','收到任务','收到新任务','开始处理任务');
 group('work','收到回答','继续','收到你的回答啦','已收到你的回答');
 group('work','继续处理','继续','我接着忙啦','已结束等待','继续执行');
 group('work','核对交付','核对','我在核对交付呢','确认交付状态');
 group('work','收尾中','收尾','我在收尾啦','等待本轮结束');
 // The built-in replay follows the same rules as the live floor.
 group('read','看构图','构图','我在看构图说明','读取构图说明');
 group('edit','写对白','写作','我在给角色写对白','编写人物对白');
 group('edit','写文稿','写作','我在润色稿子','编辑文稿');
 group('edit','画场景','绘制','我在画场景呀','绘制场景');
 group('edit','画线路','绘制','我在画路线图','绘制城市线路');
 group('edit','画珊瑚','绘制','我在画小珊瑚','绘制珊瑚图谱');
 group('edit','画分镜','分镜','我在渲染分镜','渲染夜景分镜','渲染分镜');
 group('edit','记笔记','笔记','我在整理笔记','整理调研笔记','整理笔记');
 group('edit','调灯光','灯光','我在调灯光呀','调整夜景照明');
 group('read','看灯光','灯光','我在看灯照哪儿','核对照明范围');
 group('edit','做设计','设计','我在排工位呀','开始设计办公室');
 group('edit','画动线','动线','我在画动线呢','设计楼层动线','补充讨论室通道和座位安排');
 group('read','查布局','布局','我在检查布局','检查城市布局','检查工位布局','核对座位与动线');
 group('read','看脚本','脚本','我在看剪辑脚本','检查剪辑脚本');
 group('read','校对镜头','镜头','我在核对镜头','校对运镜','拆解镜头');
 group('read','对时长','时长','我在对时长呢','核对时长');
 group('read','校轨道','轨道','我在校准轨道','校准轨道数据');
 group('read','看角色','角色','我在理角色状态','整理角色状态');
 group('read','听音效','音效','我在听街景音效','核对街景音效');
 group('team','汇总结果','汇总','我在汇总成果','汇总两份工作结果');
 const fallback={kind:'work',text:'处理中',short:'忙碌',say:'我还在忙呀'};
 const meeting={kind:'team',text:'讨论中',short:'讨论',say:'我在和同事聊呢'};
 // taskFocus is a pair of vocabulary entries supplied by the native reader.
 // Never read the title, transcript or past steps to guess the current job.
 function speak(base,subject,intent){
   const s=subject, stage=base.text;
   let say,brief;
   if(['操作中断','操作失败','终端异常','收尾中','整理回复','收到回答','已散会','助手中断'].includes(stage))return base;
   if(stage==='跑测试'){
     say=s==='气泡'?'我在试新气泡呀':'我在测'+s+'呢';brief='我在测'+s
   }else if(stage==='跑了测试'){
     say='我给'+s+'跑了测试';brief=s+'测过啦'
   }else if(stage==='对改动'){
     say='我对过'+s+'的改动啦';brief='我对过'+s+'啦'
   }else if(stage==='想办法'){
     const how={fix:'怎么修',tune:'怎么调',write:'怎么写',draw:'怎么画',cut:'怎么剪',make:'怎么做'};
     say=Object.hasOwn(how,intent)?'我在想'+s+how[intent]:'我在琢磨'+s+'呢';brief='我在想'+s
   }else if(stage==='分派助手'){
     say='我给'+s+'找了帮手';brief=s+'有帮手啦'
   }else if(stage==='问同事'){
     say='我找同事聊'+s+'啦';brief='聊聊'+s
   }else if(base.kind==='team'||base.kind==='test'||['编译代码','构建项目','装依赖','验签名'].includes(stage)){
     return base
   }else if(['查资料','搜网页','读网页','搜页内'].includes(stage)){
     say= s==='竞品'?'我在翻竞品资料呢':'我在找'+s+'的资料';brief='我在查'+s
   }else if(['看代码','看文档','看样式','读文件','读了文件','读资料','看目录','搜文件','找文件'].includes(stage)){
     say='我在翻'+s+'的'+(stage==='看代码'?'代码':stage==='看样式'?'样式':'资料');brief='我在看'+s
     if(s==='代码'||s==='文档')say='我在翻'+s+'呢'
   }else if(['看图片','看了图片','看界面'].includes(stage)){
     say='我来瞧瞧'+s;brief='我在看'+s
   }else{
     const verb={tune:'调',make:'做',draw:'画',write:'写',fix:'修',cut:'剪',sort:'整理',
       research:'调研',analyze:'分析',review:'检查',test:'测'};
     if(!Object.hasOwn(verb,intent))return base;
     brief='我在'+verb[intent]+s;
     say=brief+'呢';
     if(s==='气泡'&&['tune','make'].includes(intent)){
       say='我在给大家换新气泡啦';brief='我在换新气泡'
     }else if(intent==='fix'){
       say='我在给'+s+'找毛病'
     }else if(s==='对白'&&intent==='write'){
       say='我在给角色写对白'
     }else if(s.length===4&&s.endsWith('头像')&&['draw','make'].includes(intent)){
       say='我在给'+s.slice(0,2)+'画头像'
     }else if(s.length===4&&s.endsWith('字幕')&&['make','write'].includes(intent)){
       say='我在给'+s.slice(0,2)+'配字幕'
     }else if(s==='竞品'&&intent==='research'){
       say='我在做竞品小调查'
     }else if(s==='头像'&&intent==='draw'){
       say='我在画新头像啦'
     }else if(intent==='sort'&&['素材','图片','表格'].includes(s)){
       say='我在给'+s+'排排队'
     }
   }
   return {...base,say,brief}
 }
 // One object per phrase so polling or animation frames do not replay the
 // label change animation. The monitor and history still use the same action.
 const voices=new Map();
 function action(p){
   if(p?.state!=='working'||p.manager||p.unread)return null;
   if(p.guest||p.discussion?.state==='asking')return meeting;
   const base=steps.get(p.step)||fallback;
   if(p.parent||!p.taskFocus||base===fallback)return base;
   const {subject,intent}=p.taskFocus;
   if(typeof subject!=='string'||!/^\p{Script=Han}{2,4}$/u.test(subject)||typeof intent!=='string'||!/^[a-z]{3,8}$/.test(intent))return base;
   const key=p.step+'|'+subject+'|'+intent;
   if(!voices.has(key)){
     if(voices.size>=256)voices.clear();
     voices.set(key,speak(base,subject,intent))
   }
   return voices.get(key)
 }
 function kind(p){
   return p?.state==='waiting'?'wait':action(p)?.kind||'unknown'
 }
 function label(p){
   if(p?.state==='waiting')return p.waitingKind==='approval'?'待审批':p.waitingKind==='input'?'等回答':'等确认';
   if(p?.state==='done')return p.parent?'已交接':p.unread?'待查收':'已完成';
   if(p?.state==='failed')return '失败';
   if(p?.state==='aborted')return '已中断';
   return action(p)?.text||'待确认'
 }

 // A mouse pause reveals up to three confirmed actions from this turn.
 // Never use an old log entry as the main bubble for an unknown new event.
 function history(p){
   const current=action(p);
   if(!current)return '';
   const trail=[];
   let last='';
   function add(item,at){
     if(!item||last===item.text)return;
     last=item.text;
     const when=Number.isFinite(at)&&at>0?new Date(at*1000):null;
     const stamp=when?String(when.getHours()).padStart(2,'0')+':'+String(when.getMinutes()).padStart(2,'0')+'  ':'';
     trail.push(stamp+item.text)
   }
   add(current,p.at);
   const log=p.log||[];
   for(let i=log.length-1;i>=0&&trail.length<3;i--){
     const row=log[i];
     if(!row||row.at>p.at||row.at<p.start)continue;
     add(steps.get(row.step),row.at)
   }
   return '最近动作'+'\n'+trail.join('\n')
 }

 // Nine-pixel silhouettes fit to the left of the seated employee's hair.
 // A = phosphor, W = highlight, B = second ink, * = glint.
 const icons={
   read:['#62ddff','#3476d5',[
     '.........','WWW...WWW','WWWW.WWWW','WAAW.WAAW','WWWW.WWWW',
     'WAAW.W**W','WWWW.WWWW','AAAW.WAAA','..BAAAB..']],
   edit:['#ff99cb','#ffcd61',[
     '......AA.','.....WAAA','....WWWA*','...WWBW..','..WWBW...',
     '.WWBW....','.BBW.....','.WB..AAAA','B........']],
   terminal:['#5effaf','#20898b',[
     '.........','WW.......','.WA......','..WA.....','...WA....',
     '..WA.....','.WA......','WW...****','.....BBBB']],
   test:['#71ffb7','#2ba6ef',[
     '..WWWWW..','...W.W...','...W.W...','..W...W..','..WAAAW..',
     '.WA**AAW.','.WAAAAAW.','WBBBBBBBW','.WWWWWWW.']],
   search:['#74eaff','#ffbf56',[
     '..WWW....','.WAAAW...','WA...AW..','WA.*.AW..','WA...AW..',
     '.WAAAWB..','..WWWBBB.','......BBB','.......BB']],
   team:['#cf9aff','#5fffe2',[
     '.AAAAA...','AAAAAAA..','AW.W.*A..','AAAAAAA..','.AA....B.',
     '.A.BBBBBB','...BWWWWB','....BBBBB','.......B.']],
   wait:['#ffb53e','#ff7636',[
     '...AAA...','..AAAAA..','..AA.AA..','.AAA.AAA.','.AAA.AAA.',
     'BAAAAAAAB','BAAA.AAAB','BAAAAAAAB','.BBBBBBB.']],
   tool:['#88bcff','#6974e9',[
     '.....WA..','....WA...','....WA..*','....WAAAA','...WWAAB.',
     '..WWAB...','.WWAB....','W.AB.....','AAB......']],
   work:['#78d4ff','#579cf7',[
     '.........','...*.....','..*W*....','.*WWW*...','..*W*..A.',
     '...*..AWA','.......A.','.BB......','.BB......']],
   unknown:['#b3c0d3','#6a7f9a',[
     '..AAAA...','.AA..AA..','.A...AA..','....AA...','...AA....',
     '...AA....','.........','...WW....','...BB....']]
 };
 // Compile runs once. The main scene already owns the display clock and
 // passes zero in reduced motion mode. No timers or activity counters here.
 const sprites={};
 for(const [key,[ink,shadow,pixels]] of Object.entries(icons)){
   const runs=[];
   pixels.forEach((line,y)=>{
     for(const m of line.matchAll(/([AWB*])\1*/g)){
       runs.push([m[1],2*m.index,2*y,2*m[0].length])
     }
   });
   sprites[key]={ink,shadow,runs}
 }
 function draw(ctx,a,t){
   const key=kind(a.p),{ink,shadow,runs}=sprites[key];
   const x=a.x-31,y=a.y-125;
   const lit=t===0||Math.floor(t*2)%3!==2;
   const palette={A:ink,B:shadow,W:'#faffff','*':lit?'#fffbdc':ink};
   ctx.save();
   ctx.fillStyle='#071427f7';ctx.fillRect(x,y+1,24,22);
   ctx.fillStyle=shadow;ctx.fillRect(x+1,y,22,1);ctx.fillRect(x+1,y+23,22,1);
   ctx.fillStyle=ink;ctx.fillRect(x+1,y,6,1);ctx.fillRect(x+17,y+23,6,1);
   for(const [tone,dx,dy,w] of runs){
     ctx.fillStyle=palette[tone];ctx.fillRect(x+3+dx,y+3+dy,w,2)
   }
   ctx.restore()
 }
 const api={kind,label,draw,action,history};
 if(typeof window==='object')window.DeskStatus=api;
 if(typeof module==='object')module.exports=api
})();
