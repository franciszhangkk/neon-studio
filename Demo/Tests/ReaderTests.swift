import Foundation
import SQLite3

@main
struct ReaderTests {
    static func main() throws {
        if CommandLine.arguments.contains("--live") {
            let reader = CodexReader(project: FileManager.default.currentDirectoryPath)
            let start = Date()
            let rows = try reader.snapshot()
            let cold = Date()
            for _ in 0..<20 { _ = try reader.snapshot() }
            let polls = Date().timeIntervalSince(cold) / 20
            print("Cold snapshot:", cold.timeIntervalSince(start), "s. Warm:", polls, "s")
            for row in rows {
                print(row["parent"] as? String == "" ? "主员工" : "助手",
                      row["state"] as? String ?? "?", row["step"] as? String ?? "?",
                      (row["log"] as? [Any])?.count ?? 0, "条动作")
            }
            return
        }

        let work = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let sessions = work.appendingPathComponent("sessions")
        try FileManager.default.createDirectory(at: sessions, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: work) }
        let project = "/Users/test/工作室"
        let reader = CodexReader(project: project, home: work)
        var db: OpaquePointer?
        precondition(sqlite3_open(work.appendingPathComponent("state_5.sqlite").path, &db) == SQLITE_OK)
        defer { sqlite3_close(db) }

        func sql(_ text: String) {
            precondition(sqlite3_exec(db, text, nil, nil, nil) == SQLITE_OK)
        }
        sql("""
            CREATE TABLE threads(id TEXT PRIMARY KEY, cwd TEXT, rollout_path TEXT,
             thread_source TEXT, archived INTEGER, updated_at INTEGER);
            CREATE TABLE thread_spawn_edges(child_thread_id TEXT PRIMARY KEY, parent_thread_id TEXT, status TEXT);
            """)
        func thread(_ id: String, parent: String? = nil, type: String = "user",
                    archived: Int = 0, cwd: String? = nil) throws -> URL {
            let file = sessions.appendingPathComponent(id + ".jsonl")
            try Data().write(to: file)
            sql("INSERT INTO threads VALUES('\(id)','\(cwd ?? project)','\(file.path)','\(type)',\(archived),1990000000);")
            if let parent = parent {
                sql("INSERT INTO thread_spawn_edges VALUES('\(id)','\(parent)','open');")
            }
            return file
        }
        func append(_ file: URL, _ text: String) throws {
            let f = try FileHandle(forWritingTo: file)
            defer { try? f.close() }
            try f.seekToEnd()
            try f.write(contentsOf: Data(text.utf8))
        }
        func event(_ key: String, _ second: Int, _ type: String, root: String = "", item: String = "",
                   fields: [String: Any] = [:], threadID: String? = nil) -> String {
            var payload = ["turn_id": key, "root_turn_id": root.isEmpty ? key : root,
                           "type": type, "last_agent_message": "secret"] as [String: Any]
            payload["thread_id"] = threadID
            if !item.isEmpty { payload["item"] = fields.merging(["type": item, "command": "secret"]) { old, _ in old } }
            let envelope = ["timestamp": String(format:"2026-11-01T00:00:%02d.000Z", second),
                            "type": "event_msg", "payload": payload] as [String: Any]
            let data = try! JSONSerialization.data(withJSONObject: envelope, options: .sortedKeys)
            return String(decoding: data, as: UTF8.self) + "\n"
        }
        let pid = UUID().uuidString, cid = UUID().uuidString, gid = UUID().uuidString
        let main = try thread(pid), child = try thread(cid, parent: pid, type: "subagent")
        let nested = try thread(gid, parent: cid, type: "subagent")
        let hidden = [
            try thread(UUID().uuidString, parent: pid, type: "guardian_review"),
            try thread(UUID().uuidString, cwd: "/another/工作室"),
            try thread(UUID().uuidString, archived: 1),
            try thread(UUID().uuidString, type: "subagent")
        ]
        for f in hidden { try append(f, event("other", 0, "task_started", root: "p1")) }

        func check(_ state: String, count: Int, line: UInt = #line) throws {
            let rows = try reader.snapshot()
            precondition(rows.count == count && rows.first?["state"] as? String == state, "Snapshot mismatch at \(line)")
            precondition(rows.dropFirst().allSatisfy { $0["parent"] as? String == pid })
            precondition((rows.first?["log"] as? [Any])?.count ?? 6 <= 5)
            let output = try JSONSerialization.data(withJSONObject: rows)
            precondition(!String(decoding: output, as: UTF8.self).contains("secret"))
        }

