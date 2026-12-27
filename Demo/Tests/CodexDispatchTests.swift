import Foundation

// Persist the real encoded tickets across controller instances without touching
// the application's preferences or running a provider.
private final class MemoryDefaults: UserDefaults {
    var values=[String:Data]()
    override func data(forKey key:String)->Data? { values[key] }
    override func set(_ value:Any?,forKey key:String) { values[key]=value as? Data }
}

@main enum CodexDispatchTests {
    static func uid()->String { UUID().uuidString.lowercased() }
    static let studio=StudioFloor.folderID("sample-project")
    static let other=StudioFloor.folderID("other-project")
    static let sender=uid(), target=uid(), expected=uid(), turn=uid()
    static let text="接手任务\n核对模拟结果。\n\nPRIVATE-ATTACHMENT"
    static let projects:[WorkRow]=[["studio":studio,"active":true]]
    static let outgoing=Parcel(id:sender,turn:uid(),at:1,assistants:0,studio:studio,provider:"codex")
    static let prior=Parcel(id:target,turn:expected,at:2,assistants:0,studio:studio,provider:"codex")

    static func row(_ state:String="done",_ changes:WorkRow=[:])->WorkRow {
        let info:WorkRow=["id":target,"turn":expected,"studio":studio,"source":"codex",
                          "state":state,"parent":"","at":3.0]
        return info.merging(changes){_,new in new}
    }
    static let harnessID="deepseek:session-"+uid()
    static let harnessPrior=Parcel(id:harnessID,turn:"9",at:3,assistants:0,studio:studio,provider:"deepseek")
    static let harnessResume:WorkRow=["action":"startDeepSeek","source":"deepseek","target":harnessID,"expected":"9"]
    static let harnessNew:WorkRow=["action":"startDeepSeek","source":"deepseek","target":"","expected":""]
    static let cindyID="cindy:"+uid(), cindyTurn="user_old-7", cindyNext="next_2-Msg"
    static let cindyPrior=Parcel(id:cindyID,turn:cindyTurn,at:4,assistants:0,studio:studio,provider:"cindy")
    static let cindyResume:WorkRow=["action":"startCindy","source":"cindy","target":cindyID,"expected":cindyTurn]
    static let cindyNew:WorkRow=["action":"startCindy","source":"cindy","target":"","expected":""]
    static let agID="antigravity:"+target // Same UUID as a different provider.
    static let agPrior=Parcel(id:agID,turn:"0",at:5,assistants:0,studio:studio,provider:"antigravity")
    static let agResume:WorkRow=["action":"startAntigravity","source":"antigravity","target":agID,"expected":"0"]
    static let agNew:WorkRow=["action":"startAntigravity","source":"antigravity","target":"","expected":""]
    static func agRow(_ state:String="done",turn:String="0")->WorkRow {
        row(state,["source":"antigravity","id":agID,"turn":turn])
    }
    static func cindyRow(_ state:String="done",turn:String=cindyTurn)->WorkRow {
        row(state,["source":"cindy","id":cindyID,"turn":turn])
    }
    static func harnessRow(_ state:String="done",turn:String="9")->WorkRow {
        row(state,["source":"deepseek","id":harnessID,"turn":turn])
    }
    static func request(_ changes:WorkRow=[:],rows:[WorkRow]=[],enabled:[WorkRow]=projects,summaryPrompt:String?=nil)->WorkRow? {
        // Supply a historical receipt even for a busy or moved employee.
        let desk=StudioHandoff(rows:rows,parcels:[outgoing,prior,harnessPrior,cindyPrior,agPrior])
        let raw:WorkRow=["studio":studio,"source":"codex","target":target,"expected":expected,
                         "from":sender,"requestId":uid(),"text":text,"op":"discard","extra":"discard"]
        return CodexDispatch.request(raw.merging(changes){_,new in new},desk:desk,projects:enabled,summaryPrompt:summaryPrompt)
    }
    static func event(_ state:String,thread:String=target,turnID:String=turn)->WorkRow {
        ["state":state,"threadId":thread,"turnId":turnID,"text":"PRIVATE-OUTPUT"]
    }
    private static func defaults()->MemoryDefaults { MemoryDefaults(suiteName:"neon-test-"+uid())! }

    static func validation(){
        let existing=request()!
        precondition(existing["op"] as? String=="startCodex" && existing["extra"]==nil)
        precondition(existing["text"] as? String==text && existing["expected"] as? String==expected)
        precondition(request(["target":"","expected":""]) != nil)
        precondition(request(["from":"cindy:sender"],rows:[row("working",
            ["id":"cindy:sender","source":"cindy","turn":"user_1"])]) != nil)
        for state in ["done","aborted","failed"] { precondition(request(rows:[row(state)]) != nil) }
        for state in ["working","waiting","unknown","activity",""] {
            precondition(request(rows:[row(state)])==nil)
        }
        for change:WorkRow in [["studio":other],["source":"cindy"],["parent":sender],
                               ["guest":true],["temporary":true],["turn":uid()]] {
            precondition(request(rows:[row("done",change)])==nil)
        }
        precondition(request(enabled:[])==nil)
        precondition(request(enabled:[["studio":studio,"active":false]])==nil)
        precondition(request(enabled:[["studio":other,"active":true]])==nil)
        for change:WorkRow in [["requestId":"not-a-uuid"],["source":"deepseek"],["from":target],
                               ["studio":other],["from":uid()],["target":uid()],["expected":uid()],
                               ["expected":""],["target":""],["target":"","expected":"bad"]] {
            precondition(request(change)==nil)
        }
        for invalid in ["","  ","仅分享资料，供当前任务参考。\n\n模拟资料","接手任务\n",
                        "接手任务\n  \n\t","接手任务\n输入\0","接手任务\n"+String(repeating:"文",count:4000)] {
            precondition(request(["text":invalid])==nil)
        }
    }

