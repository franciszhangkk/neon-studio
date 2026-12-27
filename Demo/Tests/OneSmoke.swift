import AppKit
import WebKit
import QuickLookUI

/// Follow the two items on the simulated away slip through their actual controls.
@MainActor func oneSmoke(_ web: WKWebView) async throws {
    func check(_ js: String) async throws {
        _ = try await web.callAsyncJavaScript("""
            const q = s => document.querySelector(s);
            const shown = el => !!el?.getClientRects().length;
            const slip = q('footer #awaySlip[data-do=away]');
            const box = q('#panel');
            const action = name => box.querySelector('[data-do="'+name+'"]');
            function click(el, name) {
                if(!shown(el)||el.disabled)throw Error('Missing control: '+name);
                el.click();
            }
            const use = name => click(action(name), name);
            const pending = () => people.find(p=>p.state==='waiting' && p.waitingKind==='approval');
            function openSlip(){
                click(slip, 'away');
                if(!box.querySelector('.panelTitle')?.textContent.includes('离开期间')||
                   !shown(action('dismissAway')))throw Error('Missing away report');
            }
            function checkFooter(){
                const footer=q('footer');
                if(!shown(slip)||!shown(q('#replay'))||footer.scrollWidth>footer.clientWidth+1)
                    throw Error('Footer overflow at '+innerWidth);
                const bounds=footer.getBoundingClientRect();
                const rects=[...footer.querySelectorAll('button')].filter(shown)
                    .map(b=>b.getBoundingClientRect()).sort((a,b)=>a.left-b.left);
                for(const [i,r] of rects.entries()){
                    if(r.width<1||r.left<bounds.left-1||r.right>bounds.right+1||
                       r.top<bounds.top-1||r.bottom>bounds.bottom+1||(i&&r.left<rects[i-1].right-1))
                        throw Error('Clipped or overlapping footer button '+i+' at '+innerWidth);
                }
            }
            \(js)
            """,arguments:[:],contentWorld:.page)
    }
    func snapshot(_ name: String) async throws {
        try await Task.sleep(nanoseconds:240_000_000)
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        config.snapshotWidth = NSNumber(value:web.bounds.width / (web.window?.backingScaleFactor ?? 1))
        let image = try await web.takeSnapshot(configuration:config)
        guard let tiff = image.tiffRepresentation,
              let png = NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:])
        else { throw CocoaError(.fileWriteUnknown) }
        let output = URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
            .appendingPathComponent(".build/" + name + ".png")
        try png.write(to:output)
    }
    try await check("""
        // Keep the independent bridge fixture out of screenshots of the replay.
        window.returnFixture=live;
        studioFeed({...live,rows:[],away:null});
        window.act('briefDemo');
        window.stepReplay(12000);
        if(!sim||sim.book===live.book||!pending()||deliveries.length!==1||q('#awaySlip b')?.textContent!=='2'||
           people.filter(p=>p.state==='working').length<2||!box.hidden||
           document.querySelectorAll('#awaySlip').length!==1)
            throw Error('Incomplete away demo');
        checkFooter();
        q('#toast').hidden=true;
        """)
    try await snapshot("one-floor")
    try await check("""
        openSlip();
        if(!shown(action('person'))||!shown(action('delivery'))||
           action('delivery').dataset.key!==deliveries[0].key)
            throw Error('Approval and delivery should both be actionable');
        window.stepReplay(250);
        """)
    try await snapshot("one-away")
    try await check("""
        use('delivery');
        const preview=action('sampleFile');
        if(!shown(preview)||!shown(action('archive'))||selected!==deliveries[0]?.key)
            throw Error('Delivery missing preview or archive');
        await preview.querySelector('img')?.decode();
        preview.scrollIntoView({block:'nearest'});
        window.stepReplay(250);
        """)
    try await snapshot("one-delivery")
    try await check("""
        const key=deliveries[0].key;
        use('sampleFile');
        const art=q('img#sampleArt, #sampleArt img');
        if(!art)throw Error('Missing roster');
        await art.decode();
        if(!shown(art)||art.naturalWidth!==1536||art.naturalHeight!==1024)
            throw Error('Unexpected roster image');
        use('sample');
        if(selected!==key||!shown(action('sampleFile'))||deliveries.length!==1)
            throw Error('Preview lost or consumed the delivery');
        use('archive');
        window.stepReplay(1800);
        const filed=()=>sim.book.parcels.some(x=>x.key===key&&x.read);
        if(!filed()||deliveries.length||!shown(slip)||!pending()||q('#awaySlip b')?.textContent!=='1')
            throw Error('Archive should leave the approval outstanding');
        openSlip();
        if(action('delivery')||action('person')?.dataset.key!==pending().key)
            throw Error('Wrong remaining item');
        use('person');
        const employeeKey=pending().key;
        if(selected!==employeeKey)throw Error('Opened the wrong employee');
        use('next');
        window.stepReplay(500);
        if(!slip.hidden||pending()||!filed()||!people.some(p=>p.key===employeeKey&&p.state==='working'))
            throw Error('Away slip did not clear cleanly');
        click(q('#replay'),'exit');
        if(sim)throw Error('Did not exit replay');
        window.act('briefDemo');
        window.stepReplay(500);
        """)
    let zoom = web.pageZoom
    defer { web.pageZoom = zoom }
    web.pageZoom = web.bounds.width / 650
    try await Task.sleep(nanoseconds:240_000_000)
    try await check("""
        if(Math.abs(innerWidth-650)>1)throw Error('Unexpected narrow width '+innerWidth);
        checkFooter();
        const key=deliveries[0]?.key, person=pending()?.key;
        const outstanding=()=>deliveries.length===1&&deliveries[0].key===key&&
            sim.book.parcels.some(x=>x.key===key&&!x.read)&&pending()?.key===person;
        if(!sim||!key||!person||!outstanding())throw Error('Replay did not reset');
        openSlip();
        use('close');
        if(!box.hidden||!shown(slip)||!outstanding())throw Error('Closing dismissed the report');
        openSlip();
        use('dismissAway');
        if(!slip.hidden||!outstanding())throw Error('Dismissal changed the pending work');
        click(q('footer [data-do=crew]'),'crew');
        if(action('delivery')?.dataset.key!==key)throw Error('Dismissed delivery missing in crew');
        use('delivery');
        use('archive');
        if(!sim.book.parcels.some(x=>x.key===key&&x.read)||!slip.hidden||pending()?.key!==person)
            throw Error('Archiving after dismissal failed');
        click(q('footer [data-do=mail]'),'mail');
        if(action('sample')?.dataset.key!==key)throw Error('Archived result missing from inbox');
        click(q('#replay'),'exit');
        if(sim||data()!==live||live.book.parcels.some(x=>x.key===key))
            throw Error('Simulated receipt escaped replay');
        studioFeed(window.returnFixture);
        delete window.returnFixture;
        """)
    print("PASS away slip, roster preview, archive and approval, close vs dismiss, replay isolation, 650px footer")
}

