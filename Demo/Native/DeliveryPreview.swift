import AppKit
import QuickLookUI

/// Links from one explicitly opened delivery. Only the opaque id and display
/// fields cross the script bridge; neither action accepts a path from the page.
enum DeliveryPreview {
    struct Item {
        let id = UUID().uuidString
        let url: URL
        let kind: String
        let canPreview: Bool
        var name: String { url.lastPathComponent }
        var payload: [String:Any] {
            ["id":id, "name":name, "kind":kind, "canPreview":canPreview]
        }
        fileprivate let root: URL
        fileprivate let device: dev_t
        fileprivate let inode: ino_t

        // Recheck the original canonical root and the whole path at click time.
        var isCurrent: Bool {
            guard let current = checked(url, root:root) else { return false }
            return current.device == device && current.inode == inode
        }
    }

    private static func previewKind(_ ext: String) -> String? {
        switch ext {
        case "jpg","jpeg","png","heic","heif","webp","bmp","gif","tiff","tif","avif": return "图片"
        case "mp4","mov","m4v","mpg","mpeg": return "视频"
        case "mp3","wav","m4a","aiff","flac","aac","caf": return "音频"
        case "pdf": return "PDF"
        case "doc","docx","pages","rtf","odt": return "文档"
        case "xls","xlsx","numbers","csv","tsv","ods": return "表格"
        case "ppt","pptx","odp": return "演示"
        case "txt","md","markdown","json","srt","vtt": return "文本"
        default: return nil
        }
    }