    static func summaryValidation() {
        let prompt="接手任务\n只整理原对话的目标、进度和约束。"
        let summary:WorkRow=["from":target,"purpose":"handoffSummary","text":"接手任务\nPRIVATE-FRONTEND-INSTRUCTION"]
        precondition(request(summary)==nil)
        for badPrompt in ["","只整理摘要","接手任务\n  ","接手任务\n"+String(repeating:"界",count:4000)] {
            precondition(request(summary,summaryPrompt:badPrompt)==nil)
        }
        for invalid:WorkRow in [["purpose":"unknown"],["purpose":1],["purpose":NSNull()],
                                ["target":"","expected":""],["from":sender],["from":uid()],
                                ["source":"cindy"],["expected":uid()]] {
            precondition(request(summary.merging(invalid){_,v in v},summaryPrompt:prompt)==nil)
        }
        precondition(request(["purpose":"handoffSummary"],summaryPrompt:prompt)==nil) // Cross-thread summary.
        precondition(request(["purpose":"unknown"],summaryPrompt:prompt)==nil)
        precondition(request(summary,enabled:[],summaryPrompt:prompt)==nil)
        for state in ["working","waiting","unknown","activity"] {
            precondition(request(summary,rows:[row(state)],summaryPrompt:prompt)==nil)
        }
        for change:WorkRow in [["studio":other],["parent":sender],["guest":true],["temporary":true],["turn":uid()]] {
            precondition(request(summary,rows:[row("done",change)],summaryPrompt:prompt)==nil)
        }
        for route in [WorkRow(),harnessResume,cindyResume,agResume] {
            let owner=route["target"] as? String ?? target
            let input=route.merging(["from":owner,"purpose":"handoffSummary","text":NSNull()]){_,v in v}
            let checked=request(input,summaryPrompt:prompt)!
            precondition(checked["text"] as? String==prompt && checked["purpose"] as? String=="handoffSummary")
            precondition(checked["from"] as? String==owner && checked["target"] as? String==owner)
            precondition(checked["extra"]==nil)
        }
        let ordinary=request(summaryPrompt:prompt)!
        precondition(ordinary["text"] as? String==text && ordinary["purpose"]==nil)
        precondition(request(["from":target],summaryPrompt:prompt)==nil)
    }

    static func summaryInputs() throws {
        let prompt="接手任务\n只整理交接摘要。",marker=CodexDispatch.summaryInputMarker
        let fields=["task":"继续核对 \"A/B\"，保留预算。\nPRIVATE-SUMMARY-TASK",
                    "materials":"一份资料的路径 Demo/说明.md，表情 🎨。\n第二行\\引用\tPRIVATE-SUMMARY-MATERIAL\n"+marker]
        let summary:WorkRow=["from":target,"purpose":"handoffSummary","summaryInput":fields,
                             "text":"接手任务\nFRONTEND-CANNOT-OVERRIDE-TEMPLATE"]
        let req=request(summary,summaryPrompt:prompt)!,text=req["text"] as! String
        precondition(text.hasPrefix(prompt+marker) && !text.contains("FRONTEND-CANNOT-OVERRIDE-TEMPLATE"))
        precondition(req["summaryInput"]==nil && req["extra"]==nil)
        let suffix=Data(text.dropFirst((prompt+marker).count).utf8)
        let decoded=try JSONSerialization.jsonObject(with:suffix) as? [String:String]
        precondition(decoded==fields)
        precondition(CodexDispatch.validSummaryRequestText(text))
        precondition(!CodexDispatch.validSummaryRequestText(text+" extra"))
        precondition(request(["summaryInput":fields])?["text"] as? String==Self.text) // Ordinary requests do not ingest it.
        precondition(request(["summaryInput":fields])?["summaryInput"]==nil)
        let header="接手任务\n",normalLimit=header+String(repeating:"a",count:12000-header.utf8.count)
        precondition(request(["text":normalLimit]) != nil && request(["text":normalLimit+"a"])==nil)
        let big=["task":"","materials":String(repeating:"材",count:16000)]
        let bigRequest=request(summary.merging(["summaryInput":big]){_,v in v},summaryPrompt:prompt)!
        precondition((bigRequest["text"] as! String).utf8.count>12000)
        precondition(request(summary.merging(["summaryInput":["task":"a","materials":big["materials"]!]]){_,v in v},summaryPrompt:prompt)==nil)
        precondition((try? CodexDispatch.summaryRequestText(prompt:prompt,input:["task":String(repeating:"🎨",count:12000),"materials":""])) != nil)
        for malformed:Any in [NSNull(),"text",[],["task":"x"],["task":"x","materials":"y","extra":"z"],
                               ["task":true,"materials":""],["task":"","materials":1],
                               ["task":"","materials":NSNull()],["task":"a\0b","materials":""],
                               ["task":"","materials":"a\0b"]] {
            precondition(request(summary.merging(["summaryInput":malformed]){_,v in v},summaryPrompt:prompt)==nil)
        }
        // JSON escaping also has a limit: control characters must not expand
        // an otherwise small input beyond the transport's actual byte budget.
        let empty=try CodexDispatch.summaryRequestText(prompt:prompt,input:["task":"","materials":""])
        let room=60000-empty.utf8.count
        let exact=String(repeating:"\"",count:room/2)+(room%2==1 ? "a":"")
        let boundary=try CodexDispatch.summaryRequestText(prompt:prompt,input:["task":"","materials":exact])
        precondition(boundary.utf8.count==60000 && CodexDispatch.validSummaryRequestText(boundary))
        do {
            _ = try CodexDispatch.summaryRequestText(prompt:prompt,input:["task":"","materials":exact+"a"])
            preconditionFailure("Accepted an over-limit encoded summary")
        } catch CodexDispatch.SummaryInputFailure.encodedTooLarge {}
        do {
            _ = try CodexDispatch.summaryRequestText(prompt:prompt,input:["task":"a","materials":big["materials"]!])
            preconditionFailure("Accepted over-limit summary materials")
        } catch CodexDispatch.SummaryInputFailure.tooLarge {}
        // Cross-language fixture: Python parses the native JSON envelope and
        // compares values. Whitespace, escapes and key order are not a protocol.
        let fixture:WorkRow=["text":text,"prompt":prompt,"marker":marker,"input":fields]
        let python=Process(),input=Pipe(),output=Pipe()
        python.executableURL=URL(fileURLWithPath:"/usr/bin/python3")
        python.arguments=["-I","-B","-c","""
        import json, sys
        fixture=json.load(sys.stdin)
        prefix=fixture['prompt']+fixture['marker']
        assert fixture['text'].startswith(prefix)
        assert json.loads(fixture['text'][len(prefix):]) == fixture['input']
        print('summary-input-fixture-ok')
        """]
        python.standardInput=input;python.standardOutput=output
        try python.run()
        try input.fileHandleForWriting.write(contentsOf:JSONSerialization.data(withJSONObject:fixture))
        try input.fileHandleForWriting.close()
        let result=output.fileHandleForReading.readDataToEndOfFile()
        python.waitUntilExit()
        precondition(python.terminationStatus==0 && String(decoding:result,as:UTF8.self).contains("summary-input-fixture-ok"))
        let store=defaults(),controller=CodexDispatch(defaults:store),id=req["requestId"] as! String
        precondition(controller.reserve(req))
        precondition(controller.accept(event("started"),id:id) != nil)
        precondition(controller.accept(event("finished"),id:id) != nil)
        let restored=CodexDispatch(defaults:store)
        for snapshot in Array(store.values.values)+[try JSONSerialization.data(withJSONObject:restored.records)] {
            let saved=String(decoding:snapshot,as:UTF8.self)
            precondition(!saved.contains("PRIVATE-SUMMARY") && !saved.contains("summaryInput") && !saved.contains("本次交接单"))
        }
    }

