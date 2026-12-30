import AVFoundation
import Foundation

/// Native streaming player for bundled seamless-loop `.m4a` studio music.
/// Uses Apple CoreAudio (`AVAudioPlayer`) for sample-accurate gapless looping,
/// minimal memory usage, and uninterrupted playback when the window is hidden.
final class StudioMusic: NSObject, AVAudioPlayerDelegate {
    private struct Command: Decodable {
        let op: String
        let id: String?
        let preview: Bool?
        let volume: Double?
        let session: Int?
    }

    static let previewSeconds: TimeInterval = 12.0
    private static let previewFadeSeconds: TimeInterval = 0.50
    private static let fadeInSeconds: TimeInterval = 0.22
    private static let fadeOutSeconds: TimeInterval = 0.18

    private let directoryProvider: () -> URL?
    private let allowedIDs: Set<String>
    private var player: AVAudioPlayer?
    private var fadingPlayers = [AVAudioPlayer]()
    private var previewFadeWork: DispatchWorkItem?
    private var previewStopWork: DispatchWorkItem?

    private(set) var currentID = ""
    private(set) var isPreview = false
    private(set) var level: Float = 0.28
    private var activeSession = 0

    /// Called on the main queue whenever native playback starts, fails, or finishes.
    var onEvent: (([String: Any]) -> Void)?

    init(directory: URL? = nil, allowedIDs: [String] = StudioBook.musicTrackIDs) {
        if let directory {
            self.directoryProvider = { directory }
        } else {
            self.directoryProvider = { Bundle.main.resourceURL?.appendingPathComponent("Music") }
        }
        self.allowedIDs = Set(allowedIDs)
        super.init()
    }

    deinit {
        stop(immediate: true, notify: false)
    }

    static func clampVolume(_ value: Double) -> Float {
        guard value.isFinite else { return 0.28 }
        return Float(min(1.0, max(0.0, value)))
    }

    func resolveURL(for id: String) -> URL? {
        guard allowedIDs.contains(id), let dir = directoryProvider() else { return nil }
        let url = dir.appendingPathComponent(id + ".m4a").standardizedFileURL
        let base = dir.standardizedFileURL.path
        guard url.path.hasPrefix(base + "/"),
              FileManager.default.isReadableFile(atPath: url.path) else { return nil }
        return url
    }

    /// Parse and execute a JSON bridge command from the bundled WebView page.
    @discardableResult
    func handle(_ raw: String) -> Bool {
        guard raw.utf8.count <= 256,
              let command = try? JSONDecoder().decode(Command.self, from: Data(raw.utf8)) else {
            return false
        }
        switch command.op {
        case "play":
            guard let id = command.id else { return false }
            let preview = command.preview ?? false
            if let v = command.volume {
                level = Self.clampVolume(v)
            }
            return play(id: id, preview: preview, session: command.session)
        case "stop":
            stop(immediate: false, notify: false)
            return true
        case "volume":
            guard let v = command.volume else { return false }
            setVolume(v)
            return true
        default:
            return false
        }
    }

    @discardableResult
    func play(id: String, preview: Bool = false, session: Int? = nil) -> Bool {
        let nextSession = session ?? (activeSession + 1)
        activeSession = nextSession
        cancelPreviewTimers()

        guard let url = resolveURL(for: id) else {
            retireCurrent(immediate: false)
            currentID = ""
            isPreview = false
            emit(ok: false, ended: false, session: nextSession)
            return false
        }

        // Reuse already-playing full loop if the same track is requested in the same mode.
        if currentID == id, isPreview == preview, let existing = player, existing.isPlaying {
            existing.setVolume(level, fadeDuration: 0.08)
            emit(ok: true, ended: false, session: nextSession)
            return true
        }

        do {
            let nextPlayer = try AVAudioPlayer(contentsOf: url)
            nextPlayer.delegate = self
            nextPlayer.numberOfLoops = preview ? 0 : -1
            nextPlayer.volume = 0
            guard nextPlayer.prepareToPlay(), nextPlayer.play() else {
                retireCurrent(immediate: false)
                currentID = ""
                isPreview = false
                emit(ok: false, ended: false, session: nextSession)
                return false
            }
            retireCurrent(immediate: false)
            player = nextPlayer
            currentID = id
            isPreview = preview
            nextPlayer.setVolume(level, fadeDuration: Self.fadeInSeconds)
            if preview {
                schedulePreviewCutoff(session: nextSession, player: nextPlayer)
            }
            emit(ok: true, ended: false, session: nextSession)
            return true
        } catch {
            retireCurrent(immediate: false)
            currentID = ""
            isPreview = false
            emit(ok: false, ended: false, session: nextSession)
            return false
        }
    }

