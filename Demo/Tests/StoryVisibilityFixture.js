// Real WebKit/production renderer checks, loaded by StorySmoke --all-stage.
window.checkStoryVisibility=(variant,width)=>{
 const ledger={decor:{positions:{},layout:{garden:{2:1,3:1,4:1,6:2},cat:{},cafe:{},spa:{}},deck:['bench','scope','grill']},
  leisure:{garden:true,cat:true,scope:true,grill:true,style:'wisteria'},life:{owned:['orange'],roof:['orange']},social:{rooms:['roof']}};
 if(variant==='left')ledger.decor.positions.garden={bench:[-230,299],lamp1:[-223,211],p6:[-10,367],p4:[-9,181]};
 if(variant==='rotated')ledger.decor.positions={garden:{bench:[418,299,1]},cat:{sofa:[130,245,1]},cafe:{table:[375,230,3]},spa:{bath:[150,230,1]}};
 if(variant==='edge')ledger.decor.positions={cat:{sofa:[110,245,2]},cafe:{table:[125,230,0]},spa:{bath:[130,230,0]}};
 if(variant==='right')ledger.decor.positions.garden={bench:[1060,299]};
 const canvas=document.createElement('canvas');canvas.style=`width:${width}px;height:${width===600?190:540}px`;
 document.body.replaceChildren(canvas);
 const saved=JSON.stringify(ledger),failures=[],animationFailures=[];let count=0;
 for(const chapter of StoryCatalog.chapters)for(const [choice] of chapter.choices)for(const firstRoom of ['cat','cafe']){
  const state={firstRoom,choices:{[chapter.id+':1']:choice}};
  for(let step=0;step<=4;step++){
   StoryStage.clear();const scene=StoryDirection.describe(chapter.id,step,state);
   StoryStage.mount(canvas,scene,ledger,{reduced:false});
   for(let line=0;line<scene.lines.length;line++){
    StoryStage.cue(line);
    for(let frame=0;frame<5;frame++)StoryStage.frame(count++/10,true,false);
    const moving=StoryStage.snapshot();
    for(const who of moving.cast){
     const h=moving.sourceHeads[who];
     if(!h||h.right<0||h.bottom<0||h.left>moving.width||h.top>moving.height)
      animationFailures.push({variant,width,chapter:chapter.id,step,line,who,head:h});
    }
    StoryStage.settle();StoryStage.frame(count++/10,true,true);
    const snap=StoryStage.snapshot(),label={variant,width,chapter:chapter.id,step,line,firstRoom,choice,room:scene.room};
    for(const who of snap.cast){
     for(const field of ['sourceHeads','heads']){
      const h=snap[field][who];
      if(!h||![h.left,h.top,h.right,h.bottom].every(Number.isFinite)||h.left<0||h.top<0||h.right>snap.width||h.bottom>snap.height)
       failures.push({...label,who,field,head:h});
     }
    }
   }
  }
 }
 if(JSON.stringify(ledger)!==saved)throw Error('Rendering mutated furniture');
 return {variant,width,count,failures,animationFailures};
};

null;
