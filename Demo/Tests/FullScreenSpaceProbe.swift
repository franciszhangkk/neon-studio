import AppKit

// A separate, disposable app supplies a real native full-screen Space. It
// uses only its own window and a test-owned command directory; no input is
// injected into the user's applications and no accessibility access is used.
@MainActor private final class SpaceProbe:NSObject,NSApplicationDelegate,NSWindowDelegate {
    private let root:URL
    private let screenNumber:String
    private var window:NSWindow!
    private var timer:Timer?
    private var phase="starting", command="", last=Data()
    init(root:URL,screenNumber:String) {self.root=root;self.screenNumber=screenNumber}
    func applicationDidFinishLaunching(_ note:Notification) {
        let screen=NSScreen.screens.first { ($0.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.stringValue == screenNumber } ?? NSScreen.main!
        let safe=screen.visibleFrame
        window=NSWindow(contentRect:NSRect(x:safe.midX-250,y:safe.midY-160,width:500,height:320),styleMask:[.titled,.closable,.resizable,.miniaturizable],backing:.buffered,defer:false)
        window.title="全屏空间回归 · 临时测试窗口"
        window.collectionBehavior=[.fullScreenPrimary]
        window.isReleasedWhenClosed=false
        window.delegate=self
        window.backgroundColor=NSColor(srgbRed:0.08,green:0.13,blue:0.21,alpha:1)
        let label=NSTextField(labelWithString:"正在验证桌面窗口的全屏显示\n测试结束后此窗口会自动关闭")
        label.textColor = .white
        label.alignment = .center
        label.frame=NSRect(x:20,y:140,width:460,height:60)
        label.autoresizingMask=[.minYMargin,.maxYMargin,.width]
        window.contentView?.addSubview(label)
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        phase="normal";writeStatus()
        timer=Timer.scheduledTimer(withTimeInterval:0.1,repeats:true) { [weak self] _ in
            MainActor.assumeIsolated {self?.tick()}
        }
    }
    private func tick() {
        if let next=try? String(contentsOf:root.appendingPathComponent("command"),encoding:.utf8),next != command {
            command=next
            switch next {
            case "enter" where phase=="normal":window.toggleFullScreen(nil)
            case "exit" where phase=="full":window.toggleFullScreen(nil)
            case "quit":NSApp.terminate(nil)
            default:break
            }
        }
        writeStatus()
    }
    private func writeStatus() {
        let row:[String:Any]=["phase":phase,"pid":ProcessInfo.processInfo.processIdentifier,"window":window.windowNumber,
                              "full":window.styleMask.contains(.fullScreen),"active":window.isOnActiveSpace,
                              "screen":(window.screen?.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.stringValue ?? "",
                              "bounds":[window.frame.minX,window.frame.minY,window.frame.width,window.frame.height]]
        guard let data=try? JSONSerialization.data(withJSONObject:row,options:.sortedKeys),data != last else {return}
        last=data;try? data.write(to:root.appendingPathComponent("status.json"),options:.atomic)
    }
    func windowWillEnterFullScreen(_ n:Notification) {phase="entering";writeStatus()}
    func windowDidEnterFullScreen(_ n:Notification) {phase="full";writeStatus()}
    func windowWillExitFullScreen(_ n:Notification) {phase="exiting";writeStatus()}
    func windowDidExitFullScreen(_ n:Notification) {phase="normal";writeStatus()}
    func windowDidFailToEnterFullScreen(_ w:NSWindow) {phase="failed";writeStatus()}
    func applicationShouldTerminateAfterLastWindowClosed(_ app:NSApplication)->Bool {true}
}

@main private struct FullScreenSpaceProbeMain {
    @MainActor static func main() {
        guard CommandLine.arguments.count==3 else {exit(2)}
        let root=URL(fileURLWithPath:CommandLine.arguments[1])
        guard FileManager.default.fileExists(atPath:root.appendingPathComponent("probe-test").path) else {exit(2)}
        let app=NSApplication.shared
        app.setActivationPolicy(.regular)
        let delegate=SpaceProbe(root:root,screenNumber:CommandLine.arguments[2])
        app.delegate=delegate
        withExtendedLifetime(delegate) {app.run()}
    }
}
