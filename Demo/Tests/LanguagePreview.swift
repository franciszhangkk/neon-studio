import AppKit
import WebKit

/// A separate offline viewer. Do not link the production controller, providers,
/// registry, save model or project connectors into this executable.
@MainActor final class LanguagePreview: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private struct Scene {
        let title, chinese, fragment: String
    }

    private let choices = [
        Scene(title:"Office replay", chinese:"工位回放", fragment:""),
        Scene(title:"While you were away", chinese:"离开汇报", fragment:"brief"),
        Scene(title:"Task handoff", chinese:"任务交接", fragment:"handoff"),
        Scene(title:"Office expansion", chinese:"工区扩建", fragment:"zone-demo"),
        Scene(title:"Rooftop garden", chinese:"天台庭院", fragment:"life"),
        Scene(title:"Office tour", chinese:"楼层漫游", fragment:"duplex"),
        Scene(title:"Team leads", chinese:"主管办公室", fragment:"leaders"),
        Scene(title:"Break room", chinese:"休息区", fragment:"lounge"),
        Scene(title:"Cat journal", chinese:"猫咪日记", fragment:"cats"),
        Scene(title:"Koi collection", chinese:"锦鲤图鉴", fragment:"koi"),
        Scene(title:"Hobbies", chinese:"员工爱好", fragment:"hobbies"),
        Scene(title:"Friends", chinese:"好友互动", fragment:"social"),
        Scene(title:"Display cabinet", chinese:"收藏柜", fragment:"cabinet"),
        Scene(title:"Wishes", chinese:"心愿", fragment:"play")
    ]
    private let language = NSSegmentedControl(labels:["English","简体中文"], trackingMode:.selectOne, target:nil, action:nil)
    private let scene = NSPopUpButton(frame:.zero, pullsDown:false)
    private let hint = NSTextField(labelWithString:"")
    private let restart = NSButton(title:"", target:nil, action:nil)
    private let content = NSView()
    private var window: NSWindow!
    private var web: WKWebView?
    private let root = Bundle.main.resourceURL!.appendingPathComponent("Web",isDirectory:true)
    private var english: Bool { language.selectedSegment == 0 }
    private var entry: URL { root.appendingPathComponent(english ? "en-index.html" : "index.html") }
    private let verify = CommandLine.arguments.contains("--verify-preview")
    private var checks = 0

    func applicationDidFinishLaunching(_ notification: Notification) {
        if verify { print("Starting preview checks") }
        NSApp.appearance = NSAppearance(named:.darkAqua)
        let menu = NSMenu()
        let appMenu = NSMenu()
        appMenu.addItem(withTitle:"Quit Neon Studio Preview",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let item = NSMenuItem()
        menu.addItem(item)
        item.submenu = appMenu
        NSApp.mainMenu = menu
        language.selectedSegment = StudioLanguage.english || verify ? 0 : 1
        language.target = self
        language.action = #selector(changeLanguage)
        scene.target = self
        scene.action = #selector(showScene)
        restart.target = self
        restart.action = #selector(showScene)
        restart.keyEquivalent = "r"
        restart.keyEquivalentModifierMask = [.command]
        hint.textColor = .secondaryLabelColor
        hint.font = .systemFont(ofSize:12)
        let toolbar = NSStackView(views:[language,scene,restart,NSView(),hint])
        toolbar.orientation = .horizontal
        toolbar.spacing = 10
        toolbar.alignment = .centerY
        toolbar.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(toolbar)
        NSLayoutConstraint.activate([
            toolbar.leftAnchor.constraint(equalTo:content.leftAnchor,constant:14),
            toolbar.rightAnchor.constraint(equalTo:content.rightAnchor,constant:-14),
            toolbar.topAnchor.constraint(equalTo:content.topAnchor),
            toolbar.heightAnchor.constraint(equalToConstant:44),
            scene.widthAnchor.constraint(equalToConstant:208)
        ])
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1280,height:840)
        let frame = NSRect(x:0,y:0,width:min(1280,visible.width*0.93),height:min(880,visible.height*0.93))
        window = NSWindow(contentRect:frame,styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.contentMinSize = NSSize(width:740,height:500)
        window.contentView = content
        window.center()
        if !verify {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        DispatchQueue.main.async { self.changeLanguage() }
    }

    @objc private func changeLanguage() {
        let index = max(0,scene.indexOfSelectedItem)
        scene.removeAllItems()
        scene.addItems(withTitles:choices.map { english ? $0.title : $0.chinese })
        scene.selectItem(at:index)
        scene.setAccessibilityLabel(english ? "Demo scene" : "模拟场景")
        hint.stringValue = english ? "Offline · Sample data only" : "离线预览 · 仅模拟数据"
        restart.title = english ? "Restart" : "重新开始"
        window.title = english ? "Neon Studio · Preview" : "霓虹工作室 · 双语预览"
        showScene()
    }

    @objc private func showScene() {
        guard choices.indices.contains(scene.indexOfSelectedItem) else { return }
        web?.navigationDelegate = nil
        web?.stopLoading()
        web?.removeFromSuperview()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        // No message handlers. The built-in web replay handles all interactions.
        let view = WKWebView(frame:NSRect(x:0,y:0,width:1100,height:760), configuration:config)
        web = view
        view.navigationDelegate = self
        view.underPageBackgroundColor = NSColor(srgbRed:0.04,green:0.065,blue:0.12,alpha:1)
        view.translatesAutoresizingMaskIntoConstraints = false
        content.addSubview(view)
        NSLayoutConstraint.activate([
            view.leadingAnchor.constraint(equalTo:content.leadingAnchor),
            view.trailingAnchor.constraint(equalTo:content.trailingAnchor),
            view.bottomAnchor.constraint(equalTo:content.bottomAnchor),
            view.topAnchor.constraint(equalTo:content.topAnchor,constant:44)
        ])
        let fragment = choices[scene.indexOfSelectedItem].fragment
        var url = URLComponents(url:entry,resolvingAgainstBaseURL:true)!
        if !fragment.isEmpty { url.fragment = fragment }
        guard let target = url.url, target.isFileURL else {
            if verify { print("Invalid local preview URL"); exit(1) }
            return
        }
        view.loadFileURL(target, allowingReadAccessTo:root)
    }

    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        let allowed = action.targetFrame?.isMainFrame == true && action.request.url?.isFileURL == true
            && action.request.url?.standardizedFileURL.path == entry.path
            && entry.resolvingSymlinksInPath().path == entry.path
        if verify && !allowed { print("FAIL rejected preview URL"); exit(1) }
        decisionHandler(allowed ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {
        if verify { print("FAIL content process terminated"); exit(1) }
    }
    func webView(_ webView:WKWebView, didFinish navigation:WKNavigation!) {
        guard verify, webView === web else { return }
        let hash = choices[scene.indexOfSelectedItem].fragment
        let lang = english ? "en" : "zh-CN"
        webView.evaluateJavaScript("""
            document.documentElement.lang === '\(lang)' && location.hash.slice(1) === '\(hash)'
            && !window.webkit?.messageHandlers?.office && !!document.querySelector('canvas')
            && typeof act === 'function' && typeof sim !== 'undefined' && sim != null
            """) { [weak self] result, error in
            guard let self, error == nil, result as? Bool == true else {
                print("FAIL preview", lang, hash, error?.localizedDescription ?? "")
                exit(1)
            }
            print("PASS preview", lang, hash)
            self.checks += 1
            if self.checks == self.choices.count * 2 { exit(0) }
            self.language.selectedSegment = self.checks / self.choices.count
            self.scene.selectItem(at:self.checks % self.choices.count)
            self.changeLanguage()
        }
    }

    func webView(_ webView:WKWebView, didFailProvisionalNavigation navigation:WKNavigation!, withError error:Error) {
        if verify { print("FAIL preview navigation",error.localizedDescription); exit(1) }
        hint.stringValue = english ? "Unable to open demo" : "模拟场景暂时无法打开"
    }
    func webView(_ webView:WKWebView, didFail navigation:WKNavigation!, withError error:Error) {
        if verify { print("FAIL preview loading",error.localizedDescription); exit(1) }
        hint.stringValue = english ? "Unable to load scene" : "无法加载场景"
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication)->Bool { true }
}

@main struct LanguagePreviewMain {
    static func main() {
        let app = NSApplication.shared
        let controller = LanguagePreview()
        if CommandLine.arguments.contains("--verify-preview") {
            app.setActivationPolicy(.prohibited)
            DispatchQueue.main.asyncAfter(deadline:.now()+90) { print("FAIL verification timed out");exit(1) }
        } else {
            app.setActivationPolicy(.regular)
        }
        app.delegate = controller
        withExtendedLifetime(controller) { app.run() }
    }
}
