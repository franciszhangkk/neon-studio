import Foundation
import Darwin
import ImageIO
import UniformTypeIdentifiers

/// Decode on a background queue. The web view gets a re-encoded, bounded
/// raster, never a file URL, the original metadata or arbitrary file bytes.
enum LocalRaster {
    struct Preview {
        let width, height: Int   // Original dimensions after applying EXIF orientation.
        let dataURL: String
    }

    private enum Failure: Error { case unavailable, invalid, tooLarge }
    private static let formats: Set<String> = [
        UTType.png.identifier, UTType.jpeg.identifier, UTType.gif.identifier,
        UTType.webP.identifier, UTType.heic.identifier, UTType.heif.identifier
    ]
    private static let extensions: Set<String> = ["png","jpg","jpeg","webp","gif","heic","heif"]

    // realpath preserves /private aliases so O_NOFOLLOW_ANY can check every
    // component again at open time, including the directories above the file.
    private static func canonical(_ url: URL) -> String? {
        guard url.isFileURL, (url.host ?? "").isEmpty || url.host?.lowercased() == "localhost",
              url.path.hasPrefix("/"), !url.path.utf8.contains(0),
              let resolved = realpath(url.path, nil) else { return nil }
        defer { free(resolved) }
        return String(validatingUTF8:resolved)
    }

    private static func read(_ file: URL, roots: [URL]) throws -> Data {
        guard extensions.contains(file.pathExtension.lowercased()),
              let path = canonical(file),
              roots.contains(where: {
                  guard let root = canonical($0), root != "/" else { return false }
                  return path.hasPrefix(root + "/")
              }) else { throw Failure.unavailable }
        var info = stat()
        guard lstat(path, &info) == 0, info.st_mode & S_IFMT == S_IFREG else { throw Failure.unavailable }
        let fd = open(path, O_RDONLY | O_NONBLOCK | O_CLOEXEC | O_NOFOLLOW_ANY)
        guard fd >= 0 else { throw Failure.unavailable }
        defer { close(fd) }
        var opened = stat()
        guard fstat(fd, &opened) == 0, opened.st_mode & S_IFMT == S_IFREG,
              info.st_dev == opened.st_dev, info.st_ino == opened.st_ino,
              opened.st_size > 0 else { throw Failure.unavailable }
        guard opened.st_size <= 64 * 1024 * 1024 else { throw Failure.tooLarge }
        let handle = FileHandle(fileDescriptor:fd, closeOnDealloc:false)
        guard let data = try handle.read(upToCount:Int(opened.st_size)),
              data.count == opened.st_size else { throw Failure.unavailable }
        return data
    }

    static func render(_ file: URL, roots: [URL], large: Bool) throws -> Preview {
        let bytes = try read(file, roots:roots)
        var options: [CFString:Any] = [kCGImageSourceShouldCache:false]
        #if compiler(>=6.4)
        if #available(macOS 27, *) { options[kCGImageSourceAllowableTypes] = Array(formats) }
        #endif
        guard let source = CGImageSourceCreateWithData(bytes as CFData, options as CFDictionary),
              let type = CGImageSourceGetType(source), formats.contains(type as String),
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString:Any],
              let w = properties[kCGImagePropertyPixelWidth] as? Int,
              let h = properties[kCGImagePropertyPixelHeight] as? Int,
              w > 0, h > 0 else { throw Failure.invalid }
        guard max(w,h) <= 32768, w * h <= 8192 * 8192 else { throw Failure.tooLarge }
        let limit = large ? 3200 : 900
        let transform: [CFString:Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,
            kCGImageSourceThumbnailMaxPixelSize:min(limit,max(w,h)),
            kCGImageSourceShouldCacheImmediately:true
        ]
        guard let frame = CGImageSourceCreateThumbnailAtIndex(source, 0, transform as CFDictionary),
              max(frame.width, frame.height) <= limit,
              CGImageSourceGetStatusAtIndex(source,0) == .statusComplete else { throw Failure.invalid }
        let alpha = ![CGImageAlphaInfo.none,.noneSkipFirst,.noneSkipLast].contains(frame.alphaInfo)
        let output = NSMutableData()
        let format: UTType = alpha ? .png : .jpeg
        guard let sink = CGImageDestinationCreateWithData(output, format.identifier as CFString, 1, nil)
        else { throw Failure.invalid }
        let encoding: [CFString:Any] = alpha ? [:] : [kCGImageDestinationLossyCompressionQuality:0.91]
        CGImageDestinationAddImage(sink, frame, encoding as CFDictionary)
        guard CGImageDestinationFinalize(sink) else { throw Failure.invalid }
        let rotated = (5...8).contains(properties[kCGImagePropertyOrientation] as? Int ?? 1)
        return Preview(width:rotated ? h : w, height:rotated ? w : h,
                       dataURL:(alpha ? "data:image/png;base64," : "data:image/jpeg;base64,") + output.base64EncodedString())
    }
}
