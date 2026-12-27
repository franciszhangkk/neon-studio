import AppKit
import WebKit

private final class DesktopBackdrop: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func toggleFullScreen(_ sender:Any?) {}
}
private final class DesktopPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
    override func toggleFullScreen(_ sender:Any?) {}
}

// Opt out of other apps' full-screen Spaces. A visibility guard below also
// covers systems that keep stationary, all-Spaces panels above full-screen.
enum DesktopSpacePolicy {
    static let overlay:NSWindow.CollectionBehavior = [.canJoinAllSpaces,.stationary,.ignoresCycle,.primary,.fullScreenPrimary,.fullScreenDisallowsTiling]
    static let request:NSWindow.CollectionBehavior = [.moveToActiveSpace,.primary,.fullScreenPrimary,.fullScreenDisallowsTiling]

    static func covered(_ screen:NSRect,safeTop:CGFloat,by windows:[[String:Any]],ownPID:Int,desktopTop:CGFloat)->Bool {
        // WindowServer uses a top-left origin; AppKit uses a bottom-left one.
        // A notched display's native full-screen content starts below its
        // safe area. Ordinary maximized windows leave the Dock/menu margins.
        let content=NSRect(x:screen.minX,y:screen.minY,width:screen.width,height:screen.height-safeTop)
        return windows.contains { item in
            guard let pid=item[kCGWindowOwnerPID as String] as? Int,pid != ownPID,
                  item[kCGWindowLayer as String] as? Int == 0,
                  (item[kCGWindowAlpha as String] as? Double ?? 1)>0.9,
                  let bounds=item[kCGWindowBounds as String] as? [String:Any],
                  let rect=CGRect(dictionaryRepresentation:bounds as CFDictionary) else {return false}
            let frame=NSRect(x:rect.minX,y:desktopTop-rect.maxY,width:rect.width,height:rect.height)
            // WindowServer can reserve one extra point below the reported
            // notch safe area; allow small display-coordinate rounding.
            return frame.insetBy(dx:-2,dy:-2).contains(content)
        }
    }
    static func covered(_ screen:NSScreen)->Bool {
        guard let top=NSScreen.screens.first?.frame.maxY,
              let windows=CGWindowListCopyWindowInfo([.optionOnScreenOnly,.excludeDesktopElements],kCGNullWindowID) as? [[String:Any]] else {return false}
        return covered(screen.frame,safeTop:screen.safeAreaInsets.top,by:windows,
                       ownPID:Int(ProcessInfo.processInfo.processIdentifier),desktopTop:top)
    }
}
private final class PlacementView: NSView {
    private var dragStart: (pointer:NSPoint,origin:NSPoint)?
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    // Track only this temporary view's own drag events. A non-key stationary
    // desktop panel must not depend on WindowServer's normal-window drag loop.
    override func mouseDown(with event: NSEvent) {
        guard let window else {return}
        dragStart=(window.convertPoint(toScreen:event.locationInWindow),window.frame.origin)
    }
    override func mouseDragged(with event: NSEvent) {
        guard let window,let start=dragStart else {return}
        let point=window.convertPoint(toScreen:event.locationInWindow)
        window.setFrameOrigin(NSPoint(x:start.origin.x+point.x-start.pointer.x,
                                      y:start.origin.y+point.y-start.pointer.y))
    }
    override func mouseUp(with event: NSEvent) { dragStart=nil }
    override func resetCursorRects() { addCursorRect(bounds,cursor:.openHand) }
    override func draw(_ dirtyRect: NSRect) {
        let border=NSBezierPath(roundedRect:bounds.insetBy(dx:2,dy:2),xRadius:10,yRadius:10)
        NSColor(srgbRed:0.4,green:1,blue:0.88,alpha:0.95).setStroke()
        border.lineWidth=2; border.stroke()
        NSColor(srgbRed:0.03,green:0.12,blue:0.17,alpha:0.98).setFill()
        NSBezierPath(roundedRect:NSRect(x:3,y:bounds.height-35,width:bounds.width-6,height:32),xRadius:7,yRadius:7).fill()
        (studioText("⠿ 拖动摆放", "⠿ Drag to move") as NSString).draw(at:NSPoint(x:12,y:bounds.height-26),withAttributes:[
            .font:NSFont.systemFont(ofSize:12,weight:.semibold),.foregroundColor:NSColor.white])
    }
}
private final class DesktopPetView: NSView {
    struct Zone {
        let part:String
        let rect:NSRect
        var path:NSBezierPath { NSBezierPath(ovalIn:rect) }
    }
    var input: (([String:Any])->Void)?
    var zones=[Zone]() { didSet { needsDisplay=true; window?.invalidateCursorRects(for:self) } }
    private var heldPart:String?, pointer:NSPoint?, totalDistance:CGFloat=0
    var isHolding:Bool {heldPart != nil}
    override var isFlipped:Bool {true}
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    private func part(at point:NSPoint)->String? { zones.first(where:{$0.path.contains(point)})?.part }
    override func hitTest(_ point:NSPoint)->NSView? { part(at:convert(point,from:superview)) == nil ? nil : self }
    override func mouseDown(with event:NSEvent) {
        let point=convert(event.locationInWindow,from:nil)
        guard let part=part(at:point) else {return}
        heldPart=part;pointer=point;totalDistance=0
        input?(["type":"down","part":part])
    }
    override func mouseDragged(with event:NSEvent) {
        guard let part=heldPart,let previous=pointer else {return}
        let point=convert(event.locationInWindow,from:nil)
        let distance=hypot(point.x-previous.x,point.y-previous.y)
        pointer=point;totalDistance+=distance
        input?(["type":"drag","part":part,"distance":Double(distance),"totalDistance":Double(totalDistance)])
    }
    override func mouseUp(with event:NSEvent) {
        guard let part=heldPart else {return}
        heldPart=nil;pointer=nil
        input?(["type":"up","part":part])
    }
    func cancel() {
        let part=heldPart ?? "back"
        heldPart=nil;pointer=nil;totalDistance=0
        input?(["type":"cancel","part":part])
    }
    override func accessibilityPerformPress() -> Bool {
        input?(["type":"down","part":"head"])
        input?(["type":"up","part":"head"])
        return true
    }
    override func resetCursorRects() {
        for zone in zones {addCursorRect(zone.rect,cursor:.pointingHand)}
    }
    override func draw(_ dirtyRect: NSRect) {
        // Only the cat's body ellipses take input. The panel's transparent
        // corners remain available to Finder and every underlying window.
        NSColor(srgbRed:0.04,green:0.16,blue:0.18,alpha:0.02).setFill()
        for zone in zones {zone.path.fill()}
    }
}

