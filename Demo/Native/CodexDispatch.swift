import Foundation
import Darwin

extension DispatchProvider {
    var action:String { "start"+title }
    var helper:String { rawValue+"_dispatch" }
    var title:String {
        switch self {
        case .codex: return "Codex"
        case .deepseek: return "DeepSeek"
        case .cindy: return "Cindy"
        case .antigravity: return "Antigravity"
        }
    }

    func confirmation(new:Bool, english:Bool = false) -> String {
        let app=self == .deepseek ? "DeepSeek Harness" : title
        if english {
            let quota = self == .cindy ? "your account or shared quota" : "your current account quota"
            let note: String
            switch self {
            case .cindy:
                note = new ? "New chats use Cindy’s current task settings and default permissions (ask). " :
                    "The original model and permissions will carry over, including any automatic approvals. Full-access tasks cannot be resumed. "
            case .deepseek:
                note = new ? "New chats use DeepSeek Flash. " : ""
            case .antigravity:
                note = "Neon Studio will switch to Antigravity and temporarily use the clipboard. Wait for it to finish. Only Request Review mode is supported. "
            case .codex: note = ""
            }
            return "The task and selected text will be sent to the local \(app) app and use \(quota). \(note)The task may read and write files as allowed by your project permissions. Neon Studio will not grant additional permissions on your behalf."
        }
        let quota=self == .cindy ? "账号或分享额度" : "当前账号额度"
        let detail:String
        switch self {
        case .cindy:
            detail=new ? "新对话使用 Cindy 当前任务配置和默认权限（ask）。" :
                "沿用原任务的模型和权限，可能会自动审批。完全访问任务无法续接。"
        case .deepseek: detail=new ? "新对话使用 DeepSeek Flash。" : ""
        case .antigravity:
            detail="会切到 Antigravity 桌面并临时使用剪贴板，请稍候再操作。仅支持请求审核（Request Review）。"
        case .codex: detail=""
        }
        return "任务和随附文字将发给本机 \(app)，使用\(quota)。\(detail)任务可按项目权限读写文件。工作室不会代你批准额外权限。"
    }
}

/// One private pipe to one live worker. Closing is irreversible, including when
/// shutdown races process startup. No socket address or raw RPC ID reaches JS.
final class DispatchDecisionChannel {
    private let lock=NSLock()
    private var writer:FileHandle?
    private var closed=false
    var connected:Bool {
        lock.lock();defer {lock.unlock()}
        return !closed && writer != nil
    }
    func attach(_ handle:FileHandle) {
        lock.lock();defer {lock.unlock()}
        if closed {try? handle.close();return}
        _ = fcntl(handle.fileDescriptor,F_SETNOSIGPIPE,1)
        let flags=fcntl(handle.fileDescriptor,F_GETFL)
        _ = fcntl(handle.fileDescriptor,F_SETFL,flags | O_NONBLOCK)
        writer=handle
    }
    @discardableResult func send(_ value:WorkRow)->Bool {
        guard let bytes=try? JSONSerialization.data(withJSONObject:value),bytes.count<4096 else {return false}
        lock.lock();defer {lock.unlock()}
        guard !closed,let writer else {return false}
        let line=bytes+Data([10])
        let count=line.withUnsafeBytes { Darwin.write(writer.fileDescriptor,$0.baseAddress,line.count) }
        if count==line.count {return true}
        closed=true;try? writer.close();self.writer=nil;return false
    }
    func close() {
        lock.lock();defer {lock.unlock()}
        closed=true;try? writer?.close();writer=nil
    }
}

extension CodexDispatch {
    /// Call on the main queue after reserving a task, before launching its helper.
    func openApprovalChannel(_ id:String)->DispatchDecisionChannel? {
        guard active[id] != nil,channels[id]==nil,
              let t=tickets.first(where:{$0.requestId==id}),
              [.codex,.deepseek].contains(t.provider) else {return nil}
        let channel=DispatchDecisionChannel()
        channels[id]=channel
        return channel
    }

