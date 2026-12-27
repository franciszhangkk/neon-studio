import Foundation
import CryptoKit

/// The page gets a per-question handle. Only the native side knows the item
/// and can route a click. Keep replies in memory until a receiver is present.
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

        var received: Bool {
            guard let info = try? FileManager.default.attributesOfItem(atPath:receipt.path) else { return false }
            return info[.type] as? FileAttributeType == .typeRegular && info[.size] as? Int == 0
                && info[.ownerAccountID] as? UInt32 == getuid()
        }
        var listening: Bool {
            (try? FileManager.default.attributesOfItem(atPath:socket.path)[.type] as? FileAttributeType) == .typeSocket
        }

        // stdin only. No answer in process arguments, URLs, files, logs or clipboard.
        func deliver(_ answer: String, using script: URL, wait: TimeInterval = 15) -> String {
            let end = ProcessInfo.processInfo.systemUptime + wait
            while !listening {
                if received { return "stale" }
                if ProcessInfo.processInfo.systemUptime >= end { return "failed" }
                Thread.sleep(forTimeInterval:0.2)
            }
            guard !received else { return "stale" }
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
            guard let q = Target(source,directory:directory) else { return row }
            if q.received || states[q.id] == "sent" {
                row.removeValue(forKey:"waitingKind")
                row["state"] = "working"
                row["step"] = "已收到你的回答"
            } else {
                questions[q.id] = q
                row["questionRef"] = q.id
                if let studio = row["studio"] as? String, enabled.contains(studio) {
                    row["replyID"] = q.id
                    row["replyState"] = q.listening ? "ready" : "connecting"
                    targets[q.id] = q
                }
            }
            return row
        }
        states = states.filter { $0.value == "sending" || targets[$0.key] != nil }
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
        guard let target = targets[id], target.thread+"/"+target.turn == key.lowercased(),
              let thread = StudioFloor.requestTarget(rows,key:key,at:at,kind:"input"),
              target.thread == thread.lowercased(),
              rows.contains(where:{ $0["replyID"] as? String == id && $0["id"] as? String == thread }),
              !target.received else { completion("stale"); return }
        guard states[id] == nil else { return } // The first click owns the callback.
        guard let script, !answer.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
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
