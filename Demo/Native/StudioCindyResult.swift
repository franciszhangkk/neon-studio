import Foundation
import Darwin
import SQLite3

/// Reads one plugin-owned task after the official script ACK. Like CindySource,
/// this uses Cindy's local persisted records without changing the host store.
/// Input identity and replyToClientId are mandatory; time proximity is not a
/// substitute. The caller must separately retain the current plugin ownership.
enum StudioCindyResult {
    enum State {case waiting,complete(String),invalid}
    static func read(database:URL,task:String,delivery:String,schedule:String,requireEmpty:Bool=false)->State {
        guard identifier(task),identifier(schedule),
              delivery.range(of:#"^schedule-delivery:[a-f0-9]{64}\z"#,options:.regularExpression) != nil else {return .invalid}
        var info=stat()
        guard let canonical=realpath(database.path,nil) else {return .invalid}
        defer {free(canonical)}
        guard String(cString:canonical)==database.path,
              lstat(database.path,&info)==0,info.st_mode & S_IFMT==S_IFREG,
              info.st_uid==getuid() else {return .invalid}
        let fm=FileManager.default
        let dormant = !fm.fileExists(atPath:database.path+"-wal") && !fm.fileExists(atPath:database.path+"-journal")
        guard dormant || fm.fileExists(atPath:database.path+"-shm") else {return .invalid}
        var db:OpaquePointer?
        let uri=database.absoluteString+(dormant ? "?mode=ro&immutable=1":"?mode=ro")
        guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil)==SQLITE_OK else {
            sqlite3_close(db);return .invalid
        }
        defer {sqlite3_close(db)}
        sqlite3_busy_timeout(db,80)
        guard sqlite3_exec(db,"BEGIN",nil,nil,nil)==SQLITE_OK else {return .invalid}
        do {
            let sessions=try rows(db,"""
                SELECT permission_mode,plan_mode_enabled,status,cleared_at,parent_session_id,
                       forked_at_message_id,created_by_session,active_turn_started_at,last_turn_ended_at
                FROM sessions WHERE id=? LIMIT 2
                """,[task])
            guard sessions.count==1,let session=sessions.first,
                  ["ask","default"].contains(session["permission_mode"] ?? ""),
                  session["plan_mode_enabled"]=="0",session["status"]=="active",
                  ["cleared_at","parent_session_id","forked_at_message_id","created_by_session"].allSatisfy({session[$0]==nil})
            else {return .invalid}
            // One blank target per question. A takeover, rewrite, second input,
            // or a second dispatch invalidates this automatic result path.
            let inputs=try rows(db,"""
                SELECT client_id,created_at,rewind_at,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.delivery') END AS delivery,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.origin.kind') END AS origin,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.origin.scheduleId') END AS schedule
                FROM messages WHERE session_id=? AND role='user' LIMIT 2
                """,[task])
            if inputs.isEmpty {return .waiting}
            guard !requireEmpty else {return .invalid}
            guard inputs.count==1,let input=inputs.first,input["client_id"]==delivery,
                  input["rewind_at"]==nil,input["delivery"]=="turn",input["origin"]=="scheduler",
                  input["schedule"]==schedule,let started=Double(input["created_at"] ?? ""),started>0 else {return .invalid}
            let events=try rows(db,"""
                SELECT role,rewind_at,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.replyToClientId') END AS reply,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.turnCompleted') END AS completed,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.stopReason') END AS stop,
                  CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.assistantPhase') END AS phase,
                  CASE WHEN role='assistant' AND json_valid(agent_meta)
                    AND json_extract(agent_meta,'$.turnCompleted')=1 AND length(content)<=16000 THEN content END AS final
                FROM messages WHERE session_id=? AND role!='user' ORDER BY created_at,rowid LIMIT 101
                """,[task])
            guard events.count<=100,events.allSatisfy({row in
                ["assistant","thinking"].contains(row["role"] ?? "") && row["rewind_at"]==nil &&
                (row["role"] != "assistant" || row["reply"]==delivery) &&
                ["","stop","end_turn","completed"].contains(row["stop"] ?? "")
            }) else {return .invalid}
            let finals=events.filter{$0["role"]=="assistant" && $0["completed"]=="1"}
            guard finals.count<=1 else {return .invalid}
            guard let final=finals.first else {return .waiting}
            guard ["","final_answer"].contains(final["phase"] ?? ""),
                  let text=final["final"],!text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
                  text.utf8.count<=64000 else {return .invalid}
            guard let ended=Double(session["last_turn_ended_at"] ?? ""),ended>=started,
                  (Double(session["active_turn_started_at"] ?? "") ?? 0)<=ended else {return .waiting}
            return .complete(text)
        } catch {return .invalid}
    }
    private static func identifier(_ value:String)->Bool {
        value.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
    }
    private static func rows(_ db:OpaquePointer?,_ sql:String,_ args:[String]) throws -> [[String:String]] {
        var statement:OpaquePointer?
        defer {sqlite3_finalize(statement)}
        guard sqlite3_prepare_v2(db,sql,-1,&statement,nil)==SQLITE_OK else {throw CocoaError(.fileReadCorruptFile)}
        for (index,arg) in args.enumerated() {
            guard sqlite3_bind_text(statement,Int32(index+1),arg,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK
            else {throw CocoaError(.fileReadCorruptFile)}
        }
        var result=[[String:String]]()
        while true {
            switch sqlite3_step(statement) {
            case SQLITE_ROW:
                var row=[String:String]()
                for column in 0..<sqlite3_column_count(statement) {
                    if let name=sqlite3_column_name(statement,column),let value=sqlite3_column_text(statement,column) {
                        row[String(cString:name)]=String(decoding:UnsafeBufferPointer(start:value,count:Int(sqlite3_column_bytes(statement,column))),as:UTF8.self)
                    }
                }
                result.append(row)
            case SQLITE_DONE:return result
            default:throw CocoaError(.fileReadCorruptFile)
            }
        }
    }
}