    static func summaryReceipts() throws {
        let prompt="接手任务\n只整理交接摘要。"
        for route in [WorkRow(),harnessResume,cindyResume,agResume] {
            let owner=route["target"] as? String ?? target
            let source=route["source"] as? String ?? "codex"
            let next=["codex":turn,"deepseek":"10","cindy":cindyNext,"antigravity":"4"][source]!
            let req=request(route.merging(["from":owner,"purpose":"handoffSummary"]){_,v in v},summaryPrompt:prompt)!
            let store=defaults(),dispatch=CodexDispatch(defaults:store),id=req["requestId"] as! String
            precondition(dispatch.reserve(req))
            precondition(dispatch.completedSummary(requestId:id,studio:studio)==nil)
            precondition(dispatch.accept(event("started",thread:owner,turnID:next),id:id)?.purpose=="handoffSummary")
            precondition(dispatch.completedSummary(requestId:id,studio:studio)==nil)
            precondition(dispatch.accept(event("finished",thread:owner,turnID:next),id:id)?.state=="finished")
            let result=dispatch.completedSummary(requestId:id,studio:studio)!
            precondition(result.threadId==owner && result.turnId==next && result.from==result.target)
            precondition(result.json["purpose"] as? String=="handoffSummary")
            precondition(dispatch.completedSummary(requestId:uid(),studio:studio)==nil)
            precondition(dispatch.completedSummary(requestId:id,studio:other)==nil)
            let restored=CodexDispatch(defaults:store)
            precondition(restored.completedSummary(requestId:id,studio:studio)?.turnId==next)
            precondition(!restored.reserve(req))
            for data in store.values.values {
                let saved=String(decoding:data,as:UTF8.self)
                precondition(!saved.contains("PRIVATE-") && !saved.contains(prompt))
            }
        }
        // Old receipts omit purpose and must still decode, but cannot grant
        // access to a summary result simply because their turn finished.
        let store=defaults(),ordinary=CodexDispatch(defaults:store),req=request()!,id=req["requestId"] as! String
        precondition(ordinary.reserve(req))
        precondition(ordinary.accept(event("started"),id:id) != nil)
        precondition(ordinary.accept(event("finished"),id:id) != nil)
        let old=CodexDispatch(defaults:store)
        precondition(old.records.count==1 && old.records[0]["purpose"]==nil)
        precondition(old.completedSummary(requestId:id,studio:studio)==nil)
        let key="studioCodexDispatch.v1"
        var damaged=try JSONSerialization.jsonObject(with:store.values[key]!) as! [WorkRow]
        damaged[0]["purpose"]="handoffSummary"
        store.values[key]=try JSONSerialization.data(withJSONObject:damaged)
        precondition(CodexDispatch(defaults:store).completedSummary(requestId:id,studio:studio)==nil)
        for state in ["failed","interrupted","attention","unknown"] {
            let dispatch=CodexDispatch(defaults:defaults())
            let summary=request(["from":target,"purpose":"handoffSummary"],summaryPrompt:prompt)!
            let summaryID=summary["requestId"] as! String
            precondition(dispatch.reserve(summary))
            precondition(dispatch.accept(event("started"),id:summaryID) != nil)
            precondition(dispatch.accept(event(state),id:summaryID) != nil)
            precondition(dispatch.completedSummary(requestId:summaryID,studio:studio)==nil)
        }
        let invalid=CodexDispatch(defaults:defaults())
        precondition(!invalid.reserve(req.merging(["purpose":"unknown"]){_,v in v}))
        precondition(!invalid.reserve(req.merging(["purpose":"handoffSummary"]){_,v in v}))
    }

    static func receipts() throws {
        let store=defaults(), req=request()!, id=req["requestId"] as! String
        let dispatch=CodexDispatch(defaults:store)
        precondition(dispatch.reserve(req) && !dispatch.reserve(req))
        precondition(!dispatch.reserve(request()!))             // Same target, another request.
        precondition(dispatch.accept(event("started"),id:uid())==nil)
        precondition(dispatch.accept(event("finished"),id:id)==nil)
        precondition(dispatch.accept(event("started",thread:uid()),id:id)==nil)
        precondition(dispatch.accept(event("started",turnID:"bad"),id:id)==nil)
        precondition(dispatch.accept(event("started"),id:id)?.state=="started")
        precondition(dispatch.known(target) && !dispatch.known(sender))
        precondition(dispatch.accept(event("started"),id:id)==nil)
        precondition(dispatch.accept(event("finished",thread:uid()),id:id)==nil)
        precondition(dispatch.accept(event("failed",turnID:uid()),id:id)==nil)
        precondition(dispatch.accept(event("unrecognized"),id:id)==nil)
        precondition(dispatch.accept(event("finished"),id:id)?.state=="finished")
        precondition(dispatch.accept(event("unknown"),id:id)==nil)
        let restored=CodexDispatch(defaults:store)
        precondition(restored.records.count==1 && restored.records[0]["state"] as? String=="finished")
        precondition(restored.known(target) && !restored.reserve(req))
        precondition(restored.reserve(request()!))              // New request after completion.
        let serialized=try JSONSerialization.data(withJSONObject:restored.records)
        for snapshot in Array(store.values.values)+[serialized] {
            precondition(!String(decoding:snapshot,as:UTF8.self).contains("PRIVATE-"))
        }
    }