private final class DesktopPetBridge: NSObject, WKScriptMessageHandler {
    weak var scene:DesktopScene?
    init(_ scene:DesktopScene) {self.scene=scene}
    func userContentController(_ userContentController:WKUserContentController,didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame,message.name=="desktopPet" else {return}
        scene?.receivePet(message.body)
    }
}

enum StudioMode: String, CaseIterable {
    case window, city, mini
    var title: String {
        switch self {
        case .window: return studioText("窗口", "Window")
        case .city: return studioText("像素城市", "Pixel City")
        case .mini: return studioText("微缩工作室", "Mini Studio")
        }
    }
}

enum DesktopLayer: String, CaseIterable {
    case desktop, floating
    var title:String { self == .floating ? studioText("始终置顶", "Always on Top") : studioText("置于应用下方", "Behind Other Apps") }
    var shortTitle:String { self == .floating ? studioText("置顶", "On Top") : studioText("应用下方", "Behind Apps") }
    enum Surface { case artwork, prop, pet, control, placement, placementControl }
    func level(_ surface:Surface)->NSWindow.Level {
        let offset:Int
        switch surface {
        case .artwork: offset=0
        case .prop: offset=1
        case .pet: offset=2
        case .control, .placement: offset=3
        case .placementControl: offset=4
        }
        if self == .floating {return NSWindow.Level(rawValue:NSWindow.Level.floating.rawValue+offset)}
        if surface == .artwork {return NSWindow.Level(rawValue:Int(CGWindowLevelForKey(.desktopWindow))+1)}
        return NSWindow.Level(rawValue:Int(CGWindowLevelForKey(.desktopIconWindow))+offset-1)
    }
    var requestLevel:NSWindow.Level {
        self == .floating ? NSWindow.Level(rawValue:level(.placementControl).rawValue+1) : .floating
    }
    static func saved(for mode:StudioMode,in defaults:UserDefaults = .standard)->DesktopLayer {
        DesktopLayer(rawValue:defaults.string(forKey:"studioDesktopLayer."+mode.rawValue) ?? "") ?? .desktop
    }
    func save(for mode:StudioMode,in defaults:UserDefaults = .standard) {
        guard mode != .window else {return}
        defaults.set(rawValue,forKey:"studioDesktopLayer."+mode.rawValue)
    }
}

// Only the visible controls have a mouse region, in either display layer.
// Never intercept events on the screen-sized artwork view.
private final class DesktopButton: NSButton {
    var actionName="", taskKey=""
    var isBubble: Bool { !taskKey.isEmpty }
    override var isFlipped: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    override func draw(_ dirtyRect: NSRect) {
        let box=NSRect(x:1,y:isBubble ? 5 : 1,width:bounds.width-2,height:bounds.height-(isBubble ? 6 : 2))
        let path=NSBezierPath(roundedRect:box,xRadius:7,yRadius:7)
        if isBubble {
            path.move(to:NSPoint(x:box.midX-5,y:box.minY+1))
            path.line(to:NSPoint(x:box.midX,y:0))
            path.line(to:NSPoint(x:box.midX+5,y:box.minY+1))
            path.close()
        }
        let tint=contentTintColor ?? .white
        let ink=NSColor(srgbRed:0.035,green:0.08,blue:0.16,alpha:0.98)
        (isHighlighted ? NSColor.white : isBubble ? tint : ink).setFill()
        path.fill()
        (isBubble ? ink : tint).setStroke()
        path.lineWidth=1.5
        path.stroke()
        let style:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:box.width<100 ? 11.5 : 13,weight:.bold),
                                                 .foregroundColor:isBubble || isHighlighted ? ink : tint]
        let text=(isBubble ? String(title.dropFirst(2)) : title) as NSString
        let size=text.size(withAttributes:style)
        let left=round(box.midX-(size.width+(isBubble ? 17 : 0))/2)
        if isBubble {
            let symbol=actionName=="delivery" ? "envelope.fill" : "hand.raised.fill"
            let rect=NSRect(x:left,y:round(box.midY-6),width:13,height:13)
            if let icon=NSImage(systemSymbolName:symbol,accessibilityDescription:nil) {
                NSGraphicsContext.saveGraphicsState()
                NSGraphicsContext.current?.cgContext.beginTransparencyLayer(auxiliaryInfo:nil)
                icon.draw(in:rect)
                ink.setFill()
                rect.fill(using:.sourceAtop)
                NSGraphicsContext.current?.cgContext.endTransparencyLayer()
                NSGraphicsContext.restoreGraphicsState()
            }
        }
        text.draw(at:NSPoint(x:left+(isBubble ? 17 : 0),y:round(box.midY-size.height/2)),
                  withAttributes:style)
    }
}

