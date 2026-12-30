import Foundation
import SQLite3

/// Read-only adapter for this machine's Codex 5 schema. Use from one serial queue.
/// Keep the index query narrow: the threads table also contains prompts and titles.
final class CodexReader {
    private let project: String
    private let allProjects:Bool
    private let home: URL
    private let now: () -> Double
    private var cursors: [String: Cursor] = [:]
    private let decoder = JSONDecoder()
    private let fractional: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions.insert(.withFractionalSeconds)
        return f
    }()
    private let whole = ISO8601DateFormatter()

    init(project: String, home: URL? = nil, allProjects:Bool=false,
         now: @escaping () -> Double = { Date().timeIntervalSince1970 }) {
        self.now = now
        self.allProjects = allProjects
        self.project = URL(fileURLWithPath: project).standardizedFileURL.path
        self.home = (home ?? FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".codex")).resolvingSymlinksInPath()
    }

    private struct Source {
        let id, parent, path, folder: String
        let updated: Double
    }

    private enum Failure: LocalizedError {
        case index, reading
        var errorDescription: String? {
            switch self {
            case .index: return "暂时无法读取 Codex 本地索引"
            case .reading: return "暂时无法读取项目的 Codex 记录"
            }
        }
    }

    private func sources() throws -> [Source] {
        var db: OpaquePointer?
        defer { sqlite3_close(db) }
        guard let index=CodexIndex(home:home),index.open(&db) else { throw Failure.index }
        sqlite3_busy_timeout(db, 250)
        let sql = """
            SELECT t.id, IFNULL(e.parent_thread_id,''), t.rollout_path, t.updated_at, t.cwd
            FROM threads AS t
            LEFT JOIN thread_spawn_edges AS e ON e.child_thread_id=t.id
            WHERE \(allProjects ? "t.updated_at>=?" : "t.cwd=?") AND t.archived=0 AND
             ((t.thread_source='user' AND e.child_thread_id IS NULL)
              OR (t.thread_source='subagent' AND e.child_thread_id IS NOT NULL))
            ORDER BY t.updated_at DESC, t.id
            """
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK,
              (allProjects ? sqlite3_bind_int64(stmt,1,Int64(Date().timeIntervalSince1970 - 86400)) : sqlite3_bind_text(stmt, 1, project, -1, unsafeBitCast(-1, to: sqlite3_destructor_type.self))) == SQLITE_OK
            else { throw Failure.index }
        var rows: [Source] = []
        func column(_ index: Int32) -> String {
            guard let p = sqlite3_column_text(stmt, index) else { return "" }
            return String(cString: p)
        }
        while true {
            switch sqlite3_step(stmt) {
            case SQLITE_ROW:
                let id = column(0)
                guard UUID(uuidString: id) != nil else { continue }
                rows.append(Source(id: id, parent: column(1), path: column(2), folder: column(4), updated: sqlite3_column_double(stmt, 3)))
            case SQLITE_DONE:
                guard index.consistent else {throw Failure.index}
                return rows
            default: throw Failure.index
            }
        }
    }

    // Classify locally during decoding. No command, tool arguments, paths,
    // model text or tool output become part of the event, cursor or web feed.
    private struct Envelope: Decodable {
        var type, timestamp: String
        var payload: Payload
        struct Payload: Decodable {
            var type: String
            var turn_id, root_turn_id, thread_id, status: String?
            var item: Item?
        }
        struct Item: Decodable {
            let type: String
            let kind: String?
            let hasQuestions: Bool
            let questionID: String?
            let completedCall: String?

            let activity: String?
            private enum CodingKeys: CodingKey {
                case type, kind, questions, id, delivery, status, command, parsed_cmd, exit_code, server, tool, action
            }
            private struct Operation:Decodable { let type:String }
            private static func classify(_ type:String,_ fields:KeyedDecodingContainer<CodingKeys>)->String? {
                guard ["CommandExecution","McpToolCall","Extension","FileChange","ImageView"].contains(type) else {return nil}
                let status=try? fields.decode(String.self,forKey:.status)
                if ["declined","cancelled","canceled","interrupted","aborted","denied"].contains(status) {return "操作已中断"}
                let failed = status=="failed" || status=="error"
                if type=="CommandExecution" {
                    let parsed=try? fields.decode([Operation].self,forKey:.parsed_cmd)
                    let args=(try? fields.decode([String].self,forKey:.command)) ?? []
                    let nonzero=(try? fields.decode(Int.self,forKey:.exit_code)) ?? 0
                    return CommandActivity.describe(args,parsed:parsed?.first?.type,failed:failed || nonzero != 0)
                }
                if failed {return "操作未成功"}
                if type=="Extension" {
                    switch (try? fields.decode(Operation.self,forKey:.action))?.type {
                    case "search":return "搜索了网页"
                    case "openPage","open_page":return "查看了网页"
                    case "findInPage","find_in_page":return "在网页中查找"
                    default:return nil
                    }
                }
                if type=="McpToolCall",
                   let server=try? fields.decode(String.self,forKey:.server),
                   let tool=try? fields.decode(String.self,forKey:.tool) {
                    switch (server,tool) {
                    case ("neon_studio","discussion_status"):return "查看了同事状态"
                    case ("neon_studio","ask_colleague"):return "向同事请教"
                    case ("neon_studio","end_discussion"):return "结束了讨论"
                    case ("neon_studio","wait_for_studio_answer"):return "查看了答复"
                    case ("cua_repl","js"):return "操作了应用界面"
                    case ("node_repl","js"):return "执行了脚本"
                    case ("filesystem","read_file"),("filesystem","read_text_file"):return "读取了文件"
                    case ("filesystem","list_directory"):return "查看了目录"
                    case ("filesystem","search_files"):return "搜索了文件"
                    case ("filesystem","edit_file"),("filesystem","write_file"):return "处理了文件修改"
                    default:return nil
                    }
                }
                return nil
            }
            init(from decoder: Decoder) throws {
                let fields = try decoder.container(keyedBy: CodingKeys.self)
                type = try fields.decode(String.self, forKey: .type)
                activity = Self.classify(type,fields)
                kind = try fields.decodeIfPresent(String.self, forKey: .kind)
                completedCall = type == "McpToolCall" ? try? fields.decode(String.self, forKey: .id) : nil
                // An asynchronous notification can also be a final_answer.
                // Only check for a nonempty question list, never decode its text.
                hasQuestions = fields.contains(.questions) &&
                    (try? fields.nestedUnkeyedContainer(forKey: .questions).isAtEnd) == false
                if type == "AgentMessage", hasQuestions,
                   (try? fields.decode(String.self, forKey: .delivery)) == "async",
                   let id = try? fields.decode(String.self, forKey: .id), (1...256).contains(id.utf8.count) {
                    questionID = id
                } else { questionID = nil }
            }
        }
    }

    // Desktop can ask for native app access without emitting an approval
    // event in the rollout. Recognize only a standalone getApp call. Never
    // execute JS, resolve a path from the call, or retain arguments/results.
    private struct AccessRecord: Decodable {
        let type, timestamp: String
        let payload: Call
        struct Call: Decodable {
            let type, call_id: String
            let thread_id, turn_id, namespace, name, arguments: String?
        }
        private struct Arguments: Decodable { let code: String }
        private static let openApp = #"^\s*(?:(?:(?:var|let|const)\s+)?[a-zA-Z_$][\w$]*\s*=\s*)?await\s+cua\.getApp\(\s*(?:"[^"\r\n]+"|'[^'\r\n]+')\s*\)\s*;?\s*$"#
        var event: Event? {
            let p = payload
            guard type == "response_item", (1...160).contains(p.call_id.utf8.count) else { return nil }
            if p.type == "function_call_output" { return .access(p.call_id, p.turn_id, false) }
            guard p.type == "function_call", p.namespace == "mcp__cua_repl", p.name == "js",
                  let raw = p.arguments, raw.utf8.count <= 8192,
                  let args = try? JSONDecoder().decode(Arguments.self, from:Data(raw.utf8)),
                  args.code.range(of:Self.openApp, options:.regularExpression) != nil else { return nil }
            // The model's function_call can already say "completed" before
            // the tool runs. Only the matching result finishes the request.
            return .access(p.call_id, p.turn_id, true)
        }
    }

    private enum Event {
        case lifecycle(Envelope.Payload)
        case access(String, String?, Bool)
    }

    private struct Turn {
        enum Request: String {
            case approval, input
            var label: String { self == .approval ? "等待授权" : "等待你的回答" }
        }
        var id = "", root = "", state = "unknown", step = "状态待确认"
        var start = 0.0, at = 0.0
        var userAt = 0.0
        var blocking: Request?
        var questionAt: Double?
        var questionID: String?
        var appAccess = [String:Double]()
        var log: [[String: Any]] = []

        func row(_ id: String, parent: String, now: Double) -> [String: Any] {
            var result:[String:Any]=["id": id, "parent": parent, "turn": self.id, "state": state, "step": step,
             "start": start, "at": at, "log": log]
            // Tools and assistants keep working while a desktop question is open.
            // Keep its original timestamp and let approvals and terminal states win.
            // Ordinary app lookups complete within a few seconds. Only an
            // unresolved access request merits a heads-up. Recheck even if
            // there are no new bytes, and expire abandoned sessions.
            let access = appAccess.values.filter { (8...7200).contains(now - $0) }.min()
            if state == "working", blocking == nil, let access {
                result["state"] = "waiting"
                result["waitingKind"] = "approval"
                result["step"] = "请检查应用访问授权"
                result["at"] = access
                return result
            }
            let pending = blocking ?? questionAt.map { _ in Request.input }
            if state == "working", let pending {
                result["state"] = "waiting"
                result["waitingKind"] = pending.rawValue
                result["step"] = pending.label
                if blocking == nil {
                    result["at"] = questionAt
                    if parent.isEmpty { result["questionID"] = questionID }
                }
            }
            return result
        }

        mutating func apply(_ event: Event, time: Double) {
            let e: Envelope.Payload
            switch event {
            case .access(let call, let turn, let opened):
                // response_item normally has no turn_id. It belongs to the
                // latest task_started in this thread's ordered stream.
                guard state == "working", time >= start, turn == nil || turn == id else { return }
                if opened { appAccess[call] = time }
                else { appAccess.removeValue(forKey:call) }
                return
            case .lifecycle(let payload): e = payload
            }
            // A legacy desktop user_message may omit the turn. The reader
            // admits this only for the main thread's ordered event stream.
            let key = e.turn_id ?? (e.type == "user_message" ? id : "")
            guard !key.isEmpty else { return }
            if e.type == "task_started" {
                guard key != id, time >= at else { return }
                self = Turn(id: key, root: e.root_turn_id ?? "", start: time)
                record("working", "开始处理任务", time)
                return
            }
            guard key == id, time >= at, state == "working" else { return }
            if e.type=="user_message" || (e.type=="item_completed" && e.item?.type=="UserMessage") {
                userAt = time
                guard questionAt != nil || blocking == .input else { return }
                questionAt = nil
                questionID = nil
                guard blocking != .approval else { return }
                record("working", "已收到你的回答", time)
                return
            }
            switch e.type {
            case "task_complete":
                // Current rollouts omit status on a successful task_complete.
                // Don't pay out an unfamiliar or explicitly failed completion.
                switch e.status {
                case nil, "completed", "success", "succeeded": record("done", "本轮已完成", time)
                case "failed", "error": record("failed", "本轮失败", time)
                case "aborted", "interrupted", "cancelled", "canceled": record("aborted", "任务已中断", time)
                default: record("unknown", "状态待确认", time)
                }
            case "turn_aborted": record("aborted", "任务已中断", time)
            case "task_failed", "turn_failed": record("failed", "本轮失败", time)
            // Internal guardian reviews do not imply user interaction.
            case "exec_approval_request", "apply_patch_approval_request", "request_permissions":
                block(.approval, time)
            case "request_user_input":
                // A newer input request supersedes the previous async card.
                questionAt = nil
                questionID = nil
                block(.input, time)
            case "item_completed":
                guard let item = e.item else { return }
                if let call = item.completedCall { appAccess.removeValue(forKey:call) }
                let step: String
                switch item.type {
                case "AgentMessage" where item.hasQuestions:
                    questionAt = time
                    questionID = item.questionID
                    guard blocking != .approval else { return }
                    step = Request.input.label
                case "AgentMessage": step = "更新了任务进展"
                case "Reasoning": step = "分析任务"
                case "CommandExecution": step = "执行了本地命令"
                case "FileChange": step = "处理了文件修改"
                case "Extension", "McpToolCall": step = "调用了工具"
                case "ImageView": step = "查看了图片"
                case "ContextCompaction": step = "整理了上下文"
                case "SubAgentActivity":
                    switch item.kind {
                    case "started": step = "分派了助手"
                    case "completed": step = "收到了助手的回报"
                    case "interrupted": step = "助手任务中断"
                    default: step = "协调助手"
                    }
                default: return
                }
                record("working", item.activity ?? step, time)
            default: break
            }
        }

        private mutating func block(_ request: Request, _ time: Double) {
            record("working", request.label, time)
            blocking = request
        }

        private mutating func record(_ state: String, _ description: String, _ time: Double) {
            // A normal progress event resumes a blocking call, but doesn't
            // answer a question delivered independently of that call.
            blocking = nil
            if description == step, !log.isEmpty { log.removeLast() }
            step = description
            self.state = state
            at = time
            log.append(["at": time, "step": description])
            if log.count > 5 { log.removeFirst() }
        }
    }

    private struct Cursor {
        let path: String, inode: UInt64
        var offset = 0, size = 0
        var modified = Date.distantPast
        var turn = Turn()
    }

    /// Seek backwards to the latest task_started on first read. Between polls,
    /// examine only appended, newline-terminated bytes. A truncated/replaced file
    /// rebuilds its cursor. Long base64 tool outputs are discarded in chunks.
    private func read(_ source: Source) throws -> Turn {
        let url = URL(fileURLWithPath: source.path).resolvingSymlinksInPath()
        guard url.path.hasPrefix(home.appendingPathComponent("sessions").path + "/"),
              url.pathExtension == "jsonl" else { throw Failure.reading }
        let attrs = try FileManager.default.attributesOfItem(atPath: url.path)
        guard let inode = attrs[.systemFileNumber] as? NSNumber, let modified = attrs[.modificationDate] as? Date,
              let length = attrs[.size] as? NSNumber, attrs[.type] as? FileAttributeType == .typeRegular
            else { throw Failure.reading }
        let size = length.intValue
        var cursor = Cursor(path: url.path, inode: inode.uint64Value)
        if let old = cursors[source.id], old.path == url.path, old.inode == cursor.inode {
            if size == old.size && modified == old.modified { return old.turn }
            if size > old.size { cursor = old }
        }

        let file = try FileHandle(forReadingFrom: url)
        defer { try? file.close() }
        var events: [(Event, Double)] = []
        let lf = Data([10]), marker = Data("\"event_msg\"".utf8)
        let response = Data("\"response_item\"".utf8)
        let computer = Data("\"mcp__cua_repl\"".utf8)
        let output = Data("\"function_call_output\"".utf8)
        var end = size, tail = Data(), hasBoundary = false, overLimit = false
        let maxLine = 4 * 1024 * 1024
        let base = cursor.offset

        func inspect(_ part: Data) -> Bool {
            defer { tail.removeAll(keepingCapacity: false); overLimit = false }
            guard !overLimit, part.count + tail.count <= maxLine else { return false }
            var line = part
            if !tail.isEmpty { line.append(tail) }
            if line.prefix(256).range(of:response) != nil || line.suffix(256).range(of:response) != nil,
               line.prefix(512).range(of:output) != nil || line.suffix(512).range(of:output) != nil ||
               (line.count <= 16384 && line.range(of:computer) != nil) {
                if let record = try? decoder.decode(AccessRecord.self, from:line),
                   record.payload.thread_id == nil || record.payload.thread_id == source.id,
                   let event = record.event,
                   let date = fractional.date(from:record.timestamp) ?? whole.date(from:record.timestamp) {
                    events.append((event,date.timeIntervalSince1970))
                }
                return false
            }
            guard line.prefix(256).range(of: marker) != nil || line.suffix(256).range(of: marker) != nil,
                  let event = try? decoder.decode(Envelope.self, from: line), event.type == "event_msg",
                  event.payload.thread_id == nil || event.payload.thread_id == source.id,
                  event.payload.turn_id != nil || (source.parent.isEmpty && event.payload.type=="user_message"),
                  let date = fractional.date(from: event.timestamp) ?? whole.date(from: event.timestamp)
                else { return false }
            events.append((.lifecycle(event.payload), date.timeIntervalSince1970))
            return event.payload.type == "task_started"
        }

        scan: while end > base {
            let begin = max(base, end - 256 * 1024)
            try file.seek(toOffset: UInt64(begin))
            let count = end - begin
            guard let data = try file.read(upToCount: count), data.count == count else { throw Failure.reading }
            var upper = count
            while let sep = data.range(of: lf, options: .backwards, in: 0..<upper) {
                if hasBoundary {
                    if inspect(data[sep.upperBound..<upper]) { break scan }
                } else {
                    cursor.offset = begin + sep.upperBound
                    hasBoundary = true
                }
                upper = sep.lowerBound
            }
            if hasBoundary {
                if upper + tail.count > maxLine { overLimit = true; tail.removeAll() }
                if !overLimit { tail = data.prefix(upper) + tail }
                if begin == base { _ = inspect(Data()) }
            }
            end = begin
        }

        for (event, time) in events.reversed() { cursor.turn.apply(event, time: time) }
        cursor.modified = modified
        cursor.size = size
        cursors[source.id] = cursor
        return cursor.turn
    }

    // A steering message can replace the task without starting another turn.
    // This stamp stays in the local reader and never contains the message.
    func requestStamp(_ id:String) -> Double { cursors[id]?.turn.userAt ?? 0 }

    func snapshot() throws -> [[String: Any]] {
        let rows = try sources()
        let clock = now()
        let ids = Set(rows.map(\.id))
        cursors = cursors.filter { ids.contains($0.key) }
        let parents = Dictionary(uniqueKeysWithValues: rows.map { ($0.id, $0.parent) })
        var roots: [String: Turn] = [:]
        var output: [[String: Any]] = []
        var missing = 0
        for main in rows where main.parent.isEmpty {
            let turn: Turn
            do { turn = try read(main) }
            catch { missing += 1; turn = Turn() }
            roots[main.id] = turn
            var record=turn.row(main.id, parent: "", now:clock)
            if allProjects { record["project"] = main.folder }
            output.append(record)
        }
        if !roots.isEmpty && missing == roots.count { throw Failure.reading }
        for child in rows where !child.parent.isEmpty {
            var root = child.parent
            var seen = Set<String>()
            while let next = parents[root], !next.isEmpty, seen.insert(root).inserted { root = next }
            guard let main = roots[root], !main.id.isEmpty, child.updated + 1 >= main.start,
                  let turn = try? read(child), !turn.id.isEmpty, turn.id != main.id,
                  turn.root == main.id else { continue }
            var record=turn.row(child.id, parent: root, now:clock)
            if allProjects { record["project"] = rows.first(where: { $0.id==root })?.folder ?? child.folder }
            output.append(record)
        }
        return output
    }
}