    func setVolume(_ value: Double) {
        level = Self.clampVolume(value)
        player?.setVolume(level, fadeDuration: 0.08)
    }

    func stop(immediate: Bool = false, notify: Bool = false) {
        activeSession += 1
        cancelPreviewTimers()
        retireCurrent(immediate: immediate)
        let wasPlaying = !currentID.isEmpty
        currentID = ""
        isPreview = false
        if notify && wasPlaying {
            emit(ok: true, ended: true, session: activeSession)
        }
    }

    private func schedulePreviewCutoff(session: Int, player target: AVAudioPlayer) {
        let fadeDelay = max(0.1, Self.previewSeconds - Self.previewFadeSeconds)
        let fadeWork = DispatchWorkItem { [weak self, weak target] in
            guard let self, self.activeSession == session, self.player === target else { return }
            target?.setVolume(0, fadeDuration: Self.previewFadeSeconds)
        }
        let stopWork = DispatchWorkItem { [weak self, weak target] in
            guard let self, self.activeSession == session, self.player === target else { return }
            self.retireCurrent(immediate: true)
            self.currentID = ""
            self.isPreview = false
            self.emit(ok: true, ended: true, session: session)
        }
        previewFadeWork = fadeWork
        previewStopWork = stopWork
        DispatchQueue.main.asyncAfter(deadline: .now() + fadeDelay, execute: fadeWork)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.previewSeconds, execute: stopWork)
    }

    private func cancelPreviewTimers() {
        previewFadeWork?.cancel()
        previewFadeWork = nil
        previewStopWork?.cancel()
        previewStopWork = nil
    }

    private func retireCurrent(immediate: Bool) {
        guard let outgoing = player else {
            if immediate {
                for p in fadingPlayers { p.stop() }
                fadingPlayers.removeAll()
            }
            return
        }
        player = nil
        outgoing.delegate = nil
        if immediate {
            outgoing.stop()
            for p in fadingPlayers { p.stop() }
            fadingPlayers.removeAll()
            return
        }
        outgoing.setVolume(0, fadeDuration: Self.fadeOutSeconds)
        fadingPlayers.append(outgoing)
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.fadeOutSeconds + 0.06) { [weak self, weak outgoing] in
            guard let outgoing else { return }
            outgoing.stop()
            self?.fadingPlayers.removeAll { $0 === outgoing }
        }
    }

    private func emit(ok: Bool, ended: Bool, session: Int) {
        let payload: [String: Any] = [
            "playing": currentID,
            "preview": isPreview,
            "ok": ok,
            "ended": ended,
            "session": session
        ]
        if Thread.isMainThread {
            onEvent?(payload)
        } else {
            DispatchQueue.main.async { [weak self] in
                self?.onEvent?(payload)
            }
        }
    }

    func audioPlayerDidFinishPlaying(_ finished: AVAudioPlayer, successfully flag: Bool) {
        guard finished === player else { return }
        cancelPreviewTimers()
        player = nil
        currentID = ""
        isPreview = false
        emit(ok: flag, ended: true, session: activeSession)
    }

    func audioPlayerDecodeErrorDidOccur(_ failed: AVAudioPlayer, error: Error?) {
        guard failed === player else { return }
        cancelPreviewTimers()
        player = nil
        currentID = ""
        isPreview = false
        emit(ok: false, ended: true, session: activeSession)
    }
}