        try check("unknown", count: 1)
        try append(main, event("p0", 0, "task_started") + event("p0", 1, "task_complete"))
        try check("done", count: 1)
        let p1 = event("p1", 2, "task_started")
        try append(main, String(p1.dropLast()))
        try check("done", count: 1)
        try append(main, "\n")
        try append(child, p1 + event("p1", 3, "turn_aborted"))
        try check("working", count: 1) // inherited parent history must not count
        try append(child, event("c1", 4, "task_started", root: "p1"))
        try append(nested, event("g1", 5, "task_started", root: "p1"))
        try check("working", count: 3)
        try append(main, event("p0", 6, "task_complete") + event("p1", 6, "request_user_input"))
        try check("waiting", count: 3)
        try append(main, event("p1", 7, "item_completed", item:"CommandExecution"))
        try append(child, event("c1", 8, "task_complete", root: "p1"))
        try check("working", count: 3)
        for n in 9...15 {
            try append(main, event("p1", n, "item_completed", item:n % 2 == 0 ? "Reasoning" : "FileChange"))
        }
        try append(main, String(repeating: "x", count: 6 * 1024 * 1024) + "\n")
        try check("working", count: 3)
        let restarted = CodexReader(project: project, home: work)
        let afterRestart = try restarted.snapshot()
        precondition(afterRestart.count == 3 && afterRestart.first?["step"] as? String == "处理了文件修改")
        try append(main, event("p1", 16, "turn_aborted"))
        try check("aborted", count: 3)
        try append(main, event("p2", 17, "task_started") + event("p1", 18, "task_complete"))
        try check("working", count: 1)
        try append(main, event("p2", 19, "task_failed"))
        try check("failed", count: 1)
        try Data(event("p3", 20, "task_started").utf8).write(to: main, options: .atomic)
        try check("working", count: 1)
        try append(main, event("p3", 21, "task_complete"))
        try check("done", count: 1)
        // An explicit failure in a terminal event must not become a delivery.
        let failed = event("p4", 23, "task_complete")
            .replacingOccurrences(of: "\"payload\":{", with: "\"payload\":{\"status\":\"failed\",")
        try append(main, event("p4", 22, "task_started") + failed)
        try check("failed", count: 1)
        // The event at the start straddles a 256 KiB reverse-read boundary.
        let p5 = event("p5", 24, "task_started")
        try append(main, p5 + String(repeating: "x", count: 256 * 1024 - 20) + "\n")
        try check("working", count: 1)
        let cold = try CodexReader(project: project, home: work).snapshot()
        precondition(cold.first?["turn"] as? String == "p5")
        try append(main, event("p5", 25, "task_complete") + event("p5", 26, "item_completed", item:"Reasoning"))
        try check("done", count: 1)

        // Desktop questions arrive as public AgentMessage metadata. Tool progress
        // continues asynchronously until the user actually replies.
        let notice: [String: Any] = ["phase": "final_answer", "delivery": "async"]
        var question = notice
        question["id"] = "first-item"
        question["questions"] = [["title":"secret","options":["secret"]]]
        func message(_ second: Int, _ fields: [String: Any], turn: String = "p6") -> String {
            event(turn, second, "item_completed", item: "AgentMessage", fields: fields, threadID: pid)
        }
        func checkInput(_ reader: CodexReader, at expected: Double? = nil, line: UInt = #line) throws -> Double {
            let row = try reader.snapshot().first!
            precondition(row["state"] as? String == "waiting" && row["waitingKind"] as? String == "input"
                         && row["step"] as? String == "等待你的回答", "Missing question at \(line)")
            let at = row["at"] as! Double
            if let expected { precondition(at == expected, "Question time changed at \(line)") }
            return at
        }
        try append(main, event("p6", 27, "task_started") + message(28, notice)
                   + message(29, ["questions":[]]) + message(30, question, turn:"p5"))
        try check("working", count: 1)
        try append(main, message(31, question))
        let asked = try checkInput(reader)
        let waiting = try reader.snapshot().first!
        precondition(waiting["questionID"] as? String == "first-item")
        try append(main, event("p6", 32, "item_completed", item:"Reasoning")
                   + event("p6", 33, "item_completed", item:"CommandExecution")
                   + message(34, notice) + event("p6", 35, "item_completed", item:"SubAgentActivity")
                   + event("p6", 36, "item_completed", item:"UserMessage", threadID:cid)
                   + event("p5", 37, "item_completed", item:"UserMessage"))
        try check("waiting", count: 1)
        _ = try checkInput(reader, at: asked)
        _ = try checkInput(CodexReader(project: project, home: work), at: asked)
        try append(main, event("p6", 38, "item_completed", item:"UserMessage", threadID:pid))
        try check("working", count: 1)
        try append(main, message(39, question) + event("p6", 40, "exec_approval_request"))
        let approval = try reader.snapshot().first!
        precondition(approval["waitingKind"] as? String == "approval" && approval["questionID"] == nil)
        try append(main, event("p6", 41, "item_completed", item:"CommandExecution"))
        _ = try checkInput(reader)
        try append(main, event("p6", 42, "turn_aborted"))
        try check("aborted", count: 1)
        try append(main, event("p7", 43, "task_started") + message(44, question, turn:"p7")
                   + event("p7", 45, "task_complete"))
        try check("done", count: 1)
        try append(main, event("p8", 46, "task_started") + message(47, question, turn:"p8"))
        _ = try checkInput(reader)
        try append(main, event("p9", 48, "task_started"))
        try check("working", count: 1)
        try append(main, event("p9", 49, "request_permissions") + message(50, question, turn:"p9")
                   + event("p9", 51, "item_completed", item:"UserMessage"))
        let stillBlocked = try reader.snapshot().first!
        precondition(stillBlocked["waitingKind"] as? String == "approval")
        try append(main, event("p9", 52, "item_completed", item:"CommandExecution"))
        try check("working", count: 1)

