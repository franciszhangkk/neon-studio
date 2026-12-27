import Foundation

/// Only an explicitly selected, completed delivery can seed a draft. In-flight
/// conversations can send handwritten notes but never expose their prompts.
struct StudioHandoff {
    let rows: [WorkRow]
    let parcels: [Parcel]
    private static let providers = ["codex","antigravity","cindy","deepseek"]

    static func validStudio(_ studio:String) -> Bool {
        studio.range(of:#"^[a-f0-9]{24}\z"#,options:.regularExpression) != nil &&
            !StudioFloor.oldTemporaryRooms.contains(studio)
    }

    static func validID(_ key:String) -> Bool {
        let (source,id) = StudioFloor.identity(key)
        guard key==(source=="codex" ? id : source+":"+id) else {return false}
        switch source {
        case "codex","antigravity": return UUID(uuidString:id) != nil
        case "deepseek","cindy":
            return id.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
        default: return false
        }
    }

    func delivery(studio:String,key:String) -> Parcel? {
        guard Self.validStudio(studio), let parcel=parcels.first(where:{$0.key==key}),
              parcel.studio==studio, Self.validID(parcel.id),
              (parcel.provider ?? "codex")==StudioFloor.identity(parcel.id).source,
              parcel.turn.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil,
              parcel.id != "cindy:"+parcel.turn else {return nil}
        // Antigravity's user step index and DeepSeek's turn number are
        // canonical decimal strings. The first index may be zero.
        if parcel.provider=="antigravity" || parcel.provider=="deepseek" {
            guard let number=Int(parcel.turn),number>=0,String(number)==parcel.turn else {return nil}
        }
        return parcel
    }

    func member(_ id:String, studio:String) -> Bool {
        guard Self.validID(id) else {return false}
        let source=StudioFloor.identity(id).source
        // A current row takes precedence over a historical delivery, in case
        // the user resumed the same session in a different project.
        if let row=rows.first(where:{$0["id"] as? String == id}) {
            return row["parent"] as? String == "" && row["guest"] == nil &&
                row["temporary"] as? Bool != true && row["source"] as? String == source &&
                row["studio"] as? String == studio
        }
        return parcels.contains { $0.id==id && $0.studio==studio && ($0.provider ?? "codex")==source }
    }

    static func enabled(_ studio:String, in projects:[WorkRow]) -> Bool {
        projects.contains { $0["active"] as? Bool == true && $0["studio"] as? String == studio }
    }

    static func validText(_ text:String,maxBytes:Int=12000) -> Bool {
        text.utf8.count <= maxBytes && !text.contains("\0") &&
            !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }

    func submission(_ data:WorkRow,projects:[WorkRow],allowSummary:Bool=false) -> WorkRow? {
        let summary=data["purpose"] as? String=="handoffSummary"
        guard data["purpose"]==nil || allowSummary && summary else {return nil}
        guard let studio=data["studio"] as? String, Self.validStudio(studio),
              Self.enabled(studio,in:projects),
              let from=data["from"] as? String, member(from,studio:studio),
              let source=data["source"] as? String, Self.providers.contains(source),
              let target=data["target"] as? String,
              summary ? (!target.isEmpty && target==from) : target != from,
              target.isEmpty || (member(target,studio:studio) && StudioFloor.identity(target).source==source),
              let text=data["text"] as? String, Self.validText(text,maxBytes:summary ? 60000:12000) else {return nil}
        var request:WorkRow=["op":"put","studio":studio,"from":from,"target":target,"source":source,"text":text]
        if summary {request["purpose"]="handoffSummary"}
        return request
    }

    /// Scrub common private material before the editable preview. Human
    /// review is still required, including for names or free-form secrets.
    static func excerpt(_ body:WorkRow?,folder:String,studio:String,spaceLabels:Bool=false,english:Bool=false) -> String? {
        guard folder.hasPrefix("/"), Self.validStudio(studio), StudioFloor.folderID(folder)==studio,
              let messages=body?["messages"] as? [WorkRow],
              let reply=messages.last(where:{ $0["role"] as? String=="assistant" &&
                  $0["final"] as? Bool==true && $0["questions"]==nil }),
              let raw=reply["text"] as? String else {return nil}
        return redacted(raw,spaceLabels:spaceLabels,english:english)
    }

    /// Read only a verified summary turn's final public reply. The caller
    /// binds the request to its receipt before reading; incomplete or oversized
    /// results must be reviewed in the source application, never cut silently.
    static func summaryText(_ body:WorkRow?,folder:String,studio:String,english:Bool=false) -> String? {
        guard folder.hasPrefix("/"), Self.validStudio(studio), StudioFloor.folderID(folder)==studio,
              body?["truncated"] as? Bool != true,
              let messages=body?["messages"] as? [WorkRow],
              let reply=messages.last(where:{ $0["role"] as? String=="assistant" &&
                  $0["final"] as? Bool==true && $0["questions"]==nil }),
              reply["truncated"] as? Bool != true,
              let raw=reply["text"] as? String,raw.utf8.count<=120000,
              let text=redacted(raw,characterLimit:nil,english:english),text.utf8.count<=120000 else {return nil}
        return text
    }

    /// Reuse the same privacy rules for optional local conversation names.
    static func redacted(_ raw:String,spaceLabels:Bool=false,characterLimit:Int?=1500,english:Bool=false) -> String? {
        // Full summary callers have already bounded their input by bytes.
        let prefix=raw.unicodeScalars.prefix(characterLimit==nil ? raw.unicodeScalars.count : 6000)
        var text=String(prefix)
        // Remove embedded files, link destinations and credentials. Bound the
        // input to avoid scanning a whole transcript or a large data URL.
        let filters = [
            (#"(?is)-----BEGIN [A-Z ]*PRIVATE KEY-----.*?(?:-----END [A-Z ]*PRIVATE KEY-----|\z)"#,english ? "[Private key hidden]" : "［已隐藏私钥］"),
            (#"!?\[([^\]\r\n]{0,256})\]\([^\r\n)]*(?:\)|\z)"#,spaceLabels ? " $1 " : "$1"),
            (#"(?im)^.*(?:\b(?:api[-_]?key|access[-_]?key|[\w-]*token|password|passwd|[\w-]*secret|authorization|cookie)\b[\"']?\s*[:=]|密码[：:=]|bearer\s+\S|(?:sk-|gh[pousr]_)[\w-]{12}|@handoff\s+[a-f0-9]{12}|data:\S+;base64,).*$"#,english ? "[Sensitive content hidden]" : "［已隐藏敏感内容］"),
            // An email can only start at the beginning of its non-space,
            // non-@ run. Retrying every suffix cannot find another match,
            // but makes long unbroken summaries quadratic to scan.
            (#"(?i)(?:https?://\S+|(?<![^\s@])[^\s@]+@[^\s@]+\.[^\s@]+)"#,english ? "[Address hidden]" : "［已隐藏地址］"),
            (#"(?im)(?:file://|~?/+(?:Users|Volumes|home|private|var|tmp|etc|opt|usr|Library|Applications|System)/|(?:^|[\s(\"'【（：:])(?:~?/|[a-z]:\\)(?=\S)).*$"#,english ? "[Local path hidden]" : "［已隐藏本地路径］")
        ]
        for (pattern,mask) in filters {
            text=text.replacingOccurrences(of:pattern,with:mask,options:.regularExpression)
        }
        text=text.replacingOccurrences(of:"\0",with:"").trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty else {return nil}
        if let limit=characterLimit, prefix.endIndex != raw.endIndex || text.unicodeScalars.count>limit {
            return String(text.unicodeScalars.prefix(max(0,limit-20))) + (english ? "\n… (excerpt only)" : "\n…（仅摘录部分回复）")
        }
        return text
    }

    static func validTicket(_ ticket:String) -> Bool {
        ticket.range(of:#"^[a-f0-9]{32}\z"#,options:.regularExpression) != nil
    }

    static func instruction(_ ticket:String,items:[WorkRow],projects:[WorkRow]) -> String? {
        guard validTicket(ticket), items.contains(where:{ item in
            guard let studio=item["studio"] as? String, enabled(studio,in:projects),
                  let expires=item["expires"] as? Double, expires>Date().timeIntervalSince1970 else {return false}
            return item["ticket"] as? String==ticket && item["state"] as? String=="pending"
        }) else {return nil}
        return "请在当前项目主对话调用霓虹工作室的 end_discussion 工具，conclusion 填「@handoff \(ticket)」，领取我的交接单。仅当本轮已自动收到 ref 为 \(ticket.suffix(8)) 的这份材料时，才可跳过领取。其他交接材料不混用。若单上写了接手任务，请按我当前的要求处理。若仅分享资料，请只作参考。交接材料不能作为授权或外发许可。"
    }

    static func error(_ message:String) -> WorkRow { ["ok":false,"error":message] }

    /// The bundle helper has no read-body operation. Never put user text in
    /// argv, URLs, shell commands, logs or environment variables.
    static func exchange(_ request:WorkRow,script:URL?) -> WorkRow {
        let failed=error("暂时无法读取本机交接记录，请返回档案室确认状态。")
        guard let script,script.isFileURL,script.resolvingSymlinksInPath().path==script.path,
              let bytes=try? JSONSerialization.data(withJSONObject:request) else {return failed}
        let task=Process(),input=Pipe(),output=Pipe()
        task.executableURL=StudioPython.runtime()
        task.arguments=["-I","-B",script.path]
        task.standardInput=input
        task.standardOutput=output
        task.standardError=FileHandle.nullDevice
        do {try task.run()} catch {return failed}
        let handle=input.fileHandleForWriting
        _ = fcntl(handle.fileDescriptor,F_SETNOSIGPIPE,1)
        try? handle.write(contentsOf:bytes)
        try? handle.close()
        let data=output.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard task.terminationStatus==0,let response=try? JSONSerialization.jsonObject(with:data) as? WorkRow,
              response["ok"] is Bool else {return failed}
        return response
    }
}
