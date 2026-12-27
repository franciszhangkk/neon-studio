import Foundation
import ImageIO
import UniformTypeIdentifiers

@main struct LocalRasterTests {
    static func main() throws {
        let fm = FileManager.default
        let base = fm.temporaryDirectory.appendingPathComponent("studio-raster-"+UUID().uuidString)
        let root = base.appendingPathComponent("allowed")
        let outside = base.appendingPathComponent("allowed-other")
        for folder in [root,outside] { try fm.createDirectory(at:folder,withIntermediateDirectories:true) }
        defer { try? fm.removeItem(at:base) }

        func make(_ url: URL, _ type: UTType, _ w: Int, _ h: Int, orientation: Int = 1) {
            let opaque = type == .jpeg || type == .heic
            let bitmap: CGImageAlphaInfo = opaque ? .noneSkipLast : .premultipliedLast
            let ctx = CGContext(data:nil,width:w,height:h,bitsPerComponent:8,bytesPerRow:0,
                                space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:bitmap.rawValue)!
            ctx.setFillColor(red:1,green:0,blue:0,alpha:1)
            ctx.fill(CGRect(x:0,y:0,width:w/2,height:h))
            let dest = CGImageDestinationCreateWithURL(url as CFURL,type.identifier as CFString,type == .gif ? 2 : 1,nil)!
            CGImageDestinationAddImage(dest,ctx.makeImage()!,[kCGImagePropertyOrientation:orientation] as CFDictionary)
            if type == .gif {
                ctx.setFillColor(red:0,green:0,blue:1,alpha:1)
                ctx.fill(CGRect(x:0,y:0,width:w,height:h))
                CGImageDestinationAddImage(dest,ctx.makeImage()!,nil)
            }
            precondition(CGImageDestinationFinalize(dest))
        }

        func decode(_ result: LocalRaster.Preview) -> CGImage {
            let fields = result.dataURL.split(separator:",")
            precondition(["data:image/png;base64","data:image/jpeg;base64"].contains(String(fields[0])))
            let data = Data(base64Encoded:String(fields[1]))!
            let src = CGImageSourceCreateWithData(data as CFData,nil)!
            precondition(CGImageSourceGetCount(src) == 1)
            return CGImageSourceCreateImageAtIndex(src,0,nil)!
        }
        func pixels(_ image: CGImage) -> [UInt8] {
            let ctx = CGContext(data:nil,width:2,height:1,bitsPerComponent:8,bytesPerRow:8,
                                space:CGColorSpaceCreateDeviceRGB(), bitmapInfo:CGImageAlphaInfo.premultipliedLast.rawValue)!
            ctx.interpolationQuality = .none
            ctx.draw(image,in:CGRect(x:0,y:0,width:2,height:1))
            return Array(UnsafeBufferPointer(start:ctx.data!.assumingMemoryBound(to:UInt8.self),count:8))
        }
        func reject(_ file: URL, roots: [URL]? = nil) {
            do {
                _ = try LocalRaster.render(file,roots:roots ?? [root],large:false)
                fatalError("Expected rejection of "+file.lastPathComponent)
            } catch {}
        }
        let png = root.appendingPathComponent("夜景 1#副本.PNG")
        make(png,.png,3600,1800)
        let preview = try LocalRaster.render(png,roots:[root],large:false)
        precondition(preview.width == 3600 && preview.height == 1800)
        let small = decode(preview), large = try decode(LocalRaster.render(png,roots:[root],large:true))
        precondition(small.width == 900 && small.height == 450)
        precondition(large.width == 3200 && large.height == 1600)
        precondition(preview.dataURL.hasPrefix("data:image/png;") && pixels(small)[7] == 0)
        let jpg = root.appendingPathComponent("rotated.jpg")
        make(jpg,.jpeg,360,220,orientation:6)
        let rotated = try LocalRaster.render(jpg,roots:[root],large:false)
        let image = decode(rotated)
        precondition(rotated.width == 220 && rotated.height == 360 && image.width == 220 && image.height == 360)
        let gif = root.appendingPathComponent("animated.gif")
        make(gif,.gif,180,80)
        let still = try decode(LocalRaster.render(gif,roots:[root],large:false))
        precondition(still.width == 180 && still.height == 80 && pixels(still)[0] > 180)
        let webp = root.appendingPathComponent("pixel.webp")
        try Data(base64Encoded:"UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA")!.write(to:webp)
        let pixel = try decode(LocalRaster.render(webp,roots:[root],large:false))
        precondition(pixel.width == 1 && pixel.height == 1)

        let escaped = outside.appendingPathComponent("other.png")
        try fm.copyItem(at:png,to:escaped)
        let link = root.appendingPathComponent("link.png")
        let linkedDir = root.appendingPathComponent("linked")
        try fm.createSymbolicLink(at:link,withDestinationURL:escaped)
        try fm.createSymbolicLink(at:linkedDir,withDestinationURL:outside)
        reject(escaped)
        reject(link)
        reject(linkedDir.appendingPathComponent("other.png"))
        reject(root.appendingPathComponent("../allowed-other/other.png"))
        reject(png,roots:[])
        reject(png,roots:[URL(fileURLWithPath:"/")])
        reject(URL(string:"https://example.invalid/test.png")!)
        reject(root.appendingPathComponent("missing.png"))
        let directory = root.appendingPathComponent("folder.png")
        try fm.createDirectory(at:directory,withIntermediateDirectories:false)
        reject(directory)
        let spoofed = root.appendingPathComponent("spoof.jpg")
        try Data("<svg><script>alert(1)</script></svg>".utf8).write(to:spoofed)
        reject(spoofed)
        let enormous = root.appendingPathComponent("enormous.png")
        make(enormous,.png,32769,1)
        reject(enormous)
        let sparse = try FileHandle(forWritingTo:spoofed)
        try sparse.truncate(atOffset:65*1024*1024)
        try sparse.close()
        reject(spoofed)
        print("PASS local raster sizes, alpha, orientation, GIF still, WebP, path isolation and invalid or oversized input")
    }
}
