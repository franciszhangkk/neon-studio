import AppKit
import WebKit
import ImageIO
import UniformTypeIdentifiers

/// Called only from the deterministic, in-memory tutorial in UISmoke.
@MainActor func archivePreview(_ web: WKWebView, _ out: URL) async throws {
    let bounds = try await web.evaluateJavaScript("""
        (() => {
          if (!sim || sim.n !== 4 || panel || !sim.book.parcels.some(p=>p.key==='lead/lead' && !p.read))
            throw Error('Archive preview requires an unread tutorial delivery');
          const b = document.querySelector('#map').getBoundingClientRect();
          const s = Math.min(b.width/1672, b.height/941);
          // Two complete bays, their desk labels, the aisle and the mailboxes.
          // Leave the tutorial, transient toast and application chrome outside.
          return [b.left+(b.width-1672*s)/2, b.top+(b.height-941*s)/2+270*s, 836*s, 656*s];
        })()
        """)
    guard let b = bounds as? [NSNumber], b.count == 4 else { throw CocoaError(.fileReadCorruptFile) }
    let crop = CGRect(x: b[0].doubleValue, y: b[1].doubleValue,
                      width: b[2].doubleValue, height: b[3].doubleValue).intersection(web.bounds)
    guard !crop.isEmpty else { throw CocoaError(.fileReadCorruptFile) }

    let config = WKSnapshotConfiguration()
    config.rect = crop
    config.afterScreenUpdates = true
    config.snapshotWidth = NSNumber(value: 736 / (web.window?.backingScaleFactor ?? 1))
    var frames = [(image: CGImage, delay: Double)]()
    func capture(delay: Double) async throws {
        let shot = try await web.takeSnapshot(configuration: config)
        guard let image = shot.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            throw CocoaError(.fileReadCorruptFile)
        }
        frames.append((image, delay))
    }

    try await capture(delay: 0.8)
    _ = try await web.evaluateJavaScript("""
        (() => {
          if (!sim || sim.n !== 4) throw Error('Tutorial ended before archive');
          act('delivery','lead/lead');
          act('archive','lead/lead');
          if (panel || sim.book.parcels.some(p=>p.key==='lead/lead' && !p.read))
            throw Error('Archive action failed to dismiss the sample');
        })()
        """)
    // GIF delays are centiseconds. Six 350 ms cycles show the 1.3 s flight
    // and the first 0.8 s of the employee's departure without real-time waits.
    for _ in 0..<6 {
        for ms in [90, 80, 90, 90] {
            _ = try await web.evaluateJavaScript("window.stepReplay(\(ms))")
            try await capture(delay: Double(ms) / 1000)
        }
    }

    let maxBytes = 4_950_000
    var width = frames[0].image.width
    while true {
        let bytes = NSMutableData()
        guard let gif = CGImageDestinationCreateWithData(bytes, UTType.gif.identifier as CFString,
                                                         frames.count, nil) else {
            throw CocoaError(.fileWriteUnknown)
        }
        CGImageDestinationSetProperties(gif, [
            kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]
        ] as CFDictionary)
        for (image, delay) in frames {
            let frame: CGImage
            if image.width == width {
                frame = image
            } else {
                let height = Int((Double(image.height * width) / Double(image.width)).rounded())
                guard let bitmap = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                             bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                             bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)
                else { throw CocoaError(.fileWriteUnknown) }
                bitmap.interpolationQuality = .high
                bitmap.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
                guard let scaled = bitmap.makeImage() else { throw CocoaError(.fileWriteUnknown) }
                frame = scaled
            }
            CGImageDestinationAddImage(gif, frame, [
                kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay,
                                               kCGImagePropertyGIFUnclampedDelayTime: delay]
            ] as CFDictionary)
        }
        guard CGImageDestinationFinalize(gif) else { throw CocoaError(.fileWriteUnknown) }
        if bytes.length <= maxBytes {
            try (bytes as Data).write(to: out.appendingPathComponent("at-desk.gif"), options: .atomic)
            print("Archive preview", frames.count, "frames,", width, "px,", bytes.length, "bytes")
            return
        }
        // Only re-encode the same captures. Replaying the archive again would
        // mutate the ledger twice and advance the simulation to the next lesson.
        width = Int(Double(width) * sqrt(Double(maxBytes) / Double(bytes.length)) * 0.95)
    }
}
