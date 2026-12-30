import Foundation
import CryptoKit
import Darwin

/// The page gets a per-question handle. Only the native side knows the item
/// and can route a click. Never queue a reply for a future connection.
final class StudioReplies {
    struct Target {
        let thread, turn, item, id: String
        let socket, receipt: URL
        init?(_ row: WorkRow, directory: URL) {
            guard row["source"] as? String == "codex", row["parent"] as? String == "",
                  row["guest"] == nil, row["state"] as? String == "waiting",
                  row["waitingKind"] as? String == "input",
                  let thread = row["id"] as? String, UUID(uuidString:thread) != nil,
                  let turn = row["turn"] as? String, UUID(uuidString:turn) != nil,
                  let item = row["questionID"] as? String, (1...256).contains(item.utf8.count)
            else { return nil }
            self.thread = thread.lowercased()
            self.turn = turn.lowercased()
            self.item = item
            let key = self.thread + "/" + self.turn + "\n" + item
            id = SHA256.hash(data:Data(key.utf8)).prefix(16).map {String(format:"%02x",$0)}.joined()
            socket = directory.appendingPathComponent(id+".sock")
            receipt = directory.appendingPathComponent(id+".ack")
        }

        // Inspect only entries directly beneath the same private directory
        // we validated. Never traverse a linked ancestor or follow a leaf link.
        private func entry(_ url: URL) -> stat? {
            let fd = open(url.deletingLastPathComponent().path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW_ANY | O_CLOEXEC)
            guard fd >= 0 else { return nil }
            defer { close(fd) }
            var directory = stat(), info = stat()
            guard fstat(fd, &directory) == 0, directory.st_uid == geteuid(),
                  directory.st_mode & 0o7777 == 0o700,
                  fstatat(fd, url.lastPathComponent, &info, AT_SYMLINK_NOFOLLOW) == 0,
                  info.st_uid == geteuid(), info.st_nlink == 1 else { return nil }
            return info
        }

        var received: Bool {
            guard let info = entry(receipt) else { return false }
            return info.st_mode & S_IFMT == S_IFREG && info.st_size == 0
        }
        var listening: Bool {
            // A probe connection would consume this one-shot receiver.
            guard let info = entry(socket), info.st_mode & S_IFMT == S_IFSOCK else { return false }
            let stamp = info.st_mtimespec
            let modified = Double(stamp.tv_sec) + Double(stamp.tv_nsec) / 1e9
            return abs(Date().timeIntervalSince1970 - modified) <= 90
        }

        // stdin only. No answer in process arguments, URLs, files, logs or clipboard.
        func deliver(_ answer: String, using script: URL) -> String {
            guard !received else { return "stale" }
            guard listening else { return "failed" }
            let body = ["thread":thread, "turn":turn, "item":item, "answer":answer]
            guard let bytes = try? JSONSerialization.data(withJSONObject:body) else { return "failed" }
            let process = Process(), input = Pipe(), output = Pipe()
            process.executableURL = StudioPython.runtime()
            process.arguments = ["-I","-B",script.path,"send"]
            process.standardInput = input
            process.standardOutput = output
            process.standardError = FileHandle.nullDevice
            do { try process.run() } catch { return "failed" }
            let handle = input.fileHandleForWriting
            _ = fcntl(handle.fileDescriptor,F_SETNOSIGPIPE,1)
            try? handle.write(contentsOf:bytes)
            try? handle.close()
            let result = String(decoding:output.fileHandleForReading.readDataToEndOfFile(),as:UTF8.self)
                .trimmingCharacters(in:.whitespacesAndNewlines)
            process.waitUntilExit()
            guard process.terminationStatus == 0, ["sent","stale","failed","uncertain"].contains(result)
            else { return "uncertain" }
            return result
        }
    }

    private let directory: URL
    // Reading a selected question does not require an enabled reply channel.
    // Only targets is consulted by send(), including for locally visible cards.
    private var questions = [String:Target]()
    private var targets = [String:Target]()
    private var states = [String:String]()

    init(directory: URL = FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/NeonStudio/Replies")) {
        self.directory = directory
    }

    // Called on the main queue with a fresh snapshot. A receipt also clears
    // the hand after restarting the app, before Codex completes the turn.
    func update(_ rows: [WorkRow], projects: [WorkRow]) -> [WorkRow] {
        let enabled = Set(projects.compactMap { $0["active"] as? Bool == true ? $0["studio"] as? String : nil })
        questions.removeAll()
        targets.removeAll()
        let result = rows.map { source -> WorkRow in
            var row = source
            row.removeValue(forKey:"questionID")
            row.removeValue(forKey:"replyID")
            row.removeValue(forKey:"replyState")
            row.removeValue(forKey:"questionRef")
            guard let q = Target(source,directory:directory) else { return row }
            if q.received || states[q.id] == "sent" {
                row.removeValue(forKey:"waitingKind")
                row["state"] = "working"
                row["step"] = "已收到你的回答"
            } else {
                questions[q.id] = q
                row["questionRef"] = q.id
                // A project grant does not mean this turn called the receiver.
                // Preserve a pending or uncertain result even if its socket closed.
                let allowed=(row["studio"] as? String).map(enabled.contains) == true
                if let state=states[q.id] {
                    row["replyID"] = q.id
                    row["replyState"] = state
                } else if allowed {
                    if q.listening {
                        row["replyID"] = q.id
                        row["replyState"] = "ready"
                        targets[q.id] = q
                    } else { row["replyState"] = "offline" }
                }
            }
            return row
        }
        states = states.filter { $0.value == "sending" || questions[$0.key] != nil }
        return result
    }

    func question(_ rows:[WorkRow], key:String, at:Double, ref:String) -> Target? {
        guard let q=questions[ref], q.thread+"/"+q.turn==key.lowercased(),
              StudioFloor.requestTarget(rows,key:key,at:at,kind:"input")?.lowercased()==q.thread
        else { return nil }
        return q
    }

    func decorate(_ row: WorkRow) -> WorkRow {
        guard let id = row["replyID"] as? String, let state = states[id] else { return row }
        var copy = row
        copy["replyState"] = state
        return copy
    }

    func send(_ rows: [WorkRow], key: String, at: Double, id: String, answer: String,
              script: URL?, completion: @escaping (String) -> Void) {
        guard let target = questions[id], target.thread+"/"+target.turn == key.lowercased(),
              let thread = StudioFloor.requestTarget(rows,key:key,at:at,kind:"input"),
              target.thread == thread.lowercased(),
              !target.received else { completion("stale"); return }
        guard states[id] == nil else { return } // The first click owns the callback.
        guard targets[id] != nil, rows.contains(where:{ $0["replyID"] as? String == id && $0["id"] as? String == thread }) else {
            completion(rows.contains(where:{$0["questionRef"] as? String == id && $0["replyState"] as? String == "offline"}) ? "failed":"stale")
            return
        }
        guard let script, target.listening,!answer.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              !answer.contains("\0"), answer.utf8.count <= 128*1024 else { completion("failed"); return }
        states[id] = "sending"
        DispatchQueue.global(qos:.userInitiated).async {
            let status = target.deliver(answer,using:script)
            DispatchQueue.main.async {
                self.states[id] = status == "failed" ? nil : status
                completion(status)
            }
        }
    }
}
