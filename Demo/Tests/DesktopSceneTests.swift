import AppKit
import WebKit

// This harness owns its bundle, defaults domain and synthetic roster. It never
// reads provider sessions or opens the production studio window.
typealias WorkRow = [String:Any]

private struct DesktopTestFailure: Error, CustomStringConvertible {
    let description: String
}

@MainActor private final class MouseProbe: NSView {
    var counts = [String:Int]()
    var lastPoint = NSPoint.zero
    var output: URL?
    var markers=[(NSPoint,String)]()
    var petLabel=""
    override var acceptsFirstResponder: Bool { true }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
    private func record(_ name:String,_ event:NSEvent) {
        counts[name,default:0] += 1
        lastPoint = convert(event.locationInWindow,from:nil)
        needsDisplay = true
        if let output,let data=try? JSONSerialization.data(withJSONObject:["events":counts,"lastPoint":[lastPoint.x,lastPoint.y]],options:[.prettyPrinted,.sortedKeys]) {
            try? data.write(to:output)
        }
    }
    override func mouseDown(with event:NSEvent) { record(event.clickCount>1 ? "doubleClick" : "leftDown",event) }
    override func mouseUp(with event:NSEvent) { record("leftUp",event) }
    override func mouseDragged(with event:NSEvent) { record("drag",event) }
    override func rightMouseDown(with event:NSEvent) { record("rightDown",event) }
    override func rightMouseUp(with event:NSEvent) { record("rightUp",event) }
    override func scrollWheel(with event:NSEvent) { record("scroll",event) }
    override func keyDown(with event:NSEvent) { record("keyDown",event) }
    override func draw(_ dirtyRect:NSRect) {
        NSColor(srgbRed:0.09,green:0.15,blue:0.22,alpha:1).setFill()
        bounds.fill()
        let paragraph=NSMutableParagraphStyle()
        paragraph.alignment = .left
        let style:[NSAttributedString.Key:Any] = [.font:NSFont.monospacedSystemFont(ofSize:12,weight:.medium),.foregroundColor:NSColor.white,.paragraphStyle:paragraph]
        let lines="底层事件接收区 · 点击/双击/右键/拖动/滚轮 · "+petLabel+"\n"+counts.keys.sorted().map { "\($0): \(counts[$0]!)" }.joined(separator:"   ")
        (lines as NSString).draw(in:NSRect(x:12,y:12,width:bounds.width-24,height:48),withAttributes:style)
        for (point,label) in markers {
            NSColor.systemYellow.setStroke()
            let circle=NSBezierPath(ovalIn:NSRect(x:point.x-14,y:point.y-14,width:28,height:28))
            circle.lineWidth=2;circle.stroke()
            let cross=NSBezierPath()
            cross.move(to:NSPoint(x:point.x-20,y:point.y));cross.line(to:NSPoint(x:point.x+20,y:point.y))
            cross.move(to:NSPoint(x:point.x,y:point.y-20));cross.line(to:NSPoint(x:point.x,y:point.y+20));cross.stroke()
            (label as NSString).draw(at:NSPoint(x:point.x+25,y:point.y-6),withAttributes:style)
        }
    }
}

@MainActor private final class DesktopSceneCheck: NSObject {
    let out=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(".build/mini-tests")
    var scene=DesktopScene()
    var opened=[String]()
    var stage="initial load"
    var probe:NSWindow?
    var interactiveVertical=false
    var report=[String]()
    var interactiveTimer:Timer?
    var interactiveSuspended=false,polling=false
    var interactiveSnapshot=WorkRow()
    var interactiveOfficeSnapshot=WorkRow()
    var interactiveEventMonitor:Any?
    var interactiveNativeEvents=[WorkRow]()
    var pinUntil:Date?
    var interactiveStarted=ProcessInfo.processInfo.systemUptime
    var interactionHistory=[WorkRow]()
    var lastInteractionStamp:Data?

