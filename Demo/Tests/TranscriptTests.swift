import Foundation
import SQLite3

@main struct TranscriptTests {
    /// The optional live probe prints ONLY counts. It never prints message text, names, or IDs.
    static func probe() throws {
        let project = FileManager.default.currentDirectoryPath
        let reader = TranscriptReader(project:project)
        var db: OpaquePointer?, stmt: OpaquePointer?
        let file = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex/state_5.sqlite")
        defer { sqlite3_finalize(stmt); sqlite3_close(db) }
        precondition(sqlite3_open_v2(file.path,&db,SQLITE_OPEN_READONLY,nil) == SQLITE_OK)
        let query = "SELECT id,rollout_path,thread_source FROM threads WHERE cwd=? AND archived=0 AND thread_source IN ('user','subagent') ORDER BY updated_at DESC LIMIT 6"
        precondition(sqlite3_prepare_v2(db,query,-1,&stmt,nil) == SQLITE_OK)
        precondition(sqlite3_bind_text(stmt,1,project,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self)) == SQLITE_OK)
        struct Metadata: Decodable {
            let type: String, payload: Payload
            struct Payload: Decodable { let type: String; let turn_id, root_turn_id: String? }
        }
        let decoder = JSONDecoder()
        var tested = 0
        while sqlite3_step(stmt) == SQLITE_ROW {
            let id = String(cString:sqlite3_column_text(stmt,0))
            let path = URL(fileURLWithPath:String(cString:sqlite3_column_text(stmt,1))).resolvingSymlinksInPath()
            let child = String(cString:sqlite3_column_text(stmt,2)) == "subagent"
            let dir = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".codex/sessions").resolvingSymlinksInPath()
            guard path.path.hasPrefix(dir.path+"/"),TranscriptReader.matchesRolloutName(path.lastPathComponent,id:id) else { continue }
            let bytes = try Data(contentsOf:path,options:.mappedIfSafe)
            var turns = [String](), pos = 0
            while let match = bytes.range(of:Data("\"task_started\"".utf8),in:pos..<bytes.count) {
                let start = bytes.range(of:Data([10]), options:.backwards, in:0..<match.lowerBound)?.upperBound ?? 0
                pos = match.upperBound
                guard let end = bytes.range(of:Data([10]),in:pos..<bytes.count)?.lowerBound,
                      end-start < 4096,
                      let e = try? decoder.decode(Metadata.self,from:bytes[start..<end]),
                      e.type == "event_msg", e.payload.type == "task_started", let turn=e.payload.turn_id,
                      !child || e.payload.root_turn_id != turn else { continue }
                turns.append(turn)
            }
            for turn in turns.suffix(child ? 1 : 2) {
                let start = Date()
                let result = try reader.read(id:id,turn:turn)
                let elapsed = Int(Date().timeIntervalSince(start)*1000)
                let messages = result["messages"] as! [[String:Any]]
                let users = messages.filter { $0["role"] as? String == "user" }.count
                let finals = messages.filter { $0["final"] as? Bool == true }.count
                precondition(child ? users == 0 : users > 0)
                print(child ? "child" : "main", "users",users,"public updates",messages.count-users-finals,"finals",finals,"clipped",result["truncated"]!,"ms",elapsed)
                tested += 1
            }
        }
        precondition(tested > 0)
    }

    static func main() throws {
        if CommandLine.arguments.contains("--live") { try probe(); return }
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let dir = root.appendingPathComponent("sessions")
        try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
        defer { try? FileManager.default.removeItem(at:root) }
        var db: OpaquePointer?
        precondition(sqlite3_open(root.appendingPathComponent("state_5.sqlite").path,&db) == SQLITE_OK)
        defer { sqlite3_close(db) }
        func sql(_ q:String) { precondition(sqlite3_exec(db,q,nil,nil,nil) == SQLITE_OK) }
        sql("CREATE TABLE threads(id TEXT,rollout_path TEXT,cwd TEXT,thread_source TEXT,archived INTEGER,name TEXT,title TEXT)")
        let project = "/Users/test/项目", id = UUID().uuidString, child = UUID().uuidString
        let reader = TranscriptReader(project:project,home:root)
        func insert(_ key:String,_ source:String,_ data:Data,_ name:String="NULL") throws -> URL {
            let file = dir.appendingPathComponent(key+".jsonl")
            try data.write(to:file)
            sql("INSERT INTO threads VALUES ('\(key)','\(file.path)','\(project)','\(source)',0,\(name),'DO NOT DISPLAY')")
            return file
        }
        func row(_ type:String,_ turn:String?,_ fields:[String:Any]=[:],_ scope:String="event_msg")->Data {
            var payload = fields
            payload["type"] = type
            if let turn { payload["turn_id"] = turn }
            let data = try! JSONSerialization.data(withJSONObject:
                ["timestamp":"2026-12-17T06:11:00.235Z","type":scope,"payload":payload],options:.sortedKeys)
            return data+Data([10])
        }
        func item(_ role:String,_ text:String,_ phase:String?=nil,_ turn:String="main",_ tid:String=id)->Data {
            var value:[String:Any] = ["type":role, "id":UUID().uuidString,
               "content":[["type":role == "UserMessage" ? "text" : "Text","text":text],
                          ["type":"image","text":"FILTER"]]]
            if let phase { value["phase"] = phase }
            return row("item_completed",turn,["item":value,"thread_id":tid])
        }
        func texts(_ result:[String:Any])->[String] {
            (result["messages"] as! [[String:Any]]).compactMap { $0["text"] as? String }
        }
        let user = "早上好！\n【测试】 <b>hello</b> & \u{1F381}", answer="一切正常。"
        var data = row("task_started","old") + row("user_message",nil,["message":"Old"])
        data += row("agent_message","old",["message":"Old result"])
        data += row("task_complete","old",["last_agent_message":"Old result"])
        data += row("task_started","main",["root_turn_id":"main"])
        data += item("UserMessage",user)
        data += row("item_completed","main",["item":["type":"ImageGeneration","id":"pic-a","status":"completed",
                      "saved_path":"/tmp/first.png","revised_prompt":"FILTER","input_images":["FILTER"]]])
        data += row("item_completed","main",["item":["type":"imageGeneration","status":"completed","savedPath":"/tmp/second.png"]])
        data += row("image_generation_end","main",["saved_path":"/tmp/first.png"])
        data += row("image_generation_end","main",["saved_path":"/tmp/third.png"])
        data += row("item_completed","other",["item":["type":"ImageGeneration","status":"completed","saved_path":"FILTER"]])
        data += row("item_completed","main",["item":["type":"ImageGeneration","status":"failed","saved_path":"/tmp/excluded.png"]])
        data += row("image_generation_end","main",["saved_path":"/tmp/excluded.png"],"response_item")
        data += row("item_completed","main",["item":["type":"UserMessage","content":[["type":"text","text":"injected"]]]],"response_item")
        data += item("AgentMessage","FILTER","analysis")
        data += item("Reasoning","FILTER","commentary")
        data += item("AgentMessage","FILTER","final_answer","other")
        data += item("AgentMessage","FILTER","commentary","main",child)
        data += row("agent_message","main",["message":"FILTER","phase":"analysis"])
        data += item("AgentMessage","公开进展","commentary")
        data += row("agent_message","main",["message":"公开进展","phase":"commentary"])
        data += Data(repeating:0x78,count:11*1024*1024)+Data([10])
        data += item("AgentMessage",answer,"final_answer")
        data += row("task_complete","main",["last_agent_message":answer])
        data += row("user_message",nil,["message":"FILTER"])
        data += row("task_started","future") + row("user_message","future",["message":"New"])
        data += row("agent_message","future",["message":"partial"]).dropLast()
        var file = try insert(id,"user",data,"'布置工作室'")
        func verifyError(_ reader:TranscriptReader,_ id:String,_ turn:String) {
            do { _ = try reader.read(id:id,turn:turn); preconditionFailure("Unmatched source") } catch {}
        }
        let main = try reader.read(id:id,turn:"main")
        precondition(main["_generatedFiles"] as? [String] == ["/tmp/first.png","/tmp/second.png","/tmp/third.png"])
        precondition(!String(describing:main).contains("FILTER"))
        let multi = TranscriptReader(project:"/other",home:root,allProjects:true)
        var folders=[String]()
        let selected = try multi.read(id:id,turn:"main") {folders.append($0)}
        precondition(folders == [project] && !String(describing:selected).contains(project))
        _ = try? multi.read(id:id,turn:"absent") {folders.append($0)}
        sql("UPDATE threads SET cwd='relative' WHERE id='\(id)'")
        _ = try multi.read(id:id,turn:"main") {folders.append($0)}
        precondition(folders == [project])
        sql("UPDATE threads SET cwd='\(project)' WHERE id='\(id)'")
        precondition(texts(main) == [user,"公开进展",answer])
        let list = main["messages"] as! [[String:Any]]
        precondition(list.last?["final"] as? Bool == true && list.first?["role"] as? String == "user")
        precondition(main["name"] as? String == "布置工作室" && main["truncated"] as? Bool == false)
        let old = try reader.read(id:id,turn:"old"), future = try reader.read(id:id,turn:"future")
        precondition(texts(old) == ["Old","Old result"] && texts(future) == ["New"])
        precondition(reader.taskPrompt(id:id,turn:"future")=="New")
        precondition(reader.taskPrompt(id:id,turn:"main")==nil)
        // New Codex rollouts retain the thread UUID and append a session UUID.
        // Verify actual indexed reads, then keep this path for the card/child tests.
        let session = UUID().uuidString, prefix = "rollout-2026-12-19T20-30-36-"
        for name in [prefix+id+".jsonl",prefix+id+"_"+session+".jsonl"] {
            let renamed = dir.appendingPathComponent(name)
            try FileManager.default.moveItem(at:file,to:renamed)
            file = renamed
            sql("UPDATE threads SET rollout_path='\(file.path)' WHERE id='\(id)'")
            let renamedResult = try reader.read(id:id,turn:"main")
            precondition(texts(renamedResult) == [user,"公开进展",answer])
            precondition(reader.taskPrompt(id:id,turn:"future")=="New")
        }
        for name in [prefix+child+"_"+id+".jsonl",prefix+child+"_"+session+".jsonl",
                     prefix+id+"_invalid.jsonl",prefix+id+"_"+session+".jsonl.bak",
                     prefix+"x"+id+".jsonl"] {
            let wrong = dir.appendingPathComponent(name)
            try data.write(to:wrong)
            sql("UPDATE threads SET rollout_path='\(wrong.path)' WHERE id='\(id)'")
            verifyError(reader,id,"main")
        }
        sql("UPDATE threads SET rollout_path='\(file.path)' WHERE id='\(id)'")
        verifyError(reader,id,"absent")
        verifyError(TranscriptReader(project:"/Users/test/other",home:root),id,"main")
        // The child has a copy of the parent's records at its head.
        data += Data([10]) + row("task_started","work",["root_turn_id":"main"])
        data += item("UserMessage","FILTER",nil,"work",child)
        data += item("AgentMessage","助手进展","commentary","work",child)
        data += row("task_complete","work",["last_agent_message":"返回结果"])
        _ = try insert(child,"subagent",data)
        verifyError(reader,child,"main")
        precondition(reader.taskPrompt(id:child,turn:"work")==nil)
        var live=row("task_started","main")+item("UserMessage","先调灯光")
        live += item("UserMessage","换一下气泡")+item("AgentMessage","FILTER","commentary")
        live += item("UserMessage","FILTER","analysis")+item("UserMessage","FILTER",nil,"main",child)
        try live.write(to:file)
        precondition(reader.taskPrompt(id:id,turn:"main")=="换一下气泡")
        let sub = try reader.read(id:child,turn:"work")
        precondition(sub["name"] as? String == "" && texts(sub) == ["助手进展","返回结果"])
        // Only the chosen public question carries choices. Async notifications
        // are not final replies even when Codex labels them final_answer.
        func card(_ text:String,_ questions:Any,role:String="AgentMessage",phase:String?="final_answer",thread:String=id) -> Data {
            var entry:[String:Any] = ["type":role,"id":UUID().uuidString,"delivery":"async",
                                      "questions":questions,"content":[["type":"Text","text":text]]]
            if let phase { entry["phase"]=phase }
            return row("item_completed","main",["item":entry,"thread_id":thread])
        }
        let choices:[Any] = [["title":"选哪一项？","options":["甲","乙"],"internal":"FILTER"],
                             ["title":"补充说明"],["title":" ","options":["FILTER"]],false]
        let hidden = [["title":"FILTER"]]
        var request = row("task_started","main")
        request += card(user,hidden,role:"UserMessage",phase:nil)
        request += card("FILTER",hidden,phase:"analysis")
        request += card("FILTER",hidden,thread:child)
        request += card("问题",choices)
        request += card("问题",choices)
        request += card("空列表",[])
        request += card("格式变化","FILTER")
        request += card("超出上限",Array(repeating:hidden[0],count:9))
        request += card("过长选项",[["title":"请填写","options":[String(repeating:"FILTER",count:200)]]])
        request += row("task_complete","main",["last_agent_message":answer])
        try request.write(to:file)
        precondition(reader.taskPrompt(id:id,turn:"main")==nil)
        let transcript = try reader.read(id:id,turn:"main")
        let rows = transcript["messages"] as! [[String:Any]]
        precondition(texts(transcript) == [user,"问题","问题","空列表","格式变化","超出上限","过长选项",answer])
        precondition(rows.last?["final"] as? Bool == true && rows.dropLast().allSatisfy { $0["final"] as? Bool == false })
        precondition(!String(describing:transcript).contains("FILTER"))
        let cards = rows.compactMap { $0["questions"] as? [[String:Any]] }
        precondition(cards.count == 3 && cards[0].count == 2)
        precondition(cards[0][0]["title"] as? String == "选哪一项？" && cards[0][0]["options"] as? [String] == ["甲","乙"])
        precondition(cards[0][1]["options"] as? [String] == [] && cards[2][0]["options"] as? [String] == [])
        // An active card can be outside the history window, have no text part,
        // or share a timestamp with a different card. Only its item ID matches.
        let picked = row("item_completed","main",["thread_id":id,"item":[
            "type":"AgentMessage","id":"card","delivery":"async","phase":"final_answer","questions":choices]])
        var active = row("task_started","main")+card("问题",hidden)+picked
        let asTranscript = active
        try asTranscript.write(to:file)
        let messages=try reader.read(id:id,turn:"main")
        precondition(texts(messages).last=="选哪一项？\n补充说明")
        for i in 0...270 {active += item("AgentMessage",String(i),"commentary")}
        try active.write(to:file)
        let cardOnly=reader.questions(id:id,turn:"main",item:"card")
        precondition(cardOnly.count==2 && cardOnly[0]["options"] as? [String]==["甲","乙"])
        precondition(!String(describing:cardOnly).contains("FILTER"))
        precondition(reader.questions(id:id,turn:"main",item:"wrong").isEmpty)
        precondition(reader.questions(id:id,turn:"other",item:"card").isEmpty)
        for end in [item("UserMessage","答复"),row("task_complete","main"),row("task_started","next")] {
            try (active+end).write(to:file)
            precondition(reader.questions(id:id,turn:"main",item:"card").isEmpty)
        }
        for (phase,delivery) in [("analysis","async"),("final_answer","normal")] {
            let invalid=row("item_completed","main",["thread_id":id,"item":[
                "type":"AgentMessage","id":"card","delivery":delivery,"phase":phase,"questions":hidden]])
            try (row("task_started","main")+invalid).write(to:file)
            precondition(reader.questions(id:id,turn:"main",item:"card").isEmpty)
        }
        // Boundary tests with long, multi-byte replies and a partially written line.
        let long = String(repeating:"全",count:100_000)
        var large = row("task_started","main") + item("UserMessage",user)
        large += item("AgentMessage",long,"final_answer")
        try large.write(to:file)
        let full = try reader.read(id:id,turn:"main")
        precondition(texts(full) == [user,long] && full["truncated"] as? Bool == false)
        let tooLong = String(repeating:"文",count:200_000)
        let clippedLine = row("task_started","main") + item("UserMessage",user) + item("AgentMessage",tooLong,"final_answer")
        try clippedLine.write(to:file)
        let clippedReply = try reader.read(id:id,turn:"main")
        precondition(texts(clippedReply) == [user,String(tooLong.prefix(512*1024/3))])
        precondition(clippedReply["truncated"] as? Bool == true)
        var many = row("task_started","main") + item("UserMessage",user)
        for n in 0...300 { many += item("AgentMessage",String(n),"commentary") }
        many += row("task_complete","main",["last_agent_message":answer])
        try many.write(to:file)
        let shortened = try reader.read(id:id,turn:"main")
        precondition(texts(shortened).first == user && texts(shortened).last == answer && shortened["truncated"] as? Bool == true)
        // A resumed thread can move the index to a new daily shard while its
        // already delivered turns remain in an older, same-thread file.
        let split=UUID().uuidString, olderTurn="history", currentTurn="current"
        let olderDir=dir.appendingPathComponent("2026/12/18"),newerDir=dir.appendingPathComponent("2026/12/19")
        try FileManager.default.createDirectory(at:olderDir,withIntermediateDirectories:true)
        try FileManager.default.createDirectory(at:newerDir,withIntermediateDirectories:true)
        func metadata(_ owner:String)->Data {
            try! JSONSerialization.data(withJSONObject:["type":"session_meta","payload":["id":owner]])+Data([10])
        }
        let historical=metadata(split)+row("task_started",olderTurn)+item("UserMessage","旧要求",nil,olderTurn,split)
            + item("AgentMessage","旧答复","final_answer",olderTurn,split)
            + row("task_complete",olderTurn,["last_agent_message":"旧答复"])
        let newest=metadata(split)+row("task_started",currentTurn)+item("UserMessage","新要求",nil,currentTurn,split)
        let initial=try insert(split,"user",newest)
        let latest=newerDir.appendingPathComponent(prefix+split+"_"+UUID().uuidString+".jsonl")
        try FileManager.default.moveItem(at:initial,to:latest)
        sql("UPDATE threads SET rollout_path='\(latest.path)' WHERE id='\(split)'")
        let older=olderDir.appendingPathComponent(prefix+split+"_"+UUID().uuidString+".jsonl")
        try historical.write(to:older)
        let splitReader=TranscriptReader(project:project,home:root)
        let recovered=try splitReader.read(id:split,turn:olderTurn)
        precondition(texts(recovered)==["旧要求","旧答复"])
        let oldProfile=try splitReader.profile(id:split,turns:[olderTurn,currentTurn],allows:{$0==project})
        precondition(oldProfile.count==1 && texts(oldProfile[olderTurn]!)==["旧答复"])
        precondition(splitReader.taskPrompt(id:split,turn:olderTurn)==nil)
        precondition(splitReader.taskPrompt(id:split,turn:currentTurn)=="新要求")
        precondition(splitReader.questions(id:split,turn:olderTurn,item:"old-card").isEmpty)
        // A matching filename cannot substitute another session's contents.
        try (metadata(child)+historical.dropFirst(metadata(split).count)).write(to:older)
        verifyError(splitReader,split,olderTurn)
        let wrongProfile=try splitReader.profile(id:split,turns:[olderTurn],allows:{$0==project})
        precondition(wrongProfile.isEmpty)
        try historical.write(to:older)
        // The current shard is authoritative when it has the requested turn.
        let updated=newest+row("task_started",olderTurn)+item("UserMessage","当前分片要求",nil,olderTurn,split)
        try updated.write(to:latest)
        let authoritative=try splitReader.read(id:split,turn:olderTurn)
        precondition(texts(authoritative)==["当前分片要求"])
        let currentProfile=try splitReader.profile(id:split,turns:[olderTurn],allows:{$0==project})
        precondition(currentProfile.isEmpty)
        try newest.write(to:latest)
        // Cached paths are revalidated after a file is replaced by a symlink.
        let outside=root.appendingPathComponent("external-shard.jsonl")
        try historical.write(to:outside)
        try FileManager.default.removeItem(at:older)
        try FileManager.default.createSymbolicLink(at:older,withDestinationURL:outside)
        verifyError(splitReader,split,olderTurn)
        sql("UPDATE threads SET archived=1 WHERE id='\(id)'")
        verifyError(reader,id,"main")
        sql("UPDATE threads SET archived=0,rollout_path='\(root.path)/\(id).jsonl' WHERE id='\(id)'")
        try data.write(to:root.appendingPathComponent(id+".jsonl"))
        verifyError(reader,id,"main")
        print("PASS public messages, async questions, turn scoping, privacy, partial writes, long lines, truncation, child/path isolation and resumed history shards")
    }
}