    static func newConversation(){
        let store=defaults(), dispatch=CodexDispatch(defaults:store)
        let new:WorkRow=["target":"","expected":""]
        let req=request(new)!, id=req["requestId"] as! String
        precondition(dispatch.reserve(req) && !dispatch.reserve(request(new)!))
        precondition(dispatch.accept(event("started",thread:sender),id:id)==nil)
        precondition(dispatch.accept(event("started"),id:id)?.threadId==target)
        precondition(!dispatch.reserve(request()!))             // Bound once the new ID is known.
        precondition(dispatch.accept(event("attention"),id:id)?.state=="attention")
        precondition(dispatch.reserve(request(new)!))
        let restored=CodexDispatch(defaults:store)
        precondition(restored.records.first?["state"] as? String=="unknown")
        precondition(!restored.reserve(request(new)!))          // Lost startup ACK, do not redispatch.
        restored.reconcile([row("done",["turn":turn])])
        precondition(restored.records.first?["state"] as? String=="unknown")
    }

    static func recovery(){
        for (observed,terminal) in [("done","finished"),("failed","failed"),("aborted","interrupted")] {
            let store=defaults(), dispatch=CodexDispatch(defaults:store)
            let req=request()!, id=req["requestId"] as! String
            precondition(dispatch.reserve(req))
            precondition(dispatch.accept(event("started"),id:id) != nil)
            let restored=CodexDispatch(defaults:store)
            precondition(!restored.reserve(req) && !restored.reserve(request()!))
            restored.reconcile([row(),row("done",["id":uid(),"turn":turn]),
                                row("done",["studio":other,"turn":turn]),
                                row("done",["source":"cindy","turn":turn]),row("working",["turn":turn])])
            precondition(restored.records.first?["state"] as? String=="unknown")
            restored.reconcile([row(observed,["turn":turn])])
            restored.reconcile([row("done",["turn":turn])])
            let final=CodexDispatch(defaults:store)
            precondition(final.records.first?["state"] as? String==terminal)
            precondition(!final.reserve(req) && final.reserve(request()!))
        }
    }

    static func staleReceipts() throws {
        let store=defaults(), dispatch=CodexDispatch(defaults:store), req=request()!
        let id=req["requestId"] as! String
        precondition(dispatch.reserve(req))
        precondition(dispatch.accept(event("started"),id:id) != nil)
        precondition(dispatch.accept(event("unknown"),id:id)?.state=="unknown")
        let key=store.values.keys.first!
        var ticket=dispatch.records[0]
        ticket["at"]=Date().timeIntervalSince1970-49*3600
        store.values[key]=try JSONSerialization.data(withJSONObject:[ticket])
        let expired=CodexDispatch(defaults:store)
        precondition(expired.records.isEmpty && !expired.known(target))
        store.values[key]=Data("incomplete".utf8)
        precondition(CodexDispatch(defaults:store).records.isEmpty)
    }

    static func harnessValidation() {
        let resume=request(harnessResume)!
        precondition(resume["op"] as? String=="startDeepSeek" && resume["source"] as? String=="deepseek")
        precondition(request(harnessNew) != nil && request(harnessResume,enabled:[])==nil)
        precondition(request(harnessResume,rows:[harnessRow()]) != nil)
        precondition(request(["from":harnessID]) != nil) // Cross-platform in the other direction.
        precondition(request(harnessResume,rows:[harnessRow(turn:"10")])==nil)
        precondition(request(harnessResume,rows:[harnessRow(),harnessRow("working")])==nil)
        for state in ["waiting","working","unknown","activity"] {
            precondition(request(harnessResume,rows:[harnessRow(state)])==nil)
        }
        for change:WorkRow in [["source":"codex"],["action":"startCodex"],["from":harnessID],
                               ["target":target],["expected":""],["expected":"10"],["target":""]] {
            precondition(request(harnessResume.merging(change){_,new in new})==nil)
        }
        for invalid in ["+1","-1","01","1\n","9007199254740992",expected] {
            precondition(request(harnessResume.merging(["expected":invalid]){_,new in new},
                                 rows:[harnessRow(turn:invalid)])==nil)
        }
    }

    static func harnessReceipts() throws {
        let store=defaults(), dispatch=CodexDispatch(defaults:store)
        let req=request(harnessResume)!, id=req["requestId"] as! String
        precondition(dispatch.reserve(req) && !dispatch.reserve(request(harnessResume)!))
        let start=event("started",thread:harnessID,turnID:"10")
        for change:WorkRow in [["threadId":target],["threadId":"deepseek:another"],
                               ["turnId":"9"],["turnId":"8"],["turnId":"010"],["turnId":turn],
                               ["requestId":uid()],["source":"codex"]] {
            precondition(dispatch.accept(start.merging(change){_,new in new},id:id)==nil)
        }
        precondition(dispatch.accept(start,id:id)?.provider == .deepseek)
        precondition(dispatch.records.first?["source"] as? String=="deepseek" && dispatch.known(harnessID))
        precondition(dispatch.accept(event("finished",thread:harnessID,turnID:"11"),id:id)==nil)
        precondition(dispatch.accept(event("unknown",thread:harnessID,turnID:"9"),id:id)==nil)
        precondition(dispatch.accept(event("refused",thread:target,turnID:"10"),id:id)==nil)
        let recovered=CodexDispatch(defaults:store)
        precondition(!recovered.reserve(request(harnessResume)!))
        let done=harnessRow(turn:"10")
        for change:WorkRow in [["turn":"11"],["studio":other],["source":"codex"],["parent":sender],
                               ["guest":true],["temporary":true]] {
            recovered.reconcile([done.merging(change){_,new in new}])
            precondition(recovered.records.first?["state"] as? String=="unknown")
        }
        recovered.reconcile([done])
        precondition(recovered.records.first?["state"] as? String=="finished")
        let fresh=request(harnessNew)!, freshID=fresh["requestId"] as! String
        precondition(recovered.reserve(fresh) && !recovered.reserve(request(harnessNew)!))
        precondition(recovered.reserve(request(["target":"","expected":""])!)) // Independent Codex worker.
        for wrong in ["deepseek:","deepseek:bad/id",target,"cindy:tmp","deepseek:bad\n"] {
            precondition(recovered.accept(event("started",thread:wrong,turnID:"1"),id:freshID)==nil)
        }
        let thread="deepseek:session-"+uid()
        precondition(recovered.accept(event("started",thread:thread,turnID:"1"),id:freshID)?.threadId==thread)
        precondition(recovered.accept(event("attention",thread:thread,turnID:"1"),id:freshID)?.state=="attention")
        precondition(recovered.known(thread))
        // A pre-DeepSeek ticket must survive in the same store as new receipts.
        var mixed=recovered.records
        mixed[0].removeValue(forKey:"source")
        store.values[store.values.keys.first!]=try JSONSerialization.data(withJSONObject:mixed)
        let restored=CodexDispatch(defaults:store)
        precondition(restored.records.compactMap{$0["source"] as? String}==["codex","deepseek","deepseek"])
        precondition(restored.known(thread) && restored.known(harnessID))
    }