// Decorative controls own only their visible 24-point objects. Unlike an
// NSButton tracking loop, these local events let a desktop drag cancel the
// action without activating the app or capturing input outside this view.
private final class DesktopPropButton: NSButton {
    var kind="", roomIndex=0, contextEpoch=0
    private var down:(NSPoint,Int)?, dragged=false
    #if DESKTOP_TEST
    var pointerTrace=[[String:Any]]()
    private func trace(_ type:String,_ event:NSEvent?,_ accepted:Bool=false) {
        let point=event.map{convert($0.locationInWindow,from:nil)} ?? .zero
        pointerTrace.append(["type":type,"kind":kind,"point":[point.x,point.y],"epoch":contextEpoch,"down":down != nil,"accepted":accepted])
        if pointerTrace.count>30 {pointerTrace.removeFirst()}
    }
    #endif
    override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
    func cancelPress() {down=nil;dragged=false;isHighlighted=false;needsDisplay=true}
    override func mouseDown(with event:NSEvent) {
        #if DESKTOP_TEST
        trace("down",event)
        #endif
        guard event.type == .leftMouseDown,isEnabled else {return}
        down=(convert(event.locationInWindow,from:nil),contextEpoch)
        dragged=false;isHighlighted=true;needsDisplay=true
    }
    override func mouseDragged(with event:NSEvent) {
        guard let down else {return}
        let point=convert(event.locationInWindow,from:nil)
        if hypot(point.x-down.0.x,point.y-down.0.y)>3 {dragged=true;isHighlighted=false;needsDisplay=true}
    }
    override func mouseUp(with event:NSEvent) {
        let accepted=event.type == .leftMouseUp && down?.1==contextEpoch && !dragged &&
            bounds.contains(convert(event.locationInWindow,from:nil))
        #if DESKTOP_TEST
        trace("up",event,accepted)
        #endif
        cancelPress()
        if accepted,isEnabled {sendAction(action,to:target)}
    }
    override func rightMouseDown(with event:NSEvent) {}
    override func rightMouseUp(with event:NSEvent) {}
    override func draw(_ dirtyRect:NSRect) {
        let box=bounds.insetBy(dx:1,dy:1)
        let path=NSBezierPath(roundedRect:box,xRadius:5,yRadius:5)
        let ink=NSColor(srgbRed:0.08,green:0.13,blue:0.21,alpha:0.98)
        let tint=NSColor(srgbRed:0.82,green:0.79,blue:1,alpha:1)
        (isHighlighted ? tint : ink).setFill();path.fill()
        tint.setStroke();path.lineWidth=1;path.stroke()
        if kind=="greet",let icon=NSImage(systemSymbolName:"bell.fill",accessibilityDescription:nil) {
            let rect=box.insetBy(dx:5,dy:5)
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current?.cgContext.beginTransparencyLayer(auxiliaryInfo:nil)
            icon.draw(in:rect);(isHighlighted ? ink : tint).setFill();rect.fill(using:.sourceAtop)
            NSGraphicsContext.current?.cgContext.endTransparencyLayer()
            NSGraphicsContext.restoreGraphicsState()
        } else {
            let paper=NSBezierPath(),x=box.midX,y=box.midY
            for (i,p) in [NSPoint(x:x-6,y:y+1),NSPoint(x:x-3,y:y+6),NSPoint(x:x+4,y:y+5),
                          NSPoint(x:x+7,y:y),NSPoint(x:x+3,y:y-6),NSPoint(x:x-4,y:y-5)].enumerated() {
                if i==0 {paper.move(to:p)} else {paper.line(to:p)}
            }
            paper.close();NSColor(srgbRed:0.97,green:0.94,blue:0.85,alpha:1).setFill();paper.fill()
            let folds=NSBezierPath();folds.move(to:NSPoint(x:x-3,y:y+4));folds.line(to:NSPoint(x:x+2,y:y));folds.line(to:NSPoint(x:x-2,y:y-3))
            NSColor(srgbRed:0.57,green:0.57,blue:0.62,alpha:1).setStroke();folds.lineWidth=1;folds.stroke()
        }
    }
}

final class DesktopScene: NSObject, WKNavigationDelegate, NSWindowDelegate {
    private struct AttentionID: Hashable {
        let key:String
        let kind:String
        var priority:Int {kind=="approval" ? 0 : kind=="delivery" ? 2 : 1}
    }
    private struct Attention {
        let id:AttentionID
        let room:Int
    }
    private let backdrop = DesktopBackdrop(contentRect:.zero,styleMask:.borderless,backing:.buffered,defer:false)
    private let web: WKWebView
    private var buttons=[NSPanel]()
    private var props=[NSPanel](), propsUsed=0
    private var officeEpoch=0, officeIdentity=Data()
    private var roster=Data()
    private var rooms=[WorkRow]()
    private var page=0
    private var urgent=Set<AttentionID>()
    private var mode: StudioMode = .city
    private var layer: DesktopLayer = .desktop
    private var studioVisible=false
    private var fullScreenCovered=false
    private var spaceTimer:Timer?
    private var canShow:Bool {ready && !stopped && !studioVisible && !fullScreenCovered}
    var allowsRequests:Bool {canShow && !asleep}
    var onDesktopUnavailable:(()->Void)?
    private var scale = 50
    private var orientation: MiniOrientation = .horizontal
    private var placement: MiniPlacement?
    private var editor: NSPanel?, pet: NSPanel?
    private var petEpoch=0
    private var petSnapshot=[String:Any]()
    private var editStart: (NSNumber?,MiniPlacement?)?
    private var layingOut=false
    private var capacity=3
    private var miniLayout: DesktopMiniLayout?
    private let defaults=UserDefaults.standard
    private(set) var isPlacing=false, isInteracting=false
    var onStateChange: (()->Void)?
    private var screenID: NSNumber?
    var screen: NSScreen? {
        NSScreen.screens.first { $0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber == screenID }
            ?? NSScreen.screens.first
    }
    private var ready = false, asleep = false, stopped=false
    private var state: [String:Any] = [:]
    private var last = Data()
    var onOpen: ((String,String,NSPoint)->Void)?

