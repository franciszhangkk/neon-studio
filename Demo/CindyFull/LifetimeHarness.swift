import AppKit

// Exercise the actual production lifetime adapter without loading user accounts,
// save files, collaboration services or desktop scenes.
@main enum LifetimeHarness {
    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        StudioPluginLifetime.start {}
        StudioPluginLifetime.ready()
        app.run()
    }
}
