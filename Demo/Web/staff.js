/* Original 55-pixel crew. Render each distinct cel just once, then scale with
   nearest-neighbour sampling. The origin sits between the feet / casters. */
(() => {
  'use strict';
  const ink = '#0b0d24', seam = '#172039', dark = '#24324b', steel = '#42516c',
        rim = '#7892ac', ice = '#bdeaff', glint = '#f8ffff', gold = '#ffbe52',
        skin0 = '#953e4b', skin1 = '#de7359', skin2 = '#ffb076', skin3 = '#ffe0a6';
  // The employee's hair identifies the person. Headphones, uniform, arm
  // patch and illuminated piping identify the app, including in a rear view.
  const hairColors = [
    ['#3b4569','#687aa5','#a4bfdf','#dcf1ff','#ffffff'],
    ['#35204b','#642a77','#a3419e','#e66bb4','#ffc3e8'],
    ['#863b39','#bf522d','#f68b39','#ffcf59','#fff3ae']
  ];
  const outfits = {
    codex: {
      gear:['#1766c7','#34d7ff','#c1f9ff'],
      jacket:['#111b42','#243668','#6485bc','#d3eeff'],
      coat:['#193e8b','#e6f8ff','#80bcff','#ffffff'],
      hair:['#19356e','#1f48a2','#2777e7','#5aabff','#b0e1ff']
    },
    deepseek: {
      gear:['#3549aa','#91adff','#ffdc68'],
      jacket:['#123897','#edfaff','#4973ff','#ffffff'],
      coat:['#1632a6','#e9fbff','#ffce48','#ffffff'],
      hair:['#142681','#314eef','#337aff','#58ceff','#abffff']
    },
    cindy: {
      gear:['#c02247','#ff4255','#fff2dd'],
      jacket:['#171224','#332639','#734353','#fff2ef'],
      coat:['#791028','#35253d','#e8334e','#fff9e4'],
      hair:['#0e1020','#251b32','#48334a','#c8455c','#ffa9af']
    },
    antigravity: {
      gear:['#047d81','#29ffc5','#e4fff6'],
      jacket:['#147b81','#e1fff8','#56d4c9','#ffffff'],
      coat:['#204774','#f4e9ff','#23c7bd','#e1e3ff'],
      hair:['#10305a','#137a95','#2be3cd','#99fbf8','#f6ffff']
    }
  };
  const starBlue='#51d5ff', honey='#fff9a5', bronze='#9a4b2c';
  // Bounded recency cache; ≤ 60×67×4×384, ~5.9 MiB of pixel storage.
  const maxCells = 384;
  const cells = new Map();
  const strides = new Set(['walk','walkUp','walkDown','deliver','deliverUp','deliverDown']);
  const deskActions = new Set(['desktop','swivel','laptop','notes','sip','think']);
  // One stride = 40 horizontal or 20 projected vertical pixels. During stance,
  // the heel moves behind the hip by exactly the distance the actor travels.
  // Entries: knee x/y, ankle x, sole height, toe tilt. Positive tilt lifts heel.
  const stride = [
    [6,43, 10,54,-2], [7,44, 8,54,-1], [7,45, 5,54, 0], [5,44, 3,54, 0],
    [4,43,  0,54, 0], [2,43,-2,54, 0], [0,43,-5,54, 0], [-2,43,-7,54,1],
    [-3,43,-10,54,2],[-2,44,-12,52,3], [0,44,-11,50,3], [3,43,-8,48,2],
    [6,42, -3,48, 1], [8,41, 2,49, 0], [9,41, 7,51,-1], [8,42,10,53,-2]
  ];
  const bounce = [1,2,2,1,0,0,0,1];
  const swing = [-9,-9,-7,-5,-2,2,5,7,9,9,7,5,2,-2,-5,-7];
  const wind = [-1,-1,0,1,1,1,0,-1];
  const sitDip = [0,0,1,2,3,4,3,1,0];
  // Camera-facing orthographic footprint. The boot rolls down from heel to
  // toe, lifts up through the passing pose, then reaches for the next step.
  const depth = [5,4,3,1,0,-1,-2,-4,-5,-6,-5,-3,0,2,4,5];
  const lift = [0,0,0,0,0,0,0,0,1,2,3,4,4,3,2,1];

  function paint(slot, pose, phase, blink, breath, provider, manager, cute) {
    const canvas = document.createElement('canvas');
    const crest=manager?8:0;
    canvas.width = 60; canvas.height = 59+crest;
    const c = canvas.getContext('2d');
    const outfit=outfits[provider];
    const [h0,h1,h2,h3,h4] = manager?outfit.hair:hairColors[slot];
    const [dim,led,hot] = outfit.gear;
    const [j0,j1,j2,j3] = manager?outfit.coat:outfit.jacket;
    const coral=provider==='cindy', violet=provider==='antigravity';
    const walking = strides.has(pose);
    const settling = pose==='settle';
    const tuft = walking ? wind[phase%8] : 0;
    let dx=0, dy=0;
    function r(col,x,y,w=1,h=1) {
      c.fillStyle=col;
      c.fillRect(30+x+dx,1+crest+y+dy,w,h);
    }
    function line(col,x,y,a,b) {
      // Bresenham's end condition assumes integer points, including bends.
      x=Math.round(x);y=Math.round(y);a=Math.round(a);b=Math.round(b);
      const dx=Math.abs(a-x), sx=x<a?1:-1, dh=-Math.abs(b-y), sy=y<b?1:-1;
      let err=dx+dh;
      for (let remaining=dx-dh;remaining>=0;remaining--) {
        r(col,x,y);
        if (x===a && y===b) break;
        const e=2*err;
        if (e>=dh) { err+=dh; x+=sx; }
        if (e<=dx) { err+=dx; y+=sy; }
      }
    }
    function path(col,...v) {
      for (let k=2;k<v.length;k+=2) line(col,v[k-2],v[k-1],v[k],v[k+1]);
    }
    // Integer scan conversion keeps fabric folds and individual strands sharp.
    function p(col,...v) {
      let top=80, bot=-5;
      for (let i=1;i<v.length;i+=2) { top=Math.min(top,v[i]); bot=Math.max(bot,v[i]); }
      for (let y=top;y<=bot;y++) {
        const xs=[];
        for (let i=0,j=v.length-2;i<v.length;j=i,i+=2) {
          const a=v[i+1], b=v[j+1];
          if ((a>y)!==(b>y)) xs.push(Math.round(v[i]+(v[j]-v[i])*(y-a)/(b-a)));
        }
        xs.sort((a,b)=>a-b);
        for (let i=0;i<xs.length;i+=2) r(col,xs[i],y,xs[i+1]-xs[i]+1);
      }
      path(col,...v,v[0],v[1]);
    }

    // Seven-pixel badges remain distinguishable on a chair or earcup.
    function badge(x,y) {
      r(ink,x-3,y-3,7,7);
      if(coral){
        // Coral heart, split at the top.
        r(led,x-2,y-2,2,2);r(led,x+1,y-2,2,2);
        r(led,x-2,y,5);r(led,x-1,y+1,3);r(led,x,y+2);
        r(hot,x-2,y-2);r(hot,x+1,y-2);
      }else if(violet){
        r(starBlue,x-2,y,5);r(hot,x,y-2,1,5);r(gold,x-1,y-1,3,3);
        r(glint,x,y);r(starBlue,x+2,y-2);r(led,x-2,y+2);
      }else{
        // Parallel brackets on a dark blue field.
        r(led,x-2,y-2,1,5);r(led,x+2,y-2,1,5);
        r(led,x-1,y-2);r(led,x+1,y+2);r(hot,x,y);
      }
    }

    function headset() {
      // Padded headband and offset monitor earpiece.
      path(ink,-10,13,-10,8,-8,4,-5,2,0,1,3,2);
      path(ink,-9,13,-9,8,-7,4,-4,2,0,2);
      path(steel,-9,10,-9,8,-7,5,-5,3,-1,2);
      path(ice,-9,8,-7,5,-5,4);
      r(led,-9,9,1,2);
      p(ink,-13,13,-10,10,-7,10,-5,12,-5,18,-8,21,-11,20,-13,18);
      p(dark,-12,13,-10,11,-7,12,-6,13,-6,17,-8,19,-11,19,-12,17);
      path(rim,-12,14,-10,12,-8,12,-7,13);
      r(ink,-11,14,5,4);
      p(dim,-11,15,-9,13,-7,14,-7,17,-9,19,-11,18);
      path(led,-10,17,-10,14,-8,14,-8,17,-9,18);
      r(hot,-10,14,2,1);
      r(ink,-9,15,1,2);
      r(ice,-12,15,1,2);
      path(dim,-13,13,-10,10,-7,10,-5,12,-5,18,-8,21,-11,20);
      path(led,-12,13,-10,11,-7,11,-6,12,-6,17,-8,20,-11,19);
      r(hot,-10,11,3);r(hot,-12,13,1,3);
      badge(-9,15);
      if(coral){r(hot,-13,16,2,2);r(led,-13,17,2,2)}
      if(violet){r(starBlue,-13,15,1,4);r(gold,-10,10,3)}
    }

    function eyes(side) {
      for (const x of side ? [6] : [-2,6]) {
        const w=x===6&&!side?3:4;
        path(skin1,x,11,x+w-2,10);
        r('#fb826b',x-1,18,w,1);
        if (blink || pose==='sip'&&phase>=6) {
          r(ink,x,16,w);
          r(ink,x+w-1,15);
        } else {
          r(glint,x,14,w,3);
          r(ink,x,13,w);
          r(ink,x+1,14,w-1,3);
          const gaze=pose==='think'&&phase>=4?-1:0;
          r(dim,x+1,16+gaze,w-2,1);
          r(led,x+1,16+gaze);
          r(glint,x+1,14+gaze);
          if (slot===1||manager) r(ink,x-1,12,2,2);
          if(manager){r(ink,x+w-1,12,2);r(hot,x+2,15)}
        }
      }
      r(skin2,side?10:4,17);
      r(skin0,side?7:3,20,2);
      if (pose==='wait') r(skin1,3,21,2);
      if(manager)r(skin0,side?9:5,19);
    }

    function ponytail(side) {
      const drift=walking ? 2*tuft : settling ? (phase<5?-1:phase<7?2:0) : breath;
      const sway=walking ? (side ? -2+tuft : Math.sign(swing[phase])) : 0;
      p(ink,-5,6,-10,2,-16,2,-19,5,-20,10,-18,8,-18+sway,15,-16+sway,21+drift,-13+sway,24+drift,-13+sway,20,-10+sway,21,-12+sway,16,-11,10,-5,9);
      p(h1,-6,6,-11,3,-16,3,-18,6,-17+sway,13,-16+sway,19+drift,-14+sway,21+drift,-14+sway,17,-12+sway,18,-14+sway,12,-11,7);
      p(h2,-11,4,-15,4,-18,7,-16,6,-16+sway,12,-15+sway,10,-15+sway,15,-13,9);
      path(h3,-17,7,-15,5,-12,5);
      path(h3,-17+sway,12,-16+sway,17+drift,-14+sway,19+drift);
      r(h4,-16,6,2);
      path(ink,-10,2,-13,5,-13,9);
      path(led,-10,3,-12,6,-12,9);
      r(hot,-11,4);
    }

    function star(x,y,col) {
      p(ink,x,y-5,x+2,y-2,x+5,y,x+2,y+2,x,y+5,x-2,y+2,x-5,y,x-2,y-2);
      p(col,x,y-4,x+1,y-1,x+4,y,x+1,y+1,x,y+4,x-1,y+1,x-4,y,x-1,y-1);
      r(glint,x-1,y-1,2,2);
    }

    function longHair(side) {
      const wave=walking?tuft:breath;
      if(coral){
        // Two loose curls held by a trailing scarlet bow.
        for (const d of [-1,1]){
          if(side&&d===1)continue;
          const x=11*d,y=22+wave*d;
          p(ink,x-4,10,x+3,10,x+5,18,x+5,y+5,x+2,y+9,x-3,y+9,x-5,y+4,x-4,y+1);
          p(h1,x-3,11,x+2,12,x+4,18,x+4,y+5,x+1,y+8,x-2,y+8,x-4,y+4,x-3,y+1);
          p(h2,x-2,14,x+1,14,x+3,y+1,x+1,y+6,x-2,y+6,x-3,y+3,x-1,y+1);
          path(h2,x+2,y-2,x+3,y+2,x+1,y+5,x-1,y+4);
          path(h3,x-2,y+4,x-1,y+3,x,y+3);
          r(h0,x,y+3,2,1);
        }
      }else if(violet){
        // Blunt asymmetric bob with a contrasting streak.
        for (const d of [-1,1]){
          if(side&&d===1)continue;
          const x=10*d,y=(d===-1?26:23)+wave;
          p(ink,x-4,8,x+4,8,x+4,y-3,x+2,y-4,x+1,y+1,x-3,y);
          p(h1,x-3,8,x+3,8,x+3,y-5,x+1,y-7,x,y,x-2,y-1);
          path(h2,x-2,12,x-1,y-4,x,y-2);
          path('#e2a1fa',x+2,11,x+1,y-7,x,y-5);
          if(d===-1)path(starBlue,x-3,14,x-2,y-5,x-1,y-3);
        }
      }else{
        // Short, swept undercut with icy, fin-like locks.
        p(ink,-7,5,-13,8,-14,14,-12,15,-16,20,-11,19,-13,23,-4,20,-3,11);
        p(h1,-8,6,-12,9,-13,13,-10,15,-13,18,-9,17,-11,21,-5,19);
        path(h3,-10,11,-11,13,-8,14,-12,18);
        path(h2,-7,16,-9,19,-6,18);
      }
    }

    function managerFringe(){
      p(ink,-13,10,-10,4,-4,1,4,1,10,4,13,9,11,19,9,11,5,9,6,12,2,10,0,12,-1,9,-4,16,-5,21,-8,23,-10,16);
      p(h1,-12,10,-9,5,-4,2,4,2,9,5,12,9,11,13,10,10,4,7,4,10,2,8,0,10,-1,7,-5,15,-6,20,-7,21,-9,15);
      p(h2,-11,10,-8,5,-3,3,4,3,9,6,10,8,4,6,2,8,0,7,-2,5,-6,14,-7,18,-9,13);
      path(h3,-10,8,-6,5,-2,4,2,5,4,4,8,6);
      path(h4,-6,5,-3,5,-2,4);
      path(h3,-6,9,-7,14,-7,18);
      if(violet){
        p(h0,-5,8,-4,5,5,4,9,7,10,11,5,10,5,12,-4,11);
        p(h2,-5,7,-2,5,4,4,8,7,9,10,4,9,4,11,-4,10);
        path(h3,-4,6,0,5,4,6,5,5,8,7);
        path(h4,-3,6,1,6);
        path('#f49bff',5,6,6,8,6,10);
        path('#9f72ff',-1,8,-1,10,0,10);
      }else if(!coral){
        p(h3,-9,7,-6,3,-2,1,3,1,9,4,11,7,5,5,6,8,1,5,0,9,-2,6,-6,12,-5,7);
        path(h4,-7,6,-4,3,1,2,6,4);
        path(h4,-1,4,2,4,3,5);
      }
    }

    function managerHeadpiece(back){
      if(coral){
        const end=walking?tuft*2:breath;
        p(ink,-11,8,-17,10,-21,18+end,-16,17+end,-13,23+end,-10,11);
        p('#da142a',-12,9,-16,11,-19,16+end,-16,15+end,-14,20+end,-12,12);
        path('#ff6874',-13,9,-15,14+end,-17,15+end);
        p(ink,-10,8,-19,2,-21,5,-20,14,-12,11,-7,14,-5,3);
        p('#c0173a',-11,9,-18,4,-20,6,-19,13,-12,10,-7,12,-6,5);
        p(led,-13,8,-18,4,-19,6,-19,9,-16,8);
        path('#ff8480',-18,5,-16,5,-14,7);
        path(led,-18,12,-15,10,-13,10);
        star(-11,9,gold);
        r('#d3102c',-12,8,3,3);r(glint,-12,8);
        if(!back)path(gold,-8,19,-8,22,-7,23);
      }else if(violet){
        // Triangular acoustic sensors have a rainbow light bar.
        for(const d of [-1,1]){
          p(ink,3*d,3,12*d,-6,13*d,6,10*d,7);
          p(h1,4*d,3,11*d,-4,12*d,5,10*d,6);
          p(h3,5*d,3,11*d,-3,11*d,4,10*d,5);
          p('#622d96',7*d,3,10*d,0,10*d,4);
          path('#ff93d4',8*d,3,10*d,1);
          path(h4,5*d,2,9*d,-2);
        }
        star(-10,9,gold);
        r(ink,-10,15,3,7);r(glint,-9,16,1,3);r(gold,-10,20,3,2);
        r('#f6a6ff',-12,13,2); r('#84ffb8',-10,13,2); r(starBlue,-8,13,2);
      }else{
        // Jointed swept horns with white ceramic sockets and a cyan core.
        for(const d of [-1,1]){
          p(ink,6*d,4,10*d,0,11*d,-7,14*d,-5,15*d,1,18*d,-1,16*d,4,11*d,9,7*d,8);
          p(h1,7*d,4,11*d,1,12*d,-5,13*d,-4,14*d,2,16*d,1,15*d,4,11*d,8,8*d,7);
          p('#02dfff',8*d,4,12*d,1,12*d,-4,14*d,2,11*d,6);
          path(glint,9*d,4,12*d,1,12*d,-4);
          path(led,13*d,3,16*d,1);
          path(ink,7*d,5,11*d,8);
          path(hot,7*d,4,11*d,7);
          r(gold,11*d,6,2,2);
        }
        // Glowing depth visor, tilted up while the eyes are visible.
        if(!back){
          p(ink,-8,1,-3,-2,8,-2,12,1,13,5,6,5,3,3,0,5,-7,5);
          path(rim,-7,1,-3,-1,8,-1,11,1);
          path('#086ac1',-5,1,-5,4,-1,4,2,2,6,2,7,4,11,4,10,1);
          path(led,-4,1,-4,3,-2,3,-1,2,2,1,8,1,9,3);
          r(glint,-3,1,3);r(hot,8,1,2);
        }
        p(ink,-16,10,-9,10,-6,13,-8,19,-12,18,-12,15,-15,15);
        p(h3,-15,11,-10,11,-7,13,-9,18,-11,17,-11,14,-14,14);
        path(h1,-14,12,-10,12,-9,14,-10,16);
        r(led,-12,13,4,1);r(glint,-12,11,3);
      }
    }

    function hair() {
      if(manager){managerFringe();return}
      if (slot===0) {
        p(ink,-11,16,-13,11,-11,10,-15,8+tuft,-10,6,-12,4+tuft,-5,4,-8,1+tuft,-1,2,2,0,3,2,9,1,8,4,12,5,10,6,14,11,10,10,11,15,7,10,6,12,4,9,2,14,0,12,-2,16,-4,13,-6,17,-9,14);
        p(h1,-10,13,-12,10,-9,10,-13,8,-8,6,-10,5,-3,5,-6,2,-1,3,2,1,2,3,8,2,6,4,10,5,9,7,12,10,9,8,10,12,7,8,6,10,4,7,2,12,0,10,-2,14,-3,11,-5,15,-7,12);
        p(h2,-10,8,-6,7,-4,4,0,4,2,2,2,4,7,3,5,5,9,6,10,9,5,6,6,9,3,6,2,10,1,8,-1,11,-2,9,-5,12,-5,9,-9,10);
        p(h3,-9,7,-4,6,-3,4,0,5,3,3,2,5,6,4,4,6,8,6,9,8,5,7,2,6,1,9,1,7,-2,9,-2,7,-6,10,-4,7);
        path(h4,-5,6,-2,5,0,6,2,5,4,5);
        r(h4,-3,6,2); r(h4,6,6,2); r(h4,-7,7);
        path(h3,-5,9,-5,11,-6,13);
      } else if (slot===1) {
        p(ink,-12,15,-11,8,-8,4,-3,1,5,1,9,3,12,8,12,17,10,22,9,12,5,9,6,12,1,10,-3,14,-2,11,-4,14,-4,20,-7,23,-9,19);
        p(h1,-11,15,-10,8,-7,5,-3,2,4,2,8,4,11,8,11,16,10,10,4,7,4,10,1,9,-2,12,-1,9,-5,14,-5,19,-7,21,-8,18);
        p(h2,-10,10,-7,5,-3,3,5,3,8,5,10,9,5,6,2,6,3,9,1,7,-3,10,-2,8,-7,12);
        p(h3,-8,7,-3,3,4,3,7,5,2,4,0,5,-2,4,-3,6);
        r(h4,-3,5,3); r(h4,2,4,2); r(h3,7,6,2);
        path(h3,-4,9,-6,14,-6,18);
      } else {
        p(ink,-10,14,-13,13,-12,9,-14,8+tuft,-10,5,-11,3+tuft,-6,3,-3,1+tuft,1,2,4,0,4,2,9,2,8,4,12,4,11,7,14,9,11,10,12,13,9,11,8,8,6,11,5,8,1,12,1,10,-3,13,-4,11,-6,16);
        p(h1,-10,13,-12,12,-11,9,-12,8,-8,5,-9,4,-6,4,-3,2,1,3,3,2,3,3,7,3,6,5,10,5,10,7,12,9,9,8,8,6,6,9,5,6,2,10,2,8,-2,11,-3,9,-6,14);
        p(h2,-9,7,-4,4,1,4,5,3,4,5,9,5,8,6,6,6,3,8,3,6,-1,9,0,7,-5,10,-4,8,-8,9);
        path(h3,-7,6,-3,4,0,5,4,4,3,5,7,5);
        path(h3,-2,7,0,6,2,6);
        r(h4,-4,5,2); r(h4,1,5,2); r(h4,7,5);
        r(h3,-5,8,2);
      }
    }

    function head(side,back) {
      if(manager)longHair(side);
      else if (slot===1) ponytail(side);
      p(ink,-10,8,-6,4,6,4,11,9,11,15,12,17,10,18,10,20,7,23,1,24,-5,22,-7,24,-8,21,-12,22,-10,19,-13,18);
      p(h0,-9,8,1,6,3,21,-4,20,-6,22,-7,19,-10,20,-9,16,-11,16);
      if (!side) {
        r(ink,10,11,3,7); r(steel,11,12,1,5); r(led,11,13,1,3);
      }
      p(skin1,-6,11,2,6,8,8,10,11,10,15,11,17,9,18,9,20,6,22,2,23,-3,21,-6,17);
      p(skin2,-4,11,3,9,8,10,9,14,9,19,6,22,1,22,-3,20,-4,17);
      p(skin3,-2,13,3,10,8,12,9,15,8,20,6,21,1,21,-1,19);
      if (back) {
        p(h0,-9,8,6,6,7,11,6,17,4,21,3,20,0,22,-2,23,-4,21,-6,23,-7,19,-11,19);
        p(h1,-8,7,6,7,6,14,4,18,1,20,1,18,-4,20,-7,17,-9,14);
        p(h2,-9,8,4,7,4,13,5,12,2,17,1,15,-2,18,-2,15,-7,17,-8,12);
        path(h3,-7,11,-5,14,-4,12,-3,15,-1,12);
        path(h3,5,11,4,14,3,14);
        if(!blink) {r(ink,8,13,2,4);r(led,8,16);r(glint,8,14);}
        else r(ink,8,16,2);
        r(skin1,7,18,2);
      } else {
        eyes(side);
        if(side) {
          p(h0,-9,11,-1,8,-2,15,0,17,-1,20,-4,20,-4,22,-7,19);
          p(h1,-9,11,-2,10,-3,16,-2,18,-5,17,-6,20,-8,17);
          path(h2,-6,12,-5,15,-4,14,-3,17);
        }
      }
      hair();
      if(manager)managerHeadpiece(back);else headset();
    }

    function nape() {
      if(manager)longHair(false);
      else if(slot===1)ponytail(false);
      p(ink,-12,10,-9,6,9,6,12,9,11,18,8,21,9,23,6,22,4,24,1,23,-3,24,-7,22,-9,23,-9,20,-12,18);
      p(h0,-11,10,-8,7,8,7,11,9,10,18,7,20,7,21,5,20,4,23,1,22,-3,23,-7,21,-8,18,-11,17);
      p(h1,-10,8,-5,6,9,7,10,12,7,19,6,15,3,21,1,18,-1,21,-2,17,-6,20,-8,15,-10,16);
      p(h2,-9,9,-3,6,8,7,8,10,6,15,6,11,2,17,1,15,-2,18,-2,14,-5,16,-8,13);
      hair();
      path(h3,-7,12,-6,14,-4,12,-4,14,-2,12);
      path(h3,2,13,4,10,3,14,5,12);
      path(h1,-4,21,-2,19,-1,22,1,21,3,22);
      if(manager){managerHeadpiece(true);return}
      headset();
      p(ink,9,10,11,10,13,13,13,18,11,20,8,20,7,18,8,13);
      r(steel,9,12,3,7);r(led,11,13,1,5);
      r(ice,10,12,2);r(hot,11,14);
      path(ink,10,11,10,8,8,5,5,3,2,2);
      path(rim,9,10,9,8,7,5,5,4);
    }

    function boot(x,y,near,pitch) {
      // The boot rolls around its toe on push-off and its heel on landing.
      const heel=y-Math.max(0,pitch),toe=y+Math.min(0,pitch);
      p(ink,x-3,heel-5,x+1,heel-5,x+3,toe-3,x+5,toe-2,x+5,toe,x+4,toe,x-3,heel);
      p(near?steel:dark,x-2,heel-4,x+1,heel-4,x+2,toe-2,x-2,heel-2);
      r(near?rim:steel,x+2,toe-3,2);
      line(near?ice:rim,x-2,heel-1,x+4,toe-1);
      r(near?led:dim,x-2,heel-3,2);
      r(ink,x+1,toe-2,2);
    }
    function leg(near,hip,hx,kx,ky,x,y) {
      const start=36+hip;
      // Bending articulated trouser legs with rolled cuffs.
      p(ink,hx-4,start,hx+4,start,kx+3,ky,x+2,y-3,x-3,y-3,kx-3,ky);
      p(near?dark:seam,hx-3,start,hx+3,start,kx+2,ky,x+1,y-4,x-2,y-4,kx-2,ky);
      path(near?steel:dark,hx-2,start,kx-2,ky,x-1,y-5);
      path(near?rim:steel,kx+2,ky-1,kx+2,ky+1,x+1,y-5);
      r(ink,kx-2,ky-1,3,1);
      r(near?steel:dark,kx-2,ky,4,1);
      r(near?led:dim,kx-2,ky-2,2,1);
    }
    function sideLeg(near,hip,index) {
      const [kx,ky,x,y,pitch]=stride[index];
      const anchor=y-Math.max(0,pitch);
      if(index<=8)r('#0407229a',x-2,54,8,2);
      leg(near,hip,near?-1:1,kx,ky,x,anchor);
      boot(x,y,near,pitch);
    }
    function forwardLeg(d,hip,index,back) {
      const reach=depth[index]*(back?-1:1),lifted=lift[index];
      const x=d*5, ground=52+reach, y=Math.max(46,ground-lifted);
      const kx=x+d*(lifted>2?1:0);
      const ky=Math.max(40,43+Math.round(reach*.4)-lifted);
      const near=reach>=0;
      if(!lifted)r('#02051fa0',x-4,ground,9,1);
      leg(near,hip,x,kx,ky,x,y);
      r(ink,x-3,y-5,7,6);r(ink,x-4,y-2,9,3);
      r(near?steel:dark,x-2,y-4,5,3);
      r(back?dim:rim,x-2,y-3,5);
      r(near?ice:rim,x-3,y-1,7);
      r(led,x-1,y-4,2);
      if(back&&lifted>1){r(ink,x-3,y-2,7,2);r(steel,x-2,y-2,5)}
    }

    function jacket(back,side) {
      if(manager){
        // Tailored split coat. Lift the tails as each heel leaves the floor.
        const tail=walking?tuft:0;
        p(ink,-8,26,8,26,12,42-tail,4,43,1,39,-5,44+tail,-13,43+tail);
        p(j0,-7,27,7,27,11,41-tail,5,42,1,38,-5,43+tail,-12,42+tail);
        p(j1,-7,29,7,29,10,40-tail,5,41,1,37,-5,42+tail,-11,41+tail);
        path(gold,-11,41+tail,-5,42+tail,-2,39);
        path(gold,3,39,5,41,10,40-tail);
        path(j3,-8,32,-10,39+tail);
        if(coral){
          path(led,-8,30,-11,40+tail,-6,41+tail);
          path(led,8,30,10,39-tail,6,40);
        }
      }
      p(ink,-9,23,-6,21,6,21,9,25,8,31,10,39,5,39,0,38,-9,40,-10,36,-8,31);
      p(j0,-8,24,-5,22,6,22,8,25,7,31,9,38,4,38,0,37,-8,39,-9,36,-7,30);
      p(j1,-7,23,5,22,7,25,6,32,8,36,4,37,-7,37,-6,31);
      path(j2,-7,26,-6,24,-4,23,5,23,7,25,6,28);
      if (back) {
        p(j2,-8,24,-4,22,5,22,8,25,3,27,-3,27);
        path(j3,-8,24,-3,26,3,26,7,24);
        path(led,-7,26,-3,28,3,28,7,26);
        r(ink,-3,30,7,5); r(rim,-2,31,5,1);
        r(led,-2,33,2,1);
        badge(0,32);
        if(manager){
          path(gold,-8,25,-4,28,4,28,8,25);
          r(bronze,-4,36,9,2);r(gold,-3,36,7);r(honey,-1,36,3);
        }
      } else {
        const cx=side?5:2;
        p(ink, cx-4,23,cx+2,23,cx+1,36,cx-2,36);
        r(j3,cx-1,24,2,7);
        r(led,cx-1,26,2,2);
        r(steel,cx,31,1,4);
        path(j2,-8,24,cx-5,27,cx-4,35,-7,36);
        r(ink,cx-4,29,1,8);
        r(gold,cx-3,30,1,3);
        r(ink,-6,30,4,3);
        r(ice,-6,30,3);
        r(led,-5,31,2);
        path(ink,-8,22,-9,24,cx-3,28,cx-2,28,cx-4,23);
        p(j2,-8,23,-7,25,cx-3,27,cx-4,24);
        path(led,-7,24,cx-4,26);
        r(j3,-7,23,3);
        r(ink,-7,36,14,2);
        r(steel,1,36,4,2);
        r(rim,2,36,2);
        r(led,-7,38,3);
        r(dim,6,37,2);
        if (!side) path(j3,7,24,7,26,6,28);
        if(manager){
          // Gold clasp, lanyard and double row of brass buttons.
          p(ink,cx-5,24,cx+4,24,cx,35);
          p(j3,cx-4,24,cx+3,24,cx,33);
          r(ink,cx-2,24,4,3);r(gold,cx-1,24,2,2);r(honey,cx-1,24);
          path(dim,cx-1,27,cx-2,31,cx-1,33,cx,31,cx-1,27);
          r(led,cx-1,27,1,5);
          for(const i of [-5,-3]){
            r(bronze,i,32,2,2);r(gold,i,32);
            r(bronze,i,35,2,2);r(honey,i,35);
          }
          r(bronze,0,36,6,3);r(gold,1,36,4,2);r(honey,1,36,2);
        }
      }
      // A band at the waist remains legible when the room is zoomed out.
      r(manager?gold:led,-8,38,6);
      r(manager?honey:hot,-8,38,2);
      r(manager?gold:led,4,37,4);
      if(violet){r(starBlue,-6,37,2);r(gold,6,36,2)}
      if(!manager) {
        const stripe=coral?'#ff3551':violet?'#0caba2':'#e2f5ff';
        r(stripe,-8,37,6);r(stripe,4,36,4);
        path(stripe,-7,26,-3,28,2,28,7,25);
        if(!back){
          r(ink,-6,30,5,6);r(j3,-5,31,3,3);
          r(led,-5,34,3);
          path(stripe,0,25,1,29,3,30,4,25);
        }
      }
    }

    function arm(x,y,mx,my,tx,ty,near) {
      // Build sleeves around two joint segments, then edge-light the shoulder.
      function bone(a,b,u,v,width,col) {
        const n=Math.max(Math.abs(a-u),Math.abs(b-v),1);
        for (let i=0;i<=n;i++) {
          const q=Math.round(a+(u-a)*i/n), z=Math.round(b+(v-b)*i/n);
          r(col,q-width,z-width+1,width*2+1,width*2-1);
          r(col,q-width+1,z-width,width*2-1,width*2+1);
        }
      }
      const outer=near?j2:j1;
      bone(x,y,mx,my,3,ink); bone(mx,my,tx,ty,3,ink);
      bone(x,y,mx,my,2,near?j1:j0); bone(mx,my,tx,ty,2,near?j1:j0);
      path(outer,x-1,y-2,mx-1,my-1,tx,ty-1);
      r(near?j3:j2,x-1,y-2,3,1);
      r(ink,x-2,y,5,3);
      r(led,x-2,y,4,1);
      r(hot,x-1,y+1,2,1);
      if(violet){r(starBlue,x-2,y+1,2,1);r(gold,x+1,y,1,2)}
      if(manager){
        r(ink,x-3,y-3,7,3);
        r(bronze,x-3,y-2,7,3);
        r(gold,x-3,y-2,7,2);r(honey,x-2,y-2,4);
        for(const offset of [-2,0,2]) r(gold,x+offset,y,1,2);
      }
      r(j0,mx-1,my+1,3,1);
      r(ink,tx-2,ty-1,5,3); r(steel,tx-2,ty-1,5); r(led,tx-1,ty-1,2);
      if(coral)r(led,tx-2,ty-1,5);
      if(violet)r(dim,tx-2,ty-1,5);
    }
    function hand(x,y) {
      r(ink,x-1,y-2,3,5); r(ink,x-2,y-1,5,3);
      r(skin1,x-1,y-1,3,3); r(skin2,x-1,y-1,3,2); r(skin3,x,y-1,2);
    }
    function tablet(side) {
      const x=side?4:-9,y=side?24:27;
      // Brushed gold rim and small live status bars.
      p(ink,x,y+1,x+15,y-1,x+13,y+11,x-2,y+13);
      p(gold,x+1,y+2,x+14,y,x+12,y+10,x-1,y+12);
      p('#10263b',x+2,y+3,x+13,y+1,x+11,y+9,x,y+11);
      path(honey,x+1,y+2,x+8,y+1,x+11,y+1);
      path(hot,x+3,y+4,x+10,y+3);
      for(let i=0;i<3;i++)r(led,x+3+i*3,y+7-i*2,2,2+i);
      r(glint,x+11,y+3);r(glint,x+1,y+2);
    }
    function wave() {
      const wx=(cute?23:17)+[0,1,2,1,0,-1,-2,-1][phase];
      const wy=(cute?20:8)+[1,0,0,0,1,1,1,1][phase];
      if(cute)arm(9,34,18,32,wx,wy+4,true);
      else arm(7,26,14,20,wx,wy+4,true);
      r(ink,wx-3,wy-4,7,8); r(ink,wx-2,wy-5,5); r(ink,wx-5,wy-1,3,4);
      r(skin1,wx-2,wy-4,5,8); r(skin2,wx-2,wy-4,4,7);
      r(skin3,wx-2,wy-2,3,4); r(skin3,wx-4,wy,2,2);
      r(skin3,wx-2,wy-4,1,2); r(skin3,wx,wy-4,1,2);
      r(skin2,wx+2,wy-3,1,3); r(skin1,wx+1,wy-3,1,2);
    }
    function parcel() {
      const cyan='#13fbff', blue='#0789c7', pale='#bdffff';
      p(ink,5,24,14,21,22,24,22,35,13,39,5,36);
      p(blue,6,25,14,22,21,25,21,34,13,38,6,35);
      p('#045688',6,26,13,28,13,38,6,35);
      p(cyan,6,25,14,22,21,25,13,28);
      path(pale,6,25,13,28,21,25);
      path(cyan,6,25,6,35,13,38,21,34,21,25);
      path(pale,13,28,13,38);
      path('#068cac',10,23,17,26,17,27);
      path(glint,10,24,17,27,17,30);
      r(pale,9,29,2,2);
      r(glint,20,25,2,2);
      r(cyan,15,34,2); r(cyan,18,33,2);
      if (phase===2||phase===3) {r(pale,22,21,3);r(glint,23,20,1,3);}
    }

    function chairBase() {
      r(ink,-3,39,7,12); r(steel,-2,39,5,10); r(ice,-1,40,1,9);
      r(ink,-3,45,7,3); r(steel,-2,45,5); r(dim,0,45,2);
      for (const x of [-12,-7,7,12,0]) {
        const y=x===0?54:Math.abs(x)===7?50:52;
        line(ink,0,48,x,y-2); line(ink,0,49,x,y-1);
        line(rim,0,47,x,y-3);
        r(ink,x-2,y-2,5,3); r(dark,x-1,y-2,3,2);
        r(steel,x-1,y-2,2); r(ice,x+1,y-1);
      }
      p(ink,-13,39,-10,35,10,35,13,39,12,42,8,43,-8,43,-12,42);
      r(dark,-11,38,23,4);
      r(steel,-10,37,21,2);
      r(rim,-9,36,19);
    }
    function chairBack() {
      for (const d of [-1,1]) {
        const x=d*12;
        r(ink,x-1,34,3,8); r(rim,x,35,1,5);
        r(ink,x-2,33,5,3); r(steel,x-1,34,3); r(ice,x-1,33,2);
      }
      p(ink,-10,31,-8,28,8,28,10,31,9,41,5,43,-5,43,-9,41);
      p(steel,-9,31,-7,29,7,29,9,31,8,40,5,42,-5,42,-8,40);
      p(dark,-8,32,-6,30,6,30,8,32,7,39,5,41,-5,41,-7,39);
      p(seam,-6,31,6,31,4,37,-4,37);
      path(rim,-9,34,-9,31,-7,29,7,29,9,31,9,34);
      r(ice,-7,29,6); r(ice,6,29,2);
      path(ink,-7,34,-4,38,4,38,7,34);
      r(ink,-4,38,9,4); r(steel,-3,39,7,2);
      r(rim,-3,39,7); r(ice,-2,39,2);
      r(dim,-4,30,8,1); r(led,-4,30,4); r(hot,-4,30,2);
      r(led,-9,34,1,3); r(led,9,34,1,3);
      badge(0,34);
    }

    function carryFront() {
      for (const d of [-1,1])arm(7*d,26,11*d,31,8*d,36,true);
      p(ink,-10,27,-7,24,7,24,10,27,10,39,-10,39);
      p('#10dbef',-9,27,-7,25,7,25,9,27,9,38,-9,38);
      r('#0386c6',-8,28,17,10);
      r('#045686',-7,30,15,6);
      r('#a7fcff',-9,27,19);r('#12ffff',-8,38,17);
      r('#39e1f6',-2,25,5,11);r('#d1ffff',-1,25,3,10);
      r('#19bbef',-1,32,3,2);
      for(const d of [-1,1]){hand(9*d,35);r(skin3,7*d,36,1,2)}
    }
    function carryBack() {
      // The box is ahead of the chest. Show its corners and cool spill
      // along the outer edges of the sleeves instead of drawing a backpack.
      for (const d of [-1,1]) {
        r(ink,11*d-3,23,7,10);
        r('#0482b5',11*d-2,24,5,8);
        r('#00e8ef',11*d-2,24,5,2);
        arm(7*d,26,10*d,32,9*d,29,true);
        path('#9cffff',9*d,24,13*d,24,13*d,29);
        r('#10c6d7',12*d,30,1,3);
        r('#89faff',8*d,25);
        if((phase+4*d+16)%16<2){r(glint,15*d-1,21,3);r(glint,15*d,20,1,3)}
      }
    }
    function armSwing(d,index,back) {
      // Foreshortening when the forward wrist rises in front of the chest.
      const amount=swing[index]*(back?-1:1);
      const wrist=(amount>0?10-Math.floor(amount/2):10)*d;
      const wy=36-Math.round(Math.abs(amount)*(amount>0 ? .65 : .43));
      arm(7*d,26,10*d,30,wrist,wy,amount>=0);
      hand(wrist,wy+2);
    }
    function stand() {
      leg(false,0,4,4,44,5,53);boot(5,53,false,0);
      leg(true,0,-4,-3,44,-4,54);boot(-4,54,true,0);
    }
    function typing(index) {
      for(const d of [-1,1]) {
        r(ink,d*8-2,41,5,5); r(dark,d*8-1,42,3,3);
        r(ink,d*9-3,44,7,2); r(rim,d*9-2,44,5);
      }
      dy=breath;
      jacket(true,false);
      for (const d of [-1,1]) {
        const tap=[2,1,0,1,0,2,1,0][(index+(d===1?3:0))%8];
        const wrist=25-tap, tip=d===1?13:-12;
        arm(7*d,26,12*d,30,13*d,wrist,true);
        hand(tip,wrist-3);
        if (!tap) r(hot,tip-1,wrist-5,3);
      }
      if(pose==='desktop')nape();else head(true,true);
      dy=0;
    }
    // A swivel turns the cushion and the person together. Keep the base and
    // wheels fixed, and draw the side of the backrest behind the near elbow.
    function sideSeat(){
      const reach=[0,2,3,4,4,4,3,2,0][phase];
      p(ink,-13,26,-9,26,-6,41,-11,42,-14,30);
      path(rim,-13,30,-12,27,-10,27,-8,37);
      path(steel,-12,29,-10,39,-9,40);
      r(led,-12,30,2,4);
      for(const near of [false,true]){
        const k=(near?7:11)+reach, x=k+(near?-1:1), y=near?52:49;
        leg(near,0,near?-3:2,k,40,x,y);
        boot(x,y,near,0);
      }
      dy=phase===4?1:0;
      arm(6,26,10,31,13,34,false);hand(15,35);
      jacket(false,true);
      arm(-5,26,-5,34,3,34,true);hand(6,34);
      r(ink,-8,36,16,3);r(rim,-7,36,14);r(dark,-4,38,3,4);
      dx=1;head(true,false);
    }
    function laptop(){
      // The lid is across the far half of the keyboard. Both wrists rest
      // on the near edge, so their alternating keystrokes are visible.
      p(ink,-8,37,2,33,19,34,12,41,-6,41);
      p(rim,-6,37,2,34,17,35,11,39,-5,39);
      for(let i=0;i<6;i++)r(dark,-4+i*2,37,1,2);
      for(const d of [-1,1]){
        const tap=[0,1,2,0,1,0,0,1][(phase+(d===1?3:0))%8];
        arm(d*7,26,d*10,32,2+d*6,35-tap,true);
        hand(3+d*5,36-tap);
      }
      p(ink,1,40,6,26,24,26,19,40);
      p(steel,3,39,7,27,22,27,18,39);
      p(dark,4,38,7,28,20,28,17,38);
      path(ice,4,35,7,27,20,27);
      path(led,8,33,13,30,16,33,11,36,8,33);
      line(hot,10,33,13,31);
      r(led,4,40,2);r(ice,-5,40,4);
    }
    function notebook(){
      arm(7,26,11,32,10,36,false);
      p(ink,-6,29,13,26,16,39,-3,43);
      p(bronze,-5,30,12,27,15,38,-2,42);
      p('#fff3c9',-4,30,11,28,13,37,-2,40);
      line(gold,-3,30,11,28);
      for(let x=-2;x<11;x+=3)r(steel,x,28-Math.floor(x/7),1,3);
      hand(13,35);
      const x=[0,2,5,7,3,5,8,4][phase], y=phase<4?33:36;
      line(steel,-1,33,phase<4?x:8,32);
      if(phase>=4)line(steel,0,36,x,35);
      arm(-7,26,-10,34,x-7,y+2,true);
      line(ink,x-8,y-6,x,y+1);line(ink,x-7,y-7,x,y);
      line(gold,x-7,y-6,x-1,y);r(led,x-8,y-7,2,2);
      hand(x-4,y-2);
    }
    function mug(){
      const x=12-Math.round(phase*.75), y=32-Math.round(phase*1.5);
      arm(7,26,14,33-Math.floor(phase/2),x+6,y+5,true);
      r(ink,x+3,y+1,6,6);r(gold,x+4,y+2,4,4);r(dark,x+4,y+3,3,2);
      r(ink,x-5,y,11,8);r(ink,x-4,y+7,9,2);
      r('#ffefe0',x-4,y+1,9,6);r(gold,x-3,y+6,8,2);
      r(bronze,x-3,y+1,7);r(led,x-1,y+3,3,2);
      hand(x+6,y+5);
    }
    function frontSeat(){
      chairBack();
      for(const d of [-1,1]){
        const x=3+d*5;
        leg(d<0,0,4*d,x+1,42,x,52);
        boot(x,52,d<0,0);
      }
      const thinking=pose==='think';
      dy=breath;
      jacket(false,false);
      if(thinking){
        arm(-7,26,-10,34,3,34,true);hand(6,34);
      }else if(pose==='sip'){
        arm(-7,26,-10,33,-7,36,true);hand(-5,37);
      }
      dx=thinking?Math.round(phase/4):0;
      if(thinking||pose==='notes')dy++;
      head(false,false);
      dx=dy=0;
      if(thinking){
        const x=5+Math.round(phase/4), y=26-Math.floor(phase/2)+breath;
        arm(7,26,10,33,x+1,y+3,true);hand(x,y);
        r(skin2,x+1,y-3,2,3);r(skin3,x+1,y-3);
      }else if(pose==='sip')mug();
      else if(pose==='notes')notebook();
      else laptop();
    }
    // Turn the swivel backrest from its edge to a three-quarter profile
    // while the actor steps around it. The casters never leave the floor.
    function turnChair(index) {
      const x=[0,8,3,-4][index],top=[0,31,29,28][index];
      p(ink,x,top+2,x+1,top,10,top,12,32,11,41,8,43,x+2,43,x,40);
      p(steel,x+1,top+2,x+2,top+1,9,top+1,11,32,10,40,8,42,x+2,42,x+1,39);
      p(seam,x+2,top+3,8,top+2,10,33,9,39,x+3,39);
      path(rim,x+1,top+4,x+1,top+2,x+3,top+1,10,top+1,11,33);
      r(ice,x+1,top+2,1,3);
      r(dim,x+2,top+2,10-x);
      r(led,x+2,top+2,Math.max(1,Math.floor((10-x)/2)));
      r(ink,Math.round((10+x)/2)-1,38,4,4);
      r(rim,Math.round((10+x)/2),39,2);
    }
    function sitDown(index){
      // Reach for both armrests, plant feet, tuck legs during the weight
      // transfer, then slide the hands forward to the keys. Reversible.
      const hip=sitDip[index];
      const toeY=[54,54,53,52,50,48,46,45][index];
      const side=[5,6,7,8,9,9,9,9][index];
      for (const d of [-1,1]){
        const x=side*d;
        leg(false,hip,5*d,x,43,x,toeY);
        r(ink,x-3,toeY-4,7,5);r(steel,x-2,toeY-3,5,2);
        r(rim,x-2,toeY-1,5);r(dim,x-1,toeY-2,2);
      }
      dx=[0,-1,-2,-1,0,0,0,0][index];
      dy=hip;
      jacket(true,false);
      const handX=[9,10,11,12,12,12,13,13][index];
      const handY=[37,35,34,33,33,32,29,25][index]-hip;
      for(const d of [-1,1]){
        arm(7*d,26,(index<2?10:12)*d,31,handX*d,handY-1,true);
        hand(handX*d,handY);
      }
      dy+=index<2?0:index<6?1:0;
      if(index<5)nape();else head(true,true);
      dx=dy=0;
    }
    function servoTail(){
      // Articulated plates follow the hips with a delayed sway at the tip.
      const arc=walking?Math.round(swing[(phase+4)%16]*.28):breath*2-1;
      const joints=[[-4,35],[-10,39],[-15,41],[-20,41+Math.sign(arc)],[-24,38+arc],[-25,33+arc]];
      for(let i=joints.length-1;i>=0;i--){
        const [x,y]=joints[i],w=i<3?8:6;
        r(ink,x-4,y-3,w+1,7);r(ink,x-3,y-4,w-1,9);
        r(h1,x-3,y-3,w-2,6);r(h3,x-3,y-2,w-2,3);r(glint,x-2,y-3,w-4);
        r('#19559c',x-2,y+1,w-3);r(led,x-2,y+2,w-4);
        r(ink,x-3,y,1,3);r(starBlue,x-2,y+1);
      }
      const y=33+arc;
      p(ink,-26,y,-29,y-5,-27,y-12,-23,y-8,-20,y-9,-21,y-3,-24,y+1);
      p(h1,-26,y-2,-28,y-5,-27,y-10,-23,y-6,-21,y-7,-22,y-3,-24,y);
      path(led,-25,y-2,-27,y-5,-27,y-9,-25,y-6,-24,y-4,-22,y-6);
      path(hot,-26,y-7,-25,y-5,-25,y-3);
    }
    function orbital(){
      const y=(walking?2*tuft:breath*3)+(cute?33:24);
      path(ink,-29,y+3,-26,y-1,-16,y-5,-14,y-3,-18,y+1,-26,y+5,-29,y+3);
      path('#e0a9ff',-28,y+3,-26,y,-17,y-4,-15,y-3,-19,y+1,-26,y+4,-28,y+3);
      p(ink,-27,y,-25,y-4,-21,y-6,-17,y-4,-16,y,-18,y+5,-24,y+5);
      p('#4f43b5',-26,y,-24,y-3,-21,y-5,-18,y-3,-17,y,-19,y+4,-24,y+3);
      path('#79fff8',-26,y,-24,y-3,-21,y-4,-18,y-2);
      r(ink,-25,y-1,8,3);r(hot,-24,y-1,3,2);r(starBlue,-19,y-1,2,2);
      path('#92f8ff',-27,y+4,-23,y+4,-18,y+2,-15,y);
      r(gold,-19,y+1,2,2);r(honey,-19,y+1);
      r(led,-23,y+8,4);r(starBlue,-22,y+10,2);
      if(!seated&&!walking){
        path('#086684',-13,54,-8,52,9,52,13,54,9,56,-8,56,-13,54);
        path('#25e8f3',-12,54,-7,53,7,53,12,54,7,55,-7,55,-12,54);
        r(glint,3,55,4);r(starBlue,-5,57,10);
      }
    }
    function kitten(){
      const step=walking?Math.floor(phase/2)%4:0;
      const y=walking?43+Math.sign(tuft):43+breath;
      // Small walking companion. Its short gait has twice the leader's cadence.
      const x=-21,tail=walking?Math.sign(swing[phase]):breath;
      path(ink,-23,50,-27,49,-28,41,-29+tail,40);
      path(ink,-24,49,-26,48,-27,41,-28+tail,40);
      path(steel,-27,47,-27,42,-28+tail,40);
      p(ink,-25,45,-19,44,-16,50,-16,53,-25,53,-27,51);
      r(steel,-25,48,3,3);r(dark,-24,48,5,5);
      for(const d of [-1,1]){
        const x0=x+3*d+[0,1,0,-1][step]*d,y0=walking&&((step===1&&d===-1)||(step===3&&d===1))?52:54;
        r(ink,x0-1,y0-2,3,3);r(ice,x0,y0,2);
      }
      p(ink,x-5,y-7,x-2,y-4,x+2,y-4,x+5,y-7,x+6,y+2,x+3,y+5,x-4,y+5,x-6,y+2);
      path(steel,x-5,y+1,x-4,y-4,x-2,y-2,x+2,y-2,x+4,y-4,x+5,y);
      r(led,x-4,y-4);r(led,x+4,y-4);
      for(const d of [-1,1]){
        r(honey,x+3*d-1,y,2,blink?1:2);
        r(rim,x+(d<0?-7:5),y+2,3);
      }
      r(hot,x,y+2);r('#ff3246',x-4,y+5,8);r(gold,x-1,y+5,3,2);r(honey,x,y+5);
    }
    // The alternate supervisors use the same footprint, stride and floor
    // contacts. Their enlarged heads and all worn accessories share a pivot.
    function roundEye(x,shut) {
      if(shut){
        for(const y of [21,22])path(ink,x-4,y+2,x-2,y,x+1,y,x+3,y+2);
        return;
      }
      const base=coral?'#bc355a':violet?'#7042ca':'#2752bf';
      r(glint,x-4,20,9,6);r(ink,x-3,18,7,8);r(ink,x-2,17,5);
      r(ink,x-2,26,5);r('#361e55',x-2,19,5,6);
      r(base,x-2,22,5,4);r(coral?'#ff8e91':violet?'#ef9fff':led,x-1,24,3,2);
      r(glint,x-2,19,3,2);r(glint,x-2,21,2);r(hot,x+1,22);
      r(glint,x+2,24);
    }
    function roundFace() {
      const cheek='#ff9c97', peach='#ffe3c9';
      const edge=side?19:15, start=side?-4:-13;
      p(ink,start-2,13,edge-2,10,edge+1,17,edge+1,26,edge-3,31,edge-9,33,
        start+7,33,start,30,start-3,26);
      p('#fa9880',start-1,13,edge-3,11,edge,17,edge,26,edge-4,30,edge-9,32,
        start+7,32,start,29,start-2,25);
      p(peach,start,13,edge-4,11,edge-1,17,edge-1,26,edge-5,30,edge-8,31,
        start+7,31,start+1,28,start-1,25);
      roundEye(side?7:-6,blink||coral||(!side&&violet));
      if(!side)roundEye(9,blink||coral);
      for(const x of side?[2]:[-10,11]){
        r(cheek,x-2,26,5,2);r(cheek,x-1,25,3);r(cheek,x-1,28,3);
        r('#e96778',x-1,26,1,2);r('#e96778',x+1,26,1,2);
      }
      const m=side?15:2;
      r('#8b2445',m-2,24,5,4);r('#8b2445',m-1,28,3);
      r('#fa5269',m-1,25,3,3);r('#ff95a0',m-1,27,3);
    }
    function roundHead(back) {
      const hint=coral?'#cf8294':violet?'#c189fa':h3;
      p(ink,-20,13,-17,6,-12,2,-5,-1,6,-1,13,2,18,7,20,14,20,23,17,30,
        10,34,-10,34,-17,30,-21,24);
      p(h0,-19,13,-16,6,-10,2,-5,0,6,0,13,3,17,7,19,14,19,23,16,29,9,33,
        -10,33,-16,29,-20,23);
      p(h1,-18,14,-15,6,-8,2,5,1,13,4,18,12,16,25,11,30,3,32,-12,30,-18,25);
      p(h2,-18,17,-15,8,-10,3,-4,1,5,1,12,4,17,10,18,15,15,19,9,13,
        4,19,-3,14,-8,20,-14,18,-19,23);
      // Rim lighting and a loose lock that trails behind the head.
      p(h0,-13,13,-14,20,-22,20+tuft,-19,25+tuft,-13,28,-8,22);
      p(h2,-13,14,-15,21,-21,21+tuft,-16,25+tuft,-12,25,-9,20);
      path(hint,-18,13,-15,7,-9,3,-4,2,2,2);
      path(h1,-18,20,-14,18,-12,14);path(h1,-14,26,-10,23,-10,20);
      path(hint,6,2,12,5,15,9);
      if(violet){
        p('#9869dc',-19,23,-15,24,-11,21,-14,29,-10,32,-16,30);
        path('#ffb4fa',-18,25,-17,28,-14,30);
      }
      if(!back){
        roundFace();
        const shift=side?5:0;
        // Forelock parts at the brow. Keep the eye highlights unobscured.
        dx+=shift;
        p(h0,-17,14,-10,8,3,6,7,10,4,16,-1,19,-2,13,-8,17,-11,17,-14,24,-17,20);
        p(h2,-17,14,-10,7,2,5,6,10,3,15,0,17,-1,11,-7,15,-12,16,-14,21,-16,19);
        path(h1,-10,15,-6,12,-4,9);
        r(hint,-9,9,4,2);r(hint,-4,9,2,2);r(hint,0,9,4,2);
        if(!coral){r(h4,-9,9,2);r(h4,0,9,2)}
        if(violet)path('#ffb5f5',-7,15,-1,11,0,16,4,13);
        dx-=shift;
      }else{
        p(h2,-16,14,15,14,11,25,5,29,6,24,-4,30,-2,26,-10,28,-15,24);
        path(h1,-10,14,-9,22,-6,24);path(h1,8,15,9,22,12,24);
        path(hint,-11,10,-7,8,4,8,10,10);
        r(h4,-7,9,4);r(h4,0,9,3);
      }
      if(coral){
        // Satin ribbon with a bright gold clasp.
        p(ink,-18,8,-23,4,-22,-1,-18,-3,-12,2,-7,0,-7,6,-12,9,-18,18,-24,15);
        p(j2,-18,8,-22,4,-21,0,-18,-2,-13,4,-8,1,-8,5,-13,8,-18,16,-23,14);
        path('#ff91a2',-22,4,-21,0,-18,-1,-16,1);
        path(j0,-18,2,-14,6,-19,11);
        star(-14,6,gold);r(honey,-14,6,2,2);
        if(!back){r(gold,-14,28,2,4);star(-14,32,gold)}
      }else if(violet){
        for(const d of [-1,1]){
          p(ink,6*d,2,15*d,-7,18*d,-7,20*d,10,14*d,6);
          p(h2,8*d,2,16*d,-6,17*d,-6,19*d,8,14*d,5);
          p(h0,10*d,3,16*d,-3,17*d,6);
          p('#ffc1fc',11*d,3,15*d,-1,16*d,5);
          r(glint,13*d,2,3,2);
        }
        line(h0,-16,10,-9,16);line(h0,-16,17,-9,11);
        for(const y of [11,12]){
          line(gold,-16,y,-10,y+5);line(gold,-16,y+5,-10,y);
        }
        r(honey,-14,13,3,2);
      }else{
        for(const d of [-1,1]){
          p(ink,6*d,3,10*d,-5,15*d,-7,20*d,-6,23*d,-2,17*d,-3,15*d,7);
          p(ice,8*d,3,11*d,-4,15*d,-6,19*d,-5,21*d,-3,16*d,-4,14*d,6);
          path(dim,9*d,0,12*d,0,15*d,2);path(h1,14*d,-5,16*d,-3);
          path(glint,10*d,0,12*d,-4,15*d,-5);
          path(led,8*d,3,11*d,2,14*d,4);
        }
        if(!back){
          const cx=side?7:1;
          r(seam,cx-12,3,24,3);
          for(const x of [cx-11,cx+1]){
            r(ink,x,0,10,8);r(ice,x+1,1,8,6);r(h0,x+1,2,8,5);
            r(led,x+2,3,6);r(led,x+3,5,5);r(glint,x+2,3,2);
          }
        }
      }
    }
    function cuddleCat(x) {
      const y=38;
      path(ink,x+4,y+6,x+11,y+5,x+12,y+1,x+11,y-2+tuft);
      path(steel,x+5,y+5,x+10,y+4,x+11,y+1,x+10,y-2+tuft);
      p(ink,x-7,y-8,x-3,y-5,x+2,y-5,x+6,y-8,x+7,y,x+5,y+6,x-6,y+6,x-8,y);
      path(steel,x-7,y-1,x-6,y-6,x-3,y-4,x+2,y-4,x+5,y-6,x+6,y-1);
      path('#97718a',x-7,y-7,x-4,y-5,x+2,y-5,x+5,y-7);
      r(h3,x-6,y-5,2);r(h3,x+4,y-5,2);
      for(const d of [-1,1]){
        r(gold,x+3*d-1,y-1,2,blink?1:3);r(honey,x+3*d-1,y-1,2);
        r(rim,x+(d>0?5:-8),y+1,3);
        r(steel,x+3*d-2,y+4,3,2);
      }
      r(h4,x-1,y+1,2);r(led,x-4,y+3,7);r(gold,x-1,y+3,2,2);
    }
    function roundSupervisor() {
      const back=seated||pose==='walkUp'||pose==='deliverUp';
      const bob=walking?bounce[phase%8]:settling?sitDip[phase]:breath;
      const x=side?11:pose==='wait'?0:4;
      if(violet)orbital();else if(!coral)servoTail();
      if(seated){
        chairBase();
        for(const d of [-1,1]){
          const tap=settling?0:[0,1,2,1,0,1,1,0][(phase+(d===1?3:0))%8];
          arm(7*d,32,14*d,34,18*d,30-tap,true);
          hand(19*d,29-tap);
        }
        chairBack();
      }else if(walking&&side){
        sideLeg(false,bob,(phase+8)%16);sideLeg(true,bob,phase);
      }else if(walking){
        forwardLeg(-1,bob,phase,back);forwardLeg(1,bob,(phase+8)%16,back);
      }else stand();
      dy=bob;
      if(coral){
        for(const d of [-1,1]){
          p(ink,16*d,17,22*d,24,19*d,29,21*d,34+tuft,16*d,39+tuft,8*d,36,10*d,24);
          p(h1,16*d,18,21*d,24,18*d,29,20*d,34+tuft,16*d,38+tuft,9*d,35,11*d,24);
          path(h2,19*d,24,16*d,29,18*d,34+tuft,15*d,36+tuft);
        }
      }
      if(!seated){
        p(ink,-9,28,9,28,14,45,7,47,-8,47,-14,45);
        p(j0,-8,29,8,29,13,44,7,46,-8,46,-13,44);
        p(j1,-7,30,7,30,11,44,7,45,-7,45,-11,44);
        path(j2,-11,44,-8,34,8,34,11,44);
        r(ink,-7,42,15,4);r(gold,-2,42,5,3);r(j0,-1,43,3);
        if(back)badge(0,38);
        else{p(j3,-5,32,5,32,0,38);r(dim,-1,35,3,5);r(gold,-1,34,3,2)}
        for(const d of [-1,1]){
          if(d===1&&pose==='wait'){wave();continue}
          if(back){
            const swingY=walking?Math.round(d*swing[phase]/4):0;
            arm(d*8,33,d*12,37,d*12,40+swingY,true);
            hand(d*12,42+swingY);
          }else if(!violet){
            const wrist=x+(d>0?6:coral?-7:-8);
            arm(d*8,34,d*11,38,wrist,41,true);
          }
        }
      }
      roundHead(back);
      if(back)return;
      if(coral){
        cuddleCat(x);hand(x-7,42);if(pose!=='wait')hand(x+6,42);
      }else if(violet){
        for(const d of [-1,1]){
          if(d===1&&pose==='wait')continue;
          const cx=(side?6:0)+8*d;
          arm(d*9,35,d*12,39,cx,36,true);
          r(ink,cx-3,31,7,5);r(ink,cx-2,30,5,7);
          r(j3,cx-2,31,5,5);r(glint,cx-2,31,5,3);r(glint,cx-1,30,3);
        }
      }else{
        p(ink,x-7,34,x+9,32,x+6,44,x-10,46);
        p(led,x-6,35,x+8,33,x+5,43,x-9,45);
        p(dim,x-5,36,x+7,34,x+4,42,x-8,44);
        path(glint,x-8,43,x-6,35,x+6,34);
        for(const y of [38,39])path('#92ffb1',x-4,y,x-2,y+2,x+3,y-2);
        hand(x-8,41);if(pose!=='wait')hand(x+6,40);
      }
    }
    const seated=pose==='sit'||pose==='chair'||settling||deskActions.has(pose);
    const side=pose==='walk'||pose==='deliver'||pose==='hold';
    const carrying=pose==='deliver'||pose==='hold';
    const span=seated?15:side?14:10;
    r('#03082048',-span,52,2*span+1,4);
    r('#0409206d',-span+3,53,2*span-5,3);
    if(cute){roundSupervisor();return canvas}
    if(manager){if(violet)orbital();else if(!coral)servoTail()}
    if (seated) {
      chairBase();
      if(pose==='swivel')sideSeat();
      else if(deskActions.has(pose)&&pose!=='desktop')frontSeat();
      else if(settling && phase<8){
        // The standing character initially occludes the chair back.
        if(phase===0) chairBack();
        sitDown(phase);
        if(phase>=4) chairBack();
        else if(phase>0) turnChair(phase);
      }else{
        if(pose!=='chair')typing(settling?0:phase);
        chairBack();
      }
    }else if(side){
      const hip=walking?bounce[phase%8]:breath;
      if(walking){
        sideLeg(false,hip,(phase+8)%16);
        sideLeg(true,hip,phase);
      }else stand();
      dy=hip;
      const reach=swing[phase];
      if(manager) {
        arm(5,25,9,32,13,33,false);hand(15,34);
      }else if(carrying){
        // Keep the far hand under the parcel. No free arm while carrying.
        arm(5,25,10,32,17,34,false);hand(20,34);
      }else{
        const farX=4-reach,farY=36-Math.round(Math.abs(reach)*.5);
        arm(4,26,2-Math.round(reach*.48),31,farX,farY,false);
        hand(farX+2,farY+2);
      }
      jacket(false,true);
      if(manager){
        tablet(true);
        arm(-4,26,-4,34,3,35,true);
        hand(6,34);
      }else if(carrying){
        dy=walking?Math.round(hip*.5):0;
        parcel();
        arm(-4,26,-3,34,5,35,true);
        hand(8,34);
      }else{
        const rise=Math.round(Math.abs(reach)*(reach>0 ? .7 : .38));
        const elbow=-5+Math.round(reach*.55);
        arm(-4,26,elbow,32-Math.floor(rise/2),-2+reach,36-rise,true);
        hand(-2+reach+Math.sign(reach),38-rise);
      }
      dy=hip;
      dx=walking?1:0;
      head(true,false);
    }else if(walking){
      const back=pose==='walkUp'||pose==='deliverUp';
      const carrying=pose==='deliverUp'||pose==='deliverDown';
      const hip=bounce[phase%8];
      forwardLeg(-1,hip,phase,back);
      forwardLeg(1,hip,(phase+8)%16,back);
      dx=[0,-1,-1,-1,-1,-1,-1,0,0,1,1,1,1,1,1,0][phase];
      dy=hip;
      if(!carrying){
        for(const d of [-1,1]){
          const index=d===-1?phase:(phase+8)%16;
          if((swing[index]>0)===back)armSwing(d,index,back);
        }
      }
      jacket(back,false);
      if(carrying){
        dy=Math.round(hip*.5);
        if(back)carryBack();else carryFront();
      }else{
        for(const d of [-1,1]){
          const index=d===-1?phase:(phase+8)%16;
          if((swing[index]>0)!==back)armSwing(d,index,back);
        }
      }
      dy=hip;
      if(back)nape();else head(false,false);
    }else{
      stand();
      dy=breath;
      if(pose==='wait') wave();
      else{
        arm(7,26,9,31,9,35,false);
        hand(9,38);
      }
      jacket(false,false);
      if(manager){
        tablet(false);
        arm(-7,26,-11,31,-11,35,true);hand(-9,36);
      }else{
        arm(-7,26,-9,31,-9,35,true);
        hand(-9,38);
      }
      head(false,false);
    }
    if(manager&&coral){
      // Independent foot contacts: do not copy the leader's head bob.
      dx=dy=0;
      kitten();
    }
    return canvas;
  }

  // cycle is travelled distance in strides, not elapsed time. The fraction
  // selects a cel, so slowing down at a doorway slows the feet equally.
  // settle instead uses the closed interval [0,1], standing to fully seated.
  window.drawCrew = (ctx,x,y,h,slot,pose,t=0,dir=1,cycle=undefined,provider='codex',manager=false,cute=false) => {
    if(!Object.hasOwn(outfits,provider)) provider='codex';
    slot = slot===1 ? 1 : slot===2 ? 2 : 0;
    manager=!!manager&&pose!=='chair';
    cute=manager&&!!cute;
    if(manager||pose==='chair')slot=0;
    const walking=strides.has(pose), settling=pose==='settle';
    const time=(Number.isFinite(t)?Math.max(0,t):0)+slot*0.47;
    const steps=Number.isFinite(cycle)?cycle:time*1.55;
    const progress=Math.min(1,Math.max(0,Number.isFinite(cycle)?cycle:0));
    const phase=walking ? Math.round((steps-Math.floor(steps))*16)%16
      : settling||pose==='swivel' ? Math.round(progress*8)
      : pose==='think'||pose==='sip' ? Math.min(8,Math.round(Math.min(progress,1-progress)*24))
      : pose==='notes' ? Math.floor(time*5)%8
      : pose==='sit'||pose==='desktop'||pose==='laptop' ? Math.floor(time*8)%8
      : pose==='wait' ? Math.floor(time*6)%8 : 0;
    const breathe=+(pose!=='chair' && !walking && !settling && (time%2.8)>1.6);
    const blink=pose!=='chair' && !walking && !settling && (time+1.6)%4.6<0.14;
    const key=[provider,manager,cute,slot,pose,phase,breathe,blink].join('/');
    let cell=cells.get(key);
    if(cell) cells.delete(key);
    else{
      if(cells.size>=maxCells){
        const oldest=cells.keys().next().value;
        cells.get(oldest).width=0;
        cells.delete(oldest);
      }
      cell=paint(slot,pose,phase,blink,breathe,provider,manager,cute);
    }
    cells.set(key,cell);
    ctx.save();
    ctx.imageSmoothingEnabled=false;
    ctx.translate(x,y);
    ctx.scale((dir<0?-1:1)*h/55,h/55);
    ctx.drawImage(cell,-30,manager?-64:-56);
    ctx.restore();
  };
})();