// Classification only, never a shell interpreter. Prefer the structured
// operation. For opaque commands, inspect the executable and its first
// arguments, never search arbitrary text for words such as "test" or "git".
private enum CommandActivity {
    static func describe(_ argv:[String],parsed:String?,failed:Bool)->String? {
        let words=prefix(argv)
        let verb=words.first.map(basename) ?? ""
        let arg=words.dropFirst().first ?? ""
        if failed {
            // Non-zero status is not necessarily a failed task (e.g. grep).
            if parsed=="search" || ["grep","rg","ag","ack"].contains(verb) {return "搜索了文件"}
            return "命令返回异常"
        }
        switch parsed {
        case "list_files","listFiles":return "查看了目录"
        case "search":return "搜索了文件"
        case "read":return reading(words)
        default:break
        }
        switch verb {
        case "ls","tree","pwd","du":return "查看了目录"
        case "stat","wc","file":return "查看了文件信息"
        case "cat","head","tail","less","more","bat":return reading(words)
        case "sed" where !words.contains(where:{$0.hasPrefix("-i")}):return reading(words)
        case "find","fd","grep","rg","ag","ack","mdfind":return "搜索了文件"
        case "git":
            var rest=words.dropFirst()
            if rest.first=="-C" {rest=rest.dropFirst(2)}
            switch rest.first {
            case "diff","show":return "比对了代码改动"
            case "status":return "查看了版本状态"
            case "log","blame":return "查看了提交记录"
            case "branch" where rest.count==1 || ["-a","-r","--all","--list","--show-current"].contains(rest.dropFirst().first):return "查看了分支"
            default:return nil
            }
        case "swiftc":
            if words.contains("-typecheck") {return "检查了代码类型"}
            return arg.hasPrefix("-version") || arg=="--version" ? "检查了开发环境":"编译了代码"
        case "swift" where arg=="test":return "运行了测试"
        case "swift" where arg=="build":return "构建了项目"
        case "swift" where arg=="-e" || arg.hasSuffix(".swift"):return "执行了脚本"
        case "xcodebuild":
            if words.contains("test") {return "运行了测试"}
            if words.contains("build") || words.contains("archive") {return "构建了项目"}
            return nil
        case "npm","pnpm","yarn","bun","cargo","go","make":
            let task=arg=="run" ? words.dropFirst(2).first:arg
            switch task {
            case "test","test:unit","test:e2e":return "运行了测试"
            case "build","compile":return "构建了项目"
            case "lint","typecheck","check":return "检查了代码"
            case "ci","install","add":
                guard arg != "run",["npm","pnpm","yarn","bun","cargo"].contains(verb) else {return nil}
                return "处理了项目依赖"
            default:return nil
            }
        case "pytest","pytest-3","jest","vitest","test.command":return "运行了测试"
        case "build.command":return "构建了项目"
        case "node","python","python3":
            if arg=="--check" || (arg=="-m" && words.dropFirst(2).first=="py_compile") {return "检查了代码"}
            if arg=="--test" || (arg=="-m" && ["pytest","unittest"].contains(words.dropFirst(2).first)) {return "运行了测试"}
            let script=basename(arg).lowercased()
            if script.hasSuffix("tests.js") || script.hasSuffix(".test.js") || script.hasSuffix(".spec.js") ||
               (script.hasPrefix("test_") && script.hasSuffix(".py")) || script.hasSuffix("_test.py") {return "运行了测试"}
            if arg=="--version" || arg=="-V" {return "检查了开发环境"}
            return "执行了脚本"
        case "tsc","eslint","ruff","swiftlint":return "检查了代码"
        case "codesign" where words.contains("--verify"):return "核验了应用签名"
        case "sips","identify":return "检查了图像"
        case "ffprobe":return "检查了媒体信息"
        case "ffmpeg":return "处理了音视频"
        case "mkdir":return "整理了目录"
        case "cp","mv","rsync":return "整理了文件"
        case "which","uname","sw_vers","xcode-select":return "检查了开发环境"
        case "zip","tar","ditto","unzip":return "处理了压缩包"
        case "plutil":return "处理了配置文件"
        case "sqlite3":return "操作了数据库"
        default:return nil
        }
    }

