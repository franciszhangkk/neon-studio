import Foundation
import SQLite3

@main struct AntigravityUsageTests {
    private static func number(_ n: UInt64) -> Data {
        var n = n, out = Data()
        while n >= 128 { out.append(UInt8(n & 127) | 128); n >>= 7 }
        out.append(UInt8(n))
        return out
    }
    private static func integer(_ tag: UInt64, _ value: UInt64) -> Data { number(tag << 3) + number(value) }
    private static func bytes(_ tag: UInt64, _ value: Data) -> Data {
        number(tag << 3 | 2) + number(UInt64(value.count)) + value
    }
    private static func record(_ date: Date, _ message: String, _ counts: Data) -> Data {
        let timestamp = bytes(1, integer(1, UInt64(date.timeIntervalSince1970)))
        let usage = counts + bytes(7, Data(message.utf8)) + bytes(8, Data("ignored header".utf8))
        return timestamp + bytes(4, Data("ignored tool".utf8)) + bytes(9, usage) + integer(35, 1)
    }
    private static func live() throws {
        let source = AntigravityUsage(), calendar = Calendar.current, now = Date()
        let since = calendar.date(byAdding:.day, value:-6, to:calendar.startOfDay(for:now))!
        for _ in 0..<2 {
            let start = Date()
            let r = try source.snapshot(since: since, now: now, calendar: calendar)
            precondition(r.threads.values.flatMap { $0.values }.reduce(0,+) == r.days.values.reduce(0,+))
            precondition(r.days.allSatisfy { (0...$0.value).contains(r.cached[$0.key] ?? -1) })
            print("Antigravity usage: days", r.days.count, "threads", r.threads.count,
                  "tokens", r.days.values.reduce(0,+), "cached", r.cached.values.reduce(0,+),
                  "ms", Int(-start.timeIntervalSinceNow*1000), r.tokenNote)
        }
    }
    static func main() throws {
        if CommandLine.arguments.contains("--live") { try live(); return }
        let fm = FileManager.default, home = URL(fileURLWithPath:"/private/tmp").appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at:home) }
        let desktop = home.appendingPathComponent(".gemini/antigravity/conversations")
        let cli = home.appendingPathComponent(".gemini/antigravity-cli/conversations")
        for dir in [desktop,cli] { try fm.createDirectory(at:dir,withIntermediateDirectories:true) }
        let id = UUID().uuidString, child = UUID().uuidString
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = TimeZone(identifier:"Asia/Shanghai")!
        let today = calendar.date(from:DateComponents(year:2026,month:12,day:17))!
        let now = today.addingTimeInterval(120), since = today.addingTimeInterval(-6*86400)
        let source = AntigravityUsage(home:home)
        func snapshot() throws -> ProviderUsage { try source.snapshot(since:since,now:now,calendar:calendar) }
        let empty = try snapshot()
        precondition(empty.days.isEmpty && empty.cached.isEmpty && empty.quotas.isEmpty)
        func run(_ db:OpaquePointer?,_ sql:String) { precondition(sqlite3_exec(db,sql,nil,nil,nil)==SQLITE_OK) }
        func insert(_ db:OpaquePointer?,_ data:Data) {
            let hex = data.map { String(format:"%02x", $0) }.joined()
            run(db, "INSERT INTO steps(metadata) VALUES(x'\(hex)')")
        }
        func create(_ dir:URL, _ name:String) -> OpaquePointer? {
            var db: OpaquePointer?
            precondition(sqlite3_open(dir.appendingPathComponent(name+".db").path,&db)==SQLITE_OK)
            run(db,"PRAGMA journal_mode=WAL; CREATE TABLE steps(idx INTEGER PRIMARY KEY, metadata BLOB)")
            return db
        }
        let db = create(desktop,id), cliDB = create(cli,child)
        defer { sqlite3_close(db); sqlite3_close(cliDB) }
        // Verify 64-row pagination, distinct zero vs absent, and day boundaries.
        for _ in 0..<64 { insert(db,integer(32,5)) }
        let costs = integer(2,8)+integer(3,4)+integer(4,100)+integer(5,800)
        let breakdown = integer(9,3)+integer(10,1)
        let one = record(today,"same",costs+breakdown)
        insert(db,one)
        insert(db,one)
        insert(cliDB,one)
        insert(cliDB,record(today.addingTimeInterval(-1),"cli",integer(3,125)))
        insert(db,record(since,"zero",integer(2,0)))
        insert(db,record(since.addingTimeInterval(-1),"old",costs))
        insert(db,record(now.addingTimeInterval(1),"future",costs))
        insert(db,record(today,"uncounted",breakdown))
        let first = try snapshot()
        precondition(first.days == ["2026-12-11":0, "2026-12-16":125, "2026-12-17":912],
                     "Unexpected totals \(first.days): \(first.tokenNote)")
        precondition(first.threads[id]?["2026-12-17"] == 912 && first.threads[child]?["2026-12-16"] == 125)
        precondition(first.cached == ["2026-12-11":0, "2026-12-16":0, "2026-12-17":900])
        precondition(!first.tokenNote.contains("无法"))
        insert(db,record(today,"changed",integer(3,2)+integer(5,3)))
        let updated = try snapshot()
        precondition(updated.days["2026-12-17"] == 917 && updated.cached["2026-12-17"] == 903)
        calendar.timeZone = TimeZone(secondsFromGMT:0)!
        let utc = try snapshot()
        precondition(utc.days["2026-12-16"] == 1042 && utc.days["2026-12-17"] == nil)
        precondition(utc.cached["2026-12-16"] == 903 && utc.cached["2026-12-17"] == nil)
        insert(db,Data([0x4a,0xff]))
        insert(db,record(today,"overflow",integer(2,UInt64.max)))
        insert(db,record(today,"repeated",integer(2,7)+integer(2,8)))
        let damaged = try snapshot()
        precondition(damaged.days == utc.days && damaged.cached == utc.cached && damaged.tokenNote.contains("无法"))
        let outside = create(home, "outside")
        insert(outside,record(today,"outside",costs))
        sqlite3_close(outside)
        try fm.createSymbolicLink(at:cli.appendingPathComponent(UUID().uuidString+".db"),
                                  withDestinationURL:home.appendingPathComponent("outside.db"))
        let linked = try snapshot()
        precondition(linked.days == utc.days && linked.cached == utc.cached)
        print("PASS Antigravity usage: inputs, output, cache, dedup, CLI, timezone, WAL updates, malformed data and symlinks")
    }
}
