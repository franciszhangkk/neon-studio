import Foundation

/// The links are read from accessibility attributes, never requested over HTTP.
/// A title, a project label, or an arbitrary link inside a message cannot select a chat.
struct AntigravityDestination: Equatable {
    let project:String
    let conversation:String?
    init?(project:String,target:String) {
        func canonical(_ id:String)->Bool { UUID(uuidString:id)?.uuidString.lowercased()==id }
        guard canonical(project) else {return nil}
        if target.isEmpty {conversation=nil}
        else {
            let id=String(target.dropFirst("antigravity:".count))
            guard target=="antigravity:"+id,canonical(id) else {return nil}
            conversation=id
        }
        self.project=project
    }

    static func local(_ url:URL)->Bool {
        url.scheme=="http" && url.host=="127.0.0.1" && (1...65535).contains(url.port ?? 0) &&
            url.user==nil && url.password==nil && url.fragment==nil
    }

    // Electron exposes AXURL as either CFURL or text, sometimes without a scheme.
    static func accessibilityURL(_ raw:Any?) -> URL? {
        let text:String
        if let url=raw as? URL {text=url.absoluteString}
        else if let string=raw as? String {text=string}
        else {return nil}
        guard let url=URL(string:text.hasPrefix("127.0.0.1:") ? "http://"+text : text),
              local(url) else {return nil}
        return url
    }

    func matches(_ url:URL,link:Bool=false)->Bool {
        guard Self.local(url),let parts=URLComponents(url:url,resolvingAgainstBaseURL:false) else {return false}
        let query=parts.queryItems ?? []
        if let id=conversation {
            guard parts.percentEncodedPath=="/c/"+id else {return false}
            if link && query.isEmpty {return true}
        } else if parts.percentEncodedPath != "/" || query.count != 1 {return false}
        let projects=query.filter{$0.name=="project"}
        return projects.count==1 && projects.first?.value==project
    }
}

/// Electron localizes the navigation landmark and also exposes a breadcrumb
/// landmark. Only the project sidebar contains the app's own Home link.
enum AntigravitySidebar {
    static func matches(name:String,subrole:String,hasHome:@autoclosure ()->Bool)->Bool {
        if subrole=="AXLandmarkNavigation" {return hasHome()}
        // Older versions expose a named group without a navigation subrole.
        return subrole.isEmpty && ["Sidebar","边栏","侧边栏","側邊欄"].contains(name)
    }

    static func more(_ name:String)->Bool {
        name.range(of:#"\A(?:再显示 [1-9][0-9]* 项|Show [1-9][0-9]* more(?: conversations?)?|Show more)\z"#,
                   options:.regularExpression) != nil
    }

    static func collapsedToggle(name:String,expanded:Bool?)->Bool {
        // “显示/隐藏侧边栏” controls the right-hand panel, not the chat list.
        expanded==false && ["显示/隐藏边栏","Toggle Sidebar","Toggle sidebar","Show Sidebar"].contains(name)
    }

    // The sidebar virtualizes long lists. Visit the end of the rendered
    // rows first, then work back to the start if the target is above us.
    struct Scan {
        private var descending=true
        private var ends=Set<URL>(),starts=Set<URL>()

        mutating func next(_ rows:[URL])->Int? {
            guard let first=rows.first,let last=rows.last else {return nil}
            if descending && ends.count<6 && ends.insert(last).inserted {return rows.count-1}
            descending=false
            return starts.count<8 && starts.insert(first).inserted ? 0:nil
        }
    }
}

struct AntigravityStop: Error {
    let reason:String
    let submitted:Bool
    init(_ reason:String,submitted:Bool=false) {self.reason=reason;self.submitted=submitted}
    static let changed=Self("Antigravity 的项目或对话已变化，请核对原对话。")
    static let draft=Self("输入框已有草稿或内容发生变化，请在 Antigravity 核对，工作室没有点击发送。")
    static let uncertain=Self("请在 Antigravity 核对这次交接，避免重复发送。",submitted:true)
}