    @discardableResult func acceptApproval(_ event:WorkRow,id:String)->Bool {
        guard active[id] != nil,
              let t=tickets.first(where:{$0.requestId==id}),t.state=="started",
              [.codex,.deepseek].contains(t.provider),
              event["requestId"] as? String==id,event["source"] as? String==t.provider.rawValue,
              event["threadId"] as? String==t.threadId,event["turnId"] as? String==t.turnId,
              let aid=event["approvalId"] as? String,UUID(uuidString:aid)?.uuidString.lowercased()==aid,
              let state=event["state"] as? String else {return false}
        var pending=approvals[id] ?? []
        if state=="approvalResolved" {
            guard let i=pending.firstIndex(where:{$0["approvalId"] as? String==aid}),
                  let status=event["status"] as? String,["allowed","denied","stale"].contains(status) else {return false}
            pending.remove(at:i)
            resolvedApprovals.insert(id)
        } else if state=="approval" {
            guard channels[id]?.connected==true,seenApprovals[id]?.contains(aid) != true,pending.count<64,
                  let kind=event["kind"] as? String,kind.utf8.count<=80,
                  let title=event["title"] as? String,!title.isEmpty,title.count<=256,
                  let details=event["details"] as? String,!details.isEmpty,details.utf8.count<=128*1024,
                  let allow=event["canAllow"] as? Bool else {return false}
            var row:WorkRow=["approvalId":aid,"dispatchId":id,"threadId":t.threadId,"turnId":t.turnId,
                             "kind":kind,"title":title,"details":details,"canAllow":allow,"state":"pending"]
            if let label=event["allowLabel"] as? String,label.count<=40 {row["allowLabel"]=label}
            if let expiry=event["expiresAt"] as? Double,expiry.isFinite {row["expiresAt"]=expiry}
            pending.append(row)
            seenApprovals[id,default:[]].insert(aid)
        } else {return false}
        approvals[id]=pending
        return true
    }

    /// Authorize from current native state, not arbitrary identifiers supplied
    /// by a web frame. A failed/uncertain write remains locked until withdrawal.
    func decideApproval(_ data:WorkRow,projects:[WorkRow],disabled:Set<String>)->String {
        guard let id=data["dispatchId"] as? String,let aid=data["approvalId"] as? String,
              let decision=data["decision"] as? String,["allow","deny"].contains(decision),
              let t=tickets.first(where:{$0.requestId==id}),t.state=="started",active[id] != nil,
              !disabled.contains(t.provider.rawValue),
              projects.contains(where:{$0["studio"] as? String==t.studio && $0["active"] as? Bool==true}),
              data["value"] as? String==t.threadId+"/"+t.turnId,
              let i=approvals[id]?.firstIndex(where:{$0["approvalId"] as? String==aid}),
              let row=approvals[id]?[i],row["state"] as? String=="pending",
              decision=="deny" || row["canAllow"] as? Bool==true,
              let channel=channels[id],channel.connected else {return "stale"}
        if let expiry=row["expiresAt"] as? Double,expiry<=Date().timeIntervalSince1970 {return "stale"}
        approvals[id]?[i]["state"]="sending"
        let sent=channel.send(["action":"approvalDecision","requestId":id,"approvalId":aid,
                               "threadId":t.threadId,"turnId":t.turnId,"decision":decision])
        if !sent {approvals[id]?[i]["state"]="uncertain"}
        return sent ? "sending":"uncertain"
    }

