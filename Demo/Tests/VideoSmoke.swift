import AppKit
import AVFoundation
import AVKit
import WebKit

/// The --videos build resolves these references inside .build/video-sample.
func videoFixture() -> [String:Any] {
    let now = Date().timeIntervalSince1970
    let text = """
    ## 霓虹工作室 · 入夜

    窗外亮起霓虹灯，镜头缓缓扫过三间工作室。

    ![夜景短片](night.mp4)

    **片长约 8 秒**，保留了完整的窗景和走廊。

    ### 其他素材

    [缺失](missing.mp4)

    ![远程参考](https://example.invalid/night.mp4)
    """
    let messages:[[String:Any]] = [
        ["role":"user","at":now-60,"text":"想看看夜景短片，能直接在这里播放吗？"],
        ["role":"assistant","at":now-30,"final":true,"text":text]
    ]
    return ["messages":messages]
}

/// Use the actual script message handler, native poster generator and player.
@MainActor func videoSmoke(_ web:WKWebView) async throws {
    func run(_ test:String) async throws {
        _ = try await web.callAsyncJavaScript("""
            const q = s=>document.querySelector(s);
            const poster = ()=>q('#panel .chatVideo[data-video] img');
            const ready = ()=>poster()?.complete&&poster().naturalWidth>0&&poster().naturalHeight>0;
            const mode = ()=>q('#panel [data-do=markdownMode]').click();
            async function waitFor(check,reason){
                for(let i=0;i<200;i++){
                    if(check())return;
                    window.stepReplay(60);
                    await new Promise(resolve=>setTimeout(resolve,50));
                }
                throw Error(reason);
            }
            \(test)
            """,arguments:[:],contentWorld:.page)
    }
    func playerView(_ root:NSView?) -> AVPlayerView? {
        guard let root else { return nil }
        if let view = root as? AVPlayerView { return view }
        for child in root.subviews {
            if let view = playerView(child) { return view }
        }
        return nil
    }
    func failure(_ reason:String) -> NSError {
        NSError(domain:"VideoSmoke",code:1,userInfo:[NSLocalizedDescriptionKey:reason])
    }
    func waitFor(_ reason:String,_ check:() -> Bool) async throws {
        for _ in 0..<200 {
            if check() { return }
            try await Task.sleep(nanoseconds:50_000_000)
        }
        throw failure(reason)
    }

    try await run("""
        const now=Date.now()/1000;
        const job=(id,source,studio)=>({id,source,studio,parent:'',turn:'edit',state:'working',
            start:now-90,at:now,step:'剪辑夜景短片',log:[]});
        const rows=[job('pixel','codex','film'),job('antigravity:plan','antigravity','film'),
            job('cindy:light','cindy','city'),job('key','codex','city'),job('moss','codex','garden')];
        const archive={id:'pixel',turn:'night',key:'pixel/night',source:'codex',studio:'film',
            read:true,assistants:0,at:now-30};
        const floor={rows,names:{film:'夜航短片',city:'像素城计划',garden:'灵感花园'},
            online:Object.keys(platforms),cindyBridge:true,prefs:{quick:true,cute:true,phase:'night',weather:'clear'},
            book:{...blank(),credits:60,themes:{city:0,film:1,garden:2},recent:['city','film','garden'],
                parcels:[archive],looks:{pixel:0,'antigravity:plan':2,'cindy:light':3,key:1,moss:4}}};
        studioFeed(floor);
        act('original');
        window.stepReplay(8000);
        act('mail');
        q('#panel [data-do=letter]').click();
        await waitFor(()=>q('#panel .messages'),'No fixture transcript');
        act('first');
        await waitFor(ready,'Missing local video poster');
        if(Math.abs(poster().naturalWidth/poster().naturalHeight-1672/940)>.03)
            throw Error('Incorrect video poster dimensions');
        act('last');
        await waitFor(()=>q('#panel .chatVideo.missing'),'Missing video did not fall back');
        if(q('#panel .messages img[src^="http"],#panel .messages video,#panel .messages source')||
            !q('#panel .messages').textContent.includes('远程参考'))
            throw Error('Remote video should remain a reference');
        studioFeed({...floor});
        act('first');
        await waitFor(ready,'Lost poster on feed refresh');
        const chat=q('#panel .messages');
        const card=poster().closest('.chatVideo');
        const bounds=()=>card.getBoundingClientRect();
        const viewport=chat.getBoundingClientRect();
        chat.scrollTop+=Math.max(0,bounds().bottom-viewport.bottom+12);
        if(bounds().top<viewport.top-1||bounds().bottom>viewport.bottom+1||
            [q('#panel'),chat].some(el=>el.scrollWidth>el.clientWidth+1))
            throw Error('Video card clipped in the sidebar');
        q('#toast').hidden=true;
        window.stepReplay(500);
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    let config = WKSnapshotConfiguration()
    config.afterScreenUpdates = true
    config.snapshotWidth = NSNumber(value:web.bounds.width/(web.window?.backingScaleFactor ?? 1))
    let image = try await web.takeSnapshot(configuration:config)
    guard let tiff=image.tiffRepresentation,
          let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:])
    else { throw CocoaError(.fileWriteUnknown) }
    let output=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
        .appendingPathComponent(".build/video-inline.png")
    try png.write(to:output)

    guard let window=web.window,playerView(window.contentView)==nil
    else { throw failure("Player appeared before the poster was clicked") }
    try await run("poster().closest('[data-video]').click()")
    try await waitFor("Missing AVPlayerView") { playerView(window.contentView)?.player != nil }
    guard let view=playerView(window.contentView),let player=view.player,
          view.showsFullScreenToggleButton,!view.isHiddenOrHasHiddenAncestor
    else { throw failure("Player or full-screen control is hidden") }
    defer { player.pause() }
    try await waitFor("Local playback did not start") {
        player.timeControlStatus == .playing && player.currentTime().seconds.isFinite
    }
    let start=player.currentTime().seconds
    try await waitFor("Playback clock stalled") { player.currentTime().seconds > start+0.25 }
    try await run("studioFeed({...live});await waitFor(ready,'Poster lost during playback')")
    guard playerView(window.contentView)?.player === player,player.rate>0,view.isReadyForDisplay
    else { throw failure("Live refresh replaced or stopped the player") }
    player.pause()
    let paused=player.currentTime().seconds
    try await Task.sleep(nanoseconds:300_000_000)
    guard player.rate == 0,abs(player.currentTime().seconds-paused)<0.05
    else { throw failure("Clock advanced while paused") }
    if CommandLine.arguments.contains("--video-fullscreen") {
        func toggle(in v:NSView) -> NSButton? {
            if let b=v as? NSButton {
                let description=[b.accessibilityLabel(),b.image?.accessibilityDescription].compactMap{$0}.joined(separator:" ").lowercased()
                if description.contains("full screen") || description.contains("全屏") {return b}
            }
            for c in v.subviews {if let b=toggle(in:c) {return b}}
            return nil
        }
        guard let delegate=view.delegate as? StudioVideo,let enter=toggle(in:view)
        else { throw failure("System full screen button not found") }
        enter.performClick(nil)
        try await waitFor("Failed to enter AVKit full screen") { delegate.expanded }
        player.play()
        try await waitFor("Video did not play in full screen"){player.currentTime().seconds > paused+0.25}
        guard let active = NSApp.keyWindow,
              let escape=NSEvent.keyEvent(with:.keyDown,location:.zero,modifierFlags:[],
                   timestamp:ProcessInfo.processInfo.systemUptime,windowNumber:active.windowNumber,
                   context:nil,characters:"\u{1b}",charactersIgnoringModifiers:"\u{1b}",isARepeat:false,keyCode:53)
        else {throw failure("No active playback window")}
        NSApp.sendEvent(escape)
        try await Task.sleep(nanoseconds:1_000_000_000)
        print("After escape",delegate.expanded,view.window===window,NSApp.keyWindow===window)
        try await waitFor("Failed to exit AVKit full screen") { !delegate.expanded && view.window===window }
        print("PASS native full screen entry, playback and exit")
    }
    player.play()
    try await waitFor("Playback did not resume") { player.currentTime().seconds > paused+0.25 }
    try await run("window.closeStudioVideo()")
    try await waitFor("Player still active after close") {
        player.rate == 0 && (view.window == nil || view.isHiddenOrHasHiddenAncestor)
    }
    try await run("""
        if(panel!=='letter'||reading?.key!=='pixel/night'||!ready())throw Error('Transcript lost on close');
        mode();
        if(q('#panel .chatVideo')||!q('#panel .final .rawText')?.textContent.includes('![夜景短片](night.mp4)'))
            throw Error('Raw mode changed the video reference');
        mode();
        act('first');
        await waitFor(ready,'Poster missing on return to formatted mode');
        const token=reading.token;
        act('refreshChat');
        await waitFor(()=>reading?.token!==token&&q('#panel .messages'),'Transcript did not refresh');
        act('first');
        await waitFor(ready,'Poster missing after transcript refresh');
        act('close');
        act('person','pixel/edit');
        await waitFor(()=>q('#panel .messages'),'No employee dialogue');
        act('first');
        await waitFor(ready,'Poster missing in employee dialogue');
        act('refreshChat');
        act('close');
        await new Promise(resolve=>setTimeout(resolve,350));
        if(reading||q('#panel .chatVideo,#panel img[src^="data:"]'))
            throw Error('Stale video preview after closing during refresh');
        """)
    guard player.rate == 0,playerView(window.contentView)?.player == nil
    else { throw failure("Player survived closing the conversation") }
    print("PASS native video poster, fallback, playback, pause, resume, full-screen control, close and refresh")
}
