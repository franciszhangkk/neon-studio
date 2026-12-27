import Foundation

/// One explicitly requested page. No full transcripts, prompt text, or cache
/// crosses the bridge. Resolve the keys against the native ledger, not JS rows.
struct ProfileCatalog {
    struct Entry: Equatable {
        let id: String, turn: String, source: String
        let label: String, focus: String
        let readFinal: Bool
        let controlledFocus: [String:String]?
        var key: String { id + "/" + turn }
    }
    let studio: String
    let entries: [Entry]

    init?(studio:String, keys:[String], visible:[WorkRow], desk:StudioHandoff,
          disabled:Set<String>, taskSpeech:Bool, english:Bool=false) {
        guard StudioHandoff.validStudio(studio), (1...12).contains(keys.count),
              keys.allSatisfy({ $0.utf8.count<=300 }) else {return nil}
        self.studio=studio
        var seen=Set<String>()
        entries=keys.compactMap { key -> Entry? in
            guard seen.insert(key).inserted else {return nil}
            let split=key.split(separator:"/",maxSplits:1,omittingEmptySubsequences:false)
            guard split.count==2 else {return nil}
            let id=String(split[0]),turn=String(split[1])
            guard StudioHandoff.validID(id),
                  turn.range(of:#"^[a-zA-Z0-9_-]{1,128}\z"#,options:.regularExpression) != nil else {return nil}
            let source=StudioFloor.identity(id).source
            let rows=desk.rows.filter{$0["id"] as? String==id}
            // A session may have been moved to another project since delivery.
            guard rows.count<=1, rows.allSatisfy({
                $0["studio"] as? String==studio && $0["parent"] as? String=="" &&
                $0["source"] as? String==source && $0["temporary"] as? Bool != true && $0["guest"]==nil
            }) else {return nil}
            let row=rows.first(where:{$0["turn"] as? String==turn})
            let parcel=desk.delivery(studio:studio,key:key)
            guard parcel != nil || row != nil && visible.contains(where:{
                $0["id"] as? String==id && $0["turn"] as? String==turn
            }) else {return nil}
            let enabled=taskSpeech && !disabled.contains(source)
            // In-flight work can contribute a controlled topic only. Never
            // open a transcript to fill a missing topic or read a draft.
            let words=enabled ? row?["taskFocus"] as? [String:String] : nil
            let subject=words?["subject"] ?? ""
            let verbs=["tune":"调整","fix":"修复","research":"调研","draw":"绘制","write":"编写","test":"测试",
                       "analyze":"分析","review":"检查","cut":"剪辑","sort":"整理","make":"制作"]
            let verb=verbs[words?["intent"] ?? ""] ?? ""
            return Entry(id:id, turn:turn, source:source, label:parcel?.archiveLabel ?? "",
                         focus:subject.isEmpty ? "" : verb+subject,
                         readFinal:enabled && parcel != nil && (row==nil || row?["state"] as? String=="done"),
                         controlledFocus:english && !subject.isEmpty ? ["subject":subject,"intent":words?["intent"] ?? ""] : nil)
        }
    }

    typealias Content = (folder:String,body:WorkRow)
    func items(read:(Entry)->Content?) -> [WorkRow] {
        entries.map { entry in
            var item:WorkRow=["key":entry.key,"title":entry.label.isEmpty ? entry.focus : entry.label,
                              "topic":"","excerpt":"","filenames":[String](),"unavailable":true]
            // The English Web view shares its controlled task vocabulary with desk bubbles.
            // Never derive a topic from an unapproved or stale Web row.
            if entry.label.isEmpty, let focus=entry.controlledFocus {
                item["title"]=""
                item["controlledFocus"]=focus
            }
            guard entry.readFinal,let content=read(entry),content.folder.hasPrefix("/"),
                  StudioFloor.folderID(content.folder)==studio else {return item}
            guard let final=StudioHandoff.excerpt(content.body,folder:content.folder,studio:studio,spaceLabels:true) else {return item}
            if let name=content.body["name"] as? String, name != "DeepSeek Harness",
               let clean=StudioHandoff.redacted(name), let topic=Self.lines(clean).first {
                item["topic"]=Self.clip(topic,60)
            }
            let lines=Self.lines(final)
            let filenames=Self.filenames(lines)
            item["filenames"]=filenames
            item["unavailable"]=false
            guard let first=lines.first else {return item}
            let title=entry.label.isEmpty ? Self.title(first) : entry.label
            item["controlledFocus"]=nil
            item["title"]=title
            // If the first line is a short heading, the next line gives
            // better evidence than repeating that heading in both places.
            let quote=(first==title && lines.count>1) ? lines[1] : first
            item["excerpt"]=Self.clip(quote,140)
            return item
        }
    }

    private static func clip(_ text:String,_ limit:Int) -> String {
        text.count<=limit ? text : String(text.prefix(limit-1))+"…"
    }

    private static func title(_ sentence:String) -> String {
        // A short first clause usually names the concrete change. Preserve
        // the entire sentence separately so its evidence remains visible.
        let text=sentence.trimmingCharacters(in:CharacterSet(charactersIn:"。！! ."))
        if text.count>16,let comma=text.firstIndex(where:{"，,；;".contains($0)}),
           text[..<comma].count>=6 {
            return clip(String(text[..<comma]),32)
        }
        return clip(text,32)
    }

    // Display only short, non-generic public prose. Never pick a code fence,
    // a raw path, an address, or the marker that replaced a sensitive line.
    private static func lines(_ text:String)->[String] {
        var result=[String](), fence:String?
        for raw in text.split(whereSeparator:{$0.isNewline}) {
            let line=String(raw).trimmingCharacters(in:.whitespaces)
            if let stop=fence {
                if line.hasPrefix(stop){fence=nil}
                continue
            }
            if line.hasPrefix("```") || line.hasPrefix("~~~"){fence=String(line.prefix(3));continue}
            guard !line.contains("［已隐藏"), !line.contains("仅摘录部分回复"),
                  !line.hasPrefix("|"), !line.hasPrefix(">"), !line.hasPrefix("$ "),
                  !line.hasPrefix("!["),
                  line.range(of:#"(?:[/\\]|[<>]|[\p{Cc}\p{Cf}]|[A-Za-z0-9_-]{32,}|(?i:bearer\b|@handoff|private key|password|api[_-]?key|token\s*[=:]|密码|密钥))"#,options:.regularExpression)==nil else {continue}
            let plain=line.replacingOccurrences(of:#"^\s*(?:[-*+#]+|\d+[.)、])\s+"#,with:"",options:.regularExpression)
                .replacingOccurrences(of:"**",with:"").replacingOccurrences(of:"`",with:" ")
                .replacingOccurrences(of:#" +(?=[，。、！？：；])|(?<= ) +"#,with:"",options:.regularExpression)
                .replacingOccurrences(of:#"([。！？!?]|\.(?=\s))"#,with:"$1\n",options:.regularExpression)
            for part in plain.split(separator:"\n") {
                let sentence=part.trimmingCharacters(in:.whitespaces)
                    .replacingOccurrences(of:#"^(?:好的?|收到|明白了?|可以的?|没问题|已完成)[，,：:]\s*"#,with:"",options:.regularExpression)
                let short=sentence.trimmingCharacters(in:CharacterSet.punctuationCharacters.union(.whitespaces))
                guard short.count>=2,
                      short.range(of:#"^(?:好的?|收到|明白了?|已收到|可以的?|没问题|谢谢|[本次任务]*已?完成了?|已处理|已更新|已修复|已[改做]好了?|已做完了?|已搞定|搞定|完成情况|总结|结论|变更|验证|结果|测试|(?i:ok|done|completed|thanks|yes|sure))$"#,options:.regularExpression)==nil else {continue}
                result.append(sentence)
                if result.count>=48 {return result}
            }
        }
        return result
    }

    private static func filenames(_ lines:[String]) -> [String] {
        // Only visible names after StudioHandoff has removed destinations.
        // Do not recover attachment paths or inspect files on disk.
        let text=lines.joined(separator:" ")
        let pattern=#"(?i)(?<![\p{L}\p{N}_.-])[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,80}\.(?:png|jpg|jpeg|webp|gif|heic|svg|pdf|md|docx?|xlsx?|pptx?|csv|txt|mp4|mov|webm|wav|mp3|zip|html|js|css|tsx?|py|swift|json)(?![a-z0-9_-]|\.[a-z0-9])"#
        guard let regex=try? NSRegularExpression(pattern:pattern) else {return []}
        var found=[String]()
        for match in regex.matches(in:text,range:NSRange(text.startIndex...,in:text)) {
            guard let range=Range(match.range,in:text) else {continue}
            let value=String(text[range])
            if !found.contains(value){found.append(value)}
            if found.count==6{break}
        }
        return found
    }
}
