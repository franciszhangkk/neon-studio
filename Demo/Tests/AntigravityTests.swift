import Foundation
import SQLite3

@main
struct AntigravityTests {
    static func navigation() throws {
        let root=URL(fileURLWithPath:"/private/tmp/ag-navigation-"+UUID().uuidString)
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true)
        defer {try? FileManager.default.removeItem(at:root)}
        let file=root.appendingPathComponent("conversation_summaries.db")
        let parent=UUID().uuidString.lowercased(),child=UUID().uuidString.lowercased(),nested=UUID().uuidString.lowercased()
        let project=UUID().uuidString.lowercased(),other=UUID().uuidString.lowercased()
        func sql(_ query:String) {
            var db:OpaquePointer?
            precondition(sqlite3_open(file.path,&db)==SQLITE_OK)
            defer{sqlite3_close(db)}
            precondition(sqlite3_exec(db,query,nil,nil,nil)==SQLITE_OK)
        }
        sql("""
            CREATE TABLE conversation_summaries(conversation_id TEXT,project_id TEXT,source TEXT DEFAULT '',
                parent_conversation_id TEXT DEFAULT '',nesting_depth INTEGER DEFAULT 0,
                workspace_uris TEXT DEFAULT '["file:///tmp/a%20project"]');
            CREATE TABLE conversations_fts(conversation_id TEXT,chunk_index INTEGER,archived INTEGER);
            INSERT INTO conversation_summaries(conversation_id,project_id) VALUES ('\(parent)','\(project)');
            INSERT INTO conversation_summaries(conversation_id,project_id,parent_conversation_id,nesting_depth)
                VALUES ('\(child)','\(project)','\(parent)',1),('\(nested)','\(project)','\(child)',2);
            INSERT INTO conversations_fts VALUES ('\(parent)',-1,0);
            """)
        let source=AntigravitySource(home:root)
        let expected=AntigravitySource.Navigation(project:project,conversation:parent,folder:"/tmp/a project")
        let before=try Data(contentsOf:file)
        for id in [parent,child,nested] {
            let resolved=try source.navigation(id:id)
            precondition(resolved==expected)
        }
        let after=try Data(contentsOf:file)
        precondition(before==after,"Opening must not change host records")
        func refused(_ id:String=child) {
            precondition((try? source.navigation(id:id))==nil)
        }
        for invalid in ["",parent.uppercased(),"antigravity:"+parent,"../"+parent,other] {refused(invalid)}
        sql("UPDATE conversations_fts SET archived=1")
        refused();refused(parent)
        sql("UPDATE conversations_fts SET archived=0")
        for mutation in ["source='CLI'","nesting_depth=1","project_id='bad'",
                         "workspace_uris='[]'","workspace_uris='[\"file://remote/tmp/a\"]'",
                         "workspace_uris='[\"https://example.com/a\"]'",
                         "workspace_uris='[\"file:///tmp/a?project=x\"]'",
                         "parent_conversation_id='\(nested)'"] {
            sql("UPDATE conversation_summaries SET \(mutation) WHERE conversation_id='\(parent)'")
            refused()
            sql("UPDATE conversation_summaries SET source='',nesting_depth=0,project_id='\(project)',workspace_uris='[\"file:///tmp/a%20project\"]',parent_conversation_id='' WHERE conversation_id='\(parent)'")
        }
        sql("UPDATE conversation_summaries SET project_id='\(other)' WHERE conversation_id='\(child)'")
        refused()
        sql("UPDATE conversation_summaries SET project_id='\(project)',parent_conversation_id='\(other)' WHERE conversation_id='\(child)'")
        refused()
        sql("UPDATE conversation_summaries SET parent_conversation_id='\(parent)' WHERE conversation_id='\(child)'")
        sql("INSERT INTO conversation_summaries SELECT * FROM conversation_summaries WHERE conversation_id='\(parent)'")
        refused()
        print("PASS Antigravity navigation: exact project, main/nested helper, archive/cycle/missing/duplicate rejection, metadata-only read")
    }
    static func main() throws {
        if CommandLine.arguments.contains("--live") {
            let t=Date()
            let ag=AntigravitySource()
            let rows=try ag.snapshot()
            let states=Dictionary(grouping:rows){$0["state"] as? String ?? "unknown"}.mapValues{$0.count}
            print("Antigravity real poll, visible:",rows.count,"states:",states,"note:",ag.note,"ms:",Int(Date().timeIntervalSince(t)*1000))
            let root=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(".gemini/antigravity")
            // Re-evaluate existing snapshots at their own modification time.
            // No titles or user/assistant bodies are fetched by this probe.
            var db:OpaquePointer?, q:OpaquePointer?
            defer{sqlite3_finalize(q);sqlite3_close(db)}
            let index=root.appendingPathComponent("conversation_summaries.db").absoluteString+"?mode=ro&immutable=1"
            guard sqlite3_open_v2(index,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI,nil)==SQLITE_OK,
                sqlite3_prepare_v2(db,"SELECT DISTINCT (julianday(last_modified_time)-2440587.5)*86400.0 FROM conversation_summaries WHERE source='' ORDER BY 1 DESC LIMIT 10",-1,&q,nil)==SQLITE_OK else{throw AntigravitySource.Failure.index}
            var found=[String:[String:Any]]()
            while sqlite3_step(q)==SQLITE_ROW {
                let stamp=sqlite3_column_double(q,0)
                let sample=AntigravitySource(now:{stamp})
                for r in try sample.snapshot() {
                    if let id=r["id"] as? String,let at=r["at"] as? Double,abs(at-stamp)<599 {found[id]=r}
                }
            }
            let mapped=found.values.filter{($0["project"] as? String)?.hasPrefix("/")==true}
            let state=Dictionary(grouping:found.values){$0["state"] as? String ?? "nil"}.mapValues{$0.count}
            print("Historical metadata only, unique:",found.count,"mapped:",mapped.count,"states:",state)
            return
        }
        try navigation()
        let root=URL(fileURLWithPath:"/private/tmp").appendingPathComponent("ag-fixture-"+UUID().uuidString)
        let folder=root.appendingPathComponent("conversations")
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true)
        defer{try? FileManager.default.removeItem(at:root)}
        let index=root.appendingPathComponent("conversation_summaries.db")
        let id=UUID().uuidString,cid=UUID().uuidString,other=UUID().uuidString
        let mainFile=folder.appendingPathComponent(id+".db"),childFile=folder.appendingPathComponent(cid+".db")
        func sql(_ file:URL,_ query:String){
            var db:OpaquePointer?
            defer{sqlite3_close(db)}
            precondition(sqlite3_open(file.path,&db)==SQLITE_OK)
            var err:UnsafeMutablePointer<CChar>?
            if sqlite3_exec(db,query,nil,nil,&err) != SQLITE_OK {
                fatalError(err.map{String(cString:$0)} ?? "SQLite error")
            }
        }
        sql(index,"""
          CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT DEFAULT '示例会话',workspace_uris TEXT DEFAULT '["file:///tmp/agent%20project"]',
            source TEXT DEFAULT '',status TEXT DEFAULT 'CASCADE_RUN_STATUS_RUNNING',parent_conversation_id TEXT DEFAULT '',
            step_count INTEGER DEFAULT 2,last_user_input_step_index INTEGER DEFAULT 0,not_fully_idle NUMERIC DEFAULT 0,killed NUMERIC DEFAULT 0,
            last_modified_time DATETIME DEFAULT '2026-12-17 05:48:15.472602+00:00',last_user_input_time DATETIME DEFAULT '2026-12-17 05:48:13.472602+00:00');
          CREATE VIRTUAL TABLE conversations_fts USING fts5(conversation_id UNINDEXED,chunk_index UNINDEXED,chunk_first_step UNINDEXED,
            archived UNINDEXED,user_step_byte_offsets UNINDEXED,agent_step_byte_offsets UNINDEXED,user_body,agent_body);
          INSERT INTO conversation_summaries(conversation_id) VALUES ('\(id)');
          INSERT INTO conversation_summaries(conversation_id,parent_conversation_id,workspace_uris,last_user_input_step_index) VALUES ('\(cid)','\(id)','',-1);
          INSERT INTO conversation_summaries(conversation_id,source) VALUES ('\(other)','CORTEX_TRAJECTORY_SOURCE_CLI');
          INSERT INTO conversations_fts VALUES ('\(id)',-1,0,0,'','','','');
          """)
        let stepSQL="CREATE TABLE steps(idx INTEGER PRIMARY KEY,step_type INTEGER,status INTEGER,metadata BLOB);"
        sql(mainFile,stepSQL+"INSERT INTO steps VALUES(0,14,3,NULL),(1,15,8,NULL);")
        sql(childFile,stepSQL+"INSERT INTO steps VALUES(0,101,3,NULL),(1,15,2,NULL);")
        let clock=DateComponents(calendar:Calendar(identifier:.gregorian),timeZone:TimeZone(secondsFromGMT:0),year:2026,month:12,day:17,hour:5,minute:48,second:16).date!.timeIntervalSince1970
        let ag=AntigravitySource(home:root,now:{clock})
        func row(_ who:String,_ taskState:String,_ turn:String="0",approval:Bool=false,line:UInt = #line)throws{
            let rows=try ag.snapshot()
            guard let r=rows.first(where:{$0["id"] as? String==who}) else{fatalError("missing row")}
            precondition(r["state"] as? String==taskState,"Expected \(taskState) on line \(line), got \(r["state"] ?? "missing")")
            precondition((r["waitingKind"] as? String) == (approval ? "approval" : nil))
            if approval { precondition(r["step"] as? String=="等待授权") }
            precondition(r["turn"] as? String==turn)
            precondition(r["parent"] as? String==(who==id ? "":id))
            precondition(r["project"] as? String=="/tmp/agent project")
            precondition(JSONSerialization.isValidJSONObject(rows))
            precondition(rows.count==2)
        }
        try row(id,"working");try row(cid,"working")
        // A lead may be IDLE while its delegated worker continues. Both the
        // 120-second activity window and the 600-second discovery window have
        // elapsed here. Exercise warm polling and a freshly restarted app.
        sql(index,"""
            UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE',not_fully_idle=1,
                last_modified_time='2026-12-17 05:30:00+00:00',last_user_input_time='2026-12-17 05:29:00+00:00'
                WHERE conversation_id='\(id)';
            """)
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=1")
        func delegated(_ reader:AntigravitySource,childState:String="working",line:UInt = #line) throws {
            let rows=try reader.snapshot()
            precondition(rows.count==2,"Delegation lost at line \(line): \(rows)")
            let lead=rows.first{$0["id"] as? String==id}!,helper=rows.first{$0["id"] as? String==cid}!
            precondition(lead["state"] as? String=="working" && lead["step"] as? String=="等待子助手")
            precondition(lead["turn"] as? String=="0" && helper["parent"] as? String==id)
            precondition(helper["state"] as? String==childState && helper["project"] as? String=="/tmp/agent project")
        }
        func absentDelegation() throws {
            let rows=try ag.snapshot()
            precondition(rows.isEmpty)
        }
        try delegated(ag)
        try delegated(AntigravitySource(home:root,now:{clock}))
        // A background tool can precede a completed planner reply. IDLE plus
        // not_fully_idle and an unfinished tool in this turn remains working,
        // even after the activity timeout and on a cold app start.
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE',not_fully_idle=1,step_count=4,last_modified_time='2026-12-17 05:30:00+00:00' WHERE conversation_id='\(cid)'")
        sql(childFile,"UPDATE steps SET status=3 WHERE idx=1; INSERT INTO steps VALUES(2,132,2,NULL),(3,15,3,NULL)")
        try delegated(AntigravitySource(home:root,now:{clock}))
        sql(childFile,"UPDATE steps SET status=3 WHERE idx=2")
        try absentDelegation() // a busy flag alone is not enough
        sql(childFile,"UPDATE steps SET status=2 WHERE idx=2")
        sql(index,"UPDATE conversation_summaries SET not_fully_idle=0 WHERE conversation_id='\(cid)'")
        try absentDelegation() // a stale pending header cannot revive a finished child
        sql(index,"UPDATE conversation_summaries SET not_fully_idle=1 WHERE conversation_id='\(cid)'")
        for terminal in [6,7,12] {
            sql(childFile,"UPDATE steps SET status=\(terminal) WHERE idx=3")
            try absentDelegation()
        }
        sql(childFile,"DELETE FROM steps WHERE idx>=2; UPDATE steps SET status=2 WHERE idx=1")
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING',not_fully_idle=0,step_count=2,last_modified_time='2026-12-17 05:48:15.472602+00:00' WHERE conversation_id='\(cid)'")
        // Near the timeout, the ordinary activity row needs the same state.
        sql(index,"UPDATE conversation_summaries SET last_modified_time='2026-12-17 05:47:00+00:00' WHERE conversation_id='\(id)'")
        try delegated(AntigravitySource(home:root,now:{clock}))
        sql(index,"UPDATE conversation_summaries SET last_modified_time='2026-12-17 05:30:00+00:00' WHERE conversation_id='\(id)'")
        sql(childFile,"UPDATE steps SET status=9 WHERE idx=1")
        try delegated(ag,childState:"waiting")
        for terminal in [3,6,7] {
            sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE' WHERE conversation_id='\(cid)'")
            sql(childFile,"UPDATE steps SET status=\(terminal) WHERE idx=1")
            let stopped=try ag.snapshot()
            precondition(stopped.isEmpty,"A finished/failed/cancelled child must not retain an idle lead")
        }
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING' WHERE conversation_id='\(cid)'")
        sql(childFile,"UPDATE steps SET status=2 WHERE idx=1")
        // A newer parent turn cannot inherit a worker from the previous turn.
        sql(index,"UPDATE conversation_summaries SET last_user_input_time='2026-12-17 05:49:00+00:00' WHERE conversation_id='\(id)'")
        try absentDelegation()
        sql(index,"UPDATE conversation_summaries SET last_user_input_time='2026-12-17 05:29:00+00:00' WHERE conversation_id='\(id)'")
        // Index/step disagreement, unreadable parents, archives and cycles
        // must still fail closed, even when the descendant reports RUNNING.
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=4 WHERE conversation_id='\(id)'")
        try absentDelegation()
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=0 WHERE conversation_id='\(id)'")
        let savedParent=try Data(contentsOf:mainFile)
        try Data("invalid SQLite".utf8).write(to:mainFile)
        try absentDelegation()
        precondition(!ag.note.isEmpty)
        try savedParent.write(to:mainFile)
        sql(index,"UPDATE conversations_fts SET archived=1 WHERE chunk_index=-1")
        try absentDelegation()
        sql(index,"UPDATE conversations_fts SET archived=0 WHERE chunk_index=-1")
        sql(index,"UPDATE conversation_summaries SET parent_conversation_id='\(cid)' WHERE conversation_id='\(id)'")
        try absentDelegation()
        sql(index,"UPDATE conversation_summaries SET parent_conversation_id='' WHERE conversation_id='\(id)'")
        try delegated(ag)
        let intermediate=UUID().uuidString
        sql(index,"""
            INSERT INTO conversation_summaries(conversation_id,parent_conversation_id,status,last_modified_time)
                VALUES ('\(intermediate)','\(id)','CASCADE_RUN_STATUS_IDLE','2026-12-17 05:30:00+00:00');
            UPDATE conversation_summaries SET parent_conversation_id='\(intermediate)' WHERE conversation_id='\(cid)';
            """)
        try delegated(AntigravitySource(home:root,now:{clock}))
        sql(index,"DELETE FROM conversation_summaries WHERE conversation_id='\(intermediate)'")
        try absentDelegation() // no fabricated root for a broken ancestor chain
        sql(index,"UPDATE conversation_summaries SET parent_conversation_id='\(id)' WHERE conversation_id='\(cid)'")
        sql(index,"""
            UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING',not_fully_idle=0,
                last_modified_time='2026-12-17 05:48:15.472602+00:00',last_user_input_time='2026-12-17 05:48:13.472602+00:00'
                WHERE conversation_id='\(id)';
            """)
        sql(mainFile,"UPDATE steps SET status=8 WHERE idx=1")
        precondition(ag.taskPrompt(id:id,turn:"0")==nil) // no indexed user text yet
        // The summary index can trail the step database during a real MCP
        // call. Only fresh timestamped pending tools identify the newer turn.
        func stamp(_ seconds:Int)->String {
            var value=seconds,bytes=[UInt8]()
            while value>=128 {bytes.append(UInt8(value & 127)|128);value >>= 7}
            bytes.append(UInt8(value))
            let payload=[UInt8(8)]+bytes+[16,0]
            return ([UInt8(10),UInt8(payload.count)]+payload).map{String(format:"%02x",$0)}.joined()
        }
        func rejectedLag() throws {
            let snapshot=try ag.snapshot()
            precondition(snapshot.allSatisfy{$0["id"] as? String != id})
        }
        let fresh=stamp(Int(clock))
        sql(mainFile,"INSERT INTO steps VALUES(2,14,3,X'\(fresh)'),(3,132,2,X'\(fresh)');")
        let lagging=try ag.snapshot().first{$0["id"] as? String==id}
        precondition(lagging?["turn"] as? String=="2" && lagging?["state"] as? String=="working")
        precondition(ag.taskPrompt(id:id,turn:"2")==nil) // text still requires its own index
        let reopened=AntigravitySource(home:root,now:{clock})
        let sameTurn=try reopened.snapshot().first{$0["id"] as? String==id}
        precondition(sameTurn?["turn"] as? String=="2")
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=2 WHERE conversation_id='\(id)'")
        let caughtUp=try reopened.snapshot().first{$0["id"] as? String==id}
        precondition(caughtUp?["turn"] as? String=="2") // catching up cannot create a new epoch/turn
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=0 WHERE conversation_id='\(id)'")
        for terminal in [3,6,7,12] {
            sql(mainFile,"UPDATE steps SET status=\(terminal) WHERE idx=3")
            try rejectedLag()
        }
        sql(mainFile,"UPDATE steps SET status=2 WHERE idx=3")
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=4 WHERE conversation_id='\(id)'")
        try rejectedLag()
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=0 WHERE conversation_id='\(id)'")
        for invalid in ["NULL","X'626164'","X'\(stamp(Int(clock)-180))'","X'\(stamp(Int(clock)+120))'"] {
            sql(mainFile,"UPDATE steps SET metadata=\(invalid) WHERE idx=2")
            try rejectedLag()
        }
        sql(mainFile,"DELETE FROM steps WHERE idx>=2")
        // Synthetic step headers only. An untyped tool, a proposal or a
        // status check cannot inherit the operation from the previous step.
        let phases:[(Int,String)] = [
            (7,"搜索文件"),(25,"搜索文件"),(73,"搜索文件"),(8,"读取文件"),(47,"读取文件"),
            (129,"读取文件"),(21,"执行本地命令"),(112,"执行本地命令"),(31,"读取资料"),
            (67,"读取资料"),(33,"查找资料"),(86,"更新文件"),(126,"更新文件"),
            (107,"运行测试"),(127,"协调助手"),(38,"处理工具步骤"),(132,"处理工具步骤"),
            (24,"更新任务进度"),(28,"更新任务进度"),(4000,"更新任务进度")
        ]
        for (kind,expected) in phases {
            sql(mainFile,"UPDATE steps SET step_type=\(kind),metadata=CAST('read_file' AS BLOB) WHERE idx=1")
            let task=try ag.snapshot().first { $0["id"] as? String==id }
            precondition(task?["state"] as? String=="working" && task?["step"] as? String==expected)
            precondition((task?["log"] as? [[String:Any]])?.last?["step"] as? String==expected)
        }
        sql(mainFile,"UPDATE steps SET step_type=15,metadata=NULL WHERE idx=1")
        // Desktop writes an entire batch ahead of execution. The Allow dialog
        // was on tool 191 while 192 already existed with status 1.
        var writer:OpaquePointer?
        precondition(sqlite3_open(mainFile.path,&writer)==SQLITE_OK)
        precondition(sqlite3_exec(writer,"PRAGMA journal_mode=WAL",nil,nil,nil)==SQLITE_OK)
        sql(index,"UPDATE conversation_summaries SET step_count=193,last_user_input_step_index=-1,not_fully_idle=1 WHERE conversation_id='\(id)'")
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=1; INSERT INTO steps VALUES(191,132,9,NULL),(192,132,1,NULL)")
        precondition(FileManager.default.fileExists(atPath:mainFile.path+"-wal"))
        try row(id,"waiting",approval:true)
        let delayed=AntigravitySource(home:root,now:{clock+360})
        let delayedRows=try delayed.snapshot()
        precondition(delayedRows.first(where:{$0["id"] as? String==id})?["waitingKind"] as? String=="approval")
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=191")
        try row(id,"working")
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=192")
        try row(id,"working")
        // Two requests, one older than the five visible log entries.
        sql(mainFile,"INSERT INTO steps VALUES(180,132,9,NULL),(181,132,3,NULL),(182,132,3,NULL),(183,132,3,NULL),(184,132,3,NULL); UPDATE steps SET status=9 WHERE idx=192")
        try row(id,"waiting",approval:true)
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=192")
        try row(id,"waiting",approval:true)
        sql(index,"UPDATE conversation_summaries SET killed=1 WHERE conversation_id='\(id)'")
        try row(id,"aborted")
        sql(index,"UPDATE conversation_summaries SET killed=0,step_count=2,last_user_input_step_index=0,not_fully_idle=0 WHERE conversation_id='\(id)'")
        sql(mainFile,"UPDATE steps SET status=6 WHERE idx=192")
        try row(id,"aborted")
        sql(mainFile,"DELETE FROM steps WHERE idx>1")
        precondition(sqlite3_close(writer)==SQLITE_OK)
        sql(childFile,"INSERT INTO steps VALUES(2,132,9,NULL),(3,132,2,NULL)")
        try row(cid,"waiting",approval:true)
        try row(id,"working")
        sql(childFile,"DELETE FROM steps WHERE idx>1")
        sql(childFile,"UPDATE steps SET status=9 WHERE idx=1")
        try row(cid,"waiting")
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE'")
        sql(childFile,"UPDATE steps SET status=3 WHERE idx=1")
        try row(cid,"done")
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=1")
        try row(id,"activity")
        sql(index,"INSERT INTO conversations_fts VALUES ('\(id)',0,0,0,'[[0,0]]',CAST('[[1,0]]' AS BLOB),'问题','回答')")
        try row(id,"done")
        precondition(ag.taskPrompt(id:id,turn:"0")=="问题")
        sql(index,"UPDATE conversation_summaries SET killed=1 WHERE conversation_id='\(id)'")
        try row(id,"aborted")
        sql(index,"UPDATE conversation_summaries SET killed=0 WHERE conversation_id='\(id)'")
        sql(mainFile,"UPDATE steps SET status=7 WHERE idx=1")
        try row(id,"failed")
        sql(mainFile,"UPDATE steps SET status=3 WHERE idx=1; INSERT INTO steps VALUES(2,14,3,NULL),(3,15,3,NULL)")
        sql(index,"""
            UPDATE conversation_summaries SET step_count=4,last_user_input_step_index=2 WHERE conversation_id='\(id)';
            UPDATE conversations_fts SET user_body='问题下一轮',agent_body='回答已完成',
                user_step_byte_offsets='[[0,0],[2,6]]',agent_step_byte_offsets='[[1,0],[3,6]]' WHERE chunk_index=0;
            """)
        try row(id,"done","2")
        sql(mainFile,"UPDATE steps SET step_type=132,status=9 WHERE idx=1")
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_RUNNING' WHERE conversation_id='\(id)'")
        try row(id,"working","2")
        precondition(ag.taskPrompt(id:id,turn:"2")=="下一轮")
        for stale in ["0","1","02","-1","3"] {precondition(ag.taskPrompt(id:id,turn:stale)==nil)}
        precondition(ag.taskPrompt(id:"../fake",turn:"2")==nil)
        let snapshot=try ag.snapshot()
        precondition(!String(describing:snapshot).contains("下一轮"))
        sql(childFile,"UPDATE steps SET step_type=14 WHERE idx=0")
        sql(index,"INSERT INTO conversations_fts VALUES ('\(cid)',0,0,0,'[[0,0]]','','助手输入','')")
        precondition(ag.taskPrompt(id:cid,turn:"0")==nil)
        let long=String(repeating:"🪴",count:2048)
        sql(index,"INSERT INTO conversations_fts VALUES ('\(id)',1,2,0,CAST('[[2,0]]' AS BLOB),'','\(long)不应带出','回复')")
        precondition(ag.taskPrompt(id:id,turn:"2")==long)
        sql(index,"UPDATE conversations_fts SET user_step_byte_offsets='[[2,1]]' WHERE chunk_index=1")
        precondition(ag.taskPrompt(id:id,turn:"2")==nil) // in the middle of a UTF-8 scalar
        sql(index,"UPDATE conversations_fts SET user_step_byte_offsets='[[0,0]]' WHERE chunk_index=1")
        precondition(ag.taskPrompt(id:id,turn:"2")==nil)
        sql(index,"DELETE FROM conversations_fts WHERE chunk_index=1")
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=0 WHERE conversation_id='\(id)'")
        precondition(ag.taskPrompt(id:id,turn:"2")==nil && ag.taskPrompt(id:id,turn:"0")==nil)
        sql(index,"UPDATE conversation_summaries SET last_user_input_step_index=2 WHERE conversation_id='\(id)'")
        sql(index,"UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE' WHERE conversation_id='\(id)'")
        sql(mainFile,"UPDATE steps SET step_type=15,status=3 WHERE idx=1")
        var folders=[String]()
        let response=try ag.read(id:id,turn:"0"){folders.append($0)}
        precondition(folders==["/tmp/agent project"] && !String(describing:response).contains("/tmp/agent"))
        let msgs=response["messages"] as! [[String:Any]]
        precondition(msgs.count==2 && msgs[0]["text"] as? String=="问题" && msgs[1]["text"] as? String=="回答")
        precondition(msgs[1]["final"] as? Bool==true && response["name"] as? String=="示例会话")
        let next=try ag.read(id:id,turn:"2")["messages"] as! [[String:Any]]
        precondition(next.count==2 && next[0]["text"] as? String=="下一轮" && next[1]["text"] as? String=="已完成")
        precondition((try? ag.read(id:cid,turn:"0"))==nil)
        precondition((try? ag.read(id:"../fake",turn:"0"))==nil)
        precondition((try? ag.read(id:id,turn:"1"))==nil)
        sql(index,"UPDATE conversation_summaries SET workspace_uris='[\"file://other/tmp/remote\"]' WHERE conversation_id='\(id)'")
        _ = try ag.read(id:id,turn:"0"){folders.append($0)}
        precondition(folders==["/tmp/agent project"])
        precondition(ag.target(id:id)==nil)
        sql(index,"UPDATE conversations_fts SET archived=1 WHERE chunk_index=-1")
        precondition(ag.taskPrompt(id:id,turn:"2")==nil)
        let archived=try ag.snapshot()
        precondition(archived.isEmpty)
        print("PASS Antigravity desktop, idle delegated parents, cold reopen, nested workers, terminal cleanup, queued Allow, WAL, turn scoping, archives, UTF-8 transcript")
    }
}
