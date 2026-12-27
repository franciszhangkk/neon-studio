import Foundation
import CryptoKit

/// Local desktop and CLI conversation databases. No daemon requests, prompts,
/// step payloads, generation transcripts or account files are needed.
final class AntigravityUsage {
    private let directories: [URL]
    private let fm = FileManager.default
    private enum Invalid: Error { case data }
    private static let maxTokens = 9_007_199_254_740_991 // Exact JS integers.

    init(home: URL = FileManager.default.homeDirectoryForCurrentUser) {
        let root = home.standardizedFileURL.resolvingSymlinksInPath().appendingPathComponent(".gemini")
        directories = ["antigravity", "antigravity-cli"].map { root.appendingPathComponent($0 + "/conversations") }
    }

    private struct Counter {
        let date: Date
        let tokens: Int
        let cached: Int
        let message: Data?
    }

    // Read only the supported protobuf wire types. Byte slices for unrecognized
    // fields (including tool arguments and response headers) are never decoded.
    private static func fields(_ data: Data, _ visit: (Int, UInt64?, Data?) throws -> Void) throws {
        var i = data.startIndex
        func number() throws -> UInt64 {
            var value: UInt64 = 0
            for shift in stride(from: 0, through: 63, by: 7) {
                guard i < data.endIndex else { throw Invalid.data }
                let b = data[i]
                i += 1
                guard shift < 63 || b < 2 else { throw Invalid.data }
                value |= UInt64(b & 127) << shift
                if b < 128 { return value }
            }
            throw Invalid.data
        }
        while i < data.endIndex {
            let tag = try number()
            guard tag >= 8, tag <= UInt32.max else { throw Invalid.data }
            let field = Int(tag >> 3)
            switch tag & 7 {
            case 0: try visit(field, number(), nil)
            case 1: i += 8
            case 2:
                let size = try number()
                guard size <= data.endIndex - i else { throw Invalid.data }
                let start = i
                i += Int(size)
                try visit(field, nil, data[start..<i])
            case 5: i += 4
            default: throw Invalid.data
            }
            guard i <= data.endIndex else { throw Invalid.data }
        }
    }

    // CortexStepMetadata.created_at and model_usage. ModelUsageStats separates
    // uncached input (2), output (3), cache write (4) and cache read (5).
    // Fields 9 and 10 break down output into thinking and response; never add them.
    private static func counter(_ metadata: Data) throws -> Counter? {
        var timestamp: Data?, usage: Data?
        try fields(metadata) { field, _, bytes in
            if field == 1 { timestamp = bytes }
            if field == 9 { usage = bytes }
        }
        guard let usage else { return nil }
        guard let timestamp else { throw Invalid.data }
        var seconds: UInt64 = 0, nanos: UInt64 = 0
        try fields(timestamp) { field, n, _ in
            if field == 1 { seconds = n ?? 0 }
            if field == 2 { nanos = n ?? 0 }
        }
        guard seconds > 0, seconds <= 253_402_300_799, nanos < 1_000_000_000 else { throw Invalid.data }
        var tokens = 0, cached = 0, counts = Set<Int>(), message: Data?
        try fields(usage) { field, n, bytes in
            if (2...5).contains(field) {
                guard let n, n <= maxTokens - tokens, counts.insert(field).inserted else { throw Invalid.data }
                tokens += Int(n)
                if field == 4 || field == 5 { cached += Int(n) }
            } else if field == 7, let bytes, !bytes.isEmpty {
                // Multiple step records can reference the same generation.
                message = Data(SHA256.hash(data: bytes))
            }
        }
        guard !counts.isEmpty else { return nil }
        let date = Date(timeIntervalSince1970: Double(seconds) + Double(nanos)/1e9)
        return Counter(date: date, tokens: tokens, cached: cached, message: message)
    }

    private struct Stamp: Equatable {
        let inode, size: UInt64
        let modified: Date
        init(_ path: String) throws {
            let a = try FileManager.default.attributesOfItem(atPath: path)
            guard a[.type] as? FileAttributeType == .typeRegular, let date = a[.modificationDate] as? Date,
                  let number = a[.systemFileNumber] as? NSNumber, let length = a[.size] as? NSNumber
                else { throw Invalid.data }
            inode = number.uint64Value
            size = length.uint64Value
            modified = date
        }
    }
    private struct FileUsage {
        let stamp: [Stamp]
        let counters: [Counter]
        let partial: Bool
    }
    private var cache = [URL:FileUsage]()

    private func read(_ url: URL) throws -> FileUsage {
        var stamp = [try Stamp(url.path)]
        guard !fm.fileExists(atPath: url.path+"-journal") else { throw Invalid.data }
        if fm.fileExists(atPath: url.path+"-wal") { stamp.append(try Stamp(url.path+"-wal")) }
        if let old = cache[url], old.stamp == stamp { return old }
        let db = try AntigravitySource.Store(url)
        var counters = [Counter](), partial = false, index = -1
        while true {
            let rows = try db.rows("""
                SELECT idx, CASE WHEN length(metadata)<=1048576 THEN metadata END AS meta
                FROM steps WHERE idx>? AND length(metadata)>0 ORDER BY idx LIMIT 64
                """, [String(index)])
            for row in rows {
                guard let i = row["idx"] as? Int, i > index else { throw Invalid.data }
                index = i
                guard let metadata = row["meta"] as? Data else { partial = true; continue }
                do {
                    if let counter = try Self.counter(metadata) { counters.append(counter) }
                } catch { partial = true }
            }
            if rows.count < 64 { break }
        }
        let result = FileUsage(stamp: stamp, counters: counters, partial: partial)
        cache[url] = result
        return result
    }

    func snapshot(since: Date, now: Date, calendar: Calendar) throws -> ProviderUsage {
        var result = ProviderUsage(), seen = Set<Data>(), files = Set<URL>(), partial = false
        for directory in directories where fm.fileExists(atPath: directory.path) {
            guard directory.resolvingSymlinksInPath().path == directory.path,
                  let names = try? fm.contentsOfDirectory(atPath: directory.path)
                else { partial = true; continue }
            for name in names.sorted() where name.hasSuffix(".db") {
                let url = directory.appendingPathComponent(name)
                let id = url.deletingPathExtension().lastPathComponent
                guard UUID(uuidString: id) != nil else { continue }
                files.insert(url)
                let file: FileUsage
                do { file = try read(url) } catch { partial = true; continue }
                partial = partial || file.partial
                for item in file.counters where item.date >= since && item.date <= now {
                    if let message = item.message, !seen.insert(message).inserted { continue }
                    let day = UsageDay.key(item.date, calendar: calendar)
                    guard (result.days[day] ?? 0) <= Self.maxTokens - item.tokens else { partial = true; continue }
                    result.days[day,default:0] += item.tokens
                    result.cached[day,default:0] += item.cached
                    result.threads[id,default:[:]][day,default:0] += item.tokens
                }
            }
        }
        cache = cache.filter { files.contains($0.key) }
        result.tokenNote = result.days.isEmpty ? "本机没有可用的用量记录" : "桌面与 CLI 的本地记录，含缓存读写和助手"
        if partial { result.tokenNote += "，部分记录无法读取" }
        result.balanceNote = "本地对话记录不含剩余额度"
        return result
    }
}