    func require(_ ok:@autoclosure ()->Bool,_ message:String) throws {
        if !ok() { throw DesktopTestFailure(description:stage+": "+message) }
    }
    func pass(_ message:String) {
        report.append(message)
        print("PASS",message)
        fflush(stdout)
    }
    func pause(_ milliseconds:UInt64=160) async throws {
        try await Task.sleep(nanoseconds:milliseconds*1_000_000)
    }
    func settle() async throws {
        for _ in 0..<140 {
            if scene.testReady,
               (try? await scene.testWeb.evaluateJavaScript("typeof window.paintDesktop==='function' && !document.body.hidden && !!document.querySelector('.floor')")) as? Bool == true {
                try await pause(160)
                return
            }
            try await pause(50)
        }
        throw DesktopTestFailure(description:stage+": WebKit did not finish loading")
    }
    func fixture(_ count:Int=7)->WorkRow {
        let rows:[WorkRow]=(0..<count).map { i in
            ["title":i==1 ? "测试项目 · 较长名称的侧边监控验证" : "测试项目 \(i+1)","style":i%6,"tint":["#85f6e4","#ffc557","#9ec7ff"][i%3],"lamp":i%2==0,"priority":i==0 ? 0:1,
             "team":[["state":i%2==0 ? "waiting":"working","key":"fixture-\(i)/one","name":"小桃","label":i%2==0 ? "等回答":"处理中","say":"我在调整布局","source":"codex","slot":0],
                       ["state":"delivery","key":"fixture-\(i)/two","name":"小蓝","label":"待查收","source":"cindy","slot":1]]]
        }
        return ["rooms":rows,"manager":"codex","prefs":["cute":true,"phase":"night","weather":"clear"]]
    }
    var visibleButtons:[NSPanel] { scene.testButtons.filter(\.isVisible) }
    func button(where predicate:(NSButton)->Bool)->NSButton? {
        visibleButtons.compactMap{$0.contentView as? NSButton}.first(where:predicate)
    }
    func assertLocked() throws {
        try require(scene.testBackdrop.ignoresMouseEvents,"background accepts mouse events")
        try require(!scene.testBackdrop.canBecomeKey && !scene.testBackdrop.canBecomeMain,"background can steal keyboard focus")
        try require(scene.testEditor == nil || scene.testEditor?.isVisible == false,"placement panel remains visible")
        if let pet=scene.testPet {
            try require(!pet.canBecomeKey && !pet.canBecomeMain,"pet can steal keyboard focus")
            try require(pet.frame.width<160 && pet.frame.height<160,"pet hotspot covers a large desktop area")
        }
        try require(!visibleButtons.isEmpty,"required quick controls disappeared")
        try require(visibleButtons.allSatisfy{!$0.ignoresMouseEvents},"required quick control became click-through")
    }
    func coordinates(_ value:Any?)->[CGFloat]? {
        (value as? [NSNumber])?.map { CGFloat($0.doubleValue) }
    }
    func assertGeometry() throws {
        guard let layout=scene.testState["miniLayout"] as? WorkRow,
              let rooms=layout["rooms"] as? [WorkRow],
              let width=layout["width"] as? NSNumber,let height=layout["height"] as? NSNumber else {
            throw DesktopTestFailure(description:stage+": missing shared layout")
        }
        let bounds=NSRect(x:0,y:0,width:width.doubleValue,height:height.doubleValue)
        try require(abs(bounds.width-scene.testBackdrop.frame.width)<2 && abs(bounds.height-scene.testBackdrop.frame.height)<2,"native frame differs from renderer layout")
        try require((1...3).contains(rooms.count),"invalid visible room count")
        for r in rooms {
            guard let v=coordinates(r["rect"]),v.count==4,
                  let seats=r["seats"] as? [WorkRow],seats.count==2 else {
                throw DesktopTestFailure(description:stage+": invalid room geometry")
            }
            let rect=NSRect(x:v[0],y:v[1],width:v[2],height:v[3])
            try require(bounds.insetBy(dx:-1,dy:-1).contains(rect),"room extends outside scene")
            for seat in seats {
                for key in ["foot","bubble"] {
                    guard let a=coordinates(seat[key]),a.count==2 else { throw DesktopTestFailure(description:"missing seat anchor") }
                    try require(rect.contains(NSPoint(x:a[0],y:a[1])),"seat \(key) leaves its room")
                }
            }
        }
        _=try JSONSerialization.data(withJSONObject:layout)
        let liveRooms=scene.testState["rooms"] as? [WorkRow] ?? []
        for (index,live) in liveRooms.enumerated() {
            let seats=rooms[index]["seats"] as! [WorkRow]
            for (slot,actor) in (live["team"] as? [WorkRow] ?? []).enumerated() where actor["state"] as? String != "working" {
                let hint=(live["title"] as? String ?? "")+" · "+(actor["name"] as? String ?? "")+" · "+(actor["label"] as? String ?? "")
                guard let button=button(where:{$0.toolTip==hint}),let frame=button.window?.frame,
                      let anchor=coordinates(seats[slot]["bubble"]) else {throw DesktopTestFailure(description:"native task hotspot absent")}
                try require(abs(frame.midX-scene.testBackdrop.frame.minX-anchor[0])<2,"bubble X differs from shared geometry")
                try require(abs(frame.minY-scene.testBackdrop.frame.maxY+anchor[1])<2,"bubble Y differs from shared geometry: frame=\(frame), backdrop=\(scene.testBackdrop.frame), anchor=\(anchor)")
            }
        }
    }
    func snapshot(_ name:String) async throws {
        try await pause(260)
        let config=WKSnapshotConfiguration()
        config.afterScreenUpdates=true
        config.snapshotWidth=NSNumber(value:scene.testWeb.bounds.width)
        let image=try await scene.testWeb.takeSnapshot(configuration:config)
        guard let tiff=image.tiffRepresentation,
              let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:]) else {
            throw DesktopTestFailure(description:"snapshot encoding failed")
        }
        try png.write(to:out.appendingPathComponent(name+".png"))
    }
    func checkWeb() async throws {
        let answer=try await scene.testWeb.callAsyncJavaScript("""
            if(window.desktopTestErrors?.length)throw Error(JSON.stringify(window.desktopTestErrors));
            if(document.body.hidden)throw Error('hidden scene');
            const b=document.querySelector('.building').getBoundingClientRect();
            if(!b.width||!b.height||b.right>innerWidth+2||b.bottom>innerHeight+2)throw Error('building clipping');
            if(!document.querySelector('.plate'))throw Error('missing project titles');
            return true;
            """,arguments:[:],contentWorld:.page)
        try require(answer as? Bool == true,"renderer health check did not complete")
    }
    func probeWindow(frame:NSRect)->NSWindow {
        let w=NSWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        w.isReleasedWhenClosed=false
        w.title="微缩工作室穿透测试 · 底层接收窗口"
        w.level = .normal
        w.contentView=MouseProbe(frame:NSRect(origin:.zero,size:frame.size))
        w.orderFrontRegardless()
        return w
    }
    func exposeScene() {
        // This only raises the isolated synthetic scene above the receiver.
        // It verifies ignored pixels instead of relying on desktop z-order.
        scene.testBackdrop.level=NSWindow.Level(rawValue:1)
        scene.testBackdrop.orderFrontRegardless()
        scene.testPetLevel=NSWindow.Level(rawValue:3)
    }
    func awaitPet() async throws {
        for _ in 0..<100 {
            if scene.testPet?.isVisible == true,!scene.testPetZones.isEmpty { return }
            try await pause(50)
        }
        throw DesktopTestFailure(description:stage+": persistent pet hotspot absent")
    }
    func petSnapshot() async throws -> WorkRow {
        try await scene.testWeb.evaluateJavaScript("window.desktopPetSnapshot()") as? WorkRow ?? [:]
    }
    func zonePoint(_ zone:WorkRow,in panel:NSPanel)->NSPoint? {
        guard let r=coordinates(zone["rect"]),r.count==4 else {return nil}
        return NSPoint(x:panel.frame.minX+r[0]+r[2]/2,y:panel.frame.maxY-r[1]-r[3]/2)
    }
    func serverHitCheck() async throws {
        stage="persistent pet WindowServer routing"
        let backdrop=scene.testBackdrop
        let w=probeWindow(frame:backdrop.frame)
        defer {w.orderOut(nil)}
        exposeScene()
        _=try await scene.testWeb.evaluateJavaScript("window.findDesktopPet()")
        try await awaitPet()
        try await pause(200)
        guard let hotspot=scene.testPet else {throw DesktopTestFailure(description:"no pet panel")}
        hotspot.contentView?.displayIfNeeded()
        let body=scene.testPetSnapshot
        var oldPoint:NSPoint?
        for zone in scene.testPetZones {
            guard let point=zonePoint(zone,in:hotspot) else {throw DesktopTestFailure(description:"invalid native zone")}
            let hit=NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:0)
            let blocker=NSApp.windows.first{$0.windowNumber==hit}
            try require(hit==hotspot.windowNumber,"body part \(zone["part"] ?? "?") missed pet: hit \(hit), expected \(hotspot.windowNumber), probe=\(w.windowNumber), current=\(scene.testPet?.windowNumber ?? -1), visible=\(hotspot.isVisible), rect=\(hotspot.frame), point=\(point), blocker=\(blocker?.identifier?.rawValue ?? blocker?.title ?? "external"), level=\(blocker?.level.rawValue ?? 0)")
            if oldPoint==nil {oldPoint=point}
        }
        let corner=NSPoint(x:hotspot.frame.minX+0.5,y:hotspot.frame.maxY-0.5)
        try require(NSWindow.windowNumber(at:corner,belowWindowWithWindowNumber:0)==w.windowNumber,"transparent corner swallowed the desktop")
        let room=NSPoint(x:backdrop.frame.minX+6,y:backdrop.frame.minY+60)
        try require(NSWindow.windowNumber(at:room,belowWindowWithWindowNumber:0)==w.windowNumber,"background did not route underneath")
        pass("WindowServer hits all four pet body regions and passes transparent corners and surrounding desktop through")

        // Pause only the test renderer, then deliver deterministic snapshots
        // through the real WK message bridge. This checks stale-area cleanup.
        var paused=scene.testState;paused["playing"]=false
        _=try await scene.testWeb.callAsyncJavaScript("window.paintDesktop(scene)",arguments:["scene":paused],contentWorld:.page)
        try await pause(160)
        guard var rect=coordinates(body["rect"]),rect.count==4,let oldPoint else {throw DesktopTestFailure(description:"missing pet geometry")}
        let delta:CGFloat=rect[0]+rect[2]+120<backdrop.frame.width ? 120 : -120
        rect[0]+=delta
        var moved=body;moved["rect"]=rect.map(Double.init);moved["visible"]=true;moved["epoch"]=scene.testState["petEpoch"]
        _=try await scene.testWeb.callAsyncJavaScript("window.webkit.messageHandlers.desktopPet.postMessage(snapshot)",arguments:["snapshot":moved],contentWorld:.page)
        try await awaitPet();try await pause(160)
        guard let next=scene.testPet,let zone=scene.testPetZones.first,let point=zonePoint(zone,in:next) else {throw DesktopTestFailure(description:"moved hotspot absent")}
        try require(NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:0)==next.windowNumber,"new pet location is not interactive")
        try require(NSWindow.windowNumber(at:oldPoint,belowWindowWithWindowNumber:0)==w.windowNumber,"previous pet location retained a mouse region")
        pass("a moved WK snapshot transfers the hotspot to its new position and releases the previous desktop pixel")
        let movedFrame=next.frame
        var stale=body;stale["visible"]=true;stale["epoch"]=(scene.testState["petEpoch"] as? Int ?? 1)-1
        _=try await scene.testWeb.callAsyncJavaScript("window.webkit.messageHandlers.desktopPet.postMessage(snapshot)",arguments:["snapshot":stale],contentWorld:.page)
        try await pause(80)
        try require(scene.testPet?.frame==movedFrame,"an obsolete renderer epoch restored an old hit region")
        var oversized=moved;oversized["rect"]=[0,0,9999,9999]
        _=try await scene.testWeb.callAsyncJavaScript("window.webkit.messageHandlers.desktopPet.postMessage(snapshot)",arguments:["snapshot":oversized],contentWorld:.page)
        try await pause(250)
        try require(scene.testPet?.isVisible != true,"invalid geometry created a broad click blocker")
        let afterInvalid=NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:0)
        try require(afterInvalid==w.windowNumber,"invalid geometry cleanup hit \(afterInvalid), expected \(w.windowNumber), old pet \(next.windowNumber)")
        pass("obsolete renderer epochs are ignored and oversized geometry removes the hotspot instead of blocking the desktop")
        _=try await scene.testWeb.callAsyncJavaScript("window.paintDesktop(scene)",arguments:["scene":scene.testState],contentWorld:.page)
        try await awaitPet()
    }
    func run() async throws {
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        scene.onOpen={ [weak self] action,key,_ in self?.opened.append(action+":"+key) }
        scene.testWeb.configuration.userContentController.addUserScript(WKUserScript(source:"""
            window.desktopTestErrors=[];
            addEventListener('error',e=>desktopTestErrors.push(e.message||e.target?.src||'resource error'),true);
            addEventListener('unhandledrejection',e=>desktopTestErrors.push(String(e.reason)));
            """,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        scene.configure(.mini,scale:50,orientation:.horizontal)
        exposeScene()
        scene.update(fixture())
        scene.testWeb.reload()
        try await settle()
        try await awaitPet()
        try assertLocked()
        try assertGeometry()
        try await checkWeb()
        try await snapshot("horizontal")
        pass("horizontal scene renders, locked background ignores mouse and required controls remain interactive")

        stage="required task controls"
        guard let waiting=button(where:{$0.title.contains("等回答")}),let delivery=button(where:{$0.title.contains("待查收")}),let enter=button(where:{$0.title.contains("工作室")}) else {
            throw DesktopTestFailure(description:"missing waiting, delivery or enter button")
        }
        waiting.performClick(nil);delivery.performClick(nil);enter.performClick(nil)
        try require(opened.contains(where:{$0.hasPrefix("waiting:")}) && opened.contains(where:{$0.hasPrefix("delivery:")}) && opened.contains(":"),"existing control callbacks did not route")
        let firstTitles=(scene.testState["rooms"] as? [WorkRow] ?? []).compactMap{$0["title"] as? String}
        guard let next=button(where:{$0.title.contains("/") && $0.title.contains("›")}) else {throw DesktopTestFailure(description:"missing pagination")}
        next.performClick(nil)
        let nextTitles=(scene.testState["rooms"] as? [WorkRow] ?? []).compactMap{$0["title"] as? String}
        try require(firstTitles != nextTitles,"page button did not change projects")
        pass("waiting, delivery, enter and pagination controls preserve their behavior")

        stage="placement view mouse event path"
        let eventStart=scene.testBackdrop.frame
        scene.beginPlacement()
        guard let editor=scene.testEditor,let dragView=editor.contentView else {throw DesktopTestFailure(description:"missing drag view")}
        let pointer=editor.convertPoint(toScreen:NSPoint(x:35,y:editor.frame.height-17))
        func dragEvent(_ type:NSEvent.EventType,_ delta:NSPoint)->NSEvent {
            let screenPoint=NSPoint(x:pointer.x+delta.x,y:pointer.y+delta.y)
            return NSEvent.mouseEvent(with:type,location:editor.convertPoint(fromScreen:screenPoint),modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:editor.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
        }
        // Direct NSView events cover the local drag implementation only; this
        // intentionally does not stand in for a real mouse/WindowServer test.
        dragView.mouseDown(with:dragEvent(.leftMouseDown,.zero))
        dragView.mouseDragged(with:dragEvent(.leftMouseDragged,NSPoint(x:40,y:20)))
        try await pause(80)
        dragView.mouseDragged(with:dragEvent(.leftMouseDragged,NSPoint(x:70,y:35)))
        try await pause(80)
        dragView.mouseUp(with:dragEvent(.leftMouseUp,NSPoint(x:70,y:35)))
        let eventEnd=scene.testBackdrop.frame
        try require(abs(eventEnd.minX-eventStart.minX-70)<2 && abs(eventEnd.minY-eventStart.minY-35)<2,"mouseDragged did not move the shared scene origin")
        try require(scene.testBackdrop.ignoresMouseEvents,"drag event path enabled background mouse events")
        dragView.mouseDragged(with:dragEvent(.leftMouseDragged,NSPoint(x:100,y:50)))
        try await pause(80)
        try require(scene.testBackdrop.frame==eventEnd,"mouseUp did not end local dragging")
        scene.cancelPlacement()
        try require(scene.testBackdrop.frame==eventStart,"cancel after local drag did not restore position")
        pass("placement view down/drag/up moves the scene, ends tracking and supports cancellation (unit event path)")

        stage="placement cancellation"
        let start=scene.testBackdrop.frame
        scene.beginPlacement()
        try require(scene.testEditor?.isVisible == true,"placement panel not visible")
        try require(scene.testBackdrop.ignoresMouseEvents,"placement enabled background mouse events")
        let editorStart=scene.testEditor!.frame.origin
        scene.testMoveEditor(to:NSPoint(x:editorStart.x+55,y:editorStart.y+35))
        try await pause()
        try require(scene.testBackdrop.frame.origin != start.origin,"drag did not move scene")
        scene.update(fixture(8))
        try require(scene.testBackdrop.frame.origin != start.origin,"roster update reset edited position")
        scene.cancelPlacement()
        try await pause()
        try require(scene.testBackdrop.frame==start,"cancel did not restore original frame")
        try assertLocked()
        pass("drag follows editing state, roster refresh preserves it, cancel restores the prior position")

        stage="placement commit"
        scene.beginPlacement()
        scene.snapPlacement("left")
        scene.finishPlacement()
        let saved=scene.testBackdrop.frame
        scene.configure(.mini,scale:50,orientation:.horizontal)
        try require(scene.testBackdrop.frame==saved,"configure discarded committed placement")
        try assertLocked()
        pass("placement commit persists through reconfiguration and removes the editing window")

        stage="vertical layout and direction memory"
        scene.configure(.mini,scale:50,orientation:.vertical)
        try await settle()
        try assertGeometry();try assertLocked();try await checkWeb()
        let vertical=scene.testBackdrop.frame
        try require(vertical.height>vertical.width,"vertical scene is not tall")
        try await snapshot("vertical")
        for scale in [38,62,50] {
            scene.configure(.mini,scale:scale,orientation:.vertical)
            try assertGeometry();try assertLocked()
        }
        scene.configure(.mini,scale:50,orientation:.horizontal)
        try require(scene.testBackdrop.frame==saved,"direction switch discarded horizontal placement")
        scene.configure(.mini,scale:50,orientation:.vertical)
        try require(scene.testBackdrop.frame==vertical,"direction switch discarded vertical placement")
        pass("vertical and horizontal layouts share bounded geometry and preserve separate placement")

        stage="persistent cat lifecycle"
        exposeScene()
        try await awaitPet()
        var before=opened.count
        let shortcutsBefore=visibleButtons.count
        try require(scene.testPet?.isVisible == true,"pet requires an opt-in")
        try require(scene.testBackdrop.ignoresMouseEvents,"pet enabled the entire background")
        try require(visibleButtons.count==shortcutsBefore,"cat hid required controls")
        guard let catDelivery=button(where:{$0.title.contains("待查收")}) else {throw DesktopTestFailure(description:"delivery lost while cat active")}
        catDelivery.performClick(nil)
        try require(opened.count==before+1 && opened.last!.hasPrefix("delivery:"),"delivery failed while cat active")
        before=opened.count
        let initial=scene.testPet!.frame
        try await pause(10_600)
        try await awaitPet()
        try require(scene.testPet?.frame != initial,"cat did not move over ten seconds")
        try require(opened.count==before,"roaming triggered a task callback")
        pass("pet is interactive by default, stays available beyond ten seconds and moves without task side effects")

        stage="body-specific touch and kneading event path"
        _=try await scene.testWeb.evaluateJavaScript("window.findDesktopPet()")
        try await pause(100)
        guard let panel=scene.testPet,let view=panel.contentView else {throw DesktopTestFailure(description:"missing pet view")}
        var feedback=Set<String>()
        for part in ["head","back","paw","tail"] {
            guard let zone=scene.testPetZones.first(where:{$0["part"] as? String==part}),let r=coordinates(zone["rect"]) else {throw DesktopTestFailure(description:"missing \(part) region")}
            let local=NSPoint(x:r[0]+r[2]/2,y:r[1]+r[3]/2)
            func event(_ type:NSEvent.EventType,_ dx:CGFloat=0)->NSEvent {
                let location=view.convert(NSPoint(x:local.x+dx,y:local.y),to:nil)
                return NSEvent.mouseEvent(with:type,location:location,modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:panel.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
            }
            view.mouseDown(with:event(.leftMouseDown))
            try await pause(120)
            let down=try await petSnapshot()
            try require(down["held"] as? Bool==true,"press did not hold the cat")
            feedback.insert(down["label"] as? String ?? "")
            let origin=panel.frame.origin
            view.mouseDragged(with:event(.leftMouseDragged,10))
            view.mouseDragged(with:event(.leftMouseDragged,-10))
            try await pause(240)
            let rubbed=try await petSnapshot()
            try require(rubbed["held"] as? Bool==true,"kneading released the cat")
            try require(panel.frame.origin==origin,"held cat moved away from the pointer")
            view.mouseUp(with:event(.leftMouseUp))
            try await pause(80)
            let released=try await petSnapshot()
            try require(released["held"] as? Bool==false,"release left cat held")
        }
        try require(feedback.count==4,"different body regions did not produce distinct feedback: \(feedback)")
        try await snapshot("cat-interaction")
        try require(opened.count==before,"pet touch triggered a task callback")
        pass("native head/back/paw/tail touches give distinct feedback; drag kneading holds position and mouse-up releases it (unit event path)")

        stage="transient cleanup and recovery"
        scene.beginPlacement()
        try require(scene.testPet?.isVisible != true,"placement retained a moving mouse region")
        scene.cancelPlacement()
        try await awaitPet()
        scene.setSuspended(true)
        try require(scene.testPet?.isVisible != true,"sleep retained pet hotspot")
        scene.setSuspended(false)
        try await awaitPet()
        scene.configure(.city,scale:50)
        try require(scene.testPet?.isVisible != true,"city retained miniature pet hotspot")
        scene.configure(.mini,scale:50,orientation:.horizontal)
        scene.update(fixture())
        try await awaitPet()
        NSWorkspace.shared.notificationCenter.post(name:NSWorkspace.activeSpaceDidChangeNotification,object:nil)
        try require(scene.testPet?.isVisible != true,"Space change retained stale pet hotspot")
        try await awaitPet()
        try await checkWeb()
        pass("placement, sleep, mode and Space changes clear stale pet regions and fresh renderer geometry restores interaction")

        try await serverHitCheck()
        stage="stop cleanup"
        let restore=scene.testBackdrop.frame
        scene.beginPlacement()
        scene.stop()
        try require(!scene.testBackdrop.isVisible && !scene.testButtons.contains(where:{$0.isVisible}) && scene.testEditor?.isVisible != true && scene.testPet?.isVisible != true,"stop retained a visible hit window")
        pass("stop cleans up background, buttons, edit panel and pet hotspot")
        stage="new scene persistence"
        scene=DesktopScene()
        scene.configure(.mini,scale:50,orientation:.horizontal)
        scene.update(fixture())
        exposeScene()
        try await settle()
        try await awaitPet()
        try require(scene.testBackdrop.frame==restore,"new scene did not restore saved placement")
        try assertLocked()
        scene.stop()
        pass("a newly instantiated scene restores committed placement with a fresh persistent cat and no placement editor")
        try JSONSerialization.data(withJSONObject:["passed":report,"scope":"Native properties, real WKWebView rendering and WindowServer hit routing. Finder gestures require separate manual checking."],options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("results.json"))
    }

    func officeSnapshot() async throws -> WorkRow {
        try await scene.testWeb.evaluateJavaScript("window.desktopOfficeSnapshot()") as? WorkRow ?? [:]
    }
    func runOfficePointer() async throws {
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        defer {scene.stop()}
        stage="office pointer positive native event path"
        scene.onOpen={ [weak self] action,key,_ in self?.opened.append(action+":"+key) }
        scene.configure(.mini,scale:50,orientation:.horizontal)
        scene.update(fixture(3));exposeScene()
        try await settle();try await awaitPet()
        func clickProp(_ prefix:String,_ countKey:String) async throws {
            guard let panel=scene.testProps.first(where:{$0.isVisible && (($0.contentView as? NSButton)?.toolTip ?? "").hasPrefix(prefix)}),
                  let view=panel.contentView else {throw DesktopTestFailure(description:"missing pointer target "+prefix)}
            let before=try await officeSnapshot()
            let beforeCount=(before["counts"] as? WorkRow)?[countKey] as? Int ?? 0
            let point=view.convert(NSPoint(x:view.bounds.midX,y:view.bounds.midY),to:nil)
            func event(_ type:NSEvent.EventType)->NSEvent {
                NSEvent.mouseEvent(with:type,location:point,modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:panel.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
            }
            view.mouseDown(with:event(.leftMouseDown))
            try await pause(60)
            view.mouseUp(with:event(.leftMouseUp))
            for _ in 0..<20 {
                let sample=try await officeSnapshot()
                if ((sample["counts"] as? WorkRow)?[countKey] as? Int ?? 0)==beforeCount+1 {
                    pass(prefix+": direct native mouseDown/mouseUp dispatches exactly one WebKit action without performClick")
                    return
                }
                try await pause(50)
            }
            let evidence:WorkRow=["office":try await officeSnapshot(),"native":scene.testPropPointerTrace]
            if let data=try? JSONSerialization.data(withJSONObject:evidence,options:[.prettyPrinted,.sortedKeys]) {try? data.write(to:out.appendingPathComponent("office-pointer-failure.json"))}
            throw DesktopTestFailure(description:"positive mouseDown/up failed for "+prefix)
        }
        try await clickProp("敲窗招呼 · ","greetings")
        try await clickProp("纸球逗猫","balls")
        try require(opened.isEmpty,"positive decorative clicks routed a real task action")
        try assertLocked()
        let result:WorkRow=["passed":report,"office":try await officeSnapshot(),"native":scene.testPropPointerTrace,
                            "scope":"Direct native NSView mouseDown/mouseUp event path, no performClick and no global mouse synthesis." ]
        try JSONSerialization.data(withJSONObject:result,options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("office-pointer-results.json"))
    }
    func runOfficePlay() async throws {
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        defer {scene.stop()}
        func count(_ data:WorkRow,_ key:String)->Int {(data["counts"] as? WorkRow)?[key] as? Int ?? 0}
        func prop(_ prefix:String)->NSButton? {
            scene.testProps.filter(\.isVisible).compactMap{$0.contentView as? NSButton}.first{($0.toolTip ?? "").hasPrefix(prefix)}
        }
        func awaitOffice(_ condition:(WorkRow)->Bool,_ description:String,_ seconds:Int=5) async throws -> WorkRow {
            for _ in 0..<(seconds*10) {
                let value=try await officeSnapshot()
                if condition(value) {return value}
                try await pause(100)
            }
            throw DesktopTestFailure(description:stage+": "+description)
        }
        func input(_ type:String,_ epoch:Int,_ room:Int=0) async throws -> Bool {
            try await scene.testWeb.callAsyncJavaScript("window.interactDesktopOffice(input)",arguments:["input":["type":type,"room":room,"epoch":epoch]],contentWorld:.page) as? Bool ?? false
        }
        func inactive(_ value:WorkRow)->Bool {
            value["activeGreeting"] as? WorkRow == nil && value["encounter"] as? WorkRow == nil
        }
        for orientation in MiniOrientation.allCases {
            stage="office play \(orientation.rawValue) native setup"
            scene.stop();scene=DesktopScene()
            scene.onOpen={ [weak self] action,key,_ in self?.opened.append(action+":"+key) }
            scene.configure(.mini,scale:50,orientation:orientation)
            scene.update(fixture())
            exposeScene()
            try await settle();try await awaitPet();try assertLocked();try assertGeometry()
            let nativeProps=scene.testProps.filter(\.isVisible)
            let visibleRooms=scene.testState["rooms"] as? [WorkRow] ?? []
            try require(nativeProps.count==visibleRooms.count+1,"occupied rooms and toy do not have exactly one small prop each")
            for panel in nativeProps {
                try require(panel.frame.width<=24 && panel.frame.height<=24,"prop created an oversized hit region")
                try require(scene.testBackdrop.frame.insetBy(dx:-1,dy:-1).contains(panel.frame),"prop left miniature scene")
                try require(!panel.canBecomeKey && !panel.canBecomeMain && !panel.ignoresMouseEvents,"prop focus or mouse policy is wrong")
                try require(panel.level.rawValue==Int(CGWindowLevelForKey(.desktopIconWindow)),"prop is above its production desktop layer")
                for task in visibleButtons {
                    try require(!panel.frame.intersects(task.frame),"prop covers an existing task or shortcut")
                    try require(panel.level.rawValue<task.level.rawValue,"prop layer can outrank a task")
                }
            }
            let routed=opened.count
            let roster=try JSONSerialization.data(withJSONObject:visibleRooms,options:.sortedKeys)
            guard let bell=prop("敲窗招呼 · "),let toy=prop("纸球逗猫") else {throw DesktopTestFailure(description:"missing greeting or paper toy")}
            bell.performClick(nil)
            let greeting=try await awaitOffice({$0["activeGreeting"] as? WorkRow != nil},"greeting button did not reach WebKit")
            try require(count(greeting,"greetings")==1,"first greeting was not counted exactly once")
            for _ in 0..<4 {bell.performClick(nil)}
            try await pause(150)
            let repeated=try await officeSnapshot()
            try require(count(repeated,"greetings")==1,"rapid clicks stacked greetings")
            try await snapshot("office-greeting-"+orientation.rawValue)
            try require(opened.count==routed,"greeting invoked a task callback")
            let afterGreetingRoster=try JSONSerialization.data(withJSONObject:scene.testState["rooms"] ?? [],options:.sortedKeys)
            try require(afterGreetingRoster==roster,"cosmetic greeting changed task state")
            pass("\(orientation.rawValue): small non-key props avoid task controls; greeting uses real native callback and coalesces repeated clicks without task effects")

            stage="office play \(orientation.rawValue) non-click gestures"
            _=try await awaitOffice({$0["activeGreeting"] as? WorkRow == nil},"greeting did not finish")
            guard let bellWindow=bell.window else {throw DesktopTestFailure(description:"bell window disappeared")}
            func mouse(_ type:NSEvent.EventType,_ x:CGFloat=12)->NSEvent {
                NSEvent.mouseEvent(with:type,location:NSPoint(x:x,y:12),modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:bellWindow.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
            }
            let gestureBefore=count(try await officeSnapshot(),"greetings")
            bell.mouseDown(with:mouse(.leftMouseDown))
            bell.mouseDragged(with:mouse(.leftMouseDragged,20))
            bell.mouseUp(with:mouse(.leftMouseUp,20))
            bell.rightMouseDown(with:mouse(.rightMouseDown))
            bell.rightMouseUp(with:mouse(.rightMouseUp))
            try await pause(160)
            let afterGestures=try await officeSnapshot()
            try require(count(afterGestures,"greetings")==gestureBefore,"drag or right-click triggered greeting")
            pass("\(orientation.rawValue): prop dragging and right-click do not trigger fun actions (native event path)")

            stage="office play \(orientation.rawValue) paper chase"
            toy.performClick(nil)
            _=try await awaitOffice({count($0,"balls")==1},"paper toy did not start")
            for _ in 0..<3 {toy.performClick(nil)}
            try await pause(160)
            let afterBallClicks=try await officeSnapshot()
            try require(count(afterBallClicks,"balls")==1,"rapid clicks stacked paper balls")
            let started=try await petSnapshot()
            try require(started["ball"] as? WorkRow != nil,"paper interaction has no visible ball")
            try await snapshot("office-ball-"+orientation.rawValue)
            var sawBall=false,finishedBall=false,sawMovement=false
            let firstRect=coordinates(started["rect"])
            for _ in 0..<100 {
                let pet=try await petSnapshot()
                sawBall=sawBall || pet["ball"] as? WorkRow != nil
                if let a=firstRect,let b=coordinates(pet["rect"]),hypot(a[0]-b[0],a[1]-b[1])>2 {sawMovement=true}
                if sawBall && pet["ball"] as? WorkRow == nil {finishedBall=true;break}
                try await pause(100)
            }
            try require(sawBall && finishedBall && sawMovement,"paper chase did not move, finish and release its temporary ball")
            try require(opened.count==routed,"paper toy opened a task")
            pass("\(orientation.rawValue): native toy starts one bounded chase, the cat moves and the ball clears without task callbacks")

            stage="office play \(orientation.rawValue) employee encounter"
            let encounter=try await awaitOffice({count($0,"encounters")>0},"cat never received an employee response at an occupied desk",45)
            try require(count(encounter,"encounters")>0,"no autonomous employee-cat response")
            try await snapshot("office-encounter-"+orientation.rawValue)
            try require(opened.count==routed,"employee-cat response invoked a task")
            pass("\(orientation.rawValue): natural desk arrival produces an employee-cat encounter without synthetic clock or task effects")

            stage="office play \(orientation.rawValue) refresh and epoch cleanup"
            _=try await awaitOffice({inactive($0)},"encounter did not complete")
            bell.performClick(nil)
            _=try await awaitOffice({$0["activeGreeting"] as? WorkRow != nil},"fresh greeting did not start")
            let oldEpoch=scene.testState["officeEpoch"] as? Int ?? -1
            var refreshed=fixture();refreshed["testHeartbeat"]=1
            var refreshedRooms=refreshed["rooms"] as! [WorkRow]
            var refreshedTeam=refreshedRooms[0]["team"] as! [WorkRow]
            refreshedTeam[0]["say"]="进度文案刷新，任务身份保持不变"
            refreshedRooms[0]["team"]=refreshedTeam;refreshed["rooms"]=refreshedRooms
            scene.update(refreshed);try await pause(100)
            try require(scene.testState["officeEpoch"] as? Int==oldEpoch,"text-only refresh reset the office epoch")
            let preservedGreeting=try await officeSnapshot()
            try require(preservedGreeting["activeGreeting"] as? WorkRow != nil,"ordinary refresh cancelled greeting")
            guard let page=button(where:{$0.title.contains("/") && $0.title.contains("›")}) else {throw DesktopTestFailure(description:"missing page button")}
            // A press started on the old page must not become a greeting to a
            // different employee when its recycled native panel receives up.
            bell.mouseDown(with:mouse(.leftMouseDown))
            page.performClick(nil)
            bell.mouseUp(with:mouse(.leftMouseUp))
            try await pause(160)
            let afterPage=try await officeSnapshot()
            try require(inactive(afterPage),"page change retained a previous office's reaction")
            try require(scene.testState["officeEpoch"] as? Int != oldEpoch,"page change did not invalidate office input")
            let staleAccepted=try await input("greet",oldEpoch)
            try require(!staleAccepted,"stale-page greeting was accepted")
            guard let currentBell=prop("敲窗招呼 · ") else {throw DesktopTestFailure(description:"new page missing greeting")}
            currentBell.performClick(nil)
            _=try await awaitOffice({$0["activeGreeting"] as? WorkRow != nil},"new page bell failed")
            scene.beginPlacement();try await pause(120)
            try require(!scene.testProps.contains(where:{$0.isVisible}),"placement left fun props intercepting drags")
            let placing=try await officeSnapshot()
            try require(inactive(placing),"placement retained cosmetic reaction")
            scene.cancelPlacement();try await pause(120)
            prop("纸球逗猫")?.performClick(nil);try await pause(100)
            scene.setSuspended(true);try await pause(150)
            try require(!scene.testProps.contains(where:{$0.isVisible}),"sleep retained prop hit windows")
            let sleepingOffice=try await officeSnapshot(),sleepingPet=try await petSnapshot()
            try require(inactive(sleepingOffice),"sleep retained cosmetic reaction")
            try require(sleepingPet["ball"] as? WorkRow == nil,"sleep retained paper ball")
            scene.setSuspended(false);try await awaitPet()
            let alternate:MiniOrientation=orientation == .horizontal ? .vertical:.horizontal
            prop("敲窗招呼 · ")?.performClick(nil);try await pause(100)
            scene.configure(.mini,scale:50,orientation:alternate);try await pause(160)
            let changedLayout=try await officeSnapshot()
            try require(inactive(changedLayout),"layout change retained prior reaction")
            scene.configure(.mini,scale:50,orientation:orientation);try await pause(160)
            try assertLocked()
            pass("\(orientation.rawValue): ordinary refresh preserves feedback; paging rejects stale input; placement, sleep and layout changes clear reactions and hit windows")

            stage="office play \(orientation.rawValue) WindowServer prop routing"
            let receiver=probeWindow(frame:scene.testBackdrop.frame)
            exposeScene();try await awaitPet()
            for p in scene.testProps where p.isVisible {p.level=NSWindow.Level(rawValue:2);p.orderFrontRegardless();p.contentView?.displayIfNeeded()}
            for p in scene.testButtons where p.isVisible {p.level=NSWindow.Level(rawValue:4);p.orderFrontRegardless();p.contentView?.displayIfNeeded()}
            try await pause(150)
            for p in scene.testProps where p.isVisible {
                let point=NSPoint(x:p.frame.midX,y:p.frame.midY)
                if scene.testPet?.frame.contains(point)==true {continue}
                try require(NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:0)==p.windowNumber,"visible prop center did not receive WindowServer hit")
                let outside=NSPoint(x:p.frame.minX-3,y:p.frame.midY)
                if scene.testPet?.frame.contains(outside) != true && !scene.testButtons.contains(where:{$0.isVisible && $0.frame.contains(outside)}) {
                    try require(NSWindow.windowNumber(at:outside,belowWindowWithWindowNumber:0)==receiver.windowNumber,"prop enlarged its hit area into surrounding desktop")
                }
            }
            if let task=button(where:{$0.title.contains("待查收")}),let w=task.window {
                try require(NSWindow.windowNumber(at:NSPoint(x:w.frame.midX,y:w.frame.midY),belowWindowWithWindowNumber:0)==w.windowNumber,"task is not the top hit at its own center")
                let before=opened.count;task.performClick(nil)
                try require(opened.count==before+1 && opened.last?.hasPrefix("delivery:")==true,"task route changed after cosmetic interactions")
            } else {throw DesktopTestFailure(description:"missing delivery after cosmetic interactions")}
            receiver.orderOut(nil)
            pass("\(orientation.rawValue): WindowServer hits prop centers and task buttons while adjacent prop-free pixels reach the receiver")
            var vacant=fixture(1)
            var vacantRooms=vacant["rooms"] as! [WorkRow];vacantRooms[0]["team"]=[] as [WorkRow];vacant["rooms"]=vacantRooms
            scene.update(vacant);try await pause(160)
            try require(scene.testProps.filter(\.isVisible).count==1 && prop("敲窗招呼 · ")==nil && prop("纸球逗猫") != nil,"vacant office retained an employee greeting hit area")
            let emptyEpoch=scene.testState["officeEpoch"] as? Int ?? -1
            let emptyAccepted=try await input("greet",emptyEpoch)
            try require(!emptyAccepted,"vacant office accepted a greeting")
            scene.stop()
            try require(!scene.testProps.contains(where:{$0.isVisible}),"stop leaked a fun prop window")
        }
        try JSONSerialization.data(withJSONObject:["passed":report,"scope":"Synthetic tasks in real AppKit/WebKit, native event paths and WindowServer hit queries. No real approvals or global synthetic mouse input."],options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("office-play-results.json"))
    }

    // Roster sorting is checked separately in DesktopRosterTests.js. These
    // already-ranked fixtures exercise the native page state and real buttons.
    func runAttention() async throws {
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        defer {scene.stop()}
        func actor(_ id:String,_ attention:String="")->WorkRow {
            let state=attention.isEmpty ? "working" : attention=="delivery" ? "delivery" : attention=="meeting" ? "meeting" : "waiting"
            let labels=["approval":"待审批","input":"等回答","confirm":"待确认","meeting":"会议确认","delivery":"待查收"]
            return ["key":id+"/1","name":id,"source":"codex","slot":0,"state":state,
                    "label":labels[attention] ?? "处理中","attention":attention,
                    "priority":attention=="approval" ? 0 : attention=="delivery" ? 2 : attention.isEmpty ? 3 : 1,
                    "say":"我在整理测试","brief":"整理测试"]
        }
        func room(_ id:String,_ team:[WorkRow])->WorkRow {
            ["title":id,"style":0,"tint":"#85f6e4","lamp":false,"team":team,
             "priority":team.first?["priority"] ?? 4]
        }
        func model(_ rooms:[WorkRow],_ tick:Int=0)->WorkRow {
            ["rooms":rooms,"manager":"codex","prefs":["cute":true,"phase":"night","weather":"clear"],"testHeartbeat":tick]
        }
        func pageIndex()->Int {scene.testState["pageIndex"] as? Int ?? -1}
        func pageCount()->Int {scene.testState["pageCount"] as? Int ?? -1}
        func hiddenCount()->Int {scene.testState["hiddenAttentionCount"] as? Int ?? -1}
        func displayed(_ name:String)->Bool {
            (scene.testState["rooms"] as? [WorkRow] ?? []).contains { r in
                (r["team"] as? [WorkRow] ?? []).contains{$0["name"] as? String==name}
            }
        }
        func nextPage() throws {
            guard let next=button(where:{$0.title.contains("/") && $0.title.contains("›")}) else {
                throw DesktopTestFailure(description:stage+": ordinary page control missing")
            }
            next.performClick(nil)
        }
        func gotoPage(_ target:Int) throws {
            for _ in 0..<max(1,pageCount()+1) {
                if pageIndex()==target {return}
                try nextPage()
            }
            throw DesktopTestFailure(description:stage+": ordinary paging cannot reach page \(target)")
        }
        func attentionButton() throws ->NSButton {
            guard let result=button(where:{($0.toolTip ?? "").hasPrefix("当前页外还有 ")}) else {
                throw DesktopTestFailure(description:stage+": visible off-page attention entry missing")
            }
            return result
        }
        func assertBadge() async throws {
            let badge=try attentionButton()
            guard let panel=badge.window else {throw DesktopTestFailure(description:"attention button has no panel")}
            try require(scene.testBackdrop.frame.insetBy(dx:-1,dy:-1).contains(panel.frame),"attention button extends beyond the miniature scene")
            try require(panel.frame.width<=160 && panel.frame.height<=32,"attention entry creates an oversized desktop hit area")
            try require(!panel.canBecomeKey && !panel.canBecomeMain,"attention entry can steal keyboard focus")
            try require(!panel.ignoresMouseEvents,"attention entry cannot be clicked")
            try require(!(badge.toolTip ?? "").isEmpty,"attention entry has no accessible explanation")
            guard let geometry=scene.testState["miniLayout"] as? WorkRow,
                  let orientation=scene.testState["orientation"] as? String else {
                throw DesktopTestFailure(description:stage+": no geometry for rooftop pet overlap check")
            }
            // Sample a separate companion at its initial roof location. The
            // real companion continues roaming and keeps its interaction state.
            let input=try JSONSerialization.data(withJSONObject:["geometry":geometry,"orientation":orientation])
            let json=String(decoding:input,as:UTF8.self)
            let sample=try await scene.testWeb.evaluateJavaScript("(()=>{const input=\(json);const pet=window.DesktopPets.create();pet.configure(input.geometry,input.orientation);return pet.sample().rect;})()")
            guard let rect=coordinates(sample),rect.count==4 else {
                throw DesktopTestFailure(description:stage+": no independent rooftop pet sample")
            }
            let backdrop=scene.testBackdrop.frame
            let petFrame=NSRect(x:backdrop.minX+rect[0],y:backdrop.maxY-rect[1]-rect[3],width:rect[2],height:rect[3])
            try require(!panel.frame.intersects(petFrame),"attention entry overlaps the rooftop cat render bounds")
            try require(panel.frame.maxX<=petFrame.minX,"attention entry is not entirely left of the rooftop cat")
        }
        func assertRooftopPaths() async throws {
            stage="attention synthetic rooftop routes"
            var cases=[WorkRow]()
            for safe in [NSSize(width:600,height:340),NSSize(width:320,height:240),NSSize(width:1440,height:900)] {
                for orientation in MiniOrientation.allCases {
                    for scale in [38,50,62] {
                        let geometry=DesktopMiniLayout.make(orientation:orientation,scale:scale,safe:safe)
                        cases.append(["name":"\(Int(safe.width))x\(Int(safe.height)) \(orientation.rawValue) \(scale)",
                                      "geometry":geometry.json,"orientation":orientation.rawValue,
                                      "badge":[8.0,8.0,Double(geometry.attentionWidth),32.0]])
                    }
                }
            }
            let data=try JSONSerialization.data(withJSONObject:cases)
            let json=String(decoding:data,as:UTF8.self)
            // Virtual time keeps this exhaustive geometry check fast. Every
            // companion is independent of the live roaming/interaction state.
            let value=try await scene.testWeb.evaluateJavaScript("""
            (()=>\(json).map(test=>{
              const pet=window.DesktopPets.create();
              pet.configure(test.geometry,test.orientation);
              const roof=window.DesktopPets.routeFor(test.geometry,test.orientation).slice(0,2);
              const visited=[false,false],badge=test.badge;
              let leftRoof=false,samples=0;
              for(let now=0;now<=60000;now+=50){
                const state=pet.step(now,{playing:true,reduced:false}),rect=state.rect;
                samples++;
                if(rect[0]<badge[0]+badge[2]&&rect[0]+rect[2]>badge[0]&&
                   rect[1]<badge[1]+badge[3]&&rect[1]+rect[3]>badge[1]){
                  return {name:test.name,passed:false,samples,visited,leftRoof,
                    failure:'rooftop render intersects reminder',rect,badge,now};
                }
                if(state.region!=='roof'){leftRoof=true;break;}
                roof.forEach((point,index)=>{
                  if(Math.abs(rect[0]+state.anchor[0]-point.x)<0.01&&
                     Math.abs(rect[1]+state.anchor[1]-point.y)<0.01)visited[index]=true;
                });
              }
              return {name:test.name,passed:visited.every(Boolean)&&leftRoof,samples,visited,leftRoof};
            }))()
            """)
            guard let results=value as? [WorkRow],results.count==cases.count else {
                throw DesktopTestFailure(description:stage+": missing independent route results")
            }
            for result in results {
                try require(result["passed"] as? Bool==true,"rooftop path failed: \(result)")
            }
            pass("18 layouts: reminder avoids both rooftop stops and the complete path at 600x340, 320x240 and 1440x900, in both orientations at scales 38/50/62")
        }
        for orientation in MiniOrientation.allCases {
            stage="attention \(orientation.rawValue) initial visibility"
            scene.stop();scene=DesktopScene()
            scene.onOpen={ [weak self] action,key,_ in self?.opened.append(action+":"+key) }
            scene.configure(.mini,scale:38,orientation:orientation)
            let capacity=((scene.testState["miniLayout"] as? WorkRow)?["rooms"] as? [WorkRow])?.count ?? 0
            try require(capacity>0,"no miniature capacity")
            let ordinary=(0..<(capacity*2+1)).map{room("普通办公室 \($0)",[actor("worker-\($0)")])}
            let first=room("优先办公室",[actor("approval","approval"),actor("delivery","delivery")])
            var rooms=[first]+ordinary
            scene.update(model(rooms));try await settle()
            try require(pageIndex()==0 && displayed("approval") && displayed("delivery"),"initial pending work is not immediately visible")
            try assertLocked()
            pass("\(orientation.rawValue): initial approval and completion are visible with locked background and task controls")

            stage="attention \(orientation.rawValue) manual paging and visible reminder"
            try nextPage()
            try require(pageIndex()==1 && hiddenCount()==2,"off-page pending count is not visible after manual paging")
            try await assertBadge()
            let hint=try attentionButton().toolTip ?? ""
            try require(hint.contains("审批") && hint.contains("查收"),"off-page entry omits approval or delivery details")
            // A task's wording can refresh without creating a new obligation.
            var updated=ordinary
            var team=updated[0]["team"] as! [WorkRow]
            team[0]["say"]="普通工作进度发生变化"
            updated[0]["team"]=team
            rooms=[first]+updated
            scene.update(model(rooms,1));try await pause(80)
            try require(pageIndex()==1,"ordinary status refresh interrupted manual browsing")
            for scale in [38,50,62] {
                stage="attention \(orientation.rawValue) scale \(scale) reminder and rooftop cat"
                scene.configure(.mini,scale:scale,orientation:orientation)
                try gotoPage(1)
                try require(hiddenCount()==2,"scaled scene lost pending reminder counts")
                try await assertBadge()
            }
            scene.configure(.mini,scale:38,orientation:orientation)
            try gotoPage(1)
            stage="attention \(orientation.rawValue) manual paging and visible reminder"
            try attentionButton().performClick(nil)
            try require(pageIndex()==0 && displayed("approval"),"attention entry did not return to pending work")
            try gotoPage(pageCount()-1)
            try require(pageIndex()>0,"normal pages became unreachable while pending work exists")
            pass("\(orientation.rawValue): manual paging survives ordinary refresh; direct reminder entry works without covering the rooftop cat at scales 38/50/62; ordinary pages remain reachable")

            stage="attention \(orientation.rawValue) delivery and approval transitions"
            scene.update(model(ordinary,2))
            try gotoPage(pageCount()-1)
            var changed=ordinary
            changed[0]=room("新完成办公室",[actor("new-delivery","delivery")])
            scene.update(model(changed,3))
            try require(pageIndex()==0 && displayed("new-delivery"),"new completion remained on a hidden page")
            try gotoPage(pageCount()-1)
            changed[0]=room("新审批办公室",[actor("new-approval","approval")])
            scene.update(model(changed,4))
            try require(pageIndex()==0 && displayed("new-approval"),"same-count replacement by a new approval did not surface")
            try gotoPage(pageCount()-1)
            changed[0]=room("待回应办公室",[actor("same-task","input")])
            scene.update(model(changed,5))
            try gotoPage(pageCount()-1)
            changed[0]=room("待审批办公室",[actor("same-task","approval")])
            scene.update(model(changed,6))
            try require(pageIndex()==0 && displayed("same-task"),"same-key input-to-approval transition was missed")
            pass("\(orientation.rawValue): completion, same-count replacement and same-key approval upgrade each become visible")

            let known=(0..<capacity).map{room("审批办公室 \($0)",[actor("known-\($0)","approval")])}

            stage="attention \(orientation.rawValue) simultaneous priorities and door sign"
            var mixed=known
            mixed[0]=room("审批与工作并行",[actor("known-0","approval"),actor("sign-worker")])
            scene.update(model(mixed+ordinary,7));try gotoPage(0)
            try await pause(160)
            let sign=try await scene.testWeb.evaluateJavaScript("document.querySelector('.boards .plate em')?.textContent || ''") as? String ?? ""
            try require(sign.contains("待审批"),"working status hid an approval on the office sign")
            mixed[0]=room("审批与查收并行",[actor("known-0","approval"),actor("simultaneous-delivery","delivery")])
            let mostUrgent=room("新增审批",[actor("simultaneous-approval","approval")])
            scene.update(model(mixed+[mostUrgent]+ordinary,8))
            try require(pageIndex()==1 && displayed("simultaneous-approval"),"new earlier delivery took precedence over a new approval on a later page")
            pass("\(orientation.rawValue): approval remains visible on mixed office signs and wins over simultaneous delivery regardless of room order")

            stage="attention \(orientation.rawValue) pending overflow and callbacks"
            scene.update(model(known+ordinary,9));try gotoPage(0)
            let overflow=room("审批办公室 新",[actor("overflow","approval")])
            scene.update(model(known+[overflow]+ordinary,10))
            try require(pageIndex()==1 && displayed("overflow"),"new equal-priority item beyond the first page was not shown")
            try require(hiddenCount()==capacity,"overflow page lost its off-page reminder count")
            try await assertBadge()
            guard let task=button(where:{($0.toolTip ?? "").contains(" · overflow · 待审批")}) else {
                throw DesktopTestFailure(description:"overflow approval has no task button")
            }
            task.performClick(nil)
            try require(opened.last=="waiting:overflow/1","approval button lost its exact routing key")
            try attentionButton().performClick(nil)
            try require(pageIndex()==0 && displayed("known-0"),"overflow reminder did not reach the other approval page")
            let replacement=room("审批办公室 新",[actor("replacement","approval")])
            scene.update(model(known+[replacement]+ordinary,11))
            try require(pageIndex()==1 && displayed("replacement"),"same number of pending tasks hid a new off-page task")
            pass("\(orientation.rawValue): new pending work beyond one page is shown, other pending pages remain advertised, and callbacks preserve exact keys")

            stage="attention \(orientation.rawValue) layout switch and shrinking pages"
            try gotoPage(pageCount()-1)
            let alternate:MiniOrientation=orientation == .horizontal ? .vertical : .horizontal
            scene.configure(.mini,scale:38,orientation:alternate)
            try require(pageIndex()==0 && displayed("known-0"),"switching orientation did not foreground pending work")
            try gotoPage(pageCount()-1)
            scene.update(model([room("剩余办公室",[actor("only-worker")])],12))
            try require(pageIndex()==0 && pageCount()==1,"removed offices left an invalid page")
            try require(hiddenCount()==0 && button(where:{($0.toolTip ?? "").hasPrefix("当前页外还有 ")}) == nil,"resolved tasks left a stale attention entry")
            try assertLocked()
            pass("\(orientation.rawValue): layout changes foreground pending work and removed offices clamp pagination without stale reminders")
        }
        try await assertRooftopPaths()
        try JSONSerialization.data(withJSONObject:["passed":report,
            "scope":"Real native page state, button callbacks, mini layout bounds and WebKit; sorted synthetic rosters, no real task operations."],
            options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("attention-results.json"))
    }

    func runLayers() async throws {
        stage="desktop-only modes and companion integration"
        let defaults=UserDefaults.standard
        let keys=["studioDisplayMode","studioDesktopLayer.mini","studioDesktopLayer.city"]
        let saved=keys.map {defaults.object(forKey:$0)}
        defer {for (key,value) in zip(keys,saved) {defaults.set(value,forKey:key)}}
        defaults.set("window",forKey:"studioDisplayMode")
        for mode in ["mini","city"] {defaults.set("floating",forKey:"studioDesktopLayer."+mode)}
        let host=NSWindow(contentRect:NSRect(x:0,y:0,width:650,height:460),styleMask:[.titled,.miniaturizable],backing:.buffered,defer:false)
        host.isReleasedWhenClosed=false
        let hostWeb=WKWebView(frame:host.contentLayoutRect)
        host.contentView=hostWeb
        hostWeb.loadHTMLString("<script>window.setStudioDisplay=()=>{};window.peekStudioRequest=()=>true;</script>",baseURL:nil)
        for _ in 0..<100 {
            if (try? await hostWeb.evaluateJavaScript("typeof window.peekStudioRequest")) as? String == "function" {break}
            try await pause(30)
        }
        let main=NSMenu(),display=StudioDisplay(window:host,web:hostWeb,main:main)
        let menu=main.items.first!.submenu!
        func select(_ title:String) throws {
            guard let item=menu.item(withTitle:title),let action=item.action else {throw DesktopTestFailure(description:"missing menu item "+title)}
            try require(NSApp.sendAction(action,to:item.target,from:item),"menu action failed")
        }
        defer {display.dismissRequest();display.testCompanion.stop();host.orderOut(nil);scene.stop()}
        scene.stop()
        for mode in [StudioMode.mini,.city] {
            try select(mode.title)
            scene=display.testScene!;scene.update(fixture());try await settle()
            try require(menu.item(withTitle:"始终置顶")==nil && menu.item(withTitle:"置于应用下方")==nil,"obsolete layer options remained")
            try require(menu.item(withTitle:"桌面猫")?.submenu != nil,"missing independent companion menu")
            try require(scene.testBackdrop.level.rawValue<NSWindow.Level.normal.rawValue,"legacy floating preference still raised a large scene")
            if mode == .mini {scene.beginPlacement()}
            host.orderFrontRegardless();display.syncStudioVisibility()
            func hidden() throws {
                let windows=[scene.testBackdrop]+scene.testButtons+scene.testProps+[scene.testPet,scene.testEditor].compactMap{$0}
                try require(windows.allSatisfy{!$0.isVisible},"main studio and desktop scene appeared together")
            }
            try hidden()
            scene.update(fixture(7));scene.setSuspended(true);scene.setSuspended(false)
            NotificationCenter.default.post(name:NSApplication.didChangeScreenParametersNotification,object:nil)
            scene.testWeb.reload();try await settle();try hidden()
            try require(!scene.isPlacing,"opening main studio retained placement mode")
            host.orderOut(nil);display.syncStudioVisibility();try await pause(200)
            try require(scene.testBackdrop.isVisible,"scene failed to restore after closing studio")
            scene.onOpen?("waiting","test",scene.testBackdrop.frame.origin)
            for _ in 0..<70 {if display.testRequest?.isVisible==true {break};try await pause(30)}
            try require(display.testRequest?.isVisible==true,"desktop task detail stopped opening")
            display.dismissRequest()
            pass("\(mode.title): no floating option, old preference ignored, full studio remains exclusive through refresh/reload and details still open")
        }
        try select("窗口")
        display.updateCompanion(book:["desktopCats":["orange"],"parcels":[]],rows:[])
        host.orderFrontRegardless();display.syncStudioVisibility();try await pause(250)
        try require(display.testCompanion.testWindows.allSatisfy{!$0.isVisible},"companion remained beside the full studio")
        host.orderOut(nil);display.syncStudioVisibility()
        for _ in 0..<100 {if display.testCompanion.testWindows[0].isVisible {break};try await pause(50)}
        try require(display.testScene==nil && display.testCompanion.testWindows[0].isVisible,"companion depends on miniature or city mode")
        pass("companion is independent of scene modes and follows full-studio visibility")
    }

    func runFullScreenSpaces() async throws {
        stage="separate full-screen application setup"
        func window(_ frame:NSRect,pid:Int=9,layer:Int=0,alpha:Double=1)->WorkRow {
            [kCGWindowOwnerPID as String:pid,kCGWindowLayer as String:layer,kCGWindowAlpha as String:alpha,
             kCGWindowBounds as String:frame.dictionaryRepresentation]
        }
        let primary=NSRect(x:0,y:0,width:1512,height:982)
        let full=window(NSRect(x:0,y:33,width:1512,height:949))
        func covered(_ items:[WorkRow],screen:NSRect=NSRect(x:0,y:0,width:1512,height:982),safeTop:CGFloat=32)->Bool {
            DesktopSpacePolicy.covered(screen,safeTop:safeTop,by:items,ownPID:1,desktopTop:982)
        }
        try require(covered([full]),"notched full-screen content was missed")
        try require(!covered([window(NSRect(x:0,y:33,width:1512,height:879))]),"ordinary maximized window was treated as full-screen")
        try require(!covered([window(primary,pid:1),window(primary,layer:3),window(primary,alpha:0)]),"own/overlay/transparent windows were treated as other full-screen apps")
        let left=NSRect(x:-1920,y:-100,width:1920,height:1080)
        let leftFull=window(NSRect(x:-1920,y:2,width:1920,height:1080))
        try require(covered([leftFull],screen:left,safeTop:0),"negative display coordinates were converted incorrectly")
        try require(!covered([leftFull]),"a full-screen app on another display hid this desktop")
        pass("full-screen visibility guard handles notches and negative display coordinates, excluding ordinary maximized, own and unrelated-display windows")
        let defaults=UserDefaults.standard
        let keys=["studioDisplayMode","studioDesktopLayer.mini","studioDesktopLayer.city"]
        let saved=keys.map{defaults.object(forKey:$0)}
        for key in keys {defaults.removeObject(forKey:key)}
        defer {for (key,value) in zip(keys,saved) {defaults.set(value,forKey:key)}}
        let host=NSWindow(contentRect:NSRect(x:0,y:0,width:650,height:460),styleMask:[.titled],backing:.buffered,defer:false)
        host.isReleasedWhenClosed=false
        let hostWeb=WKWebView(frame:host.contentLayoutRect)
        host.contentView=hostWeb
        hostWeb.loadHTMLString("<script>window.setStudioDisplay=()=>{};window.peekStudioRequest=()=>true;</script>",baseURL:nil)
        for _ in 0..<100 {
            if (try? await hostWeb.evaluateJavaScript("typeof window.peekStudioRequest")) as? String == "function" {break}
            try await pause(30)
        }
        let main=NSMenu(),display=StudioDisplay(window:host,web:hostWeb,main:main)
        guard let menu=main.items.first?.submenu else {throw DesktopTestFailure(description:"missing display menu")}
        func select(_ title:String) throws {
            guard let item=menu.item(withTitle:title),let action=item.action else {throw DesktopTestFailure(description:"missing menu item "+title)}
            try require(NSApp.sendAction(action,to:item.target,from:item),"menu action failed: "+title)
        }
        defer {display.dismissRequest();host.orderOut(nil)}
        try select("微缩工作室")
        scene.stop();scene=display.testScene!
        let scope=out.appendingPathComponent("space-probe-"+UUID().uuidString)
        try FileManager.default.createDirectory(at:scope,withIntermediateDirectories:true)
        try Data().write(to:scope.appendingPathComponent("probe-test"))
        scene.configure(.mini,scale:50,layer:.floating)
        scene.update(fixture());try await settle();try await awaitPet()
        guard let screen=scene.screen,let number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber else {throw DesktopTestFailure(description:"missing scene display")}
        let other=Process()
        other.executableURL=out.appendingPathComponent("FullScreenSpaceProbe.app/Contents/MacOS/FullScreenSpaceProbe")
        other.arguments=[scope.path,number.stringValue]
        try other.run()
        defer {scene.stop();if other.isRunning {other.terminate()}}
        func status()->WorkRow {
            guard let data=try? Data(contentsOf:scope.appendingPathComponent("status.json")) else {return [:]}
            return (try? JSONSerialization.jsonObject(with:data) as? WorkRow) ?? [:]
        }
        func awaitPhase(_ phase:String) async throws {
            for _ in 0..<200 {
                let current=status()
                if current["phase"] as? String==phase,current["active"] as? Bool==true {return}
                if !other.isRunning || current["phase"] as? String=="failed" {break}
                try await pause(50)
            }
            throw DesktopTestFailure(description:"full-screen probe did not reach \(phase): \(status())")
        }
        func command(_ text:String) throws {try text.write(to:scope.appendingPathComponent("command"),atomically:true,encoding:.utf8)}
        func sceneWindows()->[NSWindow] {
            [scene.testBackdrop]+scene.testButtons+scene.testProps+[scene.testPet,scene.testEditor].compactMap{$0}
        }
        func onscreenIDs()->Set<Int> {
            let rows=CGWindowListCopyWindowInfo(.optionOnScreenOnly,kCGNullWindowID) as? [WorkRow] ?? []
            return Set(rows.compactMap{$0[kCGWindowNumber as String] as? Int})
        }
        var samples=[WorkRow]()
        try await awaitPhase("normal")
        try require(status()["pid"] as? Int != Int(ProcessInfo.processInfo.processIdentifier),"full-screen probe is not an independent app")
        for mode in [StudioMode.mini,.city] {
            for layer in [DesktopLayer.desktop] {
                stage="\(mode.rawValue) \(layer.rawValue) full-screen exclusion"
                try select(mode.title)
                scene.configure(mode,scale:50,layer:layer);scene.update(fixture());try await settle()
                if mode == .mini,layer == .floating {try await awaitPet();scene.beginPlacement()}
                scene.onOpen?("waiting","test",scene.testBackdrop.frame.origin)
                for _ in 0..<60 {if display.testRequest?.isVisible == true {break};try await pause(30)}
                guard let quick=display.testRequest,quick.isVisible else {throw DesktopTestFailure(description:"quick detail did not open before full-screen")}
                try require(scene.testBackdrop.isOnActiveSpace,"desktop scene did not appear on the normal Space")
                try command("enter");try await awaitPhase("full");try await pause(350)
                for tick in 0..<5 {
                    scene.update(fixture(6+tick))
                    // Reconfiguration, new controls and a late load must not
                    // order any overlay onto the other app's Space.
                    if tick==1 {scene.configure(mode,scale:62,layer:layer)}
                    if tick==2 {scene.testWeb.reload();try await settle()}
                    scene.findPet();scene.beginPlacement()
                    scene.onOpen?("waiting","late-test",scene.testBackdrop.frame.origin)
                    try await pause(180)
                    let windows=sceneWindows()+[quick],ids=onscreenIDs()
                    let leaked=windows.filter {ids.contains($0.windowNumber)}
                    samples.append(["mode":mode.rawValue,"layer":layer.rawValue,"tick":tick,"fullScreen":true,"leaked":leaked.map(\.windowNumber)])
                    try require(status()["active"] as? Bool==true,"ordering desktop windows pulled the user out of the full-screen Space")
                    let order=(CGWindowListCopyWindowInfo(.optionOnScreenOnly,kCGNullWindowID) as? [WorkRow] ?? []).compactMap{$0[kCGWindowNumber as String] as? Int}
                    if !leaked.isEmpty {
                        let rows=CGWindowListCopyWindowInfo(.optionOnScreenOnly,kCGNullWindowID) as? [WorkRow] ?? []
                        let probe=rows.filter{($0[kCGWindowOwnerPID as String] as? Int)==Int(other.processIdentifier)}.map { row in
                            row.filter{[kCGWindowBounds,kCGWindowLayer,kCGWindowAlpha,kCGWindowNumber,kCGWindowOwnerPID].map{$0 as String}.contains($0.key)}
                        }
                        print("DIAGNOSTIC", "screen",screen.frame,"safeTop",screen.safeAreaInsets.top,"desktopTop",NSScreen.screens.first?.frame.maxY ?? -1,"covered",DesktopSpacePolicy.covered(screen),"probe",probe)
                    }
                    try require(leaked.isEmpty,"desktop windows leaked onto full-screen: \(leaked.map{($0.windowNumber,$0.level.rawValue,order.firstIndex(of:$0.windowNumber) ?? -1)}); probe=\(status()), probeIndex=\(order.firstIndex(of:status()["window"] as? Int ?? -1) ?? -1)")
                    try require(scene.testState["playing"] as? Bool==false && scene.testState["interacting"] as? Bool==false,"hidden full-screen desktop retained animation or interaction")
                    try require(display.testRequest==nil && host.contentView === hostWeb,"quick detail remained open or reopened over full-screen")
                }
                try command("exit");try await awaitPhase("normal");try await pause(300)
                scene.cancelPlacement();scene.update(fixture());try await pause(200)
                try require(scene.testBackdrop.isOnActiveSpace && onscreenIDs().contains(scene.testBackdrop.windowNumber),"scene failed to return after exiting full-screen")
                try require(scene.testBackdrop.level==layer.level(.artwork),"full-screen round trip changed the selected level")
                if mode == .mini,layer == .floating {try await awaitPet()}
                samples.append(["mode":mode.rawValue,"layer":layer.rawValue,"fullScreen":false,"restored":true])
                pass("\(mode.title) · \(layer.title) stays off a separate app's full-screen Space through live refresh/reload, then returns")
            }
        }
        try JSONSerialization.data(withJSONObject:samples,options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("fullscreen-space-results.json"))
        try command("quit")
        for _ in 0..<40 {if !other.isRunning {break};try await pause(50)}
    }

    // This regression intentionally never calls exposeScene or overrides a
    // playing/visibility flag. A changing roster is delivered at the same
    // two-second cadence as the product, while room geometry stays unchanged.
    func runDesktopLayer() async throws {
        stage="real desktop layer setup"
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        let started=ProcessInfo.processInfo.systemUptime
        let expectedLevel=Int(CGWindowLevelForKey(.desktopWindow))+1
        let expectedPetLevel=Int(CGWindowLevelForKey(.desktopIconWindow))+1
        var trace=[WorkRow]()
        var heartbeat=0
        func heartbeatModel(_ tick:Int)->WorkRow {
            var model=fixture(3)
            var rooms=model["rooms"] as! [WorkRow]
            for i in rooms.indices {
                var team=rooms[i]["team"] as! [WorkRow]
                team[0]["say"]="真实桌面层状态刷新 \(tick)"
                team[0]["state"]=tick%2==0 ? "working" : "waiting"
                team[0]["label"]=tick%2==0 ? "处理中" : "等回答"
                rooms[i]["title"]="桌面巡游回归 \(i+1) · \(tick)"
                rooms[i]["team"]=team
            }
            model["rooms"]=rooms
            return model
        }
        func writeTrace(_ status:String) throws {
            let data:[String:Any]=["status":status,"heartbeatCount":heartbeat,"samples":trace,
                "scope":"Unmodified desktop window levels; real two-second roster updates; no forced playing or renderer draw calls"]
            try JSONSerialization.data(withJSONObject:data,options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("desktop-layer-trace.json"))
        }
        scene.onOpen={ [weak self] action,key,_ in self?.opened.append(action+":"+key) }
        scene.configure(.mini,scale:50,orientation:.vertical)
        scene.update(heartbeatModel(heartbeat))
        try await settle()
        try require(scene.testBackdrop.level.rawValue==expectedLevel,"desktop regression accidentally raised the scene")
        guard let layout=scene.testState["miniLayout"] as? WorkRow,
              let floors=layout["rooms"] as? [WorkRow],floors.count>=2 else {
            throw DesktopTestFailure(description:"real desktop regression needs a display tall enough for at least two floors")
        }
        let rosterTimer=Timer(timeInterval:2,repeats:true) { [weak self] _ in
            Task { @MainActor in
                guard let self else {return}
                heartbeat+=1
                self.scene.update(heartbeatModel(heartbeat))
            }
        }
        RunLoop.main.add(rosterTimer,forMode:.common)
        defer {rosterTimer.invalidate();scene.stop()}
        do {
            stage="real desktop layer autonomous roaming"
            for sample in 0...64 {
                // This only reads diagnostics. It neither paints a frame nor
                // advances the model clock; the production loop owns both.
                let web=try await scene.testWeb.evaluateJavaScript("""
                    ({pet:window.desktopPetSnapshot?.()||null,
                      hidden:document.hidden,visibility:document.visibilityState,
                      reduced:matchMedia('(prefers-reduced-motion: reduce)').matches})
                    """) as? WorkRow ?? [:]
                let frame=scene.testBackdrop.frame
                trace.append(["elapsed":ProcessInfo.processInfo.systemUptime-started,
                    "heartbeat":heartbeat,"nativePlaying":scene.testState["playing"] ?? NSNull(),
                    "occlusion":scene.testBackdrop.occlusionState.rawValue,
                    "level":scene.testBackdrop.level.rawValue,"epoch":scene.testState["petEpoch"] ?? NSNull(),
                    "frame":[frame.minX,frame.minY,frame.width,frame.height],
                    "petVisible":scene.testPet?.isVisible == true,
                    "petLevel":scene.testPet.map{$0.level.rawValue as Any} ?? NSNull(),"web":web])
                try require(scene.testBackdrop.level.rawValue==expectedLevel,"scene left the true desktop layer")
                if let pet=scene.testPet {try require(pet.level.rawValue==expectedPetLevel,"pet was raised above its production layer")}
                if sample%10==0 {
                    try writeTrace("observing")
                    let p=web["pet"] as? WorkRow ?? [:]
                    print("DESKTOP",sample,"seconds; heartbeats",heartbeat,"region",p["region"] ?? "none","room",p["room"] ?? -1,"time",p["time"] ?? -1)
                    fflush(stdout)
                }
                if sample<64 {try await pause(1000)}
            }
            try writeTrace("observed")
            let samples=trace.compactMap{($0["web"] as? WorkRow)?["pet"] as? WorkRow}
            let regions=Set(samples.compactMap{$0["region"] as? String})
            let rooms=Set(samples.compactMap{($0["room"] as? NSNumber)?.intValue})
            try require(heartbeat>=30,"the normal two-second roster refresh did not run")
            try require(samples.count>=60,"insufficient real-time pet snapshots")
            try require(!(trace.contains{($0["web"] as? WorkRow)?["reduced"] as? Bool == true}),"roaming expectation requires system Reduce Motion to be off; setting was not changed")
            try require(regions.contains("stairs") && regions.contains("desk"),"cat did not leave the roof for stairs and workstations: \(regions)")
            try require(rooms.contains(1),"cat did not reach the second floor under repeated roster refreshes: \(rooms)")
            guard let first=coordinates(samples.first?["rect"]) else {throw DesktopTestFailure(description:"no initial cat rect")}
            let travelled=samples.compactMap{coordinates($0["rect"])}.contains{hypot($0[0]-first[0],$0[1]-first[1])>80}
            try require(travelled,"cat remained at its initial rooftop position")
            let early=trace.filter{($0["elapsed"] as? Double ?? 999)<22}.compactMap{($0["web"] as? WorkRow)?["pet"] as? WorkRow}
            try require(early.contains{($0["region"] as? String) != "roof"},"cat did not leave the initial roof within 22 seconds")
            pass("true desktop-layer cat leaves the roof, visits desks and reaches the second floor across 64 seconds of two-second roster refreshes")

            stage="real desktop layer part input and rubbing"
            try await awaitPet()
            let before=opened.count
            var responses=Set<String>()
            for part in ["head","back","paw","tail"] {
                guard let panel=scene.testPet,let view=panel.contentView,
                      let zone=scene.testPetZones.first(where:{$0["part"] as? String==part}),
                      let r=coordinates(zone["rect"]) else {throw DesktopTestFailure(description:"missing desktop cat \(part)")}
                let point=NSPoint(x:r[0]+r[2]/2,y:r[1]+r[3]/2)
                func event(_ type:NSEvent.EventType,_ dx:CGFloat=0)->NSEvent {
                    NSEvent.mouseEvent(with:type,location:view.convert(NSPoint(x:point.x+dx,y:point.y),to:nil),modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:panel.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
                }
                view.mouseDown(with:event(.leftMouseDown))
                try await pause(100)
                let down=try await petSnapshot()
                try require(down["held"] as? Bool==true && down["kind"] as? String==part,"desktop \(part) touch did not reach the pet model")
                responses.insert(down["label"] as? String ?? "")
                let position=panel.frame.origin
                view.mouseDragged(with:event(.leftMouseDragged,12))
                view.mouseDragged(with:event(.leftMouseDragged,-12))
                try await pause(180)
                let rubbed=try await petSnapshot()
                try require(rubbed["kind"] as? String=="knead" && rubbed["held"] as? Bool==true,"desktop rubbing did not produce kneading")
                try require(panel.frame.origin==position,"rubbing allowed the desktop cat to walk away")
                view.mouseUp(with:event(.leftMouseUp))
                try await pause(100)
                let released=try await petSnapshot()
                try require(released["held"] as? Bool==false,"desktop mouse-up did not release the cat")
            }
            try require(responses.count==4,"desktop body-part responses were not distinct")
            try require(opened.count==before,"desktop pet input changed a task callback")
            pass("all four desktop-layer body parts respond, rubbing freezes the cat, and release works without task callbacks (unit event path)")

            stage="real desktop layer sleep and recovery"
            scene.setSuspended(true)
            try await pause(200)
            let suspended=try await petSnapshot()
            try require(scene.testPet?.isVisible != true,"sleep left a desktop pet hotspot")
            try await pause(2600)
            let sleeping=try await petSnapshot()
            try require(coordinates(sleeping["rect"])==coordinates(suspended["rect"]),"roster refresh moved the sleeping cat")
            scene.setSuspended(false)
            try await awaitPet()
            let resumed=try await petSnapshot()
            guard let start=coordinates(resumed["rect"]),let sleepingRect=coordinates(sleeping["rect"]) else {throw DesktopTestFailure(description:"missing resume geometry")}
            try require(hypot(start[0]-sleepingRect[0],start[1]-sleepingRect[1])<30,"resume teleported the cat")
            var moved=false
            for _ in 0..<20 {
                try await pause(500)
                if let r=coordinates((try await petSnapshot())["rect"]),hypot(r[0]-start[0],r[1]-start[1])>5 {moved=true;break}
            }
            try require(moved,"cat did not resume roaming after sleep")
            pass("true desktop-layer sleep pauses motion and removes hit regions; wake restores interaction and continuous roaming")
            try await desktopLayerHitCheck(expectedLevel:expectedLevel,expectedPetLevel:expectedPetLevel)
            try writeTrace("passed")
            try JSONSerialization.data(withJSONObject:["passed":report,"scope":"True production window levels, real roster refresh cadence, native input and WindowServer hit routing. Native input events are unit-path checks, not synthetic global mouse input."],options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("desktop-layer-results.json"))
        } catch {
            try? writeTrace("failed: "+String(describing:error))
            throw error
        }
    }
    func desktopLayerHitCheck(expectedLevel:Int,expectedPetLevel:Int) async throws {
        stage="real desktop layer WindowServer routing"
        let frame=scene.testBackdrop.frame
        // Both fixtures stay at desktop levels. The upper transparent anchor
        // lets WindowServer query below ordinary user windows without moving,
        // hiding, activating or otherwise changing any of those windows.
        let receiver=NSWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        receiver.isReleasedWhenClosed=false
        receiver.title="桌面层命中回归接收窗口"
        receiver.level=NSWindow.Level(rawValue:expectedPetLevel-1)
        receiver.backgroundColor=NSColor.black.withAlphaComponent(0.02)
        receiver.isOpaque=false;receiver.hasShadow=false
        receiver.orderFrontRegardless()
        let anchor=NSWindow(contentRect:frame,styleMask:.borderless,backing:.buffered,defer:false)
        anchor.isReleasedWhenClosed=false
        anchor.title="桌面层命中回归查询锚点"
        anchor.level=NSWindow.Level(rawValue:expectedPetLevel+4)
        anchor.backgroundColor=NSColor.black.withAlphaComponent(0.01)
        anchor.isOpaque=false;anchor.hasShadow=false;anchor.ignoresMouseEvents=true
        anchor.orderFrontRegardless()
        defer {anchor.orderOut(nil);receiver.orderOut(nil)}
        try await awaitPet()
        guard let panel=scene.testPet,let view=panel.contentView,
              let head=scene.testPetZones.first(where:{$0["part"] as? String=="head"}),
              let rect=coordinates(head["rect"]) else {throw DesktopTestFailure(description:"missing desktop pet hit receiver")}
        // Hold via the native view while testing its current four-part mask.
        // This prevents the probe itself racing normal locomotion.
        let p=NSPoint(x:rect[0]+rect[2]/2,y:rect[1]+rect[3]/2)
        let event=NSEvent.mouseEvent(with:.leftMouseDown,location:view.convert(p,to:nil),modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:panel.windowNumber,context:nil,eventNumber:1,clickCount:1,pressure:1)!
        view.mouseDown(with:event)
        defer {
            if let up=NSEvent.mouseEvent(with:.leftMouseUp,location:event.locationInWindow,modifierFlags:[],timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:panel.windowNumber,context:nil,eventNumber:2,clickCount:1,pressure:1) {view.mouseUp(with:up)}
        }
        try await pause(250)
        try require(scene.testBackdrop.level.rawValue==expectedLevel && panel.level.rawValue==expectedPetLevel,"hit checks changed production window levels")
        for zone in scene.testPetZones {
            guard let point=zonePoint(zone,in:panel) else {throw DesktopTestFailure(description:"invalid desktop zone")}
            let hit=NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:anchor.windowNumber)
            try require(hit==panel.windowNumber,"desktop body \(zone["part"] ?? "?") hit \(hit), expected \(panel.windowNumber)")
        }
        let corner=NSPoint(x:panel.frame.minX+0.5,y:panel.frame.maxY-0.5)
        let outside=NSPoint(x:panel.frame.minX-5,y:panel.frame.midY)
        for point in [corner,outside] {
            let hit=NSWindow.windowNumber(at:point,belowWindowWithWindowNumber:anchor.windowNumber)
            try require(hit==receiver.windowNumber,"desktop cat corner or surrounding pixels swallowed input: \(hit), expected \(receiver.windowNumber)")
        }
        try require(scene.testBackdrop.ignoresMouseEvents,"desktop artwork began accepting mouse input")
        pass("WindowServer at production desktop levels hits the cat body while transparent corners and surrounding pixels pass through")
    }

    func startInteractive() async throws {
        // --interactive-only also starts with the check's initial scene.
        // Stop it before replacing the owner so no background view survives.
        scene.stop()
        try FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
        interactiveStarted=ProcessInfo.processInfo.systemUptime
        if let token=interactiveEventMonitor {NSEvent.removeMonitor(token)}
        interactiveNativeEvents=[]
        // App-local observation for this isolated harness only. Events are
        // returned unchanged; no global monitor or input synthesis is used.
        interactiveEventMonitor=NSEvent.addLocalMonitorForEvents(matching:[.leftMouseDown,.leftMouseUp,.rightMouseDown,.rightMouseUp]) { [weak self] event in
            guard let self else {return event}
            let window=event.window ?? NSApp.window(withWindowNumber:event.windowNumber)
            let content=window?.contentView
            let point=event.locationInWindow
            let local=content?.convert(point,from:nil) ?? point
            let hit=content?.hitTest(local)
            self.interactiveNativeEvents.append([
                "type":String(describing:event.type),"windowNumber":event.windowNumber,
                "identifier":window?.identifier?.rawValue ?? "", "title":window?.title ?? "",
                "point":[point.x,point.y],"contentPoint":[local.x,local.y],
                "contentClass":content.map{String(describing:type(of:$0))} ?? "none",
                "hitClass":hit.map{String(describing:type(of:$0))} ?? "none",
                "needsPanelToBecomeKey":hit?.needsPanelToBecomeKey ?? false,
                "windowCanBecomeKey":window?.canBecomeKey ?? false,"appActive":NSApp.isActive,
                "elapsed":ProcessInfo.processInfo.systemUptime-self.interactiveStarted])
            if self.interactiveNativeEvents.count>60 {self.interactiveNativeEvents.removeFirst()}
            return event
        }
        interactionHistory=[];lastInteractionStamp=nil
        try Data("[]\n".utf8).write(to:out.appendingPathComponent("current-mouse-interactions.json"))
        try JSONSerialization.data(withJSONObject:["events":[String:Int]()],options:[.prettyPrinted,.sortedKeys]).write(to:out.appendingPathComponent("mouse-events.json"))
        scene=DesktopScene()
        scene.configure(.mini,scale:50,orientation:.horizontal)
        scene.update(fixture(3))
        exposeScene()
        try await settle()
        let safe=NSScreen.screens.first!.visibleFrame
        let receiver=probeWindow(frame:safe)
        (receiver.contentView as? MouseProbe)?.output=out.appendingPathComponent("mouse-events.json")
        probe=receiver
        let host=receiver.contentView!
        let actions:[(String,Selector)]=[("调整位置",#selector(begin)),("完成锁定",#selector(finish)),("取消",#selector(cancel)),("横/竖切换",#selector(orient)),("找猫",#selector(cat)),("暂停/恢复猫",#selector(endCat)),("退出测试",#selector(quit))]
        for (i,pair) in actions.enumerated() {
            let button=NSButton(title:pair.0,target:self,action:pair.1)
            button.frame=NSRect(x:CGFloat(i)*102+20,y:host.bounds.height-48,width:100,height:32)
            button.autoresizingMask = [.minYMargin]
            host.addSubview(button)
        }
        scene.beginPlacement()
        scene.testMoveEditor(to:NSPoint(x:safe.midX-scene.testBackdrop.frame.width/2,y:safe.midY-scene.testBackdrop.frame.height/2))
        scene.finishPlacement()
        scene.onStateChange={ [weak self] in self?.frontInteractiveLayers() }
        frontInteractiveLayers()
        interactiveTimer=Timer.scheduledTimer(withTimeInterval:0.15,repeats:true) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self,!self.polling else {return}
                self.polling=true
                self.interactiveSnapshot=(try? await self.petSnapshot()) ?? [:]
                self.interactiveOfficeSnapshot=(try? await self.officeSnapshot()) ?? [:]
                self.recordInteractiveSnapshot()
                if let until=self.pinUntil {
                    if Date()>=until || self.interactiveSnapshot["held"] as? Bool==true || !["find","idle"].contains(self.interactiveSnapshot["kind"] as? String ?? "idle") {self.pinUntil=nil}
                    else {
                        // Read and extend in one WebKit turn so a touch that
                        // arrived after the earlier snapshot cannot be erased.
                        let kept=try? await self.scene.testWeb.evaluateJavaScript("""
                            (()=>{const p=window.desktopPetSnapshot();
                            if(!p||p.held||!['find','idle'].includes(p.kind))return false;
                            window.findDesktopPet();return true})()
                            """)
                        if kept as? Bool != true {self.pinUntil=nil}
                    }
                }
                self.frontInteractiveLayers()
                self.polling=false
            }
        }
        print("INTERACTIVE READY — the background is raised only inside this isolated test to make real input pass through visible artwork. Event counts: .build/mini-tests/mouse-events.json")
        fflush(stdout)
    }
    func recordInteractiveSnapshot() {
        var row=WorkRow()
        for key in ["kind","held","rub","label","region","moving"] {
            row[key]=interactiveSnapshot[key] ?? NSNull()
        }
        guard let stamp=try? JSONSerialization.data(withJSONObject:row,options:.sortedKeys),stamp != lastInteractionStamp else {return}
        lastInteractionStamp=stamp
        row["elapsed"]=ProcessInfo.processInfo.systemUptime-interactiveStarted
        interactionHistory.append(row)
        if let data=try? JSONSerialization.data(withJSONObject:interactionHistory,options:[.prettyPrinted,.sortedKeys]) {
            try? data.write(to:out.appendingPathComponent("current-mouse-interactions.json"),options:.atomic)
        }
    }
    func frontInteractiveLayers() {
        scene.testBackdrop.level=NSWindow.Level(rawValue:1)
        scene.testBackdrop.orderFrontRegardless()
        for panel in scene.testProps where panel.isVisible {panel.level=NSWindow.Level(rawValue:2);panel.orderFrontRegardless()}
        for panel in scene.testButtons where panel.isVisible {panel.level=NSWindow.Level(rawValue:4);panel.orderFrontRegardless()}
        for panel in [scene.testEditor,scene.testPet].compactMap({$0}) where panel.isVisible {panel.level=NSWindow.Level(rawValue:3);panel.orderFrontRegardless()}
        updateMarkers()
    }
    func updateMarkers() {
        guard let probe,let view=probe.contentView as? MouseProbe,
              let geometry=scene.testState["miniLayout"] as? WorkRow,
              let rooms=geometry["rooms"] as? [WorkRow],
              let first=coordinates(rooms.first?["rect"]) else {return}
        let frame=scene.testBackdrop.frame
        func local(_ x:CGFloat,_ y:CGFloat)->NSPoint {
            NSPoint(x:frame.minX+x-probe.frame.minX,y:frame.maxY-y-probe.frame.minY)
        }
        view.markers=[(local(first[0]+first[2]*0.5,first[1]+first[3]*0.7),"房间穿透测试点"),
                      (local(35,17),"摆放拖动点（先点调整位置）")]
        var props=[WorkRow]()
        for (index,panel) in scene.testProps.enumerated() where panel.isVisible {
            let point=NSPoint(x:panel.frame.midX-probe.frame.minX,y:panel.frame.midY-probe.frame.minY)
            let hint=(panel.contentView as? NSButton)?.toolTip ?? ""
            let label=hint.hasPrefix("纸球") ? "纸球玩具" : "敲窗门铃 \(index+1)"
            view.markers.append((point,label))
            props.append(["label":label,"hint":hint,"receiverPoint":[point.x,point.y],
                          "frame":[panel.frame.minX,panel.frame.minY,panel.frame.width,panel.frame.height],
                          "windowNumber":panel.windowNumber,
                          "needsPanelToBecomeKey":panel.contentView?.needsPanelToBecomeKey ?? false,
                          "isEnabled":(panel.contentView as? NSButton)?.isEnabled ?? false])
        }
        var zones=[WorkRow]()
        if let panel=scene.testPet {
            for zone in scene.testPetZones {
                if let point=zonePoint(zone,in:panel) {
                    let p=NSPoint(x:point.x-probe.frame.minX,y:point.y-probe.frame.minY)
                    let part=zone["part"] as? String ?? "?"
                    view.markers.append((p,"猫咪·"+part))
                    zones.append(["part":part,"receiverPoint":[p.x,p.y]])
                }
            }
        }
        view.petLabel=(interactiveSnapshot["label"] as? String ?? "")+" held="+String(interactiveSnapshot["held"] as? Bool ?? false)
        view.needsDisplay=true
        var summary:[String:Any] = ["sceneFrame":[frame.minX,frame.minY,frame.width,frame.height],
                                  "receiverFrame":[probe.frame.minX,probe.frame.minY,probe.frame.width,probe.frame.height],
                                  "editing":scene.testEditor?.isVisible == true,"catInteractive":scene.testPet?.isVisible == true,
                                  "zones":zones,"pet":interactiveSnapshot,"props":props,"office":interactiveOfficeSnapshot,
                                  "propPointerTrace":scene.testPropPointerTrace,"nativeEvents":interactiveNativeEvents]
        if let pet=scene.testPet {summary["petFrame"]=[pet.frame.minX,pet.frame.minY,pet.frame.width,pet.frame.height]}
        if let data=try? JSONSerialization.data(withJSONObject:summary,options:[.prettyPrinted,.sortedKeys]) {try? data.write(to:out.appendingPathComponent("interactive-state.json"))}
    }
    @objc func begin(){scene.beginPlacement();frontInteractiveLayers()}
    @objc func finish(){scene.finishPlacement();frontInteractiveLayers()}
    @objc func cancel(){scene.cancelPlacement();frontInteractiveLayers()}
    @objc func orient(){interactiveVertical.toggle();scene.configure(.mini,scale:50,orientation:interactiveVertical ? .vertical:.horizontal);frontInteractiveLayers()}
    @objc func cat(){pinUntil=Date().addingTimeInterval(60);scene.testWeb.evaluateJavaScript("window.findDesktopPet()",completionHandler:nil);frontInteractiveLayers()}
    @objc func endCat(){interactiveSuspended.toggle();scene.setSuspended(interactiveSuspended);frontInteractiveLayers()}
    @objc func quit(){interactiveTimer?.invalidate();if let token=interactiveEventMonitor {NSEvent.removeMonitor(token);interactiveEventMonitor=nil};scene.stop();probe?.orderOut(nil);exit(0)}
}

@main private struct DesktopSceneTestMain {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.accessory)
        let check=DesktopSceneCheck()
        Task { @MainActor in
            do {
                if CommandLine.arguments.contains("--fullscreen-spaces") {
                    try await check.runFullScreenSpaces()
                    exit(0)
                }
                if CommandLine.arguments.contains("--layers") {
                    try await check.runLayers()
                    exit(0)
                }
                if CommandLine.arguments.contains("--attention") {
                    try await check.runAttention()
                    exit(0)
                }
                if CommandLine.arguments.contains("--office-play") {
                    try await check.runOfficePlay()
                    exit(0)
                }
                if CommandLine.arguments.contains("--office-pointer") {
                    try await check.runOfficePointer()
                    exit(0)
                }
                if CommandLine.arguments.contains("--desktop-layer") {
                    try await check.runDesktopLayer()
                    exit(0)
                }
                if CommandLine.arguments.contains("--interactive-only") {
                    try await check.startInteractive()
                } else {
                    try await check.run()
                    if CommandLine.arguments.contains("--interactive") {try await check.startInteractive()}
                    else {exit(0)}
                }
            } catch {
                print("FAIL",check.stage,String(describing:error))
                if let details=try? await check.scene.testWeb.evaluateJavaScript("JSON.stringify({errors:window.desktopTestErrors,url:location.href,hidden:document.body.hidden})") {print(details)}
                check.scene.stop()
                exit(1)
            }
        }
        app.run()
    }
}
