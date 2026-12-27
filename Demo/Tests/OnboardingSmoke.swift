import AppKit
import WebKit

// Offline integration checks: no provider logs, real ledger or native controller.
// swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/OnboardingSmoke.swift -o .build/onboarding-smoke
// .build/onboarding-smoke
@MainActor final class OnboardingMockOffice:NSObject,WKScriptMessageHandler {
    struct Message { let name:String; let value:String }
    var messages=[Message]()
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        let body=message.body as? [String:Any]
        messages.append(Message(name:body?["action"] as? String ?? "invalid",value:body?["value"] as? String ?? ""))
    }
}

@MainActor final class OnboardingSmoke {
    let office=OnboardingMockOffice()
    let web:WKWebView
    var stage="load"
    let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
    var entry:URL {root.appendingPathComponent("Demo/Web/index.html")}
    init() {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(office,name:"office")
        config.userContentController.addUserScript(WKUserScript(source:#"""
        (()=>{
          const errors=[];
          window.addEventListener('error',e=>errors.push([e.message||'resource',e.filename||e.target?.src||e.target?.href,e.lineno,e.error?.stack]),true);
          window.addEventListener('unhandledrejection',e=>errors.push(['promise',String(e.reason)]));
          Object.defineProperty(document,'hidden',{get:()=>false});
          const receiptTimers=[];const originalTimeout=window.setTimeout;
          window.setTimeout=(fn,ms,...args)=>{const id=originalTimeout(fn,ms,...args);if(ms===12000||ms===30000)receiptTimers.push({fn,id,args});return id};
          window.expireReceiptHints=()=>{for(const timer of receiptTimers.splice(0)){clearTimeout(timer.id);timer.fn(...timer.args)}};
          const frames=new Map();let frameID=0,time=0;
          Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
          window.requestAnimationFrame=fn=>{frames.set(++frameID,fn);return frameID};
          window.cancelAnimationFrame=id=>frames.delete(id);
          function step(ms=250){
            const count=Math.max(1,Math.ceil(ms/100));
            for(let i=0;i<count;i++){
              const batch=[...frames.values()];frames.clear();time+=ms/count;
              for(const fn of batch)fn(time)
            }
          }
          const eq=(value,reason)=>{if(!value)throw Error(reason)};
          const visible=el=>!!el&&!el.hidden&&!el.disabled&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
          const tour=()=>document.getElementById('studioOnboarding');
          const hint=()=>document.getElementById('onboardingHint');
          function press(key,shiftKey=false){
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true}));step()
          }
          function tap(selector,scope=document){
            const el=[...scope.querySelectorAll(selector)].find(visible);
            eq(el,'Missing actionable '+selector);
            el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});step();
            const box=el.getBoundingClientRect(),hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
            eq(el===hit||el.contains(hit),'Control is covered or outside viewport: '+selector);
            el.click();step(400);return el
          }
          const allSeen=['welcome','connect','delivery','shop','expand','meeting','handoff','rest','tour'];
          let baseline='';
          function feed(options={}){
            const {seen=allSeen,credits=0,starterCredits=0,count=0,state='working',assistant=false,delivered=false,archived=false,decor=false}=options;
            const at=Math.floor(Date.now()/1000)-20;
            const rows=Array.from({length:count},(_,i)=>({id:'onboard-'+i,parent:'',studio:'onboard-test',source:'codex',
              turn:'one',state,start:at+i,at,step:'离线引导测试',log:[],...(state==='waiting'?{waitingKind:'approval'}:{})}));
            if(assistant&&rows.length)rows.push({...rows[0],id:'onboard-helper',parent:rows[0].id});
            if(delivered&&!rows.length)rows.push({id:'onboard-0',parent:'',studio:'onboard-test',source:'codex',turn:'one',state:'done',start:at,at,step:'任务已完成',log:[]});
            const receipt={id:'onboard-0',parent:'',studio:'onboard-test',source:'codex',turn:'one',key:'onboard-0/one',at,read:archived,assistants:0};
            const model={project:'引导离线测试',names:{'onboard-test':'模拟工作室'},online:['codex'],
              rows,issue:'',warning:'',pinned:false,
              prefs:{guideSeen:true,onboarding:{version:1,seen},cute:true,quick:true,phase:'night',weather:'clear'},
              book:{...blank(),story:{initialized:true,welcome:seen.includes('welcome'),starterCredits},credits,badges:{'onboard-0':0},recent:['onboard-test'],parcels:delivered?[receipt]:[],
                ...(decor?{decor:{levels:{garden:1},layout:{garden:{1:1}}}}:{}),
                social:{rooms:[],prices:{cafe:30,roof:40,games:50,spa:60},bonds:[]}},
              discussionStatus:{codex:true,cindy:true,gemini:true,paused:false,collaboration:{projects:[],suggested:[]}}};
            window.studioFeed(model);step();baseline=JSON.stringify(live)
          }
          function unchanged(){eq(JSON.stringify(live)===baseline,'Onboarding changed live task, ledger or preferences')}
          function start(id){
            StudioOnboarding.start(id);step(500);eq(StudioOnboarding.isOpen&&visible(tour()),'Tour did not open '+id)
          }
          function exclusive(){eq(!(visible(tour())&&visible(hint())),'Context hint overlays tour')}
          function check(){eq(!errors.length,'Web error '+JSON.stringify(errors));exclusive()}
          window.onboardingFixture={eq,visible,tour,hint,press,tap,allSeen,feed,unchanged,start,step,exclusive,check,
            report(){return JSON.stringify({errors,open:window.StudioOnboarding?.isOpen,sim:typeof sim==='undefined'?'unloaded':!!sim,
              tour:tour()?.outerHTML?.slice(0,9000),hint:hint()?.outerHTML?.slice(0,3000),
              focus:document.activeElement?.outerHTML?.slice(0,300),panel:typeof panel==='undefined'?'unloaded':panel})}
          }
        })()
        """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        web=WKWebView(frame:CGRect(x:0,y:0,width:1100,height:805),configuration:config)
    }
    func fail(_ message:String)->NSError {NSError(domain:"OnboardingSmoke",code:1,userInfo:[NSLocalizedDescriptionKey:message])}
    func pause(_ ms:Int=100) async throws {try await Task.sleep(nanoseconds:UInt64(ms)*1_000_000)}
    func load() async throws {
        web.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
        for _ in 0..<120 {
            try await pause()
            if (try? await web.evaluateJavaScript("!!window.StudioOnboarding && typeof studioFeed==='function' && !!bridge")) as? Bool == true {
                _=try await web.callAsyncJavaScript("if(!await window.crewReady)throw Error('Artwork unavailable');onboardingFixture.check()",arguments:[:],contentWorld:.page)
                return
            }
        }
        throw fail("Onboarding scripts did not load")
    }
    func run(_ label:String,_ code:String,allow:[String]=[],require:[String]=[]) async throws {
        stage=label
        let index=office.messages.count
        _=try await web.evaluateJavaScript("""
        (()=>{
          const {eq,visible,tour,hint,press,tap,allSeen,feed,unchanged,start,step,exclusive}=onboardingFixture;
          \(code)
          onboardingFixture.check()
        })()
        """)
        try await pause()
        _=try await web.evaluateJavaScript("onboardingFixture.check()")
        let got=Array(office.messages.dropFirst(index))
        guard got.allSatisfy({allow.contains($0.name)||require.contains($0.name)}),
              require.allSatisfy({name in got.filter{$0.name==name}.count==1}) else {
            throw fail("Unexpected bridge actions \(got.map{$0.name+" "+$0.value}), allowed \(allow), required once \(require)")
        }
        let invalid=got.filter{$0.name=="onboardingSeen" && !["welcome","connect","delivery","shop","expand","meeting","handoff","rest","tour"].contains($0.value)}
        guard invalid.isEmpty else {throw fail("Invalid onboarding state key")}
        print("PASS",label,got.map{$0.name+" "+$0.value})
    }
    func snapshot(_ name:String) async throws {
        let config=WKSnapshotConfiguration();config.snapshotWidth=NSNumber(value:web.bounds.width)
        let image=try await web.takeSnapshot(configuration:config)
        guard let tiff=image.tiffRepresentation,let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]) else {throw fail("Snapshot failed")}
        try png.write(to:root.appendingPathComponent(".build/"+name+".png"))
    }
    func test() async throws {
        try await load()
        try await run("known users are not interrupted","""
          feed();eq(!StudioOnboarding.isOpen,'Completed onboarding reopened');
          eq(!visible(hint()),'Completed user received repeated hint');unchanged();
          """)
        try await load()
        try await run("first run offers work or exploration and can be dismissed","""
          feed({seen:[]});
          eq(StudioOnboarding.isOpen&&visible(tour()),'First run has no in-place onboarding');
          eq(tour().dataset.mode==='welcome','First run did not show the compact welcome');
          eq(visible(document.querySelector('[data-welcome=work]'))&&visible(document.querySelector('[data-welcome=wander]')),'Welcome lacks independent work and exploration choices');
          eq(!document.querySelector('#onboardingHome .learningLayout'),'Welcome started the full guide');
          eq(!StudioGuide.isOpen&&!sim,'First run opened a help article or simulation');
          eq(visible(document.querySelector('[data-onboard-close]')),'First-run onboarding cannot be skipped');
          tap('[data-onboard-close]');
          eq(!StudioOnboarding.isOpen,'Skip failed');
          feed({seen:[]});eq(!StudioOnboarding.isOpen,'Old preference snapshot reopened onboarding');unchanged();
          """,allow:["onboardingSeen"],require:["storyAction"])
        try await load()
        try await run("exploration welcome does not return with connection reminders","""
          feed({seen:[]});tap('[data-welcome=wander]');
          eq(!StudioOnboarding.isOpen&&Duplex.mode==='rest','Explore choice did not enter the resting view');
          StudioOnboarding.sync();step();eq(visible(hint()),'Explore choice lost its next step');tap('#onboardingHint [data-start-note=dismiss]');
          feed({seen:['welcome'],credits:100,count:6,assistant:true,delivered:true,archived:true});
          step(35000);StudioOnboarding.sync();step();
          eq(!StudioOnboarding.isOpen&&!visible(hint()),'Explore choice was followed by delayed teaching');
          eq(!panel&&!sim,'Explore choice required a work connection or simulation');unchanged();
          """,allow:["onboardingSeen"],require:["storyAction"])
        try await load()
        try await run("work welcome opens connection explanation only after selection","""
          feed({seen:[]});tap('[data-welcome=work]');
          eq(!StudioOnboarding.isOpen&&panel==='sources','Work choice did not open connection setup');
          StudioOnboarding.sync();step();
          const card=document.querySelector('#panel [data-onboarding-start]');
          eq(visible(card)&&card.textContent.includes('已检测到 1 个工作应用'),'Connection card does not reflect real connected state');
          eq(visible(card.querySelector('[data-start-note=story]')),'Connection page has no story next step');
          act('close');StudioOnboarding.sync();step();eq(visible(hint()),'Closing connection lost the next step');
          tap('#onboardingHint [data-start-note=dismiss]');StudioOnboarding.sync();step();eq(!visible(hint()),'Dismissed note returned');unchanged();
          """,allow:["onboardingSeen"],require:["storyAction"])
        try await run("start note restores without restarting welcome and yields to work or story","""
          feed();start();tap('[data-onboard-start-note]');
          eq(!StudioOnboarding.isOpen&&visible(hint()),'Guide did not restore nonmodal start note');
          eq(!hint().textContent.includes('20 启动金币已到账'),'Guide fabricated a starter grant');
          feed({count:1,state:'waiting'});StudioOnboarding.sync();step();eq(!visible(hint()),'Start note obscured approval');
          feed();StudioOnboarding.sync();step();eq(visible(hint()),'Start note did not return after urgent work');
          tap('#onboardingHint [data-start-note=story]');StoryCampaign.sync();StudioOnboarding.sync();step();
          eq(StoryCampaign.isOpen()&&!visible(hint()),'Start note overlaps story');
          StoryCampaign.close();StudioOnboarding.sync();step();unchanged();
          """,allow:["onboardingSeen"])
        try await run("manual walkthrough and keyboard remain local","""
          feed();
          const entry=document.querySelector('[data-do="onboarding"]');
          if(entry)entry.focus();
          start();
          eq(tour().dataset.mode==='home','Manual entry did not open learning route');
          tap('[data-onboard-lesson=connect]');tap('[data-onboard-begin=connect]');
          eq(tour().dataset.step==='connect'&&tour().dataset.mode==='tour','Lesson did not locate connection');
          tap('[data-onboard-next]');eq(tour().dataset.mode==='home'&&tour().dataset.step==='connect','Finishing a topic forced a second lesson');
          tap('[data-onboard-lesson=delivery]');tap('[data-onboard-begin=delivery]');
          feed({credits:30,count:1});eq(tour().dataset.step==='delivery','Live refresh replaced active step');
          press('Escape');eq(StudioOnboarding.isOpen&&tour().dataset.mode==='home'&&tour().dataset.step==='delivery','Escape did not return to same lesson');
          press('Escape');eq(!StudioOnboarding.isOpen,'Escape did not leave home');unchanged();
          """,allow:["onboardingSeen"])
        try await run("usage guide groups topics without requiring chapter order","""
          start();
          const home=document.getElementById('onboardingHome');
          eq(home.querySelectorAll('nav section').length===3,'Guide does not group its topics');
          eq(!/第[一二三]章/.test(home.textContent)&&/不必依次完成/.test(home.textContent),'Guide still forces a chapter sequence');
          tap('[data-onboard-lesson=meeting]');
          eq(tour().dataset.mode==='home'&&tour().dataset.step==='meeting','Selecting a lesson unexpectedly navigated or started work');
          eq(/助手分工/.test(home.textContent)&&/跨平台复核/.test(home.textContent),'Meeting lesson does not distinguish its two functions');
          tap('[data-onboard-lesson=handoff]');
          eq(/下一步|换人/.test(home.textContent)&&/完整对话/.test(home.textContent),'Handoff lesson lacks action and context boundaries');
          eq(home.querySelectorAll('.learningFlow li').length===3,'Advanced lesson lacks a simple action flow');
          const buttons=[...home.querySelectorAll('button')].filter(visible);
          buttons.at(-1).focus();press('Tab');eq(document.activeElement===buttons[0],'Keyboard escaped learning home');
          buttons[0].focus();press('Tab',true);eq(document.activeElement===buttons.at(-1),'Reverse keyboard escaped learning home');
          tap('[data-onboard-begin=handoff]');eq(tour().dataset.mode==='tour','Handoff actual entry did not open coach');
          tap('[data-onboard-home]');eq(tour().dataset.mode==='home'&&tour().dataset.step==='handoff','Back lost selected advanced lesson');
          StudioOnboarding.close();unchanged();
          """,allow:["onboardingSeen"])
        for key in ["connect","delivery","shop","expand","meeting","handoff","rest"] {
            try await run("walkthrough can resume at "+key,"""
              start('\(key)');
              eq(tour().dataset.step==='\(key)','Wrong tour step');
              eq(tour().textContent.trim().length>20,'Missing explanation');
              const target=StudioOnboarding.target;eq(visible(target),'Missing spotlight target');
              const rect=target.getBoundingClientRect(),hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
              eq(target===hit||target.contains(hit),'Spotlight target is blocked');
              eq(visible(tour().querySelector('[data-onboard-close]')),'Missing close control');
              StudioOnboarding.close();step();eq(!StudioOnboarding.isOpen,'Close failed');unchanged();
              """,allow:["onboardingSeen"])
        }
        try await run("walkthrough screenshot enlarges and returns to the same step","""
          start('shop');tap('[data-onboard-image="shop"]');
          const viewer=document.getElementById('onboardImage');
          eq(viewer.open&&visible(viewer.querySelector('img')),'Walkthrough screenshot did not enlarge');
          press('Escape');
          eq(!viewer.open&&StudioOnboarding.isOpen&&tour().dataset.step==='shop','Image Escape did not return to same tour step');
          StudioOnboarding.close();unchanged();
          """,allow:["onboardingSeen"])
        try await run("meeting spotlight follows More then the meeting-room button","""
          start('meeting');tap('#duplexMenu > summary');
          eq(document.getElementById('duplexMenu').open,'More menu did not open');
          eq(StudioOnboarding.target?.matches('[data-do="meetings"]'),'Spotlight lost meeting-room target after opening More');
          tap('#zones [data-do="meetings"]');
          eq(panel==='conferenceList'&&StudioOnboarding.isOpen,'Meeting-room click lost onboarding');
          eq(visible(StudioOnboarding.target),'Meeting-room panel not highlighted');
          tap('#panel [data-do=invites]');
          eq(panel==='invites'&&StudioOnboarding.isOpen,'Automatic invitation tab dropped coaching');
          eq(/同一项目新开主对话/.test(document.getElementById('onboardingCoach').textContent),'Setup omits new conversation requirement');
          eq(StudioOnboarding.target?.matches('[data-do=enableProject]'),'Project setup button is not highlighted');
          StudioOnboarding.close();act('close');unchanged();
          """,allow:["onboardingSeen"])
        try await run("connection details keep coaching and selected lesson resumes","""
          start('connect');tap('[data-onboard-open]');tap('#panel [data-do=sourceDetail][data-key=codex]');
          eq(panel==='sourceDetail'&&StudioOnboarding.isOpen,'Connection detail dropped coaching');
          StudioOnboarding.close();start();tap('[data-onboard-lesson=meeting]');StudioOnboarding.close();start();
          eq(tour().dataset.step==='meeting','Manual reopen lost selected lesson');
          StudioOnboarding.close();act('close');unchanged();
          """,allow:["onboardingSeen"])
        try await run("empty handoff explains prerequisites and offers safe practice","""
          feed();start('handoff');tap('[data-onboard-open]');
          eq(/还没有任务或交付/.test(document.getElementById('onboardingCoach').textContent),'Empty handoff lacks explanation');
          eq(visible(document.querySelector('[data-onboard-begin=connect]')),'No way to begin first task');
          tap('#panel [data-do=filesRoom]');
          eq(StudioOnboarding.isOpen&&visible(document.querySelector('[data-onboard-practice=handoff]')),'Empty archive drops coaching and practice');
          StudioOnboarding.close();act('close');unchanged();
          """,allow:["onboardingSeen"],require:["handoff"])
        try await load()
        try await run("first-time approval takes precedence over onboarding","""
          feed({seen:[],count:1,state:'waiting'});
          eq(!StudioOnboarding.isOpen&&!visible(hint()),'Onboarding obscures an approval');unchanged();
          """)
        try await load()
        try await run("insufficient credits do not promote a purchase","""
          feed({seen:allSeen.filter(k=>k!=='shop'),credits:9});
          eq(!visible(hint()),'Shop hint appeared with insufficient credits');unchanged();
          """)
        try await run("credit and task progress do not queue teaching popups","""
          feed({seen:['welcome'],credits:100,count:6,assistant:true,delivered:true,archived:true});
          step(35000);StudioOnboarding.sync();step();
          eq(!StudioOnboarding.isOpen&&!visible(hint()),'Background progress queued a tutorial');unchanged();
          """)
        try await load()
        try await run("shop advice is attached only to the opened page","""
          feed({seen:allSeen.filter(k=>k!=='shop'),credits:10});
          eq(!visible(hint()),'Affordable shop prompted before being opened');
          act('shop');StudioOnboarding.sync();step();
          const advice=document.querySelector('#panel [data-onboarding-inline=shop]');
          eq(visible(advice)&&/预览/.test(advice.textContent),'Opened shop lacks local advice');
          eq(!StudioOnboarding.isOpen&&!visible(hint()),'Inline advice opened a tutorial');
          act('close');StudioOnboarding.sync();step();act('shop');StudioOnboarding.sync();step();
          eq(!document.querySelector('#panel [data-onboarding-inline]'),'Shop advice repeated after being seen');
          act('close');unchanged();
          """,allow:["onboardingSeen"])
        try await load()
        try await run("delivery advice appears inside the real result without forcing a lesson","""
          feed({seen:allSeen.filter(k=>!['delivery','shop'].includes(k)),credits:20,delivered:true});
          eq(!visible(hint())&&!StudioOnboarding.isOpen,'Unread delivery opened an automatic lesson');
          act('letter','onboard-0/one');StudioOnboarding.sync();step();
          eq(visible(document.querySelector('#panel [data-onboarding-inline=delivery]')),'Real result lacks local archive advice');
          eq(!StudioOnboarding.isOpen&&!visible(hint()),'Result advice became a separate lesson');
          act('close');unchanged();
          """,allow:["onboardingSeen","dialogue","releasePictures"])
        try await load()
        try await run("full desks explain the free shared alternative when opened","""
          feed({seen:allSeen.filter(k=>k!=='expand'),credits:0,count:6});
          eq(plan.rooms.some(r=>r.shared.length>0),'Fixture did not fill project desks');
          eq(!visible(hint()),'Full desks triggered global expansion teaching');
          act('studio','onboard-test');StudioOnboarding.sync();step();
          const advice=document.querySelector('#panel [data-onboarding-inline=expand]');
          eq(visible(advice)&&/免费/.test(advice.textContent)&&/共享/.test(advice.textContent),'Expansion advice hides free shared desks');
          act('close');unchanged();
          """,allow:["onboardingSeen"])
        try await load()
        try await run("meeting and rest advice follow explicit navigation","""
          feed({seen:allSeen.filter(k=>!['meeting','rest'].includes(k)),count:1,assistant:true,delivered:true,archived:true});
          eq(!visible(hint()),'Work progress introduced a lesson');
          act('meetings');StudioOnboarding.sync();step();
          const meeting=document.querySelector('#panel [data-onboarding-inline=meeting]');
          eq(visible(meeting)&&/不会代为开启/.test(meeting.textContent),'Meeting advice confuses story and authorization');
          act('close');act('breakHub');StudioOnboarding.sync();step();
          const rest=document.querySelector('#panel [data-onboarding-inline=rest]');
          eq(visible(rest)&&/真实员工/.test(rest.textContent),'Rest advice lacks real-work eligibility');
          act('close');unchanged();
          """,allow:["onboardingSeen"])
        try await load()
        try await run("active story suppresses page advice while a work tool is open","""
          feed({seen:['welcome']});StoryCampaign.open();step();
          eq(StoryCampaign.isOpen()&&!StudioOnboarding.isOpen,'Story did not own its surface');
          act('sources');StoryCampaign.sync();StudioOnboarding.sync();step();
          eq(StoryCampaign.isActive()&&!StoryCampaign.isOpen(),'Story did not yield to its tool panel');
          eq(!document.querySelector('#panel [data-onboarding-inline]')&&!visible(hint()),'A tool panel triggered teaching over active story');
          StoryCampaign.close();act('close');StudioOnboarding.sync();step();unchanged();
          """)
        try await load()
        try await run("contextual hints yield to detail, help, quick requests and approvals","""
          feed();act('sources');
          feed({seen:allSeen.filter(k=>k!=='shop'),credits:20});
          eq(!visible(hint()),'Hint obscured an open detail panel');
          act('close');StudioGuide.open('rooms');StudioOnboarding.sync();step();
          eq(!visible(hint()),'Hint obscured help');StudioGuide.close();
          document.body.classList.add('quickRequest');StudioOnboarding.sync();step();
          eq(!visible(hint()),'Hint obscured desktop quick request');document.body.classList.remove('quickRequest');
          feed({seen:allSeen.filter(k=>k!=='shop'),credits:20,count:1,state:'waiting'});
          eq(!visible(hint()),'Hint obscured approval');unchanged();
          """,allow:["onboardingSeen","guideSeen"])
        try await load()
        try await run("shopping practice changes only the simulated ledger","""
          feed({credits:47});start('shop');tap('[data-onboard-practice="shop"]');
          eq(!!sim&&tour().dataset.mode==='practice','Shopping demo did not start');
          eq(/模拟|演示|示范/.test(tour().textContent),'Shopping demo lacks simulation label');
          const before=sim.book.credits;
          tap('#panel [data-do="floorBuy"]');step(500);
          eq(sim.book.credits===before-10,'Practice purchase did not use 10 simulated credits');
          eq(live.book.credits===47,'Practice purchase changed real credits');unchanged();
          StudioOnboarding.close();step();eq(!sim&&data()===live,'Closing practice did not restore live mode');unchanged();
          """,allow:["onboardingSeen"])
        try await run("expansion practice uses mock credit and restores real work","""
          start('expand');tap('[data-onboard-practice="expand"]');
          eq(!!sim&&tour().dataset.mode==='practice','Expansion demo did not start');
          if(!visible(document.querySelector('#panel [data-do="confirmDesks"]'))){
            tap('[data-do="quote"]');
          }
          const before=sim.book.credits;
          tap('#panel [data-do="confirmDesks"]');step(500);
          eq(sim.book.credits===before-20,'Practice expansion did not use 20 simulated credits');
          eq(Object.values(sim.book.desks).some(v=>v===8),'Practice did not expand to eight seats');
          unchanged();StudioOnboarding.close();step();eq(!sim,'Expansion practice did not end');unchanged();
          """,allow:["onboardingSeen"])
        try await run("meeting practice cannot send an invitation","""
          start('meeting');tap('[data-onboard-practice="meeting"]');
          eq(!!sim&&tour().dataset.mode==='practice','Meeting demonstration did not start');
          const before=sim.n;tap('#panel [data-do="next"]');
          eq(sim.n>before,'Manual meeting step did not advance');
          while(sim.n<4)tap('#panel [data-do="next"]');
          eq(tour().dataset.done==='true','Meeting did not reach the host decision');
          eq(!/审批提醒/.test(document.getElementById('panel').textContent),'Meeting has stale scenario copy');
          tap('[data-onboard-finish]');eq(!sim&&tour().dataset.mode==='home'&&tour().dataset.step==='meeting','Meeting completion lost learning context');
          eq(visible(document.querySelector('.learningContinue [data-onboard-close]')),'Completed practice lacks a return to work');
          eq(!document.querySelector('.learningContinue [data-onboard-lesson]'),'Completed practice queues a second topic');
          unchanged();StudioOnboarding.close();step();eq(!sim,'Meeting practice did not end');unchanged();
          """,allow:["onboardingSeen"])
        try await run("delivery practice archives only its sample receipt","""
          start('delivery');tap('[data-onboard-practice="delivery"]');
          eq(!!sim&&tour().dataset.mode==='practice','Delivery practice did not start');
          tap('#panel [data-do="archive"]');
          eq(sim.book.parcels.some(p=>p.key==='lead/lead'&&p.read),'Sample delivery was not archived');
          unchanged();StudioOnboarding.close();step();eq(!sim,'Delivery practice did not end');unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff practice prepares an isolated next task","""
          start();tap('[data-onboard-lesson=handoff]');tap('[data-onboard-practice=handoff]');
          eq(!!sim&&sim.handoffDemo&&tour().dataset.mode==='practice','Handoff practice did not start');
          unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff starts at an archived result and teaches recipient selection","""
          step(500);eq(StudioOnboarding.target?.matches('[data-do=handoffStart]'),'Handoff skipped actual archive entry');
          tap('#panel [data-do=handoffStart]');
          eq(StudioOnboarding.target?.id==='fileTo','Handoff skipped recipient control');unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff opens the recipient picker after loading material","""
          step(500);tap('#fileTo');unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff explicitly selects the receiving conversation","""
          step(500);eq(/执行清单整理/.test(document.querySelector('#panel [data-do=pickRecipient][data-key=script]').textContent),'Recipient label differs from coach');tap('#panel [data-do=pickRecipient][data-key=script]');
          unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff practice checks task and material before delivery","""
          step(500);eq(StudioOnboarding.target?.id==='fileNote','Handoff did not first explain the next task');
          eq(/预算/.test(document.getElementById('fileNote').value)&&/活动/.test(document.getElementById('fileNote').value),'Handoff actual form lost the scenario shown in coaching');
          tap('#fileNote');const note=document.getElementById('fileNote');
          note.value='整理活动执行清单，保持预算不变。';note.dispatchEvent(new Event('input',{bubbles:true}));
          tap('[data-onboard-advance]');eq(StudioOnboarding.target?.id==='fileText','Handoff skipped attached material review');
          tap('[data-onboard-advance]');eq(StudioOnboarding.target?.matches('[data-do=handoffPut]'),'Handoff did not reach simulated delivery');
          tap('#panel [data-do=handoffPut]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff receipt explains pending before simulated claim","""
          step(500);eq(sim.fileReceipts?.[0]?.state==='pending','Simulated handoff did not create pending receipt');
          window.expireReceiptHints();step(500);
          eq(visible(document.querySelector('#handoffSlip [data-do=filesRoom]')),'Receipt expired while user was reading');
          tap('#handoffSlip [data-do=filesRoom]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("handoff can be claimed without contacting a model","""
          step(500);tap('#panel [data-do=handoffClaim]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("completed handoff returns to the same guide topic","""
          step(500);eq(sim.fileReceipts?.[0]?.state==='claimed','Handoff receipt did not update to claimed');
          eq(tour().dataset.done==='true','Claimed handoff did not finish lesson');
          tap('[data-onboard-finish]');
          eq(!sim&&tour().dataset.mode==='home'&&tour().dataset.step==='handoff','Practice completion lost selected topic or live mode');
          StudioOnboarding.close();unchanged();
          """,allow:["onboardingSeen"])
        try await run("practice rejects unrelated actions and preserves simulation","""
          StudioOnboarding.practice('shop');step(500);
          const rehearsal=sim;
          act('invites');step();
          eq(sim===rehearsal&&panel==='shop','Unrelated navigation escaped practice into real settings');
          act('buy','onboard-test');act('enableProject','onboard-test');step();
          eq(sim===rehearsal,'Unrelated purchase or project action escaped practice');
          unchanged();StudioOnboarding.close();step();unchanged();
          """,allow:["onboardingSeen"])
        try await run("live approval during practice is still visible and recoverable","""
          StudioOnboarding.practice('shop');step(500);eq(!!sim,'Practice missing');
          feed({credits:73,count:1,state:'waiting'});
          eq(live.book.credits===73&&live.rows[0].state==='waiting','Practice dropped incoming live task');
          StudioOnboarding.close();step();eq(!sim&&people.some(p=>p.state==='waiting'),'Practice exit did not restore pending real approval');unchanged();
          """,allow:["onboardingSeen"])
        try await run("help and onboarding do not cover one another","""
          feed();StudioGuide.open('start');start('shop');
          eq(!StudioGuide.isOpen,'Help remained above tour');StudioOnboarding.close();
          start();StudioGuide.open('start');step();eq(!StudioOnboarding.isOpen,'Tour remained above help');
          StudioGuide.close();unchanged();
          """,allow:["onboardingSeen","guideSeen"])
        try await run("learning route screenshot","""
          feed();start();
          """,allow:["onboardingSeen"])
        try await snapshot("onboarding-home")
        for key in ["meeting","handoff"] {
            try await run("advanced learning page: "+key,"""
              tap('[data-onboard-lesson=\(key)]');
              eq(tour().dataset.step==='\(key)','Incorrect advanced lesson');unchanged();
              """,allow:["onboardingSeen"])
            try await snapshot("onboarding-"+key+"-lesson")
        }
        try await run("return to first lesson before minimum-window review","""
          tap('[data-onboard-lesson=connect]');unchanged();
          """)
        web.setFrameSize(NSSize(width:650,height:460))
        try await run("minimum native window keeps tour controls reachable","""
          step(500);
          const box=tour().getBoundingClientRect();
          eq(box.left>=-1&&box.right<=innerWidth+1,'Onboarding extends beyond minimum window');
          eq(tour().scrollWidth<=tour().clientWidth+1,'Onboarding overflows horizontally');
          for(const el of [...tour().querySelectorAll('[data-onboard-next],[data-onboard-close],[data-onboard-begin]')].filter(visible)){
            const rect=el.getBoundingClientRect();
            eq(visible(el)&&rect.top>=0&&rect.bottom<=innerHeight+1,'Tour control lies outside minimum window')
          }
          unchanged();
          """,allow:["onboardingSeen"])
        try await snapshot("onboarding-narrow")
        for key in ["meeting","handoff"] {
            try await run("minimum-window advanced primary stays in view: "+key,"""
              tap('[data-onboard-lesson=\(key)]');
              const primary=document.querySelector('#onboardingHome [data-onboard-practice]'),rect=primary.getBoundingClientRect();
              eq(rect.top>=0&&rect.bottom<=innerHeight&&primary.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),'Advanced primary action is not visible at minimum size');
              unchanged();
              """,allow:["onboardingSeen"])
            try await snapshot("onboarding-"+key+"-lesson-narrow")
        }
        try await run("minimum-window setup targets remain reachable","""
          StudioOnboarding.close();start('meeting');tap('[data-onboard-open]');tap('#panel [data-do=invites]');
          const target=StudioOnboarding.target,rect=target.getBoundingClientRect();
          eq(target.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),'Small window coach covers project setup');
          eq(rect.top>=0&&rect.bottom<=innerHeight,'Project setup is offscreen');
          StudioOnboarding.close();act('close');unchanged();
          """,allow:["onboardingSeen"])
        for key in ["shop","expand","meeting","delivery","handoff"] {
            try await run("prepare minimum-window practice: "+key,"""
              StudioOnboarding.close();StudioOnboarding.practice('\(key)');step(500);
              """,allow:["onboardingSeen"])
            try await run("practice target remains clickable in the minimum window: "+key,"""
              step(500);const target=StudioOnboarding.target;
              eq(visible(target),'Missing minimum-window practice target');
              const rect=target.getBoundingClientRect(),hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
              eq(target===hit||target.contains(hit),'Minimum-window practice target is obscured');
              eq(rect.top>=0&&rect.bottom<=innerHeight+1,'Practice target outside viewport');
              const spotlight=document.getElementById('onboardingSpotlight').getBoundingClientRect();
              eq(Math.abs(spotlight.top-(rect.top-5))<3&&Math.abs(spotlight.left-(rect.left-5))<3,'Spotlight no longer matches the current target after scrolling');
              unchanged();
              """,allow:["onboardingSeen"])
            try await snapshot("onboarding-practice-"+key)
        }
        try await run("minimum-window handoff chooses its recipient","""
          tap('#panel [data-do=handoffStart]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window handoff opens recipients after loading material","""
          step(500);tap('#fileTo');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window recipient selection reaches the editable form","""
          step(500);eq(/执行清单整理/.test(document.querySelector('#panel [data-do=pickRecipient][data-key=script]').textContent),'Recipient label differs from coach');tap('#panel [data-do=pickRecipient][data-key=script]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window handoff reviews material and reaches submit","""
          eq(tour().dataset.step==='handoff','Expected minimum-window handoff');
          tap('[data-onboard-advance]');tap('#fileText');
          tap('[data-onboard-advance]');
          eq(StudioOnboarding.target?.matches('[data-do=handoffPut]'),'Narrow handoff cannot reach submit');unchanged();
          """,allow:["onboardingSeen"])
        try await snapshot("onboarding-handoff-submit-narrow")
        try await run("minimum-window handoff submits only its sample","""
          tap('#panel [data-do=handoffPut]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window handoff reaches its receipt","""
          step(500);eq(sim.fileReceipts?.[0]?.state==='pending','Narrow handoff sample not delivered');
          window.expireReceiptHints();step(500);
          eq(visible(document.querySelector('#handoffSlip [data-do=filesRoom]')),'Receipt expired while user was reading');
          tap('#handoffSlip [data-do=filesRoom]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window handoff can claim the sample","""
          step(500);tap('#panel [data-do=handoffClaim]');unchanged();
          """,allow:["onboardingSeen"])
        try await run("minimum-window handoff has a reachable finish","""
          step(500);eq(sim.fileReceipts?.[0]?.state==='claimed','Narrow handoff sample not claimed');
          const finish=document.querySelector('[data-onboard-finish]'),rect=finish.getBoundingClientRect();
          eq(finish.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),'Finish action is covered at minimum size');unchanged();
          """,allow:["onboardingSeen"])
        try await snapshot("onboarding-handoff-complete-narrow")
        try await run("Escape leaves minimum-window practice safely","""
          press('Escape');eq(!sim&&StudioOnboarding.isOpen&&tour().dataset.mode==='home','Escape did not restore live mode and learning route');
          press('Escape');eq(!StudioOnboarding.isOpen,'Second Escape did not close learning route');unchanged();
          """,allow:["onboardingSeen"])
        web.setFrameSize(NSSize(width:1100,height:805))
        for key in ["shop","expand","meeting","delivery","handoff"] {
            try await run("prepare wide practice preview: "+key,"""
              StudioOnboarding.practice('\(key)');step(500);
              """,allow:["onboardingSeen"])
            try await run("wide practice preview: "+key,"""
              step(500);const button=StudioOnboarding.target,rect=button.getBoundingClientRect();
              eq(button.contains(document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2)),'Wide practice target is obscured');
              unchanged();
              """,allow:["onboardingSeen"])
            try await snapshot("onboarding-practice-"+key+"-wide")
        }
        try await load()
        try await run("connection starter visibly carries the next action","""
          feed({seen:[],credits:20,starterCredits:20});tap('[data-welcome=work]');StudioOnboarding.sync();step();
          const card=document.querySelector('[data-onboarding-start]');
          eq(visible(card)&&card.textContent.includes('已检测到 1 个工作应用'),'Connection card does not reflect actual connection state');
          eq(!card.querySelector('.startNotePrimary,h2,.startNoteKinds'),'Connection card competes with platform setup');
          eq(!card.textContent.includes('20 启动金币'),'Connection card repeats the full start note');
          eq(card.querySelectorAll('.startNoteActions button').length===2,'Connection card has too many next actions');
          const platforms=[...document.querySelectorAll('#panel [data-do=sourceDetail]')].filter(visible);
          eq(platforms.length>=4,'Connection card displaced the platform list');
          const first=platforms[0],box=first.getBoundingClientRect();
          eq(box.top>=0&&box.bottom<=innerHeight,'First platform is pushed outside the viewport');
          eq(first.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)),'Connection note covers the platform list');
          tap('#panel [data-do=sourceDetail]');eq(panel==='sourceDetail','Platform details are not reachable beside the connection note');
          act('sources');StudioOnboarding.sync();step();unchanged();
          """,allow:["onboardingSeen"],require:["storyAction"])
        try await snapshot("onboarding-connection-next")
        try await run("closing connections preserves a readable next step","""
          act('close');StudioOnboarding.sync();step();
          eq(visible(hint())&&!StudioOnboarding.isOpen,'Next step disappeared or became modal');
          eq(hint().textContent.includes('20 启动金币已到账'),'Saved starter grant is missing from the full start note');
          eq(hint().querySelectorAll('.startNotePrimary').length===1,'Full start note lacks one clear primary action');
          """)
        try await snapshot("onboarding-start-note")
        web.setFrameSize(NSSize(width:650,height:460))
        try await run("start note is operable at minimum window size","""
          step();const box=hint().getBoundingClientRect();
          eq(box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight,'Start note is outside minimum viewport');
          eq(hint().scrollWidth<=hint().clientWidth+1,'Start note overflows horizontally');
          tap('#onboardingHint [data-start-note=story]');StoryCampaign.sync();StudioOnboarding.sync();step();
          eq(StoryCampaign.isOpen()&&!visible(hint()),'Minimum-window story action failed');
          """)
        print("PASS contextual onboarding, isolated practice, live updates and persistence")
    }
    func diagnose(_ error:Error) async {
        print("FAILED",stage,(error as NSError).userInfo)
        print("bridge",office.messages.map{$0.name+" "+$0.value})
        print((try? await web.evaluateJavaScript("window.onboardingFixture?.report() || String(location.href)")) ?? "No document")
        try? await snapshot("onboarding-failure")
    }
}
@main struct OnboardingSmokeMain {
    @MainActor static func main() {
        let app=NSApplication.shared;app.setActivationPolicy(.prohibited)
        let check=OnboardingSmoke()
        Task { @MainActor in
            do {try await check.test();exit(0)}
            catch {await check.diagnose(error);exit(1)}
        }
        app.run()
    }
}
