import AppKit
import WebKit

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
    private var menu=NSMenu(title:"显示")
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
            guard let url=Bundle.main.resourceURL?.appendingPathComponent("Web/"+script+".js"),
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
        let catItem=NSMenuItem(title:"桌面猫",action:nil,keyEquivalent:"")
        catItem.submenu=companion.makeMenu();menu.addItem(catItem)
        if mode == .mini {
            menu.addItem(.separator())
            for direction in MiniOrientation.allCases {
                let item=menu.addItem(withTitle:direction.title,action:#selector(orientMini(_:)),keyEquivalent:"")
                item.target=self
                item.representedObject=direction.rawValue
                item.state=direction == orientation ? .on : .off
            }
            menu.addItem(.separator())
            menu.addItem(withTitle:scene?.isPlacing == true ? "完成并锁定位置" : "调整位置…",
                         action:#selector(placeMini),keyEquivalent:"").target=self
            if scene?.isPlacing == true {
                menu.addItem(withTitle:"取消位置调整",action:#selector(cancelPlacement),keyEquivalent:"").target=self
            }
            let anchors=NSMenu(title:"快速摆放")
            let anchorItem=NSMenuItem(title:anchors.title,action:nil,keyEquivalent:"")
            anchorItem.submenu=anchors;menu.addItem(anchorItem)
            for (title,edge) in [("贴左侧","left"),("贴右侧","right"),("放到底部","bottom")] {
                let item=anchors.addItem(withTitle:title,action:#selector(snapMini(_:)),keyEquivalent:"")
                item.target=self;item.representedObject=edge
            }
            anchors.addItem(withTitle:"恢复默认位置",action:#selector(resetPlacement),keyEquivalent:"").target=self
            let sizes=NSMenu(title:"微缩工作室大小")
            let sizeItem=NSMenuItem(title:sizes.title,action:nil,keyEquivalent:"")
            menu.addItem(sizeItem)
            sizeItem.submenu=sizes
            for (title,value) in [("小",38),("中",50),("大",62)] {
                let item=sizes.addItem(withTitle:title,action:#selector(resizeMini(_:)),keyEquivalent:"")
                item.target=self
                item.tag=value
                item.state=value == scale ? .on : .off
            }
            menu.addItem(.separator())
            menu.addItem(withTitle:"找找猫咪",action:#selector(interactMini),keyEquivalent:"").target=self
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
    func popUp() {
        guard let popup=menu.copy() as? NSMenu else {return}
        popup.addItem(.separator())
        popup.addItem(withTitle:"打开工作室",action:#selector(openStudio),keyEquivalent:"").target=self
        popup.addItem(withTitle:"新手引导",action:#selector(openOnboarding),keyEquivalent:"").target=self
        popup.addItem(withTitle:"帮助中心",action:#selector(openGuide),keyEquivalent:"").target=self
        popup.addItem(withTitle:"退出霓虹工作室",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"")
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
        let title=mode == .mini ? mode.title+" · "+orientation.title : mode.title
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
