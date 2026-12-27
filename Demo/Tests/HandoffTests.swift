import Foundation

@main enum HandoffTests {
    static func main() throws {
        let masked=StudioHandoff.redacted("Keep\nhttps://example.org\n/tmp/foo\nsecret: synthetic",english:true)!
        for part in ["Keep","[Address hidden]","[Local path hidden]","[Sensitive content hidden]"] {
            precondition(masked.contains(part))
        }
        precondition(StudioHandoff.redacted(String(repeating:"x",count:1600),english:true)!.hasSuffix("… (excerpt only)"))
        let folder=FileManager.default.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false)
        defer {try? FileManager.default.removeItem(at:folder)}
        let studio=StudioFloor.folderID(folder.path), other=StudioFloor.folderID("other")
        let projects:[[String:Any]]=[["studio":studio,"active":true]]
        let sender=UUID().uuidString.lowercased(), otherCodex=UUID().uuidString.lowercased()
        let receipt=Parcel(id:sender,turn:UUID().uuidString,at:1,assistants:0,read:true,studio:studio,provider:"codex")
        let old=Parcel(id:otherCodex,turn:UUID().uuidString,at:1,assistants:0,studio:studio,provider:"codex")
        let cindy="cindy:other-session", anti="antigravity:"+UUID().uuidString.lowercased(), dsh="deepseek:item_12"
        let rows:[WorkRow]=[
            ["id":cindy,"source":"cindy","parent":"","studio":studio,"state":"working"],
            ["id":anti,"source":"antigravity","parent":"","studio":studio,"state":"waiting"],
            ["id":dsh,"source":"deepseek","parent":"","studio":studio,"state":"working"],
            ["id":"cindy:child","source":"cindy","parent":cindy,"studio":studio],
            ["id":"cindy:guest","source":"cindy","parent":"","guest":true,"studio":studio],
            ["id":"cindy:another","source":"cindy","parent":"","studio":other]
        ]
        let desk=StudioHandoff(rows:rows,parcels:[receipt,old])
        var archive=StudioBook()
        archive.parcels=[receipt]
        precondition(!archive.labelDelivery(receipt.key,studio:other,label:"other"))
        precondition(!archive.labelDelivery(receipt.key,studio:studio,label:String(repeating:"a",count:37)))
        precondition(archive.labelDelivery(receipt.key,studio:studio,label:"  工位动线 "))
        archive=try JSONDecoder().decode(StudioBook.self,from:JSONEncoder().encode(archive))
        precondition(archive.parcels.first?.archiveLabel=="工位动线" && archive.parcels.first?.read==receipt.read)
        precondition(archive.labelDelivery(receipt.key,studio:studio,label:""))
        precondition(archive.parcels.first?.json["archiveLabel"]==nil)
        precondition(desk.delivery(studio:studio,key:receipt.key)?.turn==receipt.turn)
        precondition(desk.delivery(studio:other,key:receipt.key)==nil)
        precondition(desk.delivery(studio:studio,key:sender+"/../private")==nil)
        precondition(!StudioHandoff.validStudio(StudioFloor.folderID("unassigned:codex")))
        func readable(_ id:String,_ turn:String) -> Bool {
            let item=Parcel(id:id,turn:turn,at:1,assistants:0,studio:studio,provider:StudioFloor.identity(id).source)
            return StudioHandoff(rows:[],parcels:[item]).delivery(studio:studio,key:item.key) != nil
        }
        precondition(readable(cindy,"message_01-a") && readable(anti,"0") && readable(dsh,"1"))
        precondition(!readable(cindy,"other-session") && !readable(anti,"01") && !readable(dsh,"prompt"))
        let text=String(repeating:"交",count:4000)
        precondition(StudioHandoff.validText(text) && !StudioHandoff.validText(text+"x"))
        precondition(StudioHandoff.validText(String(repeating:"交",count:20000),maxBytes:60000))
        precondition(!StudioHandoff.validText(String(repeating:"交",count:20000)+"x",maxBytes:60000))
        func submit(_ to:String,_ platform:String="cindy",from:String=sender,
                    note:String=text,enabled:Bool=true) -> WorkRow? {
            desk.submission(["from":from,"target":to,"source":platform,"studio":studio,"text":note,
                             "op":"cancel","extra":"must be dropped"],projects:enabled ? projects:[])
        }
        precondition(submit(otherCodex,"codex") != nil && submit("","codex") != nil)
        precondition(submit(anti,"antigravity") != nil && submit(dsh,"deepseek",from:cindy) != nil)
        precondition(submit(sender,"codex")==nil && submit(cindy,"deepseek")==nil && submit("","unknown")==nil)
        precondition(submit(cindy,enabled:false)==nil && submit(cindy,note:" \n")==nil)
        precondition(submit(cindy,note:text+"a")==nil && submit(cindy,note:"a\0b")==nil)
        for bad in ["cindy:child","cindy:guest","cindy:another","cindy:missing","../escape"] {
            precondition(submit(bad)==nil && submit(cindy,from:bad)==nil)
        }

