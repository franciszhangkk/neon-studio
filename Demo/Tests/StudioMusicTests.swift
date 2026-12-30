import AVFoundation
import Foundation

@main struct StudioMusicTests {
    static func main() throws {
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let musicDir = root.appendingPathComponent("Demo/Music")
        let album1 = ["lofi", "piano", "drift", "cafe", "neon"]
        let album2 = ["rainy", "harbor", "arcade", "onsen", "dawn"]
        let expected = album1 + album2
        precondition(StudioBook.musicTrackIDs == expected, "Unexpected track IDs: \(StudioBook.musicTrackIDs)")

        let engine = StudioMusic(directory: musicDir)
        for id in expected {
            guard let url = engine.resolveURL(for: id) else {
                preconditionFailure("Missing bundled track: \(id).m4a")
            }
            let player = try AVAudioPlayer(contentsOf: url)
            precondition(player.duration >= 110 && player.duration <= 135, "Unexpected duration for \(id): \(player.duration)")
            precondition(player.numberOfChannels == 2, "Expected stereo for \(id)")
        }

        // Strict allowlist and path-traversal rejection.
        for bad in ["", "unknown", "../lofi", "lofi.m4a", "/etc/passwd", "album3_track"] {
            precondition(engine.resolveURL(for: bad) == nil, "Allowed bad track id: \(bad)")
        }

        // Volume clamping and JSON command validation.
        precondition(StudioMusic.clampVolume(-0.5) == 0)
        precondition(StudioMusic.clampVolume(1.8) == 1)
        precondition(abs(StudioMusic.clampVolume(.nan) - 0.28) < 0.001)
        precondition(!engine.handle(""))
        precondition(!engine.handle("not json"))
        precondition(!engine.handle(#"{"op":"unknown"}"#))
        precondition(!engine.handle(#"{"op":"play","id":"../lofi"}"#))
        precondition(engine.handle(#"{"op":"volume","volume":0.45}"#) && abs(engine.level - 0.45) < 0.001)
        precondition(engine.handle(#"{"op":"stop"}"#) && engine.currentID.isEmpty)

        // Album 1 -> Album 2 unlock prerequisite gating in StudioBook.
        precondition(StudioBook.isMusicAlbumUnlocked("album1", owned: []))
        precondition(!StudioBook.isMusicAlbumUnlocked("album2", owned: ["lofi", "piano", "drift", "cafe"]))
        precondition(StudioBook.isMusicAlbumUnlocked("album2", owned: Set(album1)))

        var book = StudioBook()
        book.credits = 2000
        precondition(book.lifeChange(#"{"op":"buy","id":"rainy","price":100}"#) == .locked)
        for (id, price) in [("lofi",30),("piano",50),("drift",80),("cafe",100),("neon",120)] {
            precondition(book.lifeChange(#"{"op":"buy","id":"\#(id)","price":\#(price)}"#) == .updated)
        }
        for (id, price) in [("rainy",100),("harbor",120),("arcade",140),("onsen",160),("dawn",180)] {
            precondition(book.lifeChange(#"{"op":"buy","id":"\#(id)","price":\#(price)}"#) == .updated)
        }

        // Failed play emits ok=false event and leaves currentID clean.
        var lastEvent: [String: Any]?
        engine.onEvent = { lastEvent = $0 }
        precondition(!engine.play(id: "missing_track", preview: true, session: 99))
        precondition(lastEvent?["ok"] as? Bool == false && lastEvent?["session"] as? Int == 99 && engine.currentID.isEmpty)

        print("PASS StudioMusic 10 bundled stereo M4A tracks (Album 1 + Album 2), allowlist, volume clamping, album unlock gating and command validation")
    }
}
