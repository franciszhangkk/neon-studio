import AppKit
import WebKit
import ImageIO
import UniformTypeIdentifiers

/// Render the tutorial's employee gallery, including its own platform labels.
/// No canvas readback, live data, or wall-clock animation is involved.
@MainActor func castPreview(_ web: WKWebView, _ out: URL) async throws {
    let timeline = [("idle", 7), ("walk", 12), ("walkUp", 8),
                    ("sit", 16), ("wait", 8), ("deliver", 9)]
    let fps = 10.0
    let width = 830
    var frames = [Data]()
    guard try await web.evaluateJavaScript("typeof sim !== 'undefined' && !!sim") as? Bool == true else {
        throw CocoaError(.fileReadNoPermission)
    }
    do {
        let bounds = try await web.evaluateJavaScript("""
            (() => {
              act('cast');
              const canvas = document.querySelector('#castAll');
              const gallery = document.querySelector('#panel');
              if (panel !== 'cast' || !canvas || typeof window.paintCastFrame !== 'function')
                throw Error('Missing tutorial cast gallery');
              if (typeof castTimer !== 'undefined') clearTimeout(castTimer);
              gallery.scrollTop = 0;
              const box = gallery.getBoundingClientRect();
              const first = canvas.getBoundingClientRect();
              // On a small smoke-test window, fit all three rows below the
              // sticky heading. Leave the canvas backing pixels unchanged.
              const available = box.bottom - first.top - 10;
              if (first.height > available && available > 0) {
                canvas.style.width = Math.floor(first.width * available / first.height) + 'px';
                canvas.style.height = 'auto';
              }
              const b = canvas.getBoundingClientRect();
              if (!b.width || !b.height || b.left < box.left || b.right > box.right ||
                  b.top < box.top || b.bottom > box.bottom)
                throw Error('Clipped tutorial cast gallery');
              return [b.left, b.top, b.width, b.height];
            })()
            """)
        guard let b = bounds as? [NSNumber], b.count == 4 else { throw CocoaError(.fileReadCorruptFile) }
        let config = WKSnapshotConfiguration()
        config.rect = CGRect(x: b[0].doubleValue, y: b[1].doubleValue,
                             width: b[2].doubleValue, height: b[3].doubleValue)
        guard web.bounds.contains(config.rect) else { throw CocoaError(.fileReadCorruptFile) }
        config.afterScreenUpdates = true
        config.snapshotWidth = NSNumber(value: CGFloat(width) / (web.window?.backingScaleFactor ?? 1))

        for (pose, count) in timeline {
            for tick in 0..<count {
                let seconds = Double(frames.count) / fps
                _ = try await web.evaluateJavaScript("""
                    if (!sim || panel !== 'cast') throw Error('Tutorial cast panel closed');
                    if (typeof castTimer !== 'undefined') clearTimeout(castTimer);
                    window.paintCastFrame('\(pose)', \(seconds)); void 0;
                    """)
                let shot = try await web.takeSnapshot(configuration: config)
                // Keep lossless compressed captures, not sixty full RGBA
                // surfaces. A smaller GIF can reuse them without rerunning JS.
                let png = try autoreleasepool {
                    let bytes = NSMutableData()
                    guard let image = shot.cgImage(forProposedRect: nil, context: nil, hints: nil),
                          let dest = CGImageDestinationCreateWithData(bytes, UTType.png.identifier as CFString, 1, nil)
                    else { throw CocoaError(.fileWriteUnknown) }
                    CGImageDestinationAddImage(dest, image, nil)
                    guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
                    return bytes as Data
                }
                if (pose == "idle" || pose == "sit") && tick == count / 2 {
                    try png.write(to: out.appendingPathComponent("cast-\(pose).png"), options: .atomic)
                }
                frames.append(png)
            }
        }
    } catch {
        _ = try? await web.evaluateJavaScript("if (sim && panel === 'cast') act('close')")
        throw error
    }
    _ = try await web.evaluateJavaScript("act('close')")

    let maxBytes = 9_900_000
    var targetWidth = width
    while targetWidth >= 300 {
        let gif = try autoreleasepool {
            try castAnimation(frames, width: targetWidth, delay: 1 / fps)
        }
        if gif.count <= maxBytes {
            try gif.write(to: out.appendingPathComponent("cast-all.gif"), options: .atomic)
            print("Cast preview", frames.count, "frames,", targetWidth, "px,", gif.count, "bytes")
            return
        }
        targetWidth = Int(Double(targetWidth) * sqrt(Double(maxBytes) / Double(gif.count)) * 0.96)
    }
    throw CocoaError(.fileWriteUnknown)
}

private func castAnimation(_ frames: [Data], width: Int, delay: Double) throws -> Data {
    let bytes = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(bytes, UTType.gif.identifier as CFString, frames.count, nil)
    else { throw CocoaError(.fileWriteUnknown) }
    CGImageDestinationSetProperties(dest, [
        kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]
    ] as CFDictionary)
    let options = [
        kCGImageSourceCreateThumbnailFromImageAlways: true,
        kCGImageSourceThumbnailMaxPixelSize: width,
        kCGImageSourceShouldCache: false
    ] as CFDictionary
    let properties = [
        kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay,
                                       kCGImagePropertyGIFUnclampedDelayTime: delay]
    ] as CFDictionary
    for png in frames {
        try autoreleasepool {
            guard let source = CGImageSourceCreateWithData(png as CFData, nil),
                  let frame = CGImageSourceCreateThumbnailAtIndex(source, 0, options)
            else { throw CocoaError(.fileReadCorruptFile) }
            CGImageDestinationAddImage(dest, frame, properties)
        }
    }
    guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
    return bytes as Data
}