        // Legacy user messages can arrive with or without the turn field.
        // Check both incremental reads and reopening Studio on the same file.
        func legacy(_ turn:String?=nil, thread:String?=nil) throws -> String {
            var p:[String:Any]=["type":"user_message","message":String(repeating:"secret",count:128)]
            p["turn_id"]=turn
            p["thread_id"]=thread
            let value:[String:Any]=["type":"event_msg","timestamp":"2026-11-01T00:00:52.000Z","payload":p]
            return String(decoding:try JSONSerialization.data(withJSONObject:value,options:.sortedKeys),as:UTF8.self)+"\n"
        }
        for turn:String? in ["p9",nil] {
            try append(main,message(52,question,turn:"p9")+legacy("p8")+legacy(thread:cid))
            _ = try checkInput(reader)
            try append(main,legacy(turn))
            try check("working",count:1)
            let replayed=try CodexReader(project:project,home:work).snapshot()[0]
            precondition(replayed["state"] as? String=="working" && replayed["questionID"]==nil)
        }
        try append(main,message(52,question,turn:"p9")+event("p9",52,"request_permissions")+legacy())
        let preserved=try reader.snapshot()[0]
        precondition(preserved["waitingKind"] as? String=="approval")
        try append(main,event("p9",52,"item_completed",item:"CommandExecution"))
        try check("working",count:1)
        // A new blocking question supersedes the previous async card.
        try append(main,message(52,question,turn:"p9")+event("p9",52,"request_user_input"))
        _ = try checkInput(reader)
        try append(main,event("p9",52,"item_completed",item:"CommandExecution"))
        try check("working",count:1)