        let privateParts:[WorkRow]=[
            ["role":"user","text":"private prompt","final":true],
            ["role":"assistant","text":"private thoughts","final":false],
            ["role":"tool","text":"private logs","final":true],
            ["role":"assistant","text":"private question","final":true,"questions":["?"]]
        ]
        func excerpt(_ reply:String?,_ project:String=studio) -> String? {
            let messages=privateParts + (reply.map{[["role":"assistant","text":$0,"final":true]]} ?? [])
            return StudioHandoff.excerpt(["messages":messages,"name":"private title","_generatedFiles":["private file"]],
                                         folder:folder.path,studio:project)
        }
        precondition(excerpt(nil)==nil && excerpt("completed",other)==nil)
        let draft=excerpt("""
            已写好[说明](/Users/private user/secret.txt)，请校对。
            /Users/private/Work Files/demo.md
            ![示意图](file:///private/tmp/image.png)
            API_KEY=private
            Bearer private
            private@example.org
            https://example.org/private?token=private
            -----BEGIN RSA PRIVATE KEY-----
            private
            -----END RSA PRIVATE KEY-----
            请检查结尾。
            """)!
        precondition(draft.hasPrefix("已写好说明，请校对。") && draft.hasSuffix("请检查结尾。"))
        precondition(!draft.contains("private") && !draft.contains("secret") && !draft.contains("demo.md"))
        let clipped=excerpt(text)!
        precondition(clipped.count<=1500 && clipped.contains("仅摘录"))
        func summary(_ reply:String?,_ project:String=studio,truncated:Bool=false) -> String? {
            let messages=privateParts + (reply.map{[["role":"assistant","text":$0,"final":true]]} ?? [])
            return StudioHandoff.summaryText(["messages":messages,"truncated":truncated],folder:folder.path,studio:project)
        }
        // A verified summary keeps important constraints after the old 1,500
        // character cut, but never returns private channels or partial reads.
        let longSummary=String(repeating:"项目进度已核实。",count:950)+"\n必须保留最后这一条约束。"
        precondition(summary(longSummary)==longSummary && summary(longSummary)!.count>6000)
        precondition(excerpt(longSummary)!.contains("仅摘录") && !excerpt(longSummary)!.contains("最后这一条"))
        precondition(summary(nil)==nil && summary("completed",other)==nil)
        precondition(summary("completed",truncated:true)==nil && summary(" \n")==nil)
        // Maximum legal summaries must finish comfortably before the page's
        // 20-second RPC deadline, including failed email candidates. A guard
        // that only skips strings without @ would miss the latter cases.
        let longCases = [
            String(repeating:"界",count:40000),
            String(repeating:"a",count:120000),
            String(repeating:"a",count:119998)+"@b",
            "a@"+String(repeating:"b",count:119998),
            String(repeating:"a@",count:60000)
        ]
        for raw in longCases {
            let start=ProcessInfo.processInfo.systemUptime
            precondition(summary(raw)==raw,"Long summary was changed or truncated")
            precondition(ProcessInfo.processInfo.systemUptime-start<5,
                         "Summary redaction is too slow for the RPC deadline")
        }
        let addressMask="［已隐藏地址］"
        for (raw,expected) in [
            ("前文 user@example.org 后文","前文 \(addressMask) 后文"),
            ("联系：用户@例子.公司",addressMask),
            ("x@@a@b.co","x@@"+addressMask),
            ("a@b.co@c@d.io",addressMask+"@"+addressMask),
            ("前\u{00a0}a@b.co\u{2003}后","前\u{00a0}\(addressMask)\u{2003}后"),
            ("a@b a@.com a@b. a@@b.com","a@b a@.com a@b. a@@b.com"),
            ("prefixHTTPS://example.org/path", "prefix"+addressMask),
            ("https://example.org/a@b.co",addressMask),
            (String(repeating:"a",count:119995)+"@b.co",addressMask)
        ] {
            precondition(summary(raw)==expected,"Address redaction changed")
        }
        precondition(summary(String(repeating:"界",count:40000)+"x")==nil)
        precondition(summary("保留项目相对路径 Demo/spec.md\nAPI_KEY=private\n请保留末尾约束。") ==
                     "保留项目相对路径 Demo/spec.md\n［已隐藏敏感内容］\n请保留末尾约束。")
        precondition(StudioHandoff.summaryText(["messages":[["role":"assistant","text":"partial","final":true,"truncated":true]]],
                                               folder:folder.path,studio:studio)==nil)
        let selfSummary:WorkRow=["from":sender,"target":sender,"source":"codex","studio":studio,
                                 "purpose":"handoffSummary","text":"接手任务\n整理摘要"]
        precondition(desk.submission(selfSummary,projects:projects)==nil) // Mailbox callers cannot enable self-delivery.
        precondition(desk.submission(selfSummary,projects:projects,allowSummary:true)?["purpose"] as? String=="handoffSummary")
        for change:WorkRow in [["purpose":"unknown"],["purpose":1],["target":""],["target":otherCodex],["source":"cindy"]] {
            precondition(desk.submission(selfSummary.merging(change){_,v in v},projects:projects,allowSummary:true)==nil)
        }
        let summaryLimit=selfSummary.merging(["text":String(repeating:"交",count:20000)]){_,v in v}
        precondition(desk.submission(summaryLimit,projects:projects,allowSummary:true) != nil)
        precondition(desk.submission(summaryLimit,projects:projects)==nil)
        precondition(desk.submission(summaryLimit.merging(["text":String(repeating:"交",count:20000)+"x"]){_,v in v},
                                    projects:projects,allowSummary:true)==nil)