/// The window implementation is deliberately incapable of creating a new
/// conversation as a fallback for a missing target.
protocol AntigravityWindow {
    func select(_ destination:AntigravityDestination) throws
    func fill(_ text:String) throws
    func submit(_ text:String) throws
}

/// Navigation and dispatch share one window lock, but navigation has no
/// access to the fill/submit methods or the clipboard.
protocol AntigravityNavigator {
    func open(_ destination:AntigravityDestination) throws
}

enum AntigravityNavigation {
    fileprivate static let lock=NSLock()
    static func open(_ destination:AntigravityDestination,window:AntigravityNavigator) throws {
        guard destination.conversation != nil else {throw AntigravityStop.changed}
        guard lock.try() else {throw AntigravityStop("Antigravity 正在处理另一项操作，请稍后再打开对话。")}
        defer {lock.unlock()}
        try window.open(destination)
    }
}

enum AntigravityDispatch {
    // Different requests can be observed concurrently. Only one may touch
    // the desktop at a time. Never queue a delayed paste behind a prior one.
    private static let lock=AntigravityNavigation.lock
    typealias Preflight=(WorkRow)->WorkRow
    typealias Observation=(WorkRow,(WorkRow)->Void)->Void

    static func run(_ req:WorkRow,script:URL?,window:AntigravityWindow,
                    authorized:()->Bool,onEvent:(WorkRow)->Void) {
        deliver(req,window:window,authorized:authorized,prepare:{ input in
            var result:WorkRow?
            CodexDispatch.run(input,script:script) { if result==nil {result=$0} }
            return result ?? [:]
        },observe:{ input,receive in
            CodexDispatch.run(input,script:script,onEvent:receive)
        },onEvent:onEvent)
    }

    static func deliver(_ req:WorkRow,window:AntigravityWindow,authorized:()->Bool,
                        prepare:Preflight,observe:@escaping Observation,onEvent:(WorkRow)->Void) {
        guard lock.try() else {onEvent(["state":"refused","error":"另一份交接单正在使用 Antigravity，请稍后再试。"]);return}
        func validate() throws -> WorkRow {
            var check=req
            check["phase"]="prepare"
            let r=prepare(check)
            guard r["state"] as? String=="ready" else {
                throw AntigravityStop(r["error"] as? String ?? "暂时无法核实 Antigravity 项目，请检查连接。")
            }
            guard authorized() else {throw AntigravityStop.changed}
            return r
        }
        var observation=req
        do {
            let summary=req["purpose"] as? String=="handoffSummary"
            guard req["source"] as? String=="antigravity",req["op"] as? String=="startAntigravity",
                  req["purpose"]==nil || summary,
                  let text=req["text"] as? String,text.hasPrefix("接手任务\n"),
                  summary ? CodexDispatch.validSummaryRequestText(text):StudioHandoff.validText(text),
                  let from=req["from"] as? String,
                  let target=req["target"] as? String,
                  summary ? (!target.isEmpty && target==from):target != from
            else {throw AntigravityStop.changed}
            let ready=try validate()
            guard let project=ready["projectId"] as? String,
                  let destination=AntigravityDestination(project:project,target:target) else {throw AntigravityStop.changed}
            try window.select(destination)
            // Do not put the draft in an input after a stale or slow navigation.
            guard NSDictionary(dictionary:try validate()).isEqual(to:ready) else {throw AntigravityStop.changed}
            try window.fill(text)
            guard NSDictionary(dictionary:try validate()).isEqual(to:ready) else {throw AntigravityStop.changed}
            observation["phase"]="observe"
            observation["ready"]=ready
            observation["since"]=Date().timeIntervalSince1970
            try window.submit(text)
        } catch {
            let reason=(error as? AntigravityStop) ?? .changed
            lock.unlock()
            onEvent(["state":reason.submitted ? "unknown":"refused","error":reason.reason])
            return
        }
        lock.unlock()
        observe(observation) {onEvent($0)}
    }
}
