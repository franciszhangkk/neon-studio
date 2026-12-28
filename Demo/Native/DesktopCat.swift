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
    var curledTailOnLeft:Bool? {
        didSet {if oldValue != curledTailOnLeft {needsDisplay=true}}
    }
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
        let scale=bounds.width/112
        NSBezierPath(ovalIn:NSRect(x:13*scale,y:26*scale,width:85*scale,height:56*scale)).fill()
        if let left=curledTailOnLeft {
            NSBezierPath(ovalIn:NSRect(x:(left ? 15:71)*scale,y:62*scale,width:26*scale,height:24*scale)).fill()
        }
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
    private static let sizes=[75,100,125,150,200]
    private static let activities=[("yarn",studioText("拍毛线球", "Bat a Yarn Ball")),("fish",studioText("喂小鱼", "Feed a Fish")),("butterfly",studioText("扑蝴蝶", "Catch a Butterfly")),("stretch",studioText("伸懒腰", "Stretch")),("nap",studioText("打个盹", "Take a Nap"))]
    private var percent:Int
    private var scale:CGFloat {CGFloat(percent)/100}
    private var petSize:NSSize {NSSize(width:112*scale,height:92*scale)}
    // Reserve a fixed amount of space for the unscaled notification button.
    private var travel:NSSize {NSSize(width:max(0,safe.width-petSize.width),height:max(0,safe.height-petSize.height-40))}
    private var interaction=0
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
        let saved=defaults.integer(forKey:"desktopCatSize")
        percent=Self.sizes.contains(saved) ? saved:100
        selected=defaults.string(forKey:"desktopCatSelected") ?? "orange"
        art=Self.panel(0);input=Self.panel(1);bubble=Self.panel(2)
        let config=WKWebViewConfiguration();config.websiteDataStore = .nonPersistent()
        web=WKWebView(frame:NSRect(x:0,y:0,width:112,height:92),configuration:config)
        super.init()
        web.navigationDelegate=self;web.underPageBackgroundColor = .clear
        web.setValue(false,forKey:"drawsBackground")
        art.contentView=web;art.ignoresMouseEvents=true
        touchView.cat=self;touchView.setAccessibilityRole(.button)
        touchView.setAccessibilityLabel(studioText("桌面猫咪，单击摸摸，双击打开工作室，拖动调整位置，右键调整大小或陪猫玩", "Desktop cat. Click to pet, double-click to open the studio, drag to move, or right-click to resize or play."))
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
            restUntil=now+8;targetX=position.x;touchUntil=0;phase="idle"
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
        let state:[String:Any]=["coat":selected,"phase":phase,"interaction":interaction,"right":right ? 1:0,"playing":visible,"reduced":reduced]
        guard let data=try? JSONSerialization.data(withJSONObject:state,options:.sortedKeys),data != lastPaint else {return}
        touchView.curledTailOnLeft=selected=="cindy" ? right:nil
        lastPaint=data
        web.callAsyncJavaScript("window.paintDesktopCat(state)",arguments:["state":state],in:nil,in:.page) { [weak self] result in
            if case .failure=result {self?.lastPaint=Data()}
        }
    }
    private func restorePosition() {
        let area=safe
        let x=defaults.object(forKey:"desktopCatX") as? Double ?? 0.88
        let y=defaults.object(forKey:"desktopCatY") as? Double ?? 0.03
        anchor=NSPoint(x:area.minX+max(0,min(1,x))*travel.width,y:area.minY+max(0,min(1,y))*travel.height)
        position=anchor;targetX=anchor.x;restUntil=ProcessInfo.processInfo.systemUptime+4
    }
    private func clamp(_ point:NSPoint)->NSPoint {
        let area=safe
        return NSPoint(x:max(area.minX,min(point.x,area.minX+travel.width)),y:max(area.minY,min(point.y,area.minY+travel.height)))
    }
    private func placeWindows() {
        position=clamp(position)
        let rect=NSRect(x:position.x.rounded(),y:position.y.rounded(),width:petSize.width,height:petSize.height)
        for window in [art,input] {window.setFrame(rect,display:true);if !window.isVisible {window.orderFrontRegardless()}}
        if inbox.notices.isEmpty {bubble.orderOut(nil)}
        else {
            let label = inbox.label(english:StudioLanguage.english)
            bubbleButton.title=label+"  ›"
            bubbleButton.setAccessibilityLabel(label+studioText("，打开工作室处理", ". Open Neon Studio to review."))
            let width=min(198,max(112,CGFloat(label.count)*12+26))
            let x=max(safe.minX,min(rect.midX-width/2,safe.maxX-width))
            bubble.setFrame(NSRect(x:x,y:rect.minY+(86*scale).rounded(),width:width,height:30),display:true)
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
        if touchUntil>0 {
            guard now>=touchUntil else {return}
            touchUntil=0;phase="idle";restUntil=now+4
        }
        if !near && !reduced {
            if abs(targetX-position.x)>0.5 {
                right=targetX>position.x
                let step=min(abs(targetX-position.x),CGFloat(dt)*(phase=="run" ? 62:26))
                position.x+=right ? step:-step
                if abs(targetX-position.x)<=0.5 {restUntil=now+Double.random(in:4...10);phase=["idle","lick","sleep","stretch","peek"].randomElement()!}
                placeWindows()
            } else if now>=restUntil {
                targetX=clamp(NSPoint(x:anchor.x+CGFloat.random(in:-90...90),y:anchor.y)).x
                phase=Bool.random() ? "walk":"run"
            }
        } else if phase=="walk" || phase=="run" {phase="idle";targetX=position.x;restUntil=now+3}
        paint()
    }
    func hover(_ flag:Bool) {hovered=flag}
    func touch(at point:NSPoint) {
        let x=right ? point.x/scale:112-point.x/scale,y=point.y/scale
        touch(x<30 || (selected=="cindy" && x<40 && y>70) ? "tail":y>70 ? "paw":x>50 && y<58 ? "head":"back")
    }
    func touch(_ part:String) {
        guard visible else {return}
        interaction+=1
        phase=part;targetX=position.x
        let duration:Double
        switch part {
        case "nap": duration=15
        case "butterfly","yarn": duration=5
        case "fish","stretch": duration=3
        default: duration=2
        }
        touchUntil=ProcessInfo.processInfo.systemUptime+duration
        paint()
    }
    func drag(by delta:NSPoint) {
        let point=NSPoint(x:position.x+delta.x,y:position.y+delta.y)
        if let target=NSScreen.screens.first(where:{$0.frame.contains(NSPoint(x:point.x+petSize.width/2,y:point.y+petSize.height/2))}) {screenID=Self.identity(target)}
        position=clamp(point);anchor=position;targetX=position.x;touchUntil=0;phase="idle";placeWindows();paint()
    }
    func finishDrag() {
        anchor=position;targetX=position.x
        saveAnchor()
    }
    private func saveAnchor() {
        defaults.set(Self.identity(screen),forKey:"desktopCatScreen")
        defaults.set((anchor.x-safe.minX)/max(1,travel.width),forKey:"desktopCatX")
        defaults.set((anchor.y-safe.minY)/max(1,travel.height),forKey:"desktopCatY")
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
    @objc private func play(_ item:NSMenuItem) {
        guard let id=item.representedObject as? String else {return}
        if isHidden || studioVisible {reveal()}
        touch(id)
    }
    @objc private func resizeCat(_ item:NSMenuItem) {
        guard Self.sizes.contains(item.tag),percent != item.tag else {return}
        // Keep the paws planted and preserve the original roaming centre.
        let delta=scale-CGFloat(item.tag)/100
        percent=item.tag;defaults.set(percent,forKey:"desktopCatSize")
        func resized(_ p:NSPoint)->NSPoint {clamp(NSPoint(x:p.x+56*delta,y:p.y+12*delta))}
        position=resized(position);anchor=resized(anchor);targetX=position.x
        if phase=="walk" || phase=="run" {phase="idle"}
        saveAnchor()
        refresh();touchView.needsDisplay=true;onChange?()
    }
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
        func submenu(_ title:String)->NSMenu {
            let child=NSMenu(title:title),entry=NSMenuItem(title:title,action:nil,keyEquivalent:"")
            entry.submenu=child;menu.addItem(entry);return child
        }
        let games=submenu(studioText("陪猫玩一会儿", "Play with Cat"))
        for (id,label) in Self.activities {
            let action=games.addItem(withTitle:label,action:#selector(play(_:)),keyEquivalent:"")
            action.target=self;action.representedObject=id
        }
        let sizes=submenu(studioText("猫咪大小", "Cat Size"))
        for value in Self.sizes {
            let label=value==100 ? studioText("100% · 默认", "100% · Default"):"\(value)%"
            let option=sizes.addItem(withTitle:label,action:#selector(resizeCat(_:)),keyEquivalent:"")
            option.target=self;option.tag=value;option.state=value==percent ? .on:.off
        }
        let sound=item(studioText("猫咪提醒声音", "Notification Sounds"),#selector(toggleMuted));sound.state=muted ? .off:.on
        let cats=submenu(studioText("更换猫咪", "Choose a Cat"))
        for (id,_) in Self.names {
            guard let name=available[id] else {continue}
            let entry=cats.addItem(withTitle:name+(id=="orange" ? studioText(" · 默认伙伴", " · Default"):""),action:#selector(choose(_:)),keyEquivalent:"")
            entry.target=self;entry.representedObject=id;entry.state=selected==id ? .on:.off
        }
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
