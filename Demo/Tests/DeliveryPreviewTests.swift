import Foundation
import QuickLookUI
import WebKit

@main struct DeliveryPreviewTests {
    // Optional AppKit smoke test. Use only the temporary text fixture.
    @MainActor static func quickLook(_ item: DeliveryPreview.Item) -> Bool {
        let app = NSApplication.shared
        app.setActivationPolicy(.regular)
        var passed = false
        Task { @MainActor in
            let window = NSWindow(contentRect:NSRect(x:60,y:60,width:380,height:220),
                                  styleMask:[.titled,.closable], backing:.buffered,defer:false)
            window.contentView = WKWebView(frame:.zero)
            window.makeKeyAndOrderFront(nil)
            window.makeFirstResponder(window.contentView)
            app.activate(ignoringOtherApps:true)
            defer {
                window.orderOut(nil)
                app.stop(nil)
                app.postEvent(NSEvent.otherEvent(with:.applicationDefined,location:.zero,modifierFlags:[],
                    timestamp:0,windowNumber:0,context:nil,subtype:0,data1:0,data2:0)!,atStart:true)
            }
            try? await Task.sleep(for:.milliseconds(500))
            for launch in 1...2 {
                guard window.isMainWindow, DeliveryPreview.show(item,in:window,reveal:false) else {
                    print("No active main window or fixture on launch", launch, app.isActive, window.isMainWindow, item.isCurrent)
                    return
                }
                try? await Task.sleep(for:.milliseconds(300))
                let panel = QLPreviewPanel.shared()!
                let ok = panel.isVisible && panel.currentPreviewItem?.previewItemURL == item.url
                if !ok {
                    print("Preview failed", app.isActive, window.isMainWindow, panel.isVisible, panel.currentController as Any, panel.currentPreviewItem as Any)
                }
                DeliveryPreview.dismiss()
                try? await Task.sleep(for:.milliseconds(250))
                if !ok || panel.isVisible {
                    print("Panel still visible after dismissal",panel.isVisible)
                    return
                }
            }
            print("Quick Look smoke passed")
            passed = true
        }
        app.run()
        return passed
    }

    static func main() throws {
        let fm = FileManager.default
        let home = fm.temporaryDirectory.appendingPathComponent("PreviewTest-" + UUID().uuidString)
        let root = home.appendingPathComponent("交付 样例")
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        defer { try? fm.removeItem(at:home) }
        func file(_ path:String) -> URL { root.appendingPathComponent(path) }
        func write(_ path:String) throws {
            let url = file(path)
            try fm.createDirectory(at:url.deletingLastPathComponent(),withIntermediateDirectories:true)
            try Data("fixture".utf8).write(to:url)
        }
        func items(_ markdown:String, project:String? = nil) -> [DeliveryPreview.Item] {
            let body:[[String:Any]] = [
                ["role":"user","text":"[user](user.txt)","final":true],
                ["role":"assistant","text":"[progress](progress.txt)","final":false],
                ["role":"assistant","text":markdown,"final":true]
            ]
            return DeliveryPreview.candidates(body:["messages":body], project:project ?? root.path)
        }

        let previews = ["图片 稿.PNG","报告.pdf","demo.mov","配音.wav","提案.pptx","表格.xlsx","说明.md","a/b.docx"]
        for name in previews + ["user.txt","progress.txt","example.html","drawing.svg","app.js","demo.command"] {
            try write(name)
        }
        let mixed = items("""
        ![图](图片 稿.PNG)
        [别名](\(file("图片 稿.PNG").absoluteString))
        [报告](\(file("报告.pdf").path))
        [动图](<\(file("demo.mov").path)>)
        ![配音](\(file("配音.wav").absoluteString))
        [PPT](提案.pptx) [表格](表格.xlsx) [文件](./说明.md#L2) [文档](a/b.docx)
        [第九个](user.txt)
        """)
        precondition(mixed.map(\.name) == previews.map{ file($0).lastPathComponent }, "\(mixed.map(\.name))")
        precondition(mixed.allSatisfy{ $0.canPreview && $0.isCurrent })
        precondition(Set(mixed.map(\.id)).count == 8)
        precondition(mixed[0].kind == "图片" && mixed[1].kind == "PDF")
        if CommandLine.arguments.contains("--quick-look"), !quickLook(mixed[6]) {
            try fm.removeItem(at:home)
            exit(1)
        }
        precondition(Set(mixed[0].payload.keys) == ["id","name","kind","canPreview"])
        precondition(!String(describing:mixed[0].payload).contains(root.path))
        precondition(items("[图](图片%20稿.PNG)").first?.url == mixed.first?.url)
        let unsupported = items("[网页](example.html) [图](drawing.svg) [代码](app.js)")
        precondition(unsupported.count == 3 && unsupported.allSatisfy{ !$0.canPreview })
        precondition(items("无链接，只有 报告.pdf").isEmpty)
        precondition(items("`[x](user.txt)`\n\n```md\n[x](progress.txt)\n```").isEmpty)
        precondition(items("[x](user.txt)",project:"").isEmpty)
        precondition(items("[x](\(file("user.txt").path))",project:"/").isEmpty)
        precondition(DeliveryPreview.candidates(body:["messages":[["role":"user","text":"[x](user.txt)","final":true]]],project:root.path).isEmpty)

        for name in ["../outside.txt","../交付 样例-other/elsewhere.txt",".local","cache/.keys/note.md",
                     "credentials.json","a/api-key.txt","client_secret.json","auth.json","private.key","id_ed25519","cache.env"] {
            try write(name)
        }
        try fm.setAttributes([.posixPermissions:0o755],ofItemAtPath:file("demo.command").path)
        try fm.createSymbolicLink(at:file("escape.md"),withDestinationURL:file("../outside.txt"))
        try fm.createSymbolicLink(at:file("jump"),withDestinationURL:home)
        precondition(mkfifo(file("fifo.txt").path,0o600) == 0)
        for path in ["../outside.txt",file("../outside.txt").standardizedFileURL.path,
                     file("../交付 样例-other/elsewhere.txt").standardizedFileURL.path,
                     "%2e%2e/outside.txt","escape.md","jump/outside.txt","a","fifo.txt",".local",
                     "%2elocal","cache/.keys/note.md","credentials.json","a/api-key.txt","client_secret.json",
                     "auth.json","private.key","id_ed25519","cache.env","demo.command","missing.pdf",
                     "https://example.org/demo.mov","user.txt?token=1","//example.org/user.txt",
                     "file://user:pass@host\(file("user.txt").path)","file://host\(file("user.txt").path)",
                     "user.txt%00x"] {
            precondition(items("[x](\(path))").isEmpty, path)
        }
        try fm.moveItem(at:file("报告.pdf"),to:file("old.pdf"))
        try write("报告.pdf")
        precondition(!mixed[1].isCurrent)
        try fm.moveItem(at:file("a"),to:file("b"))
        try fm.createSymbolicLink(at:file("a"),withDestinationURL:file("b"))
        precondition(!mixed.last!.isCurrent)
        print("Delivery preview tests passed")
    }
}
