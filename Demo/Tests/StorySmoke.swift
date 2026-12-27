import AppKit
import WebKit

// Standalone offline integration check. It loads the real bundled Web UI and
// production StudioBook, but never App.swift, provider records or user defaults.
// swiftc -module-cache-path .build/Modules -parse-as-library Demo/Native/StudioBook.swift Demo/Tests/StorySmoke.swift -o .build/story-smoke
// .build/story-smoke
@MainActor final class StorySmoke:NSObject,WKScriptMessageHandler {
    typealias Object=[String:Any]
    let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
    let ledger=FileManager.default.temporaryDirectory.appendingPathComponent("studio-story-smoke-"+UUID().uuidString+".json")
    var web:WKWebView!
    var book=StudioBook(),receipt=Object(),revision=0
    var seen=Set<String>(),messages=[(String,String)](),errors=[String]()
    var stage="load",failNextStory=false,playMemory=""
    var state:Object {book.json["story"] as! Object}
    var entry:URL {root.appendingPathComponent("Demo/Web/index.html")}
    override init(){
        super.init()
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"office")
        config.userContentController.addUserScript(WKUserScript(source:#"""
        (()=>{
          const errors=[],speechCounts={wide:{bubble:0,subtitle:0},compact:{bubble:0,subtitle:0}},advanceFrames=new Map();
          window.addEventListener('error',e=>errors.push([e.message||'resource',e.filename||e.target?.src||e.target?.href,e.lineno]),true);
          window.addEventListener('unhandledrejection',e=>errors.push(['promise',String(e.reason)]));
          Object.defineProperty(document,'hidden',{get:()=>false});
          const frames=new Map();let frameID=0,time=0;
          Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
          window.requestAnimationFrame=fn=>{frames.set(++frameID,fn);return frameID};
          window.cancelAnimationFrame=id=>frames.delete(id);
          function step(ms=300){
            const count=Math.max(1,Math.ceil(ms/100));
            for(let i=0;i<count;i++){
              const batch=[...frames.values()];frames.clear();time+=ms/count;
              for(const fn of batch)fn(time)
            }
          }
          const eq=(ok,why)=>{if(!ok)throw Error(why)};
          const visible=el=>!!el&&!el.hidden&&!el.disabled&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
          const story=()=>document.getElementById('storyCampaign');
          function tap(selector,scope=document){
            const el=typeof selector==='string'?[...scope.querySelectorAll(selector)].find(visible):selector;
            eq(el&&visible(el),'Missing actionable '+selector);
            el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});step();
            const b=el.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
            eq(el===hit||el.contains(hit),'Control covered/outside viewport: '+el.outerHTML);
            el.focus({preventScroll:true});el.click();step();return el
          }
          const rawClick=(action,key)=>tap('[data-story="'+action+'"]'+(key===undefined?'':'[data-key="'+key+'"]'),story());
          function key(type,name='Enter',options={}){
            const {target=document.activeElement||document.body,...init}=options;
            const event=new KeyboardEvent(type,{key:name,bubbles:true,cancelable:true,...init});target.dispatchEvent(event);step();return event
          }
          function press(name='Enter',options={}){const event=key('keydown',name,options);key('keyup',name,options);return event}
          function focusStory(){document.body.tabIndex=-1;document.body.focus({preventScroll:true})}
          function readLines(){
            if(story().querySelector('.storyStageCanvas'))performanceSized();
            const lines=[story().querySelector('.storySubtitle p')?.textContent||''];
            for(let guard=0;story().querySelector('[data-story="lineNext"]')&&guard<12;guard++){
              rawClick('lineNext');performanceSized();
              eq(story().contains(document.activeElement),'Changing dialogue lost keyboard focus');
              lines.push(story().querySelector('.storySubtitle p')?.textContent||'')
            }
            eq(!story().querySelector('[data-story="lineNext"]'),'Dialogue did not finish');return lines.join(' ')
          }
          function click(action,key){
            if(!['lineNext','linePrev','settle','close','replay','live'].includes(action))readLines();
            if(action==='choose')rawClick('selectChoice',key);
            return rawClick(action,key)
          }
          function advanceSized(){
            const bars=story().querySelectorAll('.storyControlBar'),buttons=story().querySelectorAll('.storyAdvance');
            eq(bars.length===1&&buttons.length===1,'Story must have one fixed control bar and one advance action');
            const bar=bars[0],button=buttons[0],rect=button.getBoundingClientRect(),bb=bar.getBoundingClientRect();
            eq(bar.contains(button)&&rect.width>0&&rect.height>0,'Advance action is not in the control bar');
            eq(rect.left>=bb.left+bb.width/2&&rect.right<=bb.right+1,'Advance action is not on the right');
            const viewport=innerWidth+'x'+innerHeight,current={left:rect.left,top:rect.top,width:rect.width,height:rect.height,action:button.dataset.story,chapter:live.book.story.chapter,step:live.book.story.step};
            const before=advanceFrames.get(viewport);if(!before)advanceFrames.set(viewport,current);
            else for(const field of ['left','top','width','height'])eq(Math.abs(before[field]-current[field])<=2,'Advance button moved across dialogue/node/reward/error: '+field+' '+JSON.stringify({before,current}));
            return bb
          }
          function performanceSized(){
            sized();step();
            const canvas=story().querySelector('.storyStageCanvas'),subtitle=story().querySelector('.storySubtitle'),state=StoryStage.snapshot();
            eq(canvas&&state.active&&state.rendered,'Scene was not drawn');
            const cb=canvas.getBoundingClientRect(),sb=subtitle.getBoundingClientRect(),text=subtitle.querySelector('p'),tb=text.getBoundingClientRect();
            const mode=story().dataset.speech==='bubble'?'bubble':'subtitle';speechCounts[innerWidth<800?'compact':'wide'][mode]++;
            eq(cb.height>=80&&cb.width>=300,'Scene too small: '+JSON.stringify(cb.toJSON()));
            eq(tb.left>=sb.left-1&&tb.right<=sb.right+1&&tb.top>=sb.top-1&&tb.bottom<=sb.bottom+1,'Caption text is clipped');
            eq(text.scrollHeight<=text.clientHeight+1,'Caption text requires hidden scrolling');
            eq(parseFloat(getComputedStyle(text).fontSize)>=13,'Caption text is too small');
            const overlaps=(a,b)=>Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&Math.min(a.bottom,b.bottom)>Math.max(a.top,b.top)+1;
            if(story().dataset.speech==='bubble'){
              eq(sb.left>=cb.left-1&&sb.right<=cb.right+1&&sb.top>=cb.top-1&&sb.bottom<=cb.bottom+1,'Speech bubble outside stage');
              for(const h of Object.values(state.heads||{}))eq(!overlaps(sb,{left:cb.left+h.left,top:cb.top+h.top,right:cb.left+h.right,bottom:cb.top+h.bottom}),'Speech bubble covers a face');
              for(const el of story().querySelectorAll('.storySceneLabel,[data-story="settle"]'))eq(!overlaps(sb,el.getBoundingClientRect()),'Speech bubble covers a scene control');
            }else eq(sb.top>=cb.bottom-1,'Subtitle covers stage');
            const who=subtitle.querySelector('[data-speaker]')?.dataset.speaker;
            eq(who==='旁白'||state.cast.includes(who),'Speaking actor not on stage');
            eq(state.speaker===who,'Stage and caption speaker disagree');
            for(const actor of state.cast){
              const h=state.heads?.[actor];
              eq(h&&[h.left,h.top,h.right,h.bottom].every(Number.isFinite),'Cast member has no valid visible head: '+actor);
              eq(h.left>=-1&&h.top>=-1&&h.right<=cb.width+1&&h.bottom<=cb.height+1,'Cast face outside stage in '+story().dataset.speech+' mode: '+actor);
            }
            for(const p of Object.values(state.actors))eq(Number.isFinite(p.x)&&Number.isFinite(p.y),'Invalid actor position');
            for(const label of state.labels||[])eq(label.x-label.width/2>=0&&label.x+label.width/2<=cb.width+1&&label.y-12>=0&&label.y+12<=cb.height+1,'Name label outside scene');
            const footer=advanceSized();
            eq(footer.bottom<=innerHeight+1&&footer.top>=sb.bottom-1,'Caption overlaps the fixed controls');
            for(const control of story().querySelectorAll('.storyControlBar button,.storyContext button')){
              if(!visible(control))continue;
              const context=control.closest('.storyContext'),scroll=context?.scrollTop;
              if(context){
                const clip=context.getBoundingClientRect(),b=control.getBoundingClientRect();
                if(b.top<clip.top||b.bottom>clip.bottom){control.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});step()}
              }
              const b=control.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
              eq(b.top>=0&&b.bottom<=innerHeight+1&&b.left>=0&&b.right<=innerWidth+1,'Story action outside viewport');
              eq(hit===control||control.contains(hit),'Story action is covered');
              if(context){
                const clip=context.getBoundingClientRect();eq(b.top>=clip.top-1&&b.bottom<=clip.bottom+1,'Context action cannot be scrolled fully into view');
                context.scrollTop=scroll;step();advanceSized();
              }
            }
            for(const error of story().querySelectorAll('.storyContext .storyError')){
              const context=error.closest('.storyContext'),scroll=context.scrollTop;
              const initial=error.getBoundingClientRect(),initialClip=context.getBoundingClientRect();
              eq(initial.top>=initialClip.top-1&&initial.bottom<=initialClip.bottom+1,'Save error is initially hidden below the context scroll area');
              error.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});step();
              const b=error.getBoundingClientRect(),clip=context.getBoundingClientRect(),hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
              eq(b.top>=clip.top-1&&b.bottom<=clip.bottom+1&&(hit===error||error.contains(hit)),'Save error cannot be scrolled into view');
              context.scrollTop=scroll;step();advanceSized();
            }
          }
          function sized(){
            const el=story(),b=el.getBoundingClientRect();
            eq(visible(el),'Story card missing');
            eq(b.left>=-1&&b.top>=-1&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1,'Story outside viewport');
            eq(el.scrollWidth<=el.clientWidth+1,'Story overflows horizontally');
            const header=document.querySelector('header');eq(header.scrollWidth<=header.clientWidth+1,'Header overflows');
          }
          function navSized(){
            const header=document.querySelector('header'),area=header.getBoundingClientRect();
            eq(header.scrollWidth<=header.clientWidth+1,'Navigation horizontally overflows');
            const controls=['#storyButton','#wishButton','#lifeAudio','#skyButton','#connection','#duplexMenu>summary','#wallet'];
            const boxes=controls.map(selector=>{
              const el=document.querySelector(selector),b=el?.getBoundingClientRect();
              eq(visible(el),'Navigation control hidden: '+selector);
              eq(b.left>=0&&b.top>=0&&b.right<=innerWidth+1&&b.bottom<=area.bottom+1,'Navigation control outside header: '+selector);
              const hit=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);
              eq(hit===el||el.contains(hit),'Navigation control covered: '+selector);
              return {selector,...b.toJSON()}
            });
            for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
              const a=boxes[i],b=boxes[j];
              eq(Math.min(a.right,b.right)<=Math.max(a.left,b.left)+1||Math.min(a.bottom,b.bottom)<=Math.max(a.top,b.top)+1,'Navigation overlaps: '+a.selector+' / '+b.selector)
            }
          }
          window.storyFixture={eq,visible,story,tap,click,rawClick,key,press,focusStory,readLines,performanceSized,advanceSized,step,sized,navSized,speechCounts,
            check(){eq(!errors.length,'Web errors '+JSON.stringify(errors))},
            report(){return JSON.stringify({errors,panel:typeof panel==='undefined'?'unloaded':panel,
              story:window.StoryCampaign?.current,ui:story()?.textContent,after:window.AfterHours?.storyState(),
              speechCounts,advanceFrames:[...advanceFrames],focus:document.activeElement?.outerHTML,ready:typeof ready==='undefined'?false:ready})}
          }
        })()
        """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        web=WKWebView(frame:CGRect(x:0,y:0,width:1100,height:805),configuration:config)
    }
    func error(_ text:String)->NSError {NSError(domain:"StorySmoke",code:1,userInfo:[NSLocalizedDescriptionKey:text])}
    func json(_ object:Any)->String {String(decoding:try! JSONSerialization.data(withJSONObject:object,options:.sortedKeys),as:UTF8.self)}
    func pause(_ ms:Int=40) async throws {try await Task.sleep(nanoseconds:UInt64(ms)*1_000_000)}
    func commit(_ next:StudioBook) throws {
        try next.save(ledger)
        book=try StudioBook.load(ledger)
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage){
        guard let q=message.body as? Object,let action=q["action"] as? String else {errors.append("Invalid bridge message");return}
        let value=q["value"] as? String ?? ""
        messages.append((action,value))
        var next=book,publish=false
        do {
            switch action {
            case "storyAction":
                let result=next.storyAction(value),command=(try? JSONSerialization.jsonObject(with:Data(value.utf8))) as? Object ?? [:]
                var status=result.rawValue
                if result == .updated {
                    if failNextStory {failNextStory=false;status="saveFailed"}
                    else {try commit(next)}
                }
                revision+=1
                receipt=["revision":revision,"op":command["op"] as? String ?? "","chapter":command["chapter"] as? Int ?? 0,
                         "step":command["step"] as? Int ?? 0,"status":status,"message":status=="saveFailed" ? "测试保存失败，请再试一次" : ""]
                publish=true
            case "collectPhoto":
                let result=next.collectPhoto(value)
                guard result == .saved || result == .duplicate else {throw error("Production photo validation rejected: \(result)")}
                if result == .saved {try commit(next)}
                publish=true
            case "lifeChange":
                let result=next.lifeChange(value)
                guard result == .updated || result == .unchanged else {throw error("Production life validation rejected: \(result)")}
                if result == .updated {try commit(next)}
                publish=true
            case "furnish", "placeFreely":
                let result=action=="furnish" ? next.furnish(value) : next.placeFreely(value)
                guard result == .upgraded else {throw error("Production furniture validation rejected: \(result)")}
                try commit(next);publish=true
            case "bond":
                if next.bond(value) == .updated {try commit(next);publish=true}
            case "onboardingSeen":seen.insert(value);publish=true
            case "playMemory":playMemory=value
            case "ready", "guideSeen":break
            default:throw error("Unexpected bridge action \(action)")
            }
        }catch {errors.append(String(describing:error))}
        if publish {Task { @MainActor in do {try await self.publish()}catch {self.errors.append(String(describing:error))}}}
    }
    func publish() async throws {
        let payload:Object=["project":"故事离线测试","names":[:],"online":[],"rows":[],"issue":"","warning":"","pinned":false,
          "prefs":["guideSeen":true,"onboarding":["version":1,"seen":seen.sorted()],"cute":true,"quick":true,"phase":"day","weather":"clear","playMemory":playMemory],
          "book":book.json,"storyReceipt":receipt]
        _=try await web.callAsyncJavaScript("studioFeed(feed);storyFixture.step();storyFixture.check()",arguments:["feed":payload],contentWorld:.page)
    }
    func wait(_ expression:String) async throws {
        for _ in 0..<150 {
            if !errors.isEmpty {throw error(errors.joined(separator:"\n"))}
            if (try await web.evaluateJavaScript("(()=>{storyFixture.step();storyFixture.check();return !!(\(expression))})()")) as? Bool == true {return}
            try await pause()
        }
        throw error("Timed out: "+expression)
    }
    func load() async throws {
        web.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
        for _ in 0..<150 {
            try await pause()
            if (try? await web.evaluateJavaScript("!!window.StoryCampaign&&!!window.AfterHours&&!!window.StudioGuide&&typeof studioFeed==='function'&&!!bridge")) as? Bool == true {
                _=try await web.callAsyncJavaScript("if(!await crewReady)throw Error('Artwork unavailable');storyFixture.check()",arguments:[:],contentWorld:.page)
                return
            }
        }
        throw error("Web scripts did not load")
    }
    func run(_ label:String,_ code:String) async throws {
        stage=label
        _=try await web.evaluateJavaScript("(()=>{const {eq,visible,story,tap,click,rawClick,key,press,focusStory,readLines,performanceSized,advanceSized,step,sized,navSized}=storyFixture;\(code);storyFixture.check()})()")
        try await pause()
        if !errors.isEmpty {throw error(errors.joined(separator:"\n"))}
        _=try await web.evaluateJavaScript("storyFixture.check()")
        print("PASS",label)
    }
    func snapshot(_ name:String) async throws {
        let config=WKSnapshotConfiguration();config.snapshotWidth=NSNumber(value:web.bounds.width)
        let image=try await web.takeSnapshot(configuration:config)
        guard let tiff=image.tiffRepresentation,let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]) else {throw error("Snapshot failed")}
        try png.write(to:root.appendingPathComponent(".build/"+name+".png"))
    }
    func test() async throws {
        defer {try? FileManager.default.removeItem(at:ledger)}
        try await load()
        if CommandLine.arguments.contains("--all-stage") {
            let script=try String(contentsOf:root.appendingPathComponent("Demo/Tests/StoryVisibilityFixture.js"),encoding:.utf8)
            _=try await web.evaluateJavaScript(script)
            var failed=false
            for variant in ["default","left","right","rotated","edge"] {
                for width in [600,1000] {
                    let result=try await web.callAsyncJavaScript("return checkStoryVisibility(variant,width)",arguments:["variant":variant,"width":width],contentWorld:.page) as! Object
                    print(json(result));fflush(stdout)
                    if !(result["failures"] as! [Object]).isEmpty || !(result["animationFailures"] as! [Object]).isEmpty {failed=true}
                }
            }
            if failed {throw error("Story source canvas clips actors")}
            return
        }
        if CommandLine.arguments.contains("--extended-terrace") {
            try await run("extended terrace uses visible actors in the real renderer", """
              const ledger={decor:{positions:{garden:{bench:[-230,299],lamp1:[-223,211],p6:[-10,367],p4:[-9,181]}},
                layout:{garden:{2:1,3:1,4:1,6:2}},deck:['bench','scope','grill']},
                leisure:{garden:true,cat:true,scope:true,grill:true,style:'wisteria'},life:{owned:['orange'],roof:['orange']},social:{rooms:['roof']}};
              const saved=JSON.stringify(ledger);
              const canvas=document.createElement('canvas');canvas.style='width:1000px;height:540px';
              document.body.replaceChildren(canvas);
              for(const width of [600,1000]){
                canvas.style.width=width+'px';canvas.style.height=(width===600?190:540)+'px';
                const scene=StoryDirection.describe(5,0,{});
                StoryStage.mount(canvas,scene,ledger,{reduced:true});
                for(let i=0;i<scene.lines.length;i++){
                  StoryStage.cue(i,{instant:true});StoryStage.frame(i,true,true);
                  const state=StoryStage.snapshot();
                  eq(Object.keys(state.actors).length===2,'Real renderer lost actors');
                  for(const h of Object.values(state.sourceHeads))eq(h.left>=0&&h.top>=0&&h.right<=state.width&&h.bottom<=state.height,'Actor clipped before camera transform');
                }
              }
              eq(JSON.stringify(ledger)===saved,'Saved furniture changed');
            """)
            try await snapshot("story-extended-terrace")
            return
        }
        try await publish()
        try await wait("live.book.story.initialized && StudioOnboarding.isOpen")
        try await run("first launch has one welcome, zero starter coins, free music and no forced story", """
          eq(!StoryCampaign.isOpen(),'Story interrupted welcome');
          eq(live.book.life.owned.includes('lofi'),'Free background music missing');
          eq(live.book.credits===0&&live.book.story.starterCredits===0&&live.book.parcels.length===0,'Fresh start should keep zero credits');
          tap('[data-welcome="work"]');
        """)
        try await wait("live.book.story.welcome&&live.book.story.route==='work'&&!!document.querySelector('[data-onboarding-start]')")
        try await run("connection choice retains an honest next step without pretending to be connected","""
          eq(panel==='sources','Welcome did not open local connections');
          const note=document.querySelector('[data-onboarding-start]');
          eq(note&&note.textContent.includes('还没有检测到'),'Connection start note missing or claims a connection');
          eq(!live.prefs.onboarding.seen.includes('connect'),'Opening connections completed connection tutorial');
          tap('[data-start-note="work"]',note);
        """)
        try await wait("!document.querySelector('#onboardingHint').hidden&&panel===''")
        try await snapshot("story-connection-return")
        try await run("closing connections returns to one optional start note and starts story without work","""
          const note=document.getElementById('onboardingHint');
          eq(note.textContent.includes('基础庭院与音乐已经可用'),'Start note missing clean baseline info');
          eq(note.textContent.includes('故事 · 4 幕入门')&&note.textContent.includes('心愿与奇遇'),'Story and wishes/encounters are not explained in the start note');
          tap('[data-start-note="story"]',note);eq(StoryCampaign.isOpen(),'Story entry did not open');sized();
          eq(note.hidden,'Start note overlaps story');
          eq(!StudioOnboarding.isOpen,'Welcome repeated over story');
          eq(story().querySelectorAll('.storyChapter').length===1,'Future acts overwhelm first page');
        """)
        try await snapshot("story-first-open")
        try await run("story-exclusive cafe cannot be bought before Act 1 and routes directly to story","""
          const before=JSON.stringify(live.book);click('close');act('floorShop','cafe');step();
          const shop=document.querySelector('#panel .floorStore');
          eq(panel==='shop'&&shop&&!FloorShop.owns(live.book,'cafe'),'Cafe shop fixture is already unlocked');
          eq(shop.querySelector('.storyShopRoute')?.textContent.includes('不能直接购买'),'Story-locked room does not explain it cannot be purchased');
          eq(!shop.querySelector('[data-do="floorBuy"]'),'Story-locked room still shows a buy button');
          tap('[data-do="story"]',shop);
          eq(StoryCampaign.isOpen()&&panel==='','Story unlock route did not close the shop and open the story');
          eq(JSON.stringify(live.book)===before&&live.book.credits===0,'Opening the unlock route spent coins or granted the room');
        """)
        let choices=["cat","share","star","quiet"]
        for chapter in 1...4 {
            if chapter>1 {
                try await run("act \(chapter) is locked until its room or credit milestone is met","""
                  eq(story().textContent.includes('待解锁：'),'Next act should show its unlock condition');
                  eq(!story().querySelector('[data-story="begin"]'),'Locked act offered a begin button');
                  eq(!!story().querySelector('[data-story="shop"]'),'Locked act missing shop shortcut');
                """)
                var progressed=book
                if chapter==2 {
                    progressed.credits=60
                    guard progressed.buildRoom("cafe") == .built else {throw error("Could not buy cafe for Act 2 unlock")}
                }else if chapter==3 {
                    progressed.credits=90
                    guard progressed.buildRoom("roof") == .built else {throw error("Could not buy roof for Act 3 unlock")}
                }else if chapter==4 {
                    progressed.credits=150
                    guard progressed.buildRoom("games") == .built else {throw error("Could not buy games for Act 4 unlock")}
                }
                try commit(progressed);try await publish()
                try await wait("!!document.querySelector('#storyCampaign [data-story=\"begin\"][data-key=\"\(chapter)\"]')")
            }
            try await run("chapter \(chapter) begins from its unlocked page","click('begin','\(chapter)')")
            try await wait("live.book.story.chapter===\(chapter)&&live.book.story.step===0")
            if chapter==1 {
                web.setFrameSize(NSSize(width:650,height:460))
                try await run("minimum-window opening keeps every actor and line inside the stage","""
                  step();readLines();performanceSized();
                  while(!story().querySelector('[data-story="linePrev"]').disabled)rawClick('linePrev');
                  performanceSized();
                """)
                try await snapshot("story-opening-compact")
                web.setFrameSize(NSSize(width:1100,height:805))
            }
            try await run("chapter \(chapter) has a real scene before any saved advance","performanceSized();eq(!story().querySelector('[data-story=advance]'),'Node can advance before dialogue')")
            try await run("chapter \(chapter) before-grant opening can close and resume without opening a shop","""
              click('close');tap('#storyButton');
              eq(panel===''&&StoryCampaign.isOpen(),'Resuming the opening opened a locked-room shop');
              eq(live.book.story.step===0,'Resuming the opening changed progress');
              eq(document.activeElement?.dataset.story!=='close','Opening story focuses close instead of continuation');performanceSized();
            """)
            if chapter==1 {
                try await run("global Enter reads one line while modifiers, composition and editing remain untouched","""
                  const before=JSON.stringify(live.book),line=StoryStage.snapshot().line;
                  focusStory();
                  for(const options of [{repeat:true},{isComposing:true},{keyCode:229},{metaKey:true},{ctrlKey:true},{altKey:true}])press('Enter',options);
                  eq(StoryStage.snapshot().line===line,'Modified or composing Enter advanced dialogue');
                  for(const tag of ['input','textarea','select','div']){
                    const input=document.createElement(tag);if(tag==='div')input.contentEditable='true';story().append(input);input.focus();press();input.remove();
                    eq(StoryStage.snapshot().line===line,'Enter in editable '+tag+' advanced dialogue');
                  }
                  focusStory();key('keydown');const next=StoryStage.snapshot().line;eq(next===line+1,'Global Enter did not advance');
                  key('keydown','Enter',{repeat:true});key('keydown');eq(StoryStage.snapshot().line===next,'Held Enter skipped a line');key('keyup');
                  const back=story().querySelector('[data-story="linePrev"]');back.focus();
                  eq(!press().defaultPrevented,'Enter was stolen from the focused back control');eq(StoryStage.snapshot().line===next,'Focused back control advanced dialogue');
                  rawClick('linePrev');eq(StoryStage.snapshot().line===line,'Back control cannot rewind');
                  eq(JSON.stringify(live.book)===before,'Keyboard reading changed ledger');performanceSized();
                """)
            }
            if chapter==2 || chapter==3 {
                try await run("act \(chapter) begins alone and receives a visitor","""
                  eq(StoryStage.snapshot().cast.length===1,'Act was forced into a pair');
                  const before=JSON.stringify(live.book);step(30000);rawClick('settle');
                  eq(JSON.stringify(live.book)===before&&live.book.story.step===0,'Watching or skipping writes story');
                """)
                try await snapshot("story-solo-\(chapter)")
                try await run("act \(chapter) visitor joins on the spoken cue","rawClick('lineNext');performanceSized();eq(StoryStage.snapshot().cast.length===2,'Visitor did not join');rawClick('linePrev');eq(StoryStage.snapshot().cast.length===1,'Rewind did not restore solitude')")
            }
            if chapter==1 {
                let writes=messages.filter{$0.0=="storyAction"}.count
                try await run("Enter continues from the final line once and blocks a pending double press","""
                  readLines();focusStory();key('keydown');
                  eq(story().querySelector('.storyAdvance').disabled,'Saving leaves the advance action enabled');advanceSized();
                  key('keydown','Enter',{repeat:true});key('keyup');press();
                """)
                guard messages.filter({$0.0=="storyAction"}).count==writes+1 else {throw error("Enter sent duplicate story writes")}
            }else {try await run("chapter \(chapter) opening beat","click('advance')")}
            try await wait("live.book.story.step===1")
            try await run("chapter \(chapter) unchosen branch can close and resume without unlocking its reward","""
              const before=JSON.stringify(live.book);click('close');tap('#storyButton');
              eq(panel===''&&StoryCampaign.isOpen(),'Resuming choices opened a locked-room shop');
              eq(JSON.stringify(live.book)===before&&live.book.story.step===1,'Resuming choices mutated rewards');performanceSized();
            """)
            if chapter==1 {
                let writes=messages.filter{$0.0=="storyAction"}.count
                try await run("branch selection is deliberate and separate from the single confirmation action","""
                  readLines();performanceSized();const before=JSON.stringify(live.book);
                  eq(story().querySelectorAll('[data-story="selectChoice"]').length===2,'Missing branch cards');
                  eq(story().querySelector('.storyAdvance').disabled,'Unselected branch has an enabled default');
                  focusStory();press();eq(JSON.stringify(live.book)===before,'Enter selected a default branch');
                  rawClick('selectChoice','cafe');
                  const confirm=story().querySelector('.storyAdvance');
                  eq(confirm.dataset.story==='choose'&&confirm.dataset.key==='cafe'&&!confirm.disabled,'Selection did not prepare the right confirmation');
                  eq(story().querySelectorAll('[data-story="selectChoice"][aria-pressed="true"]').length===1&&story().querySelector('[data-story="selectChoice"][data-key="cafe"]').getAttribute('aria-pressed')==='true','Selected branch is not announced distinctly');
                  eq(JSON.stringify(live.book)===before,'Selecting a branch granted resources');performanceSized();
                """)
                guard messages.filter({$0.0=="storyAction"}).count==writes else {throw error("Unconfirmed branch selection wrote to ledger")}
                failNextStory=true
                try await run("Enter confirms the selected branch and save rejection retains the choice","focusStory();press()")
                try await wait("!!document.querySelector('#storyCampaign .storyError')")
                try await run("failed reward preserves the fixed action position and never appears acquired","eq(live.book.story.step===1&&!story().textContent.includes('已解锁：'),'Failed reward looked saved');performanceSized()")
                try await snapshot("story-choice-save-error")
            }
            try await run("act \(chapter) choice acquires its actual resources","click('choose','\(choices[chapter-1])')")
            try await wait("live.book.story.step===2")
            try await run("act \(chapter) reward acknowledgement","readLines();eq(story().textContent.includes('已解锁：'),'Saved reward not presented');performanceSized()")
            if chapter==1 {
                let before=json(book.json["decor"]!)
                try await run("optional editor returns to the same story without moving anything","""
                  click('decorate');eq(panel==='freeLayout'&&!StoryCampaign.isOpen(),'Editor did not replace card');
                  act('close');step();StoryCampaign.sync();eq(StoryCampaign.isOpen()&&live.book.story.step===2,'Editor close lost story');
                """)
                guard before==json(book.json["decor"]!) else {throw error("Opening editor changed layout")}
            }
            try await run("chapter \(chapter) invitation works with the current layout","click('invite')")
            try await wait("live.book.story.step===3")
            try await run("chapter \(chapter) has persistent, held life companions","""
              const a=AfterHours.storyState();eq(a.enrolled&&a.held,'Story actors missing or unheld');
              eq(a.paired||story().textContent.includes('便笺'),'Neither placed actors nor honest busy-scene fallback');
            """)
            try await run("chapter \(chapter) activity speech fits the wide stage","rawClick('settle');performanceSized()")
            try await snapshot("story-chapter-\(chapter)-activity")
            if chapter==1 {
                try await run("explicit close releases story hold and resume restores the scene","""
                  click('close');eq(!AfterHours.storyState().held,'Closed story held the pair');
                  tap('#storyButton');eq(AfterHours.storyState().paired&&AfterHours.storyState().held,'Resume did not restore pair');
                """)
                try await snapshot("story-first-scene")
            }
            if chapter==2 {
                try await run("paper plane performs without advancing the ledger","""
                  click('plane');eq(story().textContent.includes('纸飞机起飞了'),'Paper plane did not perform');
                  eq(live.book.story.step===3,'Plane advanced act');eq(StoryStage.snapshot().moment?.kind==='plane','Plane missing from the visible stage');
                """)
            }
            if chapter==3 {
                let decor=book.json["decor"] as! Object,layout=decor["layout"] as! [String:[String:Int]],slot=layout["garden"]!["6"]!
                var stored=book
                guard stored.furnish(json(["room":"garden","item":6,"from":slot,"to":0,"occupant":0,"price":0])) == .upgraded else {throw error("Could not stow recipe")}
                try commit(stored);try await publish()
                try await run("stored recipe blocks discovery without pretending the action happened","""
                  click('experience');eq(live.book.story.step===3&&story().textContent.includes('摆回庭院'),'Stored recipe advanced');
                """)
                var restored=book
                guard restored.furnish(json(["room":"garden","item":6,"from":0,"to":slot,"occupant":0,"price":0])) == .upgraded else {throw error("Could not restore recipe")}
                try commit(restored);try await publish()
                try await run("existing encounter is presented with its real scene and explicit action","""
                  eq(!story().querySelector('.storyError'),'Restored recipe still shows its stale placement error');
                  rawClick('linePrev');eq(StoryStage.snapshot().cast.length===0,'Object detail still has a mandatory pair');
                  performanceSized();
                """)
                try await snapshot("story-object-detail")
                try await run("encounter dialogue returns to a resident and exposes its real action","""
                  const lines=readLines();
                  const tale=Pastimes.storyEncounter('garden');eq(tale&&tale.title==='风写的那一页','Real encounter unavailable');
                  eq(lines.includes(tale.start),'Actual encounter beginning was not shown');
                  eq(story().querySelector('.storyStageCanvas')&&StoryStage.snapshot().rendered,'Encounter scene missing');
                  eq(story().querySelector('[data-story="experience"]').textContent.includes(tale.play),'Encounter action changed');
                """)
                try await snapshot("story-encounter")
            }
            if chapter==4 {
                try await run("final photo uses the real capture and native validator","""
                  readLines();eq(story().querySelector('.storyAdvance').dataset.story==='photo','Unsaved photo does not offer the real capture as its next action');
                  eq(!story().querySelector('[data-story="advance"]:not(:disabled)'),'Unsaved photo could complete');click('photo');
                """)
                try await wait("live.book.polaroids.some(p=>p.manual===true&&p.room==='spa')&&!!document.querySelector('#storyCampaign .storyPhoto')")
                try await snapshot("story-photo")
                try await run("actual saved photo unlocks the final beat","click('advance')")
            }else {
                try await run("act \(chapter) shared experience","click('experience')")
            }
            try await wait("live.book.story.step===4")
            if chapter==3 {
                try await run("existing encounter ending is read and displayed","""
                  const lines=readLines(),tale=Pastimes.storyEncounter('garden');eq(lines.includes(tale.end),'Actual encounter ending missing');
                  eq(story().textContent.includes(tale.gift),'Encounter keepsake absent');
                """)
                let parts=playMemory.split(separator:".",omittingEmptySubsequences:false)
                guard parts.count==4,let mask=Int(parts[3]),mask&1==1 else {throw error("Encounter was not saved as read")}
            }
            try await run("act \(chapter) closes only after saved completion","click('complete')")
            try await wait("live.book.story.completed===\(chapter)&&live.book.story.chapter===0")
            try await run("act \(chapter) completed without work or credit gates","""
              eq(story().textContent.includes('第 \(chapter) 幕完成'),'No saved ending');
              eq(live.book.credits===0&&live.book.story.starterCredits===0&&live.book.parcels.length===0,'Story fabricated work or money');
              eq(!AfterHours.storyState().held,'Completed act still held the pair');
              advanceSized();
            """)
            if chapter<4 {try await run("next act is available immediately","click('index')")}
        }
        try await snapshot("story-ending")
        try await run("all five floors are unlocked after completing the gated progression and 4 acts","""
          for(const room of ['garden','cat','cafe','roof','games','spa'])eq(FloorShop.owns(live.book,room),'Missing room '+room);
          eq(live.book.life.owned.includes('lofi'),'Missing base music');
          eq(live.book.leisure.scope&&live.book.leisure.grill,'Missing story activities');
          eq(live.book.polaroids.some(p=>p.manual===true&&p.room==='spa'),'Confirmed ending photo missing');
          eq(storyFixture.speechCounts.wide.bubble>0,'Wide scenes never presented overhead dialogue');
          eq(storyFixture.speechCounts.wide.subtitle>0,'Narration and longer text never used subtitles');
        """)
        let before=json(book.json),mutationCount=messages.filter{["storyAction","lifeChange","collectPhoto","furnish","placeFreely","bond"].contains($0.0)}.count
        try await run("guide, learning home and story navigate without overlapping panels","""
          StoryCampaign.close();StudioGuide.open('start');step();eq(StudioGuide.isOpen,'Guide missing');
          const topic=StudioGuideContent.topics.find(t=>t.go==='story');eq(topic,'Story help absent');
          StudioGuide.open(topic.id);step();tap('[data-guide-go="story"]');
          eq(StoryCampaign.isOpen()&&!StudioGuide.isOpen,'Guide/story overlap');
          StoryCampaign.close();act('onboarding');step();eq(StudioOnboarding.isOpen,'Learning home missing');
          tap('[data-onboard-story]');eq(StoryCampaign.isOpen()&&!StudioOnboarding.isOpen,'Learning/story overlap');
          click('replay','1');for(let i=0;i<4;i++)click('replayNext');click('index');
        """)
        try await run("all four replay acts preserve rewards, weather, invitations and memories","""
          const ambient=JSON.stringify(live.book.life),memory=live.prefs.playMemory;
          for(let chapter=1;chapter<=4;chapter++){
            click('replay',String(chapter));
            for(let beat=0;beat<=4;beat++){
              readLines();performanceSized();
              eq(!story().querySelector('[data-story="photo"],[data-story="experience"],[data-story="invite"]'),'Replay exposes a live mutation control');
              focusStory();press();
            }
          }
          eq(JSON.stringify(live.book.life)===ambient&&live.prefs.playMemory===memory,'Replay changed atmosphere or real encounter');
        """)
        guard before==json(book.json),mutationCount==messages.filter({["storyAction","lifeChange","collectPhoto","furnish","placeFreely","bond"].contains($0.0)}).count else {throw error("Read-only guide/replay changed ledger")}
        try await run("wide navigation exposes nonoverlapping progress, ambience, connection and utility groups", "StoryCampaign.close();act('close');step();navSized()")
        try await snapshot("navigation-wide")
        web.setFrameSize(NSSize(width:650,height:460))
        try await run("compact navigation keeps every control reachable and story/wishes routes separate", """
          step();navSized();tap('#storyButton');eq(StoryCampaign.isOpen(),'Header main story unavailable');click('close');
          tap('#wishButton');eq(panel==='pastimes'&&document.querySelector('#panel').textContent.includes('奇遇'),'Header wishes/encounters unavailable');act('close');step();
          tap('#lifeAudio');eq(!!document.querySelector('.lifePanel'),'Header music unavailable');act('close');step();
          tap('#skyButton');eq(!!document.querySelector('.lifePanel'),'Header ambience unavailable');act('close');step();
          tap('#connection');eq(panel==='sources','Header connection unavailable');act('close');step();navSized();
        """)
        try await snapshot("navigation-compact")
        try await run("grouped more menu stays in viewport with demos collapsed", """
          tap('#duplexMenu>summary');
          const menu=document.querySelector('#zones'),b=menu.getBoundingClientRect();
          eq(visible(menu)&&b.left>=0&&b.top>=0&&b.right<=innerWidth+1&&b.bottom<=innerHeight+1,'More menu outside viewport');
          eq(!document.querySelector('#demoMenu').open,'Demos are not initially collapsed');
          eq(menu.querySelectorAll('.menuSection').length===3,'Utility groups are missing');
        """)
        try await snapshot("navigation-menu")
        try await run("usage guide is reachable from the compact more menu", """
          tap('#guideButton');eq(StudioOnboarding.isOpen,'Usage guide is not reachable');
          StudioOnboarding.close();step();navSized();tap('#storyButton');
        """)
        try await run("story fits the minimum native window and controls remain reachable","sized();click('replay','4');performanceSized();click('replayNext');performanceSized()")
        try await snapshot("story-minimum-window")
        try await run("every act and every line remain legible at the minimum native window","""
          click('close');tap('#storyButton');
          for(let chapter=1;chapter<=4;chapter++){
            click('replay',String(chapter));
            for(let beat=0;beat<=4;beat++){
              readLines();performanceSized();
              click(beat===4?'index':'replayNext');
            }
          }
          eq(storyFixture.speechCounts.compact.subtitle>0,'Compact scenes did not use the readable fallback');
        """)
        try await run("compact scene can close without changing saved progress","click('close');tap('#storyButton');sized()")
        // Legacy case is made solely from a separate temporary production ledger.
        var old=StudioBook();old.credits=350
        guard old.storyAction(json(["op":"begin","chapter":1])) == .updated,
              old.storyAction(json(["op":"advance","chapter":1,"step":0])) == .updated,
              old.storyAction(json(["op":"advance","chapter":1,"step":1,"choice":"cat"])) == .updated,
              old.renameCat("老朋友") == .updated,
              old.lifeChange(json(["op":"buy","id":"rain","price":30])) == .updated,
              old.lifeChange(json(["op":"weather","id":"rain"])) == .updated else {throw error("Could not prepare legacy fixture")}
        // Clear story so we simulate a legacy save that already owns cat/rain before starting the 4-act campaign.
        let balance=old.credits
        try old.save(ledger)
        var raw=try JSONSerialization.jsonObject(with:Data(contentsOf:ledger)) as! Object
        raw.removeValue(forKey:"story")
        try JSONSerialization.data(withJSONObject:raw).write(to:ledger)
        book=try StudioBook.load(ledger)
        seen=["welcome"];receipt=[:];revision=0;playMemory=""
        web.setFrameSize(NSSize(width:1100,height:805))
        try await load();try await publish();try await wait("live.book.story.initialized")
        try await run("existing save keeps purchases, names and weather without repeated welcome","""
          eq(!StudioOnboarding.isOpen&&!StoryCampaign.isOpen(),'Legacy save got intrusive welcome');
          eq(live.book.credits===\(balance)&&live.book.leisure.catName==='老朋友','Legacy assets changed');
          eq(live.book.life.weather==='rain'&&live.book.life.owned.includes('lofi'),'Legacy ambience/bootstrap wrong');
          tap('#storyButton');click('begin','1');
        """)
        try await wait("live.book.story.chapter===1")
        try await run("legacy save starts story without losing existing play","eq(live.book.leisure.cat&&live.book.credits===\(balance),'Legacy story changed existing resources')")
        try await run("legacy first act still offers the cafe branch","click('advance')")
        try await wait("live.book.story.step===1")
        web.setFrameSize(NSSize(width:650,height:460))
        try await run("compact first act keeps the scene, two choices and keyboard focus accessible","""
          step();readLines();performanceSized();
          const options=[...story().querySelectorAll('[data-story="selectChoice"]')].map(b=>b.dataset.key);
          eq(options.length===2,'Choice lost');eq(story().querySelector('.storyAdvance').disabled,'Compact branch silently selected a default');
          focusStory();press();eq(story().querySelector('.storyAdvance').disabled,'Compact Enter chose a default');
          rawClick('selectChoice',options[0]);story().querySelector('[data-story="selectChoice"][data-key="'+options[0]+'"]').focus();press('ArrowRight');
          eq(story().querySelector('.storyAdvance').dataset.key===options[1],'Right arrow did not choose the next branch');
          story().querySelector('[data-story="selectChoice"][data-key="'+options[1]+'"]').focus();press('ArrowLeft');eq(story().querySelector('.storyAdvance').dataset.key===options[0],'Left arrow did not choose the previous branch');
          rawClick('linePrev');
          eq(StoryStage.snapshot().line===0,'Keyboard previous line failed');
          story().focus();press('ArrowRight');
          eq(StoryStage.snapshot().line===1,'Keyboard next line failed');performanceSized();
        """)
        try await snapshot("story-first-choice-compact")
        failNextStory=true
        try await run("compact branch confirms from the same action position even when saving fails","click('choose','cafe')")
        try await wait("!!document.querySelector('#storyCampaign .storyError')")
        try await run("compact error retains readable scene, chosen branch and fixed continuation","performanceSized();eq(story().querySelector('.storyAdvance').dataset.key==='cafe','Failed save lost selection')")
        try await snapshot("story-choice-error-compact")
        try await run("compact Enter retries only the explicitly selected cafe branch","focusStory();press()")
        try await wait("live.book.story.step===2")
        try await run("compact reward preserves the same advance position","readLines();performanceSized();eq(story().textContent.includes('已解锁：'),'Compact reward not acknowledged')")
        web.setFrameSize(NSSize(width:1100,height:805))
        try await run("cafe invitation completes the alternate first date","click('invite')")
        try await wait("live.book.story.step===3")
        try await run("cafe date is visibly staged in the actual owned cafe","""
          rawClick('settle');performanceSized();
          eq(StoryStage.snapshot().room==='cafe'&&StoryStage.snapshot().cast.length===2,'Wrong cafe staging');
          eq(AfterHours.storyState().room==='cafe'&&AfterHours.storyState().paired,'No actual cafe invitation');
        """)
        try await snapshot("story-first-cafe")
        let alternate=["cafe","save","city","laugh"]
        for chapter in 1...4 {
            if chapter>1 {
                try await run("alternate act \(chapter) begins without a timer or purchase", "click('index');click('begin','\(chapter)')")
                try await wait("live.book.story.chapter===\(chapter)&&live.book.story.step===0")
                try await run("alternate act \(chapter) reaches its choice", "click('advance')")
                try await wait("live.book.story.step===1")
                try await run("alternate act \(chapter) saves its other choice", "click('choose','\(alternate[chapter-1])')")
                try await wait("live.book.story.step===2")
                try await run("alternate act \(chapter) reaches its real activity", "click('invite')")
                try await wait("live.book.story.step===3")
            }
            if chapter==4 {
                try await run("alternate ending captures a real photo", "click('photo')")
                try await wait("live.book.polaroids.some(p=>p.manual===true&&p.room==='spa')&&!!document.querySelector('#storyCampaign .storyPhoto')")
                try await run("alternate ending accepts the saved photo", "click('advance')")
            }else {try await run("alternate act \(chapter) shared experience", "click('experience')")}
            try await wait("live.book.story.step===4")
            try await run("alternate act \(chapter) records its ending", "click('complete')")
            try await wait("live.book.story.completed===\(chapter)&&live.book.story.chapter===0")
            guard book.credits==balance,book.weather=="rain",(book.json["leisure"] as? Object)?["catName"] as? String=="老朋友" else {throw error("Alternate story changed existing coins, weather or cat name")}
        }
        print("PASS isolated production UI + production ledger, all four acts and every choice, story-locked shop checks, all wide/compact dialogue, fixed controls, actual photo, retry, editor return, connection continuation, guide routes and legacy save")
    }
    func diagnose(_ failure:Error) async {
        print("FAILED",stage,(failure as NSError).userInfo)
        print("bridge",messages.map{$0.0+" "+$0.1})
        print((try? await web.evaluateJavaScript("window.storyFixture?.report()||String(location.href)")) ?? "No document")
        try? await snapshot("story-failure")
    }
}
@main struct StorySmokeMain {
    @MainActor static func main(){
        let app=NSApplication.shared;app.setActivationPolicy(.prohibited)
        let check=StorySmoke()
        Task { @MainActor in
            do {try await check.test();exit(0)}catch {await check.diagnose(error);exit(1)}
        }
        app.run()
    }
}
