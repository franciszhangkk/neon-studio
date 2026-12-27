import AppKit
import WebKit

private final class CompanionPanel:NSPanel {
    override var canBecomeKey:Bool {false}
    override var canBecomeMain:Bool {false}
    override func toggleFullScreen(_ sender:Any?) {}
}

private final class CompanionTouch:NSView {
    weak var cat:DesktopCat?
    private var tracking:NSTrackingArea?
    private var down:NSPoint?,moved=false
    override var isFlipped:Bool {true}
    override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
    override func updateTrackingAreas() {
        if let tracking {removeTrackingArea(tracking)}
        tracking=NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.activeAlways,.inVisibleRect],owner:self)
        addTrackingArea(tracking!);super.updateTrackingAreas()
    }
    override func mouseEntered(with event:NSEvent) {cat?.hover(true)}
    override func mouseExited(with event:NSEvent) {cat?.hover(false)}
    override func mouseDown(with event:NSEvent) {
        down=NSEvent.mouseLocation;moved=false;cat?.hover(true)
    }
    override func mouseDragged(with event:NSEvent) {
        guard let start=down else {return}
        let point=NSEvent.mouseLocation
        if moved || hypot(point.x-start.x,point.y-start.y)>4 {
            moved=true;cat?.drag(by:NSPoint(x:point.x-start.x,y:point.y-start.y));down=point
        }
    }
    override func mouseUp(with event:NSEvent) {
        down=nil
        if moved {cat?.finishDrag()}
        else if event.clickCount>=2 {cat?.open()}
        else {
            let point=convert(event.locationInWindow,from:nil)
            cat?.touch(at:point)
        }
    }
    override func rightMouseDown(with event:NSEvent) {cat?.popUp(event,in:self)}
    override func accessibilityPerformPress()->Bool {cat?.touch("head");return true}
    override func resetCursorRects() {addCursorRect(bounds,cursor:.pointingHand)}
    override func draw(_ dirtyRect:NSRect) {
        // The art is click-through. Only the cat's body has a native input
        // region; transparent window corners keep passing through to apps.
        NSColor(srgbRed:0.1,green:0.2,blue:0.2,alpha:0.02).setFill()
        NSBezierPath(ovalIn:NSRect(x:13,y:26,width:85,height:56)).fill()
    }
}

private final class CompanionBubble:NSButton {
    var hover:((Bool)->Void)?
    private var tracking:NSTrackingArea?
    override func acceptsFirstMouse(for event:NSEvent?)->Bool {true}
    override func updateTrackingAreas() {
        if let tracking {removeTrackingArea(tracking)}
        tracking=NSTrackingArea(rect:bounds,options:[.mouseEnteredAndExited,.activeAlways,.inVisibleRect],owner:self)
        addTrackingArea(tracking!);super.updateTrackingAreas()
    }
    override func mouseEntered(with event:NSEvent) {hover?(true)}
    override func mouseExited(with event:NSEvent) {hover?(false)}
    override func draw(_ dirtyRect:NSRect) {
        let rect=bounds.insetBy(dx:1,dy:1),path=NSBezierPath(roundedRect:rect,xRadius:10,yRadius:10)
        NSColor(srgbRed:0.06,green:0.13,blue:0.21,alpha:0.97).setFill();path.fill()
        NSColor(srgbRed:0.45,green:0.95,blue:0.83,alpha:1).setStroke();path.lineWidth=1;path.stroke()
        let style:[NSAttributedString.Key:Any]=[.font:NSFont.systemFont(ofSize:11,weight:.semibold),.foregroundColor:NSColor.white]
        let text=title as NSString,size=text.size(withAttributes:style)
        text.draw(at:NSPoint(x:(bounds.width-size.width)/2,y:(bounds.height-size.height)/2),withAttributes:style)
    }
}

