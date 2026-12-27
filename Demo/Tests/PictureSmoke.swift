import AppKit
import WebKit

/// Only files shipped with the app can be reached by this fixture.
func pictureFixture() -> [String:Any] {
    let now = Date().timeIntervalSince1970
    let text = """
    ## 霓虹工作室 · 夜景

    三间工作室并排展开，**中间的走廊**留给员工通行。

    ![霓虹办公室](floor.png)

    ### 员工造型

    [员工选角图](roster.png)

    [旧版本](unavailable-fixture.png)

    ![远程参考](https://example.invalid/remote.png)
    """
    let messages: [[String:Any]] = [
        ["role":"user", "at":now-60, "text":"把办公室全景和员工造型放在一起看看。"],
        ["role":"assistant", "at":now-30, "final":true, "text":text]
    ]
    return ["messages":messages]
}

/// Use the real message bridge, native attachment lookup and image decoder.
@MainActor func pictureSmoke(_ web: WKWebView) async throws {
    func run(_ test: String) async throws {
        _ = try await web.callAsyncJavaScript("""
            const q = selector => document.querySelector(selector);
            const ready = img => img?.complete && img.naturalWidth > 0 && img.naturalHeight > 0;
            const thumb = () => q('#panel .chatPicture[data-picture]')?.querySelector('img');
            const large = () => q('#pictureViewer[open] img');
            async function waitFor(test, message) {
                for(let n=0;n<200;n++) {
                    if(test())return;
                    window.stepReplay(60);
                    await new Promise(resolve=>setTimeout(resolve,50));
                }
                throw Error(message);
            }
            \(test)
            """, arguments:[:], contentWorld:.page)
    }
    func snapshot(_ name: String) async throws {
        try await Task.sleep(nanoseconds:260_000_000)
        let cfg = WKSnapshotConfiguration()
        cfg.afterScreenUpdates = true
        cfg.snapshotWidth = NSNumber(value:web.bounds.width / (web.window?.backingScaleFactor ?? 1))
        let shot = try await web.takeSnapshot(configuration:cfg)
        guard let tiff = shot.tiffRepresentation,
              let png = NSBitmapImageRep(data:tiff)?.representation(using:.png, properties:[:])
        else { throw CocoaError(.fileWriteUnknown) }
        let output = URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
            .appendingPathComponent(".build/" + name + ".png")
        try png.write(to:output)
    }
    try await run("""
        const now = Date.now()/1000;
        const job = (id,source,studio) => ({id,source,studio,parent:'',turn:'draw',state:'working',
            start:now-100,at:now,step:'绘制夜景',log:[]});
        const rows = [job('pixel','codex','city'),job('antigravity:plan','antigravity','city'),
            job('cindy:light','cindy','film'),job('key','codex','film'),job('moss','codex','garden')];
        const archive = {id:'pixel',turn:'old',key:'pixel/old',source:'codex',studio:'city',
            read:true,assistants:0,at:now-30};
        const floor = {rows,names:{city:'像素城计划',film:'夜航短片',garden:'灵感花园'},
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
        await waitFor(()=>ready(thumb()),'No floor thumbnail');
        if(thumb().naturalWidth>900||Math.abs(thumb().naturalWidth/thumb().naturalHeight-1672/941)>.02)
            throw Error('Incorrect floor thumbnail');
        act('last');
        await waitFor(()=>q('#panel .chatPicture.missing'),'No fallback for missing picture');
        if(q('#panel .messages img[src^="http"]') || !q('#panel .messages').textContent.includes('远程参考'))
            throw Error('Remote image should remain a reference');
        studioFeed({...floor});
        act('first');
        await waitFor(()=>ready(thumb()),'Thumbnail lost on feed refresh');
        window.stepReplay(500);
        const chat=q('#panel .messages');
        const first=thumb().getBoundingClientRect();
        if(first.bottom>chat.getBoundingClientRect().bottom-16)
            chat.scrollTop+=first.bottom-chat.getBoundingClientRect().bottom+16;
        if([q('#panel'),chat].some(el=>el.scrollWidth>el.clientWidth+1))throw Error('Picture overflow');
        q('#toast').hidden=true;
        """)
    try await snapshot("picture-inline")
    try await run("""
        thumb().closest('[data-picture]').click();
        await waitFor(()=>ready(large())&&large().naturalWidth===1672,'Full floor image missing');
        window.stepReplay(400);
        """)
    try await snapshot("picture-large")
    try await run("""
        const control = action => q('#pictureViewer [data-photo='+action+']');
        const zoom = () => parseFloat(control('zoom').textContent);
        const initial=zoom();
        control('in').click();
        await waitFor(()=>zoom()>initial,'Zoom button had no effect');
        control('next').click();
        await waitFor(()=>ready(large())&&large().naturalWidth===1536,'Linked roster did not open');
        control('close').click();
        if(q('#pictureViewer[open]')||panel!=='letter'||reading?.key!=='pixel/old'||!ready(thumb()))
            throw Error('Lost archive on closing viewer');
        q('#panel [data-do=markdownMode]').click();
        if(thumb()||!q('#panel .final .rawText')?.textContent.includes('![霓虹办公室](floor.png)'))
            throw Error('Raw mode changed the attachment syntax');
        q('#panel [data-do=markdownMode]').click();
        act('first');
        await waitFor(()=>ready(thumb()),'Thumbnail missing after switching to formatted mode');
        const token=reading.token;
        act('refreshChat');
        await waitFor(()=>reading?.token!==token&&q('#panel .messages'),'Transcript did not refresh');
        act('first');
        await waitFor(()=>ready(thumb()),'Thumbnail missing after transcript refresh');
        act('close');
        act('person','pixel/draw');
        await waitFor(()=>q('#panel .messages'),'No live task dialogue');
        act('first');
        await waitFor(()=>ready(thumb()),'Thumbnail missing in employee dialogue');
        thumb().closest('[data-picture]').click();
        act('close');
        await new Promise(resolve=>setTimeout(resolve,350));
        if(reading||q('#panel .chatPicture')||q('#pictureViewer[open]')||q('#pictureViewer img[src^="data:"]'))
            throw Error('Image survived closing the conversation');
        """)
    print("PASS native picture lookup, thumbnails, enlarged view, zoom, next, fallback, refresh and close")
}
