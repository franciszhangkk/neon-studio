import AppKit
import ImageIO
import WebKit

// From the project root, compile with swiftc -parse-as-library.
// Usage: WorkPreview output.gif [frame-count]   (requires ffmpeg on PATH)
@main @MainActor
private struct WorkPreview {
    static let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    static let width = 920, height = 566, fps = 10

    static func main() {
        let args = CommandLine.arguments
        guard (2...3).contains(args.count), args[1].lowercased().hasSuffix(".gif"),
              let frames = Int(args.count == 3 ? args[2] : "180"), (1...300).contains(frames)
        else { print("Usage: WorkPreview output.gif [1…300 frames]"); exit(2) }
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            do {
                let web = try await prepare()
                try await export(web, to: URL(fileURLWithPath: args[1]), frames: frames)
                exit(0)
            } catch {
                print("Preview failed", error, (error as NSError).userInfo)
                exit(1)
            }
        }
        app.run()
    }

    static func prepare() async throws -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        // Drive the actual renderer on a fixed clock, even in an offscreen web view.
        config.userContentController.addUserScript(WKUserScript(source: """
            (() => {
              const callbacks = new Map(), match = window.matchMedia.bind(window);
              let id = 0, now = 0;
              Object.defineProperty(document, 'hidden', {get: () => false});
              window.matchMedia = q => match(q.includes('prefers-reduced-motion') ? 'not all' : q);
              window.requestAnimationFrame = fn => { callbacks.set(++id, fn); return id };
              window.cancelAnimationFrame = key => callbacks.delete(key);
              window.stepReplay = ms => {
                const batch = [...callbacks.values()];
                callbacks.clear();
                now += ms;
                for(const fn of batch) fn(now);
              };
            })();
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1672, height: 941 + 124), configuration: config)
        let dir = root.appendingPathComponent("Demo/Web")
        web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        for _ in 0..<200 {
            try await Task.sleep(nanoseconds: 50_000_000)
            if !web.isLoading { break }
        }
        guard !web.isLoading else { throw URLError(.timedOut) }
        _ = try await web.callAsyncJavaScript("""
            if (bridge || !await window.crewReady) throw Error('Offline cast unavailable');
            expansionDemo();
            act('original'); act('east');
            stepReplay(100); stepReplay(100);
            const rooms = plan.rooms.filter(r => ['space','reef'].includes(r.id));
            if (!sim.expanded || rooms.length !== 2 || rooms.some(r=>r.seated.length!==3))
              throw Error('Expected two neighbouring studios with six seated employees');
            """, arguments: [:], contentWorld: .page)
        return web
    }

    static func export(_ web: WKWebView, to url: URL, frames: Int) async throws {
        // Two 418px rooms from the top of the back walls down to the corridor.
        let shot = WKSnapshotConfiguration()
        shot.rect = CGRect(x: 418, y: 54 + 153, width: 836, height: 514)
        shot.afterScreenUpdates = true
        let stride = width * 4
        guard let ctx = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                  bytesPerRow: stride, space: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
              let pixels = ctx.data else { throw CocoaError(.fileWriteUnknown) }
        ctx.interpolationQuality = .high
        let folder = root.appendingPathComponent(".build/work-preview")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let tmp = folder.appendingPathComponent(UUID().uuidString + ".gif")
        defer { try? FileManager.default.removeItem(at: tmp) }
        // Use one palette for the entire shot. Ordered dithering keeps stationary details stable.
        let ffmpeg = Process(), input = Pipe()
        ffmpeg.executableURL = URL(fileURLWithPath: "/usr/bin/env")
        ffmpeg.arguments = ["ffmpeg", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba",
                            "-s", "\(width)x\(height)", "-framerate", "\(fps)", "-i", "pipe:0",
                            "-filter_complex", "split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle",
                            "-loop", "0", tmp.path]
        ffmpeg.standardInput = input
        try ffmpeg.run()
        defer { if ffmpeg.isRunning { ffmpeg.terminate() } }
        for _ in 0..<frames {
            _ = try await web.evaluateJavaScript("stepReplay(\(1000 / fps))")
            let frame = try await web.takeSnapshot(configuration: shot)
            try autoreleasepool {
                guard let image = frame.cgImage(forProposedRect: nil, context: nil, hints: nil)
                else { throw CocoaError(.fileReadCorruptFile) }
                ctx.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
                try input.fileHandleForWriting.write(contentsOf: Data(bytesNoCopy: pixels, count: stride * height, deallocator: .none))
            }
        }
        try input.fileHandleForWriting.close()
        ffmpeg.waitUntilExit()
        guard ffmpeg.terminationStatus == 0,
              let gif = CGImageSourceCreateWithURL(tmp as CFURL, nil), CGImageSourceGetCount(gif) == frames
        else { throw CocoaError(.fileWriteUnknown) }
        let data = try Data(contentsOf: tmp)
        try data.write(to: url, options: .atomic)
        print("\(url.path) · \(width)×\(height) · \(frames) frames · \(fps) fps · \(data.count) bytes")
    }
}
