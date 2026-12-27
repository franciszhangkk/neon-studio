import AppKit
import WebKit

// Standalone permission-only acceptance host. It deliberately has no model,
// user-task, save, connector, or automatic-invitation integration.
final class ManualAccessAcceptance: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    private var window:NSWindow!
    private var web:WKWebView!
    private var busy=false
    private var refreshRevision=0
    private let scope:URL
    private let project:String
    private let studio:String

    override init() {
        guard Bundle.main.bundleIdentifier?.hasPrefix("local.neon.manual-access-acceptance.")==true,
              let file=Bundle.main.url(forResource:"scope",withExtension:"json"),
              let bytes=try? Data(contentsOf:file),
              let value=try? JSONSerialization.jsonObject(with:bytes) as? [String:String],
              let path=value["root"],path.hasPrefix("/private/tmp/neon-manual-ui-"),
              let project=value["project"],project==path+"/project",
              FileManager.default.fileExists(atPath:project+"/.neon-live-project"),
              (try? Data(contentsOf:URL(fileURLWithPath:path+"/scope.json")))==bytes
        else {fatalError("Invalid permission acceptance scope")}
        self.scope=URL(fileURLWithPath:path)
        self.project=project
        self.studio=StudioFloor.folderID(project)
        // The real production helper inherits this HOME; no user registry is read.
        setenv("HOME",path+"/home",1)
        setenv("PYTHONDONTWRITEBYTECODE","1",1)
        super.init()
    }

    func applicationDidFinishLaunching(_ notification:Notification) {
        let menu=NSMenu(),item=NSMenuItem(),appMenu=NSMenu()
        appMenu.addItem(withTitle:"退出权限验收",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        item.submenu=appMenu;menu.addItem(item);NSApp.mainMenu=menu
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self,name:"studio")
        web=WKWebView(frame:.zero,configuration:config);web.navigationDelegate=self
        window=NSWindow(contentRect:NSRect(x:100,y:120,width:920,height:840),
                        styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.title="霓虹工作室 1.8.6 · 隔离手动许可验收"
        window.contentView=web;window.center();window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        let file=Bundle.main.url(forResource:"manual-access-acceptance",withExtension:"html")!
        web.loadFileURL(file,allowingReadAccessTo:Bundle.main.resourceURL!)
        event("launch",["project":project,"home":scope.appendingPathComponent("home").path,
                         "python":StudioPython.runtime().path,"realModelTasks":0])
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool {true}
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {refresh(initial:true)}
    private func event(_ name:String,_ values:[String:Any]=[:]) {
        var row=values;row["event"]=name;row["at"]=Date().timeIntervalSince1970
        guard let bytes=try? JSONSerialization.data(withJSONObject:row,options:.sortedKeys) else {return}
        let path=scope.appendingPathComponent("gui-events.jsonl").path
        let fd=open(path,O_WRONLY|O_CREAT|O_APPEND|O_NOFOLLOW,0o600)
        guard fd>=0 else {return};defer{close(fd)}
        let line=bytes+Data([10]);_ = line.withUnsafeBytes {write(fd,$0.baseAddress,line.count)}
    }
    private func refresh(initial:Bool=false) {
        refreshRevision+=1
        let revision=refreshRevision
        DispatchQueue.global(qos:.userInitiated).async {
            let result=Cooperation.manualStatus(self.project)
            DispatchQueue.main.async {
                guard revision==self.refreshRevision else {return}
                switch result {
                case .success(let state):
                    self.event("permission-state",["manualAllowed":state.manualAllowed,"revision":state.revision])
                    self.web.callAsyncJavaScript("window.acceptanceState(studio, allowed, revision, busy, initial)",
                        arguments:["studio":self.studio,"allowed":state.manualAllowed,"revision":state.revision,"busy":self.busy,"initial":initial],
                        in:nil,in:.page,completionHandler:nil)
                case .failure(let error):self.show(error.localizedDescription)
                }
            }
        }
    }
    private func show(_ text:String) {
        web.callAsyncJavaScript("window.toast(message)",arguments:["message":text],in:nil,in:.page,completionHandler:nil)
    }
    private func reply(_ result:[String:Any]) {
        web.callAsyncJavaScript("window.studioHandoff.receive(result)",arguments:["result":result],in:nil,in:.page,completionHandler:nil)
    }
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.webView===web,message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.lastPathComponent=="manual-access-acceptance.html",
              let data=message.body as? [String:Any],let action=data["action"] as? String else {return}
        if action=="setManualProjectAccess" {
            guard !busy,let value=data["value"] as? String,
                  let request=StudioManualAccess.Request.parse(value),request.studio==studio else {return}
            busy=true;event("permission-request",["allowed":request.allowed]);refresh()
            StudioManualAccess.present(project:project,allowed:request.allowed,window:window) { outcome in
                self.busy=false
                switch outcome {
                case .saved:self.event("permission-saved",["allowed":request.allowed]);self.show("许可已保存；未发送模型任务。")
                case .cancelled:self.event("permission-cancelled");self.show("已取消，许可未改变。")
                case .failed(let error):self.event("permission-failed",["error":error]);self.show(error)
                }
                self.refresh()
            }
            return
        }
        if action=="handoff",let op=data["value"] as? String,let token=data["token"] as? String {
            switch op {
            case "list":reply(["token":token,"ok":true,"items":[]])
            case "catalog":reply(["token":token,"ok":true,"items":(data["keys"] as? [String] ?? []).map { ["key":$0,"title":"隔离验收交付（合成记录）","topic":"许可 UI 验收","excerpt":"此记录仅用于点击交接表单，不代表真实模型任务。"] }])
            case "read":reply(["token":token,"ok":true,"text":"隔离验收交付：只检查授权和撤销，不运行模型。"])
            default:reply(["token":token,"ok":false,"error":"验收宿主禁止实际投递和模型操作。"])
            }
            return
        }
        // Even an accidental launch-button click cannot dispatch a model.
        event("blocked-model-action",["action":action])
        if let request=data["requestId"] as? String {
            web.callAsyncJavaScript("window.codexDispatch.receive(result)",arguments:["result":["requestId":request,"source":data["source"] ?? "cindy","state":"refused","error":"隔离验收宿主禁止发送模型任务。"]],in:nil,in:.page,completionHandler:nil)
        }
        show("隔离验收宿主禁止实际投递和模型操作。")
    }
}

@main enum ManualAccessAcceptanceMain {
    static func main() {
        let delegate=ManualAccessAcceptance(),app=NSApplication.shared
        app.setActivationPolicy(.regular);app.delegate=delegate
        withExtendedLifetime(delegate){app.run()}
    }
}
