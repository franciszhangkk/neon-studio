import Foundation
import CryptoKit
import SQLite3

#if !STUDIO_TEST
@main
#endif
struct CindyTests {
    static func main() throws {
        if CommandLine.arguments.contains("--live") {
            try live()
        } else {
            try test()
        }
    }
    /// No transcript loading, paths, IDs, commands or other user content.
    private static func live() throws {
        let source=CindySource(), t=Date()
        let rows=try source.snapshot()
        let mains=rows.filter{$0["parent"] as? String==""}
        let summary=["working","waiting","unknown","failed","aborted","done"].map { status in
            status+"="+String(mains.filter{$0["state"] as? String==status}.count)
        }.joined(separator:" ")
        print("Cindy live: bridge",source.bridgeOnline ? "online" : "offline",
              "children",rows.count-mains.count,"ms",Int(Date().timeIntervalSince(t)*1000))
        print("Main states:",summary)
        print("Waiting for approval:",mains.filter{$0["waitingKind"] as? String=="approval"}.count,
              "input:",mains.filter{$0["waitingKind"] as? String=="input"}.count)
        let dir=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Cindy")
        let fm=FileManager.default
        let files=try fm.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil)
        var counts=Array(repeating:0,count:6),stores=0
        for file in files {
            guard file.lastPathComponent.range(of:"^cindy-[a-zA-Z0-9_-]{1,128}[.]db$",options:.regularExpression) != nil else {continue}
            let dormant = !fm.fileExists(atPath:file.path+"-wal") && !fm.fileExists(atPath:file.path+"-journal")
            if !dormant && !fm.fileExists(atPath:file.path+"-shm") {continue}
            let uri=file.absoluteString+(dormant ? "?immutable=1&mode=ro" : "?mode=ro")
            var db:OpaquePointer?,stmt:OpaquePointer?
            defer {sqlite3_finalize(stmt);sqlite3_close(db)}
            let sql="""
                SELECT count(*),
                sum(CASE WHEN json_valid(m.content) THEN json_extract(m.content,'$.status') IN ('pending','open','waiting') END),
                sum(CASE WHEN json_valid(m.content) THEN json_extract(m.content,'$.status')='answered' END),
                sum(CASE WHEN json_valid(m.content) THEN json_extract(m.content,'$.status') IN ('cancelled','canceled') END),
                (SELECT count(*) FROM sessions s WHERE status='active' AND source='desktop'
                   AND hidden_at IS NULL AND active_turn_started_at>coalesce(last_turn_ended_at,0)),
                (SELECT count(*) FROM messages WHERE role IN ('permission','approval','plan_review'))
                FROM messages m WHERE role='ask_user'
                """
            guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil)==SQLITE_OK,
                  sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK,sqlite3_step(stmt)==SQLITE_ROW else {continue}
            stores+=1
            for i in counts.indices { counts[i]+=Int(sqlite3_column_int64(stmt,Int32(i))) }
        }
        print("Local stores:",stores,"ask_user:",counts[0],"pending:",counts[1],
              "answered:",counts[2],"cancelled:",counts[3],
              "open turns:",counts[4],"permission/approval/plan_review rows:",counts[5])
    }

    @discardableResult static func test() throws -> (waiting:[[String:Any]], resumed:[[String:Any]]) {
        let root=FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let dbFile=root.appendingPathComponent("cindy-test.db")
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:false)
        defer {try? FileManager.default.removeItem(at:root)}
        var db:OpaquePointer?
        precondition(sqlite3_open(dbFile.path,&db)==SQLITE_OK)
        defer {sqlite3_close(db)}
        func execute(_ sql:String){
            let rc=sqlite3_exec(db,sql,nil,nil,nil)
            if rc != SQLITE_OK {fatalError("test fixture invalid: "+String(cString:sqlite3_errmsg(db)))}
        }
        execute("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE sessions(id TEXT PRIMARY KEY,title TEXT,status TEXT DEFAULT 'active',source TEXT DEFAULT 'desktop',
              hidden_at INTEGER,remote_host_id TEXT,cleared_at INTEGER,workspace_kind TEXT DEFAULT 'project',project_dir TEXT,
              working_dir TEXT,worktree_path TEXT,last_activity_at INTEGER,updated_at INTEGER,user_send_at INTEGER);
            CREATE TABLE messages(id TEXT PRIMARY KEY,session_id TEXT,client_id TEXT,role TEXT,content TEXT,agent_meta TEXT,
              created_at INTEGER,rewind_at INTEGER,tool_use_id TEXT);
            CREATE TABLE subagent_runs(id TEXT PRIMARY KEY,session_id TEXT,parent_tool_use_id TEXT,status TEXT,started_at INTEGER,
              updated_at INTEGER,ended_at INTEGER,rewind_at INTEGER,deleted_at INTEGER,title TEXT);
            CREATE TABLE subagent_transcript_entries(sequence INTEGER PRIMARY KEY,run_id TEXT,entry TEXT);
            INSERT INTO sessions(id,title,project_dir,working_dir,updated_at) VALUES
              ('sid','模拟对话','/项目/./A','/worktree',1001000),('imports','旧任务',NULL,'/项目/B',1001000);
            INSERT INTO messages VALUES ('prompt','sid','client','user','{"text":"公开提问","files":["secret"]}',
              '{"delivery":"turn","agentFacingWireContent":"secret"}',1000000,NULL,NULL);
            INSERT INTO messages VALUES ('imported','imports','a','user','secret','{}',1000001,NULL,NULL);
            INSERT INTO messages VALUES ('think','sid','thought','thinking','secret','{"replyToClientId":"client"}',1001000,NULL,NULL);
            """)
        var now:Double=1002
        let source=CindySource(directory:root,now:{now})
        func check(_ state:String,_ count:Int=1) throws {
            let rows=try source.snapshot()
            precondition(rows.count==count)
            if count>0 {
                let main=rows.first{$0["id"] as? String=="sid"}!
                precondition(main["state"] as? String==state,"At \(now) expected \(state), got \(main["state"] ?? "missing")")
                precondition(main["project"] as? String=="/项目/A")
                precondition(main["source"] as? String=="cindy")
                precondition(!String(describing:rows).contains("secret"))
            }
        }
        try check("working")
        precondition(source.taskPrompt(id:"sid",turn:"prompt")=="公开提问")
        for (id,turn) in [("sid","think"),("imports","imported"),("imports","prompt"),
                          ("sid","missing"),("sid",""),("../sid","prompt")] {
            precondition(source.taskPrompt(id:id,turn:turn)==nil)
        }
        let longPrompt=String(repeating:"中文",count:1024)
        execute("UPDATE messages SET content='{\"text\":\"\(longPrompt)secret\",\"files\":[\"secret\"]}' WHERE id='prompt'")
        precondition(source.taskPrompt(id:"sid",turn:"prompt")==longPrompt)
        for content in [#"{"files":["secret"]}"#,#"{"text":{"private":"secret"}}"#,
                        #"[{"text":"secret"}]"#,"  {bad:secret","  "] {
            execute("UPDATE messages SET content='\(content)' WHERE id='prompt'")
            precondition(source.taskPrompt(id:"sid",turn:"prompt")==nil)
        }
        execute("""
            UPDATE messages SET content='{"text":"公开提问","files":["secret"]}' WHERE id='prompt';
            """)
        for flag in ["botPrivateReply","botTaskCoordination","sessionImport"] {
            execute("UPDATE messages SET agent_meta='{\"delivery\":\"turn\",\"\(flag)\":true}' WHERE id='prompt'")
            precondition(source.taskPrompt(id:"sid",turn:"prompt")==nil)
        }
        execute("""
            UPDATE messages SET agent_meta='{"delivery":"turn","agentFacingWireContent":"secret"}' WHERE id='prompt';
            """)
        precondition(source.taskPrompt(id:"sid",turn:"prompt")=="公开提问")
        let publicRows=try source.snapshot()
        precondition(!String(describing:publicRows).contains("公开提问"))
        now=1200
        try check("unknown")
        now=1009
        execute("""
            INSERT INTO messages VALUES('tool','sid','b','tool_use','secret','{"replyToClientId":"client"}',1001500,NULL,'use');
            INSERT INTO messages VALUES('request','sid','c','ask_user','{"status":"pending"}',
              '{"replyToClientId":"client"}',1002000,NULL,NULL);
            INSERT INTO subagent_runs VALUES('worker','sid','use','running',1001800,1002500,NULL,NULL,NULL,'协作');
            INSERT INTO subagent_runs VALUES('orphan','sid','other','running',1001800,1002500,NULL,NULL,NULL,'未知');
            INSERT INTO subagent_transcript_entries VALUES(1,'worker','{"role":"tool","content":"secret","occurredAt":1002200}');
            INSERT INTO subagent_transcript_entries VALUES(2,'worker','{"role":"subagent","content":"回复","occurredAt":1002500}');
            """)
        try check("waiting",2)
        precondition(source.taskPrompt(id:"worker",turn:"worker")==nil)
        precondition(source.taskPrompt(id:"sid",turn:"tool")==nil)
        var folders=[String]()
        let child=try source.read(id:"worker",turn:"worker"){folders.append($0)}
        precondition(folders==["/项目/A"] && !String(describing:child).contains("/项目"))
        precondition((child["messages"] as! [[String:Any]]).count==1 && !String(describing:child).contains("secret"))
        execute("""
            UPDATE subagent_runs SET status='completed',ended_at=1003500;
            INSERT INTO messages VALUES('result','sid','d','assistant','最终回复',
              '{"replyToClientId":"client","turnCompleted":true}',1005000,NULL,NULL);
            INSERT INTO messages VALUES('private','sid','e','assistant','secret',
              '{"replyToClientId":"client","botPrivateReply":true}',1006000,NULL,NULL);
            """)
        try check("done",2)
        let body=try source.read(id:"sid",turn:"prompt"){folders.append($0)}
        precondition(folders==["/项目/A","/项目/A"] && !String(describing:body).contains("/项目"))
        execute("UPDATE sessions SET workspace_kind='temporary' WHERE id='sid'")
        _ = try source.read(id:"sid",turn:"prompt"){folders.append($0)}
        precondition(folders.count==2)
        execute("UPDATE sessions SET workspace_kind='project' WHERE id='sid'")
        let msgs=body["messages"] as! [[String:Any]]
        precondition(msgs.count==2 && msgs.last?["final"] as? Bool==true && !String(describing:body).contains("secret"))
        precondition((try? source.read(id:"imports",turn:"prompt"))==nil)
        precondition(source.target(id:"sid")?.absoluteString=="cindy://session/sid")
        precondition(source.target(id:"../private")==nil)
        execute("""
            INSERT INTO messages VALUES('repeat','sid','client2','user','继续','{"delivery":"turn"}',1007000,NULL,NULL);
            INSERT INTO messages VALUES('late','sid','f','assistant','迟到',
              '{"replyToClientId":"client","turnCompleted":true}',1008000,NULL,NULL);
            """)
        try check("working")
        precondition(source.taskPrompt(id:"sid",turn:"repeat")=="继续")
        precondition(source.taskPrompt(id:"sid",turn:"prompt")==nil)
        precondition(source.taskPrompt(id:"sid",turn:"late")==nil)
        execute("INSERT INTO messages VALUES('error','sid','g','error','{}','{\"replyToClientId\":\"client2\"}',1009000,NULL,NULL)")
        try check("failed")
        execute("UPDATE sessions SET hidden_at=1009000")
        try check("",0)
        precondition(source.taskPrompt(id:"sid",turn:"repeat")==nil)
        precondition((try? source.read(id:"sid",turn:"prompt"))==nil)

        // Same host storage mapping as a local .cindy import, on a fake DB.
        let digest=SHA256.hash(data:Data("test".utf8)).prefix(10).map{String(format:"%02x",$0)}.joined()
        let pluginRoot=root.appendingPathComponent("owners/"+digest+"/ghost-fs")
        let bridgeDir=pluginRoot.appendingPathComponent("_ns__local__studio-status")
        try FileManager.default.createDirectory(at:bridgeDir,withIntermediateDirectories:true)
        let statusFile=bridgeDir.appendingPathComponent("status.json")
        let combinedDir=pluginRoot.appendingPathComponent("_ns__local__studio-discussion")
        try FileManager.default.createDirectory(at:combinedDir,withIntermediateDirectories:true)
        let combinedFile=combinedDir.appendingPathComponent("status.json")
        func publish(approvals:Int=0,inputs:Int=0,start:Int=2000,asked:Int=2001,settled:Int=0,
                     terminal:Int=0,reason:String="",age:Int=0,empty:Bool=false,offsetMS:Int=0,
                     unified:Bool=false,dropped:Int=0) throws {
            let row:[String:Any]=["id":"sid","startedAt":start*1000+offsetMS,"askedAt":asked*1000,
                                  "endedAt":terminal*1000,"resolvedAt":settled*1000,
                                  "approvals":approvals,"inputs":inputs,"reason":reason]
            let data:[String:Any]=["version":1,"writtenAt":(Int(now)-age)*1000,"droppedAt":dropped*1000,
                                   "sessions":empty ? [] : [row]]
            try JSONSerialization.data(withJSONObject:data).write(to:unified ? combinedFile:statusFile,options:.atomic)
        }
        func waiting(_ kind:String) throws {
            let rows=try source.snapshot()
            precondition(rows.count==1 && rows[0]["state"] as? String=="waiting")
            precondition(rows[0]["waitingKind"] as? String==kind)
            precondition(rows[0]["step"] as? String==(kind=="approval" ? "等待你的审批" : "等待你的回答"))
        }
        execute("""
            ALTER TABLE sessions ADD COLUMN active_turn_started_at INTEGER;
            ALTER TABLE sessions ADD COLUMN last_turn_ended_at INTEGER;
            UPDATE sessions SET hidden_at=NULL,updated_at=2000000,active_turn_started_at=2000000,
              last_turn_ended_at=1009000 WHERE id='sid';
            INSERT INTO messages VALUES('turn3','sid','client3','user','secret','{"delivery":"turn"}',2000000,NULL,NULL);
            INSERT INTO messages VALUES('use3','sid','tool3','tool_use','secret',
              '{"replyToClientId":"client3"}',2001000,NULL,'newTool');
            """)
        now=2002
        try check("working")
        precondition(!source.bridgeOnline)
        // Only the tool_use envelope can identify a tool. Never infer a step
        // from the command, an argument, a plugin suffix or a result body.
        func toolStep(_ content:String,_ expected:String,role:String="tool_use") throws {
            execute("UPDATE messages SET role='\(role)',content='\(content)' WHERE id='use3'")
            let rows=try source.snapshot()
            precondition(rows.count==1 && rows[0]["state"] as? String=="working")
            precondition(rows[0]["step"] as? String==expected && rows[0]["at"] as? Double==2001)
            let log=rows[0]["log"] as! [[String:Any]]
            precondition(log.last?["step"] as? String==expected && !String(describing:rows).contains("secret"))
        }
        for (name,expected) in [("Read","读取文件"),("read_file","读取文件"),
                                ("Edit","更新文件"),("apply_patch","更新文件"),("write_file","更新文件"),
                                ("WebSearch","查找资料"),("web_fetch","查找资料"),
                                ("Glob","搜索文件"),("grep","搜索文件"),("view_image","查看图片"),
                                ("exec_command","执行本地命令"),("PowerShell","执行本地命令"),
                                ("mcp__secret__Read","调用了工具"),("Read secret","调用了工具")] {
            try toolStep(#"{"toolName":"\#(name)","input":{"command":"secret","text":"secret"}}"#,expected)
        }
        try toolStep("secret","调用了工具")
        try toolStep(#"{"input":{"toolName":"Read"},"name":"Grep"}"#,"调用了工具")
        try toolStep(#"{"toolName":["Read"],"input":"secret"}"#,"调用了工具")
        try toolStep(#"{"toolName":"Read","result":"secret"}"#,"收到了工具结果",role:"tool_result")
        try toolStep(#"{"toolName":"Bash","input":{"command":"secret test"}}"#,"执行本地命令")
        print("PASS Cindy tool categories, private arguments, unknown names and untrusted result bodies")
        // A stale request in a previous installation must not override a newer snapshot.
        let legacyDir=pluginRoot.appendingPathComponent("_root__studio-status")
        try FileManager.default.createDirectory(at:legacyDir,withIntermediateDirectories:true)
        let legacy=legacyDir.appendingPathComponent("status.json")
        try publish(approvals:1,age:1)
        try FileManager.default.moveItem(at:statusFile,to:legacy)
        try waiting("approval")
        try publish(settled:2002)
        try check("working")
        now=2003
        try publish(approvals:2,inputs:1)
        try waiting("approval")
        precondition(source.bridgeOnline && source.note.isEmpty)
        try Data(contentsOf:statusFile).write(to:legacy,options:.atomic)
        try publish(settled:2002,age:1)
        try waiting("approval") // latest wins even when the legacy location is newer
        try publish(settled:2003)
        try check("working") // current location wins ties
        try FileManager.default.removeItem(at:legacy)
        try FileManager.default.removeItem(at:statusFile)
        try publish(approvals:1,unified:true)
        try waiting("approval")
        precondition(source.bridgeOnline)
        // The combined plugin starts with an empty status file. An existing
        // approval and its eventual settlement still reach the same employee.
        try publish(approvals:1,age:1)
        try publish(empty:true,unified:true)
        try waiting("approval")
        try publish(settled:2003)
        try check("working")
        // A newer legacy heartbeat cannot resurrect a settled approval or
        // replace an in-progress combined request, even for the same session.
        try publish(approvals:1)
        try publish(inputs:1,age:1,unified:true)
        try waiting("input")
        try publish(settled:2002,age:1,unified:true)
        try check("working")
        try publish(approvals:1,asked:2003)
        try waiting("approval") // actually new request, unlike a heartbeat
        try publish(settled:2003,unified:true)
        try check("working")
        try publish(empty:true,unified:true,dropped:2003)
        try check("working") // no reuse after lost events
        try publish(approvals:1,start:1900,asked:1999)
        try publish(empty:true,unified:true)
        try check("working") // previous turn
        try publish(approvals:1)
        try publish(inputs:1,age:46,unified:true)
        try waiting("approval")
        try Data("{}".utf8).write(to:combinedFile,options:.atomic)
        try waiting("approval")
        try FileManager.default.removeItem(at:combinedFile)
        try publish(approvals:1,inputs:1)
        try waiting("approval")
        try publish(inputs:1)
        try waiting("input")
        try publish(approvals:1)
        try waiting("approval")
        now=2050
        try check("unknown") // disconnected while waiting
        precondition(!source.bridgeOnline)
        try publish(approvals:1)
        try waiting("approval")
        try publish(settled:2048)
        try check("working") // end is not evidence of success
        try publish(settled:2048,terminal:2049,reason:"interrupted")
        try check("aborted")
        try publish(settled:2048,terminal:2049,reason:"error")
        try check("failed")
        // The next turn reuses the same session but not its old approvals.
        now=2102
        execute("""
            UPDATE sessions SET active_turn_started_at=2100000,last_turn_ended_at=2049000,
              updated_at=2100000 WHERE id='sid';
            INSERT INTO messages VALUES('turn4','sid','client4','user','secret','{"delivery":"turn"}',2100000,NULL,NULL);
            """)
        try publish(approvals:1)
        try check("working")
        now=2104
        execute("""
            UPDATE sessions SET last_turn_ended_at=2103000 WHERE id='sid';
            INSERT INTO messages VALUES('plan','sid','plan4','assistant','secret',
              '{"replyToClientId":"client4","turnCompleted":true}',2103000,NULL,NULL);
            """)
        try publish(start:2100,asked:0,terminal:2103,reason:"completed")
        try check("working") // brief grace for a following plan review
        now=2105
        try publish(approvals:1,start:2100,asked:2104,terminal:2103,reason:"completed")
        try waiting("approval")
        now=2105+2*86400
        try publish(approvals:1,start:2100,asked:2104,terminal:2103,reason:"completed")
        try waiting("approval") // still pending outside the normal 24h window
        execute("UPDATE sessions SET updated_at=\(Int(now)*1000) WHERE id='sid'")
        try publish(start:2100,asked:2104,settled:Int(now),terminal:2103,reason:"completed")
        try check("unknown") // no approval verdict, no delivery from an old plan
        let replyAt=Int(now)+10
        now=Double(replyAt)+6
        execute("""
            UPDATE sessions SET last_turn_ended_at=\(replyAt*1000) WHERE id='sid';
            INSERT INTO messages VALUES('final4','sid','ok4','assistant','secret',
              '{"replyToClientId":"client4","turnCompleted":true}',\(replyAt*1000),NULL,NULL);
            """)
        try publish(start:2100,asked:2104,settled:replyAt-10,terminal:replyAt,reason:"completed")
        try check("done")
        try check("done")
        // A long-running tool on its own never becomes an approval request.
        let next=Int(now)+1
        now=Double(next)+1
        try publish(empty:true)
        execute("""
            UPDATE sessions SET active_turn_started_at=\(next*1000) WHERE id='sid';
            INSERT INTO messages VALUES('turn5','sid','client5','user','secret','{"delivery":"turn"}',\(next*1000),NULL,NULL);
            INSERT INTO messages VALUES('use5','sid','tool5','tool_use','secret',
              '{"replyToClientId":"client5"}',\(next*1000+10),NULL,'otherTool');
            """)
        try check("working")
        // A request may arrive many minutes into a tool run, then resolve quickly.
        now=Double(next)+583
        try publish(approvals:1,start:next,asked:next+582,offsetMS:227)
        try waiting("approval")
        let waitingRows=try source.snapshot()
        now+=10
        try publish(start:next,asked:next+582,settled:next+592,offsetMS:227)
        try check("working")
        let resumedRows=try source.snapshot()
        now+=130
        try check("unknown")
        let questionAt=Int(now)
        execute("""
            INSERT INTO messages VALUES('ask5','sid','question','ask_user','{"status":"pending"}',
              '{"replyToClientId":"client5"}',\(questionAt*1000),NULL,NULL);
            """)
        for i in 1...14 {
            execute("""
                INSERT INTO messages VALUES('result\(i)','sid','reply\(i)','tool_result','secret',
                  '{"replyToClientId":"client5"}',\(questionAt*1000+i),NULL,NULL);
                """)
        }
        now+=2*86400
        try waiting("input")
        execute("UPDATE messages SET content='{\"status\":\"answered\"}' WHERE id='ask5'")
        try check("unknown")
        try Data("{}".utf8).write(to:statusFile)
        try check("unknown")
        precondition(!source.bridgeOnline)
        execute("""
            UPDATE sessions SET updated_at=\(Int(now)*1000),last_turn_ended_at=\(Int(now)*1000) WHERE id='sid';
            INSERT INTO messages VALUES('cancelled','sid','cancel','ask_user','{"status":"cancelled"}',
              '{"replyToClientId":"client5"}',\(Int(now)*1000-1),NULL,NULL);
            """)
        try check("aborted")
        // A plugin task backed by a shared model still looks like a local
        // desktop task. Its matching invitation, not the project or title,
        // owns the whole turn including any associated assistants.
        let sent=Int(now)
        execute("""
            INSERT INTO sessions(id,title,project_dir,updated_at,active_turn_started_at)
              VALUES('consult','模拟对话','/项目/A',\(sent*1000),\(sent*1000));
            INSERT INTO messages VALUES('q','consult','client-q','user','secret',
              '{"delivery":"turn"}',\(sent*1000),NULL,NULL);
            INSERT INTO messages VALUES('call','consult','tool-q','tool_use','secret',
              '{"replyToClientId":"client-q"}',\(sent*1000+1),NULL,'consult-tool');
            INSERT INTO subagent_runs VALUES('guest-helper','consult','consult-tool','running',
              \(sent*1000+2),\(sent*1000+3),NULL,NULL,NULL,'协作');
            """)
        now+=1
        try check("aborted",3)
        let relative="_ns__local__studio-discussion/meeting-tasks.json"
        let registry=pluginRoot.appendingPathComponent(relative)
        let otherDigest=SHA256.hash(data:Data("elsewhere".utf8)).prefix(10).map{String(format:"%02x",$0)}.joined()
        let other=root.appendingPathComponent("owners/"+otherDigest+"/ghost-fs/"+relative)
        for path in [registry,other] {
            try FileManager.default.createDirectory(at:path.deletingLastPathComponent(),withIntermediateDirectories:true)
        }
        func index(_ time:Double,version:Int=1) throws -> Data {
            try JSONSerialization.data(withJSONObject:["version":version,"tasks":[["id":"consult","at":time]]])
        }
        let valid=try index(Double(sent)-0.5)
        try valid.write(to:other)
        try check("aborted",3) // a different owner must not suppress this account
        try FileManager.default.createSymbolicLink(at:registry,withDestinationURL:other)
        try check("aborted",3)
        try FileManager.default.removeItem(at:registry)
        for invalid in [Data("{".utf8),try index(now,version:2),try index(now+60),
                        try index(now-180000),try index(now-120),valid+Data(repeating:32,count:300_000)] {
            try invalid.write(to:registry,options:.atomic)
            try check("aborted",3)
        }
        try valid.write(to:registry,options:.atomic)
        try check("aborted") // hides both the registered turn and its helper
        precondition(source.taskPrompt(id:"consult",turn:"q")==nil)
        execute("""
            UPDATE sessions SET last_turn_ended_at=\((sent+2)*1000) WHERE id='consult';
            INSERT INTO messages VALUES('answer','consult','result-q','assistant','secret',
              '{"replyToClientId":"client-q","turnCompleted":true}',\((sent+2)*1000),NULL,NULL);
            """)
        now+=4
        try check("aborted") // completion is not a second delivery
        now+=2
        execute("""
            UPDATE sessions SET active_turn_started_at=\(Int(now)*1000) WHERE id='consult';
            INSERT INTO messages VALUES('personal','consult','follow-up','user','用户接手',
              '{"delivery":"turn"}',\(Int(now)*1000),NULL,NULL);
            """)
        try check("aborted",2) // even an immediate user takeover remains visible
        precondition(source.taskPrompt(id:"consult",turn:"q")==nil)
        precondition(source.taskPrompt(id:"consult",turn:"personal")=="用户接手")
        // A plugin-created project remains identifiable on later user turns.
        let pluginMeta=#"{"delivery":"turn","sourcePlugin":{"pluginId":"_ns__local__studio-discussion"}}"#
        let t=Int(now)*1000
        execute("""
            INSERT INTO sessions(id,title,source,project_dir,updated_at,active_turn_started_at,last_turn_ended_at)
              VALUES ('project-task','派工测试','plugin','/项目/A',\(t),\(t-2),\(t));
            INSERT INTO messages VALUES('first','project-task','c1','user','接手任务','\(pluginMeta)',\(t-4),NULL,NULL);
            INSERT INTO messages VALUES('first-done','project-task','a1','assistant','第一轮',
              '{"replyToClientId":"c1","turnCompleted":true}',\(t-3),NULL,NULL);
            INSERT INTO messages VALUES('follow','project-task','c2','user','继续','{"delivery":"turn"}',\(t-2),NULL,NULL);
            INSERT INTO messages VALUES('follow-done','project-task','a2','assistant','第二轮',
              '{"replyToClientId":"c2","turnCompleted":true}',\(t),NULL,NULL);
            """)
        try check("aborted",2) // legacy schemas lack parent and worker fields
        execute("""
            ALTER TABLE sessions ADD parent_session_id TEXT;
            ALTER TABLE sessions ADD orca_role TEXT;
            ALTER TABLE sessions ADD created_by_session TEXT;
            ALTER TABLE sessions ADD archived_at INTEGER;
            CREATE TABLE bot_session_links(session_id TEXT);
            CREATE TABLE session_imports(session_id TEXT);
            """)
        let projected=try source.snapshot().first{$0["id"] as? String=="project-task"}
        precondition(projected?["state"] as? String=="done" && projected?["turn"] as? String=="follow")
        precondition(source.taskPrompt(id:"project-task",turn:"follow")=="继续")
        let preview=source.profile(id:"project-task",turn:"first",allows:{$0=="/项目/A"})
        precondition((preview?["messages"] as? [[String:Any]])?.first?["text"] as? String=="第一轮")
        let transcript=try source.read(id:"project-task",turn:"follow")
        precondition((transcript["messages"] as? [[String:Any]])?.last?["text"] as? String=="第二轮")
        for restriction in ["workspace_kind='dialogue'","parent_session_id='parent'","orca_role='worker'",
                            "created_by_session='parent'","archived_at=1",
                            "remote_host_id='elsewhere'","project_dir=NULL"] {
            execute("UPDATE sessions SET \(restriction) WHERE id='project-task'")
            try check("aborted",2)
            precondition(source.taskPrompt(id:"project-task",turn:"follow")==nil)
            precondition((try? source.read(id:"project-task",turn:"first"))==nil)
            execute("""
                UPDATE sessions SET workspace_kind='project',parent_session_id=NULL,orca_role=NULL,
                   remote_host_id=NULL,project_dir='/项目/A',created_by_session=NULL,archived_at=NULL WHERE id='project-task'
                """)
        }
        for table in ["bot_session_links","session_imports"] {
            execute("INSERT INTO \(table) VALUES('project-task')")
            try check("aborted",2)
            execute("DELETE FROM \(table)")
        }
        execute("""
            UPDATE messages SET agent_meta='{"delivery":"turn","sourcePlugin":{"pluginId":"elsewhere"}}' WHERE id='first';
            UPDATE messages SET agent_meta='\(pluginMeta)' WHERE id='follow';
            UPDATE sessions SET cleared_at=\(t-3) WHERE id='project-task';
            """)
        try check("aborted",2) // targeting another plugin's task does not transfer ownership
        precondition(source.profile(id:"project-task",turn:"follow",allows:{_ in true})==nil)
        print("PASS Cindy project dispatch, follow-up, first-input attribution and guest exclusion")
        print("PASS Cindy scoped current user prompt, text-only 2048 limit, visibility, guest exclusion and takeover")
        print("PASS Cindy shared task deduplication, owner isolation, malformed/stale/symlink index and takeover")
        print("PASS Cindy grouping, user input, child, follow-up, privacy, local/legacy bridge selection, late and parallel approvals, expiry, interruption, delayed plan review, stale activity")
        return (waitingRows,resumedRows)
    }
}
