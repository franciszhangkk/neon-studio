// Run with node Demo/MenuPreview/trigger.test.cjs. No accounts or native bridge.
const assert=require('node:assert/strict');
const {assess,options,features,presets,cases}=require('../Web/triggerPolicy.js');
const allSubsets=keys=>keys.reduce((sets,key)=>sets.concat(sets.map(set=>[...set,key])),[[]]);
const scenarios={two:2,one:1,none:0,private:0,solo:0,paused:0,off:0,junior:0};
let total=0;
for(const facts of allSubsets(Object.keys(features))){
  for(const pref of allSubsets(Object.keys(options))){
    for(const [name,limit] of Object.entries(scenarios)){
      for(const confirm of [true,false]){
        const r=assess(facts,pref,name,confirm);
        const important=facts.includes('impact');
        const requiresReview=important||pref.some(feature=>facts.includes(feature));
        const two=important&&facts.includes('coupled');
        assert.equal(r.grade,two?'C':requiresReview?'B':'A');
        assert.equal(r.wanted,two?2:requiresReview?1:0);
        assert.equal(r.count,Math.min(r.wanted,limit));
        assert.equal(r.pending,confirm&&r.count>0);
        if(r.wanted>r.count)assert.ok(r.limit);
        total++;
      }
    }
  }
}
const grades=mode=>cases.map(([,signals])=>assess(signals,presets[mode]).grade).join('');
assert.equal(grades('balanced'),'BACBBBAA');
assert.equal(grades('quiet'),'AACBAAAA');
assert.equal(grades('active'),'BACBBBBA');
console.log('PASS',total,'policy and invitation combinations, 8 cases × 3 presets');