    static func cindyValidation(){
        let provider=DispatchProvider.cindy
        precondition(provider.action=="startCindy" && provider.helper=="cindy_dispatch")
        precondition(provider.confirmation(new:true).contains("默认权限（ask）"))
        precondition(provider.confirmation(new:false).contains("自动审批"))
        precondition(provider.confirmation(new:false).contains("分享额度"))
        let resume=request(cindyResume.merging(["cindyOwner":"untrusted"]){_,v in v})!
        precondition(resume["op"] as? String=="startCindy" && resume["cindyOwner"]==nil)
        precondition(request(cindyNew) != nil && request(cindyResume,enabled:[])==nil)
        precondition(request(cindyResume,rows:[cindyRow()]) != nil)
        precondition(request(cindyResume,rows:[cindyRow(),cindyRow("working")])==nil)
        precondition(request(cindyResume,rows:[cindyRow(turn:cindyNext)])==nil)
        for state in ["waiting","working","unknown","activity"] {
            precondition(request(cindyResume,rows:[cindyRow(state)])==nil)
        }
        for change:WorkRow in [["action":"startCodex"],["action":"startDeepSeek"],["source":"deepseek"],
                               ["from":cindyID],["target":target],["expected":""],["text":"仅分享资料"]] {
            precondition(request(cindyResume.merging(change){_,v in v})==nil)
        }
        for invalid in ["a\n","id/x","cindy:other",String(repeating:"a",count:129),String(cindyID.dropFirst(6))] {
            precondition(request(cindyResume.merging(["expected":invalid]){_,v in v},
                                 rows:[cindyRow(turn:invalid)])==nil)
        }
    }

    static func cindyReceipts() throws {
        let store=defaults(), dispatch=CodexDispatch(defaults:store)
        let req=request(cindyResume)!, id=req["requestId"] as! String
        precondition(dispatch.reserve(req) && !dispatch.reserve(request(cindyResume)!))
        let start=event("started",thread:cindyID,turnID:cindyNext)
        for change:WorkRow in [["threadId":"cindy:other"],["threadId":harnessID],["threadId":target],
                               ["turnId":cindyTurn],["turnId":"bad/id"],["turnId":String(cindyID.dropFirst(6))],
                               ["requestId":uid()],["source":"codex"]] {
            precondition(dispatch.accept(start.merging(change){_,v in v},id:id)==nil)
        }
        precondition(dispatch.accept(start,id:id)?.provider == .cindy)
        precondition(dispatch.known(cindyID))
        precondition(dispatch.accept(event("finished",thread:cindyID,turnID:cindyTurn),id:id)==nil)
        let restored=CodexDispatch(defaults:store)
        precondition(!restored.reserve(request(cindyResume)!))
        restored.reconcile([cindyRow(),cindyRow("waiting",turn:cindyNext)])
        precondition(restored.records.first?["state"] as? String=="unknown")
        restored.reconcile([cindyRow(turn:cindyNext)])
        precondition(restored.records.first?["state"] as? String=="finished")
        let fresh=request(cindyNew)!, freshID=fresh["requestId"] as! String
        precondition(restored.reserve(fresh) && !restored.reserve(request(cindyNew)!))
        precondition(restored.reserve(request(harnessNew)!))
        for wrong in ["cindy:", "cindy:x\n", "cindy:bad/id", "deepseek:other", target] {
            precondition(restored.accept(event("started",thread:wrong,turnID:cindyNext),id:freshID)==nil)
        }
        let thread="cindy:"+uid()
        precondition(restored.accept(event("started",thread:thread,turnID:cindyNext),id:freshID)?.threadId==thread)
        precondition(restored.accept(event("finished",thread:thread,turnID:cindyNext),id:freshID)?.state=="finished")
        let saved=try JSONSerialization.data(withJSONObject:restored.records)
        precondition(!String(decoding:saved,as:UTF8.self).contains("cindyOwner"))
    }

    static func antigravityValidation() {
        let provider=DispatchProvider.antigravity
        precondition(provider.action=="startAntigravity" && provider.helper=="antigravity_dispatch")
        for new in [true,false] {
            let notice=provider.confirmation(new:new)
            precondition(notice.contains("Antigravity") && notice.contains("当前账号额度"))
            precondition(notice.contains("切到 Antigravity 桌面") && notice.contains("临时使用剪贴板"))
            precondition(notice.contains("Request Review") && notice.contains("不会代你批准"))
        }
        precondition(request(agNew)?["op"] as? String==provider.action)
        precondition(request(agResume,enabled:[])==nil)
        precondition(request(agResume,rows:[agRow()])?["expected"] as? String=="0")
        precondition(!provider.validTurn("2",in:agID,after:"4"))
        precondition(request(agResume,rows:[agRow(turn:"2")])==nil)
        precondition(request(agResume,rows:[agRow(),agRow("working")])==nil)
        for state in ["waiting","working","activity","unknown"] {
            precondition(request(agResume,rows:[agRow(state)])==nil)
        }
        for change:WorkRow in [["action":"startCodex"],["source":"deepseek"],["target":target],["from":agID],
                               ["expected":""],["text":"仅分享资料"]] {
            precondition(request(agResume.merging(change){_,v in v})==nil)
        }
        for invalid in ["00","-1","+1","3\n","2.0","9007199254740992",turn] {
            precondition(request(agResume.merging(["expected":invalid]){_,v in v},rows:[agRow(turn:invalid)])==nil)
        }
    }

