import Foundation

@main enum StudioPythonTests {
    static func main() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("Neon Python 测试 " + UUID().uuidString)
        let app = root.appendingPathComponent("Neon Studio.app")
        let embedded = app.appendingPathComponent("Contents/Resources/Python/bin/python3")
        try fm.createDirectory(at: embedded.deletingLastPathComponent(), withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }

        let system = URL(fileURLWithPath: "/usr/bin/python3")
        precondition(StudioPython.runtime(in: app, requireBundled: false) == system,
                     "Standalone builds retain their existing fallback")
        precondition(StudioPython.runtime(in: app, requireBundled: true) == embedded,
                     "Plugin builds never fall back when the bundled interpreter is absent")

        // Execute only a harmless local fixture, never the production App or
        // a provider. This checks Process path handling without shell quoting.
        try Data("#!/bin/sh\nprintf 'embedded-runtime-fixture'\n".utf8).write(to: embedded)
        try fm.setAttributes([.posixPermissions: 0o755], ofItemAtPath: embedded.path)
        precondition(StudioPython.runtime(in: app, requireBundled: false) == embedded,
                     "An included runtime takes priority over the system Python")
        precondition(StudioPython.runtime(in: app, requireBundled: true) == embedded)
        let process = Process(), output = Pipe()
        process.executableURL = StudioPython.runtime(in: app, requireBundled: true)
        process.standardOutput = output
        try process.run()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        precondition(process.terminationStatus == 0)
        precondition(String(decoding: data, as: UTF8.self) == "embedded-runtime-fixture")

        try fm.removeItem(at: embedded)
        let missing = Process()
        missing.executableURL = StudioPython.runtime(in: app, requireBundled: true)
        do {
            try missing.run()
            preconditionFailure("A missing bundled runtime must fail instead of launching the system interpreter")
        } catch {
            precondition(!missing.isRunning)
        }

        #if STUDIO_BUNDLED_PYTHON
        precondition(StudioPython.requiresBundledRuntime)
        #else
        precondition(!StudioPython.requiresBundledRuntime)
        #endif
        print("PASS StudioPython: bundled priority, standalone fallback, plugin missing-runtime failure, paths with spaces and Unicode")
    }
}
