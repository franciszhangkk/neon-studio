import Foundation
import SQLite3

/// Integration fixtures for the ordinary App startup/poll route. No
/// cooperation registry, connector, login, live host or network is involved.
@main
struct SourcesTests {
    static func main() throws {
        let fm=FileManager.default
        // A workspace fixture avoids Foundation/Node disagreeing about the
        // /tmp versus /private/tmp alias on macOS. Production rejects aliases.
        let root=URL(fileURLWithPath:fm.currentDirectoryPath).appendingPathComponent(".build/sources-"+UUID().uuidString)
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:root)}
        let clock=Date().timeIntervalSince1970
        let codex=root.appendingPathComponent(".codex"),cindy=root.appendingPathComponent("cindy")
        let anti=root.appendingPathComponent("antigravity"),deepseek=root.appendingPathComponent(".dsh")
        let project=root.appendingPathComponent("已有项目"),other=root.appendingPathComponent("另一个项目")
        for folder in [codex.appendingPathComponent("sessions"),cindy,anti.appendingPathComponent("conversations"),project,other] {
            try fm.createDirectory(at:folder,withIntermediateDirectories:true)
        }
        let codexMain=UUID().uuidString,codexChild=UUID().uuidString,codexOther=UUID().uuidString
        let antiMain=UUID().uuidString,antiChild=UUID().uuidString
        func sql(_ file:URL,_ query:String) {
            var db:OpaquePointer?
            precondition(sqlite3_open(file.path,&db)==SQLITE_OK)
            defer {sqlite3_close(db)}
            precondition(sqlite3_exec(db,query,nil,nil,nil)==SQLITE_OK,
                         db.map {String(cString:sqlite3_errmsg($0))} ?? "SQLite fixture")
        }
        func jsonl(_ file:URL,_ values:[[String:Any]]) throws {
            try fm.createDirectory(at:file.deletingLastPathComponent(),withIntermediateDirectories:true)
            var data=Data()
            for value in values {data.append(try JSONSerialization.data(withJSONObject:value));data.append(10)}
            try data.write(to:file)
        }
        let timestamp=ISO8601DateFormatter().string(from:Date(timeIntervalSince1970:clock-1))
        let codexIndex=codex.appendingPathComponent("state_5.sqlite")
        sql(codexIndex,"""
          CREATE TABLE threads(id TEXT PRIMARY KEY,cwd TEXT,rollout_path TEXT,thread_source TEXT,archived INTEGER,updated_at INTEGER);
          CREATE TABLE thread_spawn_edges(child_thread_id TEXT PRIMARY KEY,parent_thread_id TEXT,status TEXT);
          """)
        func codexRecord(_ id:String,_ parent:String="",_ folder:URL) throws {
            let file=codex.appendingPathComponent("sessions/"+id+".jsonl")
            try jsonl(file,[["timestamp":timestamp,"type":"event_msg","payload":[
                "type":"task_started","turn_id":id+"-turn","root_turn_id":(parent.isEmpty ? id:parent)+"-turn",
                "last_agent_message":"private-transcript"]]])
            sql(codexIndex,"""
              INSERT INTO threads VALUES('\(id)','\(folder.path)','\(file.path)','\(parent.isEmpty ? "user":"subagent")',0,\(Int(clock)));
              """)
            if !parent.isEmpty {sql(codexIndex,"INSERT INTO thread_spawn_edges VALUES('\(id)','\(parent)','open')")}
        }
        try codexRecord(codexMain,"",project)
        try codexRecord(codexChild,codexMain,project)
        try codexRecord(codexOther,"",other)
        let cindyIndex=cindy.appendingPathComponent("cindy-test.db"),ms=Int((clock-2)*1000)
        sql(cindyIndex,"""
          CREATE TABLE sessions(id TEXT PRIMARY KEY,title TEXT,status TEXT DEFAULT 'active',source TEXT DEFAULT 'desktop',
            hidden_at INTEGER,remote_host_id TEXT,cleared_at INTEGER,workspace_kind TEXT DEFAULT 'project',project_dir TEXT,
            working_dir TEXT,worktree_path TEXT,last_activity_at INTEGER,updated_at INTEGER,user_send_at INTEGER);
          CREATE TABLE messages(id TEXT PRIMARY KEY,session_id TEXT,client_id TEXT,role TEXT,content TEXT,agent_meta TEXT,
            created_at INTEGER,rewind_at INTEGER,tool_use_id TEXT);
          CREATE TABLE subagent_runs(id TEXT PRIMARY KEY,session_id TEXT,parent_tool_use_id TEXT,status TEXT,started_at INTEGER,
            updated_at INTEGER,ended_at INTEGER,rewind_at INTEGER,deleted_at INTEGER,title TEXT);
          CREATE TABLE subagent_transcript_entries(sequence INTEGER PRIMARY KEY,run_id TEXT,entry TEXT);
          INSERT INTO sessions(id,title,project_dir,updated_at) VALUES ('main','private-title','\(project.path)',\(ms+1000));
          INSERT INTO messages VALUES ('prompt','main','client','user','private-transcript','{"delivery":"turn"}',\(ms),NULL,NULL);
          INSERT INTO messages VALUES ('tool','main','tool','tool_use','private-transcript','{"replyToClientId":"client"}',\(ms+100),NULL,'use');
          INSERT INTO subagent_runs VALUES ('helper','main','use','running',\(ms+200),\(ms+1000),NULL,NULL,NULL,'private-title');
          INSERT INTO subagent_transcript_entries VALUES (1,'helper','{"role":"tool","content":"private-transcript","occurredAt":\(ms+1000)}');
          """)
        let antiIndex=anti.appendingPathComponent("conversation_summaries.db")
        let agTime=timestamp.replacingOccurrences(of:"T",with:" ").replacingOccurrences(of:"Z",with:"+00:00")
        sql(antiIndex,"""
          CREATE TABLE conversation_summaries(conversation_id TEXT PRIMARY KEY,title TEXT DEFAULT 'private-title',workspace_uris TEXT,
            source TEXT DEFAULT '',status TEXT DEFAULT 'CASCADE_RUN_STATUS_RUNNING',parent_conversation_id TEXT DEFAULT '',
            step_count INTEGER DEFAULT 2,last_user_input_step_index INTEGER DEFAULT 0,not_fully_idle NUMERIC DEFAULT 0,killed NUMERIC DEFAULT 0,
            last_modified_time DATETIME DEFAULT '\(agTime)',last_user_input_time DATETIME DEFAULT '\(agTime)');
          CREATE VIRTUAL TABLE conversations_fts USING fts5(conversation_id UNINDEXED,chunk_index UNINDEXED,chunk_first_step UNINDEXED,
            archived UNINDEXED,user_step_byte_offsets UNINDEXED,agent_step_byte_offsets UNINDEXED,user_body,agent_body);
          INSERT INTO conversation_summaries(conversation_id,workspace_uris) VALUES ('\(antiMain)','["\(project.absoluteString)"]');
          INSERT INTO conversation_summaries(conversation_id,parent_conversation_id,workspace_uris,last_user_input_step_index)
            VALUES ('\(antiChild)','\(antiMain)','',-1);
          INSERT INTO conversations_fts VALUES ('\(antiMain)',-1,0,0,'','','private-transcript','private-transcript');
          """)
        for id in [antiMain,antiChild] {
            sql(anti.appendingPathComponent("conversations/"+id+".db"),"""
              CREATE TABLE steps(idx INTEGER PRIMARY KEY,step_type INTEGER,status INTEGER,metadata BLOB);
              INSERT INTO steps VALUES(0,\(id==antiMain ? 14:101),3,NULL),(1,15,2,NULL);
              """)
        }
        for id in ["main","helper"] {
            let header:[String:Any]=["type":"session","id":id,"cwd":project.path,"title":"private-title",
                                     "delegationDepth":id=="main" ? 0:1,"parentSession":id=="main" ? "":"main"]
            try jsonl(deepseek.appendingPathComponent("sessions/project/"+id+"/session.v4.jsonl"),[
                header,["type":"turn/start","time":clock*1000,"seq":0,"data":["turn":1]],
                ["type":"tool/call","time":clock*1000,"seq":1,"data":["name":"read","arguments":"private-transcript"]]
            ])
        }
        var reads=0
        let script=URL(fileURLWithPath:fm.currentDirectoryPath).appendingPathComponent("Demo/Discussion/deepseek.cjs")
        func readDeepSeek(_ args:[String]) throws -> [String:Any] {
            precondition(args==["poll"],"Counting workers must not call a model or fetch transcripts")
            reads+=1
            let process=Process(),pipe=Pipe()
            process.executableURL=URL(fileURLWithPath:"/usr/bin/env")
            process.arguments=["node",script.path]+args
            process.environment=["HOME":root.path,"PATH":ProcessInfo.processInfo.environment["PATH"] ?? "/usr/bin:/bin"]
            process.standardInput=FileHandle.nullDevice
            process.standardOutput=pipe
            process.standardError=FileHandle.nullDevice
            try process.run()
            let data=pipe.fileHandleForReading.readDataToEndOfFile()
            process.waitUntilExit()
            precondition(process.terminationStatus==0)
            return try JSONSerialization.jsonObject(with:data) as! [String:Any]
        }
        func observer() -> Sources {
            Sources(project:root.appendingPathComponent("未接入的启动目录").path,codexHome:codex,
                    cindy:CindySource(directory:cindy,now:{clock}),
                    deepseek:DeepSeek(directory:deepseek,readRecord:readDeepSeek),
                    anti:AntigravitySource(home:anti,now:{clock}))
        }
        func diskSnapshot() throws -> [String:Data] {
            var result=[String:Data]()
            let files=fm.enumerator(at:root,includingPropertiesForKeys:[.isRegularFileKey])!
            for case let url as URL in files where try url.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile==true {
                result[String(url.path.dropFirst(root.path.count))]=try Data(contentsOf:url)
            }
            return result
        }
        let original=try diskSnapshot(),all=Set(["codex","antigravity","cindy","deepseek"])
        func assertRows(_ rows:[WorkRow],sources:Set<String>=Set(["codex","antigravity","cindy","deepseek"])) {
            precondition(Set(rows.compactMap{$0["source"] as? String})==sources,"Expected \(sources), got \(rows)")
            for source in sources {
                let own=rows.filter{$0["source"] as? String==source}
                precondition(own.count==(source=="codex" ? 3:2),"Missing \(source) workers: \(own)")
                precondition(own.filter{$0["parent"] as? String==""}.count==(source=="codex" ? 2:1))
                precondition(own.filter{$0["parent"] as? String != ""}.count==1)
                precondition(own.allSatisfy(StudioFloor.active),"Expected working workers: \(own)")
            }
            precondition(!String(describing:rows).contains("private-"))
            precondition(rows.allSatisfy{$0["project"]==nil})
        }
        let first=observer()
        let (rows,notes,online)=first.poll()
        precondition(Set(online)==all,"Provider failure: \(notes)")
        assertRows(rows)
        precondition(!first.cindy.bridgeOnline && !first.deepseek.configured)
        precondition(notes["deepseek"]=="已识别本机记录")
        precondition(first.folders==[StudioFloor.folderID(project.path):project.path,StudioFloor.folderID(other.path):other.path])
        let identifiers=Set(rows.map {($0["id"] as! String)+"/"+($0["turn"] as! String)})
        precondition(StudioFloor.visible(rows,since:clock,parcels:[]).count==9)
        // Quit/reopen and crash/reopen both construct fresh readers. The host
        // stores are unchanged: every pre-existing task keeps its identity.
        for _ in 0..<3 {
            let reopened=observer(),(restored,_,_) = reopened.poll()
            assertRows(restored)
            precondition(Set(restored.map {($0["id"] as! String)+"/"+($0["turn"] as! String)})==identifiers)
        }
        let beforeWarm=reads
        _=first.poll()
        precondition(reads==beforeWarm,"Warm monitoring should use the local snapshot cache")
        for source in all {
            let (enabled,_,online)=first.poll(excluding:[source])
            assertRows(enabled,sources:all.subtracting([source]))
            precondition(Set(online)==all.subtracting([source]))
            let reopened=observer()
            assertRows(reopened.poll(excluding:[source]).0,sources:all.subtracting([source]))
        }
        let (disconnected,emptyNotes,emptyOnline)=first.poll(excluding:all)
        precondition(disconnected.isEmpty && emptyNotes.isEmpty && emptyOnline.isEmpty && first.folders.isEmpty)
        assertRows(first.poll().0)
        let afterReading=try diskSnapshot()
        precondition(afterReading==original,"Monitoring must not install rules, register connectors, or modify host records")
        // The app's full poll/normalization/visibility route must retain a
        // delegated worker after its lead has been idle for over ten minutes.
        sql(antiIndex,"""
          UPDATE conversation_summaries SET status='CASCADE_RUN_STATUS_IDLE',not_fully_idle=1,
            last_modified_time=datetime('\(agTime)','-15 minutes'),last_user_input_time=datetime('\(agTime)','-16 minutes')
            WHERE conversation_id='\(antiMain)';
          """)
        sql(anti.appendingPathComponent("conversations/"+antiMain+".db"),"UPDATE steps SET status=3 WHERE idx=1")
        for reader in [first,observer()] {
            let (delegated,_,_)=reader.poll()
            assertRows(delegated)
            let visible=StudioFloor.visible(delegated,since:clock,parcels:[])
            precondition(visible.count==9)
            precondition(visible.contains{$0["id"] as? String=="antigravity:"+antiChild && $0["parent"] as? String=="antigravity:"+antiMain})
            precondition(reader.folders[StudioFloor.folderID(project.path)]==project.path)
            var book=StudioBook()
            _=book.prepare(delegated,legacy:StudioFloor.folderID(project.path))
            _=book.observe(delegated,launchedAt:clock)
            let looks=book.json["looks"] as? [String:Int]
            precondition(looks?["antigravity:"+antiChild] != nil,"Working helper must receive a visible employee")
        }
        // Read failures isolate one source, including on a cold start. They
        // cannot hide unrelated agents or silently re-enable disabled sources.
        for (source,index) in [("codex",codexIndex),("cindy",cindyIndex),("antigravity",antiIndex)] {
            let saved=try Data(contentsOf:index)
            try Data("invalid local store".utf8).write(to:index)
            let failed=observer(),(unaffected,errors,online)=failed.poll()
            assertRows(unaffected,sources:all.subtracting([source]))
            precondition(Set(online)==all.subtracting([source]) && !(errors[source] ?? "").isEmpty)
            try saved.write(to:index)
        }
        let failing=Sources(project:project.path,codexHome:codex,cindy:CindySource(directory:cindy,now:{clock}),
                            deepseek:DeepSeek(directory:deepseek,readRecord:{_ in throw CocoaError(.fileReadCorruptFile)}),
                            anti:AntigravitySource(home:anti,now:{clock}))
        let (unaffected,errors,remaining)=failing.poll()
        assertRows(unaffected,sources:all.subtracting(["deepseek"]))
        precondition(Set(remaining)==all.subtracting(["deepseek"]) && !(errors["deepseek"] ?? "").isEmpty)
        // All four providers can retain real harness sessions. Exclude the
        // marked project and its helpers before either rows or actions escape.
        try Data("fixture".utf8).write(to:project.appendingPathComponent(".neon-live-project"))
        let filtered=observer(),(filteredRows,_,_)=filtered.poll()
        precondition(filteredRows.count == 1 && filteredRows[0]["studio"] as? String == StudioFloor.folderID(other.path))
        precondition(filtered.folders == [StudioFloor.folderID(other.path):other.path])
        try fm.removeItem(at:project.appendingPathComponent(".neon-live-project"))
        // An installed source with no current work is still a readable source,
        // not a disconnected account. No collaboration setup is requested.
        sql(codexIndex,"DELETE FROM threads; DELETE FROM thread_spawn_edges")
        sql(cindyIndex,"DELETE FROM sessions; DELETE FROM messages; DELETE FROM subagent_runs; DELETE FROM subagent_transcript_entries")
        sql(antiIndex,"DELETE FROM conversation_summaries; DELETE FROM conversations_fts")
        try fm.removeItem(at:deepseek.appendingPathComponent("sessions/project"))
        let emptyStore=try diskSnapshot()
        let idle=observer(),(idleRows,idleNotes,idleOnline)=idle.poll()
        precondition(idleRows.isEmpty && Set(idleOnline)==all && idle.folders.isEmpty)
        precondition(idleNotes["deepseek"]=="已识别本机记录" && !idle.deepseek.configured)
        let afterIdle=try diskSnapshot()
        precondition(afterIdle==emptyStore)
        // Codex can checkpoint and remove both WAL sidecars when it quits.
        // Reads must still work without creating files. On reopen a committed
        // change in the live WAL must immediately reach both native readers.
        try codexRecord(codexMain,"",project)
        sql(codexIndex,"ALTER TABLE threads ADD COLUMN name TEXT")
        func writer() -> OpaquePointer? {
            var db:OpaquePointer?
            precondition(sqlite3_open(codexIndex.path,&db)==SQLITE_OK)
            precondition(sqlite3_exec(db,"PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0",nil,nil,nil)==SQLITE_OK)
            var persist:Int32=0
            precondition(sqlite3_file_control(db,"main",SQLITE_FCNTL_PERSIST_WAL,&persist)==SQLITE_OK)
            return db
        }
        let firstWriter=writer()
        precondition(sqlite3_close(firstWriter)==SQLITE_OK)
        let reader=CodexReader(project:project.path,home:codex)
        let transcript=TranscriptReader(project:project.path,home:codex)
        func checkVisible(_ expected:Bool) throws {
            let rows=try reader.snapshot()
            precondition(rows.count==(expected ? 1:0))
            let detail=try? transcript.read(id:codexMain,turn:codexMain+"-turn")
            precondition((detail != nil)==expected)
        }
        let closed=try diskSnapshot()
        precondition(!fm.fileExists(atPath:codexIndex.path+"-wal") && !fm.fileExists(atPath:codexIndex.path+"-shm"))
        try checkVisible(true)
        let afterClosedRead=try diskSnapshot()
        precondition(afterClosedRead==closed)
        let dormant=CodexIndex(home:codex)!
        let reopened=writer()
        precondition(sqlite3_exec(reopened,"UPDATE threads SET archived=1",nil,nil,nil)==SQLITE_OK)
        precondition(!dormant.consistent)
        try checkVisible(false)
        precondition(sqlite3_exec(reopened,"UPDATE threads SET archived=0",nil,nil,nil)==SQLITE_OK)
        try checkVisible(true)
        precondition(sqlite3_close(reopened)==SQLITE_OK)
        try checkVisible(true)
        print("PASS Codex closed index, no sidecar creation, live WAL changes and second close")
        // A partial read must neither spin up a process every poll nor keep
        // a deleted task on the floor when the directory becomes empty.
        let lastFile=deepseek.appendingPathComponent("sessions/session.v4.jsonl")
        try Data().write(to:lastFile)
        var polls=0
        let partial=DeepSeek(directory:deepseek) { args in
            precondition(args==["poll"])
            polls+=1
            let present=fm.fileExists(atPath:lastFile.path)
            return ["rows":present ? [["id":"old"]]:[],"skipped":present ? 1:0]
        }
        for second in stride(from:0,through:28,by:2) {
            let sample=try partial.snapshot(now:Double(second))
            precondition(sample.count==1 && polls==1)
        }
        _=try partial.snapshot(now:30)
        precondition(polls==2)
        try fm.removeItem(at:lastFile)
        let cleared=try partial.snapshot(now:32)
        precondition(cleared.isEmpty && polls==3 && !partial.note.contains("部分记录"))
        // Task monitoring is off. The login indicator uses only the status
        // helper, and notices logout and login changes between refreshes.
        var lookups=0
        let account=DeepSeek(directory:deepseek) { args in
            precondition(args==["status"])
            lookups+=1
            return ["deepseek":true]
        }
        let marker=deepseek.appendingPathComponent(".credentials.yaml")
        precondition(!account.loginStatus(now:0) && lookups==0)
        try Data().write(to:marker)
        for second in stride(from:0,through:28,by:2) {
            precondition(account.loginStatus(now:Double(second)) && lookups==1)
        }
        precondition(account.loginStatus(now:30) && lookups==2)
        try fm.setAttributes([.modificationDate:Date(timeIntervalSince1970:1000)],ofItemAtPath:marker.path)
        precondition(account.loginStatus(now:32) && lookups==3)
        try fm.removeItem(at:marker)
        precondition(!account.loginStatus(now:34) && lookups==3)
        print("PASS monitoring: four local providers, existing projects/helpers, idle, cold reopen, disconnected sources, reader failures, stable IDs and no writes/login/connectors")
    }
}
