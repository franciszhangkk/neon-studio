import Foundation

// No application, clipboard, system permissions, worker or network access.
private let project="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee"
private let chat="11111111-2222-4333-8444-aaaaaaaaaaaa"
private let other="99999999-8888-4777-8666-bbbbbbbbbbbb"
private let target="antigravity:"+chat
private let note="接手任务\n复核数字。\n\n随附资料\nPRIVATE-ATTACHMENT"

private final class FakeNavigator: AntigravityNavigator {
    var selected=[AntigravityDestination]()
    var duringOpen:(() throws -> Void)?
    func open(_ destination:AntigravityDestination) throws {
        selected.append(destination)
        try duringOpen?()
    }
}

private final class FakeWindow: AntigravityWindow {
    var request:WorkRow
    var checkpoints:[WorkRow]
    var revokeAt:Int?
    var onAction:((String)throws->Void)?
    var onObserve:(()->Void)?
    var result="finished"
    var selected:AntigravityDestination?
    var actions=[String]()
    var checks=0, permissions=0, observations=0
    var events=[WorkRow]()
    var states:[String] {events.compactMap{$0["state"] as? String}}

    init(new:Bool=false) {
        let ready:WorkRow=["state":"ready","projectId":project,"stepCount":new ? 0 : 3,
                           "baseline":String(repeating:"a",count:64)]
        checkpoints=Array(repeating:ready,count:3)
        request=["source":"antigravity","op":"startAntigravity","from":other,
                 "target":new ? "" : target,"expected":new ? "" : "0",
                 "studio":StudioFloor.folderID("sample"),"text":note,"requestId":UUID().uuidString.lowercased()]
    }
    func select(_ destination:AntigravityDestination) throws {
        precondition(selected==nil && checks==1 && permissions==1)
        selected=destination
        actions.append("select")
        try onAction?("select")
    }
    func fill(_ text:String) throws {
        precondition(selected != nil && checks==2 && permissions==2 && text==request["text"] as? String)
        actions.append("fill")
        try onAction?("fill")
    }
    func submit(_ text:String) throws {
        precondition(actions==["select","fill"] && checks==3 && permissions==3 && text==request["text"] as? String)
        actions.append("submit")
        try onAction?("submit")
    }
    func run() {
        let start=Date().timeIntervalSince1970
        AntigravityDispatch.deliver(request,window:self,authorized:{
            self.permissions+=1
            return self.permissions != self.revokeAt
        },prepare:{ input in
            var check=input
            precondition(check.removeValue(forKey:"phase") as? String=="prepare")
            precondition(NSDictionary(dictionary:check).isEqual(to:self.request))
            self.checks+=1
            return self.checkpoints[self.checks-1]
        },observe:{ input,emit in
            self.observations+=1
            precondition(self.actions==["select","fill","submit"])
            var payload=input
            precondition(payload.removeValue(forKey:"phase") as? String=="observe")
            let timestamp=payload.removeValue(forKey:"since") as! Double
            precondition(timestamp>=start && timestamp<=Date().timeIntervalSince1970)
            let snapshot=payload.removeValue(forKey:"ready") as! WorkRow
            precondition(NSDictionary(dictionary:snapshot).isEqual(to:self.checkpoints[0]))
            precondition(NSDictionary(dictionary:payload).isEqual(to:self.request))
            self.onObserve?()
            let step=self.selected?.conversation==nil ? "0" : "3"
            if self.result != "unknown" {emit(["state":"started","threadId":target,"turnId":step])}
            emit(["state":self.result,"threadId":target,"turnId":step])
        },onEvent:{ self.events.append($0) })
        precondition(!String(describing:events).contains("PRIVATE-ATTACHMENT"))
    }
    func refused(_ expected:[String],reason:String?=nil) {
        run()
        precondition(actions==expected && states==["refused"] && observations==0)
        if let reason {precondition(events[0]["error"] as? String==reason)}
    }
}

@main enum AntigravityDispatchTests {
    static func sidebar() {
        for name in ["边栏","Sidebar","側邊欄","別の言語"] {
            precondition(AntigravitySidebar.matches(name:name,subrole:"AXLandmarkNavigation",hasHome:true))
        }
        precondition(AntigravitySidebar.matches(name:"Sidebar",subrole:"",hasHome:false))
        precondition(!AntigravitySidebar.matches(name:"面包屑导航",subrole:"AXLandmarkNavigation",hasHome:false))
        precondition(!AntigravitySidebar.matches(name:"Sidebar",subrole:"AXLandmarkRegion",hasHome:true))
        precondition(!AntigravitySidebar.matches(name:"",subrole:"",hasHome:true))
        for name in ["再显示 13 项","Show 2 more","Show more"] {precondition(AntigravitySidebar.more(name))}
        for name in ["再显示 0 项","归档对话","更多选项","Show more options","Show 1 more\n"] {
            precondition(!AntigravitySidebar.more(name))
        }
        for name in ["显示/隐藏边栏","Toggle Sidebar"] {
            precondition(AntigravitySidebar.collapsedToggle(name:name,expanded:false))
            precondition(!AntigravitySidebar.collapsedToggle(name:name,expanded:true))
            precondition(!AntigravitySidebar.collapsedToggle(name:name,expanded:nil))
        }
        precondition(!AntigravitySidebar.collapsedToggle(name:"显示/隐藏侧边栏",expanded:false))
        let rows=(0..<5).map { URL(string:"http://127.0.0.1:54321/c/\($0)")! }
        var scan=AntigravitySidebar.Scan()
        precondition(scan.next([])==nil)
        precondition(scan.next([rows[1],rows[2]])==1)
        precondition(scan.next([rows[2],rows[3],rows[4]])==2)
        precondition(scan.next([rows[2],rows[3],rows[4]])==0)
        precondition(scan.next([rows[0],rows[1]])==0)
        precondition(scan.next([rows[0],rows[1]])==nil)
        print("PASS localized Antigravity sidebar, breadcrumb exclusion, left toggle and project disclosures")
    }

