'use strict';
// Presentation only. A cue is a complete stage snapshot, so re-entering or
// skipping an animation never needs to replay earlier cues or award anything.
const StoryDirection=(()=>{
 const catalog=typeof module==='object'?require('./storyCatalog.js'):window.StoryCatalog;
 const pair=['满','澈'];
 const actions=['arrive','wave','talk','listen','read','offerBook','offerCake','feed','water','game',
  'offerSkewer','saveSeat','lookWindow','windBookmark','photo','rest','pet','sip','foldPlane','point','write'];
 const props=['cat','cup','book','cake','fish','wateringCan','gamepad','skewer','plate','paperPlane',
  'window','notes','telescope','windmill','bookmark','camera','photo'];
 const at=(action,spot,enter=false)=>({action,spot,...(enter?{enter:true}:{})});
 const cue=(action,extra={})=>({action,...extra});
 const solo=(who,action,prop,spot='center')=>({cast:[who],prop,focus:who,blocking:{[who]:at(action,spot)}});
 const both=(a='listen',b='listen')=>({'满':at(a,'left'),'澈':at(b,'right')});
 const scene=(mode,room,prop,cues,extra={})=>({mode,room,prop,cast:pair,cues,...extra});

 function choreography(id,step,state){
  const choice=catalog.choice(state,id),room=catalog.room(id,state);
  switch(id){
   case 1:{
    // Opening starts on the free rooftop; the chosen room appears after step 1 grants it.
    const cat=state.firstRoom!=='cafe';
    return [
     scene('visit','garden','notes',[
      cue('wave',{blocking:{'满':at('arrive','left',true),'澈':at('listen','right')}}),
      cue('talk',{blocking:both('listen','talk')}),
      cue('wave',{blocking:both('wave','listen')})
     ],{opening:{...solo('澈','rest','notes','right')}}),
     scene('shared','garden','notes',[
      cue('talk',{blocking:both('listen','talk')}),
      cue('point',{blocking:both('point','listen')})
     ]),
     scene('solo',room,cat?'cat':'cup',[
      cue('point',solo('澈','point',cat?'cat':'cup')),
      cue('rest',{...solo('澈','rest',cat?'cat':'cup'),focus:'prop'})
     ],{cast:['澈']}),
     scene('shared',room,cat?'cat':'cup',cat?[
      cue('pet',{blocking:both('point','pet'),focus:'prop'}),
      cue('pet',{blocking:both('listen','pet')}),
      cue('pet',{blocking:both('pet','pet'),focus:'prop'}),
      cue('rest',{blocking:both('pet','rest')})
     ]:[
      cue('sip',{blocking:{'满':at('arrive','left',true),'澈':at('sip','right')}}),
      cue('sip',{blocking:both('listen','sip')}),
      cue('talk',{blocking:both('talk','sip')}),
      cue('sip',{blocking:both('sip','sip'),focus:'prop'})
     ],{opening:{cast:pair,prop:cat?'cat':'cup',blocking:{'满':at('arrive','left',true),'澈':at(cat?'pet':'sip','right')}}}),
     scene('quiet',room,cat?'cat':'cup',[
      cue('rest',{blocking:both(cat?'pet':'sip','rest')}),
      cue('talk',{blocking:both('rest','talk')})
     ])
    ][step]
   }
   case 2:{
    const cat=state.firstRoom!=='cafe';
    const prop=cat?'book':'cake';
    return [
     scene('visit','garden','notes',[
      cue('wave',{blocking:{'满':at('arrive','left',true),'澈':at('listen','right')}}),
      cue('talk',{blocking:both('listen','talk')})
     ],{opening:{...solo('澈','rest','notes','right')}}),
     scene('shared','garden','notes',[
      cue('point',{blocking:both('point','listen')}),
      cue('write',{blocking:both('listen','write'),focus:'prop'})
     ]),
     scene('solo',room,prop,[
      cue('point',solo('澈','point',prop)),
      cue('rest',{...solo('澈','rest',prop),focus:'prop'})
     ],{cast:['澈']}),
     scene('shared',room,prop,[
      cue('wave',{blocking:{'满':at('arrive','left',true),'澈':at('listen','right')}}),
      cue(cat?'offerBook':'offerCake',{blocking:both('listen',cat?'offerBook':'offerCake'),focus:'prop'}),
      cue('talk',{blocking:both('talk','rest')})
     ]),
     scene('quiet',room,prop,[
      cue('rest',{blocking:both('rest','talk')}),
      cue('wave',{blocking:both('wave','rest')})
     ])
    ][step]
   }
   case 3:
    return [
     scene('solo','garden','notes',[
      cue('write',solo('满','write','notes','left')),
      cue('arrive',{blocking:{'满':at('write','left'),'澈':at('arrive','right',true)}}),
      cue('write',{blocking:both('write','listen'),focus:'prop'})
     ],{opening:{cast:[],prop:'notes',focus:'prop'}}),
     scene('shared','garden','notes',[
      cue('point',{blocking:both('listen','point')}),
      cue('write',{blocking:both('write','listen'),focus:'prop'})
     ]),
     scene('detail','garden','skewer',[
      cue('rest',{cast:[],focus:'prop'}),
      cue('foldPlane',{prop:'paperPlane',blocking:both('listen','foldPlane')})
     ]),
     scene('shared','garden',choice==='save'?'plate':'skewer',choice==='save'?[
      cue('saveSeat',{blocking:both('saveSeat','listen'),focus:'prop'}),
      cue('offerSkewer',{prop:'skewer',blocking:both('rest','offerSkewer')}),
      cue('foldPlane',{prop:'paperPlane',blocking:both('foldPlane','rest')})
     ]:[
      cue('offerSkewer',{blocking:both('offerSkewer','listen'),focus:'prop'}),
      cue('foldPlane',{prop:'paperPlane',blocking:both('rest','foldPlane')}),
      cue('point',{prop:'paperPlane',blocking:both('point','foldPlane')})
     ]),
     scene('shared','garden','skewer',[
      cue('offerSkewer',{blocking:both('listen','offerSkewer')}),
      cue('offerSkewer',{blocking:both('offerSkewer','rest')})
     ])
    ][step];
   case 4:
    return [
     scene('visit','garden','notes',[
      cue('lookWindow',solo('澈','lookWindow','notes','right')),
      cue('arrive',{blocking:{'满':at('arrive','left',true),'澈':at('listen','right')}})
     ],{opening:{cast:[],prop:'notes',focus:'prop'}}),
     scene('shared','garden','notes',[
      cue('point',{blocking:both('point','listen')}),
      cue('write',{blocking:both('listen','write'),focus:'prop'})
     ]),
     scene('detail','garden','telescope',choice==='city'?[
      cue('lookWindow',{blocking:both('lookWindow','listen')}),
      cue('point',{prop:'windmill',blocking:both('listen','point'),focus:'prop'}),
      cue('rest',{cast:[],prop:'windmill',focus:'prop'})
     ]:[
      cue('lookWindow',{blocking:both('listen','lookWindow')}),
      cue('point',{prop:'windmill',blocking:both('point','listen'),focus:'prop'}),
      cue('rest',{cast:[],prop:'windmill',focus:'prop'})
     ]),
     scene('detail','garden','windmill',[
      cue('rest',{cast:[],focus:'prop'}),
      cue('point',{...solo('满','point','windmill','left'),focus:'prop'})
     ],{opening:{cast:[],prop:'windmill',focus:'prop'}}),
     scene('detail','garden','bookmark',[
      cue('windBookmark',{cast:[],focus:'prop'}),
      cue('read',{blocking:both('read','listen'),focus:'prop'}),
      cue('point',{blocking:both('read','point'),prop:'camera'})
     ],{opening:{cast:[],prop:'bookmark',focus:'prop'}})
    ][step];
   case 5:
    return [
     scene('quiet','garden','window',[
      cue('lookWindow',{blocking:both('lookWindow','listen')}),
      cue('talk',{blocking:both('listen','talk')})
     ]),
     scene('shared','garden','gamepad',[
      cue('point',{blocking:both('point','listen'),focus:'prop'}),
      cue('talk',{blocking:both('listen','talk')})
     ]),
     scene('detail','garden','gamepad',[
      cue('point',solo('澈','point','gamepad','right')),
      cue('rest',{cast:[],prop:'gamepad',focus:'prop'})
     ],{opening:{cast:[],prop:'gamepad',focus:'prop'}}),
     scene('shared','garden','gamepad',[
      cue('wave',{blocking:both('wave','listen')}),
      cue('point',{blocking:both('listen','point')}),
      cue('wave',{blocking:both('wave','rest')})
     ]),
     scene('quiet','garden','cup',[
      cue('talk',{blocking:both('listen','talk')}),
      cue('wave',{blocking:both('wave','rest')})
     ])
    ][step];
   case 6:
    return [
     scene('quiet','garden','notes',[
      cue('talk',{blocking:both('talk','listen')}),
      cue('point',{blocking:both('listen','point')})
     ]),
     scene('shared','garden','camera',[
      cue('point',{blocking:both('listen','point')}),
      cue('photo',{blocking:both('photo','listen'),focus:'prop'})
     ]),
     scene('visit','spa','camera',choice==='quiet'?[
      cue('rest',{blocking:{'满':at('rest','left',true),'澈':at('rest','right',true)}}),
      cue('rest',{blocking:both('rest','rest')})
     ]:[
      cue('rest',{blocking:{'满':at('rest','left',true),'澈':at('rest','right',true)}}),
      cue('wave',{blocking:both('wave','rest')})
     ]),
     scene('shared','spa','camera',[
      cue('photo',{blocking:both(choice==='quiet'?'rest':'wave','rest')}),
      cue('photo',{blocking:both(choice==='quiet'?'rest':'wave',choice==='quiet'?'rest':'wave')}),
      cue('photo',{blocking:both('photo','photo'),focus:'prop'})
     ]),
     scene('quiet','spa','photo',[
      cue('read',{blocking:both('read','rest'),focus:'prop'}),
      cue('rest',{blocking:both('rest','rest')}),
      cue('talk',{blocking:both('talk','rest')}),
      cue('talk',{blocking:both('rest','talk')})
     ])
    ][step]
  }
 }

 function snapshot(source,base,who='旁白'){
  const cast=[...(source.cast??base.cast??[])];
  const inherited=source.blocking||base.blocking||{};
  const blocking={};
  cast.forEach((key,index)=>{
   blocking[key]={action:key===who?(source.action||'talk'):'listen',spot:index===0?'left':index===1?'right':'center',...inherited[key]}
  });
  return {cast,focus:source.focus??(who==='旁白'?'prop':who),prop:source.prop??base.prop??'',blocking}
 }
 function describe(chapter,step,state={},book=null){
  if(!Number.isInteger(chapter)||!Number.isInteger(step)||chapter<1||chapter>catalog.chapters.length||step<0||step>4)return null;
  const spec=choreography(chapter,step,state);
  const lines=catalog.lines(chapter,step,state,book).map(([who,text],i)=>{
   const direction=spec.cues[i]||{};
   return {who,text,action:direction.action||'talk',...snapshot(direction,spec,who)}
  });
  const opening=snapshot(spec.opening||spec.cues[0]||{},spec,lines[0]?.who);
  const last=lines.at(-1);
  return {key:[chapter,step,catalog.choice(state,chapter),state.firstRoom||''].join(':'),
   chapter,step,room:spec.room,mode:spec.mode,cast:[...new Set([...opening.cast,...lines.flatMap(line=>line.cast)])],focus:opening.focus,prop:spec.prop,
   opening,ending:snapshot(last||{},spec,last?.who),lines}
 }
 function currentCue(chapter,step,state={},lineIndex=0,book=null){
  const scene=describe(chapter,step,state,book);
  if(!scene)return null;
  const index=Math.max(0,Math.min(scene.lines.length-1,Number.isFinite(lineIndex)?Math.floor(lineIndex):0));
  return scene.lines[index]
 }
 return {describe,cue:currentCue,actions,props};
})();
if(typeof module==='object')module.exports=StoryDirection;
else window.StoryDirection=StoryDirection;
