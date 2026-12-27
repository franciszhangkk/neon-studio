import Foundation
import SQLite3

/// Antigravity Desktop 2.41.1. Reads only the local conversation index and
/// typed step headers. No daemon connection, command execution or credentials.
final class AntigravitySource {
    private let root: URL
    private let now: () -> Double
    private(set) var note = ""
    private var tracked = Set<String>()

    init(home: URL? = nil, now: @escaping () -> Double = { Date().timeIntervalSince1970 }) {
        root = (home ?? FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".gemini/antigravity")).standardizedFileURL.resolvingSymlinksInPath()
        self.now = now
    }

    /// The app registers a URL scheme, but not a verified existing-chat route.
    func target(id: String) -> URL? { nil }

    struct Navigation: Equatable {
        let project, conversation, folder:String
    }

    /// Resolve a clicked worker against the live local index, including nested
    /// helpers. Opening a conversation does not require an idle turn, a project
    /// collaboration grant, or any access to its messages or input field.
    func navigation(id:String) throws -> Navigation {
        let db=try index()
        var current=id,seen=Set<String>(),projects=Set<String>()
        while seen.count<64 {
            guard UUID(uuidString:current)?.uuidString.lowercased()==current,
                  seen.insert(current).inserted else {throw Failure.unavailable}
            let records=try db.rows("""
                SELECT project_id,parent_conversation_id,workspace_uris,nesting_depth
                FROM conversation_summaries WHERE conversation_id=? AND source=''
                  AND NOT EXISTS (SELECT 1 FROM conversations_fts
                    WHERE conversation_id=? AND chunk_index=-1 AND archived=1)
                LIMIT 2
                """,[current,current])
            guard records.count==1,let record=records.first,
                  let project=record["project_id"] as? String,
                  UUID(uuidString:project)?.uuidString.lowercased()==project,
                  let parent=record["parent_conversation_id"] as? String else {throw Failure.unavailable}
            projects.insert(project)
            guard projects.count==1 else {throw Failure.unavailable}
            if parent.isEmpty {
                guard record["nesting_depth"] as? Int==0,
                      let raw=record["workspace_uris"] as? String,
                      let uris=try? JSONDecoder().decode([String].self,from:Data(raw.utf8)),
                      let first=uris.first,let url=URL(string:first),url.isFileURL,
                      ["","localhost"].contains(url.host ?? ""),url.query==nil,url.fragment==nil,
                      url.path.hasPrefix("/") else {throw Failure.unavailable}
                return Navigation(project:project,conversation:current,folder:url.standardizedFileURL.path)
            }
            current=parent
        }
        throw Failure.unavailable
    }

    enum Failure: LocalizedError {
        case index, unavailable
        var errorDescription: String? {
            switch self {
            case .index: return "暂时无法读取 Antigravity 桌面记录"
            case .unavailable: return "此轮未收录到 Antigravity 的本机对话索引，请在原应用中查看。"
            }
        }
    }

    typealias Row = [String: Any]
    final class Store {
        private var db: OpaquePointer?
        private let path: String
        private let live: Bool
        init(_ url: URL) throws {
            guard url.standardizedFileURL.resolvingSymlinksInPath().path == url.path,
                  (try? url.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile) == true else {
                throw Failure.index
            }
            path=url.path
            let fm = FileManager.default
            guard !fm.fileExists(atPath:path+"-journal") else { throw Failure.index }
            let wal = url.path + "-wal", shm = url.path + "-shm"
            for path in [wal,shm] where fm.fileExists(atPath:path) {
                guard URL(fileURLWithPath:path).resolvingSymlinksInPath().path == path else {throw Failure.index}
            }
            // Avoid creating -wal / -shm when the last writer has closed.
            // For live WAL use the read-only SQLite reader so recent commits count.
            live = fm.fileExists(atPath:wal)
            if live && !fm.fileExists(atPath:shm) { throw Failure.index }
            let uri = url.absoluteString + (live ? "?mode=ro" : "?mode=ro&immutable=1")
            guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI,nil) == SQLITE_OK else {
                sqlite3_close(db);db=nil;throw Failure.index
            }
            sqlite3_busy_timeout(db,120)
            guard sqlite3_exec(db,"BEGIN",nil,nil,nil)==SQLITE_OK else {
                sqlite3_close(db);db=nil;throw Failure.index
            }
        }
        deinit { sqlite3_close(db) }
        func rows(_ sql: String,_ args:[String] = []) throws -> [Row] {
            var stmt: OpaquePointer?
            defer { sqlite3_finalize(stmt) }
            guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK else { throw Failure.index }
            for (i,arg) in args.enumerated() {
                guard sqlite3_bind_text(stmt,Int32(i+1),arg,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK else { throw Failure.index }
            }
            var rows=[Row]()
            while true {
                switch sqlite3_step(stmt) {
                case SQLITE_ROW:
                    var row=Row()
                    for i in 0..<sqlite3_column_count(stmt) {
                        let key=String(cString:sqlite3_column_name(stmt,i))
                        switch sqlite3_column_type(stmt,i) {
                        case SQLITE_INTEGER:row[key]=Int(sqlite3_column_int64(stmt,i))
                        case SQLITE_FLOAT:row[key]=sqlite3_column_double(stmt,i)
                        case SQLITE_TEXT:if let c=sqlite3_column_text(stmt,i){row[key]=String(cString:c)}
                        case SQLITE_BLOB:
                            if let ptr=sqlite3_column_blob(stmt,i) {row[key]=Data(bytes:ptr,count:Int(sqlite3_column_bytes(stmt,i)))}
                        default:break
                        }
                    }
                    rows.append(row)
                case SQLITE_DONE:
                    if !live && (FileManager.default.fileExists(atPath:path+"-wal") ||
                                 FileManager.default.fileExists(atPath:path+"-journal")) {throw Failure.index}
                    return rows
                default:throw Failure.index
                }
            }
        }
    }

    private func index() throws -> Store { try Store(root.appendingPathComponent("conversation_summaries.db")) }
    private func steps(_ id:String) throws -> Store {
        guard UUID(uuidString:id) != nil else { throw Failure.unavailable }
        return try Store(root.appendingPathComponent("conversations").appendingPathComponent(id+".db"))
    }

    private struct Summary {
        let id,parent,project,status:String
        let modified,input:Double
        let lastInput,count:Int
        let busy,killed:Bool
        init?(_ r:Row) {
            guard let key=r["id"] as? String,UUID(uuidString:key) != nil,
                  let t=r["modified"] as? Double, t>0 else{return nil}
            id=key; parent=r["parent"] as? String ?? ""
            if !parent.isEmpty && UUID(uuidString:parent)==nil {return nil}
            modified=t;input=max(0,r["input"] as? Double ?? 0)
            lastInput=r["last_input"] as? Int ?? -1
            count=r["step_count"] as? Int ?? 0
            busy=(r["not_fully_idle"] as? Int ?? 0) != 0
            killed=(r["killed"] as? Int ?? 0) != 0
            status=r["status"] as? String ?? ""
            let uris = (try? JSONDecoder().decode([String].self,from:Data((r["workspace_uris"] as? String ?? "").utf8))) ?? []
            if let first=uris.first,let url=URL(string:first),url.isFileURL,
               ["","localhost"].contains(url.host ?? ""),url.path.hasPrefix("/") {
                project=url.standardizedFileURL.path
            }else{project=""}
        }
    }

    // This database also indexes CLI conversations. Desktop records in the
    // supported release have empty source and their own conversations/*.db.
    private func summaries(_ db:Store,id:String?=nil) throws -> [Summary] {
        let sql="""
        SELECT conversation_id AS id,parent_conversation_id AS parent,workspace_uris,
            status, step_count, not_fully_idle, killed, last_user_input_step_index AS last_input,
            (julianday(last_modified_time)-2440587.5)*86400.0 AS modified,
            (julianday(last_user_input_time)-2440587.5)*86400.0 AS input
        FROM conversation_summaries WHERE source='' AND conversation_id NOT IN
            (SELECT conversation_id FROM conversations_fts WHERE chunk_index=-1
            AND archived=1 AND conversation_id IS NOT NULL)
        """
        return try db.rows(sql+(id == nil ? "" : " AND conversation_id=?"),id.map{[$0]} ?? []).compactMap(Summary.init)
    }

    /// Step metadata starts with a protobuf Timestamp. Ignore all other
    /// fields and never decode the planner payload or tool parameters.
    private func created(_ r:Row?) -> Double? {
        guard let b=r?["stamp"] as? Data,b.count>=8,b[0]==10,b[2]==8 else{return nil}
        var i=3
        func number() -> Int? {
            var n=0
            for shift in stride(from:0,to:35,by:7) {
                guard i<b.count else{return nil}
                let byte=Int(b[i]);i+=1;n |= (byte & 127)<<shift
                if byte<128{return n}
            }
            return nil
        }
        guard let secs=number(),secs>1_500_000_000,secs<5_000_000_000 else{return nil}
        var value=Double(secs)
        if i<b.count,b[i]==16 {
            i+=1
            if let ns=number(),ns<1_000_000_000 {value+=Double(ns)/1e9}
        }
        return value
    }

    private let headers="SELECT idx,step_type,status,substr(metadata,1,16) AS stamp FROM steps"
    // Antigravity can queue several tools ahead of the one showing Allow.
    // Status 9 is updated in place. Use the same read transaction as the tail,
    // scoped to this turn and independent of the five entries shown in the UI.
    private func hasPendingApproval(_ file:Store, since start:Int) throws -> Bool {
        try !file.rows("SELECT idx FROM steps WHERE status=9 AND step_type=132 AND idx>=? LIMIT 1",
                       [String(start)]).isEmpty
    }
    private func phase(_ r:Row)->String {
        // CORTEX_STEP_TYPE in Desktop 2.41.1. Use only explicit operations.
        // GENERIC (132) has no tool identity in the header. Proposals,
        // command status and payload text cannot establish an operation.
        switch r["step_type"] as? Int {
        case 7,25,73:return "搜索文件"         // GREP_SEARCH, FIND, CODE_SEARCH
        case 8,47,129:return "读取文件"        // VIEW_FILE, VIEW_FILE_OUTLINE, READ_NOTEBOOK
        case 14:return "收到新任务"
        case 15:return "整理回复"
        case 17:return "遇到错误"
        case 21,112:return "执行本地命令"      // RUN_COMMAND, SHELL_EXEC
        case 23:return "保存检查点"
        case 31,67:return "读取资料"           // READ_URL_CONTENT, READ_BROWSER_PAGE
        case 33:return "查找资料"              // SEARCH_WEB
        case 38,132:return "处理工具步骤"      // MCP_TOOL, GENERIC
        case 86,126:return "更新文件"          // FILE_CHANGE, EDIT_NOTEBOOK
        case 107:return "运行测试"             // BLAZE_TEST_TARGETS
        case 127:return "协调助手"             // INVOKE_SUBAGENT
        default:return "更新任务进度"
        }
    }
    private func offsets(_ data:Any?) -> [[Int]] {
        let bytes=(data as? Data) ?? Data(((data as? String) ?? "").utf8)
        guard let pairs=try? JSONDecoder().decode([[Int]].self,from:bytes),
              pairs.allSatisfy({$0.count==2 && $0[0]>=0 && $0[1]>=0}) else{return []}
        return pairs
    }
    private func finalIndexed(_ db:Store,_ id:String,_ idx:Int)->Bool {
        // Read offsets and size only. A tool-only planner step often has
        // no visible text; IDLE on its own is not evidence of a delivery.
        guard let row=try? db.rows("""
            SELECT agent_step_byte_offsets AS offsets,length(CAST(agent_body AS BLOB)) AS size
            FROM conversations_fts WHERE conversation_id=? AND chunk_index>=0
            ORDER BY chunk_index DESC LIMIT 1
            """,[id]).first,
              let pair=offsets(row["offsets"]).last, pair[0]==idx,
              let n=row["size"] as? Int else{return false}
        return n>pair[1]+1
    }
    private func row(_ s:Summary,_ db:Store,clock:Double, retainingIdleParent:Bool=false) throws -> Row? {
        let file=try steps(s.id)
        let tail=try file.rows(headers+" ORDER BY idx DESC LIMIT 5")
        guard let end=tail.first,let idx=end["idx"] as? Int else{return nil}
        let stop=end["status"] as? Int ?? 0,kind=end["step_type"] as? Int ?? 0
        let first=try file.rows(headers+(s.parent.isEmpty ? " WHERE step_type=14 ORDER BY idx DESC LIMIT 1":" WHERE idx=0")).first
        guard let startIdx=first?["idx"] as? Int,startIdx>=0,startIdx<=idx else{return nil}
        let at=max(s.modified,created(end) ?? 0)
        // A summary may trail a genuinely newer user step. Require fresh
        // timestamped headers and a pending tool in that exact newer turn.
        // An index ahead of the steps, a terminal tail or missing timestamps
        // must still fail closed. App epoch eligibility remains independent.
        if s.parent.isEmpty && s.lastInput>=0 && s.lastInput != startIdx {
            guard s.lastInput<startIdx,let began=created(first),let latest=created(end),
                  began>s.modified,began<=latest,(-60...120).contains(clock-began),
                  (-60...120).contains(clock-latest),[38,132].contains(kind),
                  [1,2,8,9,11].contains(stop) else {return nil}
        }
        let start=created(first) ?? (s.input>0 ? s.input : at)
        let recent=clock-at <= 120 && at<=clock+60
        // Desktop can finish a planner reply while a prior tool is still
        // running in the background. Require both the live busy flag and
        // an unfinished tool header in this turn; never infer it from text.
        let background:Bool
        if s.busy && s.status=="CASCADE_RUN_STATUS_IDLE" && !s.killed && ![6,7,12].contains(stop) {
            background = try !file.rows("""
                SELECT idx FROM steps WHERE idx>=? AND idx<?
                  AND step_type IN (21,112,38,132) AND status IN (1,2,8,11) LIMIT 1
                """,[String(startIdx),String(idx)]).isEmpty
        }else{background=false}
        let running=["CASCADE_RUN_STATUS_RUNNING","CASCADE_RUN_STATUS_BUSY"].contains(s.status) ||
            ([1,2,8,11].contains(stop) && recent) || background
        let state:String,step:String
        var approval=false
        if s.killed || s.status=="CASCADE_RUN_STATUS_CANCELING" || [6,12].contains(stop) {
            state="aborted";step="任务已中断"
        }else if s.status=="CASCADE_RUN_STATUS_IDLE" && !s.busy && stop==3 && kind==15 && idx+1==s.count &&
                   (!s.parent.isEmpty || finalIndexed(db,s.id,idx)) {
            state="done";step=s.parent.isEmpty ? "本轮已完成":"已向主理人交接"
        }else if !running && (kind==17 || stop==7) && stop != 9 {
            state="failed";step="任务遇到错误"
        }else if try hasPendingApproval(file,since:startIdx) {
            state="waiting";step="等待授权";approval=true
        }else if stop==9 {
            state="waiting";step="等待处理"
        }else if running {
            state="working";step=background ? "等待工具完成":phase(end)
        }else if recent || (retainingIdleParent && s.parent.isEmpty && s.busy && s.status=="CASCADE_RUN_STATUS_IDLE") {
            state="activity";step="最近有活动，状态待确认"
        }else{return nil}
        let log=tail.reversed().compactMap { r -> Row? in
            guard let n=r["idx"] as? Int,n>=startIdx else{return nil}
            return ["at":n==idx ? at : created(r) ?? start,"step":n==idx ? step : phase(r)]
        }
        var result:Row=["source":"antigravity","id":s.id,"parent":s.parent,"turn":String(startIdx),
                "state":state,"project":s.project,"at":at,"start":start,"step":step,"log":log]
        if approval { result["waitingKind"]="approval" }
        return result
    }

    func snapshot() throws -> [[String:Any]] {
        let t=now()
        note="暂时无法读取 Antigravity 桌面记录"
        let db=try index(),summaries=try summaries(db)
        let byID=Dictionary(uniqueKeysWithValues:summaries.map{($0.id,$0)})
        var latest=[String:Row](),unavailable=false
        let candidates=summaries.filter{s in
            s.status != "CASCADE_RUN_STATUS_IDLE" || s.busy || (t-s.modified<=600 && s.modified<=t+60) || tracked.contains(s.id)
        }
        for s in candidates {
            do {
                if let r=try row(s,db,clock:t) {latest[s.id]=r}
            }catch{unavailable=true}
        }
        var retained=[String:Row]()
        // Resolve parents before emitting rows: a parent's idle timeout must
        // not hide a working descendant. Only keep a dormant parent after its
        // own step/turn validation and a matching active descendant succeed.
        for s in candidates {
            guard var r=latest[s.id] else{continue}
            if !s.parent.isEmpty {
                var ancestor=s.parent, seen=Set([s.id])
                while let next=byID[ancestor], !next.parent.isEmpty, seen.insert(ancestor).inserted {ancestor=next.parent}
                guard !seen.contains(ancestor),let summary=byID[ancestor],summary.parent.isEmpty else{continue}
                let active=["working","waiting"].contains(r["state"] as? String ?? "")
                var lead=latest[ancestor]
                if lead==nil && active && summary.busy && summary.status=="CASCADE_RUN_STATUS_IDLE" {
                    do {lead=try row(summary,db,clock:t,retainingIdleParent:true)}
                    catch {unavailable=true}
                }
                guard var lead,
                      (r["at"] as? Double ?? 0)+1 >= (lead["start"] as? Double ?? 0) else{continue}
                if active && lead["state"] as? String=="activity" && summary.busy && summary.status=="CASCADE_RUN_STATUS_IDLE" {
                    lead["state"]="working";lead["step"]="等待子助手"
                    if var log=lead["log"] as? [Row],!log.isEmpty {
                        log[log.count-1]["step"]="等待子助手";lead["log"]=log
                    }
                    retained[ancestor]=lead
                }
                r["parent"]=ancestor;r["project"]=lead["project"]
            }
            retained[s.id]=retained[s.id] ?? r
        }
        let out=summaries.compactMap{retained[$0.id]}
        tracked=Set(out.compactMap{ r in
            guard let state=r["state"] as? String, ["working","waiting","activity"].contains(state) else{return nil}
            return r["id"] as? String
        })
        note=unavailable ? "部分 Antigravity 会话暂不可用" : ""
        return out
    }

    /// On-demand local topic matching. Check both indexes before reading the
    /// last user segment. Never fetch the title, agent body or tool payloads.
    func taskPrompt(id:String,turn:String) -> String? {
        guard UUID(uuidString:id) != nil,let start=Int(turn),start>=0,String(start)==turn,
              let db=try? index(),let s=try? summaries(db,id:id).first,s.parent.isEmpty,
              s.lastInput<0 || s.lastInput==start,
              let file=try? steps(id),
              let latest=try? file.rows("SELECT idx FROM steps WHERE step_type=14 ORDER BY idx DESC LIMIT 1").first,
              latest["idx"] as? Int==start else{return nil}
        guard let chunk=try? db.rows("""
            SELECT rowid AS rid,user_step_byte_offsets AS us FROM conversations_fts
            WHERE conversation_id=? AND chunk_index>=0 AND chunk_first_step<=CAST(? AS INTEGER)
            ORDER BY chunk_first_step DESC,chunk_index DESC LIMIT 1
            """,[id,turn]).first,let rid=chunk["rid"] as? Int else{return nil}
        let map=offsets(chunk["us"])
        guard let pair=map.last,pair[0]==start,
              map.dropLast().allSatisfy({$0[0]<start && $0[1]<pair[1]}) else{return nil}
        // FTS offsets count UTF-8 bytes. Slice at the byte boundary first,
        // then cap by character count and reject malformed UTF-8.
        guard let row=try? db.rows("""
            SELECT CAST(substr(CAST(substr(CAST(user_body AS BLOB),CAST(? AS INTEGER)+1) AS TEXT),1,2048) AS BLOB) AS prompt
            FROM conversations_fts WHERE rowid=? AND conversation_id=?
            """,[String(pair[1]),String(rid),id]).first,
              let bytes=row["prompt"] as? Data,let text=String(data:bytes,encoding:.utf8),
              !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return nil}
        return text
    }

    /// Only called for a selected turn. FTS stores the visible user and
    /// assistant text separately, annotated with absolute step and UTF-8 offsets.
    func read(id:String,turn:String,projectFolder: ((String)->Void)? = nil)throws->[String:Any] {
        try transcript(id:id,turn:turn,projectFolder:projectFolder,profile:nil)
    }

    func profile(id:String,turn:String,allows:@escaping (String)->Bool)->[String:Any]? {
        try? transcript(id:id,turn:turn,projectFolder:nil,profile:allows)
    }

    private func transcript(id:String,turn:String,projectFolder:((String)->Void)?,
                            profile:((String)->Bool)?)throws->[String:Any] {
        guard UUID(uuidString:id) != nil,let start=Int(turn),start>=0,String(start)==turn else{throw Failure.unavailable}
        let db=try index()
        guard let s=try summaries(db,id:id).first,s.parent.isEmpty,
              profile?(s.project) != false else{throw Failure.unavailable}
        let file=try steps(id)
        let current=try file.rows(headers+" WHERE idx=? AND step_type=14",[turn]).first
        guard current != nil else{throw Failure.unavailable}
        let next=try file.rows("SELECT idx FROM steps WHERE idx>? AND step_type=14 ORDER BY idx LIMIT 1",[turn]).first?["idx"] as? Int
        let end=next ?? max(s.count,start+1)
        let first=profile==nil ? start : end-1
        let records=try file.rows(headers+" WHERE idx>=? AND idx<? AND step_type IN (14,15)",[String(first),String(end)])
        var valid=[Int:Row]()
        for r in records {if let n=r["idx"] as? Int {valid[n]=r}}
        // A profile needs only the last completed assistant step. Exclude
        // user FTS text and steps from earlier turns from that projection.
        let userFields=profile==nil ? "user_step_byte_offsets AS us, CAST(user_body AS BLOB) AS ub," : ""
        let chunks=try db.rows("""
           SELECT \(userFields) agent_step_byte_offsets AS ag, CAST(agent_body AS BLOB) AS ab
           FROM conversations_fts WHERE conversation_id=? AND chunk_index>=0
               AND chunk_first_step<CAST(? AS INTEGER)
               AND chunk_first_step>=COALESCE((SELECT max(chunk_first_step) FROM conversations_fts
                  WHERE conversation_id=? AND chunk_index>=0 AND chunk_first_step<=CAST(? AS INTEGER)),0)
           ORDER BY chunk_index LIMIT 65
           """,[id,String(end),id,String(first)])
        var messages=[Int:Row](),clipped=chunks.count>64
        for chunk in chunks.prefix(64){
            for user in [true,false] {
                let map=offsets(chunk[user ? "us":"ag"])
                guard let bytes=chunk[user ? "ub":"ab"] as? Data else{continue}
                for (i,pair) in map.enumerated(){
                    let ix=pair[0],lo=pair[1],hi=i+1<map.count ? map[i+1][1] : bytes.count
                    guard ix>=first,ix<end,let r=valid[ix],(r["step_type"] as? Int)==(user ? 14:15),
                          lo<hi,hi<=bytes.count,let text=String(data:bytes[lo..<hi],encoding:.utf8),
                          !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{continue}
                    let final = !user && ix==end-1 && (r["status"] as? Int)==3
                    messages[ix]=["role":user ? "user":"assistant","text":text,
                                  "at":created(r) ?? created(current) ?? s.modified,"final":final]
                }
            }
        }
        guard !messages.isEmpty,profile==nil || messages[end-1]?["final"] as? Bool==true else{throw Failure.unavailable}
        var sorted=messages.keys.sorted().compactMap{messages[$0]}
        if sorted.count>256 { sorted=[sorted[0]]+Array(sorted.suffix(255));clipped=true }
        let title=try db.rows("SELECT substr(title,1,128) AS name FROM conversation_summaries WHERE conversation_id=?",[id]).first?["name"] as? String ?? ""
        if !s.project.isEmpty { projectFolder?(s.project) }
        if profile != nil {return ["name":title,"messages":sorted,"project":s.project]}
        return ["name":title,"messages":sorted,"truncated":clipped]
    }
}