    static func destinations() {
        let resume=AntigravityDestination(project:project,target:target)!
        let fresh=AntigravityDestination(project:project,target:"")!
        precondition(resume.project==project && resume.conversation==chat && fresh.conversation==nil)
        for bad in ["",project.uppercased(),"project",project+"\n",target] {
            precondition(AntigravityDestination(project:bad,target:target)==nil)
        }
        for bad in ["antigravity:",chat,"deepseek:"+chat,"antigravity:"+chat.uppercased(),
                    "antigravity:/"+chat,target+"?project="+project,target+"/0"] {
            precondition(AntigravityDestination(project:project,target:bad)==nil)
        }
        let origin="http://127.0.0.1:54321", path="/c/"+chat, query="?project="+project
        let bare="127.0.0.1:54321"+path+query
        for raw:Any in [bare,origin+path+query,URL(string:origin+path+query)!,NSURL(string:origin+path+query)!] {
            precondition(AntigravityDestination.accessibilityURL(raw)?.absoluteString==origin+path+query)
        }
        for raw:Any in ["https://127.0.0.1:54321/","http://localhost:54321/","127.0.0.1:54321@evil.test/",42] {
            precondition(AntigravityDestination.accessibilityURL(raw)==nil)
        }
        func url(_ relative:String)->URL {URL(string:origin+relative)!}
        precondition(resume.matches(url(path+query)))
        precondition(!resume.matches(url(path)) && resume.matches(url(path),link:true))
        precondition(fresh.matches(url("/"+query)) && !fresh.matches(url(path+query)))
        precondition(!resume.matches(url("/"+query),link:true))
        for base in ["https://127.0.0.1:54321","http://localhost:54321","http://127.0.0.1.example:54321",
                     "http://127.0.0.1","http://127.0.0.1:0","http://127.0.0.1:65536",
                     "http://user:pass@127.0.0.1:54321","http://127.0.0.1@invalid.test:54321"] {
            let u=URL(string:base+path+query)!
            precondition(!AntigravityDestination.local(u) && !resume.matches(u,link:true))
        }
        for bad in ["/c/"+other+query,path+"/x"+query,"/%63/"+chat+query,path+query+"#x",
                    path+"?project="+other,path+"?label="+project,path+query+"&project="+project] {
            precondition(!resume.matches(url(bad)) && !resume.matches(url(bad),link:true))
        }
        for bad in ["/","/?project="+other,"/"+query+"&x=1","/"+query+"&project="+project] {
            precondition(!fresh.matches(url(bad)) && !fresh.matches(url(bad),link:true))
        }
    }

    static func success() {
        for new in [true,false] {
            let w=FakeWindow(new:new)
            w.run()
            precondition(w.selected==AntigravityDestination(project:project,target:new ? "" : target))
            precondition(w.observations==1 && w.states==["started","finished"])
            precondition(w.events.allSatisfy{$0["threadId"] as? String==target && $0["turnId"] as? String==(new ? "0":"3")})
        }
    }

    static func validation() {
        precondition(DispatchProvider.antigravity.validTurn("0",in:target))
        precondition(DispatchProvider.antigravity.validTurn("2147483647",in:target))
        precondition(!DispatchProvider.antigravity.validTurn("2147483648",in:target))
        for bad:WorkRow in [["source":"codex"],["op":"startDeepSeek"],["text":"仅分享资料"],
            ["text":note+"\0"],["text":note+String(repeating:"文",count:4000)],["target":0]] {
            let w=FakeWindow()
            w.request.merge(bad){_,v in v}
            w.refused([])
            precondition(w.checks==0)
        }
        let invalid=FakeWindow()
        invalid.request["target"]="cindy:"+chat
        invalid.refused([])
        let malformed=FakeWindow(new:true)
        malformed.checkpoints[0]=["state":"ready","projectId":"wrong"]
        malformed.refused([])
        let before=[[],["select"],["select","fill"]]
        for n in 0..<3 {
            let busy=FakeWindow()
            busy.checkpoints[n]=["state":"refused","error":"busy"]
            busy.refused(before[n],reason:"busy")
            let revoked=FakeWindow()
            revoked.revokeAt=n+1
            revoked.refused(before[n])
        }
        for n in 1...2 {
            for change:WorkRow in [["projectId":other],["stepCount":5],["baseline":String(repeating:"b",count:64)]] {
                let stale=FakeWindow()
                stale.checkpoints[n].merge(change){_,v in v}
                stale.refused(before[n],reason:AntigravityStop.changed.reason)
            }
        }
    }

