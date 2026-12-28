import AppKit
import WebKit

private struct Failure:Error {let message:String}
@MainActor private func check(_ condition:Bool,_ message:String) throws {if !condition {throw Failure(message:message)}}
@MainActor private func pause(_ ms:UInt64) async throws {try await Task.sleep(nanoseconds:ms*1_000_000)}

@MainActor private func run() async throws {
    let out=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(".build/cat-tests")
    let suite="local.neon.cat-check."+UUID().uuidString,defaults=UserDefaults(suiteName:suite)!
    defer {defaults.removePersistentDomain(forName:suite)}
    let cat=DesktopCat(defaults:defaults)
    defer {cat.stop()}
    var book:[String:Any]=["desktopCats":["orange","tux","cream","cindy"],"leisure":["catName":"元宵"],"parcels":[]]
    var opened=[String]()
    cat.onOpen={opened.append($0+":"+$1)}
    cat.update(book:book,rows:[]);cat.setStudioVisible(false)
    for _ in 0..<200 {if cat.testWindows[0].isVisible {break};try await pause(50)}
    try check(cat.testWindows[0].isVisible,"cat did not render")
    let keyBefore=NSApp.keyWindow
    try await pause(200)
    let state=try await cat.testWeb.evaluateJavaScript("window.desktopCatSnapshot()") as! [String:Any]
    try check(state["coat"] as? String=="orange" && state["playing"] as? Bool==true,"starter cat not running")
    try check(cat.testWindows.allSatisfy{!$0.canBecomeKey && !$0.canBecomeMain},"companion can steal keyboard focus")
    let under=NSWindow(contentRect:cat.testWindows[0].frame,styleMask:.borderless,backing:.buffered,defer:false)
    under.backgroundColor = .blue;under.isReleasedWhenClosed=false;under.orderFrontRegardless()
    defer {under.orderOut(nil)}
    try await pause(200)
    let frame=cat.testWindows[0].frame
    try check(NSWindow.windowNumber(at:NSPoint(x:frame.minX+56,y:frame.minY+35),belowWindowWithWindowNumber:0)==cat.testWindows[1].windowNumber,"cat body does not receive clicks")
    try check(NSWindow.windowNumber(at:NSPoint(x:frame.minX+2,y:frame.minY+2),belowWindowWithWindowNumber:0)==under.windowNumber,"transparent corner blocks the app underneath")
    under.orderOut(nil)
    cat.touch("head");try await pause(200)
    let touched=try await cat.testWeb.evaluateJavaScript("window.desktopCatSnapshot().phase")
    try check(touched as? String=="head" && NSApp.keyWindow === keyBefore,"touch did not animate or stole focus")
    let image=try await cat.testWeb.takeSnapshot(configuration:nil)
    if let tiff=image.tiffRepresentation,let rep=NSBitmapImageRep(data:tiff),let png=rep.representation(using:.png,properties:[:]) {
        try png.write(to:out.appendingPathComponent("companion.png"))
    }
    func menuAction(_ menu:NSMenu,_ title:String) throws {
        guard let item=menu.item(withTitle:title),let action=item.action else {throw Failure(message:"missing menu action "+title)}
        try check(NSApp.sendAction(action,to:item.target,from:item),"menu action failed")
    }
    let choices=cat.makeMenu().item(withTitle:"更换猫咪")!.submenu!
    try check(choices.items.count==4 && choices.item(withTitle:"雪球")==nil,"locked cat exposed")
    try menuAction(choices,"cindy");try await pause(120)
    try check(cat.testSelected=="cindy","cindy selection failed")
    func capture(_ name:String) async throws {
        let image=try await cat.testWeb.takeSnapshot(configuration:nil)
        let rep=NSBitmapImageRep(data:image.tiffRepresentation!)!
        try rep.representation(using:.png,properties:[:])!.write(to:out.appendingPathComponent(name+".png"))
    }
    for value in [75,100,125,150,200] {
        let sizes=cat.makeMenu().item(withTitle:"猫咪大小")!.submenu!
        try menuAction(sizes,value==100 ? "100% · 默认":"\(value)%")
        try await pause(100)
        let size=NSSize(width:112*CGFloat(value)/100,height:92*CGFloat(value)/100)
        try check(cat.testWindows[0].frame.size==size && cat.testInput.bounds.size==size,"mismatched size")
        let canvas=try await cat.testWeb.evaluateJavaScript("document.querySelector('canvas').clientWidth")
        try check(canvas as? Int==Int(size.width),"canvas did not resize")
        let sharp=try await cat.testWeb.evaluateJavaScript("document.querySelector('canvas').width === Math.round(innerWidth * devicePixelRatio)")
        try check(sharp as? Bool==true,"backing resolution mismatch")
        try await capture("size-\(value)")
        cat.touch(at:NSPoint(x:size.width*0.55,y:size.height*0.81));try await pause(80)
        let part=try await cat.testWeb.evaluateJavaScript("window.desktopCatSnapshot().phase")
        try check(part as? String=="paw","scaled paw target failed")
    }
    let large=cat.testWindows[0].frame
    under.setFrame(large,display:true);under.orderFrontRegardless();try await pause(150)
    try check(NSWindow.windowNumber(at:NSPoint(x:large.minX+156,y:large.minY+65),belowWindowWithWindowNumber:0)==cat.testWindows[1].windowNumber,"scaled input mask failed")
    try check(NSWindow.windowNumber(at:NSPoint(x:large.minX+2,y:large.minY+2),belowWindowWithWindowNumber:0)==under.windowNumber,"scaled corner blocked")
    under.orderOut(nil)
    let games=cat.makeMenu().item(withTitle:"陪猫玩一会儿")!.submenu!
    for (title,id) in [("拍毛线球","yarn"),("喂小鱼","fish"),("扑蝴蝶","butterfly"),("伸懒腰","stretch"),("打个盹","nap")] {
        try menuAction(games,title);try await pause(id=="stretch" ? 1300:350)
        let active=try await cat.testWeb.evaluateJavaScript("window.desktopCatSnapshot().phase")
        try check(active as? String==id,"activity did not start")
        try await capture(id)
    }
    print("PASS five sizes, scaled click mask, transparent corners, paw detection and five interactions")
    try menuAction(choices,"奶糖");try await pause(100)
    try check(cat.testSelected=="cream","owned cat selection failed")
    let anchor=cat.testAnchor
    cat.drag(by:NSPoint(x:-40,y:25));cat.finishDrag()
    try check(cat.testAnchor != anchor,"drag did not move the activity area")
    let newAnchor=cat.testAnchor
    cat.open();try check(opened.last==":","double-click route did not open studio")
    print("PASS transparent corners, body hit region, focus, touch animation, unlocked selection and draggable activity area")

    let approval:[String:Any]=["id":"task","turn":"turn","state":"waiting","waitingKind":"approval","approvals":[["approvalId":"one"]]]
    book["parcels"]=[["id":"done","key":"done/turn","read":false]]
    cat.update(book:book,rows:[approval]);try await pause(1100)
    let gap=cat.testWindows[2].frame.minY-cat.testWindows[0].frame.minY
    try check(abs(gap-172)<1,"bubble did not follow resized cat, offset \(gap)")
    try check(cat.testSoundCount==1,"new work did not produce one aggregated mew")
    cat.testBubble.performClick(nil)
    try check(opened.last=="waiting:task/turn","approval bubble did not prioritize the exact task")
    for _ in 0..<3 {cat.update(book:book,rows:[approval]);try await pause(150)}
    try check(cat.testSoundCount==1,"unchanged work repeated its sound")
    cat.update(book:book,rows:[]);cat.testBubble.performClick(nil)
    try check(opened.last=="delivery:done/turn","completion bubble lost its exact receipt")
    try menuAction(cat.makeMenu(),"隐藏桌面猫")
    try check(cat.testWindows.allSatisfy{!$0.isVisible},"hide left a companion window")
    cat.update(book:book,rows:[approval]);try await pause(900)
    try check(cat.testSoundCount==1,"hidden companion emitted sound")
    try menuAction(cat.makeMenu(),"显示桌面猫")
    try menuAction(cat.makeMenu(),"猫咪提醒声音")
    cat.setStudioVisible(true);try await pause(100)
    try check(cat.testWindows.allSatisfy{!$0.isVisible},"cat remained beside main studio")
    cat.setStudioVisible(false);cat.suspend(true)
    try check(cat.testWindows.allSatisfy{!$0.isVisible},"sleep left cat windows")
    cat.suspend(false);try await pause(200)
    try check(cat.testWindows[0].isVisible,"cat failed to resume")
    print("PASS exact approval/completion routes, one-shot sound, hide, mute, main-window exclusivity and suspension")

    cat.stop()
    let restored=DesktopCat(defaults:defaults)
    defer {restored.stop()}
    restored.update(book:book,rows:[approval]);restored.setStudioVisible(false)
    for _ in 0..<100 {if restored.testWindows[0].isVisible {break};try await pause(50)}
    try check(restored.testWindows[0].frame.width==224,"restart lost cat size")
    try check(restored.testSelected=="cream" && restored.muted && hypot(restored.testAnchor.x-newAnchor.x,restored.testAnchor.y-newAnchor.y)<1,"restart lost selection, audio or position")
    try check(restored.testSoundCount==0,"startup replayed old alerts")
    book["parcels"]=[];restored.update(book:book,rows:[]);restored.hover(false)
    let initial=restored.testWindows[0].frame.origin
    var moved=false
    for _ in 0..<160 {
        try await pause(100)
        let point=restored.testWindows[0].frame.origin
        try check(abs(point.x-restored.testAnchor.x)<=91 && abs(point.y-restored.testAnchor.y)<1,"cat escaped its activity range")
        if abs(point.x-initial.x)>12 {moved=true;break}
    }
    try check(moved,"cat did not roam autonomously")
    restored.hover(true)
    // Drain tracking events from the last native window move before this
    // logical hover check; this test does not move the user's real pointer.
    try await pause(150);restored.hover(true)
    let still=restored.testWindows[0].frame
    try await pause(400)
    try check(restored.testWindows[0].frame==still,"cat kept running away from the pointer")
    print("PASS restart persistence, silent initial backlog, bounded live roaming and hover pause")

    if CommandLine.arguments.contains("--fullscreen") {
        let scope=out.appendingPathComponent("probe-"+UUID().uuidString)
        try FileManager.default.createDirectory(at:scope,withIntermediateDirectories:true)
        try Data().write(to:scope.appendingPathComponent("probe-test"))
        let screen=restored.testWindows[0].screen!,number=screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as! NSNumber
        let other=Process();other.executableURL=out.appendingPathComponent("FullScreenSpaceProbe.app/Contents/MacOS/FullScreenSpaceProbe")
        other.arguments=[scope.path,number.stringValue];try other.run()
        defer {if other.isRunning {other.terminate()}}
        func status()->[String:Any] {
            guard let data=try? Data(contentsOf:scope.appendingPathComponent("status.json")) else {return [:]}
            return (try? JSONSerialization.jsonObject(with:data) as? [String:Any]) ?? [:]
        }
        func wait(_ phase:String) async throws {
            for _ in 0..<160 {if status()["phase"] as? String==phase && status()["active"] as? Bool==true {return};try await pause(50)}
            throw Failure(message:"probe did not enter "+phase)
        }
        func command(_ value:String) throws {try value.write(to:scope.appendingPathComponent("command"),atomically:true,encoding:.utf8)}
        try await wait("normal");try command("enter");try await wait("full");try await pause(500)
        restored.update(book:book,rows:[approval]);try await pause(200)
        let rows=CGWindowListCopyWindowInfo(.optionOnScreenOnly,kCGNullWindowID) as? [[String:Any]] ?? []
        let ids=rows.compactMap{$0[kCGWindowNumber as String] as? Int}
        let probeNumber=status()["window"] as! Int,probeIndex=ids.firstIndex(of:probeNumber)!
        for window in restored.testWindows {
            try check(window.isOnActiveSpace && (ids.firstIndex(of:window.windowNumber) ?? Int.max)<probeIndex,"cat or bubble failed to float above another app's real full-screen window")
        }
        try check(NSWorkspace.shared.frontmostApplication?.processIdentifier==other.processIdentifier,"companion stole activation from full-screen app")
        try menuAction(restored.makeMenu(),"隐藏桌面猫");try await pause(150)
        try check(restored.testWindows.allSatisfy{!$0.isVisible},"full-screen hide failed")
        try menuAction(restored.makeMenu(),"显示桌面猫");try await pause(200)
        try check(restored.testWindows[0].isOnActiveSpace && status()["active"] as? Bool==true,"restoring cat left the full-screen Space")
        try command("exit");try await wait("normal");try await pause(200)
        try check(restored.testWindows[0].isVisible,"cat failed to return from full-screen")
        try command("quit")
        print("PASS real separate-app full-screen overlay and bubble, no focus theft, hide/show and exit restoration")
    }
    try DesktopCat.meowData().write(to:out.appendingPathComponent("meow.wav"))
}

@main struct DesktopCatTests {
    @MainActor static func main() {
        NSApplication.shared.setActivationPolicy(.accessory)
        Task { @MainActor in
            do {try await run();print("PASS desktop companion integration");exit(0)}
            catch {print("FAIL",error);exit(1)}
        }
        NSApp.run()
    }
}
