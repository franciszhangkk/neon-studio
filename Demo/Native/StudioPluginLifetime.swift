import AppKit
import Darwin

/// The complete application remains native. Only the plugin-owned instance
/// listens to its parent's private stdin pipe; no socket or executable mailbox.
enum StudioPluginLifetime {
    static let managed = CommandLine.arguments.contains("--cindy-managed")
    private static var owner: Int32 = -1
    private static var watchdog: Timer?
    private static var sentReady = false

    static func prepare() -> Bool {
        #if STUDIO_TEST || STUDIO_E2E
        return true
        #else
        if managed {
            let other = NSWorkspace.shared.runningApplications.contains {
                $0.processIdentifier != getpid() && $0.bundleIdentifier == Bundle.main.bundleIdentifier
            }
            if other { emit("already-running"); return false }
        }
        let path = NSTemporaryDirectory() + "neon-studio-\(getuid()).lock"
        owner = open(path, O_CREAT | O_RDWR | O_NOFOLLOW | O_CLOEXEC, 0o600)
        guard owner >= 0, flock(owner, LOCK_EX | LOCK_NB) == 0 else {
            if managed { emit("already-running") }
            return false
        }
        return true
        #endif
    }

    static func start(show: @escaping () -> Void) {
        guard managed else { return }
        signal(SIGPIPE, SIG_IGN)
        let parent = getppid()
        // Detect even SIGKILL of the worker. Terminate through AppKit so the
        // normal collaboration shutdown runs; the worker never kills other apps.
        watchdog = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { _ in
            if getppid() != parent { NSApp.terminate(nil) }
        }
        DispatchQueue.global(qos: .utility).async {
            while let line = readLine(strippingNewline: true) {
                if line == "show" { DispatchQueue.main.async(execute: show) }
                if line == "quit" { break }
            }
            DispatchQueue.main.async { NSApp.terminate(nil) }
        }
    }

    static func ready() {
        guard managed, !sentReady else { return }
        sentReady = true
        emit("ready")
    }

    private static func emit(_ event: String) {
        print("NEON_PLUGIN:" + event)
        fflush(stdout)
    }

    /// Installed builds already share a stable save location. For the original
    /// development build, offer an explicit, validated COPY on first launch.
    /// Never merge, overwrite or delete a save; cancel starts a separate save.
    static func migrateSaveIfNeeded(to destination: URL) throws {
        guard managed, !FileManager.default.fileExists(atPath: destination.path) else { return }
        let directory = destination.deletingLastPathComponent()
        let candidates = ((try? FileManager.default.contentsOfDirectory(at: directory,
            includingPropertiesForKeys: nil)) ?? []).filter {
            $0.lastPathComponent.range(of: #"^[a-f0-9]{24}\.json$"#, options: .regularExpression) != nil
                && $0 != destination
        }
        guard !candidates.isEmpty else { return }
        let alert = NSAlert()
        alert.messageText = studioText("接续已有工作室存档？", "Continue with an existing save?")
        alert.informativeText = studioText("可以选择并复制原 App 的存档，原文件保持不变。也可以从新工作室开始。", "You can copy a save from the standalone app or start a new studio. Your original save will stay unchanged.")
        alert.addButton(withTitle: studioText("选择存档", "Choose Save"))
        alert.addButton(withTitle: studioText("新工作室", "New Studio"))
        guard alert.runModal() == .alertFirstButtonReturn else { return }
        let picker = NSOpenPanel()
        picker.directoryURL = directory
        picker.canChooseDirectories = false
        picker.allowsMultipleSelection = false
        picker.allowedContentTypes = [.json]
        guard picker.runModal() == .OK, let source = picker.url else { return }
        _ = try StudioBook.load(source)
        try FileManager.default.copyItem(at: source, to: destination)
    }
}
