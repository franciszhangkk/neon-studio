import AppKit
import WebKit

// Rebuild the guide's annotated screenshots from the real renderer, with mock
// data only. No native controller, real providers, ledger or network is loaded.
// swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/CaptureGuide.swift -o .build/capture-guide
// .build/capture-guide
@MainActor final class CaptureOffice:NSObject,WKScriptMessageHandler {
    var actions=[String]()
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        actions.append((message.body as? [String:Any])?["action"] as? String ?? "invalid")
    }
}

@MainActor final class CaptureGuide {
    let office=CaptureOffice()
    let web:WKWebView
    let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
    init() {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(office,name:"office")
        config.userContentController.addUserScript(WKUserScript(source:#"""
        (()=>{
          const errors=[];
          window.addEventListener('error',e=>errors.push(e.message||e.target?.src||'resource'),true);
          window.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
          Object.defineProperty(document,'hidden',{get:()=>false});
          const frames=new Map();let id=0,time=0;
          Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
          window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};
          window.cancelAnimationFrame=id=>frames.delete(id);
          window.captureStep=(ms=200)=>{
            const count=Math.max(1,Math.ceil(ms/80));
            for(let i=0;i<count;i++){
              const batch=[...frames.values()];frames.clear();time+=ms/count;
              for(const fn of batch)fn(time)
            }
          };
          window.captureErrors=errors;
        })()
        """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        web=WKWebView(frame:NSRect(x:0,y:0,width:1000,height:650),configuration:config)
    }
    func js(_ code:String) async throws {
        _=try await web.evaluateJavaScript(code)
    }
    func pause() async throws {try await Task.sleep(nanoseconds:150_000_000)}
    func load() async throws {
        let url=root.appendingPathComponent("Demo/Web/index.html")
        web.loadFileURL(url,allowingReadAccessTo:url.deletingLastPathComponent())
        for _ in 0..<100 {
            try await pause()
            if (try? await web.evaluateJavaScript("typeof studioFeed==='function' && !!window.Duplex")) as? Bool == true {
                _=try await web.callAsyncJavaScript("await window.crewReady",arguments:[:],contentWorld:.page)
                break
            }
        }
        try await js(#"""
        (()=>{
          const css=document.createElement('style');css.textContent=`
            #studioGuide,#guideWelcome,#studioOnboarding,#onboardingHint,#onboardingSpotlight,#onboardingWelcome,#onboardingTour,#onboardingCoach,#tutorial,#toast{display:none!important}
            #panel:not(.floorPanel){width:470px!important;max-width:48vw!important;right:14px;left:auto;top:12px;bottom:12px}
            #panel:not(.floorPanel) .messages{max-height:190px}
            #panel .chatNote{font-size:12px}
            .captureBadge{position:fixed;z-index:7000;left:23px;top:71px;background:#132a37ed;border:1px solid #547c8c;color:#afd2db;padding:6px 11px;border-radius:7px;font:12px -apple-system,'PingFang SC',sans-serif;letter-spacing:.7px}
            .captureCopy{position:fixed;z-index:7000;left:23px;top:112px;width:385px;padding:21px 22px;border-radius:14px;border:1px solid #689d9366;background:linear-gradient(130deg,#122c2ff5,#102031f5);box-shadow:0 8px 30px #0005}
            .captureCopy h2{font:650 25px/1.4 -apple-system,'PingFang SC',sans-serif;color:#e9fff6;margin:0 0 13px}
            .captureCopy p{font:14px/1.8 -apple-system,'PingFang SC',sans-serif;color:#b4cfd0;margin:0}
            .captureCopy ol{list-style:none;margin:19px 0 0;padding:0;display:grid;gap:12px}
            .captureCopy li{display:flex;gap:10px;align-items:flex-start;color:#d4ebe6;font:13px/1.7 -apple-system,'PingFang SC',sans-serif}
            .captureCopy li b{display:grid;place-items:center;flex:none;width:22px;height:22px;border-radius:50%;background:#99efd3;color:#123b31;font:700 12px/1 ui-monospace,monospace}
            .captureRing{position:fixed;z-index:7010;border:3px solid #9aefd5;border-radius:10px;box-shadow:0 0 0 2px #10382c99,0 0 18px #54e3c24d;pointer-events:none}
            .captureRing b{position:absolute;left:-11px;top:-13px;display:grid;place-items:center;width:24px;height:24px;border-radius:50%;border:2px solid #0c2829;background:#a0f2d6;color:#10372c;font:700 13px ui-monospace,monospace;box-shadow:0 2px 6px #0006}
            .captureFooter{position:fixed;z-index:7000;left:23px;bottom:82px;max-width:385px;padding:10px 13px;background:#142738e8;color:#ffd88d;border-left:2px solid #ffd68a;border-radius:0 7px 7px 0;font:12px/1.7 -apple-system,'PingFang SC',sans-serif}
            .captureStore .captureBadge{top:16px}
            .captureStore .captureCopy{left:28px;top:215px;bottom:auto;width:310px}
            .captureStore .captureCopy h2{font-size:19px;margin-bottom:5px}
            .captureStore .captureCopy p{font-size:12px}
            .captureStore .captureCopy ol{margin-top:10px;gap:7px}
            .captureStore .captureCopy li{font-size:12px}
            .captureRest .captureCopy{width:340px;top:112px}
            .captureRest .captureCopy p{font-size:13px}
          `;document.head.append(css);
          const at=Math.floor(Date.now()/1000)-60;
          studioFeed({project:'截图演示',names:{play:'像素城计划'},online:['codex'],rows:[],issue:'',warning:'',pinned:false,
            prefs:{guideSeen:true,onboarding:{version:1,seen:['welcome','connect','delivery','shop','expand','meeting','rest','tour']},cute:true,quick:true,phase:'night',weather:'clear'},
            discussionStatus:{codex:true,gemini:false,cindy:false,deepseek:false,cindyInitiator:false,cindyDispatch:false,collaboration:{projects:[],suggested:[],busy:false}},
            book:{...blank(),credits:20,recent:['play'],themes:{play:0},social:{rooms:[],prices:{cafe:30,roof:40,games:50,spa:60},bonds:[]}}});
          window.captureClear=()=>{
            clearTimeout(replayTimer);
            document.querySelectorAll('.captureBadge,.captureCopy,.captureRing,.captureFooter').forEach(e=>e.remove());
            document.body.classList.remove('captureStore','captureRest');
            if(sim)act('replay');act('close');act('duplexView','work');
          };
          window.captureMark=(selector,n)=>{
            const el=[...document.querySelectorAll(selector)].find(e=>e.getClientRects().length&&!e.hidden);
            if(!el)throw Error('Missing screenshot target '+selector);
            const r=el.getBoundingClientRect();
            if(r.top<0||r.bottom>innerHeight||r.right>innerWidth)throw Error('Offscreen target '+selector+' '+JSON.stringify(r.toJSON()));
            for(let parent=el.parentElement;parent&&parent!==document.body;parent=parent.parentElement){
              if(['auto','hidden','scroll','clip'].includes(getComputedStyle(parent).overflowY)){
                const clip=parent.getBoundingClientRect();
                if(r.top<clip.top-1||r.bottom>clip.bottom+1)throw Error('Clipped screenshot target '+selector)
              }
            }
            const ring=document.createElement('div');ring.className='captureRing';
            ring.style.cssText=`left:${r.left-3}px;top:${r.top-3}px;width:${r.width+6}px;height:${r.height+6}px`;
            ring.innerHTML='<b>'+n+'</b>';document.body.append(ring)
          };
          window.captureCaption=(title,text,steps,note='')=>{
            const badge=document.createElement('div');badge.className='captureBadge';badge.textContent='示范画面 · 模拟数据';document.body.append(badge);
            const card=document.createElement('section');card.className='captureCopy';
            card.innerHTML='<h2>'+title+'</h2><p>'+text+'</p><ol>'+steps.map((t,i)=>'<li><b>'+(i+1)+'</b><span>'+t+'</span></li>').join('')+'</ol>';document.body.append(card);
            if(note){const f=document.createElement('div');f.className='captureFooter';f.textContent=note;document.body.append(f)}
          };
          captureStep(900);
        })()
        """#)
    }
    func capture(_ name:String,setup:String,caption:String) async throws {
        try await js("captureClear();"+setup+";clearTimeout(replayTimer);captureStep(20000);")
        try await pause()
        try await js(caption)
        try await pause()
        let errors=try await web.evaluateJavaScript("captureErrors")
        guard (errors as? [String])?.isEmpty == true else {throw NSError(domain:"CaptureGuide",code:1,userInfo:[NSLocalizedDescriptionKey:String(describing:errors)])}
        let options=WKSnapshotConfiguration();options.snapshotWidth=500
        let image=try await web.takeSnapshot(configuration:options)
        guard let tiff=image.tiffRepresentation,let rep=NSBitmapImageRep(data:tiff),let png=rep.representation(using:.png,properties:[:]) else {throw NSError(domain:"CaptureGuide",code:2)}
        let path=root.appendingPathComponent("Demo/Web/guide-"+name+".png")
        try png.write(to:path)
        print("Captured",path.lastPathComponent,rep.pixelsWide,rep.pixelsHigh)
    }
    func run() async throws {
        try await load()
        try await capture("connect",setup:"act('sources')",caption:#"""
        captureCaption('先连接一个 AI 应用','先在对应应用登录，再开一项项目任务。工作室会把任务变成在岗员工。',[
          '点右上角「本机连接」，检查平台状态。','点平台卡片，看连接诊断与接入方式。'], '看到员工不需要先开启自动邀请。');
        captureMark('#connection',1);captureMark('[data-do="sourceDetail"][data-key="codex"]',2);
        """#)
        try await capture("delivery",setup:"act('replay');for(let i=0;i<4;i++)act('next');act('delivery','lead/lead')",caption:#"""
        captureCaption('收到成果后，选下一步','员工完成任务会留下金色「查收」。点开结果，看完再决定是否归档。',[
          '还想修改：继续追问，回原应用补充要求。','已经满意：完成并归档，结果收进收件箱。'], '每轮成功主任务 +10 积分；关闭详情不等于归档。');
        captureMark('#panel [data-do="follow"]',1);captureMark('#panel [data-do="archive"]',2);
        """#)
        try await capture("shop",setup:"act('duplexDemo');sim.book.credits=10;render();act('floorShop','garden');act('floorPick','garden/1');act('floorFilter','fixed');document.querySelector('[data-do=\"floorPick\"][data-key=\"garden/1\"]').scrollIntoView({block:'nearest'})",caption:#"""
        document.body.classList.add('captureStore');
        captureCaption('10 积分，添一盆花','第一份成功交付赚到的积分，就能布置庭院。',[
          '选「花木盆栽」，先看看摆放效果。','确认「买下并摆放 · 10 分」。']);
        captureMark('#panel [data-do="floorPick"][data-key="garden/1"]',1);captureMark('#panel [data-do="floorBuy"]',2);
        """#)
        try await capture("expand",setup:"act('deskDemo');act('quote','play')",caption:#"""
        captureCaption('满座时，再考虑扩建','同项目 6 位同事开工，4 个专属座位坐满，其余先免费使用共享工位。',[
          '从顶部选项目，再选择「解锁第 2 区」。','确认花费 20 积分后，4 席扩为 8 席。'], '共享工位不影响工作；不扩建也能继续开任务。');
        captureMark('#project',1);captureMark('#panel [data-do="confirmDesks"]',2);
        """#)
        try await capture("meeting",setup:"act('discussionDemo','gemini');act('next')",caption:#"""
        captureCaption('会议室里，能看见讨论','主员工在这里听取助手进度，或邀请其他平台一起复核方案。',[
          '这里是公开议题和同事的发言。','想实际启用跨平台协作，进入「自动邀请」。'], '只有启用项目且平台就绪后，才可能发起真实讨论。');
        captureMark('#panel .discussion',1);captureMark('#panel [data-do="invites"]',2);
        """#)
        try await capture("rest",setup:"act('duplexLife');act('duplexView','rest');act('duplexFloor','garden')",caption:#"""
        document.body.classList.add('captureRest');
        captureCaption('归档以后，去楼上休息','归档后，空闲同事可以上楼。新任务出现时，他们会优先回来工作。',[
          '点「下班」，邀请空闲同事、选择活动。','用电梯换楼层，去猫屋、咖啡厅或足汤。'], '休息不调用模型，也不会替你处理审批或查收。');
        captureMark('[data-do="breakHub"]',1);captureMark('#lift',2);
        """#)
        let disallowed=office.actions.filter{!["ready","guideSeen","onboardingSeen","usage","cindyModels","geminiModels"].contains($0)}
        guard disallowed.isEmpty else {throw NSError(domain:"CaptureGuide",code:3,userInfo:[NSLocalizedDescriptionKey:"Unexpected native request "+disallowed.joined(separator:",")])}
    }
}

@main struct CaptureGuideMain {
    @MainActor static func main() {
        let app=NSApplication.shared;app.setActivationPolicy(.prohibited)
        let capture=CaptureGuide()
        Task { @MainActor in
            do {try await capture.run();exit(0)}
            catch {print("CAPTURE FAILED",error,(error as NSError).userInfo);exit(1)}
        }
        app.run()
    }
}
