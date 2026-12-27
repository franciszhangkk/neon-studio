import Foundation
import CryptoKit
import SQLite3

/// Read the local Cindy desktop stores. No mutation of Cindy, plugin registration,
/// process scraping, or access to credentials. Message text is only fetched
/// by read(), a selected final in profile(), or the scoped taskPrompt() lookup.
final class CindySource {
    private let directory: URL
    private let currentTime: () -> Double
    private(set) var note = ""
    private(set) var bridgeOnline = false
    private var observed = Set<String>()
    private var awaiting = [String:Double]()

    // Cindy Desktop 0.1.190 keeps permission interactions in memory. This is
    // a local, optional summary from a metadata-only activity subscription.
    // No provider request ID is available or needed for the SQLite join.
    private struct Bridge: Decodable {
        struct Status: Decodable {
            let id: String, reason: String
            let approvals: Int, inputs: Int
            let startedAt: Double, endedAt: Double, askedAt: Double, resolvedAt: Double
            var pending: Bool { approvals > 0 || inputs > 0 }
            func matches(_ start:Double) -> Bool {
                // Event times are milliseconds. A dispatch can slightly precede
                // its persisted user row. Never attach an old request to a follow-up.
                let ms=start*1000
                return (startedAt==0 || startedAt>=ms-1000)
                    && max(askedAt,endedAt,resolvedAt,startedAt)>=ms-1000
                    && (!pending || askedAt>=ms)
            }
        }
        let version:Int, writtenAt:Double, droppedAt:Double
        let sessions:[Status]

        // The new plugin cannot reconstruct an approval already in progress
        // when it was enabled. Keep at most one status per session. A legacy
        // heartbeat alone never outranks the new plugin's actual events.
        func carryingRequests(from old:Bridge) -> Bridge {
            var byID=Dictionary(uniqueKeysWithValues:sessions.map {($0.id,$0)})
            for prior in old.sessions {
                // Keep explicit settlements too, so an approval inherited
                // during migration can leave the waiting state normally.
                guard prior.askedAt>max(droppedAt,old.droppedAt),
                      prior.pending || prior.resolvedAt>=prior.askedAt,
                      prior.reason != "error",prior.reason != "interrupted" else {continue}
                if let current=byID[prior.id] {
                    guard !current.pending,current.reason != "error",current.reason != "interrupted",
                          prior.askedAt>=current.startedAt,
                          prior.askedAt>max(current.askedAt,current.resolvedAt,current.endedAt),
                          prior.startedAt==0 || prior.startedAt+1000>=current.startedAt else {continue}
                }
                byID[prior.id]=prior
            }
            return Bridge(version:version,writtenAt:writtenAt,droppedAt:droppedAt,sessions:Array(byID.values))
        }
    }

    private func pluginRoot(for db:URL) -> URL {
        let owner=String(db.deletingPathExtension().lastPathComponent.dropFirst("cindy-".count))
        let digest=SHA256.hash(data:Data(owner.utf8)).prefix(10).map { String(format:"%02x",$0) }.joined()
        return directory.resolvingSymlinksInPath().appendingPathComponent("owners/\(digest)/ghost-fs")
    }

    private func bridge(in root:URL,now:Double) -> Bridge? {
        let unified="_ns__local__studio-discussion"
        var combined:Bridge?,legacy:Bridge?
        for instance in [unified,"_ns__local__studio-status","_root__studio-status","studio-status","_ns/_root/studio-status"] {
            let path=root.appendingPathComponent(instance+"/status.json")
            guard let attr=try? path.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
                  attr.isRegularFile==true,attr.isSymbolicLink==false,(attr.fileSize ?? Int.max)<=1_048_576,
                  path.resolvingSymlinksInPath().path==path.path,
                  let data=try? Data(contentsOf:path),data.count<=1_048_576,
                  let bridge=try? JSONDecoder().decode(Bridge.self,from:data),
                  bridge.version==1,bridge.writtenAt>0,bridge.writtenAt/1000<=now+10,
                  now-bridge.writtenAt/1000<=45,bridge.sessions.count<=4096,
                  bridge.droppedAt>=0,bridge.droppedAt<=bridge.writtenAt+10000,
                  Set(bridge.sessions.map(\.id)).count==bridge.sessions.count,
                  bridge.sessions.allSatisfy({ status in
                    idOK(status.id) && status.approvals>=0 && status.inputs>=0
                    && ["","completed","error","interrupted"].contains(status.reason)
                    && [status.startedAt,status.endedAt,status.askedAt,status.resolvedAt].allSatisfy {
                        $0>=0 && $0<=bridge.writtenAt+10000
                    }
                  }) else {continue}
            if instance==unified {combined=bridge}
            else if bridge.writtenAt > (legacy?.writtenAt ?? 0) {legacy=bridge}
        }
        guard let combined,let legacy else {return combined ?? legacy}
        return combined.carryingRequests(from:legacy)
    }