    private static let sensitive = try! NSRegularExpression(
        pattern: #"(?i)(?:^|[._ -])(?:auth|oauth|api[ _-]?keys?|secrets?|passwords?|passwd|credentials?|tokens?|private[ _-]?key|id_(?:rsa|dsa|ecdsa|ed25519)|keychains?|env|cookies?|netrc|密钥|密码|凭据)(?:[._ -]|$)|\.(?:key|pem|p12|pfx|ppk|jks|kdbx|keychain-db|mobileprovision)$"#)

    private static func allowedName(_ name: String) -> Bool {
        guard !name.isEmpty, !name.hasPrefix("."), !name.contains(":"),
              !name.contains("\\"), name.rangeOfCharacter(from:.controlCharacters) == nil,
              !name.unicodeScalars.contains(where: { $0.properties.isBidiControl }) else { return false }
        return sensitive.firstMatch(in:name, range:NSRange(name.startIndex...,in:name)) == nil
    }

    private static func checked(_ url: URL, root: URL) -> Item? {
        let prefix = root.path + "/"
        guard root.path != "/", url.path.hasPrefix(prefix) else { return nil }
        let parts = url.path.dropFirst(prefix.count).split(separator:"/").map(String.init)
        guard !parts.isEmpty, parts.count <= 48, parts.allSatisfy(allowedName) else { return nil }

        // Inspect ancestors in order so that even an intermediate symlink
        // never grants access to its target, including a remote mount.
        var info = stat(), path = root
        guard lstat(path.path,&info) == 0, info.st_mode & S_IFMT == S_IFDIR,
              root.resolvingSymlinksInPath().path == root.path,
              (try? root.resourceValues(forKeys:[.volumeIsLocalKey]).volumeIsLocal) == true else { return nil }
        let device = info.st_dev
        for (i,part) in parts.enumerated() {
            let file = i == parts.count - 1
            path.appendPathComponent(part,isDirectory:!file)
            guard lstat(path.path,&info) == 0, info.st_dev == device,
                  info.st_mode & S_IFMT == (file ? S_IFREG : S_IFDIR),
                  info.st_flags & UInt32(UF_HIDDEN) == 0 else { return nil }
        }
        guard info.st_mode & 0o111 == 0, info.st_nlink == 1,
              let flags = try? path.resourceValues(forKeys:[.isAliasFileKey,.isHiddenKey,.isReadableKey]),
              flags.isAliasFile != true, flags.isHidden != true, flags.isReadable == true else { return nil }
        let kind = previewKind(path.pathExtension.lowercased())
        return Item(url:path, kind:kind ?? "文件", canPreview:kind != nil,
                    root:root, device:device, inode:info.st_ino)
    }

    static func candidates(body: [String:Any], project: String) -> [Item] {
        guard project.hasPrefix("/"), !project.hasPrefix("//"), !project.contains("\0"),
              let messages = body["messages"] as? [[String:Any]],
              let final = messages.last(where: { $0["role"] as? String == "assistant" && $0["final"] as? Bool == true }),
              let text = final["text"] as? String, text.utf8.count <= 512 * 1024,
              text.contains("[") else { return [] }
        // Some providers leave spaces unescaped in Markdown destinations.
        // Bracket those before parsing so code examples still stay inert.
        let markdown = text.replacingOccurrences(
            of: #"\]\((?=[^<>\[\]()\r\n]{0,2047} )([^<>\[\]()\r\n"']{1,2048})\)"#,
            with: "](<$1>)", options:.regularExpression)
        guard let parsed = try? AttributedString(markdown:markdown) else { return [] }
        let original = URL(fileURLWithPath:project,isDirectory:true).standardizedFileURL
        let root = original.resolvingSymlinksInPath()
        guard root.path != "/" else { return [] }
        var found = [Item](), seen = Set<ino_t>(), examined = 0
        for run in parsed.runs {
            guard let link = run.imageURL ?? run.link else { continue }
            examined += 1
            if examined > 64 || found.count == 8 { break }
            guard link.scheme == nil || link.absoluteString.lowercased().hasPrefix("file:///"),
                  link.host() == nil, link.user() == nil, link.password() == nil,
                  link.port == nil, link.query() == nil, link.absoluteString.utf8.count <= 4096,
                  var path = link.path().removingPercentEncoding,
                  !path.hasPrefix("//"), !path.hasSuffix("/"), !path.contains("\0") else { continue }
            if path.hasPrefix("/") {
                guard let prefix = [original.path + "/",root.path + "/"].first(where:path.hasPrefix) else { continue }
                path.removeFirst(prefix.count)
            }
            while path.hasPrefix("./") { path.removeFirst(2) }
            guard path.split(separator:"/").allSatisfy({ allowedName(String($0)) }) else { continue }
            let url = root.appendingPathComponent(path,isDirectory:false)
            guard let item = checked(url,root:root), seen.insert(item.inode).inserted else { continue }
            found.append(item)
        }
        return found
    }

    @MainActor @discardableResult
    static func show(_ item: Item, in window: NSWindow, reveal: Bool) -> Bool {
        guard item.isCurrent else { return false }
        if !reveal, item.canPreview, PreviewController.shared.present(item,in:window) { return true }
        dismiss()
        NSWorkspace.shared.activateFileViewerSelecting([item.url])
        return true
    }

    @MainActor static func dismiss() { PreviewController.shared.dismiss() }

    /// Quick Look finds its owner on the responder chain of the main window.
    @MainActor private final class PreviewController: NSResponder, @MainActor QLPreviewPanelDataSource {
        static let shared = PreviewController()
        private var item: Item?
        private weak var panel: QLPreviewPanel?

        func present(_ item: Item, in window: NSWindow) -> Bool {
            guard let view = window.contentView, let ql = QLPreviewPanel.shared() else { return false }
            if view.nextResponder !== self {
                nextResponder = view.nextResponder
                view.nextResponder = self
            }
            self.item = item
            ql.updateController()
            ql.makeKeyAndOrderFront(nil)
            guard panel === ql else { return false }
            ql.reloadData()
            ql.refreshCurrentPreviewItem()
            return true
        }

        func dismiss() {
            item = nil
            panel?.orderOut(nil)
        }

        override func acceptsPreviewPanelControl(_ panel: QLPreviewPanel!) -> Bool { item != nil }
        override func beginPreviewPanelControl(_ panel: QLPreviewPanel!) {
            self.panel = panel
            panel.dataSource = self
        }
        override func endPreviewPanelControl(_ panel: QLPreviewPanel!) {
            panel.dataSource = nil
            self.panel = nil
            item = nil
        }
        func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int { item == nil ? 0 : 1 }
        func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> QLPreviewItem! {
            guard index == 0, let item, item.isCurrent else { return nil }
            return item.url as NSURL
        }
    }
}
