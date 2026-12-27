'use strict';
// Post-campaign micro-vignettes: short 3-4 line slices of studio life unlocked
// naturally after completing the 4 main acts. Stored locally without altering
// the native StoryProgress schema.
window.StoryVignettes=(()=>{
 const STORAGE_KEY='neon.vignettes.v1';
 const list=[
  {id:'rain',title:'雨滴敲在玻璃上',tag:'雨天彩蛋',room:'garden',prop:'cup',
   when:b=>b?.life?.weather==='rain'||b?.life?.owned?.includes('rain'),
   lines:[
    ['澈','下雨天最适合把键盘声音调小，听雨点打在雨棚上。'],
    ['满','我顺手热了两杯姜茶——外面湿答答的，楼上干干爽爽才最舒服。'],
    ['澈','楼下那几个任务还在跑，咱们先借这场雨发三分钟呆。'],
    ['满','三分钟太短了，至少发到雨变小为止！']
   ]},
  {id:'snow',title:'雪落满栏杆',tag:'飘雪彩蛋',room:'garden',prop:'cup',
   when:b=>b?.life?.weather==='snow'||b?.life?.owned?.includes('snow'),
   lines:[
    ['满','快看！栏杆上已经积了一层薄薄的白雪，连霓虹灯都变温柔了。'],
    ['澈','你的围巾还没系好就冲上天台，冻成雪人我可不负责搬下楼。'],
    ['满','才不会！下雪夜在顶楼喝热饮，可是工作室隐藏福利。'],
    ['澈','行，那这杯最热的先塞你手里暖着。']
   ]},
  {id:'late',title:'二十三点的灯',tag:'深夜陪伴',room:'spa',prop:'cup',
   when:()=>{const h=new Date().getHours();return h>=22||h<5},
   lines:[
    ['澈','已经这么晚了，你还在盯着屏幕啊。'],
    ['满','别跟楼下那些 AI 比耐力啦，它们不用睡觉，可你需要。'],
    ['澈','今天的进度已经很棒了，剩下的留给明天的自己吧。'],
    ['满','泡完这会儿就早点收工，晚安，明天见。']
   ]},
  {id:'games',title:'四楼传来的搓招声',tag:'游戏厅彩蛋',room:'games',prop:'gamepad',
   when:b=>!!b?.social?.rooms?.includes('games'),
   lines:[
    ['满','救命！小澈你刚才不是说自己从没碰过格斗街机吗？！'],
    ['澈','嗯，我只说没碰过，没说看不懂帧数和出招表。'],
    ['满','耍赖！不许用写代码的思路打街机！下一局换双人合作关！'],
    ['澈','行，这回我站二号位掩护你，绝对不抢人头。']
   ]},
  {id:'pond',title:'池边新来的尾巴',tag:'锦鲤彩蛋',room:'garden',prop:'notes',
   when:b=>!!b?.leisure?.garden,
   lines:[
    ['澈','你看红白那条锦鲤，每次脚步声刚到池边，它第一个冲出来抢食。'],
    ['满','像极了楼下刚接到新任务的助手，积极得让人不好意思不夸它。'],
    ['澈','那以后每次大项目顺顺利利收工，咱们就多撒一把鱼食庆祝。'],
    ['满','成交！全池子的锦鲤替你鼓掌。']
   ]},
  {id:'cat',title:'年糕的秘密日记',tag:'猫屋彩蛋',room:'cat',prop:'cat',
   when:b=>!!b?.leisure?.cat&&((b?.leisure?.catDays||0)>=2||(b?.life?.owned||[]).filter(id=>['tux','cream','smoke','calico','snowball','tabby','lihua','maine','cindy'].includes(id)).length>=1),
   lines:[
    ['满','破案了！昨天莫名其妙多出三行乱码的文档，凶手正在猫窝里打呼噜。'],
    ['澈','年糕一爪子踩出来的代码说不定比咱们改半天还稳。'],
    ['满','别惯着它啦！……算了，看它翻肚皮这么诚恳，先摸两把再说。'],
    ['澈','看来这栋楼真正的老板其实一直住在二楼。']
   ]}
 ];

 function loadSeen(){
  try{return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY)||'[]'))}catch{return new Set()}
 }
 function markSeen(id){
  const s=loadSeen();s.add(id);
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify([...s]))}catch{}
 }
 function available(book){
  if((book?.story?.completed||0)<6)return [];
  const seen=loadSeen();
  return list.filter(v=>{try{return !!v.when(book)}catch{return false}}).map(v=>({...v,seen:seen.has(v.id)}))
 }
 function unreadCount(book){return available(book).filter(v=>!v.seen).length}
 function describe(id){
  const v=list.find(x=>x.id===id);if(!v)return null;
  const both=(a,b)=>({'满':{action:a,spot:'left'},'澈':{action:b,spot:'right'}});
  const lines=v.lines.map(([who,text],i)=>({
   who,text,action:who==='满'?(i%2?'wave':'talk'):(i%2?'talk':'point'),
   cast:['满','澈'],focus:who,prop:v.prop,
   blocking:both(who==='满'?(i%2?'wave':'talk'):'listen',who==='澈'?(i%2?'talk':'point'):'listen')
  }));
  return {
   key:'vignette:'+v.id,chapter:0,step:0,room:v.room,mode:'quiet',cast:['满','澈'],
   focus:'满',prop:v.prop,opening:lines[0],ending:lines.at(-1),lines,
   title:v.title,tag:v.tag,vignetteId:v.id
  }
 }
 return {list,available,unreadCount,describe,markSeen}
})();