        // Desktop app access can wait on an MCP elicitation with no
        // exec_approval_request. The call itself is already marked completed.
        func response(_ call:String, _ code:String? = nil, namespace:String="mcp__cua_repl",
                      turn:String? = nil, thread:String? = nil) throws -> String {
            var p:[String:Any] = ["type":"function_call_output", "call_id":call, "output":"secret"]
            if let code {
                let args=try JSONSerialization.data(withJSONObject:["code":code,"title":"secret"])
                p=["type":"function_call","name":"js","namespace":namespace,
                   "arguments":String(decoding:args,as:UTF8.self),"call_id":call,"status":"completed"]
            }
            p["turn_id"]=turn
            p["thread_id"]=thread
            let record:[String:Any]=["timestamp":"2026-11-01T00:00:54.000Z","type":"response_item","payload":p]
            return String(decoding:try JSONSerialization.data(withJSONObject:record,options:.sortedKeys),as:UTF8.self)+"\n"
        }
        let access="let probe=await cua.getApp('/private/tmp/secret.app')"
        let opened=ISO8601DateFormatter().date(from:"2026-11-01T00:00:54Z")!.timeIntervalSince1970
        var clock=opened+2
        let accessReader=CodexReader(project:project,home:work,now:{clock})
        func hand(_ expected:Bool,_ source:CodexReader?=nil,line:UInt = #line) throws {
            let r=try (source ?? accessReader).snapshot().first!
            precondition(r["state"] as? String == (expected ? "waiting" : "working"),"Unexpected access state at \(line)")
            precondition((r["waitingKind"] as? String)==(expected ? "approval":nil))
            if expected { precondition(r["at"] as? Double == opened && r["questionID"]==nil) }
            precondition(!String(describing:r).contains("secret"))
        }
        try append(main,event("p10",53,"task_started") + response("secret-access",access))
        try hand(false)
        clock=opened+10
        try hand(true) // Poll again without any new events.
        try hand(true,CodexReader(project:project,home:work,now:{clock}))
        try append(main,response("other") + event("p10",55,"item_completed",item:"CommandExecution"))
        try hand(true)
        try append(main,response("secret-access"))
        try hand(false)
        try append(main,response("other-js",access,namespace:"other") + response("other-turn",access,turn:"p9")
                   + response("wrong-thread",access,thread:cid) + response("not-access","await cua.listApps()")
                   + response("text","console.log(\"await cua.getApp('secret')\")"))
        try hand(false)
        try append(main,response("one",access) + response("two","const app = await cua.getApp(\"示例\");"))
        try hand(true)
        try append(main,event("p10",56,"item_completed",item:"McpToolCall",fields:["id":"one","status":"failed"]))
        try hand(true)
        clock=opened+7201
        try hand(false)
        clock=opened+30
        try append(main,event("p10",57,"item_completed",item:"McpToolCall",fields:["id":"two","status":"completed"]))
        try hand(false)
        try append(main,response("interrupted",access) + event("p10",58,"turn_aborted"))
        try check("aborted", count:1)
        try append(main,event("p11",59,"task_started"))
        try hand(false)
        precondition(reader.requestStamp(pid)==0)
        try append(main,event("p11",59,"item_completed",item:"UserMessage"))
        try check("working",count:1)
        precondition(reader.requestStamp(pid)>0)
        func activity(_ expected:String, item:String="CommandExecution", _ fields:[String:Any],line:UInt=#line) throws {
            try append(main,event("p11",59,"item_completed",item:item,fields:fields))
            let result=try reader.snapshot()[0]
            precondition(result["step"] as? String==expected,"Unexpected step at \(line): \(String(describing:result["step"]))")
            try check("working",count:1)
        }
        func shell(_ command:String)->[String:Any] {
            ["command":["/bin/zsh","-lc",command],"cwd":"/secret","stdout":"secret","parsed_cmd":[["type":"unknown","cmd":"secret"]]]
        }
        try activity("查看了文档",shell("cat secret.md"))
        try activity("查看了样式表",shell("sed -n '20,30p' secret.css"))
        try activity("查看了代码",shell("head -20 secret.swift"))
        try activity("查看了文件信息",shell("wc -l secret.swift"))
        try activity("查看了分支",shell("git branch --show-current"))
        try activity("执行了本地命令",shell("git branch -d secret"))
        try activity("执行了本地命令",shell("make install"))
        try activity("比对了代码改动",shell("cd 'secret dir' && git diff --stat | head"))
        try activity("构建了项目",shell("./Demo/build.command --smoke"))
        try activity("检查了代码类型",shell("/usr/bin/swiftc -typecheck secret.swift"))
        try activity("运行了测试",shell("node Demo/Tests/SecretTests.js"))
        try activity("执行了脚本",shell("node secret.js --test"))
        try activity("执行了本地命令",shell("echo 'git diff && npm test'"))
        try activity("执行了本地命令",shell("secretCommand npm test"))
        try activity("运行了测试",["command":["npm","run","test"]])
        try activity("操作已中断",["command":["npm","test"],"status":"declined"])
        try activity("命令返回异常",["command":["npm","test"],"exit_code":1])
        try activity("查看了目录",["parsed_cmd":[["type":"list_files","path":"secret"]]])
        try activity("搜索了文件",["parsed_cmd":[["type":"search","query":"secret"]]])
        try activity("读取了文件",["parsed_cmd":[["type":"read","path":"secret"]]])
        try activity("搜索了网页",item:"Extension",["action":["type":"search","query":"secret"]])
        try activity("查看了网页",item:"Extension",["action":["type":"openPage","url":"secret"]])
        try activity("向同事请教",item:"McpToolCall",["server":"neon_studio","tool":"ask_colleague","arguments":["question":"secret"]])
        try activity("操作了应用界面",item:"McpToolCall",["server":"cua_repl","tool":"js","result":"secret"])
        try activity("操作未成功",item:"McpToolCall",["server":"cua_repl","tool":"js","status":"failed"])
        try activity("调用了工具",item:"McpToolCall",["server":"secret","tool":"ask_colleague","result":["type":"search"]])
        print("PASS activity summaries, opaque command fallbacks, status and private data boundaries")
        sql("UPDATE threads SET archived=1 WHERE id='\(pid)';")
        let archived = try reader.snapshot()
        precondition(archived.isEmpty)
        print("CodexReader tests passed")
    }
}