        // Exercise the actual Python dispatcher through the same private
        // pipe as the app, with an explicit, fresh temporary store only.
        let script=folder.appendingPathComponent("fixture.py")
        let path=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Demo/Discussion").path
        let encoder=JSONEncoder()
        encoder.outputFormatting = .withoutEscapingSlashes
        let quoted=String(decoding:try encoder.encode(path),as:UTF8.self)
        try """
        import sys, json, pathlib
        assert len(sys.argv)==1
        sys.path.insert(0, \(quoted))
        import handoffs
        root=pathlib.Path(__file__).resolve().parent/'Handoffs'
        print(json.dumps(handoffs.dispatch(json.load(sys.stdin),root=root)))
        """.write(to:script,atomically:true,encoding:.utf8)
        let submission=submit(cindy)!
        precondition(submission.count==6 && submission["op"] as? String=="put")
        let result=StudioHandoff.exchange(submission,script:script)
        precondition(result["ok"] as? Bool==true)
        let ticket=result["ticket"] as! String
        func list() -> [WorkRow] {
            StudioHandoff.exchange(["op":"list"],script:script)["items"] as! [WorkRow]
        }
        let pending=list()
        precondition(pending.count==1 && pending[0]["text"]==nil && pending[0]["state"] as? String=="pending")
        let command=StudioHandoff.instruction(ticket,items:pending,projects:projects)!
        precondition(command.contains("@handoff "+ticket) && !command.contains(text))
        precondition(command.contains("ref 为 "+ticket.suffix(8)) && command.contains("仅分享资料"))
        precondition(StudioHandoff.instruction(ticket,items:pending,projects:[])==nil)
        precondition(!StudioHandoff.validTicket("../"+ticket))
        precondition(StudioHandoff.exchange(["op":"cancel","ticket":ticket],script:script)["ok"] as? Bool==true)
        precondition(StudioHandoff.instruction(ticket,items:list(),projects:projects)==nil)
        print("Handoff · project, draft, receipt and private pipe passed")
    }
}
