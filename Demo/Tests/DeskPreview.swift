import AppKit
import WebKit
import ImageIO
import UniformTypeIdentifiers

/// Record the in-memory expansion lesson, leaving the expanded studio open.
@MainActor func deskPreview(_ web: WKWebView, _ out: URL) async throws {
    let rect = try await web.evaluateJavaScript("""
        (() => {
          const room = plan.rooms.find(r => r.id === 'play');
          if (!sim?.deskDemo || sim.moved || data().book !== sim.book || panel ||
              sim.book.credits !== 20 || room?.capacity !== 4 || room.shared.length !== 2)
            throw Error('Expected the six-employee expansion tutorial');
          const map = document.querySelector('#map').getBoundingClientRect();
          const plates = [...document.querySelectorAll('.plate:not(.downstairs)')];
          const [a,b] = plates.map(p => p.getBoundingClientRect());
          const first = a.left + a.width/2;
          const column = b.left + b.width/2 - first;
          const s = column/418;
          // Reserve one more column on the same camera for the expanded wing.
          const center = first + column*(plates.length-1)/2;
          const margin = column*(plates.length+1)/2 + 9;
          const left = Math.max(map.left,center-margin), right = Math.min(map.right,center+margin);
          const top = Math.max(map.top,a.top+a.height/2-127*s-1);
          const bottom = Math.min(map.bottom,top+1641*s+2);
          return [left,top,right-left,bottom-top];
        })()
        """)
    guard let b = rect as? [NSNumber], b.count == 4 else { throw CocoaError(.fileReadCorruptFile) }
    let config = WKSnapshotConfiguration()
    config.rect = CGRect(x: b[0].doubleValue, y: b[1].doubleValue,
                         width: b[2].doubleValue, height: b[3].doubleValue).intersection(web.bounds)
    guard !config.rect.isEmpty else { throw CocoaError(.fileReadCorruptFile) }
    let width = 960
    let height = Int((CGFloat(width) * config.rect.height / config.rect.width).rounded())
    guard (1...1200).contains(height) else { throw CocoaError(.fileReadCorruptFile) }
    config.snapshotWidth = NSNumber(value: CGFloat(width) / (web.window?.backingScaleFactor ?? 1))
    config.afterScreenUpdates = true
    let steps = 75, ms = 150
    let output = NSMutableData()
    guard let gif = CGImageDestinationCreateWithData(output, UTType.gif.identifier as CFString, steps+1, nil)
    else { throw CocoaError(.fileWriteUnknown) }
    CGImageDestinationSetProperties(gif, [
        kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]
    ] as CFDictionary)

    // Preserve the full-resolution scenery in frame zero. Encoding unchanged
    // pixels as transparent keeps the size down without shrinking the staff.
    var previous = [UInt32](repeating: 0, count: width*height)
    func capture(_ delay: Double) async throws {
        let shot = try await web.takeSnapshot(configuration: config)
        try autoreleasepool {
            guard let source = shot.cgImage(forProposedRect: nil, context: nil, hints: nil),
                  let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8,
                                          bytesPerRow: width*4, space: CGColorSpaceCreateDeviceRGB(),
                                          bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue),
                  let pixels = context.data?.assumingMemoryBound(to: UInt32.self)
            else { throw CocoaError(.fileReadCorruptFile) }
            context.draw(source, in: CGRect(x: 0, y: 0, width: width, height: height))
            previous.withUnsafeMutableBufferPointer { old in
                for i in old.indices {
                    if old[i] == pixels[i] { pixels[i] = 0 }
                    else { old[i] = pixels[i] }
                }
            }
            guard let image = context.makeImage() else { throw CocoaError(.fileWriteUnknown) }
            CGImageDestinationAddImage(gif, image, [
                kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay,
                                               kCGImagePropertyGIFUnclampedDelayTime: delay]
            ] as CFDictionary)
        }
    }
    try await capture(1.1)
    _ = try await web.evaluateJavaScript("""
        (() => {
          if (!sim?.deskDemo || data().book !== sim.book || sim.moved)
            throw Error('Expansion tutorial ended');
          act('quote','play');
          const button = document.querySelector('#panel [data-do=confirmDesks]');
          if (!sim?.deskDemo || panel !== 'quote' || !button || button.disabled)
            throw Error('Missing simulated expansion quote');
          button.click();
          document.querySelector('#toast').hidden = true;
          if (!sim.moved || sim.book.desks.play !== 8 || panel ||
              plan.rooms.find(r => r.id === 'play')?.seated.length !== 6)
            throw Error('Simulated desk purchase failed');
        })()
        """)
    for i in 1...steps {
        // Capacity mode applies its own 2.1x movement speed inside the game.
        _ = try await web.evaluateJavaScript("window.stepReplay(\(ms))")
        try await capture(i == steps ? 1.15 : Double(ms)/1000)
    }
    guard CGImageDestinationFinalize(gif) else { throw CocoaError(.fileWriteUnknown) }
    var data = output as Data
    try preserveDeskFrames(&data, count: steps+1)
    try data.write(to: out.appendingPathComponent("desk-growth.gif"), options: .atomic)
    print("Desk preview", steps+1, "frames,", width, "x", height, data.count, "bytes")
}

// ImageIO sets GIF disposal to "clear" for transparent frames. Request "keep"
// instead, visiting only control extensions and skipping all image payloads.
private func preserveDeskFrames(_ gif: inout Data, count: Int) throws {
    func palette(_ packed: UInt8) -> Int {
        packed & 128 == 0 ? 0 : 6 << Int(packed & 7)
    }
    guard gif.count >= 13 else { throw CocoaError(.fileWriteUnknown) }
    var i = 13 + palette(gif[10]), frames = 0
    while i < gif.count {
        switch gif[i] {
        case 0x3b:
            guard frames == count else { throw CocoaError(.fileWriteUnknown) }
            return
        case 0x21:
            guard i+3 < gif.count else { throw CocoaError(.fileWriteUnknown) }
            if gif[i+1] == 0xf9, gif[i+2] == 4 {
                gif[i+3] = (gif[i+3] & 0xe3) | 4
                frames += 1
            }
            i += 2
        case 0x2c:
            guard i+9 < gif.count else { throw CocoaError(.fileWriteUnknown) }
            i += 11 + palette(gif[i+9]) // image descriptor, local colors, LZW code size
        default:
            throw CocoaError(.fileWriteUnknown)
        }
        while i < gif.count && gif[i] > 0 { i += 1 + Int(gif[i]) }
        i += 1
    }
    throw CocoaError(.fileWriteUnknown)
}
