'use strict';
// Single source of truth checker & synchronizer for Neon Studio economy tables.
// Usage:
//   node scripts/economy.cjs                  (verify Native + Web match activeProfile)
//   node scripts/economy.cjs --write          (sync Native + Web to activeProfile)
//   node scripts/economy.cjs --profile release --write
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const cfgPath=path.join(__dirname,'economy.json');

function load(profileArg){
 const cfg=JSON.parse(fs.readFileSync(cfgPath,'utf8'));
 const name=profileArg||cfg.activeProfile;
 const profile=cfg.profiles[name];
 assert(profile,'Unknown economy profile: '+name);
 return {cfg,name,profile}
}

function patchFile(rel,patches,write){
 const file=path.join(root,rel);
 const before=fs.readFileSync(file,'utf8');
 let after=before;
 for(const [regex,replacement,label] of patches){
  const matches=after.match(regex);
  assert.equal(matches?.length,1,`Expected 1 match for ${label} in ${rel}, got ${matches?.length||0}`);
  after=after.replace(regex,replacement);
 }
 if(after!==before){
  assert(write,`Economy drift detected in ${rel}. Run: node scripts/economy.cjs --write`);
  fs.writeFileSync(file,after);
 }
}

function sync(opts={}){
 const {cfg,name,profile}=load(opts.profile);
 const {social:s,leisure:l,life:lf,storyGates:g}=profile;
 if(opts.write&&opts.profile&&cfg.activeProfile!==name){
  cfg.activeProfile=name;
  fs.writeFileSync(cfgPath,JSON.stringify(cfg,null,2)+'\n');
 }
 patchFile('Demo/Native/StudioBook.swift',[
  [/^        static let prices=\["cafe":\d+,"roof":\d+,"games":\d+,"spa":\d+\]$/gm,
   `        static let prices=["cafe":${s.cafe},"roof":${s.roof},"games":${s.games},"spa":${s.spa}]`,'Social.prices'],
  [/^        static let catPrice=\d+, gardenPrice=\d+, maxCatDays=7, maxGardenDays=15$/gm,
   `        static let catPrice=${l.cat}, gardenPrice=${l.garden}, maxCatDays=7, maxGardenDays=15`,'Leisure.cat/garden'],
  [/^        static let scopePrice=\d+, grillPrice=\d+$/gm,
   `        static let scopePrice=${l.scope}, grillPrice=${l.grill}`,'Leisure.scope/grill'],
  [/^        static let prices=\["tux":\d+,"cream":\d+,"smoke":\d+,"calico":\d+,"snowball":\d+,"tabby":\d+,"lihua":\d+,"maine":\d+,\n                           "rain":\d+,"snow":\d+,\n                           "lofi":\d+,"piano":\d+,"drift":\d+\]$/gm,
   `        static let prices=["tux":${lf.tux},"cream":${lf.cream},"smoke":${lf.smoke},"calico":${lf.calico},"snowball":${lf.snowball},"tabby":${lf.tabby},"lihua":${lf.lihua},"maine":${lf.maine},\n                           "rain":${lf.rain},"snow":${lf.snow},\n                           "lofi":${lf.lofi},"piano":${lf.piano},"drift":${lf.drift}]`,'Life.prices'],
  [/^        case 2: return hasLitFloorEffect \|\| storyEarnedCredits >= \d+$/gm,
   `        case 2: return hasLitFloorEffect || storyEarnedCredits >= ${g['2']}`,'Story gate 2'],
  [/^        case 3: return \(leisure\?\.cat == true && social\?\.rooms\.contains\("cafe"\) == true && activeDayCount >= 2\) \|\| storyEarnedCredits >= \d+$/gm,
   `        case 3: return (leisure?.cat == true && social?.rooms.contains("cafe") == true && activeDayCount >= 2) || storyEarnedCredits >= ${g['3']}`,'Story gate 3'],
  [/^        case 4: return \(\(social\?\.rooms\.contains\("roof"\) == true \|\| leisure\?\.gardenBoughtAt != nil\) && activeDayCount >= 3\) \|\| storyEarnedCredits >= \d+$/gm,
   `        case 4: return ((social?.rooms.contains("roof") == true || leisure?.gardenBoughtAt != nil) && activeDayCount >= 3) || storyEarnedCredits >= ${g['4']}`,'Story gate 4'],
  [/^        case 5: return \(\(social\?\.rooms\.contains\("games"\) == true \|\| hasCustomAmbience\) && activeDayCount >= 5\) \|\| storyEarnedCredits >= \d+$/gm,
   `        case 5: return ((social?.rooms.contains("games") == true || hasCustomAmbience) && activeDayCount >= 5) || storyEarnedCredits >= ${g['5']}`,'Story gate 5'],
  [/^        case 6: return \(activeDayCount >= 7 && \(story\?\.completed \?\? 0\) >= 5\) \|\| storyEarnedCredits >= \d+$/gm,
   `        case 6: return (activeDayCount >= 7 && (story?.completed ?? 0) >= 5) || storyEarnedCredits >= ${g['6']}`,'Story gate 6']
 ],opts.write);

 patchFile('Demo/Web/floorShop.js',[
  [/^ const demoPrices=\{cafe:\d+,roof:\d+,games:\d+,spa:\d+\};$/gm,
   ` const demoPrices={cafe:${s.cafe},roof:${s.roof},games:${s.games},spa:${s.spa}};`,'floorShop.demoPrices'],
  [/^ const basePrice=\(b,k\)=>k==='scope'\?b\.leisure\.scopePrice\?\?\d+:k==='grill'\?b\.leisure\.grillPrice\?\?\d+:k==='cat'\?b\.leisure\.catPrice\?\?\d+:k==='pond'\?b\.leisure\.gardenPrice\?\?\d+:b\.social\?\.prices\?\.\[k\]\?\?demoPrices\[k\];$/gm,
   ` const basePrice=(b,k)=>k==='scope'?b.leisure.scopePrice??${l.scope}:k==='grill'?b.leisure.grillPrice??${l.grill}:k==='cat'?b.leisure.catPrice??${l.cat}:k==='pond'?b.leisure.gardenPrice??${l.garden}:b.social?.prices?.[k]??demoPrices[k];`,'floorShop.basePrice']
 ],opts.write);

 patchFile('Demo/Web/lifeShop.js',[
  [/^ const prices=\{tux:\d+,cream:\d+,smoke:\d+,calico:\d+,snowball:\d+,tabby:\d+,lihua:\d+,maine:\d+,rain:\d+,snow:\d+,\n   \.\.\.Object\.fromEntries\(backdrops\.filter\(s=>s\.price>0\)\.map\(s=>\[s\.id,s\.price\]\)\),lofi:\d+,piano:\d+,drift:\d+\};$/gm,
   ` const prices={tux:${lf.tux},cream:${lf.cream},smoke:${lf.smoke},calico:${lf.calico},snowball:${lf.snowball},tabby:${lf.tabby},lihua:${lf.lihua},maine:${lf.maine},rain:${lf.rain},snow:${lf.snow},\n   ...Object.fromEntries(backdrops.filter(s=>s.price>0).map(s=>[s.id,s.price])),lofi:${lf.lofi},piano:${lf.piano},drift:${lf.drift}};`,'lifeShop.prices']
 ],opts.write);

 patchFile('Demo/Web/social.js',[
  [/^ const prices=\{cafe:\d+,roof:\d+,games:\d+,spa:\d+\};$/gm,
   ` const prices={cafe:${s.cafe},roof:${s.roof},games:${s.games},spa:${s.spa}};`,'social.prices']
 ],opts.write);

 patchFile('Demo/Web/loungePanel.js',[
  [/catPrice:\d+,gardenPrice:\d+/g,
   `catPrice:${l.cat},gardenPrice:${l.garden}`,'loungePanel.freshLounge']
 ],opts.write);

 patchFile('Demo/Web/storyCatalog.js',[
  [/const ok=hasLitEffect\(book\)\|\|progress>=\d+;/g,
   `const ok=hasLitEffect(book)||progress>=${g['2']};`,'storyCatalog gate 2'],
  [/const ok=\(!!leisure\.cat&&rooms\.includes\('cafe'\)&&days>=2\)\|\|progress>=\d+;/g,
   `const ok=(!!leisure.cat&&rooms.includes('cafe')&&days>=2)||progress>=${g['3']};`,'storyCatalog gate 3'],
  [/const ok=\(\(rooms\.includes\('roof'\)\|\|!!leisure\.garden\)&&days>=3\)\|\|progress>=\d+;/g,
   `const ok=((rooms.includes('roof')||!!leisure.garden)&&days>=3)||progress>=${g['4']};`,'storyCatalog gate 4'],
  [/const ok=\(\(rooms\.includes\('games'\)\|\|hasCustomAmbience\(book\)\)&&days>=5\)\|\|progress>=\d+;/g,
   `const ok=((rooms.includes('games')||hasCustomAmbience(book))&&days>=5)||progress>=${g['5']};`,'storyCatalog gate 5'],
  [/const ok=\(days>=7&&\(book\?\.story\?\.completed\|\|0\)>=5\)\|\|progress>=\d+;/g,
   `const ok=(days>=7&&(book?.story?.completed||0)>=5)||progress>=${g['6']};`,'storyCatalog gate 6']
 ],opts.write);

 console.log(`PASS economy single-source check (${name}: ${profile.label})`);
}

if(require.main===module){
 const args=process.argv.slice(2);
 const pIdx=args.indexOf('--profile');
 sync({write:args.includes('--write'),profile:pIdx>=0?args[pIdx+1]:''});
}
module.exports={load,sync};
