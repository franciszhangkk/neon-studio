import AppKit
import WebKit

// Run from the repository root. The isolated rehearsal has no native message handlers.
// swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/WindowBackdropSmoke.swift -o .build/windowproof-test
// .build/windowproof-test --screenshots
@main struct WindowBackdropSmoke {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do { try await verify(); exit(0) }
            catch { print("FAILED",(error as NSError).userInfo); exit(1) }
        }
        app.run()
    }

    @MainActor static func verify() async throws {
        let root=URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
        let folder=root.appendingPathComponent("Demo")
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(WKUserScript(source:"""
          (()=>{
            window.errors=[];
            addEventListener('error',e=>errors.push(e.message||e.target?.src||'resource error'),true);
            addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
            const NativeDate=Date;
            window.Date=class extends NativeDate {
              constructor(...args){super(...args);if(!args.length)this.setHours(17,30,0,0)}
            };
            const frames=new Map();
            let frameID=0,clock=0;
            Object.defineProperty(document,'hidden',{get:()=>false});
            Object.defineProperty(performance,'now',{value:()=>clock,configurable:true});
            window.requestAnimationFrame=f=>{frames.set(++frameID,f);return frameID};
            window.cancelAnimationFrame=id=>frames.delete(id);
            window.advanceFrames=n=>{
              for(let i=0;i<n;i++){
                const next=[...frames.values()];frames.clear();clock+=110;
                for(const f of next)f(clock)
              }
            };
          })()
          """,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let web=WKWebView(frame:CGRect(x:0,y:0,width:1280,height:950),configuration:config)
        web.loadFileURL(folder.appendingPathComponent("天台与生活收藏试玩.html"),allowingReadAccessTo:folder)
        for _ in 0..<100 {
            try await Task.sleep(nanoseconds:100_000_000)
            if (try? await web.evaluateJavaScript("document.readyState==='complete' && (window.errors?.length>0 || (typeof sim!=='undefined' && !!sim?.worldDemo && !bridge))")) as? Bool == true {break}
        }
        let catalog=try await web.callAsyncJavaScript("""
          if(typeof sim==='undefined'||!sim?.worldDemo||bridge||!await window.crewReady)throw Error('Missing rehearsal or character art '+location.href+JSON.stringify(window.errors));
          const ids=Ambience.backdrops.map(x=>x.id);
          const original=JSON.stringify(live);
          act('lifeOpen','backdrop');
          const stock=[...document.querySelectorAll('.lifeTiles [data-land]')].map(c=>c.dataset.land);
          if(ids.length<2||JSON.stringify(stock)!==JSON.stringify(ids))throw Error('Incomplete backdrop shop '+stock);
          sim.book.credits=Math.max(sim.book.credits,Ambience.backdrops.reduce((sum,item)=>sum+item.price,0));
          for(const id of ids.slice(1))if(!sim.book.life.owned.includes(id))act('lifeBuy',id);
          act('close');
          advanceFrames(48);
          const floors=[...document.querySelectorAll('#lift [data-do="duplexFloor"]')];
          const rooms=floors.map(button=>button.dataset.key);
          const floorLabels=floors.map(b=>b.querySelector('b').textContent+' '+b.title.split(' · ')[0]);
          const calls=[],draw=Ambience.backdrop;
          Ambience.backdrop=(...args)=>{
            const [g,,,,sky,id=sky.backdrop]=args;
            if(g.canvas.id)calls.push({canvas:g.canvas.id,id});
            return draw(...args)
          };
          window.verifyWindows=(room,id,mode='both')=>{
            if(Duplex.mode!==mode)act('duplexView',mode);
            act('duplexFloor',room);
            act('lifeOpen','backdrop');act('lifeSelect',id);act('close');
            advanceFrames(9);calls.length=0;advanceFrames(1);
            document.getElementById('toast').hidden=true;
            const sky=StudioGallery.sky;
            if(sim.book.life.backdrop!==id||sky.backdrop!==id||Duplex.room!==room||Duplex.mode!==mode)
              throw Error('Unexpected selection '+JSON.stringify([room,id,sky,Duplex.room,Duplex.mode]));
            if(errors.length||JSON.stringify(live)!==original)throw Error('Rehearsal error '+JSON.stringify(errors));
            const visible=mode==='both'?['map','terraceArt']:[mode==='work'?'map':'terraceArt'];
            return visible.map(key=>{
              const seen=calls.filter(entry=>entry.canvas===key);
              if(!seen.length||seen.some(entry=>entry.id!==id))throw Error('Wrong backdrop '+key+' '+id+' '+JSON.stringify(seen));
              const {x,y,width,height}=document.getElementById(key).getBoundingClientRect();
              if(!width||!height)throw Error('Hidden scene '+key);
              return [x,y,width,height*.13]
            })
          };
          return {ids,rooms,floorLabels,names:Ambience.backdrops.map(b=>b.name)}
          """,arguments:[:],contentWorld:.page) as? [String:[String]]
        guard let ids=catalog?["ids"],let rooms=catalog?["rooms"],rooms.count>=5 else {throw CocoaError(.fileReadCorruptFile)}
        // Exercise the panorama independently of furniture. Missing animation,
        // an unpainted edge or a renderer that only works at night must fail here.
        _=try await web.callAsyncJavaScript("""
          const canvas=document.createElement('canvas'),g=canvas.getContext('2d',{willReadFrequently:true});
          function frame(sky,t){
            const {width,height}=canvas;
            g.clearRect(0,0,width,height);
            Ambience.backdrop(g,width,height,t,sky);
            const pixels=g.getImageData(0,0,width,height).data;
            let hash=0;
            for(let i=0;i<pixels.length;i+=4){
              if(pixels[i+3]!==255)throw Error('Transparent sky '+JSON.stringify(sky)+' '+width+'x'+height+' at '+(i/4%width)+','+Math.floor(i/4/width)+' alpha '+pixels[i+3]);
              hash=Math.imul(hash,31)+(pixels[i]<<16|pixels[i+1]<<8|pixels[i+2])|0
            }
            return hash
          }
          for(const [w,h] of [[160,128],[460,170],[1672,103]]){
            canvas.width=w;canvas.height=h;
            for(const backdrop of ids){
              const light=new Set();
              for(const phase of ['dawn','day','sunset','night']){
                const forecasts=new Set();
                for(const weather of ['clear','rain','snow']){
                  const sky={backdrop,phase,weather},hash=frame(sky,2);
                  forecasts.add(hash);
                  if(weather==='clear')light.add(hash)
                }
                if(forecasts.size!==3)throw Error('Missing weather '+backdrop+' '+phase)
              }
              if(light.size!==4)throw Error('Missing time of day '+backdrop);
              const sky={backdrop,phase:'night',weather:'clear'};
              if(w===1672&&frame(sky,2)===frame(sky,6))throw Error('Missing animation '+backdrop)
            }
          }
          """,arguments:["ids":ids],contentWorld:.page)
        print("PASS all catalogue entries, narrow panes, previews, long windows, lighting and weather")
        let shot=WKSnapshotConfiguration()
        shot.rect=web.bounds
        shot.snapshotWidth=NSNumber(value:web.bounds.width/(NSScreen.main?.backingScaleFactor ?? 1))
        for room in rooms {
            var samples=[String:[String:[Int]]]()
            for id in ids {
                let areas=try await web.callAsyncJavaScript("return verifyWindows(room,id)",arguments:["room":room,"id":id],contentWorld:.page)
                let image=try await web.takeSnapshot(configuration:shot)
                guard let tiff=image.tiffRepresentation,let rep=NSBitmapImageRep(data:tiff),
                      let areas=areas as? [[Double]],areas.count==2 else {throw CocoaError(.fileReadCorruptFile)}
                if CommandLine.arguments.contains("--screenshots") {
                    guard let png=rep.representation(using:.png,properties:[:]) else {throw CocoaError(.fileWriteUnknown)}
                    try png.write(to:root.appendingPathComponent(".build/windowproof-\(room)-\(id).png"),options:.atomic)
                }
                // Measure the visible window after foreground art and overlays are composited.
                let scale=Double(rep.pixelsWide)/web.bounds.width
                var pixel=[Int](repeating:0,count:rep.samplesPerPixel)
                for (zone,area) in zip(["work",room],areas) {
                    var colors=[Int]()
                    for y in stride(from:Int(area[1]*scale)+2,to:Int((area[1]+area[3])*scale),by:5) {
                        for x in stride(from:Int(area[0]*scale)+2,to:Int((area[0]+area[2])*scale),by:5) {
                            rep.getPixel(&pixel,atX:x,y:y)
                            colors+=pixel.prefix(3)
                        }
                    }
                    for (prior,values) in samples[zone] ?? [:] {
                        let delta=zip(colors,values).reduce(0){$0+abs($1.0-$1.1)}
                        guard delta>4*colors.count else {
                            throw NSError(domain:"Backdrop",code:1,userInfo:[NSLocalizedDescriptionKey:
                                "No visible change in \(zone) when switching from \(prior) to \(id)"])
                        }
                    }
                    samples[zone,default:[:]][id]=colors
                }
                print("PASS work and",room,id)
            }
        }
        _=try await web.callAsyncJavaScript("""
          for(const id of ids){
            verifyWindows(rooms[0],id,'work');
            for(const room of rooms)verifyWindows(room,id,'rest')
          }
          """,arguments:["ids":ids,"rooms":rooms],contentWorld:.page)
        print("PASS enlarged office and all enlarged leisure rooms")
        let panes=try String(contentsOf:folder.appendingPathComponent("Tests/BackdropPanes.js"),encoding:.utf8)
        let result=try await web.callAsyncJavaScript(panes,arguments:[:],contentWorld:.page)
        print("PASS",result ?? "")
        if CommandLine.arguments.contains("--screenshots"),let catalog {
            let gallery=folder.appendingPathComponent("预览/工作室远景")
            try FileManager.default.createDirectory(at:gallery,withIntermediateDirectories:true)
            for room in rooms {
                for id in ids {
                    let file="windowproof-\(room)-\(id).png"
                    try Data(contentsOf:root.appendingPathComponent(".build/"+file))
                        .write(to:gallery.appendingPathComponent(file),options:.atomic)
                }
            }
            let json=String(decoding:try JSONEncoder().encode(catalog),as:UTF8.self)
            let template=try String(contentsOf:folder.appendingPathComponent("Tests/BackdropGallery.html"),encoding:.utf8)
            let page=template.replacingOccurrences(of:"/*CATALOG*/{}",with:json.replacingOccurrences(of:"<",with:"\\u003c"))
            let output=gallery.appendingPathComponent("index.html")
            try page.write(to:output,atomically:true,encoding:.utf8)
            print("Gallery",output.path)
        }
    }
}