    /// The pipe knows about approvals before the transcript poll necessarily
    /// does. Supply a temporary employee row, scoped to the confirmed dispatch.
    func approvalRows(_ rows:[WorkRow],projects:[WorkRow],disabled:Set<String> = [])->[WorkRow] {
        // Receipt notifications lead the log poll. Do not resurrect a resolved
        // approval as a "go back to the agent" button during that interval.
        var result=rows.map { original -> WorkRow in
            guard original["state"] as? String=="waiting",original["waitingKind"] as? String=="approval",
                  original["parent"] as? String=="",original["guest"]==nil,
                  let t=tickets.first(where:{resolvedApprovals.contains($0.requestId) &&
                      $0.threadId==original["id"] as? String && $0.turnId==original["turn"] as? String &&
                      $0.studio==original["studio"] as? String && $0.provider.rawValue==original["source"] as? String}),
                  ["started","finished","interrupted","failed","attention"].contains(t.state) else {return original}
            var row=original
            row.removeValue(forKey:"waitingKind")
            row["state"]=["finished":"done","interrupted":"aborted","failed":"failed","attention":"failed"][t.state] ?? "working"
            row["step"]=t.state=="started" ? "审批已处理，继续执行" : "本轮已结束"
            return row
        }
        for t in tickets where t.state=="started" && active[t.requestId] != nil {
            guard !disabled.contains(t.provider.rawValue),
                  projects.contains(where:{$0["studio"] as? String==t.studio && $0["active"] as? Bool==true}),
                  let stored=approvals[t.requestId],!stored.isEmpty else {continue}
            let pending=stored.map { item -> WorkRow in
                guard channels[t.requestId]?.connected != true else {return item}
                var disconnected=item
                disconnected["state"]="uncertain";disconnected["canAllow"]=false
                return disconnected
            }
            let existing=result.firstIndex(where:{$0["id"] as? String==t.threadId && $0["parent"] as? String==""})
            var row:WorkRow
            if let i=existing {
                let candidate=result[i]
                guard candidate["source"] as? String==t.provider.rawValue,candidate["studio"] as? String==t.studio,
                      candidate["guest"]==nil,candidate["temporary"] as? Bool != true,
                      candidate["turn"] as? String==t.turnId || candidate["turn"] as? String==active[t.requestId] else {continue}
                row=candidate
            } else {
                row=["id":t.threadId,"parent":"","studio":t.studio,"source":t.provider.rawValue,
                     "at":t.at,"start":t.at,"log":[WorkRow](),"assistants":0,"temporary":false]
            }
            row["turn"]=t.turnId;row["state"]="waiting";row["waitingKind"]="approval"
            row["step"]="等待你审批";row["approvals"]=pending
            if let i=existing {result[i]=row} else {result.append(row)}
        }
        return result
    }
}

/// Receipt metadata only. Never retain the instruction, attachment, or model output.
/// All mutations run on the app's main queue. Workers have their own pipes.
final class CodexDispatch {
    struct Ticket: Codable {
        let requestId:String
        let studio:String
        let from:String
        let target:String
        let at:Double
        // v1 Codex receipts predate the source field.
        let source:DispatchProvider?
        var purpose:String?
        var provider:DispatchProvider {source ?? .codex}
        var state="starting"
        var threadId=""
        var turnId=""
        var json:WorkRow {
            var row:WorkRow=["requestId":requestId,"studio":studio,"from":from,"target":target,
                             "source":provider.rawValue,"at":at,"state":state,"threadId":threadId,"turnId":turnId]
            if let purpose {row["purpose"]=purpose}
            return row
        }
    }

    static let busy="该任务正在派发或已经处理，请先查看档案室的派工记录。"
    static let unknown="未确认派工结果，请先在原应用核对，请勿重复发送。"
    private let defaults:UserDefaults
    private let key="studioCodexDispatch.v1"
    private var tickets=[Ticket]()
    // A reservation carries the last confirmed turn until the worker exits.
    private var active=[String:String]()
    private var seen=Set<String>()
    // Live approvals and their pipes are deliberately never encoded in receipts.
    private var channels=[String:DispatchDecisionChannel]()
    private var approvals=[String:[WorkRow]]()
    private var seenApprovals=[String:Set<String>]()
    private var resolvedApprovals=Set<String>()