    static func antigravityReceipts() throws {
        let store=defaults(), dispatch=CodexDispatch(defaults:store)
        let fresh=request(agNew)!, freshID=fresh["requestId"] as! String
        precondition(dispatch.reserve(fresh) && !dispatch.reserve(request(agNew)!))
        precondition(dispatch.reserve(request(harnessNew)!))
        for wrong in [target,"antigravity:bad","antigravity:AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
                      "antigravity:"+target+"\n",harnessID,cindyID] {
            precondition(dispatch.accept(event("started",thread:wrong,turnID:"0"),id:freshID)==nil)
        }
        let first=event("started",thread:agID,turnID:"0")
        precondition(dispatch.accept(first,id:freshID)?.provider == .antigravity)
        precondition(dispatch.known(agID) && !dispatch.known(target))
        precondition(!dispatch.reserve(request(agResume)!))
        precondition(dispatch.accept(event("finished",thread:agID,turnID:"0"),id:freshID)?.state=="finished")

        let resume=request(agResume)!, id=resume["requestId"] as! String
        precondition(dispatch.reserve(resume) && !dispatch.reserve(request(agResume)!))
        // The next input step need not be consecutive. Reject a replay of
        // the last one and an event belonging to another request or source.
        let start=event("started",thread:agID,turnID:"4")
        for change:WorkRow in [["threadId":"antigravity:"+uid()],["turnId":"0"],["turnId":"04"],
                               ["requestId":freshID],["source":"deepseek"]] {
            precondition(dispatch.accept(start.merging(change){_,v in v},id:id)==nil)
        }
        precondition(dispatch.accept(start,id:id)?.turnId=="4")
        precondition(dispatch.accept(event("finished",thread:agID,turnID:"0"),id:id)==nil)
        precondition(dispatch.accept(["state":"unknown"],id:id)?.state=="unknown")
        let recovered=CodexDispatch(defaults:store)
        precondition(recovered.known(agID) && !recovered.reserve(request(agResume)!))
        let done=agRow(turn:"4")
        recovered.reconcile([agRow(),agRow(turn:"5"),agRow("waiting",turn:"4"),
                             done.merging(["source":"deepseek"]){_,v in v},done.merging(["studio":other]){_,v in v}])
        precondition(recovered.records.first?["state"] as? String=="unknown")
        recovered.reconcile([done])
        precondition(recovered.records.first?["state"] as? String=="finished")
        precondition(recovered.records.first?["source"] as? String=="antigravity")
        let saved=try JSONSerialization.data(withJSONObject:recovered.records)
        precondition(!String(decoding:saved,as:UTF8.self).contains("PRIVATE-"))
    }

    static func rapidCompletion() throws {
        var book=StudioBook()
        book.observe([])
        precondition(!book.trackDispatchStart("bad",turn:turn,provider:.codex) && !book.trackDispatchStart(target,turn:"bad",provider:.codex))
        precondition(book.trackDispatchStart(target,turn:turn,provider:.codex))
        precondition(!book.trackDispatchStart(target,turn:turn,provider:.codex))
        book.observe([row(),row("done",["turn":turn,"parent":sender])])
        precondition(book.credits==0 && book.parcels.isEmpty)
        book=try JSONDecoder().decode(StudioBook.self,from:JSONEncoder().encode(book))
        let done=row("done",["turn":turn])
        book.observe([done])                                   // No intervening "working" poll.
        book.observe([done])
        precondition(!book.trackDispatchStart(target,turn:turn,provider:.codex))
        book.observe([row("working",["turn":turn]),done])
        precondition(book.credits==10 && book.unread==1 && book.parcels.count==1)
        precondition(book.parcels.first?.key==target+"/"+turn && book.parcels.first?.studio==studio)
        for state in ["failed","aborted"] {
            let failed=uid()
            precondition(book.trackDispatchStart(target,turn:failed,provider:.codex))
            book.observe([row(state,["turn":failed])])
            book.observe([row("done",["turn":failed])])
        }
        precondition(book.credits==10 && book.parcels.count==1)
        precondition(!book.trackDispatchStart(harnessID,turn:"10",provider:.codex))
        precondition(!book.trackDispatchStart(harnessID,turn:"010",provider:.deepseek))
        precondition(book.trackDispatchStart(harnessID,turn:"10",provider:.deepseek))
        book.observe([harnessRow()])
        book=try JSONDecoder().decode(StudioBook.self,from:JSONEncoder().encode(book))
        book.observe([harnessRow(turn:"10")])
        book.observe([harnessRow(turn:"10")])
        precondition(book.credits==20 && book.unread==2)
        precondition(book.parcels.first?.key==harnessID+"/10" && book.parcels.first?.provider=="deepseek")
        let desk=StudioHandoff(rows:[],parcels:book.parcels)
        precondition(desk.delivery(studio:studio,key:harnessID+"/10") != nil)
        precondition(!book.trackDispatchStart(cindyID,turn:String(cindyID.dropFirst(6)),provider:.cindy))
        precondition(book.trackDispatchStart(cindyID,turn:cindyNext,provider:.cindy))
        book.observe([cindyRow()])
        book=try JSONDecoder().decode(StudioBook.self,from:JSONEncoder().encode(book))
        book.observe([cindyRow(turn:cindyNext)])
        book.observe([cindyRow(turn:cindyNext)])
        precondition(book.credits==30 && book.unread==3 && book.parcels.first?.provider=="cindy")
        let cindyDesk=StudioHandoff(rows:[],parcels:book.parcels)
        precondition(cindyDesk.delivery(studio:studio,key:cindyID+"/"+cindyNext) != nil)
        precondition(!book.trackDispatchStart(agID,turn:"0",provider:.deepseek))
        for step in ["0","4"] {
            precondition(book.trackDispatchStart(agID,turn:step,provider:.antigravity))
            book=try JSONDecoder().decode(StudioBook.self,from:JSONEncoder().encode(book))
            book.observe([agRow(turn:step)])
            book.observe([agRow(turn:step)])
            let agDesk=StudioHandoff(rows:[],parcels:book.parcels)
            precondition(agDesk.delivery(studio:studio,key:agID+"/"+step)?.provider=="antigravity")
        }
        precondition(book.credits==50 && book.unread==5)
    }

