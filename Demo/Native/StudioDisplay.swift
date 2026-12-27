import AppKit
import WebKit

private extension MiniOrientation {
    var menuTitle: String {
        studioText(title, self == .horizontal ? "Horizontal Garden" : "Vertical Tower")
    }
}

private final class RequestPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func toggleFullScreen(_ sender:Any?) {}
}

// A single live web view owns the interactive studio. The transient panel
// borrows it, leaving the user's normal size, pin and autosave name untouched.
final class StudioDisplay: NSObject {
    private unowned let window: NSWindow
    private unowned let web: WKWebView
    private var scene: DesktopScene?
    private var quick: RequestPanel?
    private let companion=DesktopCat()
    private var menu=NSMenu(title:studioText("显示", "View"))
    private var scale=50
    private var orientation: MiniOrientation = .horizontal
    private(set) var mode: StudioMode = .window
    private let desktopLayer:DesktopLayer = .desktop
    var activeWindow: NSWindow { quick ?? window }
    var onChange: ((StudioMode)->Void)?
    var onOpen: (()->Void)?
    var onGuide: (()->Void)?
    var onOnboarding: (()->Void)?
    var onReturnToDesktop:(()->Void)?

    static func install(in cfg: WKWebViewConfiguration) {
        for script in ["desktopControls","desktopRoster"] {
            guard let url=Bundle.main.resourceURL?.appendingPathComponent("Web/"+StudioLanguage.resource(script+".js")),
                  let js=try? String(contentsOf:url,encoding:.utf8) else {continue}
            cfg.userContentController.addUserScript(WKUserScript(source:js,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        }
    }

    init(window:NSWindow,web:WKWebView,main:NSMenu) {
        self.window=window
        self.web=web
        super.init()
        companion.onChange={ [weak self] in self?.rebuild();self?.syncControls() }
        companion.onReveal={ [weak self] in self?.onReturnToDesktop?() }
        companion.onOpen={ [weak self] action,key in
            guard let self else {return}
            self.dismissRequest();self.onOpen?()
            if !action.isEmpty {
                self.web.callAsyncJavaScript("window.openStudioCompanionRequest(action,key)",arguments:["action":action,"key":key],in:nil,in:.page,completionHandler:nil)
            }
        }
        companion.onShop={ [weak self] in
            self?.onOpen?();self?.web.evaluateJavaScript("window.LifeShop?.open('cats')",completionHandler:nil)
        }
        #if !STUDIO_TEST
        mode=StudioMode(rawValue:UserDefaults.standard.string(forKey:"studioDisplayMode") ?? "") ?? .window
        let saved=UserDefaults.standard.integer(forKey:"studioMiniScale")
        if [38,50,62].contains(saved) {scale=saved}
        orientation=MiniOrientation(rawValue:UserDefaults.standard.string(forKey:"studioMiniOrientation") ?? "") ?? .horizontal
        #endif
        let displayItem=NSMenuItem(title:menu.title,action:nil,keyEquivalent:"")
        main.addItem(displayItem)
        main.addItem(languageItem())
        displayItem.submenu=menu
        rebuild()
    }
    deinit {companion.stop()}
    private func rebuild() {
        menu.removeAllItems()
        for (index,m) in StudioMode.allCases.enumerated() {
            let item=menu.addItem(withTitle:m.title,action:#selector(selectMode(_:)),keyEquivalent:String(index+1))
            item.representedObject=m.rawValue
            item.target=self
            item.state=m == mode ? .on : .off
        }
        menu.addItem(.separator())
        let catItem=NSMenuItem(title:studioText("桌面猫", "Desktop Cat"),action:nil,keyEquivalent:"")
        catItem.submenu=companion.makeMenu();menu.addItem(catItem)
        if mode == .mini {
            menu.addItem(.separator())
            for direction in MiniOrientation.allCases {
                let item=menu.addItem(withTitle:direction.menuTitle,action:#selector(orientMini(_:)),keyEquivalent:"")
                item.target=self
                item.representedObject=direction.rawValue
                item.state=direction == orientation ? .on : .off
            }
            menu.addItem(.separator())
            menu.addItem(withTitle:scene?.isPlacing == true ? studioText("完成并锁定位置", "Lock Position") : studioText("调整位置…", "Adjust Position…"),
                         action:#selector(placeMini),keyEquivalent:"").target=self
            if scene?.isPlacing == true {
                menu.addItem(withTitle:studioText("取消位置调整", "Cancel Repositioning"),action:#selector(cancelPlacement),keyEquivalent:"").target=self
            }
            let anchors=NSMenu(title:studioText("快速摆放", "Quick Placement"))
            let anchorItem=NSMenuItem(title:anchors.title,action:nil,keyEquivalent:"")
            anchorItem.submenu=anchors;menu.addItem(anchorItem)
            for (title,edge) in [(studioText("贴左侧", "Left Edge"),"left"),(studioText("贴右侧", "Right Edge"),"right"),(studioText("放到底部", "Bottom Edge"),"bottom")] {
                let item=anchors.addItem(withTitle:title,action:#selector(snapMini(_:)),keyEquivalent:"")
                item.target=self;item.representedObject=edge
            }
            anchors.addItem(withTitle:studioText("恢复默认位置", "Reset Position"),action:#selector(resetPlacement),keyEquivalent:"").target=self
            let sizes=NSMenu(title:studioText("微缩工作室大小", "Mini Studio Size"))
            let sizeItem=NSMenuItem(title:sizes.title,action:nil,keyEquivalent:"")
            menu.addItem(sizeItem)
            sizeItem.submenu=sizes
            for (title,value) in [(studioText("小", "Small"),38),(studioText("中", "Medium"),50),(studioText("大", "Large"),62)] {
                let item=sizes.addItem(withTitle:title,action:#selector(resizeMini(_:)),keyEquivalent:"")
                item.target=self
                item.tag=value
                item.state=value == scale ? .on : .off
            }
            menu.addItem(.separator())
            menu.addItem(withTitle:studioText("找找猫咪", "Find the Cat"),action:#selector(interactMini),keyEquivalent:"").target=self
        }
    }
    func setStudioVisible(_ visible:Bool) {
        scene?.setStudioVisible(visible)
        companion.setStudioVisible(visible || quick != nil)
    }
    func syncStudioVisibility() {
        setStudioVisible(window.isVisible && !window.isMiniaturized && quick == nil)
    }
    @objc private func orientMini(_ item:NSMenuItem) {
        guard let raw=item.representedObject as? String,let value=MiniOrientation(rawValue:raw) else {return}
        orientation=value
        UserDefaults.standard.set(value.rawValue,forKey:"studioMiniOrientation")
        scene?.configure(mode,scale:scale,orientation:orientation,layer:desktopLayer)
        rebuild();syncControls()
    }
    @objc private func placeMini() {
        if window.isVisible || quick != nil {onChange?(mode)}
        if scene?.isPlacing == true {scene?.finishPlacement()} else {scene?.beginPlacement()}
    }
    @objc private func cancelPlacement() { scene?.cancelPlacement() }
    @objc private func resetPlacement() { scene?.resetPlacement() }
    @objc private func snapMini(_ item:NSMenuItem) {
        if let edge=item.representedObject as? String {scene?.snapPlacement(edge)}
    }
    @objc private func interactMini() {
        if window.isVisible || quick != nil {onChange?(mode)}
        if scene?.isPlacing == true {scene?.finishPlacement()}
        scene?.findPet()
    }
    @objc private func resizeMini(_ item:NSMenuItem) {
        scale=item.tag
        UserDefaults.standard.set(scale,forKey:"studioMiniScale")
        scene?.configure(mode,scale:scale,orientation:orientation,layer:desktopLayer)
        rebuild()
    }
    @objc private func selectMode(_ item:NSMenuItem) {
        guard let key=item.representedObject as? String,let next=StudioMode(rawValue:key) else {return}
        mode=next
        UserDefaults.standard.set(key,forKey:"studioDisplayMode")
        rebuild()
        configure()
        syncControls()
        onChange?(mode)
    }
    // The selector must be recognizable even when the current language is unfamiliar.
    private func languageItem() -> NSMenuItem {
        let menu = NSMenu(title:"Language / 语言")
        let root = NSMenuItem(title:menu.title,action:nil,keyEquivalent:"")
        for choice in StudioLanguage.Choice.allCases {
            let label: String
            switch choice {
            case .system: label = studioText("跟随系统", "Match System")
            case .zh: label = "简体中文"
            case .en: label = "English"
            }
            let item = menu.addItem(withTitle:label, action:#selector(selectLanguage(_:)), keyEquivalent:"")
            item.target = self
            item.representedObject = choice.rawValue
            item.state = choice == StudioLanguage.preference ? .on : .off
        }
        root.submenu = menu
        return root
    }

    @objc private func selectLanguage(_ item:NSMenuItem) {
        guard let raw = item.representedObject as? String,
              let choice = StudioLanguage.Choice(rawValue:raw),
              choice != StudioLanguage.preference else { return }
        UserDefaults.standard.set(raw, forKey: StudioLanguage.preferenceKey)
        for option in NSApp.mainMenu?.items.first(where: { $0.title == "Language / 语言" })?.submenu?.items ?? [] {
            option.state = (option.representedObject as? String) == raw ? .on : .off
        }
        let alert = NSAlert()
        alert.messageText = studioText("下次打开时切换语言", "Language changes on next launch")
        alert.informativeText = studioText(
            "请在方便时退出并重新打开霓虹工作室。当前任务不会因切换语言而中断。",
            "Quit and reopen Neon Studio when convenient. Your current work will continue until then.")
        alert.addButton(withTitle:studioText("知道了", "OK"))
        NSApp.activate(ignoringOtherApps:true)
        alert.runModal()
    }

    func popUp() {
        guard let popup=menu.copy() as? NSMenu else {return}
        popup.addItem(.separator())
        popup.addItem(languageItem())
        popup.addItem(withTitle:studioText("打开工作室", "Open Neon Studio"),action:#selector(openStudio),keyEquivalent:"").target=self
        popup.addItem(withTitle:studioText("新手引导", "Getting Started"),action:#selector(openOnboarding),keyEquivalent:"").target=self
        popup.addItem(withTitle:studioText("帮助中心", "Help Center"),action:#selector(openGuide),keyEquivalent:"").target=self
        popup.addItem(withTitle:studioText("退出霓虹工作室", "Quit Neon Studio"),action:#selector(NSApplication.terminate(_:)),keyEquivalent:"")
        popup.popUp(positioning:nil,at:NSEvent.mouseLocation,in:nil)
    }
    @objc private func openStudio() { onOpen?() }
    @objc private func openGuide() { onGuide?() }
    @objc private func openOnboarding() { onOnboarding?() }

    func configure() {
        syncStudioVisibility()
        if mode == .window {
            scene?.stop()
            scene=nil
        } else {
            if scene == nil {
                scene=DesktopScene()
                scene?.onStateChange={ [weak self] in self?.rebuild() }
                scene?.onDesktopUnavailable={ [weak self] in self?.dismissRequest() }
            }
            scene?.onOpen={ [weak self] action,key,anchor in
                guard let self else {return}
                if action.isEmpty { self.onOpen?() }
                else { self.showRequest(action,key,anchor) }
            }
            syncStudioVisibility()
            scene?.configure(mode,scale:scale,orientation:orientation,layer:desktopLayer,on:window.screen)
        }
    }
    func syncControls() {
        let title=mode == .mini ? mode.title+" · "+orientation.menuTitle : mode.title
        web.callAsyncJavaScript("window.setStudioDisplay(title,desktop)",
            arguments:["title":title,
                       "desktop":mode != .window || !companion.isHidden],in:nil,in:.page,completionHandler:nil)
    }
    func suspend(_ flag:Bool) { scene?.setSuspended(flag);companion.suspend(flag) }
    func updateCompanion(book:[String:Any],rows:[[String:Any]]) {companion.update(book:book,rows:rows)}
    #if DESKTOP_TEST
    var testScene:DesktopScene? {scene}
    var testRequest:NSPanel? {quick}
    var testCompanion:DesktopCat {companion}
    #endif
    func refreshRoster() {
        guard let scene else {return}
        let selected=mode
        web.callAsyncJavaScript("return window.studioDesktopSnapshot(mini)",arguments:["mini":selected == .mini],
            in:nil,in:.page) { [weak self,weak scene] result in
            guard self?.mode==selected,case .success(let value)=result,let roster=value as? WorkRow else {return}
            scene?.update(roster)
        }
    }
    func dismissRequest() {
        guard let panel=quick else {return}
        quick=nil
        panel.orderOut(nil)
        web.evaluateJavaScript("window.peekStudioRequest(false)")
        panel.contentView=nil
        window.contentView=web
        syncStudioVisibility()
    }
    private func showRequest(_ action:String,_ key:String,_ anchor:NSPoint) {
        if quick != nil { dismissRequest() }
        guard let scene,scene.allowsRequests,let safe=scene.screen?.visibleFrame else {return}
        let width=min(460,safe.width-20),height=min(590,safe.height-20)
        let x=max(safe.minX+10,min(anchor.x,safe.maxX-width-10))
        let y=max(safe.minY+10,min(anchor.y-height/2,safe.maxY-height-10))
        let panel=RequestPanel(contentRect:NSRect(x:x,y:y,width:width,height:height),
            styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        panel.collectionBehavior=DesktopSpacePolicy.request
        panel.hidesOnDeactivate=false
        panel.isReleasedWhenClosed=false
        panel.isOpaque=false
        panel.backgroundColor = .clear
        panel.hasShadow=true
        panel.level=desktopLayer.requestLevel
        quick=panel
        companion.setStudioVisible(true)
        web.callAsyncJavaScript("return window.peekStudioRequest(action,key)",arguments:["action":action,"key":key],
            in:nil,in:.page) { [weak self,weak panel] result in
            guard let self,let panel,self.quick === panel else {return}
            guard case .success(let ok)=result,ok as? Bool == true else { self.dismissRequest(); self.onOpen?(); return }
            self.window.orderOut(nil)
            self.scene?.setStudioVisible(false)
            self.window.contentView=nil
            panel.contentView=self.web
            panel.makeKeyAndOrderFront(nil)
            panel.makeFirstResponder(self.web)
        }
    }
}