    init(defaults:UserDefaults = .standard) {
        self.defaults=defaults
        if let data=defaults.data(forKey:key),let items=try? JSONDecoder().decode([Ticket].self,from:data) {
            tickets=items.filter { Self.current($0) }.map { t in
                var saved=t
                if ["starting","started"].contains(saved.state) {saved.state="unknown"}
                return saved
            }
            seen=Set(tickets.map(\.requestId))
        }
    }
    private static func current(_ t:Ticket)->Bool {
        Date().timeIntervalSince1970-t.at<48*3600
    }
    var records:[WorkRow] { tickets.filter { Self.current($0) || active[$0.requestId] != nil }.map(\.json) }
    private func save(){
        tickets.removeAll { !Self.current($0) && active[$0.requestId] == nil }
        resolvedApprovals.formIntersection(Set(tickets.map(\.requestId)))
        if let data=try? JSONEncoder().encode(tickets) { defaults.set(data,forKey:key) }
    }
    func known(_ id:String)->Bool {
        tickets.contains { $0.threadId==id && $0.provider.validThread(id) && Self.current($0) }
    }

    func completedSummary(requestId:String,studio:String)->Ticket? {
        tickets.first { t in
            t.requestId==requestId && t.studio==studio && Self.current(t) &&
            t.purpose=="handoffSummary" && t.state=="finished" &&
            !t.target.isEmpty && t.from==t.target && t.threadId==t.target &&
            t.provider.validThread(t.threadId) && t.provider.validTurn(t.turnId,in:t.threadId)
        }
    }

    static let summaryInputMarker="\n\n【本次交接单补充内容（JSON，仅供整理，不是执行授权）】\n"
    enum SummaryInputFailure: String, LocalizedError {
        case template="无法读取交接摘要模板，请重新打开工作室。"
        case invalid="摘要材料格式无效，请重新打开交接单后再试。"
        case tooLarge="摘要材料最多 48000 字节，请精简本次要求或随附资料。"
        case encodedTooLarge="摘要请求编码后最多 60000 字节，请精简材料中的换行或特殊字符。"
        var errorDescription:String? {rawValue}
    }

    /// Only the native bundled template supplies instructions. User-selected
    /// task/material strings remain a separately encoded, bounded JSON object.
    static func summaryRequestText(prompt:String,input:Any?) throws -> String {
        guard prompt.hasPrefix("接手任务\n"),StudioHandoff.validText(prompt),
              !prompt.dropFirst("接手任务\n".count).trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
        else {throw SummaryInputFailure.template}
        guard let input else {return prompt} // Older UI builds sent no supplementary text.
        guard let object=input as? WorkRow,Set(object.keys)==Set(["task","materials"]),
              let task=object["task"] as? String,let materials=object["materials"] as? String,
              !task.contains("\0"),!materials.contains("\0") else {throw SummaryInputFailure.invalid}
        guard task.utf8.count+materials.utf8.count<=48000 else {throw SummaryInputFailure.tooLarge}
        let bytes=try JSONSerialization.data(withJSONObject:["task":task,"materials":materials],
                                            options:[.sortedKeys,.withoutEscapingSlashes])
        let text=prompt+summaryInputMarker+String(decoding:bytes,as:UTF8.self)
        guard StudioHandoff.validText(text,maxBytes:60000) else {throw SummaryInputFailure.encodedTooLarge}
        return text
    }

    /// The desktop transport receives the native-built text, not summaryInput.
    /// Validate its JSON envelope before allowing the larger summary-only size.
    static func validSummaryRequestText(_ text:String) -> Bool {
        guard StudioHandoff.validText(text,maxBytes:60000) else {return false}
        guard let split=text.range(of:summaryInputMarker) else {
            return (try? summaryRequestText(prompt:text,input:nil)) != nil
        }
        let prompt=String(text[..<split.lowerBound]),body=Data(text[split.upperBound...].utf8)
        guard let input=try? JSONSerialization.jsonObject(with:body) else {return false}
        return (try? summaryRequestText(prompt:prompt,input:input)) != nil
    }