// Exercise the production payload, receive, preview and archive paths on an
// in-memory ledger, with only bundled resources as possible file candidates.
func seedReturnFixture(root:URL,rows:inout [WorkRow],book:inout StudioBook,names:inout [String:String],away:inout AwayReport) {
    let now=Date().timeIntervalSince1970
    let studio=StudioFloor.folderID(root.path)
    names[studio]="像素城计划"
    away.update(rows:[],parcels:[],online:["codex"],since:now-900,now:now-900)
    func row(_ id:String,_ state:String,_ step:String)->WorkRow {
        ["id":id,"parent":"","source":"codex","turn":"draw","studio":studio,"at":now-120,"start":now-600,
         "state":state,"step":step,"log":[["at":now-120,"step":step]],"waitingKind":"input"]
    }
    rows=[row("gallery","done","本轮已完成"),row("script","waiting","等待你的回答"),
          row("engine","working","执行了本地命令"),row("past","failed","本轮失败")]
    _=book.prepare(rows,legacy:studio,legacyName:"像素城计划")
    _=book.observe([row("gallery","working","整理图片")],launchedAt:now-900)
    _=book.observe(rows,launchedAt:now-900)
    away.update(rows:rows,parcels:book.parcels,online:["codex"],since:nil,now:now)
}

@MainActor func returnBridgeSmoke(_ web:WKWebView) async throws {
    func check(_ body:String) async throws {
        _=try await web.callAsyncJavaScript("""
            const q=s=>document.querySelector(s),use=a=>q('#panel [data-do="'+a+'"]').click();
            async function waitFor(fn){
              for(let i=0;i<80;i++){
                if(fn())return;
                await new Promise(resolve=>setTimeout(resolve,50));
              }
              throw Error("Bridge timeout: "+fn.toString());
            }
            \(body)
            """,arguments:[:],contentWorld:.page)
    }
    try await check("""
        if(sim||live.away?.waits.length!==1||live.away?.errors.length!==1||live.away?.deliveries.length!==1)
           throw Error('Native report missing');
        act('away');
        if(!q('#panel').textContent.includes('未完成')||!q('#panel').textContent.includes('像素城计划'))
           throw Error('Missing task or room');
        use('delivery');
        await waitFor(()=>q('.resultFiles'));
        if(document.querySelectorAll('.resultFile').length!==2||!q('.resultFile [data-do=revealFile]')||
           reading.body.previews.some(f=>f.url||f.path||f.name.includes('/')))throw Error('Invalid preview list');
        if(q('.resultFiles').offsetHeight)throw Error('Files not collapsed on arrival');
        use('toggleFiles');
        const row=q('.resultFile [data-do=previewFile]');
        if(!row.offsetHeight)throw Error('Preview still hidden');
        window.oldPreview={action:'previewFile',token:reading.token,value:row.dataset.key};
        row.click();
        """)
    try await Task.sleep(for:.milliseconds(650))
    guard let panel=QLPreviewPanel.shared(),panel.isVisible,
          panel.currentPreviewItem?.previewItemURL?.lastPathComponent=="floor.png" else {
        throw NSError(domain:"Quick Look did not show the expected file",code:1)
    }
    try await check("""
        if(deliveries.length!==1||live.book.parcels[0].read)throw Error('Preview consumed delivery');
        act('close');
        bridge.postMessage(window.oldPreview);
        """)
    try await Task.sleep(for:.milliseconds(450))
    guard !panel.isVisible else {throw NSError(domain:"Old token reopened Quick Look",code:2)}
    try await check("""
        act('away');use('delivery');await waitFor(()=>q('.resultFiles'));
        use('archive');
        await waitFor(()=>!deliveries.length&&live.away?.deliveries.length===0);
        if(!live.book.parcels[0].read||live.away.waits.length!==1)throw Error('Archive changed request');
        act('away');use('dismissAway');
        await waitFor(()=>!live.away&&q('#awaySlip').hidden);
        if(!live.rows.some(p=>p.state==='waiting'))throw Error('Dismissal affected wait');
        act('mail');use('letter');
        await waitFor(()=>q('.resultFiles'));
        if(q('.resultFiles').offsetHeight)throw Error('Reopened archive inherited expanded files');
        use('toggleFiles');
        if(!q('.resultFiles').offsetHeight)throw Error('Missing archived files');
        act('close');
        """)
    print("PASS native report, Quick Look from delivery, stale token, archive, dismissal, archived preview")
}
