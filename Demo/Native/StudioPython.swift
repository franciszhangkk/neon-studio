import Foundation

/// Plugin builds carry their own interpreter. Keep the standalone client's
/// existing system interpreter until it is also packaged with a runtime.
enum StudioPython {
    static var requiresBundledRuntime: Bool {
        #if STUDIO_BUNDLED_PYTHON
        return true
        #else
        return false
        #endif
    }

    static func runtime(in bundle: Bundle = .main) -> URL {
        runtime(in: bundle.bundleURL, requireBundled: requiresBundledRuntime)
    }

    static func runtime(in bundleURL: URL, requireBundled: Bool) -> URL {
        let bundled = bundleURL.appendingPathComponent("Contents/Resources/Python/bin/python3")
        // A missing plugin runtime must fail locally, not silently depend on
        // an unrelated Python installation or its version on the user's Mac.
        if requireBundled || FileManager.default.isExecutableFile(atPath: bundled.path) {
            return bundled
        }
        return URL(fileURLWithPath: "/usr/bin/python3")
    }
}