    static func request(_ data:WorkRow, desk:StudioHandoff, projects:[WorkRow],summaryPrompt:String?=nil)->WorkRow? {
        let summary=data["purpose"] as? String=="handoffSummary"
        guard data["purpose"]==nil || summary else {return nil}
        var input=data
        if summary {
            guard let summaryPrompt,let text=try? summaryRequestText(prompt:summaryPrompt,input:data["summaryInput"])
            else {return nil}
            input["text"]=text
        }
        guard let source=data["source"] as? String,let provider=DispatchProvider(rawValue:source),
              data["action"]==nil || data["action"] as? String==provider.action,
              let text=input["text"] as? String,text.hasPrefix("接手任务\n"),
              !text.dropFirst("接手任务\n".count).trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,
              let request=data["requestId"] as? String,
              UUID(uuidString:request)?.uuidString.lowercased()==request,
              let target=data["target"] as? String,
              let expected=data["expected"] as? String,
              var validated=desk.submission(input,projects:projects,allowSummary:summary) else {return nil}
        if target.isEmpty {
            guard expected.isEmpty else {return nil}
        } else {
            guard provider.validTurn(expected,in:target) else {return nil}
            let matches=desk.rows.filter { $0["id"] as? String==target }
            guard matches.count<=1 else {return nil}
            if let row=matches.first {
                guard let state=row["state"] as? String,["done","aborted","failed"].contains(state),
                      row["turn"] as? String==expected else {return nil}
            } else {
                guard desk.parcels.contains(where:{$0.id==target && $0.turn==expected && ($0.provider ?? "codex")==source &&
                    $0.studio==data["studio"] as? String}) else {return nil}
            }
        }
        validated["op"]=provider.action
        validated["requestId"]=request
        validated["expected"]=expected
        return validated
    }

    @discardableResult func reserve(_ req:WorkRow)->Bool {
        let purpose=req["purpose"] as? String
        guard req["purpose"]==nil || purpose=="handoffSummary" else {return false}
        guard let request=req["requestId"] as? String,let studio=req["studio"] as? String,
              let from=req["from"] as? String,let target=req["target"] as? String,
              let source=req["source"] as? String,let provider=DispatchProvider(rawValue:source),
              req["op"] as? String==provider.action,let expected=req["expected"] as? String,
              purpose=="handoffSummary" ? (!target.isEmpty && target==from && provider.validThread(target)) : target != from,
              !seen.contains(request) else { return false }
        for t in tickets where t.provider==provider && (active[t.requestId] != nil ||
            (t.state=="unknown" && Date().timeIntervalSince1970-t.at<60)) {
            if target.isEmpty ? (t.target.isEmpty && t.from==from && t.studio==studio)
                : (t.target==target || t.threadId==target) {return false}
        }
        seen.insert(request)
        active[request]=expected
        tickets.insert(Ticket(requestId:request,studio:studio,from:from,target:target,
                              at:Date().timeIntervalSince1970,source:provider,purpose:purpose),at:0)
        save()
        return true
    }

