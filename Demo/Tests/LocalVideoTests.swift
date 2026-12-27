import AVFoundation
import Foundation
import ImageIO

@main enum LocalVideoTests {
    private enum Failure: Error { case failed(String) }
    static func main() async throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
        let folder = root.appendingPathComponent("视频 工位")
        try fm.createDirectory(at:folder,withIntermediateDirectories:true)
        defer { try? fm.removeItem(at:root) }
        func reject(_ url: URL) async throws {
            do { _ = try await LocalVideo.item(url,root:folder) } catch { return }
            throw Failure.failed("Invalid media accepted: " + url.lastPathComponent)
        }
        for name in ["playlist.mp4","alias.m4v","test.m3u8","malformed.mov"] {
            let invalid = folder.appendingPathComponent(name)
            try Data("#EXTM3U\n#EXTINF:90\nhttps://example.invalid/video.ts\n".utf8).write(to:invalid)
            try await reject(invalid)
        }
        try await reject(URL(string:"https://example.invalid/movie.mp4")!)
        try await reject(URL(string:"file://server.invalid/movie.mp4")!)
        try await reject(folder.appendingPathComponent("missing.mp4"))
        print("PASS video: rejected remote references, renamed playlists and missing files")

        // Optional silent H.264 test clips, generated with ffmpeg: a 3-second
        // 1280x720 MP4 and a 90-degree rotation remux of it into QuickTime.
        guard CommandLine.arguments.contains("--fixtures") else { return }
        let samples = URL(fileURLWithPath:".build/video-fixtures",isDirectory:true)
        let clip = folder.appendingPathComponent("样本 #1.mp4")
        try fm.copyItem(at:samples.appendingPathComponent("测试 片段.mp4"),to:clip)
        let vertical = folder.appendingPathComponent("样本 2.MOV")
        try fm.copyItem(at:samples.appendingPathComponent("测试 竖屏.mov"),to:vertical)
        let m4v = folder.appendingPathComponent("画面.m4v")
        try fm.copyItem(at:clip,to:m4v)
        let outside = root.appendingPathComponent("视频 工位 2.mp4")
        try fm.copyItem(at:clip,to:outside)
        let link = folder.appendingPathComponent("alias.mp4")
        try fm.createSymbolicLink(at:link,withDestinationURL:outside)
        try await reject(link)
        try await reject(outside)
        let linkFolder = folder.appendingPathComponent("via alias")
        try fm.createSymbolicLink(at:linkFolder,withDestinationURL:root)
        try await reject(linkFolder.appendingPathComponent(outside.lastPathComponent))
        try await reject(folder.appendingPathComponent("../"+outside.lastPathComponent))
        let renamed = folder.appendingPathComponent("renamed.m3u8")
        try fm.copyItem(at:clip,to:renamed)
        try await reject(renamed)
        for file in [clip,vertical,m4v] {
            let poster = try await LocalVideo.poster(file,root:folder)
            let portrait=file==vertical
            guard poster.dataURL.hasPrefix("data:image/jpeg;base64,"),
                  poster.width==(portrait ? 720 : 1280),poster.height==(portrait ? 1280 : 720),
                  abs(poster.seconds-3)<0.05,
                  let data=Data(base64Encoded:String(poster.dataURL.split(separator:",")[1])),
                  let source=CGImageSourceCreateWithData(data as CFData,nil),
                  let jpeg=CGImageSourceCreateImageAtIndex(source,0,nil),
                  max(jpeg.width,jpeg.height)<=900, (jpeg.height>jpeg.width)==portrait
            else { throw Failure.failed("Invalid poster") }
            let item=try await LocalVideo.item(file,root:folder)
            guard item.asset.referenceRestrictions == .forbidAll else { throw Failure.failed("External media allowed") }
            print("PASS poster",file.pathExtension,poster.width,poster.height,poster.seconds,jpeg.width,jpeg.height)
            if CommandLine.arguments.contains("--play") {
                let player = AVPlayer(playerItem:item)
                player.isMuted=true
                player.play()
                for _ in 0..<100 {
                    if item.status == .failed || player.currentTime().seconds>0.1 {break}
                    try await Task.sleep(nanoseconds:50_000_000)
                }
                player.pause()
                guard item.status == .readyToPlay, player.currentTime().seconds > 0.1
                else { throw item.error ?? Failure.failed("Playback stalled") }
                let sought = await player.seek(to:CMTime(seconds:2,preferredTimescale:600),
                                               toleranceBefore:.zero,toleranceAfter:.zero)
                guard sought, player.currentTime().seconds>1.9 else { throw Failure.failed("Seek failed") }
                player.replaceCurrentItem(with:nil)
                print("PASS playback and seek",file.pathExtension)
            }
        }
    }
}