    // A shared model still creates a desktop session on this computer. Only
    // the discussion plugin's own registered requests are already represented
    // by a meeting guest. An absent or invalid index must never hide other work.
    private struct MeetingTasks: Decodable {
        struct Entry: Decodable { let id: String, at: Double }
        let version: Int
        let tasks: [Entry]
    }

    private func meetingTasks(in root:URL,now:Double,turns:[Row],store:Store) throws -> Set<String> {
        let file=root.appendingPathComponent("_ns__local__studio-discussion/meeting-tasks.json")
        let limit=300_000
        guard let info=try? file.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
              info.isRegularFile==true,info.isSymbolicLink==false,(info.fileSize ?? Int.max)<=limit,
              file.resolvingSymlinksInPath().path==file.path,
              let data=try? Data(contentsOf:file),data.count<=limit,
              let index=try? JSONDecoder().decode(MeetingTasks.self,from:data),
              index.version==1,index.tasks.count<=512 else {return []}
        var starts=[String:Double]()
        for row in turns {
            if let id=row["id"] {starts[id]=Self.seconds(row["start"])}
        }
        var registered=Set<String>()
        for task in index.tasks where task.at>0 && (-5.0...172800).contains(now-task.at) {
            guard let start=starts[task.id],(-5.0...100).contains(start-task.at),idOK(task.id) else {continue}
            registered.insert(task.id)
        }
        guard !registered.isEmpty else {return []}
        // One fresh session per question. A second user turn means the user
        // took it over, even when that happens inside the 90s dispatch window.
        let ids=String(decoding:try JSONEncoder().encode(registered),as:UTF8.self)
        let continued=try store.rows("""
            SELECT session_id AS id FROM messages
            WHERE session_id IN (SELECT value FROM json_each(?)) AND role='user'
              AND CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.delivery')='turn' ELSE 0 END
            GROUP BY session_id HAVING count(*)>1
            """,[ids])
        return registered.subtracting(continued.compactMap{$0["id"]})
    }

    init(directory: URL = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/Cindy"),
         now: @escaping () -> Double = { Date().timeIntervalSince1970 }) {
        self.directory = directory.standardizedFileURL
        self.currentTime = now
    }

    private enum Failure: LocalizedError {
        case store, unavailable
        var errorDescription: String? {
            switch self {
            case .store: return "暂时无法读取 Cindy 桌面记录"
            case .unavailable: return "本轮原文不可用，请在 Cindy 中查看"
            }
        }
    }