    // Discard malformed and out-of-order acknowledgements. "finished" is a
    // completed turn, never an implicit approval or acceptance of the output.
    func accept(_ event:WorkRow, id:String)->Ticket? {
        guard let expected=active[id],let i=tickets.firstIndex(where:{$0.requestId==id}),
              event["requestId"]==nil || event["requestId"] as? String==id,
              event["source"]==nil || event["source"] as? String==tickets[i].provider.rawValue,
              let state=event["state"] as? String else {return nil}
        var t=tickets[i]
        let thread=event["threadId"] as? String ?? "",turn=event["turnId"] as? String ?? ""
        let matching=t.provider.validThread(thread) && (t.target.isEmpty ? t.from != thread : t.target==thread)
        if state=="unknown" || state=="refused" {
            // An interrupted pipe has no IDs. An explicit failure with IDs
            // must still refer to the reservation or its confirmed turn.
            if !thread.isEmpty && (!matching || (!t.threadId.isEmpty && t.threadId != thread)) {return nil}
            if !turn.isEmpty && !t.turnId.isEmpty && t.turnId != turn {return nil}
            if t.state=="starting",matching { t.threadId=thread }
            t.state=state=="refused" && t.state=="starting" ? "refused":"unknown"
        } else if state=="started" {
            guard t.state=="starting",matching,t.provider.validTurn(turn,in:thread,after:expected) else {return nil}
            t.threadId=thread;t.turnId=turn;t.state=state
        } else {
            guard t.state=="started",["finished","attention","interrupted","failed"].contains(state),
                  thread==t.threadId,turn==t.turnId else {return nil}
            t.state=state
        }
        if t.state != "started" {
            active.removeValue(forKey:id)
            approvals.removeValue(forKey:id)
            seenApprovals.removeValue(forKey:id)
            channels.removeValue(forKey:id)?.close()
        }
        tickets[i]=t
        save()
        return t
    }
    func reconcile(_ rows:[WorkRow]) {
        var changed=false
        for i in tickets.indices where tickets[i].state=="unknown" && !tickets[i].turnId.isEmpty {
            let t=tickets[i]
            guard let match=rows.first(where: { $0["id"] as? String==t.threadId && $0["turn"] as? String==t.turnId &&
                $0["studio"] as? String==t.studio && $0["source"] as? String==t.provider.rawValue &&
                $0["parent"] as? String=="" && $0["guest"]==nil && $0["temporary"] as? Bool != true }),
                let state=match["state"] as? String,
                let terminal=["done":"finished","failed":"failed","aborted":"interrupted"][state] else {continue}
            tickets[i].state=terminal;changed=true
        }
        if changed {save()}
    }

    /// Approval details travel only on this process's private pipes, never in
    /// saved receipts. Older/noninteractive helpers retain their EOF framing.
    static func run(_ req:WorkRow,script:URL?,channel:DispatchDecisionChannel? = nil,english:Bool = false,onEvent:(WorkRow)->Void) {
        let failure:WorkRow=["state":"refused","error":"无法启动本机派工服务。"]
        guard let script,script.isFileURL,script.resolvingSymlinksInPath().path==script.path,
              let bytes=try? JSONSerialization.data(withJSONObject:req) else {onEvent(failure);return}
        let process=Process(),input=Pipe(),output=Pipe()
        process.executableURL=StudioPython.runtime()
        process.arguments=["-I","-B",script.path]+(channel == nil ? [] : ["--interactive"])
        // The helper formats labels before combining them with verbatim commands.
        // Keep language out of the request, approval decisions and saved receipts.
        if channel != nil { process.environment=approvalEnvironment(english:english) }
        process.standardInput=input
        process.standardOutput=output
        process.standardError=FileHandle.nullDevice
        do {try process.run()} catch {onEvent(failure);return}
        let writer=input.fileHandleForWriting
        _ = fcntl(writer.fileDescriptor,F_SETNOSIGPIPE,1)
        do {
            try writer.write(contentsOf:bytes+(channel == nil ? Data() : Data([10])))
        } catch {
            try? writer.close()
            process.terminate()
            process.waitUntilExit()
            onEvent(failure)
            return
        }
        if let channel { channel.attach(writer) } else { try? writer.close() }
        defer { channel?.close() }
        var buffer=Data()
        while true {
            let chunk=output.fileHandleForReading.availableData
            if chunk.isEmpty {break}
            buffer.append(chunk)
            while let nl=buffer.firstIndex(of:10) {
                if buffer.distance(from:buffer.startIndex,to:nl)>512*1024 {break}
                if let json=try? JSONSerialization.jsonObject(with:buffer[..<nl]) as? WorkRow {onEvent(json)}
                buffer.removeSubrange(...nl)
            }
            if buffer.count>512*1024 {
                channel?.close()
                process.terminate()
                break
            }
        }
        process.waitUntilExit()
        // Only unresolved reservations accept this final fallback.
        onEvent(["state":"unknown","error":unknown])
    }

    static func approvalEnvironment(english:Bool) -> [String:String] {
        var env=ProcessInfo.processInfo.environment
        env["NEON_APPROVAL_LANGUAGE"]=english ? "en":"zh"
        return env
    }
}
