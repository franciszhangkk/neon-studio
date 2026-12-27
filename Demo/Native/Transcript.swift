import Foundation
import SQLite3

/// Explicit, local view of the public messages in ONE turn. No writer or transcript cache.
struct TranscriptReader {
    private let project: String
    private let allProjects: Bool
    private let home: URL
    private let shardCache = ShardCache()

    init(project: String, home: URL? = nil, allProjects: Bool = false) {
        self.allProjects = allProjects
        self.project = URL(fileURLWithPath: project).standardizedFileURL.path
        self.home = (home ?? FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".codex")).resolvingSymlinksInPath()
    }

    enum Failure: LocalizedError {
        case unavailable, missingTurn
        var errorDescription: String? { "暂时无法读取本轮公开消息，请在原对话中查看。" }
    }

    private struct Source {
        let path: URL
        let name: String
        let child: Bool
        let cwd: String?
    }

    // Cache paths only, never transcript text. Several history rows can ask
    // for the same resumed thread while the index points at its latest shard.
    private final class ShardCache {
        let lock = NSLock()
        var entries = [String:(at:Double, paths:[URL])]()
    }

    private func olderShards(_ source:Source,id:String,deadline:Double = .infinity) -> [URL] {
        let cacheKey=id+"|"+source.path.path, now=ProcessInfo.processInfo.systemUptime
        shardCache.lock.lock()
        let cached=shardCache.entries[cacheKey]
        shardCache.lock.unlock()
        if let cached,now-cached.at<30 {return cached.paths}
        let root=home.appendingPathComponent("sessions"),fm=FileManager.default
        let stop=min(deadline,now+1)
        func children(_ folder:URL)->[URL] {
            // Foundation can return /private/var URLs under a /var root.
            // Normalize that system alias while rejecting actual symlink entries.
            let canonical=folder.resolvingSymlinksInPath()
            guard ProcessInfo.processInfo.systemUptime<stop,
                  canonical.path==root.path || canonical.path.hasPrefix(root.path+"/"),
                  (try? folder.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink)==false
            else {return []}
            let entries=(try? fm.contentsOfDirectory(at:canonical,includingPropertiesForKeys:[.isSymbolicLinkKey],
                                                     options:.skipsHiddenFiles)) ?? []
            return entries.filter { (try? $0.resourceValues(forKeys:[.isSymbolicLinkKey]).isSymbolicLink)==false }
                .map {$0.resolvingSymlinksInPath()}
        }
        func dated(_ urls:[URL],digits:Int)->[URL] {
            urls.filter { $0.lastPathComponent.range(of:"^[0-9]{\(digits)}$",options:.regularExpression) != nil }
                .sorted {$0.lastPathComponent>$1.lastPathComponent}
        }
        // Visit only the known root/current folder and the standard date tree.
        // Bound directory entries and matches; never recursively open other files.
        var folders=[source.path.deletingLastPathComponent(),root],dates=[URL]()
        for year in dated(children(root),digits:4).prefix(4) {
            for month in dated(children(year),digits:2).prefix(12) {
                dates += dated(children(month),digits:2).prefix(31)
                if dates.count>=366 {break}
            }
            if dates.count>=366 {break}
        }
        folders += dates.prefix(366)
        var seen=Set<URL>(),paths=[URL](),visited=0
        for folder in folders where seen.insert(folder).inserted {
            let files=children(folder)
            for path in files.sorted(by:{$0.lastPathComponent>$1.lastPathComponent}) {
                visited += 1
                if visited>16384 || paths.count>=32 || ProcessInfo.processInfo.systemUptime>=stop {break}
                guard path != source.path,Self.matchesRolloutName(path.lastPathComponent,id:id),
                      path.path.hasPrefix(root.path+"/"),path.resolvingSymlinksInPath().path==path.path,
                      (try? path.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true else {continue}
                paths.append(path)
            }
            if visited>16384 || paths.count>=32 || ProcessInfo.processInfo.systemUptime>=stop {break}
        }
        // A short profile deadline must not poison a later explicit read with
        // a cached partial/empty search result.
        if ProcessInfo.processInfo.systemUptime<stop,visited<=16384,paths.count<32,dates.count<366 {
            shardCache.lock.lock()
            if shardCache.entries.count>=32 {shardCache.entries.removeAll()}
            shardCache.entries[cacheKey]=(now,paths)
            shardCache.lock.unlock()
        }
        return paths
    }

    private func openShard(_ path:URL,id:String) throws -> FileHandle {
        struct Metadata:Decodable {
            struct Identity:Decodable { let id:String }
            let type:String, payload:Identity
        }
        guard path.path.hasPrefix(home.appendingPathComponent("sessions").path+"/"),
              Self.matchesRolloutName(path.lastPathComponent,id:id),
              path.resolvingSymlinksInPath().path==path.path,
              (try? path.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true
        else {throw Failure.unavailable}
        let file=try FileHandle(forReadingFrom:path)
        do {
            // Verify the committed session header independently of the filename.
            let head=try file.read(upToCount:1024*1024) ?? Data()
            guard let end=head.firstIndex(of:10),
                  let meta=try? JSONDecoder().decode(Metadata.self,from:head[..<end]),
                  meta.type=="session_meta",meta.payload.id==id else {throw Failure.unavailable}
            try file.seek(toOffset:0)
            return file
        } catch {try? file.close();throw error}
    }

    // Codex can append a separate session UUID after the thread UUID.
    // Match the thread segment, never the trailing session ID alone.
    static func matchesRolloutName(_ name: String, id: String) -> Bool {
        guard name.hasSuffix(".jsonl"), UUID(uuidString:id) != nil else { return false }
        var stem = String(name.dropLast(6))
        if let separator = stem.range(of:"_", options:.backwards) {
            guard UUID(uuidString:String(stem[separator.upperBound...])) != nil else { return false }
            stem = String(stem[..<separator.lowerBound])
        }
        return stem == id || stem.hasSuffix("-" + id)
    }

    private func lookup(_ id: String) throws -> Source {
        guard UUID(uuidString: id) != nil else { throw Failure.unavailable }
        var db: OpaquePointer?
        defer { sqlite3_close(db) }
        let dbPath = home.appendingPathComponent("state_5.sqlite").path
        guard sqlite3_open_v2(dbPath, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
            throw Failure.unavailable
        }
        sqlite3_busy_timeout(db, 250)
        // Never query title, first_user_message, preview or a path supplied by the UI.
        let sql = """
            SELECT rollout_path, substr(name,1,160), thread_source, cwd
            FROM threads WHERE (cwd=? OR ?3=1) AND id=?2 AND archived=0
            AND thread_source IN ('user','subagent')
            """
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        let copy = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil) == SQLITE_OK,
              sqlite3_bind_text(stmt,1,project,-1,copy) == SQLITE_OK,
              sqlite3_bind_text(stmt,2,id,-1,copy) == SQLITE_OK,
              sqlite3_bind_int(stmt,3,allProjects ? 1 : 0) == SQLITE_OK,
              sqlite3_step(stmt) == SQLITE_ROW, let raw = sqlite3_column_text(stmt,0)
        else { throw Failure.unavailable }
        let name = sqlite3_column_text(stmt,1).map { String(cString:$0) } ?? ""
        let source = sqlite3_column_text(stmt,2).map { String(cString:$0) }
        let path = URL(fileURLWithPath: String(cString:raw)).resolvingSymlinksInPath()
        guard path.path.hasPrefix(home.appendingPathComponent("sessions").path + "/"),
              Self.matchesRolloutName(path.lastPathComponent,id:id),
              try path.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile == true
        else { throw Failure.unavailable }
        let cwd = sqlite3_column_text(stmt,3).map { String(cString:$0) }
        return Source(path:path, name:name, child:source == "subagent", cwd:cwd)
    }

    // Only message metadata is decoded during the backwards search. In particular,
    // never join response_item records, instructions, tool output or reasoning.
    private struct Envelope: Decodable, Equatable {
        let type, timestamp: String
        let payload: Payload
        struct Payload: Decodable, Equatable {
            let type: String
            let thread_id, turn_id, root_turn_id, phase, status: String?
            let item: Item?
            var generated: Bool {
                type=="image_generation_end" || (type=="item_completed" &&
                    (item?.type=="ImageGeneration" || item?.type=="imageGeneration"))
            }
        }
        struct Item: Decodable, Equatable {
            let type: String
            let phase, id: String?
        }
    }

    private struct PublicText: Decodable {
        let payload: Payload
        struct Payload: Decodable {
            let message, last_agent_message: String?
            let item: Item?
        }
        struct Item: Decodable {
            let content: [Part]
            let asynchronous: Bool
            var questions: [[String:Any]] = []

            private enum Keys: CodingKey { case type, content, delivery, questions }
            private enum QuestionKeys: CodingKey { case title, options }

            init(from decoder: Decoder) throws {
                let fields = try decoder.container(keyedBy: Keys.self)
                content = try fields.decodeIfPresent([Part].self, forKey: .content) ?? []
                let agent = try fields.decode(String.self, forKey: .type) == "AgentMessage"
                asynchronous = agent && (try? fields.decodeIfPresent(String.self, forKey: .delivery)) == "async"
                // Only the selected public message can supply a draft. A malformed
                // question must not hide its text or leak other fields to WebKit.
                guard agent, fields.contains(.questions),
                      var list = try? fields.nestedUnkeyedContainer(forKey: .questions),
                      let count = list.count, (1...8).contains(count) else { return }
                for _ in 0..<count {
                    guard let question = try? list.superDecoder().container(keyedBy: QuestionKeys.self),
                          let title = try? question.decode(String.self, forKey: .title),
                          title.utf8.count <= 2048, !title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
                    else { continue }
                    var options = [String]()
                    if var choices = try? question.nestedUnkeyedContainer(forKey: .options),
                       let size = choices.count, size <= 12 {
                        for _ in 0..<size {
                            guard let choice = try? choices.superDecoder().singleValueContainer().decode(String.self),
                                  choice.utf8.count <= 1024, !choice.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
                            else { continue }
                            options.append(choice)
                        }
                    }
                    questions.append(["title":title, "options":options])
                }
            }
        }
        struct Part: Decodable {
            let type: String
            let text: String?
        }
    }

    // Only the output path of a completed public image item is relevant.
    // Do not decode prompts, input images, tool responses or image bytes.
    private struct SavedImage: Decodable {
        struct Result: Decodable {
            let status, saved_path, savedPath: String?
        }
        struct Payload: Decodable {
            let item:Result?
            let status, saved_path, savedPath:String?
        }
        let payload:Payload
        func path(_ standalone:Bool) -> String? {
            let state=standalone ? payload.status : payload.item?.status
            guard state?.lowercased()=="completed" || state?.lowercased()=="success" ||
                  (standalone && state==nil) else {return nil}
            let path=standalone ? (payload.saved_path ?? payload.savedPath) :
                                    (payload.item?.saved_path ?? payload.item?.savedPath)
            guard let path,path.hasPrefix("/"),path.utf8.count<=4096 else {return nil}
            return path
        }
    }

    private struct Entry {
        let bytes: Range<Int>
        let event: Envelope
    }

    /// Search from EOF to the requested task_started. Never buffer an entire
    /// rollout (asset records alone can be hundreds of MB). Only committed
    /// JSONL records are eligible, and only matching offsets are retained.
    private func scan(_ file:FileHandle,tailLimit:Int?=nil,deadline:Double = .infinity,
                      visit:(Entry?)throws->Bool)throws {
        let decoder = JSONDecoder()
        let newline = Data([10]), eventMarker = Data("\"event_msg\"".utf8)
        var end = Int(try file.seekToEnd()), lineEnd: Int?
        let floor=tailLimit.map {max(0,end-$0)} ?? 0
        while end > floor {
            if deadline.isFinite && ProcessInfo.processInfo.systemUptime>=deadline {return}
            let base = max(0, end - 256 * 1024)
            try file.seek(toOffset: UInt64(base))
            guard let chunk = try file.read(upToCount:end-base), chunk.count == end-base
            else { throw Failure.unavailable }
            var searchEnd: Int? = chunk.count
            while let pos = searchEnd {
                let sep = chunk.range(of:newline, options:.backwards, in:0..<pos)
                searchEnd = sep?.lowerBound
                guard sep != nil || base == 0 else { break }
                let start = base + (sep?.upperBound ?? 0)
                let next = lineEnd
                lineEnd = start - 1
                // At EOF, skip anything after the last newline (the writer
                // may still be adding bytes to this record).
                guard let stop = next, stop > start else { continue }
                let bytes = start..<stop
                let line: Data
                if bytes.count > 8 * 1024 * 1024 {
                    // Large images normally live in response_item rows. An
                    // oversized public text record merits an explicit notice.
                    try file.seek(toOffset:UInt64(start))
                    let prefix = try file.read(upToCount:512) ?? Data()
                    if prefix.range(of:eventMarker) != nil &&
                        ["UserMessage","AgentMessage","user_message","agent_message","task_complete"]
                            .contains(where:{ prefix.range(of:Data($0.utf8)) != nil }) { _ = try visit(nil) }
                    continue
                } else if stop <= end {
                    line = chunk[(start-base)..<(stop-base)]
                } else {
                    try file.seek(toOffset:UInt64(start))
                    line = try file.read(upToCount:bytes.count) ?? Data()
                }
                guard line.prefix(256).range(of:eventMarker) != nil || line.suffix(256).range(of:eventMarker) != nil,
                      let event = try? decoder.decode(Envelope.self,from:line), event.type == "event_msg"
                else { continue }
                if try visit(Entry(bytes:bytes,event:event)) {return}
            }
            end = base
        }
    }

    private func window(_ file: FileHandle, id: String, turn: String, child: Bool,
                        promptOnly: Bool = false, questionID: String? = nil) throws -> ([Entry], Bool) {
        var entries: [Entry] = [], clipped = false, found=false
        try scan(file) { entry in
            guard let entry else {clipped=true;return false}
            let event=entry.event
            let p = event.payload
            if p.type == "task_started" {
                if p.turn_id == turn, p.thread_id == nil || p.thread_id == id {
                    // A child file may begin with a copy of its parent's entire conversation.
                    if child && (p.root_turn_id == nil || p.root_turn_id == turn) { throw Failure.unavailable }
                    if !child && p.root_turn_id != nil && p.root_turn_id != turn { throw Failure.unavailable }
                    found=true;return true
                }
                if promptOnly || questionID != nil { throw Failure.unavailable }
                entries.removeAll(keepingCapacity:true)
                clipped = false
                return false
            }
            guard p.thread_id == nil || p.thread_id == id else { return false }
            let legacy = !child && ["user_message","agent_message"].contains(p.type)
            guard p.turn_id == turn || (legacy && p.turn_id == nil) else { return false }
            if ["task_complete","turn_aborted","turn_failed","task_failed"].contains(p.type) {
                if promptOnly || questionID != nil { throw Failure.unavailable }
                // Ignore records appended after this turn ended.
                entries.removeAll(keepingCapacity:true)
                clipped = false
            }
            let visible = p.type == "item_completed" &&
                (p.item?.type == "UserMessage" || p.item?.type == "AgentMessage")
            if let questionID {
                // A newer user message has already answered the card. Do not
                // revive it while the next poll is still in flight.
                if entries.isEmpty && (p.type=="user_message" || (visible && p.item?.type=="UserMessage")) {
                    throw Failure.unavailable
                }
                if visible, p.item?.type=="AgentMessage", p.item?.id==questionID,
                   [nil,"commentary","final_answer"].contains(p.item?.phase ?? p.phase) {
                    entries.append(entry)
                }
                return false
            }
            if promptOnly {
                // Walking backwards, the last public user message wins. Keep
                // looking for its turn boundary without decoding other text.
                if entries.isEmpty, p.phase == nil, p.item?.phase == nil,
                   p.type == "user_message" || (visible && p.item?.type == "UserMessage") {
                    entries.append(entry)
                }
                return false
            }
            if legacy || visible || p.generated || p.type == "task_complete" {
                // Keep the original request and the latest replies for extreme turns.
                if entries.count == 256 { entries.removeLast(); clipped = true }
                entries.append(entry)
            }
            return false
        }
        guard found else {throw Failure.missingTurn}
        return (entries.reversed(),clipped)
    }

    private func historyWindow(_ source:Source,id:String,turn:String) throws -> (FileHandle,[Entry],Bool) {
        let current=try FileHandle(forReadingFrom:source.path)
        do {
            let (items,clipped)=try window(current,id:id,turn:turn,child:source.child)
            return (current,items,clipped)
        } catch Failure.missingTurn {try? current.close()}
        catch {try? current.close();throw error}
        for path in olderShards(source,id:id) {
            guard let file=try? openShard(path,id:id) else {continue}
            do {
                let (items,clipped)=try window(file,id:id,turn:turn,child:source.child)
                return (file,items,clipped)
            } catch {try? file.close()}
        }
        throw Failure.unavailable
    }

    // One backwards metadata pass for the requested archive rows in this
    // thread. Only open the final public text of a main turn whose original
    // task_started boundary, project and identity have all been verified.
    func profile(id:String,turns:Set<String>,allows:(String)->Bool,
                 deadline:Double = .infinity)throws->[String:[String:Any]] {
        guard (1...12).contains(turns.count) else {throw Failure.unavailable}
        let source=try lookup(id)
        guard !source.child, let path=source.cwd, allows(path) else {throw Failure.unavailable}
        let file=try FileHandle(forReadingFrom:source.path)
        defer {try? file.close()}
        var (rows,missing)=try profile(file,source:source,id:id,turns:turns,deadline:deadline)
        guard !missing.isEmpty,ProcessInfo.processInfo.systemUptime<deadline else {return rows}
        for candidate in olderShards(source,id:id,deadline:deadline) {
            if missing.isEmpty || ProcessInfo.processInfo.systemUptime>=deadline {break}
            guard let shard=try? openShard(candidate,id:id) else {continue}
            defer {try? shard.close()}
            let (older,absent)=try profile(shard,source:source,id:id,turns:missing,deadline:deadline)
            rows.merge(older) {current,_ in current}
            missing=absent
        }
        return rows
    }

    private func profile(_ file:FileHandle,source:Source,id:String,turns:Set<String>,
                         deadline:Double)throws->([String:[String:Any]],Set<String>) {
        var remaining=turns, bucket=[Entry](), selected=[String:[Entry]]()
        try scan(file,tailLimit:64*1024*1024,deadline:deadline) { entry in
            guard let entry else {return false}
            let p=entry.event.payload
            if p.type=="task_started" {
                defer {bucket.removeAll(keepingCapacity:true)}
                guard let turn=p.turn_id,remaining.remove(turn) != nil else {return false}
                if (p.thread_id==nil || p.thread_id==id) && (p.root_turn_id==nil || p.root_turn_id==turn),
                   bucket.first?.event.payload.turn_id==turn,
                   bucket.first?.event.payload.type=="task_complete" {
                    selected[turn]=bucket.filter{$0.event.payload.turn_id==turn}
                }
                return remaining.isEmpty
            }
            guard (p.thread_id==nil || p.thread_id==id),
                  let turn=p.turn_id,remaining.contains(turn) else {return false}
            if ["task_complete","turn_aborted","turn_failed","task_failed"].contains(p.type) {
                bucket.removeAll(keepingCapacity:true)
                if let status=p.status,!["completed","success","succeeded"].contains(status) {return false}
            }
            let agent=p.type=="item_completed" && p.item?.type=="AgentMessage" && p.item?.phase=="final_answer"
            if bucket.count<12 && (p.type=="task_complete" || agent) {
                bucket.append(entry)
            }
            return false
        }
        let decoder=JSONDecoder()
        var rows=[String:[String:Any]]()
        for (turn,entries) in selected {
            // Prefer the typed final, never an asynchronous question or progress note.
            for entry in entries.filter({$0.event.payload.type != "task_complete"})+entries.filter({$0.event.payload.type == "task_complete"}) {
                guard entry.bytes.count<=1024*1024 else {continue}
                try file.seek(toOffset:UInt64(entry.bytes.lowerBound))
                guard let data=try file.read(upToCount:entry.bytes.count),
                      (try? decoder.decode(Envelope.self,from:data))==entry.event else {throw Failure.unavailable}
                guard let p=try? decoder.decode(PublicText.self,from:data).payload else {continue}
                let text:String?
                switch entry.event.payload.type {
                case "task_complete":text=p.last_agent_message
                case "item_completed":
                    guard let item=p.item,!item.asynchronous,item.questions.isEmpty else {continue}
                    text=item.content.compactMap{$0.type=="Text" || $0.type=="text" ? $0.text : nil}.joined()
                default:continue
                }
                guard let text,!text.isEmpty else {continue}
                let reply:[String:Any]=["role":"assistant","text":String(text.unicodeScalars.prefix(6000)),"final":true]
                rows[turn]=["name":source.name,"messages":[reply],"project":source.cwd ?? ""]
                break
            }
        }
        return (rows,remaining)
    }

    // Only called on a live main turn, before reducing its request to a topic.
    // A full conversation (including progress, questions and titles) isn't needed.
    func taskPrompt(id:String,turn:String) -> String? {
        guard !turn.isEmpty,turn.utf8.count<=128,let source=try? lookup(id),!source.child,
              let file=try? FileHandle(forReadingFrom:source.path) else {return nil}
        defer {try? file.close()}
        let decoder=JSONDecoder()
        guard let entries=try? window(file,id:id,turn:turn,child:false,promptOnly:true).0,
              let entry=entries.first,entry.bytes.count<=256*1024,
              (try? file.seek(toOffset:UInt64(entry.bytes.lowerBound))) != nil,
              let data=try? file.read(upToCount:entry.bytes.count),
              (try? decoder.decode(Envelope.self,from:data))==entry.event,
              let payload=try? decoder.decode(PublicText.self,from:data).payload else {return nil}
        let text=entry.event.payload.type=="user_message" ? payload.message :
            payload.item?.content.compactMap { $0.type=="Text" || $0.type=="text" ? $0.text:nil }.joined(separator:" ")
        guard let text,!text.isEmpty else {return nil}
        return String(text.prefix(2048))
    }

    // Only the selected live card. No transcript formatting, media resolution,
    // or dependence on the history view's message count and byte limits.
    func questions(id:String, turn:String, item:String) -> [[String:Any]] {
        guard !turn.isEmpty, !item.isEmpty, let source=try? lookup(id), !source.child,
              let file=try? FileHandle(forReadingFrom:source.path) else {return []}
        defer {try? file.close()}
        let decoder=JSONDecoder()
        guard let entries=try? window(file,id:id,turn:turn,child:false,questionID:item).0,
              entries.count==1, let entry=entries.first,
              (try? file.seek(toOffset:UInt64(entry.bytes.lowerBound))) != nil,
              let data=try? file.read(upToCount:entry.bytes.count),
              (try? decoder.decode(Envelope.self,from:data))==entry.event,
              let card=try? decoder.decode(PublicText.self,from:data).payload.item,
              card.asynchronous else {return []}
        return card.questions
    }

    func read(id: String, turn: String, projectFolder: ((String)->Void)? = nil) throws -> [String:Any] {
        guard !turn.isEmpty && turn.utf8.count <= 128 else { throw Failure.unavailable }
        let source = try lookup(id)
        let (file,items,tooMany) = try historyWindow(source,id:id,turn:turn)
        defer { try? file.close() }
        let decoder = JSONDecoder()
        let fractional = ISO8601DateFormatter(), whole = ISO8601DateFormatter()
        fractional.formatOptions.insert(.withFractionalSeconds)
        var out: [[String:Any]] = [], clipped = tooMany, count = 0
        var generated=[String](),imageTime:Double=0
        var seen = Set<String>()
        for entry in items {
            let e = entry.event, p = e.payload
            let user = p.type == "user_message" || (p.type == "item_completed" && p.item?.type == "UserMessage")
            let phase = p.item?.phase ?? p.phase
            if user {
                guard !source.child, phase == nil else { continue }
            } else if p.generated {
                guard phase==nil,p.turn_id==turn else {continue}
            } else if p.type != "task_complete" {
                guard phase == "commentary" || phase == "final_answer" ||
                      (p.type == "agent_message" && phase == nil) else { continue }
            }
            if let itemID = p.item?.id, !seen.insert(itemID).inserted { continue }
            guard let date = fractional.date(from:e.timestamp) ?? whole.date(from:e.timestamp) else { continue }
            try file.seek(toOffset:UInt64(entry.bytes.lowerBound))
            // If a rotation/compaction changed the bytes between passes,
            // fail closed rather than interpreting a different row as text.
            guard let data = try file.read(upToCount:entry.bytes.count),
                  (try? decoder.decode(Envelope.self,from:data)) == e else { throw Failure.unavailable }
            if p.generated {
                if generated.count<32,let saved=try? decoder.decode(SavedImage.self,from:data),
                   let path=saved.path(p.type=="image_generation_end"),!generated.contains(path) {
                    generated.append(path)
                    imageTime=date.timeIntervalSince1970
                }
                continue
            }
            guard let message = try? decoder.decode(PublicText.self,from:data).payload else { continue }
            var text: String
            let questions = p.type == "item_completed" ? message.item?.questions ?? [] : []
            // Desktop questions and notices can also have phase final_answer.
            let final = p.type == "task_complete" ||
                (phase == "final_answer" && message.item?.asynchronous != true && questions.isEmpty)
            if p.type == "task_complete" {
                // The new format duplicates the last public final at completion.
                guard !out.contains(where: { $0["final"] as? Bool == true }) else { continue }
                text = message.last_agent_message ?? ""
            } else if p.type == "item_completed" {
                text = message.item?.content.compactMap { part in
                    part.type == "Text" || part.type == "text" ? part.text : nil
                }.joined() ?? ""
            } else { text = message.message ?? "" }
            if text.isEmpty { text=questions.compactMap { $0["title"] as? String }.joined(separator:"\n") }
            guard !text.isEmpty else { continue }
            let role = user ? "user" : "assistant"
            if questions.isEmpty, out.last?["questions"] == nil,
               out.last?["role"] as? String == role && out.last?["text"] as? String == text {
                if final { out[out.count-1]["final"] = true }
                continue
            }
            if text.utf8.count > 512 * 1024 {
                var bytes = text.utf8.prefix(512 * 1024)
                while bytes.endIndex.samePosition(in:text.unicodeScalars) == nil {
                    bytes = bytes.dropLast()
                }
                text = String(decoding:bytes,as:UTF8.self)
                clipped = true
            }
            count += text.utf8.count
            out.append(["role":role, "text":text, "at":date.timeIntervalSince1970, "final":final])
            if !questions.isEmpty { out[out.count-1]["questions"] = questions }
            while count > 1024 * 1024 && out.count > 2 {
                let dropped = out.remove(at:1)
                count -= (dropped["text"] as? String)?.utf8.count ?? 0
                clipped = true
            }
        }
        if let cwd=source.cwd, cwd.hasPrefix("/") {
            projectFolder?(URL(fileURLWithPath:cwd).standardizedFileURL.path)
        }
        var body:[String:Any]=["name":source.name,"messages":out,"truncated":clipped]
        if !generated.isEmpty {
            body["_generatedFiles"]=generated
            body["_imageTime"]=imageTime
        }
        return body
    }
}
