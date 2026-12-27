import AppKit
import ImageIO
import UniformTypeIdentifiers
import WebKit

/// Standalone art review. Run from the project root, with no app or live agent connection.
@main @MainActor
private final class AnimationPreview: NSObject, WKNavigationDelegate {
    static let frameCount = 72
    static let fps = 12
    static let width = 1056
    static let height = 498
    static let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    static let output = root.appendingPathComponent(".build/animated", isDirectory: true)
    static let webRoot = root.appendingPathComponent("Demo/Web", isDirectory: true)
    private var web: WKWebView!

    static func main() throws {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)
        let preview = AnimationPreview()
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        preview.web = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: config)
        preview.web.navigationDelegate = preview
        // A local file origin can taint an otherwise offline canvas. Give this
        // isolated document only the in-memory textures it will actually use.
        preview.web.loadHTMLString("""
            <!doctype html><meta http-equiv="Content-Security-Policy"
              content="default-src 'none'; img-src data:"><body></body>
            """, baseURL: nil)
        DispatchQueue.main.asyncAfter(deadline: .now() + 120) { fail(error("预览导出超时。")) }
        withExtendedLifetime(preview) { app.run() }
    }

    static func error(_ description: String) -> NSError {
        NSError(domain: "AnimationPreview", code: 1, userInfo: [NSLocalizedDescriptionKey: description])
    }

    static func fail(_ error: Error) -> Never {
        FileHandle.standardError.write(Data("AnimationPreview: \(error)\n".utf8))
        exit(EXIT_FAILURE)
    }

    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { Self.fail(error) }
    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { Self.fail(error) }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { Self.fail(Self.error("WebKit 已退出。")) }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        Task { @MainActor in
            do {
                try await export()
                exit(EXIT_SUCCESS)
            } catch { Self.fail(error) }
        }
    }

    private func prepareStage() async throws {
        var images: [String: String] = [:]
        for key in ["floor", "leads", "patrol", "antiMove", "cindyMove", "codexMove", "antiDesk", "cindyDesk", "codexDesk"] {
            let png = try Data(contentsOf: Self.webRoot.appendingPathComponent(key + ".png"))
            images[key] = "data:image/png;base64," + png.base64EncodedString()
        }
        let scripts = try ["staff", "atlas", "ensemble"].map { key in
            try String(contentsOf: Self.webRoot.appendingPathComponent(key + ".js"), encoding: .utf8)
        }.joined(separator: "\n;\n")
        // Change only the URL assignment in this private copy of the script.
        let assignment = "sheet.src=key+'.png';"
        guard scripts.contains(assignment) else { throw Self.error("请检查图集地址映射。") }
        let code = scripts.replacingOccurrences(of: assignment, with: "sheet.src=images[key];")
        let parameters: [String: Any] = [
            "width": Self.width, "height": Self.height, "fps": Self.fps, "images": images
        ]
        _ = try await web.callAsyncJavaScript(code + "\n;\n" + Self.stage,
                                             arguments: parameters, contentWorld: .page)
    }

    private func export() async throws {
        try await prepareStage()
        let data = NSMutableData()
        guard let gif = CGImageDestinationCreateWithData(data, UTType.gif.identifier as CFString, Self.frameCount, nil)
        else { throw Self.error("无法创建 GIF。") }
        CGImageDestinationSetProperties(gif, [
            kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]
        ] as CFDictionary)
        for i in 0..<Self.frameCount {
            let value = try await web.callAsyncJavaScript("return window.renderCrewFrame(i)",
                                                          arguments: ["i": i], contentWorld: .page)
            try autoreleasepool {
                guard let base64 = value as? String, let png = Data(base64Encoded: base64),
                      let source = CGImageSourceCreateWithData(png as CFData, nil),
                      let image = CGImageSourceCreateImageAtIndex(source, 0, nil),
                      image.width == Self.width, image.height == Self.height
                else { throw Self.error("第 \(i + 1) 帧无效。") }
                if i == 0 { try png.write(to: Self.output.appendingPathComponent("crew.png"), options: .atomic) }
                // GIF uses centiseconds. Spread rounding over frames to keep the loop exactly six seconds.
                let delay = Double((i + 1) * 100 / Self.fps - i * 100 / Self.fps) / 100
                CGImageDestinationAddImage(gif, image, [
                    kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay]
                ] as CFDictionary)
            }
        }
        guard CGImageDestinationFinalize(gif),
              let source = CGImageSourceCreateWithData(data, nil), CGImageSourceGetCount(source) == Self.frameCount
        else { throw Self.error("GIF 帧数不完整。") }
        let url = Self.output.appendingPathComponent("crew.gif")
        try data.write(to: url, options: .atomic)
        print("\(url.path)  \(Self.width)×\(Self.height)  \(Self.frameCount) frames  \(Self.fps) fps")
    }

    private static let stage = #"""
    if (typeof window.drawCrew !== 'function') throw Error('drawCrew is missing');
    if (!await window.crewReady) throw Error('Could not load character atlases');
    const office = new Image();
    office.src = images.floor;
    await office.decode();
    const groups = [
      ['codex',       '#56dfff', '#1681dd'],
      ['antigravity', '#81ffcd', '#18c792'],
      ['cindy',       '#ff9793', '#ef4f75']
    ];
    const baseline = 390, pitch = width / groups.length;
    function layer() {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d', {alpha:false, willReadFrequently:true});
      ctx.imageSmoothingEnabled = false;
      return ctx;
    }
    const set = layer(), ctx = layer();
    const rect = (color,x,y,w,h) => { set.fillStyle = color; set.fillRect(x,y,w,h); };
    // Omit the fourth, unlit bay. Keep the foreground quiet behind the silhouettes.
    const floor = set.createLinearGradient(0,192,0,height);
    floor.addColorStop(0,'#151f3d');
    floor.addColorStop(.68,'#122041');
    floor.addColorStop(1,'#080f24');
    rect(floor,0,0,width,height);
    set.drawImage(office,0,0,1260,288,0,0,width,228);
    const shade = set.createLinearGradient(0,0,0,228);
    shade.addColorStop(0,'#050d2933');
    shade.addColorStop(.64,'#07132c65');
    shade.addColorStop(1,'#131e3c');
    rect(shade,0,0,width,228);
    for (let y=230;y<height;y+=40) {
      rect('#0c1830',0,y,width,1);
      rect('#354e732f',0,y+1,width,1);
      for(let x=(y%80===30?0:44);x<width;x+=88) rect('#0e1c37',x,y,1,40);
    }
    // Letterforms stay identical on machines with different system fonts.
    const alphabet = {
      A:[14,17,17,31,17,17,17], C:[15,16,16,16,16,16,15], D:[30,17,17,17,17,17,30],
      E:[31,16,16,30,16,16,31], G:[15,16,16,23,17,17,15], I:[31,4,4,4,4,4,31],
      N:[17,25,25,21,19,19,17], O:[14,17,17,17,17,17,14], R:[30,17,17,30,20,18,17],
      T:[31,4,4,4,4,4,4], V:[17,17,17,17,17,10,4], X:[17,17,10,4,10,17,17],
      Y:[17,17,10,4,4,4,4]
    };
    for (const [j,[key,light,tint]] of groups.entries()) {
      const x = pitch*(j+.5), y=447;
      set.save();
      set.translate(x,baseline); set.scale(1,.64);
      const glow = set.createRadialGradient(0,0,0,0,0,193);
      glow.addColorStop(0,tint+'58'); glow.addColorStop(1,tint+'00');
      rect(glow,-193,-193,386,386); set.restore();
      function plate(w,h,color) {
        rect(color,x-w+6,y-h,2*w-12,h*2);
        rect(color,x-w+3,y-h+3,2*w-6,h*2-6);
        rect(color,x-w,y-h+6,2*w,h*2-12);
      }
      plate(135,24,tint+'cb'); plate(133,22,'#071127');
      rect(light,x-134,y-8,3,16); rect(light,x+131,y-8,3,16);
      const label=key.toUpperCase();
      for(let i=0;i<label.length;i++) {
        const left=x-Math.floor((label.length*19-4)/2)+i*19;
        alphabet[label[i]].forEach((bits,row)=>{
          for(let col=0;col<5;col++) if(bits & (16>>col)) rect(light,left+col*3,y-10+row*3,3,3);
        });
      }
    }
    function shadow(x,color) {
      function spot(w,h,fill) {
        ctx.fillStyle=fill; ctx.beginPath();
        ctx.ellipse(x,baseline+1,w,h,0,0,2*Math.PI); ctx.fill();
      }
      spot(65,11,color+'3d'); spot(60,10,'#070e27c0'); spot(38,6,'#04081aac');
    }
    window.renderCrewFrame = i => {
      ctx.drawImage(set.canvas,0,0);
      const t=i/fps;
      groups.forEach(([provider,light],j)=>{
        for (const manager of [true,false]) {
          const inward=manager?1:-1;
          const home=pitch*(j+.5)-inward*80;
          const start=.82+[0,.43,.21][j]+(manager?0:.34);
          const stride=manager ? .90 : .72;
          const u=(t-start)/stride;
          let x=home, dir=inward, pose='idle', cycle;
          // Managers inspect the outside aisle, staff turn back to their stations.
          if(u>=0 && u<2) {
            pose='walk';
            const leg=Math.min(u,2-u);
            x-=inward*Math.round(15*leg);
            dir=u<1?-inward:inward;
            cycle=u%1;
          } else if (!manager && u>=2) {
            const elapsed=t-start-2*stride;
            const progress=Math.min(elapsed/.30,(5.16-.12*j-t)/.30);
            if(progress>0) {
              pose=progress>=1?'sit':'settle';
              cycle=Math.min(progress,1);
            }
          }
          shadow(x,light);
          const clock=t<.8 || t>=5.16 ? 0 : t+j*.83+(manager ? .36 : 1.64);
          window.drawCrew(ctx,x,baseline,144*(manager?1.06:1),0,pose,clock,dir,cycle,provider,manager,true);
        }
      });
      return ctx.canvas.toDataURL('image/png').split(',')[1];
    };
    return true;
    """#
}
