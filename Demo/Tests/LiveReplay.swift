// Run from the project root. No prompt, output or raw rollout is written out.
// This is an integration test using actual historical events, not a live reward.
import Foundation
import SQLite3

@main
struct LiveReplay {
    private struct Problem: LocalizedError {
        let errorDescription: String?
        init(_ description: String) { errorDescription = description }
    }

    // Decode only the lifecycle keys. Identifiers are replaced before writing any files.
    private struct Record: Decodable {
        let timestamp, type: String
        let payload: Payload
        struct Payload: Decodable {
            let type, turn_id, root_turn_id: String
            let status: String?
        }
    }

    private struct Event {
        let thread, parent, turn, root, type, stamp: String
        let time: Date
        var start: Bool { type == "task_started" }
    }

    private static func history() throws -> [Event] {
        let home = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex")
        let prefix = home.appendingPathComponent("sessions").resolvingSymlinksInPath().path + "/"
        var db: OpaquePointer?
        defer { sqlite3_close(db) }
        let sql = """
            SELECT t.id, IFNULL(e.parent_thread_id,''), t.rollout_path
            FROM threads t LEFT JOIN thread_spawn_edges e ON t.id=e.child_thread_id
            WHERE t.cwd=? AND t.archived=0 AND
              ((t.thread_source='user' AND e.child_thread_id IS NULL) OR
               (t.thread_source='subagent' AND e.child_thread_id IS NOT NULL))
            """
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        guard sqlite3_open_v2(home.appendingPathComponent("state_5.sqlite").path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK,
              sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK,
              sqlite3_bind_text(stmt, 1, FileManager.default.currentDirectoryPath, -1,
                                unsafeBitCast(-1, to: sqlite3_destructor_type.self)) == SQLITE_OK
        else { throw Problem("不能只读打开本机 Codex 索引") }

        let decoder = JSONDecoder()
        let iso = ISO8601DateFormatter()
        iso.formatOptions.insert(.withFractionalSeconds)
        let marker = Data("\"event_msg\"".utf8)
        var events = [Event]()
        while true {
            let rc = sqlite3_step(stmt)
            if rc == SQLITE_DONE { break }
            guard rc == SQLITE_ROW else { throw Problem("不能完整读取本机 Codex 索引") }
            let id = String(cString: sqlite3_column_text(stmt, 0))
            let parent = String(cString: sqlite3_column_text(stmt, 1))
            let url = URL(fileURLWithPath: String(cString: sqlite3_column_text(stmt, 2))).resolvingSymlinksInPath()
            guard UUID(uuidString: id) != nil, url.path.hasPrefix(prefix), url.pathExtension == "jsonl",
                  let file = try? FileHandle(forReadingFrom: url) else { continue }
            defer { try? file.close() }
            var pending = Data()
            // Skip giant image/tool lines; accepted terminal records must be complete.
            let maxLine = 512 * 1024, lf = Data([10])
            var skip = false
            while let data = try file.read(upToCount: 256 * 1024), !data.isEmpty {
                var cursor = 0
                while let sep = data.range(of: lf, in: cursor..<data.count) {
                    defer { cursor = sep.upperBound; pending.removeAll(keepingCapacity: false); skip = false }
                    guard !skip, pending.count + sep.lowerBound - cursor <= maxLine else { continue }
                    pending.append(data[cursor..<sep.lowerBound])
                    guard pending.prefix(256).range(of: marker) != nil,
                          let event = try? decoder.decode(Record.self, from: pending),
                          event.type == "event_msg", let date = iso.date(from: event.timestamp) else { continue }
                    let p = event.payload
                    guard ["task_started", "task_complete", "turn_aborted", "task_failed"].contains(p.type),
                          UUID(uuidString: p.turn_id) != nil, UUID(uuidString: p.root_turn_id) != nil,
                          // A fork embeds events from its parent. Exclude inherited main turns.
                          parent.isEmpty == (p.turn_id == p.root_turn_id) else { continue }
                    let kind = p.type == "task_complete" && !["", "success", "completed", "succeeded"].contains(p.status ?? "")
                        ? "task_failed" : p.type
                    events.append(Event(thread: id, parent: parent, turn: p.turn_id, root: p.root_turn_id,
                                        type: kind, stamp: event.timestamp, time: date))
                }
                if pending.count + data.count - cursor > maxLine { skip = true }
                if !skip { pending.append(data[cursor...]) }
            }
        }

        // Select an entire turn with exactly two distinct direct assistants, both
        // started before either finished. Never manufacture a missing transition.
        let groups = Dictionary(grouping: events, by: \.root)
        for finish in events.filter({ $0.parent.isEmpty && $0.type == "task_complete" }).sorted(by: { $0.time > $1.time }) {
            let round = (groups[finish.turn] ?? []).sorted { $0.time < $1.time }
            guard round.count == 6, round.first?.thread == finish.thread, round.last?.thread == finish.thread,
                  round.map(\.type) == ["task_started", "task_started", "task_started", "task_complete", "task_complete", "task_complete"],
                  round[1...4].allSatisfy({ $0.parent == finish.thread }),
                  round[1].thread != round[2].thread,
                  round[1...2].allSatisfy({ start in round[3...4].contains { $0.thread == start.thread && $0.turn == start.turn } })
            else { continue }
            return round
        }
        throw Problem("未找到完整的一主两助手历史样本，未执行重放。请确认在项目根目录运行。")
    }

    private static func replay(_ events: [Event]) throws {
        let fm = FileManager.default
        let temp = fm.temporaryDirectory.appendingPathComponent("StudioReplay-" + UUID().uuidString)
        try fm.createDirectory(at: temp, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? fm.removeItem(at: temp) }
        let sessions = temp.appendingPathComponent("sessions")
        try fm.createDirectory(at: sessions, withIntermediateDirectories: false)
        let index = temp.appendingPathComponent("state_5.sqlite")
        let save = temp.appendingPathComponent("book.json")
        let project = "/Replay"
        var db: OpaquePointer?
        defer { sqlite3_close(db) }
        guard sqlite3_open(index.path, &db) == SQLITE_OK,
              sqlite3_exec(db, """
                 CREATE TABLE threads(id TEXT PRIMARY KEY, cwd TEXT, rollout_path TEXT,
                   thread_source TEXT, archived INTEGER, updated_at INTEGER);
                 CREATE TABLE thread_spawn_edges(child_thread_id TEXT PRIMARY KEY, parent_thread_id TEXT, status TEXT);
                 """, nil, nil, nil) == SQLITE_OK
        else { throw Problem("无法创建临时索引") }
        func insert(_ statement: String, _ values: [String]) throws {
            var compiled: OpaquePointer?
            defer { sqlite3_finalize(compiled) }
            guard sqlite3_prepare_v2(db, statement, -1, &compiled, nil) == SQLITE_OK else { throw Problem("临时索引错误") }
            for (i, s) in values.enumerated() {
                guard sqlite3_bind_text(compiled, Int32(i + 1), s, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self)) == SQLITE_OK
                else { throw Problem("临时索引参数错误") }
            }
            guard sqlite3_step(compiled) == SQLITE_DONE else { throw Problem("无法添加临时索引") }
        }

        var mask = [String: String]()
        func pseudonym(_ raw: String) -> String {
            if let id = mask[raw] { return id }
            let id = UUID().uuidString
            mask[raw] = id
            return id
        }
        let root = pseudonym(events[0].thread)
        let turn = pseudonym(events[0].turn)
        let clock = DateFormatter()
        clock.dateFormat = "yyyy-MM-dd HH:mm:ss"
        let reader = CodexReader(project: project, home: temp)
        var book = StudioBook()
        let empty = try reader.snapshot()
        guard empty.isEmpty else { throw Problem("初始工作室非空") }
        for (n, event) in events.enumerated() {
            let id = pseudonym(event.thread)
            let path = sessions.appendingPathComponent(id + ".jsonl")
            if event.start {
                try Data().write(to: path)
                try insert("INSERT INTO threads VALUES(?,?,?,?,0,?)",
                           [id, project, path.path, event.parent.isEmpty ? "user" : "subagent", String(Int(event.time.timeIntervalSince1970))])
                if !event.parent.isEmpty {
                    try insert("INSERT INTO thread_spawn_edges VALUES(?,?,'open')", [id, pseudonym(event.parent)])
                }
            }
            let payload = ["type": event.type, "turn_id": pseudonym(event.turn), "root_turn_id": pseudonym(event.root)]
            let line: [String: Any] = ["type": "event_msg", "timestamp": event.stamp, "payload": payload]
            var data = try JSONSerialization.data(withJSONObject: line)
            data.append(10)
            let file = try FileHandle(forWritingTo: path)
            try file.seekToEnd()
            try file.write(contentsOf: data)
            try file.close()
            let rows = try reader.snapshot()
            book.observe(rows)
            let done = rows.filter { $0["state"] as? String == "done" }.count
            let expected = min(3, n + 1)
            guard rows.count == expected, done == max(0, n - 2),
                  rows.filter({ $0["state"] as? String == "working" }).count == expected - done,
                  rows.first?["id"] as? String == root, rows.first?["turn"] as? String == turn,
                  rows.dropFirst().allSatisfy({ $0["parent"] as? String == root }),
                  rows.contains(where: { $0["id"] as? String == id && $0["state"] as? String == (event.start ? "working" : "done") }),
                  book.credits == (n == 5 ? 10 : 0), book.unread == (n == 5 ? 1 : 0)
            else { throw Problem("第 \(n + 1) 个事件结算不符") }
            let role = event.parent.isEmpty ? "主员工" : "助手"
            print(clock.string(from: event.time), role + (event.start ? "入场" : "完成"),
                  "工作 \(expected - done) / 完成 \(done) / 未读 \(book.unread) / 积分 \(book.credits)")
        }
        guard let parcel = book.parcels.first, parcel.id == root, parcel.turn == turn, parcel.assistants == 2,
              book.parcels.count == 1, !book.observe(try reader.snapshot()),
              book.sign(parcel.key), !book.sign(parcel.key), book.purchase(), !book.purchase()
        else { throw Problem("收件、签收或购灯去重失败") }
        try book.save(save)
        let cold = try CodexReader(project: project, home: temp).snapshot()
        var restored = try StudioBook.load(save)
        guard !restored.observe(cold), restored.credits == 0, restored.lamp, restored.unread == 0, restored.parcels.count == 1
        else { throw Problem("恢复存档、重复结算检查失败") }
        print("PASS · 历史事件重放，验证单次交付、签收、购灯及冷启动恢复。未使用真实游戏存档。")
    }

    static func main() {
        do { try replay(history()) }
        catch let failure as Problem { print(failure.localizedDescription); exit(1) }
        catch { print("测试读取或写入失败"); exit(1) }
    }
}