    static func process() throws {
        let root=FileManager.default.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(uid())
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:false)
        defer {try? FileManager.default.removeItem(at:root)}
        let script=root.appendingPathComponent("mock.py")
        try """
        import json, sys
        assert len(sys.argv)==1 and sys.flags.isolated and sys.dont_write_bytecode
        data=json.load(sys.stdin)
        assert 'PRIVATE-ATTACHMENT' in data['text']
        print('ignored non-JSON line',flush=True)
        if data['source']=='deepseek':
            assert data['op']=='startDeepSeek'
            assert data['expected']==('9' if data['target'] else '')
            msg=dict(threadId=data['target'] or 'deepseek:session-created',turnId='10' if data['target'] else '1',
                     requestId=data['requestId'],source=data['source'])
        elif data['source']=='cindy':
            assert data['op']=='startCindy'
            assert data['expected']==('\(cindyTurn)' if data['target'] else '')
            assert data['cindyOwner']=='a'*20
            msg=dict(threadId=data['target'] or 'cindy:created',turnId='\(cindyNext)',
                     requestId=data['requestId'],source=data['source'])
        elif data['source']=='antigravity':
            assert data['op']=='startAntigravity' and 'cindyOwner' not in data
            assert data['expected']==('0' if data['target'] else '')
            msg=dict(threadId=data['target'] or '\(agID)',turnId='4' if data['target'] else '0',
                     requestId=data['requestId'],source=data['source'])
        else:
            assert data['op']=='startCodex'
            msg=dict(threadId=data['target'],turnId='\(turn)')
        print(json.dumps(dict(msg,state='started')),flush=True)
        if 'INTERRUPTED-PIPE' in data['text']:
            sys.stdout.write('{"state":"finished"')
            sys.exit(1)
        print(json.dumps(dict(msg,state='finished')),flush=True)
        """.write(to:script,atomically:true,encoding:.utf8)
        func accepted(_ path:URL?,_ note:String=text,route:WorkRow=[:])->[String] {
            let req=request(route.merging(["text":note]){_,new in new})!, id=req["requestId"] as! String
            let dispatch=CodexDispatch(defaults:defaults())
            precondition(dispatch.reserve(req))
            var result=[String]()
            var work=req
            if req["source"] as? String=="cindy" {work["cindyOwner"]=String(repeating:"a",count:20)}
            CodexDispatch.run(work,script:path) { message in
                if let receipt=dispatch.accept(message,id:id) {result.append(receipt.state)}
            }
            return result
        }
        precondition(accepted(nil)==["refused"])
        precondition(accepted(script)==["started","finished"])
        precondition(accepted(script,text+" INTERRUPTED-PIPE")==["started","unknown"])
        precondition(accepted(script,route:harnessNew)==["started","finished"])
        precondition(accepted(script,route:harnessResume)==["started","finished"])
        precondition(accepted(script,text+" INTERRUPTED-PIPE",route:harnessResume)==["started","unknown"])
        precondition(accepted(script,route:cindyNew)==["started","finished"])
        precondition(accepted(script,route:cindyResume)==["started","finished"])
        precondition(accepted(script,text+" INTERRUPTED-PIPE",route:cindyResume)==["started","unknown"])
        precondition(accepted(script,route:agNew)==["started","finished"])
        precondition(accepted(script,route:agResume)==["started","finished"])
        precondition(accepted(script,text+" INTERRUPTED-PIPE",route:agResume)==["started","unknown"])
    }

    static func approvalValidation() throws {
        for route in [WorkRow(),harnessResume] {
            let store=defaults(),controller=CodexDispatch(defaults:store),req=request(route)!
            let id=req["requestId"] as! String,source=req["source"] as! String
            let thread=source=="codex" ? target:harnessID, current=source=="codex" ? turn:"10"
            precondition(controller.reserve(req))
            let channel=controller.openApprovalChannel(id)!,pipe=Pipe()
            channel.attach(pipe.fileHandleForWriting)
            precondition(controller.openApprovalChannel(id)==nil)
            let aid=uid(),second=uid()
            let approval:WorkRow=["state":"approval","requestId":id,"source":source,"threadId":thread,
                                  "turnId":current,"approvalId":aid,"kind":"command","title":"执行命令",
                                  "details":"PRIVATE-APPROVAL echo test","canAllow":true]
            precondition(!controller.acceptApproval(approval,id:id)) // Before confirmed startup.
            precondition(controller.accept(event("started",thread:thread,turnID:current),id:id) != nil)
            for changes:WorkRow in [["requestId":uid()],["threadId":sender],["turnId":"wrong"],
                                     ["source":"cindy"],["approvalId":"bad"],["details":""],
                                     ["details":String(repeating:"x",count:128*1024+1)]] {
                precondition(!controller.acceptApproval(approval.merging(changes){_,v in v},id:id))
            }
            precondition(controller.acceptApproval(approval,id:id))
            precondition(!controller.acceptApproval(approval,id:id))
            let blocked=approval.merging(["approvalId":second,"canAllow":false]){_,v in v}
            precondition(controller.acceptApproval(blocked,id:id))
            let visible=controller.approvalRows([],projects:projects)
            precondition(visible.count==1 && visible[0]["state"] as? String=="waiting")
            precondition((visible[0]["approvals"] as? [WorkRow])?.count==2)
            let normal=source=="codex" ? row():harnessRow()
            precondition(controller.approvalRows([normal],projects:projects).count==1)
            precondition(controller.approvalRows([],projects:[]).isEmpty)
            precondition(controller.approvalRows([],projects:projects,disabled:[source]).isEmpty)
            let decision:WorkRow=["dispatchId":id,"approvalId":aid,"value":thread+"/"+current,"decision":"allow"]
            for changes:WorkRow in [["dispatchId":uid()],["approvalId":uid()],["value":thread+"/old"],["decision":"always"]] {
                precondition(controller.decideApproval(decision.merging(changes){_,v in v},projects:projects,disabled:[])=="stale")
            }
            precondition(controller.decideApproval(decision,projects:[],disabled:[])=="stale")
            precondition(controller.decideApproval(decision,projects:projects,disabled:[source])=="stale")
            precondition(controller.decideApproval(decision,projects:projects,disabled:[])=="sending")
            precondition(controller.decideApproval(decision,projects:projects,disabled:[])=="stale")
            let sent=try JSONSerialization.jsonObject(with:pipe.fileHandleForReading.availableData) as! WorkRow
            precondition(sent["decision"] as? String=="allow" && sent["threadId"] as? String==thread)
            precondition(sent["approvalId"] as? String==aid && sent["requestId"] as? String==id)
            let blockedDecision=decision.merging(["approvalId":second]){_,v in v}
            precondition(controller.decideApproval(blockedDecision,projects:projects,disabled:[])=="stale")
            precondition(controller.decideApproval(blockedDecision.merging(["decision":"deny"]){_,v in v},projects:projects,disabled:[])=="sending")
            let denied=try JSONSerialization.jsonObject(with:pipe.fileHandleForReading.availableData) as! WorkRow
            precondition(denied["decision"] as? String=="deny")
            let resolved=approval.merging(["state":"approvalResolved","status":"allowed"]){_,v in v}
            precondition(controller.acceptApproval(resolved,id:id))
            precondition(!controller.acceptApproval(resolved,id:id) && !controller.acceptApproval(approval,id:id))
            channel.close() // A fast worker can exit before main-queue callbacks run.
            precondition(controller.acceptApproval(resolved.merging(["approvalId":second,"status":"denied"]){_,v in v},id:id))
            let staleLog:WorkRow=["id":thread,"turn":current,"source":source,"studio":studio,"parent":"",
                                  "state":"waiting","waitingKind":"approval"]
            precondition(controller.approvalRows([staleLog],projects:projects).first?["state"] as? String=="working")
            for data in store.values.values {precondition(!String(decoding:data,as:UTF8.self).contains("PRIVATE-APPROVAL"))}
            let restored=CodexDispatch(defaults:store)
            precondition(restored.approvalRows([],projects:projects).isEmpty)
            precondition(restored.decideApproval(decision,projects:projects,disabled:[])=="stale")
            precondition(controller.accept(event("finished",thread:thread,turnID:current),id:id) != nil)
            precondition(controller.approvalRows([staleLog],projects:projects).first?["state"] as? String=="done")
            precondition(!channel.connected && controller.approvalRows([],projects:projects).isEmpty)
            precondition(controller.decideApproval(decision,projects:projects,disabled:[])=="stale")
            try pipe.fileHandleForReading.close()
        }
        let closed=DispatchDecisionChannel(),pipe=Pipe()
        closed.close();closed.attach(pipe.fileHandleForWriting)
        precondition(!closed.connected && !closed.send(["decision":"allow"]))
        try pipe.fileHandleForReading.close()
        let busy=DispatchDecisionChannel(),blockedPipe=Pipe()
        busy.attach(blockedPipe.fileHandleForWriting)
        var writes=0
        while busy.send(["payload":String(repeating:"x",count:3000)]) && writes<1000 {writes+=1}
        precondition(writes<1000 && !busy.connected) // Backpressure never blocks the UI thread.
        try blockedPipe.fileHandleForReading.close()
    }

    static func approvalProcess() throws {
        let root=FileManager.default.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(uid())
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:false)
        defer {try? FileManager.default.removeItem(at:root)}
        let script=root.appendingPathComponent("mock-approval.py")
        try """
        import json, sys, uuid
        assert sys.argv[1:]==['--interactive']
        req=json.loads(sys.stdin.buffer.readline())
        thread=req['target']
        turn='\(turn)' if req['source']=='codex' else '10'
        base=dict(requestId=req['requestId'],source=req['source'],threadId=thread,turnId=turn)
        def emit(**data): print(json.dumps(dict(base,**data)),flush=True)
        emit(state='started')
        aid=str(uuid.uuid4())
        emit(state='approval',approvalId=aid,kind='command',title='测试审批',details='echo test',canAllow=True)
        answer=json.loads(sys.stdin.buffer.readline())
        assert answer==dict(action='approvalDecision',requestId=req['requestId'],approvalId=aid,
                            threadId=thread,turnId=turn,decision='allow')
        emit(state='approvalResolved',approvalId=aid,status='allowed')
        emit(state='finished')
        """.write(to:script,atomically:true,encoding:.utf8)
        for route in [WorkRow(),harnessResume] {
            let req=request(route)!,id=req["requestId"] as! String,controller=CodexDispatch(defaults:defaults())
            precondition(controller.reserve(req))
            let channel=controller.openApprovalChannel(id)!
            var states=[String]()
            CodexDispatch.run(req,script:script,channel:channel) { event in
                let state=event["state"] as? String ?? ""
                if state=="approval" || state=="approvalResolved" {
                    precondition(controller.acceptApproval(event,id:id))
                    if state=="approval" {
                        let key=(event["threadId"] as! String)+"/"+(event["turnId"] as! String)
                        let data:WorkRow=["dispatchId":id,"approvalId":event["approvalId"]!,"value":key,"decision":"allow"]
                        precondition(controller.decideApproval(data,projects:projects,disabled:[])=="sending")
                    }
                    states.append(state)
                } else if let accepted=controller.accept(event,id:id) {states.append(accepted.state)}
            }
            precondition(states==["started","approval","approvalResolved","finished"] && !channel.connected)
        }
    }

    static func main() throws {
        validation()
        summaryValidation()
        try summaryInputs()
        try summaryReceipts()
        harnessValidation()
        try harnessReceipts()
        cindyValidation()
        try cindyReceipts()
        antigravityValidation()
        try antigravityReceipts()
        try receipts()
        newConversation()
        recovery()
        try staleReceipts()
        try rapidCompletion()
        try process()
        try approvalValidation()
        try approvalProcess()
        print("PASS Codex, DeepSeek, Cindy and Antigravity dispatch validation, exact receipts, duplicate blocking, restart, fast turns and mock pipe")
    }
}
