return (()=>{
// Run inside the isolated page in WindowBackdropSmoke. Sample the glass,
// including openings within static walls and both sides of the game display.
const make=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const backdrops=Ambience.backdrops.map(x=>x.id);
const tests=[],panes={
 small:{cat:[[220,16,169,71]],spa:[[168,38,82,76]],cafe:[[114,12,190,75]],games:[[16,11,74,74],[328,11,74,74]],roof:[[15,8,370,104]]},
 full:{cat:[[300,27,153,67]],spa:[[334,38,82,76]],cafe:[[282,22,186,75]],games:[[6,4,235,87],[505,4,235,87]]}
};
for(const [mode,rooms] of Object.entries(panes)){
  const cols=mode==='small'?418:750,rows=mode==='small'?287:280;
  for(const [room,areas] of Object.entries(rooms)){
    const originals=[];
    for(const backdrop of backdrops){
      const c=make(cols,rows),g=c.getContext('2d'),t=2.5,sky={phase:'night',weather:'clear',backdrop};
      if(mode==='full') Rooftop.draw(g,cols,rows,t,room,sky,{}, {level:3});
      else if(room==='cat')CatLounge.draw(g,t,null,7,3,sky);
      else if(room==='spa'||room==='roof')SocialTerrace.draw(g,t,room,sky,null,3);
      else SocialCafe.draw(g,t,room,sky,null,3);
      areas.forEach((area,j)=>{
        const pix=new Uint32Array(g.getImageData(...area).data.buffer);
        if(!originals[j])originals[j]=pix;
        let changed=0,blank=0;
        for(let i=0;i<pix.length;i++){if(!pix[i])blank++;if(pix[i]!==originals[j][i])changed++}
        tests.push([mode,room,j,backdrop,Math.round(100*changed/pix.length)+'%',blank].join('/'));
        if(blank||backdrop!==backdrops[0]&&changed<100)throw Error(tests.at(-1));
      })
    }
  }
}
act('duplexWorld');
const sky=StudioGallery.sky;
const checksum=(sel)=>{
 const c=document.querySelector(sel);
 if(!c)throw Error('missing '+sel);
 return new Uint32Array(c.getContext('2d').getImageData(0,0,c.width,c.height).data.buffer).reduce((v,n)=>(Math.imul(v,31)+n)>>>0,0)
};
const swap=()=>{const l=sim.book.life;l.backdrop=l.backdrop===Ambience.defaultBackdrop?sky.backdrop:Ambience.defaultBackdrop;render()};
for(const [name,open,sel] of [
 ['fixture',()=>{act('floorShop','spa');act('floorFilter','fixed')},'[data-detail="spa/3"]'],
 ['station',()=>{act('floorShop','cafe');act('floorFilter','deck')},'[data-station="table"]'],
 ['cat journal',()=>act('catJournal'),'[data-print="perch"]'],
 ['social',()=>act('social'),'#socialDock [data-room="cafe"]']
]){
  act('close');open();
  const before=checksum(sel);swap();const changed=checksum(sel);swap();const restored=checksum(sel);
  if(before===changed||before!==restored)throw Error([name,before,changed,restored].join('/'));
  tests.push('verified cached card '+name);
}
return tests.length+' window and preview checks'
})();
