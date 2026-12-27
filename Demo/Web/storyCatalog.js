'use strict';
// Story content is independent of the authoritative save/reward ledger.
// Six growth acts with five saved beats each: opening, choice, preparation, together, ending.
const StoryCatalog=(()=>{
 const chapters=[
  {id:1,title:'严禁在楼上谈工作',caption:'开张第一个摸鱼角，严防违禁词',minutes:'2—3分钟',icon:'paw',
   choices:[['cat','先弄个猫屋','小澈举手：外套上还差几根猫毛'],['cafe','先搭咖啡角','小满举手：楼下速溶喝出工伤了']],
   reward:'首个生活场所与一件专属摆件',
   beats:[
    [['满','老板——哦不对，上楼不喊职称！你终于上来了。'],['澈','她已经在天台彩排三遍开场白了。'],['满','闭嘴！楼上立条死规矩：严禁聊需求、聊排期、提“顺便改一下”。']],
    [['澈','刚才那句，你已经一口气说了三个违禁词。'],['满','……那从现在开始算！你来定，第一个歇脚地儿先弄啥？']],
    [['澈','场地腾出来了，我先替大家试试椅子软不软。'],['旁白','可以直接开张叫小满上来，或者先顺手挪挪家具。']],
    [['满','当当当！连夜挑的彩虹毛线——诶，年糕怎么直奔你去了？'],['澈','可能因为它闻出来，我今天最不想干活。'],['满','明明是我扛上来的猫窝！……行吧，沾了猫毛你今天别想洗外套了。'],['澈','正好省一次洗衣机。你也来摸一把？耳朵尖热乎乎的。']],
    [['满','别说，上来吹会儿风，刚才差点气炸的 bug 都没那么讨厌了。'],['澈','嘘，又一个违禁词。今天就算正式开张，以后累了就上楼坐会儿。']]],
   goal:'给楼上开张第一个歇脚地儿',next:'楼上总算开张了。给这间房再添几件小物，看看会亮起什么变化。'},
  {id:2,title:'让房间真正亮起来',caption:'添置几件小物，把空屋养成自己的窝',minutes:'2—3分钟',icon:'heart',
   choices:[['cozy','摆得暖一点','留出靠窗发呆和看书的角落'],['lively','摆得热闹点','多放几件好玩的小物方便大家串门']],
   reward:'30 装修补贴积分；好友关系升温',
   beats:[
    [['满','刚才进门我差点没认出来——这屋里终于不像样板间了！'],['澈','几件小摆件放上去，整间房的灯光都柔和了不少。']],
    [['满','既然已经有了点家的样子，接下来往哪种气质折腾？你拍板！'],['澈','顺手把这笔楼上装修补贴也记账上，够你再去挑几件喜欢的。']],
    [['澈','我把顺手的小物都理齐了，动线宽敞，猫和人都不会撞脚。'],['旁白','随时可以进去自由挪动或转向，也可以直接叫小满过来验收。']],
    [['满','哇！空气里飘出来的这个氛围感，比楼下会议室强一万倍！'],['澈','你看，花点心思打理的空间，真的会反过来照顾人。'],['满','那必须的！等另一间房也开张，咱们就在屋顶搞顿像样的烧烤。']],
    [['澈','从今天起，这层楼就算真正住进生活气了。'],['满','收下这 30 分装修补贴，继续把整栋楼慢慢填满吧！']]],
   goal:'打理好第一间生活空间，收下装修补贴',next:'房间亮起来了！买下另一间首房并陪伴工作室度过第 2 天，就能开启天台烧烤。'},
  {id:3,title:'谁把第一串烤成炭了',caption:'三页团建方案，败给一把孜然',minutes:'2—3分钟',icon:'heart',
   choices:[['share','现在就分着吃','趁热开动，先救下没焦的那几串'],['save','先留一盘保温','给楼下还在忙的同事留个位置']],
   reward:'庭院烧烤架；好友解锁纸飞机',
   beats:[
    [['满','看好了！这是我通宵写的《屋顶烧烤执行 SOP》，连翻面角度都标了。'],['澈','你这页数比上周周报还厚。炭点着了吗？'],['满','……这就去点！我怕准备不周到，大家吃不痛快嘛。']],
    [['澈','别写步骤七了，再等下去碳水都要烤成纯碳了。'],['满','好吧好吧，老板你拍板——第一批烤好怎么分？']],
    [['旁白','烧烤架滋滋冒起白烟，孜然味顺着天台飘开了。'],['澈','你那三页 SOP 背面全是空的，不如折成纸飞机试试？']],
    [['满','算了，SOP 作废！第一串归你，焦的那串我闭眼吞了。'],['澈','不用勉强，焦的拿来当炭接着烧就行。纸飞机折好了。'],['满','走你！以后谁在楼上喊加班，就拿纸飞机精准砸他工位。']],
    [['澈','这串火候居然正好，比你写的方案靠谱。'],['满','那必须的！对了，听说小澈在天台发现了一颗奇怪的“加班星”。']]],
   goal:'救下第一批烤串，顺手放飞一架纸飞机',next:'天台飘起孜然香了，好友之间还能互扔纸飞机。听说小澈发现了神秘的“加班星”。'},
  {id:4,title:'水面与天台的风',caption:'望远镜大乌龙，顺带撞上风车秘密',minutes:'2—3分钟',icon:'moon',
   choices:[['star','先找那颗“加班星”','顺便记个观察便笺，看看它啥来头'],['city','先数对面写字楼','看看哪一层比咱们还卷']],
   reward:'观星望远镜、雏菊花盆、薄荷风车与首条家具奇遇',
   beats:[
    [['澈','嘘，我发现天上有颗星星，每天九点半准点亮着陪咱们加班。'],['满','这么敬业？快把望远镜支起来，我得向它致敬！']],
    [['满','不过现在光线还亮着，咱们先拿望远镜看点啥？'],['澈','都行，你定个方向，我来调焦。']],
    [['澈','调清楚了……嗯，那颗“加班星”正在闪红绿灯，好像是晚班飞机。'],['满','哈哈哈哈！白感动半天！顺手把花店捎回来的雏菊和薄荷风车摆庭院里，别浪费这阵风。'],['旁白','把雏菊花盆和薄荷风车摆在庭院里，好像会吹出意想不到的小事。']],
    [['旁白','风车停了，叶片上托着一朵雏菊。窗边正好摊着一本读到一半的书。'],['满','咦，风车居然把一朵小雏菊吹卡在叶片上了——要不要轻轻拨一下？']],
    [['旁白','花瓣打着旋落在上次停下的那一页。以后见到这朵小花，就知道从哪里读起了。'],['满','白捡一枚天然书签！感觉这阵风比咱们还会挑书页。'],['澈','今晚这趟没白来。下回找个下雨夜，咱们凑局游戏放松一下？']]],
   goal:'用望远镜破案，触发庭院第一条家具奇遇',next:'雏菊书签已收录进奇遇簿。等凑齐雨夜氛围或 4F 游戏厅，再来一场双人放松局。'},
  {id:5,title:'雨夜与四楼二号玩家',caption:'听雨、摸手柄，谁赢谁请宵夜',minutes:'2—3分钟',icon:'moon',
   choices:[['coop','双人合击通关','一个掩护一个输出，谁也别掉队'],['versus','认真切磋一局','输的人负责去泡两杯热饮']],
   reward:'细雨天气（若已拥有则改赠《窗边素描》曲目或 30 积分回礼）',
   beats:[
    [['满','每次窗外起雾或者飘点小雨，就特别想窝在屋里听着雨声打两把游戏。'],['澈','难得你不写三页攻略，直接上来就想抢二号手柄？']],
    [['满','以前一个人打总觉得少了点什么，现在终于有固定搭档了。今晚怎么玩？'],['澈','听老板的——顺便把雨夜氛围也备好了。']],
    [['澈','手柄热好了，顺手调了点舒服的背景灯光。'],['旁白','无论窗外是晴还是雨，楼上永远留着一块不用赶进度的空位。']],
    [['满','哎哎哎左边左边！我刚才明明按的是跳，怎么变成原地挥手了！'],['澈','没关系，我替你挡住这波了。你看，按错键也能打出隐藏连招。'],['满','哈哈哈哈！这一局比修通十个测试还解压！']],
    [['澈','手酸了吧？这回真该去顶楼把温泉足汤蓄满热水了。'],['满','同意！攒了这么多日子的回忆，最后一场得拍张正经合影留念。']]],
   goal:'来一局不计胜负的双人放松时光',next:'雨夜与欢笑都记下来了。最后一站：5F 温泉足汤与正式工作室合影。'},
  {id:6,title:'工牌先摘了，拍一张',caption:'泡脚收官，拒绝证件照式摆拍',minutes:'2—3分钟',icon:'heart',
   choices:[['laugh','别绷着，随便笑','谁笑岔气就留谁，拒绝工牌证件照'],['quiet','装作很松弛','假装咱们每天都这么悠闲']],
   reward:'5F 温泉足汤与正式入柜的工作室合影',
   beats:[
    [['满','刚来的时候，我还怕拉你上楼摸鱼会被扣绩效。'],['澈','现在你连老板泡脚喜欢几度水都打听清楚了。']],
    [['澈','5F 温泉足汤蓄好热水了，今天顺手拍张工作室合影？'],['满','行！不过先说好，拍成哪种画风？你来定！']],
    [['澈','嘶——水温刚好，泡到脚趾发皱我都不想下楼了。'],['满','快别晃水！把工牌先藏起来，咱们这就准备笑！']],
    [['满','好了好了，三、二、一——'],['澈','等等，我眼睛好像闭了一半——'],['旁白','快门按下的瞬间，热气和笑声一起装进了相纸里。']],
    [['满','哈哈，虽然有点歪，但比正经工牌照顺眼一百倍！'],['澈','楼下那些 AI 跑得飞快，但真正会累的是盯着屏幕的人吧。'],['满','以后不管多晚收工，楼上的灯和热水都一直给你留着。'],['澈','先泡完这桶水再说。']]],
   goal:'拍下一张真正留在相册里的工作室合影',next:'六幕成长故事已完成！楼上微剧场已永久解锁，继续冲刺工作室星级、成就奖杯与全层奇遇吧。'}
 ];
 const speakers={满:{name:'小满',source:'cindy',style:1},澈:{name:'小澈',source:'codex',style:0},旁白:{name:'',source:'',style:0}};
 function choice(state,id){return state?.choices?.[String(id)+':1']||''}
 function room(id,state){
  if(id===1||id===2)return state?.firstRoom||'cat';
  return ({3:'garden',4:'garden',5:'garden',6:'spa'})[id]||'garden'
 }
 function activity(id,state){return ({1:state?.firstRoom==='cafe'?'cafe':'cat',2:state?.firstRoom==='cafe'?'cafe':'cat',3:'grill',4:'chat',5:'chat',6:'spa'})[id]||'chat'}
 function lines(id,step,state,book){
  const c=chapters[id-1];if(!c)return [];
  if(id===1&&step===2&&state?.firstRoom==='cafe')return [
   ['澈','吧台腾干净了，我先替大家试试椅子软不软、豆子香不香。'],
   ['旁白','可以直接开张叫小满上来，或者先顺手挪挪家具。']
  ];
  if(id===1&&step===3&&state?.firstRoom==='cafe')return [
   ['满','第一杯手冲到位！趁热喝——对了，楼下那个方案我觉得还能再……'],
   ['澈','哔——违禁词警告。按你自己的规矩，罚你再磨一壶。'],
   ['满','啊对不起！嘴巴自己抢答了！撤回撤回！'],
   ['澈','行，豆子挺香，初犯免罚。这杯最热的留给刚上楼的人。']
  ];
  if(id===2&&step===3&&choice(state,2)==='lively')return [
   ['满','这摆法太有生活气了！下班一推门就想拉着大伙儿过来唠两句。'],
   ['澈','热闹归热闹，角落还是给想安静发呆的人留了位子。'],
   ['满','等另一间房也开张，咱们就在屋顶搞顿像样的烧烤！']
  ];
  if(id===3&&step===0&&book?.leisure?.cat&&book?.social?.rooms?.includes('cafe'))return [
   ['满','猫屋和咖啡厅都开张了，今天必须搞场像样的屋顶烧烤！这是我通宵写的《执行 SOP》！'],
   ['澈','你这页数比上周周报还厚。炭点着了吗？'],
   ['满','……这就去点！我怕准备不周到，大家吃不痛快嘛。']
  ];
  if(id===3&&step===3&&choice(state,3)==='save')return [
   ['满','行，最好看的两串扣盘里保温，留给楼下收尾的同事。'],
   ['澈','盘子盖严实了，现在能坐下吃自己的了吗？'],
   ['满','能！顺手把三页 SOP 折了纸飞机，有空咱俩对扔。']
  ];
  if(id===4&&step===0&&book?.leisure?.garden)return [
   ['澈','刚喂完锦鲤池里那几条抢食的小家伙，顺便发现天上有颗星星每天九点半准点陪咱们加班。'],
   ['满','这么敬业？快把望远镜支起来，我得向它致敬！']
  ];
  if(id===4&&step===2&&choice(state,4)==='city')return [
   ['满','数到第十一扇亮着的窗了，对面好像也有人在伸懒腰——顺便一抬头，那颗“加班星”居然在闪红绿灯！'],
   ['澈','破案了，是晚班飞机。趁这阵晚风正好，把捎回来的雏菊花盆和薄荷风车摆庭院里吧。'],
   ['旁白','把雏菊花盆和薄荷风车摆在庭院里，好像会吹出意想不到的小事。']
  ];
  if(id===5&&step===3&&choice(state,5)==='versus')return [
   ['满','不算不算！刚才那局我手柄滑了一下，三局两胜才算正式成绩！'],
   ['澈','行，那这杯热饮还是算我请，你先歇两分钟别把按键按冒烟了。'],
   ['满','哈哈哈哈！这一局比修通十个测试还解压！']
  ];
  if(id===6&&step===0&&book?.social?.rooms?.includes('games'))return [
   ['满','刚在 4F 搓街机搓得手指发酸，真没想到当初那张摸鱼提案，真被你盖成了一栋楼。'],
   ['澈','而且你连老板泡脚喜欢几度水都打听清楚了。']
  ];
  if(id===6&&step===2&&choice(state,6)==='quiet')return [
   ['满','装松弛的话，我手该往哪儿放？怎么越装越像拍年会宣传照……'],
   ['澈','把脚放进热水里就松弛了。来，别盯着镜头硬绷着。']
  ];
  if(id===6&&step===4){
   const recall=state?.firstRoom==='cafe'
    ?'当初说好只是上楼喝一口手冲，结果真把这里熬成了避风港。'
    :'从你第一天拍板要先搭猫屋，我就知道这栋楼肯定差不了。';
   return [
    ['满','哈哈，虽然有点歪，但比正经工牌照顺眼一百倍！'],
    ['澈',recall],
    ['满','楼下那些 AI 跑得飞快，但真正会累的是盯着屏幕的人——以后不管多晚，楼上的热水都给你留着。'],
    ['澈','先泡完这桶水再说。']
   ];
  }
  return c.beats[step]||[]
 }
 function hasLitEffect(book){
  const layout=book?.decor?.layout||{};
  return Object.values(layout).some(pieces=>Object.entries(pieces||{}).filter(([k,v])=>Number(k)>3&&v>0).length>=3)
 }
 function hasCustomAmbience(book){
  const owned=book?.life?.owned||[];
  return ['rain','snow','sea','mountain','orbit'].some(id=>owned.includes(id))
 }
 function unlock(id,book={}){
  const credits=Number(book?.credits)||0,parcels=(book?.parcels||[]).length,progress=Math.max(parcels*10,credits);
  const rooms=book?.social?.rooms||[],leisure=book?.leisure||{},first=book?.story?.firstRoom||'';
  const days=Number(book?.activeDays)||0;
  if(id===1)return {ok:true,summary:'',shopRoom:'',credits,progress,target:0,days};
  if(id===2){
   const ok=hasLitEffect(book)||progress>=50;
   return {ok,summary:'在任意楼层摆满 3 件小物点亮特效，或累计完成 5 次交付（50 分）',shopRoom:first||'cat',credits,progress,target:50,days};
  }
  if(id===3){
   const other=first==='cafe'?'cat':'cafe',otherName=other==='cat'?'办公室猫窝':'咖啡厅';
   const ok=(!!leisure.cat&&rooms.includes('cafe')&&days>=2)||progress>=100;
   return {ok,summary:'解锁'+otherName+'且累计 2 个活跃日（当前 '+days+' 天），或累计完成 10 次交付（100 分）',shopRoom:other,credits,progress,target:100,days};
  }
  if(id===4){
   const ok=((rooms.includes('roof')||!!leisure.garden)&&days>=3)||progress>=180;
   return {ok,summary:'解锁天台花园 / 锦鲤庭院且累计 3 个活跃日（当前 '+days+' 天），或累计完成 18 次交付（180 分）',shopRoom:'garden',credits,progress,target:180,days};
  }
  if(id===5){
   const ok=((rooms.includes('games')||hasCustomAmbience(book))&&days>=5)||progress>=280;
   return {ok,summary:'解锁 4F 游戏厅（或添置天气/远景）且累计 5 个活跃日（当前 '+days+' 天），或累计完成 28 次交付（280 分）',shopRoom:'games',credits,progress,target:280,days};
  }
  if(id===6){
   const ok=(days>=7&&(book?.story?.completed||0)>=5)||progress>=400;
   return {ok,summary:'累计 7 个活跃日（当前 '+days+' 天），或累计完成 40 次交付（400 分）',shopRoom:'games',credits,progress,target:400,days};
  }
  return {ok:false,summary:'',shopRoom:'',credits,progress,target:0,days};
 }
 return {chapters,speakers,room,activity,lines,choice,unlock,get:id=>chapters[id-1]};
})();
if(typeof module==='object')module.exports=StoryCatalog;
else window.StoryCatalog=StoryCatalog;