    override init() {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        web=WKWebView(frame:.zero,configuration:config)
        super.init()
        config.userContentController.add(DesktopPetBridge(self),name:"desktopPet")
        prepare(backdrop)
        backdrop.level=layer.level(.artwork)
        backdrop.ignoresMouseEvents=true
        backdrop.delegate=self
        web.underPageBackgroundColor = .clear
        // WebKit on macOS exposes the background setter through KVC.
        if web.responds(to:NSSelectorFromString("_setDrawsBackground:")) ||
            web.responds(to:NSSelectorFromString("setDrawsBackground:")) {
            web.setValue(false,forKey:"drawsBackground")
        }
        backdrop.contentView=web
        web.navigationDelegate=self
        NotificationCenter.default.addObserver(self,selector:#selector(screenChanged),
            name:NSApplication.didChangeScreenParametersNotification,object:nil)
        NotificationCenter.default.addObserver(self,selector:#selector(refresh),
            name:.NSProcessInfoPowerStateDidChange,object:nil)
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(spaceChanged),
            name:NSWorkspace.activeSpaceDidChangeNotification,object:nil)
        for name in [NSWorkspace.didActivateApplicationNotification,NSWorkspace.didHideApplicationNotification,NSWorkspace.didUnhideApplicationNotification] {
            NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(checkSpaceVisibility),name:name,object:nil)
        }
        // Native full-screen transitions do not reliably change presentation
        // options or send Space notifications on every macOS/display setup.
        // Read geometry only; never request screen images or window titles.
        spaceTimer=Timer.scheduledTimer(withTimeInterval:0.3,repeats:true) { [weak self] _ in self?.checkSpaceVisibility() }
        spaceTimer?.tolerance=0.1
        load()
    }
    deinit {
        spaceTimer?.invalidate()
        NotificationCenter.default.removeObserver(self)
        NSWorkspace.shared.notificationCenter.removeObserver(self)
    }
    private func prepare(_ w:NSWindow) {
        w.backgroundColor = .clear
        w.isOpaque=false
        w.hasShadow=false
        w.isReleasedWhenClosed=false
        w.hidesOnDeactivate=false
        w.collectionBehavior=DesktopSpacePolicy.overlay
    }
    private func makeButton() -> NSPanel {
        let w=DesktopPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        prepare(w)
        w.isFloatingPanel=false
        w.level=layer.level(isPlacing ? .placementControl : .control)
        let button=DesktopButton(frame:.zero)
        button.isBordered=false
        button.target=self
        button.action=#selector(open(_:))
        w.contentView=button
        return w
    }
    private func makeProp()->NSPanel {
        let panel=DesktopPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        prepare(panel);panel.isFloatingPanel=false
        // Business controls > cat body > small prop > passive desktop art.
        panel.level=layer.level(.prop)
        let button=DesktopPropButton(frame:.zero)
        button.isBordered=false;button.target=self;button.action=#selector(openProp(_:))
        panel.contentView=button
        return panel
    }
    private func invalidateOffice() {
        officeEpoch+=1;state["officeEpoch"]=officeEpoch
        for panel in props {
            let button=panel.contentView as? DesktopPropButton
            button?.cancelPress();button?.contextEpoch=officeEpoch
        }
    }
    private func showProps(_ playing:Bool) {
        for (index,panel) in props.enumerated() {
            if index<propsUsed,canPet,playing {
                if !panel.isVisible {panel.orderFrontRegardless()}
            } else {panel.orderOut(nil);(panel.contentView as? DesktopPropButton)?.cancelPress()}
        }
    }
    @objc private func openProp(_ sender:DesktopPropButton) {
        guard canPet,state["playing"] as? Bool == true,sender.window?.isVisible == true,
              sender.contextEpoch==officeEpoch,["greet","ball"].contains(sender.kind) else {return}
        var input:[String:Any]=["type":sender.kind,"epoch":officeEpoch]
        if sender.kind=="greet" {input["room"]=sender.roomIndex}
        web.callAsyncJavaScript("window.interactDesktopOffice?.(input)",arguments:["input":input],in:nil,in:.page,completionHandler:nil)
    }
    private func load() {
        guard let root=Bundle.main.resourceURL?.appendingPathComponent("Web") else {return}
        ready=false
        showProps(false)
        web.loadFileURL(root.appendingPathComponent(StudioLanguage.resource("desktop.html")),allowingReadAccessTo:root)
    }
    func webView(_ webView: WKWebView,didFinish navigation: WKNavigation!) {
        guard !stopped else {return}
        ready=true
        last=Data()
        layout()
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { endTransientModes(); load() }
    func windowDidChangeOcclusionState(_ notification: Notification) { refresh() }
    func setSuspended(_ value: Bool) {
        asleep=value
        if value { endTransientModes() }
        refresh()
    }
    private func identity(_ screen:NSScreen) -> String {
        let number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        if let number,let uuid=CGDisplayCreateUUIDFromDisplayID(number.uint32Value)?.takeRetainedValue() {
            return CFUUIDCreateString(nil,uuid) as String
        }
        return screen.localizedName
    }
    private var positionKey: String { "studioMiniPosition."+orientation.rawValue+"."+(screen.map(identity) ?? "default") }
    private func readPosition() -> MiniPlacement? {
        guard let data=defaults.data(forKey:positionKey) else {return nil}
        return try? JSONDecoder().decode(MiniPlacement.self,from:data)
    }
    private func savePosition() {
        guard let placement,let data=try? JSONEncoder().encode(placement) else {return}
        defaults.set(data,forKey:positionKey)
        defaults.set(placement.screen,forKey:"studioMiniScreen."+orientation.rawValue)
    }
    func setLayer(_ value:DesktopLayer) {
        layer=value
        state["floating"]=value == .floating
        applyLayers()
        refresh()
    }
    func setStudioVisible(_ value:Bool) {
        guard studioVisible != value else {return}
        studioVisible=value
        if value {
            if isPlacing {finishPlacement()}
            clearPet()
            hideWindows()
        }
        layout()
    }
    @objc private func checkSpaceVisibility() {
        guard !stopped,let screen else {return}
        let covered=DesktopSpacePolicy.covered(screen)
        guard fullScreenCovered != covered else {return}
        fullScreenCovered=covered
        if covered {
            if isPlacing {finishPlacement()}
            clearPet();hideWindows();onDesktopUnavailable?()
        }
        layout()
    }
    private func hideWindows() {
        for window in [backdrop]+buttons+props {window.orderOut(nil)}
        editor?.orderOut(nil)
        pet?.orderOut(nil)
    }
    private func applyLayers() {
        backdrop.level=layer.level(.artwork)
        for panel in props {panel.level=layer.level(.prop)}
        pet?.level=layer.level(.pet)
        editor?.level=layer.level(.placement)
        for panel in buttons {panel.level=layer.level(isPlacing ? .placementControl : .control)}
        #if DESKTOP_TEST
        if let testPetLevel {pet?.level=testPetLevel}
        #endif
    }
    func configure(_ mode: StudioMode,scale: Int,orientation: MiniOrientation = .horizontal,layer:DesktopLayer = .desktop,on target: NSScreen? = nil) {
        let changing=mode != self.mode || orientation != self.orientation
        if isPlacing { cancelPlacement() }
        clearPet()
        let first=page*capacity
        if changing || screenID == nil {
            let saved=defaults.string(forKey:"studioMiniScreen."+orientation.rawValue)
            let selected=mode == .mini ? NSScreen.screens.first(where:{identity($0)==saved}) ?? target ?? screen : target ?? screen
            screenID=selected?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        }
        if mode != self.mode { page=0; roster=Data(); rooms=[];urgent=[] }
        self.mode=mode
        self.scale=scale
        self.orientation=orientation
        setLayer(layer)
        if changing { placement=readPosition() }
        if mode == .mini,let screen {
            capacity=DesktopMiniLayout.make(orientation:orientation,scale:scale,safe:screen.visibleFrame.size).capacity
            page=rooms.isEmpty ? 0 : first/capacity
        } else {capacity=3}
        checkSpaceVisibility()
        if changing,let first=attentionItems().first {page=first.room/capacity}
        layout()
    }
    func stop() {
        spaceTimer?.invalidate();spaceTimer=nil
        stopped=true
        ready=false
        endTransientModes()
        web.configuration.userContentController.removeScriptMessageHandler(forName:"desktopPet")
        web.navigationDelegate=nil
        backdrop.delegate=nil
        for w in [backdrop]+buttons+props { w.orderOut(nil) }
    }
    @objc private func open(_ sender: DesktopButton) {
        if sender.actionName=="page" {
            page=(page+1)%max(1,(rooms.count+capacity-1)/capacity)
            layout()
        } else if sender.actionName=="attention" {
            if let first=attentionItems().first(where:{$0.room/capacity != page}) {
                page=first.room/capacity
                layout()
            }
        } else if sender.actionName=="petMode" {
            findPet()
        } else {
            onOpen?(sender.actionName,sender.taskKey,sender.window?.frame.origin ?? .zero)
        }
    }

    @objc private func endTransientModes() {
        if isPlacing {cancelPlacement()}
        clearPet()
        refresh()
    }
    @objc private func spaceChanged() {
        checkSpaceVisibility()
        endTransientModes()
    }
    @objc private func screenChanged() {
        endTransientModes()
        let preferred=defaults.string(forKey:"studioMiniScreen."+orientation.rawValue)
        let target=NSScreen.screens.first(where:{identity($0)==preferred}) ?? screen
        screenID=target?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        checkSpaceVisibility()
        placement=readPosition()
        layout()
    }
    func beginPlacement() {
        guard mode == .mini,canShow,!asleep,!isPlacing else {return}
        clearPet()
        editStart=(screenID,placement)
        isPlacing=true
        let panel=DesktopPanel(contentRect:backdrop.frame,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        prepare(panel)
        panel.identifier=NSUserInterfaceItemIdentifier("mini-placement")
        panel.isFloatingPanel=false
        panel.level=layer.level(.placement)
        panel.delegate=self
        let view=PlacementView(frame:NSRect(origin:.zero,size:panel.frame.size))
        for (title,action,x) in [(studioText("取消", "Cancel"),#selector(cancelPlacement),134.0),(studioText("完成", "Done"),#selector(finishPlacement),70.0)] {
            let b=NSButton(title:title,target:self,action:action)
            b.frame=NSRect(x:view.bounds.width-x,y:view.bounds.height-31,width:60,height:24)
            b.bezelStyle = .rounded
            b.autoresizingMask=[.minXMargin,.minYMargin]
            view.addSubview(b)
        }
        panel.contentView=view
        editor=panel
        panel.orderFrontRegardless()
        layout()
        onStateChange?()
    }
    private func removeEditor() {
        editor?.delegate=nil
        editor?.orderOut(nil)
        editor=nil
        isPlacing=false
        editStart=nil
    }
    @objc func finishPlacement() {
        guard isPlacing else {return}
        if let screen {
            placement=DesktopMiniLayout.placement(frame:backdrop.frame,in:screen.visibleFrame,screen:identity(screen))
            savePosition()
        }
        removeEditor()
        layout()
        onStateChange?()
    }
    @objc func cancelPlacement() {
        guard isPlacing else {return}
        if let start=editStart {screenID=start.0; placement=start.1}
        removeEditor()
        layout()
        onStateChange?()
    }
    func snapPlacement(_ edge:String) {
        guard mode == .mini,let screen else {return}
        clearPet()
        let old=DesktopMiniLayout.placement(frame:backdrop.frame,in:screen.visibleFrame,screen:identity(screen))
        placement=MiniPlacement(screen:identity(screen),x:edge=="left" ? 0 : edge=="right" ? 1 : 0.5,
                                y:edge=="bottom" ? 0 : old.y)
        if !isPlacing {savePosition()}
        layout()
    }
    func resetPlacement() {
        if isPlacing {cancelPlacement()}
        clearPet()
        defaults.removeObject(forKey:positionKey)
        placement=nil
        layout()
    }
    func windowDidMove(_ notification: Notification) {
        guard !layingOut,isPlacing,let panel=notification.object as? NSPanel,panel === editor else {return}
        moveEditor(panel.frame)
    }
    private func moveEditor(_ frame:NSRect) {
        let target=NSScreen.screens.max { a,b in
            let aa=a.frame.intersection(frame),bb=b.frame.intersection(frame)
            return max(0,aa.width)*max(0,aa.height)<max(0,bb.width)*max(0,bb.height)
        } ?? screen
        guard let target else {return}
        screenID=target.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber
        placement=DesktopMiniLayout.placement(frame:frame,in:target.visibleFrame,screen:identity(target))
        layout()
    }
    private var canPet:Bool { mode == .mini && canShow && !asleep && !isPlacing }
    private func clearPet(invalidate:Bool=true) {
        let existed=pet != nil
        (pet?.contentView as? DesktopPetView)?.cancel()
        pet?.orderOut(nil);pet=nil;petSnapshot=[:]
        if invalidate {
            petEpoch+=1
            invalidateOffice()
            state["petEpoch"]=petEpoch
            last=Data()
        }
        if existed {onStateChange?()}
    }
    func findPet() {
        guard canPet else {return}
        web.evaluateJavaScript("window.findDesktopPet?.()",completionHandler:nil)
    }
    private func petInput(_ input:[String:Any]) {
        guard ready,!stopped else {return}
        web.callAsyncJavaScript("window.interactDesktopPet?.(input)",arguments:["input":input],in:nil,in:.page,completionHandler:nil)
    }
    fileprivate func receivePet(_ body:Any) {
        guard let payload=body as? [String:Any],let epoch=payload["epoch"] as? Int,epoch==petEpoch else {return}
        guard canPet,state["playing"] as? Bool == true,payload["visible"] as? Bool == true else {
            clearPet(invalidate:false)
            return
        }
        func rect(_ value:Any?)->NSRect? {
            guard let numbers=value as? [NSNumber],numbers.count==4 else {return nil}
            let v=numbers.map(\.doubleValue)
            guard v.allSatisfy(\.isFinite),v[2]>0,v[3]>0 else {return nil}
            return NSRect(x:v[0],y:v[1],width:v[2],height:v[3])
        }
        guard let r=rect(payload["rect"]),r.width<=128,r.height<=128,r.width*r.height<=12000,
              NSRect(origin:.zero,size:backdrop.frame.size).insetBy(dx:-1,dy:-1).contains(r),
              let rawZones=payload["zones"] as? [[String:Any]],(1...4).contains(rawZones.count) else {
            clearPet(invalidate:false);return
        }
        var zones=[DesktopPetView.Zone](),parts=Set<String>()
        for raw in rawZones {
            guard let part=raw["part"] as? String,["head","back","paw","tail"].contains(part),!parts.contains(part),
                  raw["shape"] == nil || raw["shape"] as? String == "ellipse",
                  let z=rect(raw["rect"]),NSRect(origin:.zero,size:r.size).contains(z) else {
                clearPet(invalidate:false);return
            }
            zones.append(DesktopPetView.Zone(part:part,rect:z));parts.insert(part)
        }
        let created=pet == nil
        if created {
            let panel=DesktopPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
            prepare(panel)
            panel.identifier=NSUserInterfaceItemIdentifier("mini-pet")
            panel.isFloatingPanel=false
            panel.level=layer.level(.pet)
            #if DESKTOP_TEST
            if let testPetLevel {panel.level=testPetLevel}
            #endif
            let view=DesktopPetView()
            view.input={ [weak self] input in self?.petInput(input) }
            view.setAccessibilityElement(true)
            view.setAccessibilityRole(.button)
            panel.contentView=view
            pet=panel
        }
        guard let panel=pet,let view=panel.contentView as? DesktopPetView else {return}
        // Once a stroke begins its tiny receiver stays under the pointer until
        // mouse-up; queued walking frames cannot pull it away during rubbing.
        if !view.isHolding {
            let frame=backdrop.frame
            panel.setFrame(NSRect(x:frame.minX+r.minX,y:frame.maxY-r.maxY,width:r.width,height:r.height),display:true)
            view.zones=zones
            petSnapshot=payload
        }
        let label=String((payload["label"] as? String ?? studioText("猫咪", "Cat")).prefix(80))
        view.toolTip=studioText("摸头蹭蹭 · 揉背呼噜 · 点爪击掌 · 点尾甩尾；按住来回揉", "Pet the head, rub the back, tap a paw for a high five, or tickle the tail. Hold and drag to keep petting.")
        view.setAccessibilityLabel(label+studioText("，可摸头、揉背、碰爪和轻点尾巴", ". Pet the head, rub the back, touch a paw, or tap the tail."))
        panel.orderFrontRegardless()
        if created {onStateChange?()}
    }

    private func attentionItems()->[Attention] {
        var seen=Set<AttentionID>()
        return rooms.enumerated().flatMap { index,room in
            (room["team"] as? [WorkRow] ?? []).compactMap { actor -> Attention? in
                guard let key=actor["key"] as? String,!key.isEmpty else {return nil}
                let state=actor["state"] as? String ?? ""
                let kind:String
                switch state {
                case "waiting":
                    let value=actor["attention"] as? String ?? "confirm"
                    kind=["approval","input","confirm"].contains(value) ? value : "confirm"
                case "meeting","delivery":kind=state
                default:return nil
                }
                let id=AttentionID(key:key,kind:kind)
                guard seen.insert(id).inserted else {return nil}
                return Attention(id:id,room:index)
            }
        }
    }

    private func attentionSummary(_ items:[Attention])->String {
        let groups:[(String,Set<String>)]=[(studioText("待审批", "awaiting approval"),["approval"]),(studioText("待回应", "awaiting a reply"),["input","confirm"]),
                                         (studioText("会议确认", "meeting invites"),["meeting"]),(studioText("待查收", "ready to review"),["delivery"])]
        return groups.compactMap { label,kinds in
            let count=items.filter{kinds.contains($0.id.kind)}.count
            return count>0 ? studioText("\(count) 项\(label)", "\(count) \(label)") : nil
        }.joined(separator:" · ")
    }

    func update(_ model:WorkRow) {
        guard let data=try? JSONSerialization.data(withJSONObject:model,options:.sortedKeys),data != roster else {return}
        let hadVisibleAttention=attentionItems().contains{$0.room/capacity==page}
        roster=data
        rooms=model["rooms"] as? [WorkRow] ?? []
        state["manager"]=model["manager"]
        state["prefs"]=model["prefs"]
        // The roster already sorts employees and office wings by attention
        // priority. Compare identities AND semantic states: an approval can
        // replace a question, or a delivery can arrive without changing totals.
        // Routine text updates must not undo the user's manual paging.
        let items=attentionItems(),next=Set(items.map(\.id))
        let fresh=items.filter{!urgent.contains($0.id)}.min {
            $0.id.priority == $1.id.priority ? $0.room < $1.room : $0.id.priority < $1.id.priority
        }
        if let fresh {page=fresh.room/capacity}
        else if next != urgent,hadVisibleAttention,!items.contains(where:{$0.room/capacity==page}),let first=items.first {
            page=first.room/capacity
        }
        urgent=next
        if page*capacity>=rooms.count { page=0 }
        layout()
    }

    @objc private func layout() {
        guard !layingOut,let screen else {return}
        layingOut=true
        defer {layingOut=false}
        let full=screen.frame, safe=screen.visibleFrame, mini=mode == .mini
        var room:NSRect,frame:NSRect
        if mini {
            let geometry=DesktopMiniLayout.make(orientation:orientation,scale:scale,safe:safe.size)
            if capacity != geometry.capacity {page=page*capacity/geometry.capacity}
            capacity=geometry.capacity
            miniLayout=geometry
            frame=DesktopMiniLayout.frame(size:geometry.size,in:safe,placement:placement,orientation:orientation)
            room=frame
            state["miniLayout"]=geometry.json
        } else {
            miniLayout=nil;capacity=3
            state.removeValue(forKey:"miniLayout")
            let ratio:CGFloat=616/1254
            let width=floor(min(max(min(530,safe.width*0.8),safe.width*0.64),safe.height*0.65/ratio))
            room=NSRect(x:round(safe.midX-width/2),y:max(safe.minY+12,full.minY+round(full.height*0.14)),width:width,height:round(width*ratio))
            frame=full
        }
        if page*capacity>=rooms.count {page=0}
        let width=room.width,height=room.height
        let previousFrame=backdrop.frame
        backdrop.setFrame(frame,display:true)
        frame=backdrop.frame
        if previousFrame != frame { clearPet() }
        if mini {room=frame}
        state["room"]=[room.minX-frame.minX,frame.maxY-room.maxY,room.width,room.height]
        state["mini"]=mini
        state["orientation"]=orientation.rawValue
        isInteracting=canPet
        state["interacting"]=isInteracting
        state["petEpoch"]=petEpoch
        let pages=max(1,(rooms.count+capacity-1)/capacity)
        var used=0
        let mint=NSColor(srgbRed:0.37,green:1,blue:0.88,alpha:1)
        let gold=NSColor(srgbRed:1,green:0.83,blue:0.36,alpha:1)
        func button(_ title:String,_ x:CGFloat,_ bottom:CGFloat,_ w:CGFloat,_ action:String="",_ key:String="",_ hint:String="") {
            if used==buttons.count { buttons.append(makeButton()) }
            let panel=buttons[used]
            used+=1
            guard let b=panel.contentView as? DesktopButton else {return}
            b.title=title
            b.actionName=action
            b.taskKey=key
            b.contentTintColor=action=="attention" || (!key.isEmpty && action != "delivery") ? gold : mint
            b.toolTip=hint.isEmpty ? nil : hint
            b.setAccessibilityLabel(hint.isEmpty ? title : hint)
            panel.setFrame(NSRect(x:round(x-w/2),y:round(bottom),width:w,height:32),display:true)
            b.needsDisplay=true
        }
        let hiddenItems=attentionItems().filter{$0.room/capacity != page}
        let hidden=hiddenItems.count
        state["pageIndex"]=page
        state["pageCount"]=pages
        state["hiddenAttentionCount"]=hidden
        if let geometry=miniLayout {
            let total:CGFloat=pages>1 ? 222 : 164
            let start=frame.midX-total/2,bottom=frame.maxY-geometry.controlY-32
            button(studioText("工作室 ↗", "Studio ↗"),start+50,bottom,100)
            var next=start+104
            if pages>1 {
                button("\(page+1)/\(pages) ›",next+27,bottom,54,"page","",studioText("项目翻页 · 第 \(page+1)/\(pages) 页", "Projects · Page \(page+1) of \(pages)"))
                next+=58
            }
            button(studioText("找猫", "Cat"),next+30,bottom,60,"petMode","",studioText("猫咪会到处走走；点它的头、背、爪和尾巴，或按住轻轻揉", "Find the cat, then tap its head, back, paw, or tail. Hold and drag to pet it."))
            if let first=hiddenItems.first {
                // Keep paging and attention navigation separate, so ordinary
                // offices stay reachable even when alerts span several pages.
                // Keep the badge left of both roof stops and the cat's largest
                // rendered bounds (128 * .64), including a touch-zone gap.
                // Narrow towers use a shorter label; accessibility keeps the
                // full count and breakdown without enlarging the hit area.
                let width=geometry.attentionWidth
                let title=width>=116 ? studioText("还有 \(hidden) 项待处理 ›", "\(hidden) more alerts ›") : width>=70 ? studioText("\(hidden) 待处理 ›", "\(hidden) alerts ›") : width>=42 ? "✋ \(hidden)" : "\(hidden)"
                let hint=studioText("当前页外还有 ", "Other pages · ")+attentionSummary(hiddenItems)+studioText("；点击查看第 \(first.room/capacity+1) 页", ". Click to view page \(first.room/capacity+1).")
                button(title,frame.minX+8+width/2,frame.maxY-40,width,"attention","",hint)
            }
        } else {
            button(studioText("进入工作室 ›", "Open Studio ›"),room.minX+width*0.5,room.maxY+7,116)
        }
        if pages>1 && !mini {
            let prefix=hidden>0 ? "✋ " : studioText("项目 ", "Projects ")
            button(prefix+"\(page+1)/\(pages)  ›",room.minX+width*0.23,room.maxY+5,108,"page")
        }
        var rendered=[WorkRow]()
        for (col,var project) in rooms.dropFirst(page*capacity).prefix(capacity).enumerated() {
            var team=project["team"] as? [WorkRow] ?? []
            for i in team.indices {
                // The passive web view only receives display fields, never routing IDs.
                let key=team[i].removeValue(forKey:"key") as? String ?? ""
                let p=team[i]
                guard let action=p["state"] as? String,action != "working",!key.isEmpty else {continue}
                let name=p["name"] as? String ?? "", label=p["label"] as? String ?? ""
                let x:CGFloat,bottom:CGFloat,w:CGFloat
                if let geometry=miniLayout {
                    let r=geometry.rooms[col]
                    let anchor=DesktopMiniLayout.anchors(in:r,seat:i%2).bubble
                    x=frame.minX+anchor.x
                    bottom=frame.maxY-anchor.y
                    w=floor(min(134,r.width*0.46))
                } else {
                    x=room.minX+width*(CGFloat(col*418)+(i%2==0 ? 110 : 308))/1254
                    bottom=room.maxY-height*(i<2 ? 0.625 : 0.37)
                    w=floor(min(134,width*0.15))
                }
                let mark=action=="delivery" ? "✉ " : "✋ "
                let text=mark+name+" · "+label
                let font=NSFont.systemFont(ofSize:w<102 ? 11.5 : 13,weight:.bold)
                let fits=(text as NSString).size(withAttributes:[.font:font]).width<=w-9
                let title=project["title"] as? String ?? ""
                button(fits ? text : mark+label,x,bottom,w,action,key,title+" · "+name+" · "+label)
            }
            project["team"]=team
            rendered.append(project)
        }
        state["rooms"]=rendered
        // Text progress does not restart a wave. A new visible employee,
        // task state, page, or layout invalidates any old cosmetic callbacks.
        let people=rooms.dropFirst(page*capacity).prefix(capacity).map { room -> [String:Any] in
            ["title":room["title"] ?? "", "wing":room["wing"] ?? 0,
             "team":(room["team"] as? [WorkRow] ?? []).map {[$0["key"] ?? "",$0["state"] ?? ""]}]
        }
        if let identity=try? JSONSerialization.data(withJSONObject:["page":page,"people":people],options:.sortedKeys),identity != officeIdentity {
            officeIdentity=identity;invalidateOffice()
        }
        propsUsed=0
        if let geometry=miniLayout {
            func prop(_ kind:String,_ rect:NSRect,_ index:Int,_ hint:String) {
                if propsUsed==props.count {props.append(makeProp())}
                let panel=props[propsUsed];propsUsed+=1
                guard let button=panel.contentView as? DesktopPropButton else {return}
                button.kind=kind;button.roomIndex=index;button.contextEpoch=officeEpoch
                button.title=kind=="greet" ? studioText("敲窗招呼", "Say Hi") : studioText("纸球逗猫", "Toss a Ball")
                button.toolTip=hint;button.setAccessibilityLabel(hint)
                panel.identifier=NSUserInterfaceItemIdentifier("mini-"+kind+"-"+String(index))
                panel.setFrame(NSRect(x:round(frame.minX+rect.minX),y:round(frame.maxY-rect.maxY),width:rect.width,height:rect.height),display:true)
                button.needsDisplay=true
            }
            for (index,room) in rendered.enumerated() where !(room["team"] as? [WorkRow] ?? []).isEmpty {
                prop("greet",DesktopMiniLayout.greet(in:geometry.rooms[index]),index,studioText("敲窗招呼 · ", "Say hi · ")+(room["title"] as? String ?? studioText("办公室", "Office"))+studioText(" · 同事会抬头回应你", " · Knock to get a wave back"))
            }
            prop("ball",geometry.toy,0,studioText("纸球逗猫 · 轻点丢一颗纸球，让猫咪在身边追着玩", "Toss a paper ball for the cat to chase"))
        }
        state["officeEpoch"]=officeEpoch
        state["waiting"] = urgent.contains{$0.kind != "delivery"}
        if let editor {editor.setFrame(frame,display:true)}
        guard canShow else {hideWindows();refresh();return}
        if !backdrop.isVisible { backdrop.orderFrontRegardless() }
        for (index,panel) in buttons.enumerated() {
            panel.level=layer.level(isPlacing ? .placementControl : .control)
            if index>=used {panel.orderOut(nil)}
            else if !panel.isVisible { panel.orderFrontRegardless() }
        }
        refresh()
    }

    #if DESKTOP_TEST
    var testBackdrop:NSWindow {backdrop}
    var testWeb:WKWebView {web}
    var testButtons:[NSPanel] {buttons}
    var testProps:[NSPanel] {props}
    var testPropPointerTrace:[[String:Any]] {props.flatMap{($0.contentView as? DesktopPropButton)?.pointerTrace ?? []}}
    var testEditor:NSPanel? {editor}
    var testPet:NSPanel? {pet}
    var testPetSnapshot:[String:Any] {petSnapshot}
    var testPetZones:[[String:Any]] {petSnapshot["zones"] as? [[String:Any]] ?? []}
    var testPetLevel:NSWindow.Level? {didSet {if let testPetLevel {pet?.level=testPetLevel}}}
    var testState:[String:Any] {state}
    var testReady:Bool {ready}
    func testMoveEditor(to origin:NSPoint) {
        guard let editor else {return}
        editor.setFrameOrigin(origin)
        moveEditor(editor.frame)
    }
    #endif

    @objc private func refresh() {
        isInteracting=canPet
        guard ready,!stopped,state["room"] != nil else {return}
        let playing = canShow && !asleep && backdrop.occlusionState.contains(.visible)
        if !playing || !canPet {if pet != nil {clearPet()}}
        state["playing"]=playing
        state["interacting"]=isInteracting
        state["petEpoch"]=petEpoch
        state["officeEpoch"]=officeEpoch
        showProps(playing)
        state["lowPower"]=ProcessInfo.processInfo.isLowPowerModeEnabled
        guard let data=try? JSONSerialization.data(withJSONObject:state,options:.sortedKeys),data != last else {return}
        last=data
        web.callAsyncJavaScript("window.paintDesktop(scene)",arguments:["scene":state],in:nil,in:.page) { [weak self] result in
            if case .failure=result {self?.last=Data()}
        }
    }
}
