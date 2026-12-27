import Foundation

private final class ApprovalPipeReceiver {
    let pipe=Pipe(),received=DispatchSemaphore(value:0),stopped=DispatchSemaphore(value:0)
    private let finished=DispatchSemaphore(value:0),lock=NSLock()
    private var captured=[WorkRow]()
    var events:[WorkRow] {lock.lock();defer {lock.unlock()};return captured}

    init() {
        DispatchQueue.global(qos:.userInitiated).async { [self] in
            StudioCodexApprovals.receiveEvents(from:pipe.fileHandleForReading) { event in
                lock.lock();captured.append(event);lock.unlock()
                received.signal()
            }
            stopped.signal();finished.signal()
        }
    }
    func write(_ data:Data) {try! pipe.fileHandleForWriting.write(contentsOf:data)}
    func expectEvent() {precondition(received.wait(timeout:.now()+2) == .success,"Live pipe event waited for EOF")}
    func close() {
        try! pipe.fileHandleForWriting.close()
        precondition(finished.wait(timeout:.now()+2) == .success,"Pipe reader did not stop after EOF")
        try! pipe.fileHandleForReading.close()
    }
}

@main enum StudioCodexApprovalsTests {
    static func uid()->String {UUID().uuidString.lowercased()}
    static let studio=String(repeating:"a",count:24),other=String(repeating:"b",count:24)
    static let thread=uid(),turn=uid(),connection=uid()
    static func event(_ aid:String=uid(),changes:WorkRow=[:])->WorkRow {
        let value:WorkRow=["state":"approval","requestId":connection,"source":"codex","approvalId":aid,
                           "threadId":thread,"turnId":turn,"studio":studio,"kind":"appAccess",
                           "title":"允许使用应用","details":"应用：Example App\n标识：com.example.App\n范围：仅此对话",
                           "canAllow":true,"allowLabel":"允许此对话","expiresAt":Date().timeIntervalSince1970+600]
        return value.merging(changes) {_,new in new}
    }
    static func click(_ aid:String,changes:WorkRow=[:])->WorkRow {
        ["dispatchId":connection,"approvalId":aid,"value":thread+"/"+turn,"decision":"allow"]
            .merging(changes) {_,new in new}
    }
    static func ready()->StudioCodexApprovalStore {
        let store=StudioCodexApprovalStore()
        store.configure([studio]);store.connect(connection)
        precondition(store.accept(["state":"ready","source":"codex","requestId":connection],connection:connection))
        return store
    }
    static func resolved(_ aid:String,changes:WorkRow=[:])->WorkRow {
        event(aid,changes:["state":"approvalResolved","status":"stale"].merging(changes) {_,new in new})
    }
    static func livePipeEvents() {
        let live=ApprovalPipeReceiver()
        live.write(Data("{\"state\":\"ready\"}\n".utf8))
        live.expectEvent() // The writer is deliberately still open.
        precondition(live.events.first?["state"] as? String=="ready")
        precondition(live.stopped.wait(timeout:.now()+0.05) == .timedOut)

        let split=Data("{\"state\":\"approval\",\"title\":\"允许\"}\n".utf8)
        let prefix=Data("{\"state\":\"approval\",\"title\":\"".utf8).count+1
        live.write(Data(split.prefix(prefix))) // Split inside a UTF-8 character.
        precondition(live.received.wait(timeout:.now()+0.05) == .timedOut)
        live.write(Data(split.dropFirst(prefix))+Data("{\"state\":\"approvalResolved\"}\n".utf8))
        live.expectEvent();live.expectEvent()
        precondition(live.events.compactMap{$0["state"] as? String} == ["ready","approval","approvalResolved"])
        precondition(live.events[1]["title"] as? String=="允许")
        live.close()

        let limit=1024*1024,prefixBytes=Data("{\"payload\":\"".utf8),suffix=Data("\"}\n".utf8)
        let bounded=ApprovalPipeReceiver()
        bounded.write(prefixBytes+Data(repeating:65,count:limit-prefixBytes.count-suffix.count)+suffix)
        bounded.expectEvent()
        precondition((bounded.events.first?["payload"] as? String)?.utf8.count==limit-prefixBytes.count-suffix.count)
        bounded.close()

        let oversized=ApprovalPipeReceiver()
        oversized.write(Data(repeating:65,count:limit+1))
        precondition(oversized.stopped.wait(timeout:.now()+2) == .success,"Unterminated frame exceeded the buffer limit")
        precondition(oversized.events.isEmpty)
        oversized.close()

        let malformed=ApprovalPipeReceiver()
        malformed.write(Data("not-json\n{\"state\":\"ready\"}\n".utf8))
        precondition(malformed.stopped.wait(timeout:.now()+2) == .success)
        precondition(malformed.events.isEmpty)
        malformed.close()
        let partial=ApprovalPipeReceiver()
        partial.write(Data("{\"state\":\"ready\"}".utf8))
        partial.close()
        precondition(partial.events.isEmpty) // EOF cannot make an incomplete frame valid.
    }
    static func main() {
        livePipeEvents()
        let store=ready(),first=uid(),second=uid()
        precondition(store.accept(event(first),connection:connection))
        precondition(!store.accept(event(first),connection:connection))
        precondition(store.accept(event(second),connection:connection))
        let created=store.rows([])
        precondition(created.count==1 && created[0]["id"] as? String==thread)
        precondition((created[0]["approvals"] as? [WorkRow])?.count==2)
        precondition(created[0]["waitingKind"] as? String=="approval")
        var sent=[WorkRow]()
        let send:(WorkRow)->Bool={sent.append($0);return true}
        for changes:WorkRow in [["dispatchId":uid()],["approvalId":uid()],["value":thread+"/"+uid()],
                                 ["decision":"always"],["decision":"acceptForSession"]] {
            precondition(store.decide(click(first,changes:changes),send:send)=="stale")
        }
        precondition(sent.isEmpty)
        precondition(store.decide(click(first,changes:["_meta":["persist":"always"]]),send:send)=="sending")
        precondition(sent.count==1 && sent[0]["decision"] as? String=="allow" && sent[0]["_meta"]==nil)
        precondition(sent[0]["threadId"] as? String==thread && sent[0]["turnId"] as? String==turn)
        precondition(store.decide(click(first),send:send)=="stale")
        precondition(store.decide(click(second,changes:["decision":"deny"]),send:send)=="sending")
        precondition(sent.count==2 && sent[1]["decision"] as? String=="deny")
        precondition(!store.accept(resolved(first,changes:["turnId":uid()]),connection:connection))
        precondition(store.accept(resolved(first,changes:["status":"allowed"]),connection:connection))
        precondition(store.accept(resolved(second,changes:["status":"denied"]),connection:connection))
        precondition(store.rows([]).isEmpty)

        // Original Codex wins a race; stale cards never send another answer.
        let external=uid()
        precondition(store.accept(event(external),connection:connection))
        precondition(store.accept(resolved(external),connection:connection))
        precondition(store.decide(click(external),send:send)=="stale" && sent.count==2)
        let uncertain=uid()
        precondition(store.accept(event(uncertain),connection:connection))
        precondition(store.decide(click(uncertain),send:{_ in false})=="uncertain")
        precondition(store.decide(click(uncertain),send:send)=="stale")
        store.configure([])
        precondition(store.rows([]).isEmpty && sent.count==2)
        precondition(!store.accept(event(),connection:connection))
        store.configure([studio])
        let stale=uid()
        precondition(store.accept(event(stale),connection:connection))
        store.disconnect(connection)
        precondition(store.rows([]).isEmpty && !store.contains(connection))
        precondition(store.decide(click(stale),send:send)=="stale" && sent.count==2)
        precondition(!store.accept(event(),connection:connection))

        let validation=ready()
        for changes:WorkRow in [["source":"deepseek"],["studio":other],["requestId":uid()],
                                 ["threadId":"invalid"],["turnId":"invalid"],["approvalId":"invalid"],
                                 ["details":""],["details":String(repeating:"x",count:128*1024+1)],
                                 ["expiresAt":Date().timeIntervalSince1970-1],["expiresAt":Double.infinity],
                                 ["expiresAt":Date().timeIntervalSince1970+10000],["canAllow":"yes"]] {
            precondition(!validation.accept(event(changes:changes),connection:connection))
        }
        let denyOnly=uid()
        precondition(validation.accept(event(denyOnly,changes:["canAllow":false]),connection:connection))
        precondition(validation.decide(click(denyOnly),send:send)=="stale")
        precondition(validation.decide(click(denyOnly,changes:["decision":"deny"]),send:send)=="sending")
        let row:WorkRow=["id":thread,"turn":turn,"studio":studio,"source":"codex","parent":"","state":"working"]
        precondition((validation.rows([row])[0]["approvals"] as? [WorkRow])?.count==1)
        for changes:WorkRow in [["source":"cindy"],["studio":other],["turn":uid()],["parent":uid()],
                                 ["guest":"codex"],["temporary":true]] {
            let rows=validation.rows([row.merging(changes){_,new in new}])
            precondition(rows.count==1 && rows[0]["approvals"]==nil)
        }
        let prior:WorkRow=["approvalId":uid(),"dispatchId":uid(),"threadId":thread,"turnId":turn]
        let combined=validation.rows([row.merging(["approvals":[prior]]){_,new in new}])
        precondition((combined[0]["approvals"] as? [WorkRow])?.count==2)
        let persistent=ready(),waiting=uid()
        var originalLifetime=event(waiting)
        originalLifetime.removeValue(forKey:"expiresAt")
        precondition(persistent.accept(originalLifetime,connection:connection))
        precondition(persistent.rows([]).count==1)
        precondition(persistent.decide(click(waiting),send:send)=="sending")
        precondition(persistent.accept(resolved(waiting),connection:connection))
        precondition(persistent.rows([]).isEmpty)
        print("PASS live pipe short frames, UTF-8 splits, multiple events, 1 MiB bound, invalid/partial EOF; desktop approval binding, original-client resolution, duplicates, uncertain delivery, scope removal, reconnect isolation and card merging")
    }
}
