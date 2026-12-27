import Foundation
import Darwin

@main enum StudioMeetingGateTests {
    static let studio="a123456789abcdef01234567"
    static func row(_ thread:String,_ turn:String,_ values:WorkRow=[:])->WorkRow {
        var result:WorkRow=["id":thread,"turn":turn,"studio":studio,"parent":"","source":StudioFloor.identity(thread).source,"state":"working"]
        for (key,value) in values {result[key]=value}
        return result
    }
    static func key(_ thread:String,_ turn:String)->String {StudioMeetingGate.key(studio:studio,thread:thread,turn:turn)}
    static func gate(_ thread:String,_ baseline:String,_ current:String)->StudioMeetingGate {
        let gate=StudioMeetingGate();gate.start();gate.bindPolicy(studio:studio,revision:1)
        gate.observe([row(thread,baseline)]);precondition(!gate.allowed(key(thread,baseline)))
        gate.observe([row(thread,current)]);precondition(gate.allowed(key(thread,current)))
        return gate
    }
    static func main() {
        let codex=UUID().uuidString.lowercased(),first=UUID().uuidString.lowercased(),second=UUID().uuidString.lowercased()
        let routes=[(codex,first,second),("antigravity:"+UUID().uuidString.lowercased(),"0","1"),("deepseek:session","3","4"),("cindy:chat","message-a","message-b")]
        for (thread,a,b) in routes {
            let gate=gate(thread,a,b)
            let request=UUID().uuidString
            let accepted:Int?=gate.submit(key:key(thread,b),request:request,revision:1,studio:studio){1}
            precondition(accepted==1)
            let duplicate:Int?=gate.submit(key:key(thread,b),request:request,revision:1,studio:studio){2}
            precondition(duplicate==nil)
            gate.stop();precondition(!gate.allowed(key(thread,b)))
            let epoch=gate.epoch;gate.resume();precondition(gate.epoch != epoch)
            gate.observe([row(thread,b)]);precondition(!gate.allowed(key(thread,b)))
            let next=thread.hasPrefix("deepseek:") || thread.hasPrefix("antigravity:") ? "9":UUID().uuidString.lowercased()
            gate.observe([row(thread,next)]);precondition(gate.allowed(key(thread,next)))
        }
        // A conversation first observed after startup is still only a baseline.
        do {
            let gate=StudioMeetingGate();gate.start();gate.observe([])
            gate.observe([row(codex,first)]);precondition(!gate.allowed(key(codex,first)))
            gate.observe([row(codex,second)]);precondition(gate.allowed(key(codex,second)))
        }
        for invalid:WorkRow in [["parent":UUID().uuidString],["guest":true],["temporary":true],["source":"cindy"]] {
            let gate=StudioMeetingGate();gate.start()
            gate.observe([row(codex,first,invalid)]);gate.observe([row(codex,second,invalid)])
            precondition(!gate.allowed(key(codex,second)))
        }
        // A failed final handoff blocks the whole turn, including a fresh ID.
        do {
            let gate=gate(codex,first,second)
            let failed:Int?=gate.submit(key:key(codex,second),request:UUID().uuidString,revision:1,studio:studio){nil}
            precondition(failed==nil && !gate.allowed(key(codex,second)))
            let retry:Int?=gate.submit(key:key(codex,second),request:UUID().uuidString,revision:1,studio:studio){1}
            precondition(retry==nil)
        }
        // stop cannot pass the final launch critical section; later attempts deny.
        do {
            let gate=gate(codex,first,second),entered=DispatchSemaphore(value:0),release=DispatchSemaphore(value:0),stopped=DispatchSemaphore(value:0),finished=DispatchSemaphore(value:0)
            DispatchQueue.global().async {
                let launched:Int?=gate.submit(key:key(codex,second),request:UUID().uuidString,revision:1,studio:studio){
                    entered.signal();precondition(release.wait(timeout:.now()+3) == .success);return 1
                }
                precondition(launched==1);finished.signal()
            }
            precondition(entered.wait(timeout:.now()+3) == .success)
            DispatchQueue.global().async {gate.stop();stopped.signal()}
            precondition(stopped.wait(timeout:.now()+0.05) == .timedOut)
            release.signal();precondition(finished.wait(timeout:.now()+3) == .success)
            precondition(stopped.wait(timeout:.now()+3) == .success)
            let denied:Int?=gate.submit(key:key(codex,second),request:UUID().uuidString,revision:1,studio:studio){1}
            precondition(denied==nil)
        }
        // A briefly absent task cannot regain permission after a policy edit.
        do {
            let gate=gate(codex,first,second);gate.observe([]);gate.bindPolicy(studio:studio,revision:2)
            gate.observe([row(codex,second)])
            precondition(!gate.allowed(key(codex,second)),"Policy changes must revoke remembered inactive turns too")
        }
        // Provider counters cannot move backwards and count as a new user turn.
        for thread in ["deepseek:session","antigravity:"+UUID().uuidString.lowercased()] {
            let gate=gate(thread,"2","4");gate.observe([row(thread,"3")])
            precondition(!gate.allowed(key(thread,"3")),"A stale source snapshot is not a new turn")
            gate.observe([row(thread,"2")]);gate.observe([row(thread,"3")])
            precondition(!gate.allowed(key(thread,"3")),"A rollback cannot reset the highest observed counter")
            gate.observe([row(thread,"5")]);precondition(gate.allowed(key(thread,"5")))
        }
        // Malformed platform identifiers never enter the trusted observation set.
        let invalid=[("not-a-uuid",first,second),(codex,"first","second"),
            ("codex:"+codex,first,second),("antigravity:session","0","1"),
            ("antigravity:"+codex,"01","02"),("deepseek:session","-1","0"),
            ("deepseek:bad/id","0","1"),("cindy:chat","chat","chat"),
            ("cindy:chat","bad/first","bad/second"),("other:chat","first","second")]
        for (thread,a,b) in invalid {
            let gate=StudioMeetingGate();gate.start()
            gate.observe([row(thread,a)]);gate.observe([row(thread,b)])
            precondition(!gate.allowed(key(thread,b)))
        }
        // A handler from a previous instance cannot submit a newly eligible turn.
        do {
            let gate=gate(codex,first,second),old=gate.epoch,third=UUID().uuidString.lowercased()
            gate.stop();gate.resume();gate.observe([row(codex,second)]);gate.observe([row(codex,third)])
            precondition(gate.allowed(key(codex,third)))
            let stale:Int?=gate.submit(key:key(codex,third),request:UUID().uuidString,revision:1,studio:studio,epoch:old){1}
            precondition(stale==nil)
            let current:Int?=gate.submit(key:key(codex,third),request:UUID().uuidString,revision:1,studio:studio,epoch:gate.epoch){1}
            precondition(current==1)
        }
        print("PASS meeting gate: four initiators, conservative first observation, restart, metadata, policy revocation, one handoff and stop linearization")
    }
}