    static func windowErrors() {
        let steps=["select","fill","submit"]
        for (index,step) in steps.enumerated() {
            let w=FakeWindow()
            let failure:AntigravityStop=step=="select" ? .changed : .draft
            w.onAction={if $0==step {throw failure}}
            w.refused(Array(steps.prefix(index+1)),reason:failure.reason)
        }
        let uncertain=FakeWindow()
        uncertain.onAction={if $0=="submit" {throw AntigravityStop.uncertain}}
        uncertain.run()
        precondition(uncertain.states==["unknown"] && uncertain.actions==steps && uncertain.observations==0)
        let missing=FakeWindow(new:true)
        missing.result="unknown"
        missing.run()
        precondition(missing.states==["unknown"] && missing.actions==steps && missing.observations==1)
    }

    static func summaryMaterials() throws {
        let prompt="接手任务\n只整理交接摘要。"
        let content=try CodexDispatch.summaryRequestText(prompt:prompt,input:["task":"整理目标","materials":String(repeating:"材",count:5000)])
        precondition(content.utf8.count>12000)
        let summary:WorkRow=["from":target,"purpose":"handoffSummary","text":content]
        let w=FakeWindow()
        w.request.merge(summary){_,v in v}
        w.run()
        precondition(w.states==["started","finished"] && w.observations==1)
        for change:WorkRow in [["purpose":"unknown"],["purpose":0],["purpose":NSNull()],
                               ["from":other],["target":""],["text":prompt+String(repeating:"材",count:5000)],
                               ["text":content+" trailing"],
                               ["text":prompt+CodexDispatch.summaryInputMarker+"{\"task\":\"x\",\"materials\":1}"]] {
            let bad=FakeWindow()
            bad.request.merge(summary){_,v in v}
            bad.request.merge(change){_,v in v}
            bad.refused([])
            precondition(bad.checks==0)
        }
        let ordinary=FakeWindow()
        ordinary.request["text"]=content
        ordinary.refused([])
        precondition(ordinary.checks==0)
    }

    static func exclusivity() {
        let active=FakeWindow(), contender=FakeWindow(new:true), next=FakeWindow(new:true)
        let entered=DispatchSemaphore(value:0), release=DispatchSemaphore(value:0), done=DispatchSemaphore(value:0)
        active.onAction={ step in
            if step=="fill" {
                let navigator=FakeNavigator()
                do {
                    try AntigravityNavigation.open(AntigravityDestination(project:project,target:target)!,window:navigator)
                    preconditionFailure("Navigation must not interrupt a dispatch")
                } catch {precondition(navigator.selected.isEmpty)}
                entered.signal()
                precondition(release.wait(timeout:.now()+5) == .success)
            }
        }
        // The window lock must be released before a potentially long observation.
        active.onObserve={next.run()}
        DispatchQueue.global().async {active.run();done.signal()}
        precondition(entered.wait(timeout:.now()+5) == .success)
        contender.refused([])
        precondition(contender.checks==0)
        release.signal()
        precondition(done.wait(timeout:.now()+5) == .success)
        precondition(active.states==["started","finished"] && next.states==active.states)
    }

    static func navigation() throws {
        let destination=AntigravityDestination(project:project,target:target)!
        let navigator=FakeNavigator()
        try AntigravityNavigation.open(destination,window:navigator)
        precondition(navigator.selected==[destination])
        do {
            try AntigravityNavigation.open(AntigravityDestination(project:project,target:"")!,window:navigator)
            preconditionFailure("Opening cannot create a new conversation")
        } catch {precondition(navigator.selected.count==1)}
        navigator.duringOpen={throw AntigravityStop.changed}
        do {try AntigravityNavigation.open(destination,window:navigator);preconditionFailure()}
        catch {precondition(navigator.selected.count==2)}
        navigator.duringOpen={
            let dispatch=FakeWindow()
            dispatch.refused([])
            precondition(dispatch.checks==0)
        }
        try AntigravityNavigation.open(destination,window:navigator)
        precondition(navigator.selected.count==3) // failure released the shared lock
        print("PASS navigation-only opening, existing chats only, no fill/submit, mutual exclusion with dispatch, failure recovery")
    }

    static func main() throws {
        sidebar()
        destinations()
        success()
        validation()
        windowErrors()
        try summaryMaterials()
        exclusivity()
        try navigation()
        print("PASS Antigravity desktop routing, exact project, draft and permission guards, single submit, unknown outcome and concurrency")
    }
}
