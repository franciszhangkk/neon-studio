import AVFoundation
import Darwin
import Foundation
import ImageIO
import ObjectiveC
import UniformTypeIdentifiers

/// Local, self-contained movie files only. The web view gets a small JPEG
/// and display metadata, never a playable URL or a copy of the video.
enum LocalVideo {
    struct Poster {
        let dataURL: String
        let width, height: Int
        let seconds: Double
    }

    private enum Failure: Error { case unavailable, invalidMovie, invalidFrame }
    private final class HandleKey: Sendable {}
    private static let handleKey = HandleKey()

    private static func localPath(_ url: URL) throws -> String {
        guard url.isFileURL, (url.host ?? "").isEmpty || url.host?.lowercased() == "localhost",
              url.query == nil, url.fragment == nil,
              url.path.hasPrefix("/"), !url.path.hasPrefix("//"), !url.path.utf8.contains(0),
              !url.pathComponents.contains("..") else { throw Failure.unavailable }
        // /tmp and /var are system aliases on macOS. Do not resolve any
        // symlinks supplied by the file name or its parent directories.
        let path = url.path
        return path.hasPrefix("/tmp/") || path.hasPrefix("/var/") ? "/private" + path : path
    }

    private static func asset(_ file: URL, root: URL) throws -> AVURLAsset {
        let path = try localPath(file), directory = try localPath(root)
        let ext = file.pathExtension.lowercased()
        guard directory != "/", path.hasPrefix(directory + "/"),
              ["mp4","mov","m4v"].contains(ext) else { throw Failure.unavailable }
        var info = stat(), fs = statfs()
        let fd = open(path, O_RDONLY | O_NOFOLLOW_ANY | O_NONBLOCK | O_CLOEXEC)
        guard fd >= 0 else { throw Failure.unavailable }
        let handle = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        guard fstat(fd,&info) == 0, info.st_mode & S_IFMT == S_IFREG,
              info.st_size >= 16, info.st_flags & UInt32(SF_DATALESS) == 0,
              fstatfs(fd,&fs) == 0, fs.f_flags & UInt32(MNT_LOCAL) != 0 else {
            throw Failure.unavailable
        }
        // Reject renamed text, playlists and unrelated containers before
        // AVFoundation sees them. Older QuickTime movies may omit ftyp.
        var header = [UInt8](repeating:0,count:12)
        guard pread(fd,&header,12,0) == 12 else { throw Failure.invalidMovie }
        let box = String(decoding:header[4..<8],as:UTF8.self)
        guard box == "ftyp" || (ext == "mov" && ["wide","moov","mdat"].contains(box)) else {
            throw Failure.invalidMovie
        }
        // Keep the verified descriptor alive with the asset, even if the
        // original file is renamed or replaced during playback.
        let movie = AVURLAsset(url:URL(fileURLWithPath:"/dev/fd/\(fd)"),options:[
            AVURLAssetOverrideMIMETypeKey: ext == "mov" ? "video/quicktime" : "video/mp4",
            AVURLAssetReferenceRestrictionsKey: AVAssetReferenceRestrictions.forbidAll.rawValue,
            AVURLAssetShouldSupportAliasDataReferencesKey:false
        ])
        objc_setAssociatedObject(movie,Unmanaged.passUnretained(handleKey).toOpaque(),
                                 handle,.OBJC_ASSOCIATION_RETAIN_NONATOMIC)
        return movie
    }

    private static func checked(_ file: URL, root: URL) async throws -> (AVURLAsset,Int,Int,Double) {
        try Task.checkCancellation()
        let movie = try asset(file,root:root)
        let (playable,protected,duration) = try await movie.load(.isPlayable,.hasProtectedContent,.duration)
        guard playable, !protected, duration.seconds.isFinite, duration.seconds > 0,
              let track = try await movie.loadTracks(withMediaType:.video).first else {
            throw Failure.invalidMovie
        }
        let (size,transform,decodable) = try await track.load(.naturalSize,.preferredTransform,.isDecodable)
        let display = CGRect(origin:.zero,size:size).applying(transform)
        guard decodable, (1...32768).contains(display.width), (1...32768).contains(display.height),
              display.width * display.height <= 8192 * 8192 else { throw Failure.invalidMovie }
        try Task.checkCancellation()
        return (movie,Int(display.width.rounded()),Int(display.height.rounded()),duration.seconds)
    }

    static func poster(_ file: URL, root: URL) async throws -> Poster {
        let (movie,width,height,seconds) = try await checked(file,root:root)
        let generator = AVAssetImageGenerator(asset:movie)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width:900,height:900)
        // Skip the initial fade to black without seeking past a short clip.
        let target = CMTime(seconds:min(seconds * 0.22,1.5),preferredTimescale:600)
        generator.requestedTimeToleranceBefore = CMTimeMultiplyByFloat64(target,multiplier:0.2)
        let frame: CGImage
        do {
            frame = try await generator.image(at:target).image
        } catch {
            try Task.checkCancellation()
            frame = try await generator.image(at:.zero).image
        }
        try Task.checkCancellation()
        let data = NSMutableData()
        guard max(frame.width,frame.height) <= 900,
              let sink=CGImageDestinationCreateWithData(data,UTType.jpeg.identifier as CFString,1,nil)
        else { throw Failure.invalidFrame }
        CGImageDestinationAddImage(sink,frame,[kCGImageDestinationLossyCompressionQuality:0.86] as CFDictionary)
        guard CGImageDestinationFinalize(sink) else { throw Failure.invalidFrame }
        return Poster(dataURL:"data:image/jpeg;base64," + (data as Data).base64EncodedString(),
                      width:width,height:height,seconds:seconds)
    }

    static func item(_ file: URL, root: URL) async throws -> AVPlayerItem {
        let (movie,_,_,_) = try await checked(file,root:root)
        return AVPlayerItem(asset:movie)
    }
}
