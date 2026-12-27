import AppKit
import WebKit

// Interactive, isolated first-run audit. No production controller, user defaults,
// provider logs, clipboard or network actions are connected to this window.
@MainActor final class WalkthroughApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var web: WKWebView!
    let entry = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("Demo/Web/index.html")
    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(self, name: "office")
        web = WKWebView(frame: CGRect(x: 0, y: 0, width: 1100, height: 805), configuration: config)
        web.navigationDelegate = self
        window = NSWindow(contentRect: web.frame, styleMask: [.titled, .closable, .resizable, .miniaturizable], backing: .buffered, defer: false)
        window.title = "霓虹工作室 · 全新用户实走（独立测试）"
        window.contentView = web
        window.center()
        let menu = NSMenu()
        let appItem = NSMenuItem()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "退出测试", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu; menu.addItem(appItem)
        let editItem = NSMenuItem()
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editItem.submenu = editMenu; menu.addItem(editItem)
        let testItem = NSMenuItem()
        let testMenu = NSMenu(title: "测试")
        testMenu.addItem(withTitle: "重新从首次使用开始", action: #selector(reload), keyEquivalent: "r")
        testMenu.addItem(withTitle: "标准窗口 1100 × 805", action: #selector(wide), keyEquivalent: "1")
        testMenu.addItem(withTitle: "小窗口 650 × 460", action: #selector(narrow), keyEquivalent: "2")
        testItem.submenu = testMenu; menu.addItem(testItem)
        NSApp.mainMenu = menu
        web.loadFileURL(entry, allowingReadAccessTo: entry.deletingLastPathComponent())
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }
    @objc func reload() { web.reloadFromOrigin() }
    @objc func wide() { window.setContentSize(NSSize(width:1100,height:805)); window.center() }
    @objc func narrow() { window.setContentSize(NSSize(width:650,height:460)); window.center() }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        web.evaluateJavaScript("""
        window.studioFeed({project:'全新工作室',names:{},online:[],rows:[],issue:'',warning:'',pinned:false,
          prefs:{guideSeen:false,onboarding:{version:1,seen:[]},cute:true,quick:true,phase:'night',weather:'clear'},
          book:{...blank(),credits:0,recent:[],parcels:[]},
          discussionStatus:{codex:false,cindy:false,gemini:false,deepseek:false,paused:false,collaboration:{projects:[],suggested:[]}}});
        """)
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Intentionally no native action routing. Built-in practices own their mock data.
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
}

@main struct WalkthroughMain {
    static func main() {
        let app = NSApplication.shared
        let delegate = WalkthroughApp()
        app.setActivationPolicy(.regular)
        app.delegate = delegate
        app.run()
    }
}
