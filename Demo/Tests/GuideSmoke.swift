import AppKit
import WebKit

// Standalone, offline integration check. Compile from the repository root:
// swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/GuideSmoke.swift -o .build/guide-smoke
// .build/guide-smoke
// This process never loads the native controller, provider records or a real ledger.
@MainActor final class GuideMockOffice:NSObject,WKScriptMessageHandler {
    struct Message {
        let name:String
        let value:String
    }
    var messages=[Message]()
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        let body=message.body as? [String:Any]
        messages.append(Message(name:body?["action"] as? String ?? "invalid",
                                value:body?["value"] as? String ?? ""))
    }
}

@MainActor final class GuideSmoke {
    let office=GuideMockOffice()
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
          window.addEventListener('error',e=>errors.push([e.message||'resource',e.filename||e.target?.src||e.target?.href,e.lineno]),true);
          window.addEventListener('unhandledrejection',e=>errors.push(['promise',String(e.reason)]));
          Object.defineProperty(document,'hidden',{get:()=>false});
          const frames=new Map();let frameID=0,time=0;
          Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
          window.requestAnimationFrame=fn=>{frames.set(++frameID,fn);return frameID};
          window.cancelAnimationFrame=id=>frames.delete(id);
          function step(ms=200){
            const count=Math.max(1,Math.ceil(ms/100));
            for(let i=0;i<count;i++){
              const batch=[...frames.values()];frames.clear();time+=ms/count;
              for(const fn of batch)fn(time)
            }
          }
          const eq=(value,why)=>{if(!value)throw Error(why)};
          const visible=el=>!!el&&!el.hidden&&!el.disabled&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
          const guide=()=>document.getElementById('studioGuide');
          function input(value){
            const el=document.getElementById('guideSearch');
            eq(visible(el),'Guide search missing');el.focus();el.value=value;
            el.dispatchEvent(new Event('input',{bubbles:true}));step();return el
          }
          function press(key,shiftKey=false){
            document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key,shiftKey,bubbles:true,cancelable:true}));step()
          }
          const topics=()=>window.StudioGuideContent.topics;
          function open(id='start'){
            window.StudioGuide.open(id);step();
            eq(visible(guide())&&window.StudioGuide.isOpen,'Guide did not open '+id)
          }
          function tap(element,scope=document){
            const el=typeof element==='string'?[...scope.querySelectorAll(element)].find(visible):element;
            eq(el&&visible(el),'Missing actionable '+element);
            el.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});step();
            const box=el.getBoundingClientRect(),hit=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
            eq(el===hit||el.contains(hit),'Control is covered or outside viewport: '+(el.outerHTML||element));
            el.click();step(400);return el
          }
          function cta(action){
            const article=topics().find(t=>t.go===action);
            eq(article,'No guide article for '+action);open(article.id);
            const el=guide().querySelector('[data-guide-go="'+action+'"]');
            eq(visible(el),'No visible CTA for '+action);return el
          }
          let baseline='';
          function feed(seen=false,state='working',credits=130){
            const at=Math.floor(Date.now()/1000)-20;
            const row={id:'offline-guide',parent:'',studio:'guide-test',source:'codex',turn:'two',
              state,start:at,at,step:'离线指南测试',log:[]};
            const model={project:'指南离线测试',names:{'guide-test':'测试工作室'},online:['codex'],
              rows:state==='empty'?[]:[row],issue:'',warning:'',pinned:false,
              prefs:{guideSeen:seen,onboarding:{version:1,seen:['welcome','tour','connect','delivery','shop','expand','meeting','rest']},cute:true,quick:true,phase:'night',weather:'clear'},
              book:{...blank(),story:{initialized:true,welcome:true},credits,badges:{'offline-guide':0},recent:['guide-test'],
                social:{rooms:[],prices:{cafe:30,roof:40,games:50,spa:60},bonds:[]}}};
            window.studioFeed(model);step();baseline=JSON.stringify(live)
          }
          function unchanged(){eq(JSON.stringify(live)===baseline,'Guide changed the live ledger or preferences')}
          const focusables=()=>[...guide().querySelectorAll('button,input,summary,a[href],select,textarea,[tabindex]')]
            .filter(el=>el.tabIndex>=0&&visible(el));
          window.guideFixture={eq,visible,guide,input,press,topics,open,cta,tap,feed,unchanged,focusables,step,
            check(){eq(!errors.length,'Web error '+JSON.stringify(errors))},
            report(){return JSON.stringify({errors,open:window.StudioGuide?.isOpen,
              guideHidden:guide()?.hidden,focus:document.activeElement?.outerHTML?.slice(0,500),
              search:document.getElementById('guideSearch')?.value,
              content:guide()?.textContent?.slice(0,1000),panel:typeof panel==='undefined'?'unloaded':panel})}
          }
        })()
        """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        web=WKWebView(frame:CGRect(x:0,y:0,width:1100,height:805),configuration:config)
    }
    func fail(_ message:String)->NSError {
        NSError(domain:"GuideSmoke",code:1,userInfo:[NSLocalizedDescriptionKey:message])
    }
    func pause(_ ms:Int=100) async throws {
        try await Task.sleep(nanoseconds:UInt64(ms)*1_000_000)
    }
    func load() async throws {
        web.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
        for _ in 0..<120 {
            try await pause()
            if (try? await web.evaluateJavaScript("!!window.StudioGuide && !!window.StudioGuideContent && typeof studioFeed==='function' && !!bridge")) as? Bool == true {
                _=try await web.callAsyncJavaScript("if(!await window.crewReady)throw Error('Artwork unavailable');guideFixture.check()",arguments:[:],contentWorld:.page)
                return
            }
        }
        throw fail("Guide scripts did not load")
    }
    func run(_ label:String,_ code:String,allow:[String]=[],require:[String]=[]) async throws {
        stage=label
        let index=office.messages.count
        _=try await web.evaluateJavaScript("""
        (()=>{
          const {eq,visible,guide,input,press,topics,open,cta,tap,feed,unchanged,focusables,step}=guideFixture;
          \(code)
          guideFixture.check()
        })()
        """)
        try await pause()
        _=try await web.evaluateJavaScript("guideFixture.check()")
        let got=Array(office.messages.dropFirst(index))
        guard got.allSatisfy({allow.contains($0.name)||require.contains($0.name)}),
              require.allSatisfy({name in got.filter{$0.name==name}.count==1}) else {
            throw fail("Unexpected bridge actions: \(got.map{$0.name+" "+$0.value}), allowed \(allow), required once \(require)")
        }
        print("PASS",label,got.map{$0.name})
    }
    func snapshot(_ name:String) async throws {
        let config=WKSnapshotConfiguration()
        config.snapshotWidth=NSNumber(value:web.bounds.width)
        let image=try await web.takeSnapshot(configuration:config)
        guard let tiff=image.tiffRepresentation,
              let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]) else {throw fail("Snapshot failed")}
        try png.write(to:root.appendingPathComponent(".build/"+name+".png"))
    }
    func test() async throws {
        try await load()
        try await run("help stays separate from first-run onboarding","""
          feed(true,'empty');
          eq(!StudioGuide.isOpen,'Help opened automatically');
          eq(!visible(document.getElementById('guideWelcome')),'Legacy help welcome still displayed');
          """)
        try await run("manual entry, Escape and focus restoration","""
          feed(true);
          document.querySelector('#duplexMenu > summary').click();step();
          const entry=document.querySelector('[data-do="guide"]');
          eq(visible(entry),'No help entry in More menu');entry.focus();entry.click();step();
          eq(visible(guide())&&guide().contains(document.activeElement),'Guide did not receive focus');
          eq(guide().querySelector('[role="dialog"]')||guide().getAttribute('role')==='dialog','Missing dialog semantics');
          press('Escape');
          eq(!StudioGuide.isOpen&&guide().hidden,'Escape did not close guide');
          eq(document.activeElement===(visible(entry)?entry:document.querySelector('#duplexMenu > summary')),'Focus did not return to a visible menu entry');unchanged();
          """,allow:["guideSeen"])
        try await run("keyboard stays in guide and search does not drive map","""
          open();
          const list=focusables();eq(list.length>3,'Insufficient guide controls');
          list.at(-1).focus();press('Tab');
          eq(document.activeElement===focusables()[0],'Tab escaped the dialog');
          focusables()[0].focus();press('Tab',true);
          eq(document.activeElement===focusables().at(-1),'Shift-Tab escaped the dialog');
          const before=panel;input('0');
          const originalAct=window.act,actions=[];
          window.act=(...args)=>{actions.push(args[0]);return originalAct(...args)};
          try{press('0')}finally{window.act=originalAct}
          eq(StudioGuide.isOpen&&document.getElementById('guideSearch').value==='0'&&panel===before&&!actions.includes('fit'),'Search triggered a global shortcut');
          input('');StudioGuide.close();unchanged();
          """)
        try await run("plain-language search, empty result and live refresh preserve draft","""
          open();input('没看到员工');
          const matches=[...guide().querySelectorAll('[data-guide-topic]')].filter(visible);
          eq(matches.length>0,'Plain-language query had no result');
          eq(matches.some(el=>/连接|员工|任务|排查|常见/.test(el.textContent)),'Query returned unrelated results');
          const query='zzzz没有这种功能0987654321';input(query);
          eq(/没有找到|未找到|没找到|换个|无匹配/.test(guide().textContent),'Missing helpful no-results state');
          const field=document.getElementById('guideSearch');field.setSelectionRange(3,3);
          feed(true,'working',147);
          eq(StudioGuide.isOpen&&document.getElementById('guideSearch')===field&&field.value===query,'Live update replaced search input');
          eq(document.activeElement===field&&field.selectionStart===3,'Live update lost search focus or caret');
          input('');open('start');unchanged();
          """)
        try await snapshot("user-guide")
        try await run("annotated screenshots are readable and can be enlarged","""
          open('rooms');
          const visual=guide().querySelector('details.guideVisualDetail');
          if(visual){eq(!visual.open,'Screenshot should wait until requested');tap(visual.querySelector('summary'))}
          const photo=guide().querySelector('[data-guide-image]');
          eq(visible(photo),'No screenshot in expansion help');
          const details=guide().querySelector('details.guideLongRead');
          eq(details&&!details.open,'Long instructions are not collapsed below screenshot');
          tap(photo);step();
          const viewer=document.getElementById('guideImageViewer');
          eq(viewer.open&&visible(viewer.querySelector('img')),'Screenshot did not enlarge');
          press('Escape');eq(!viewer.open&&StudioGuide.isOpen,'Escape did not return from screenshot to help');
          open('start');unchanged();
          """)
        for id in ["meeting","handoff"] {
            try await run("advanced guide explains when, steps and result: "+id,"""
              open('\(id)');
              const article=document.getElementById('guideArticle');
              eq(article.querySelector('.guideContext')&&article.querySelector('.guideOutcome'),'Advanced explanation lacks purpose or result');
              eq(article.querySelectorAll('.guideFlow li').length===3,'Advanced explanation is not a short three-step flow');
              eq(article.querySelectorAll('.guideModes section').length>=2,'Advanced explanation does not distinguish modes');
              eq(article.querySelector('[data-guide-practice="\(id)"]'),'Advanced explanation has no safe practice');
              unchanged();
              """)
            try await snapshot("user-guide-"+id)
        }
        try await run("all content has valid navigation and unique identifiers","""
          const ids=topics().map(t=>t.id);
          eq(ids.length>=12&&new Set(ids).size===ids.length,'Incomplete or duplicate guide topics');
          for(const topic of topics()){
            eq(topic.title&&topic.summary&&topic.steps?.length,'Incomplete guide article '+topic.id);
            for(const related of topic.related||[])eq(ids.includes(related),'Broken related article '+related);
            open(topic.id);
            eq(guide().textContent.includes(topic.title),'Article did not render '+topic.id)
          }
          unchanged();
          """)
        try await run("guide owns Escape above an existing photo preview","""
          StudioGuide.close();act('photoDemo');step(400);
          const photo=[...document.querySelectorAll('[data-do="viewPhoto"]')].find(visible);
          eq(photo,'Missing sample photo');photo.click();step();
          eq(visible(document.getElementById('printViewer')),'Photo preview did not open');
          open('collections');press('Escape');
          eq(!StudioGuide.isOpen,'Underlying photo preview consumed guide Escape');
          eq(visible(document.getElementById('printViewer')),'Guide Escape dismissed underlying photo');
          act('replay');step();unchanged();
          """)
        try await run("native menu can open guide above a conversation image dialog","""
          act('close');
          const surface=document.getElementById('panel');surface.hidden=false;
          surface.innerHTML='<div class="messages" style="height:300px"><button class="chatPicture" data-picture="guide-pixel"><span class="pictureFrame"></span><span class="pictureInfo"><span>离线测试图片</span><small></small></span></button></div>';
          const chat=surface.querySelector('.messages');
          chatPictures.mount(chat,{key:'guide-image',token:77,pictureToken:77,body:{}});
          const pixel=document.createElement('canvas');pixel.width=1;pixel.height=1;
          chatPictures.receive({token:77,id:'guide-pixel',src:pixel.toDataURL('image/png'),w:1,h:1});
          surface.querySelector('.chatPicture').click();step();
          eq(document.getElementById('pictureViewer')?.open,'Conversation image dialog did not open');
          open('start');
          eq(!document.getElementById('pictureViewer').open,'Native image dialog still blocks guide');
          eq(guide().contains(document.activeElement),'Native image dialog blocked guide focus');
          press('Escape');eq(!StudioGuide.isOpen,'Guide cannot close after image preview');
          chatPictures.clear();act('close');unchanged();
          """,allow:["conversationPicture"])
        let navigation=try await web.evaluateJavaScript("[...new Set(StudioGuideContent.topics.map(t=>t.go).filter(Boolean))].filter(a=>a!=='replay'&&!a.endsWith('Demo')&&a!=='duplexLife')") as? [String] ?? []
        guard !navigation.isEmpty else {throw fail("No guide navigation actions")}
        for action in navigation {
            try await run("guide opens "+action+" without submitting changes","""
              tap(cta('\(action)'));step(500);
              eq(!StudioGuide.isOpen&&guide().hidden,'Guide obscures destination');
              eq(!sim,'Ordinary guide action started replay');
              const expected={sources:'sources',crew:'crew',mail:'mail',studios:'studios',meetings:'conferenceList',
                invites:'invites',meetingModels:'meetingModels',usage:'usage',settings:'settings',shop:'shop',breakHub:'breakHub',freeOpen:'freeLayout'};
              const target=expected['\(action)'];
              eq(target||['social','cabinet','sky','lounge','story'].includes('\(action)'),'Untested destination \(action)');
              if(target)eq(panel===target,'Wrong target '+panel+' for \(action)');
              if('\(action)'==='story')eq(StoryCampaign.isOpen(),'Story did not open');
              if('\(action)'==='social')eq(SocialLife.open,'Social view did not open');
              if('\(action)'==='cabinet')eq(visible(document.getElementById('galleryDock')),'Cabinet did not open');
              if('\(action)'==='sky')eq(visible(document.querySelector('#panel .lifePanel[data-tab="weather"]')),'Weather did not open');
              if('\(action)'==='lounge')eq(loungeOpen&&visible(document.getElementById('loungeBar')),'Lounge did not open');
              unchanged();act('close');step();
              """,allow:["usage","cindyModels","geminiModels"])
        }
        let demos=try await web.evaluateJavaScript("[...new Set(StudioGuideContent.topics.map(t=>t.go).filter(Boolean))].filter(a=>a==='replay'||a.endsWith('Demo')||a==='duplexLife')") as? [String] ?? []
        guard !demos.isEmpty else {throw fail("No available isolated guide demonstration")}
        for action in demos {
          try await run("explicit \(action) is isolated and a real destination exits it","""
          open('start');eq(!sim,'Reading quick start launched a demo');
          tap(cta('\(action)'));step(300);
          eq(!!sim&&data()===sim&&!StudioGuide.isOpen,'Demo CTA did not start isolated replay');
          sim.book.credits=999;sim.book.lamps.push('demonstration-only');
          feed(true,'working',151);
          eq(sim.book.credits===999&&live.book.credits===151,'Live refresh mixed demo and real ledgers');
          tap(cta('sources'));step();
          eq(!sim&&data()===live&&panel==='sources','Real destination left user in replay');
          eq(live.book.credits===151&&!live.book.lamps.includes('demonstration-only'),'Demo edits leaked into live data');unchanged();
          """)
        }
        for (id,lesson) in [("delivery","delivery"),("shop","shop"),("rooms","expand"),("meeting","meeting"),("handoff","handoff")] {
            try await run("help starts focused safe practice: "+lesson,"""
              open('\(id)');tap('[data-guide-practice="\(lesson)"]');
              eq(!StudioGuide.isOpen&&StudioOnboarding.isPracticing&&!!sim,'Help practice did not open safe simulation');
              eq(document.getElementById('studioOnboarding').dataset.step==='\(lesson)','Help started wrong practice');
              unchanged();StudioOnboarding.close();step();eq(!sim,'Help practice did not restore live mode');unchanged();
              """,allow:["onboardingSeen"])
        }
        web.setFrameSize(NSSize(width:650,height:700))
        try await run("guide stays reachable through More at the minimum native window width","""
          StudioGuide.close();act('close');step(300);
          const more=document.querySelector('#duplexMenu');if(!more.open)more.querySelector('summary').click();step();
          const entry=document.getElementById('guideButton'),box=entry.getBoundingClientRect();
          eq(visible(entry)&&box.left>=0&&box.right<=innerWidth,'Guide entry clipped at 650px');
          eq(entry.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2)),'Guide entry is covered at 650px');
          const header=document.querySelector('header');
          eq(header.scrollWidth<=header.clientWidth+1,'Header overflows at 650px');
          entry.click();step();eq(StudioOnboarding.isOpen,'Permanent entry cannot open onboarding at 650px');
          StudioOnboarding.close();
          if(!more.open)more.querySelector('summary').click();step();
          const help=document.querySelector('[data-do="guide"]');eq(visible(help),'Help inaccessible at 650px');
          help.click();step();eq(StudioGuide.isOpen,'Help did not open at 650px');
          more.open=false;document.activeElement.blur();StudioGuide.close();step();
          eq(document.activeElement===more.querySelector('summary'),'Closing help focused a hidden guide button');unchanged();
          """)
        try await snapshot("user-guide-header")
        web.setFrameSize(NSSize(width:650,height:460))
        try await run("minimum window catalog selects advanced help and returns to learning","""
          open('start');tap('[data-guide-catalog]');
          eq(guide().dataset.catalog==='true','Minimum-window catalog did not open');
          tap('[data-guide-topic=handoff]',document.getElementById('guideNav'));
          eq(guide().dataset.catalog==='false','Catalog did not yield to selected article');
          eq(document.getElementById('guideArticle').textContent.includes(topics().find(t=>t.id==='handoff').title),'Wrong selected article');
          const primary=document.querySelector('#guideArticle .guidePrimary');
          eq(visible(primary),'Advanced action missing in minimum window');unchanged();
          """)
        try await snapshot("user-guide-handoff-narrow")
        try await run("help returns to learning without losing live work","""
          tap('[data-guide-tour]');eq(!StudioGuide.isOpen&&StudioOnboarding.isOpen,'Help did not return to learning');
          eq(document.getElementById('studioOnboarding').dataset.mode==='home','Help return bypassed learning home');
          StudioOnboarding.close();unchanged();
          """)
        web.setFrameSize(NSSize(width:560,height:700))
        try await run("guide remains usable at narrow window width","""
          open('start');step(300);
          const box=guide().getBoundingClientRect();
          eq(box.left>=-1&&box.right<=innerWidth+1,'Guide extends beyond window');
          eq(guide().scrollWidth<=guide().clientWidth+1,'Guide overflows horizontally');
          eq(visible(document.getElementById('guideSearch')),'Search inaccessible in narrow window');
          for(const node of guide().querySelectorAll('article,[role="document"]'))
            eq(node.scrollWidth<=node.clientWidth+1,'Article overflows horizontally');
          unchanged();
          """)
        try await snapshot("user-guide-narrow")
        try await load()
        try await run("help remains available without repeating onboarding","""
          feed(true,'empty');
          open('start');StudioGuide.close();
          eq(!visible(document.getElementById('guideWelcome')),'Legacy help welcome returned');
          eq(!window.StudioOnboarding?.isOpen,'Help started onboarding implicitly');
          unchanged();
          """,allow:["guideSeen"])
        print("PASS guide UI, search, native refresh, navigation, replay isolation and persistence")
    }
    func diagnose(_ error:Error) async {
        print("FAILED",stage,(error as NSError).userInfo)
        print("bridge",office.messages.map{$0.name+" "+$0.value})
        print((try? await web.evaluateJavaScript("window.guideFixture?.report() || String(location.href)")) ?? "No document")
        try? await snapshot("user-guide-failure")
    }
}

@main struct GuideSmokeMain {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let check=GuideSmoke()
        Task { @MainActor in
            do {try await check.test();exit(0)}
            catch {await check.diagnose(error);exit(1)}
        }
        app.run()
    }
}