final class DesktopCat:NSObject,WKNavigationDelegate {
    static let names:[(String,String)]=[("orange",studioText("年糕", "Mochi")),("tux",studioText("黑豆", "Bean")),("cream",studioText("奶糖", "Toffee")),("smoke",studioText("墨鱼", "Inky")),("calico",studioText("花卷", "Bun")),("snowball",studioText("雪球", "Snowball")),("tabby",studioText("松饼", "Muffin")),("lihua",studioText("皮蛋", "Pepper")),("maine",studioText("雪糕", "Sundae")),("cindy",studioText("cindy", "Cindy"))]
    private let defaults:UserDefaults
    private let art:CompanionPanel,input:CompanionPanel,bubble:CompanionPanel
    private let web:WKWebView,touchView=CompanionTouch(),bubbleButton=CompanionBubble()
    private var timer:Timer?,sound:NSSound?
    private var ready=false,bookReady=false,stopped=false,suspended=false,studioVisible=true,hovered=false
    private var available=[String:String](),selected:String
    private var inbox=DesktopCatInbox()
    private var anchor=NSPoint.zero,position=NSPoint.zero,targetX:CGFloat=0
    private var screenID:String?,phase="idle",right=true,lastPaint=Data()
    private var lastTick=ProcessInfo.processInfo.systemUptime,restUntil:Double=0,touchUntil:Double=0
    private var soundCount=0
    var onOpen:((String,String)->Void)?
    var onReveal:(()->Void)?
    var onChange:(()->Void)?
    var onShop:(()->Void)?
    var isHidden:Bool {defaults.bool(forKey:"desktopCatHidden")}
    var muted:Bool {defaults.bool(forKey:"desktopCatMuted")}
    private var visible:Bool {ready && bookReady && !stopped && !suspended && !studioVisible && !isHidden}
    private var screen:NSScreen {NSScreen.screens.first(where:{Self.identity($0)==screenID}) ?? NSScreen.screens[0]}
    private var safe:NSRect {screen.visibleFrame}
    private var reduced:Bool {NSWorkspace.shared.accessibilityDisplayShouldReduceMotion}
    private static func identity(_ screen:NSScreen)->String {
        guard let number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
              let uuid=CGDisplayCreateUUIDFromDisplayID(number.uint32Value)?.takeRetainedValue() else {return screen.localizedName}
        return CFUUIDCreateString(nil,uuid) as String
    }
    private static func panel(_ level:Int)->CompanionPanel {
        let window=CompanionPanel(contentRect:.zero,styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        window.backgroundColor = .clear;window.isOpaque=false;window.hasShadow=false
        window.isReleasedWhenClosed=false;window.hidesOnDeactivate=false;window.isFloatingPanel=false
        window.collectionBehavior=[.canJoinAllSpaces,.stationary,.ignoresCycle,.fullScreenAuxiliary,.fullScreenDisallowsTiling]
        window.level=NSWindow.Level(rawValue:NSWindow.Level.floating.rawValue+level)
        return window
    }
    init(defaults:UserDefaults = .standard) {
        self.defaults=defaults
        selected=defaults.string(forKey:"desktopCatSelected") ?? "orange"
        art=Self.panel(0);input=Self.panel(1);bubble=Self.panel(2)
        let config=WKWebViewConfiguration();config.websiteDataStore = .nonPersistent()
        web=WKWebView(frame:NSRect(x:0,y:0,width:112,height:92),configuration:config)
        super.init()
        web.navigationDelegate=self;web.underPageBackgroundColor = .clear
        web.setValue(false,forKey:"drawsBackground")
        art.contentView=web;art.ignoresMouseEvents=true
        touchView.cat=self;touchView.setAccessibilityRole(.button)
        touchView.setAccessibilityLabel(studioText("桌面猫咪，单击摸摸，双击打开工作室，拖动调整位置，右键显示菜单", "Desktop cat. Click to pet, double-click to open the studio, drag to move, or right-click for options."))
        input.contentView=touchView
        bubbleButton.isBordered=false;bubbleButton.target=self;bubbleButton.action=#selector(openNotice)
        bubbleButton.hover={ [weak self] value in self?.hover(value) };bubble.contentView=bubbleButton
        screenID=defaults.string(forKey:"desktopCatScreen")
        restorePosition()
        NotificationCenter.default.addObserver(self,selector:#selector(screensChanged),name:NSApplication.didChangeScreenParametersNotification,object:nil)
        NSWorkspace.shared.notificationCenter.addObserver(self,selector:#selector(spaceChanged),name:NSWorkspace.activeSpaceDidChangeNotification,object:nil)
        timer=Timer(timeInterval:1.0/30,repeats:true) { [weak self] _ in self?.tick() }
        RunLoop.main.add(timer!,forMode:.common)
        if let root=Bundle.main.resourceURL?.appendingPathComponent("Web") {
            web.loadFileURL(root.appendingPathComponent(StudioLanguage.resource("desktopCat.html")),allowingReadAccessTo:root)
        }
    }
    deinit {timer?.invalidate();NotificationCenter.default.removeObserver(self);NSWorkspace.shared.notificationCenter.removeObserver(self)}
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!) {ready=true;lastPaint=Data();refresh()}
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView) {ready=false;refresh();webView.reload()}
    func update(book:[String:Any],rows:[[String:Any]]) {
        let ids=Set(book["desktopCats"] as? [String] ?? ["orange"])
        let name=(book["leisure"] as? [String:Any])?["catName"] as? String
        let choices=Dictionary(uniqueKeysWithValues:Self.names.filter{ids.contains($0.0)}.map{($0.0,$0.0=="orange" ? (name ?? $0.1):$0.1)})
        let changed=available != choices
        available=choices;bookReady=true
        if available[selected]==nil {selected="orange";defaults.set(selected,forKey:"desktopCatSelected")}
        let now=ProcessInfo.processInfo.systemUptime
        if inbox.update(DesktopCatInbox.collect(book:book,rows:rows),now:now,audible:visible && !muted) {
            restUntil=now+8;targetX=position.x;phase="idle"
        }
        refresh()
        if changed {onChange?()}
    }
    func setStudioVisible(_ value:Bool) {studioVisible=value;refresh()}
    func suspend(_ value:Bool) {suspended=value;lastTick=ProcessInfo.processInfo.systemUptime;refresh()}
    func stop() {stopped=true;timer?.invalidate();timer=nil;refresh();web.navigationDelegate=nil}
    private func refresh() {
        if !visible {
            for window in [art,input,bubble] {window.orderOut(nil)}
            inbox.silence();sound?.stop();hovered=false
        } else {placeWindows()}
        paint()
    }
    private func paint() {
        guard ready else {return}
        let state:[String:Any]=["coat":selected,"phase":phase,"right":right ? 1:0,"playing":visible,"reduced":reduced]
        guard let data=try? JSONSerialization.data(withJSONObject:state,options:.sortedKeys),data != lastPaint else {return}
        lastPaint=data
        web.callAsyncJavaScript("window.paintDesktopCat(state)",arguments:["state":state],in:nil,in:.page) { [weak self] result in
            if case .failure=result {self?.lastPaint=Data()}
        }
    }
    private func restorePosition() {
        let area=safe
        let x=defaults.object(forKey:"desktopCatX") as? Double ?? 0.88
        let y=defaults.object(forKey:"desktopCatY") as? Double ?? 0.03
        anchor=NSPoint(x:area.minX+max(0,min(1,x))*(area.width-112),y:area.minY+max(0,min(1,y))*(area.height-132))
        position=anchor;targetX=anchor.x;restUntil=ProcessInfo.processInfo.systemUptime+4
    }
    private func clamp(_ point:NSPoint)->NSPoint {
        let area=safe
        return NSPoint(x:max(area.minX,min(point.x,area.maxX-112)),y:max(area.minY,min(point.y,area.maxY-132)))
    }
    private func placeWindows() {
        position=clamp(position)
        let rect=NSRect(origin:position,size:NSSize(width:112,height:92))
        for window in [art,input] {window.setFrame(rect,display:true);if !window.isVisible {window.orderFrontRegardless()}}
        if inbox.notices.isEmpty {bubble.orderOut(nil)}
        else {
            let label = inbox.label(english:StudioLanguage.english)
            bubbleButton.title=label+"  ›"
            bubbleButton.setAccessibilityLabel(label+studioText("，打开工作室处理", ". Open Neon Studio to review."))
            let width=min(198,max(112,CGFloat(label.count)*12+26))
            let x=max(safe.minX,min(position.x+56-width/2,safe.maxX-width))
            bubble.setFrame(NSRect(x:x,y:position.y+86,width:width,height:30),display:true)
            if !bubble.isVisible {bubble.orderFrontRegardless()}
        }
    }
    private func tick() {
        let now=ProcessInfo.processInfo.systemUptime,dt=min(0.1,max(0,now-lastTick));lastTick=now
        guard visible else {return}
        if inbox.takeSound(now:now,audible:!muted) {meow()}
        // Moving from the bubble onto the cat can deliver exit/enter events
        // in either order. The current local pointer position keeps it still.
        let pointer=NSEvent.mouseLocation
        let near=hovered || [input,bubble].contains{$0.isVisible && $0.frame.contains(pointer)}
        if !near && now>=touchUntil && !reduced {
            if abs(targetX-position.x)>0.5 {
                right=targetX>position.x
                let step=min(abs(targetX-position.x),CGFloat(dt)*(phase=="run" ? 62:26))
                position.x+=right ? step:-step
                if abs(targetX-position.x)<=0.5 {restUntil=now+Double.random(in:4...10);phase=["idle","lick","sleep"].randomElement()!}
                placeWindows()
            } else if now>=restUntil {
                targetX=clamp(NSPoint(x:anchor.x+CGFloat.random(in:-90...90),y:anchor.y)).x
                phase=Bool.random() ? "walk":"run"
            }
        } else if near && now>=touchUntil && (phase=="walk" || phase=="run") {phase="idle";targetX=position.x;restUntil=now+3}
        if now>=touchUntil && ["head","back","paw","tail","play"].contains(phase) {phase="idle";restUntil=now+4}
        paint()
    }
    func hover(_ flag:Bool) {hovered=flag}
    func touch(at point:NSPoint) {
        let x=right ? point.x:112-point.x
        touch(point.y>70 ? "paw":x<30 ? "tail":point.y<55 ? "head":"back")
    }
    func touch(_ part:String) {guard visible else {return};phase=part;targetX=position.x;touchUntil=ProcessInfo.processInfo.systemUptime+2;paint()}
    func drag(by delta:NSPoint) {
        let point=NSPoint(x:position.x+delta.x,y:position.y+delta.y)
        if let target=NSScreen.screens.first(where:{$0.frame.contains(NSPoint(x:point.x+56,y:point.y+46))}) {screenID=Self.identity(target)}
        position=clamp(point);anchor=position;targetX=position.x;phase="idle";placeWindows();paint()
    }
    func finishDrag() {
        anchor=position;targetX=position.x
        defaults.set(Self.identity(screen),forKey:"desktopCatScreen")
        defaults.set((anchor.x-safe.minX)/max(1,safe.width-112),forKey:"desktopCatX")
        defaults.set((anchor.y-safe.minY)/max(1,safe.height-132),forKey:"desktopCatY")
    }
    @objc private func screensChanged() {restorePosition();refresh()}
    @objc private func spaceChanged() {hovered=false;refresh()}
    func open() {onOpen?("","")}
    @objc private func openNotice() {if let notice=inbox.notices.first {onOpen?(notice.action,notice.key)}else{open()}}
    @objc private func toggleHidden() {
        defaults.set(!isHidden,forKey:"desktopCatHidden");refresh();onChange?()
        if !isHidden {onReveal?()}
    }
    @objc private func reveal() {defaults.set(false,forKey:"desktopCatHidden");onReveal?();refresh();onChange?()}
    @objc private func toggleMuted() {defaults.set(!muted,forKey:"desktopCatMuted");if muted {inbox.silence();sound?.stop()};onChange?()}
    @objc private func choose(_ item:NSMenuItem) {
        guard let id=item.representedObject as? String,available[id] != nil else {return}
        selected=id;defaults.set(id,forKey:"desktopCatSelected");touch("head");paint();onChange?()
    }
    @objc private func play() {touch("play")}
    @objc private func shop() {onShop?()}
    @objc private func resetPosition() {
        for key in ["desktopCatX","desktopCatY","desktopCatScreen"] {defaults.removeObject(forKey:key)}
        screenID=nil;restorePosition();refresh()
    }
    func makeMenu()->NSMenu {
        let menu=NSMenu(title:studioText("桌面猫", "Desktop Cat"))
        func item(_ title:String,_ selector:Selector)->NSMenuItem {let v=menu.addItem(withTitle:title,action:selector,keyEquivalent:"");v.target=self;return v}
        _=item(isHidden ? studioText("显示桌面猫", "Show Desktop Cat"):studioText("隐藏桌面猫", "Hide Desktop Cat"),#selector(toggleHidden))
        _=item(studioText("回到桌面看猫", "Show Cat on Desktop"),#selector(reveal))
        _=item(studioText("陪猫玩一会儿", "Play with Cat"),#selector(play))
        let sound=item(studioText("猫咪提醒声音", "Notification Sounds"),#selector(toggleMuted));sound.state=muted ? .off:.on
        let cats=NSMenu(title:studioText("更换猫咪", "Choose a Cat")),choice=NSMenuItem(title:cats.title,action:nil,keyEquivalent:"")
        for (id,_) in Self.names {
            guard let name=available[id] else {continue}
            let entry=cats.addItem(withTitle:name+(id=="orange" ? studioText(" · 默认伙伴", " · Default"):""),action:#selector(choose(_:)),keyEquivalent:"")
            entry.target=self;entry.representedObject=id;entry.state=selected==id ? .on:.off
        }
        choice.submenu=cats;menu.addItem(choice)
        _=item(studioText("去商店看猫咪…", "Browse Cats in Shop…"),#selector(shop))
        menu.addItem(.separator());_=item(studioText("恢复猫咪默认位置", "Reset Cat Position"),#selector(resetPosition))
        return menu
    }
    func popUp(_ event:NSEvent,in view:NSView) {hovered=true;NSMenu.popUpContextMenu(makeMenu(),with:event,for:view);hovered=false}
    private func meow() {
        if sound==nil {sound=NSSound(data:Self.meowData())}
        sound?.volume=0.24;sound?.play();soundCount+=1
    }
    // A short, quiet voiced mew. Synthesized locally, with no audio session
    // or system volume changes, downloads, microphone or screen permissions.
    static func meowData()->Data {
        let rate=22050,count=Int(Double(rate)*0.48)
        var pcm=Data(),phase=0.0
        for i in 0..<count {
            let t=Double(i)/Double(rate),u=Double(i)/Double(count)
            let pitch=520+260*sin(.pi*pow(u,0.65))+15*sin(2 * .pi*17*t)
            phase+=2 * .pi*pitch/Double(rate)
            let envelope=pow(sin(.pi*u),1.3)*min(1,u*18)
            let voice=sin(phase)+0.5*sin(2*phase)+0.28*sin(3*phase)+0.1*sin(5*phase)
            var sample=Int16(max(-32767,min(32767,voice*envelope*11000))).littleEndian
            withUnsafeBytes(of:&sample) {pcm.append(contentsOf:$0)}
        }
        var data=Data("RIFF".utf8)
        func word<T:FixedWidthInteger>(_ value:T) {var v=value.littleEndian;withUnsafeBytes(of:&v){data.append(contentsOf:$0)}}
        word(UInt32(pcm.count+36));data.append(Data("WAVEfmt ".utf8));word(UInt32(16));word(UInt16(1));word(UInt16(1))
        word(UInt32(rate));word(UInt32(rate*2));word(UInt16(2));word(UInt16(16));data.append(Data("data".utf8));word(UInt32(pcm.count));data.append(pcm)
        return data
    }
    #if DESKTOP_TEST
    var testWindows:[NSWindow] {[art,input,bubble]}
    var testWeb:WKWebView {web}
    var testInput:NSView {touchView}
    var testBubble:NSButton {bubbleButton}
    var testSoundCount:Int {soundCount}
    var testAnchor:NSPoint {anchor}
    var testSelected:String {selected}
    #endif
}