    private static func basename(_ token:String)->String {
        String(token.split(separator:"/").last ?? "")
    }
    private static func reading(_ words:[String])->String {
        guard let last=words.last?.lowercased() else {return "读取了文件"}
        if last.hasSuffix(".md") || last.hasSuffix(".txt") {return "查看了文档"}
        if last.hasSuffix(".css") || last.hasSuffix(".scss") {return "查看了样式表"}
        if [".swift",".js",".ts",".tsx",".py",".java",".rs",".go",".html",".vue"].contains(where:last.hasSuffix) {return "查看了代码"}
        return "读取了文件"
    }
    private static func prefix(_ argv:[String])->[String] {
        guard let first=argv.first else {return []}
        guard ["sh","zsh","bash","dash"].contains(basename(first)) else {return Array(argv.prefix(64))}
        guard argv.count==3,["-c","-lc"].contains(argv[1]) else {return []}
        let line=argv[2]
        guard line.utf8.count<=32768 else {return []}
        // Skip a literal working-directory preamble; stop before pipelines,
        // redirects, heredocs, substitutions or the next shell statement.
        var text=line.trimmingCharacters(in:.whitespacesAndNewlines)
        if text.hasPrefix("cd "),let range=text.range(of:#"^cd[ \t]+(?:'[^'\n]+'|"[^"\n$`]+"|[^\s;&|<>$`'"]+)[ \t]*&&[ \t]*"#,options:.regularExpression){
            text.removeSubrange(range)
        }
        let command=text.prefix(while:{!"\n\r;&|<>`$()".contains($0)})
        return command.split(whereSeparator:{$0.isWhitespace}).prefix(64).map(String.init)
    }
}