    private func stores() -> [URL] {
        let keys: Set<URLResourceKey> = [.isRegularFileKey,.isSymbolicLinkKey]
        let files = (try? FileManager.default.contentsOfDirectory(at:directory,
            includingPropertiesForKeys:Array(keys),options:.skipsHiddenFiles)) ?? []
        return files.filter { file in
            guard file.lastPathComponent.range(of:"^cindy-[a-zA-Z0-9_-]{1,128}[.]db$",options:.regularExpression) != nil,
                  let attr = try? file.resourceValues(forKeys:keys) else { return false }
            return attr.isRegularFile == true && attr.isSymbolicLink == false
        }.sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    private final class Store {
        private var db: OpaquePointer?
        private let path: String
        private let dormant: Bool

        init(_ file: URL) throws {
            path = file.path
            let fm = FileManager.default
            dormant = !fm.fileExists(atPath:path+"-wal") && !fm.fileExists(atPath:path+"-journal")
            // The shipped database uses WAL. A dormant database has no -shm
            // file and normal SQLite might otherwise create one on a read.
            // Never use immutable when a journal may contain newer state.
            if !dormant && !fm.fileExists(atPath:path+"-shm") { throw Failure.store }
            let uri = file.absoluteString + (dormant ? "?mode=ro&immutable=1" : "?mode=ro")
            guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil) == SQLITE_OK
            else { throw Failure.store }
            sqlite3_busy_timeout(db,80)
            guard sqlite3_exec(db,"BEGIN",nil,nil,nil) == SQLITE_OK else { throw Failure.store }
        }

        deinit { sqlite3_close(db) }

        lazy var sessionFields = Set(((try? rows("PRAGMA table_info(sessions)")) ?? []).compactMap{$0["name"]})
        lazy var visible: String = {
            let columns=["parent_session_id","created_by_session","orca_role","archived_at"]
            let plugin=sessionFields.isSuperset(of:columns) && (try? rows("""
                SELECT name FROM sqlite_master
                WHERE type='table' AND name IN ('bot_session_links','session_imports')
                """).count)==2
            return CindySource.visible(includePlugin:plugin)
        }()

        /// Bind all identifiers. Reading each database is one short consistent transaction.
        func rows(_ sql: String, _ args: [String] = []) throws -> [Row] {
            var stmt: OpaquePointer?
            defer { sqlite3_finalize(stmt) }
            guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK else { throw Failure.store }
            for (i,arg) in args.enumerated() {
                guard sqlite3_bind_text(stmt,Int32(i+1),arg,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK
                else { throw Failure.store }
            }
            var result=[Row]()
            while true {
                switch sqlite3_step(stmt) {
                case SQLITE_ROW:
                    var row=Row()
                    for c in 0..<sqlite3_column_count(stmt) {
                        if let col=sqlite3_column_name(stmt,c),let value=sqlite3_column_text(stmt,c) {
                            let len=Int(sqlite3_column_bytes(stmt,c))
                            row[String(cString:col)] = String(decoding:UnsafeBufferPointer(start:value,count:len),as:UTF8.self)
                        }
                    }
                    result.append(row)
                case SQLITE_DONE:
                    if dormant && (FileManager.default.fileExists(atPath:path+"-wal") ||
                                    FileManager.default.fileExists(atPath:path+"-journal")) { throw Failure.store }
                    return result
                default: throw Failure.store
                }
            }
        }
    }
    private typealias Row = [String:String]

    // status=active means "not archived", never "running". Do not adopt
    // dialogue guests, other plugins' tasks, or unprovable legacy ownership.
    // Check the original plugin even after later manual turns or a clear.
    private static func visible(includePlugin:Bool) -> String {
        let plugin = includePlugin ? """
            OR (s.source='plugin' AND s.workspace_kind='project' AND s.archived_at IS NULL
                AND coalesce(nullif(s.project_dir,''),nullif(s.working_dir,''),s.worktree_path,'') LIKE '/%'
                AND coalesce(s.parent_session_id,'')='' AND coalesce(s.created_by_session,'')=''
                AND coalesce(s.orca_role,'')!='worker'
                AND NOT EXISTS(SELECT 1 FROM bot_session_links WHERE session_id=s.id)
                AND NOT EXISTS(SELECT 1 FROM session_imports WHERE session_id=s.id)
                AND (SELECT CASE WHEN json_valid(agent_meta) THEN json_extract(agent_meta,'$.sourcePlugin.pluginId') END
                     FROM messages WHERE session_id=s.id AND role='user'
                     ORDER BY created_at,rowid LIMIT 1)='_ns__local__studio-discussion')
            """ : ""
        return """
            s.status='active' AND s.hidden_at IS NULL AND s.remote_host_id IS NULL
            AND (s.source='desktop' \(plugin)) AND u.rewind_at IS NULL
            AND u.role='user' AND (s.cleared_at IS NULL OR u.created_at>s.cleared_at)
            AND CASE WHEN json_valid(u.agent_meta)
                THEN json_extract(u.agent_meta,'$.delivery')='turn'
                 AND json_extract(u.agent_meta,'$.sessionImport') IS NULL
                 AND NOT coalesce(json_extract(u.agent_meta,'$.botTaskCoordination'),0)
                 AND NOT coalesce(json_extract(u.agent_meta,'$.botPrivateReply'),0)
                ELSE 0 END
            """
    }
    private static let currentTurn = """
        u.rowid=(SELECT n.rowid FROM messages n WHERE n.session_id=s.id AND n.role='user'
                 AND n.rewind_at IS NULL AND CASE WHEN json_valid(n.agent_meta)
                 THEN json_extract(n.agent_meta,'$.delivery')='turn' ELSE 0 END
                 ORDER BY n.created_at DESC,n.rowid DESC LIMIT 1)
        """
    private static let linked = """
        m.session_id=u.session_id AND m.created_at>=u.created_at AND m.rewind_at IS NULL
        AND CASE WHEN json_valid(m.agent_meta)
            THEN json_extract(m.agent_meta,'$.replyToClientId')=u.client_id
             AND json_extract(m.agent_meta,'$.sessionImport') IS NULL
             AND NOT coalesce(json_extract(m.agent_meta,'$.botTaskCoordination'),0)
             AND NOT coalesce(json_extract(m.agent_meta,'$.botPrivateReply'),0)
            ELSE 0 END
        """
    private static func children(_ store:Store) -> String {
        """
        FROM subagent_runs r
        JOIN sessions s ON s.id=r.session_id
        JOIN messages u ON u.session_id=r.session_id
        JOIN messages m ON m.tool_use_id=r.parent_tool_use_id AND m.role='tool_use'
        WHERE \(store.visible) AND \(linked)
          AND r.started_at>=u.created_at AND r.rewind_at IS NULL AND r.deleted_at IS NULL
        """
    }
    private static func seconds(_ value: String?) -> Double {
        (Double(value ?? "") ?? 0)/1000
    }
    private func idOK(_ value: String) -> Bool {
        value.range(of:"^[A-Za-z0-9_-]{1,128}$",options:.regularExpression) != nil
    }
    func target(id: String) -> URL? {
        guard idOK(id) else { return nil }
        return URL(string:"cindy://session/"+id)
    }

    private static let projectColumn = """
        CASE WHEN s.workspace_kind='project'
          THEN coalesce(nullif(s.project_dir,''),nullif(s.working_dir,''),s.worktree_path,'')
          ELSE '' END AS project
        """

    // Cindy persists tool_use as {toolUseId, toolName, input}. Classify only
    // the top-level name in SQLite. Neither custom tool names nor arguments
    // leave the database. A call is not evidence of its outcome.
    private static let toolStep = """
        CASE WHEN m.role='tool_use' AND json_valid(m.content) THEN
          CASE lower(json_extract(m.content,'$.toolName'))
            WHEN 'read' THEN '读取文件' WHEN 'read_file' THEN '读取文件'
            WHEN 'notebookread' THEN '读取文件' WHEN 'view_image' THEN '查看图片'
            WHEN 'edit' THEN '更新文件' WHEN 'edit_file' THEN '更新文件'
            WHEN 'write' THEN '更新文件' WHEN 'write_file' THEN '更新文件'
            WHEN 'multiedit' THEN '更新文件' WHEN 'notebookedit' THEN '更新文件'
            WHEN 'apply_patch' THEN '更新文件' WHEN 'patch_file' THEN '更新文件'
            WHEN 'grep' THEN '搜索文件' WHEN 'glob' THEN '搜索文件'
            WHEN 'websearch' THEN '查找资料' WHEN 'web_search' THEN '查找资料'
            WHEN 'webfetch' THEN '查找资料' WHEN 'web_fetch' THEN '查找资料'
            WHEN 'bash' THEN '执行本地命令' WHEN 'powershell' THEN '执行本地命令'
            WHEN 'shell' THEN '执行本地命令' WHEN 'local_shell' THEN '执行本地命令'
            WHEN 'exec_command' THEN '执行本地命令' WHEN 'run_command' THEN '执行本地命令'
          END
        END AS tool_step
        """

    private func activeTurns(in store:Store, since cutoff:Double, bridge:Bridge?) throws -> [Row] {
        let fields=store.sessionFields
        let lifecycle=fields.contains("active_turn_started_at") && fields.contains("last_turn_ended_at")
        let started=lifecycle ? "s.active_turn_started_at" : "NULL"
        let ended=lifecycle ? "s.last_turn_ended_at" : "NULL"
        let pending=bridge?.sessions.filter(\.pending).map(\.id) ?? []
        let pinned=String(decoding:try JSONEncoder().encode(pending),as:UTF8.self)
        let sql = """
        SELECT s.id AS id, u.id AS turn, u.created_at AS start,
          \(started) AS started, \(ended) AS ended,
          \(Self.projectColumn)
        FROM sessions s JOIN messages u ON u.session_id=s.id
        WHERE \(store.visible)
          AND (max(coalesce(s.last_activity_at,0),s.updated_at,coalesce(s.user_send_at,0))>=cast(? AS INTEGER)
               OR \(started)>coalesce(\(ended),0) OR s.id IN (SELECT value FROM json_each(?))
               OR EXISTS (SELECT 1 FROM messages m WHERE m.role='ask_user' AND \(Self.linked)
                        AND CASE WHEN json_valid(m.content)
                            THEN json_extract(m.content,'$.status') IN ('pending','waiting','open') ELSE 0 END))
          AND \(Self.currentTurn)
        ORDER BY s.updated_at DESC
        """
        return try store.rows(sql,[String(Int64(cutoff*1000)),pinned])
    }

    private func snapshot(_ store:Store,_ now:Double,_ bridge:Bridge?,_ pluginRoot:URL) throws -> [[String:Any]] {
        var result=[[String:Any]]()
        let statuses=Dictionary(uniqueKeysWithValues:(bridge?.sessions ?? []).map{($0.id,$0)})
        let roots=try activeTurns(in:store,since:now-86400,bridge:bridge)
        guard !roots.isEmpty else {return []}
        // Read *after* fixing the SQLite snapshot. The plugin registers before
        // sending, so a newly visible turn cannot race an older task list.
        let meetings=try meetingTasks(in:pluginRoot,now:now,turns:roots,store:store)
        for root in roots {
            guard let id=root["id"],let turn=root["turn"],!meetings.contains(id),idOK(id),idOK(turn) else { continue }
            let start=Self.seconds(root["start"])
            guard start>0 && start<=now+10 else { continue }
            let path=root["project"] ?? ""
            let project=path.hasPrefix("/") ? URL(fileURLWithPath:path).standardizedFileURL.path : ""
            let key=id+"/"+turn
            let started=Self.seconds(root["started"]),ended=Self.seconds(root["ended"])
            let liveTurn=started>=start-1 && started>ended
            let hasStopped=ended>=start && ended>=started && ended<=now+10
            let signal=statuses[id].flatMap { $0.matches(start) ? $0 : nil }
            let events=try store.rows("""
                SELECT m.role,m.created_at AS at,
                  json_extract(m.agent_meta,'$.turnCompleted') AS completed,
                  json_extract(m.agent_meta,'$.stopReason') AS stop,
                  \(Self.toolStep),
                  CASE WHEN m.role='ask_user' AND json_valid(m.content)
                    THEN json_extract(m.content,'$.status') END AS ask
                FROM messages u JOIN messages m ON m.session_id=u.session_id
                WHERE u.id=? AND u.session_id=? AND \(Self.linked)
                ORDER BY m.created_at DESC,m.rowid DESC LIMIT 12
                """,[turn,id])
            var state="working",step="收到任务",at=start,waitingKind=""
            var log:[[String:Any]]=[["at":start,"step":step]]
            var incomplete=false
            for event in events.reversed() {
                var label:String
                var stage="working"
                switch event["role"] {
                case "assistant":
                    if event["completed"]=="0" { incomplete=true }
                    if ["aborted","cancelled","canceled","interrupted"].contains(event["stop"] ?? "") {
                        stage="aborted";label="本轮已中断"
                    } else if ["error","failed"].contains(event["stop"] ?? "") {
                        stage="failed";label="本轮失败"
                    } else if event["completed"]=="1" {
                        stage="done";label="本轮已完成"
                    } else { label="更新了任务进展" }
                case "error": stage="failed";label="任务报告错误"
                case "tool_use": label=event["tool_step"] ?? "调用了工具"
                case "tool_result": label="收到了工具结果"
                case "thinking": label="分析任务"
                case "ask_user":
                    if ["pending","waiting","open"].contains(event["ask"] ?? "") {
                        stage="waiting";label="等待你的回答"
                    } else if ["cancelled","canceled","rejected"].contains(event["ask"] ?? "") {
                        label="提问已取消"
                        if hasStopped {stage="aborted"}
                    } else { label="更新了提问状态" }
                default:continue
                }
                at=Self.seconds(event["at"])
                if label==step { log.removeLast() }
                step=label;state=stage
                log.append(["at":at,"step":step])
            }
            guard at>0 && at<=now+10 else {continue}
            func mark(_ next:String,_ label:String,_ when:Double) {
                state=next;at=max(at,when)
                if step==label || step=="本轮已完成" {log.removeLast()}
                step=label;log.append(["at":at,"step":label])
            }
            // Parallel tools may keep writing after a question. Query pending
            // requests independently of the trailing twelve progress entries.
            let open=try store.rows("""
                SELECT max(m.created_at) AS at FROM messages u JOIN messages m ON m.session_id=u.session_id
                WHERE u.id=? AND u.session_id=? AND m.role='ask_user' AND \(Self.linked)
                 AND CASE WHEN json_valid(m.content) THEN json_extract(m.content,'$.status')
                    IN ('pending','waiting','open') ELSE 0 END
                """,[turn,id])
            let askAt=Self.seconds(open.first?["at"])
            let settled=(signal?.resolvedAt ?? 0)/1000,terminal=(signal?.endedAt ?? 0)/1000
            let failure=signal?.reason=="error" || signal?.reason=="interrupted"
            let interrupted=signal?.reason=="interrupted"
            if failure && terminal>=start {
                mark(interrupted ? "aborted" : "failed",interrupted ? "本轮已中断" : "任务报告错误",terminal)
            } else if let signal,signal.pending {
                waitingKind=signal.approvals>0 ? "approval" : "input"
                mark("waiting",waitingKind=="approval" ? "等待你的审批" : "等待你的回答",signal.askedAt/1000)
            } else if let asked=awaiting[key],settled<asked && at<=asked && !["failed","aborted"].contains(state) {
                // A lost heartbeat is not an approval or a completed delivery.
                mark("unknown","审批状态待确认",asked)
            } else if state=="working" || state=="waiting" {
                if hasStopped && ended>=at && incomplete {
                    mark("aborted","本轮未完成",ended)
                } else if askAt>settled && askAt<=now+10 && !(hasStopped && ended>=askAt) {
                    waitingKind="input"
                    mark("waiting","等待你的回答",askAt)
                } else if settled>=at && settled>0 && terminal<settled {
                    mark("working","已结束等待",settled)
                } else if hasStopped && ended>=at {
                    mark("unknown","本轮已停止，结果待确认",ended)
                } else if state=="waiting" && settled>=askAt {
                    mark("unknown","等待后续结果",settled)
                }
            } else if state=="done" {
                // A plan can finish generating before Cindy requests approval.
                // An approval-end event is NOT a verdict and earns no reward.
                if let signal,signal.askedAt>0,settled>0,
                   max(terminal,at)<signal.askedAt/1000 {
                    mark("unknown","等待后续结果",settled)
                } else if liveTurn && terminal==0 {
                    mark("working","等待本轮结束",at)
                } else if bridge != nil && now-max(terminal,at)<4 && observed.contains(key) {
                    mark("working","确认交付状态",max(terminal,at))
                }
            }
            // Missing terminal events are not proof of indefinite work. A
            // stale open turn never hires an employee or releases a reward.
            if state=="working" && now-at>120 {
                guard observed.contains(key) else { continue }
                state="unknown";step="状态待确认"
            }
            var row:[String:Any]=["source":"cindy","id":id,"parent":"","turn":turn,"project":project,
                                  "start":start,"at":at,"step":step,"log":Array(log.suffix(5)),"state":state]
            if state=="waiting" {row["waitingKind"]=waitingKind.isEmpty ? "input" : waitingKind}
            result.append(row)
            let childRows=try store.rows("""
                SELECT DISTINCT r.id,r.status,r.started_at AS start,r.updated_at AS at,r.ended_at AS end
                \(Self.children(store)) AND u.id=? AND s.id=?
                ORDER BY r.started_at
                """,[turn,id])
            for child in childRows {
                guard let cid=child["id"],idOK(cid) else {continue}
                let begin=Self.seconds(child["start"])
                let last=Self.seconds(child["end"] ?? child["at"])
                guard begin>=start && last>=begin && last<=now+10 else { continue }
                let status:String,action:String
                switch child["status"] {
                case "completed","succeeded": status="done";action="已向主理人交接"
                case "cancelled","canceled","aborted","interrupted": status="aborted";action="助手已中断"
                case "error","failed": status="failed";action="助手任务失败"
                case "running":
                    guard child["end"]==nil,now-last<=120,state=="working"||state=="waiting" else {continue}
                    status="working";action="协作处理中"
                default:continue
                }
                result.append(["source":"cindy","id":cid,"parent":id,"turn":cid,"project":project,
                               "start":begin,"at":last,"step":action,"state":status,
                               "log":[["at":begin,"step":"加入协作"],["at":last,"step":action]]])
            }
        }
        return result
    }

    func snapshot() throws -> [[String:Any]] {
        var result=[[String:Any]](),failures=0
        bridgeOnline=false
        let files=stores(),now=currentTime()
        guard !files.isEmpty else { note="未找到 Cindy 桌面记录";throw Failure.store }
        for file in files {
            let root=pluginRoot(for:file)
            let signal=bridge(in:root,now:now)
            if signal != nil {bridgeOnline=true}
            do { result.append(contentsOf:try snapshot(Store(file),now,signal,root)) }
            catch { failures+=1 }
        }
        if failures==files.count { note="暂时无法读取 Cindy 桌面记录";throw Failure.store }
        note=failures>0 ? "部分 Cindy 数据暂不可用" : bridgeOnline ? "" : "未接入 Cindy 审批事件"
        var ids=Set<String>()
        result=result.sorted { ($0["at"] as? Double ?? 0)>($1["at"] as? Double ?? 0) }.filter {
            ids.insert($0["id"] as? String ?? "").inserted
        }
        observed=Set(result.compactMap { r in
            guard r["parent"] as? String=="", let id=r["id"] as? String,let turn=r["turn"] as? String,
                  ["working","waiting","unknown"].contains(r["state"] as? String ?? "") else {return nil}
            return id+"/"+turn
        })
        awaiting=awaiting.filter { observed.contains($0.key) }
        for row in result {
            guard let id=row["id"] as? String,let turn=row["turn"] as? String else {continue}
            let key=id+"/"+turn
            if row["state"] as? String=="waiting",row["waitingKind"] as? String=="approval" {
                awaiting[key]=row["at"] as? Double
            } else if row["state"] as? String != "unknown" { awaiting.removeValue(forKey:key) }
        }
        return result
    }

    // A follow-up may arrive between the floor poll and local topic matching.
    // Recheck the exact user turn and exclude guest tasks before reading any
    // text, in one SQLite snapshot. No prompt is stored on the activity rows.
    func taskPrompt(id:String,turn:String) -> String? {
        guard id != turn,idOK(id),idOK(turn) else {return nil}
        for file in stores() {
            guard let store=try? Store(file),
                  let start=try? store.rows("""
                    SELECT u.created_at AS start FROM sessions s JOIN messages u ON u.session_id=s.id
                    WHERE s.id=? AND u.id=? AND \(store.visible) AND \(Self.currentTurn)
                    """,[id,turn]).first?["start"] else {continue}
            guard let meetings=try? meetingTasks(in:pluginRoot(for:file),now:currentTime(),
                       turns:[["id":id,"start":start]],store:store), !meetings.contains(id) else {return nil}
            // Plain text and top-level text only. Do not fall back to the
            // serialized payload of an attachment or a damaged JSON envelope.
            let text=try? store.rows("""
                SELECT substr(CASE WHEN json_valid(content) THEN
                  CASE WHEN json_type(content,'$.text')='text' THEN json_extract(content,'$.text')
                       WHEN json_type(content)='text' THEN json_extract(content,'$') END
                  WHEN substr(ltrim(content,char(9,10,13,32)),1,1) NOT IN ('{','[') THEN content
                  END,1,2048) AS prompt
                FROM messages WHERE session_id=? AND id=? AND role='user'
                """,[id,turn]).first?["prompt"]
            guard let text,!text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else {return nil}
            return text
        }
        return nil
    }

    // A catalogue row needs only the selected completed reply. Do not
    // materialize the user's message, tool inputs or in-flight responses.
    func profile(id:String,turn:String,allows:(String)->Bool) -> [String:Any]? {
        guard idOK(id),idOK(turn),id != turn else {return nil}
        for file in stores() {
            guard let db=try? Store(file),let row=try? db.rows("""
                SELECT substr(s.title,1,120) AS name, \(Self.projectColumn)
                FROM sessions s JOIN messages u ON u.session_id=s.id
                WHERE s.id=? AND u.id=? AND \(db.visible)
                """,[id,turn]).first, let path=row["project"],path.hasPrefix("/") else {continue}
            let folder=URL(fileURLWithPath:path).standardizedFileURL.path
            guard allows(folder) else {continue}
            guard let final=try? db.rows("""
                SELECT substr(m.content,1,6000) AS text
                FROM messages u JOIN messages m ON m.session_id=u.session_id
                WHERE u.id=? AND u.session_id=? AND m.role='assistant' AND \(Self.linked)
                  AND json_extract(m.agent_meta,'$.turnCompleted')=1
                  AND coalesce(json_extract(m.agent_meta,'$.assistantPhase'),'') IN ('','final_answer')
                ORDER BY m.created_at DESC,m.rowid DESC LIMIT 1
                """,[turn,id]).first,let text=final["text"],!text.isEmpty else {continue}
            let reply:[String:Any]=["role":"assistant","text":text,"final":true]
            return ["name":row["name"] ?? "","project":folder,"messages":[reply]]
        }
        return nil
    }

    func read(id:String,turn:String,projectFolder: ((String)->Void)? = nil) throws -> [String:Any] {
        guard idOK(id),idOK(turn) else {throw Failure.unavailable}
        for file in stores() {
            guard let store=try? Store(file) else {continue}
            if let body=try? transcript(store,id,turn,projectFolder:projectFolder) {return body}
        }
        throw Failure.unavailable
    }

    private func transcript(_ store:Store,_ id:String,_ turn:String,projectFolder: ((String)->Void)?) throws -> [String:Any] {
        let records:[Row],name:String,project:String?
        if id==turn {
            let match=try store.rows("""
                SELECT r.status,substr(r.title,1,120) AS name, \(Self.projectColumn)
                \(Self.children(store)) AND r.id=? LIMIT 1
                """,[id])
            guard let run=match.first else {throw Failure.unavailable}
            name=run["name"] ?? ""
            project=run["project"]
            records=try store.rows("""
                SELECT 'assistant' AS role,json_extract(entry,'$.occurredAt') AS at,
                    substr(json_extract(entry,'$.content'),1,524289) AS text
                FROM subagent_transcript_entries WHERE run_id=? AND json_valid(entry)
                    AND json_extract(entry,'$.role')='subagent' AND json_type(entry,'$.content')='text'
                ORDER BY sequence DESC LIMIT 257
                """,[id])
        } else {
            let match=try store.rows("""
                SELECT substr(s.title,1,120) AS name, \(Self.projectColumn)
                FROM sessions s JOIN messages u ON u.session_id=s.id
                WHERE s.id=? AND u.id=? AND \(store.visible)
                """,[id,turn])
            guard let session=match.first else {throw Failure.unavailable}
            name=session["name"] ?? ""
            project=session["project"]
            records=try store.rows("""
                SELECT m.created_at AS at,m.role,
                  CASE WHEN m.role='assistant' THEN json_extract(m.agent_meta,'$.turnCompleted') ELSE 0 END AS final,
                  substr(CASE WHEN m.role='user' AND json_valid(m.content) THEN
                        CASE WHEN json_type(m.content)='object' AND json_type(m.content,'$.text')='text'
                        THEN json_extract(m.content,'$.text') WHEN json_type(m.content)='object' THEN ''
                        ELSE m.content END ELSE m.content END,1,524289) AS text
                FROM messages u JOIN messages m ON m.session_id=u.session_id
                WHERE u.id=? AND u.session_id=? AND
                    (m.id=u.id OR (m.role='assistant' AND \(Self.linked)
                      AND coalesce(json_extract(m.agent_meta,'$.assistantPhase'),'') IN ('','commentary','final_answer')))
                ORDER BY (m.id=u.id) DESC,m.created_at DESC,m.rowid DESC LIMIT 257
                """,[turn,id])
        }
        var messages=[[String:Any]](),budget=1024*1024,clipped=records.count>256
        for row in records.prefix(256) {
            guard let body=row["text"],!body.isEmpty else {continue}
            if budget==0 {clipped=true;break}
            let cap=min(512*1024,budget)
            let text=String(decoding:body.utf8.prefix(cap),as:UTF8.self)
            if body.utf8.count>cap {clipped=true}
            budget=max(0,budget-text.utf8.count)
            messages.append(["role":row["role"] ?? "assistant","text":text,"at":Self.seconds(row["at"]),
                             "final":row["final"]=="1"])
        }
        messages.sort { ($0["at"] as? Double ?? 0)<($1["at"] as? Double ?? 0) }
        if let project, project.hasPrefix("/") {
            projectFolder?(URL(fileURLWithPath:project).standardizedFileURL.path)
        }
        return ["name":name,"messages":messages,"truncated":clipped]
    }
}
