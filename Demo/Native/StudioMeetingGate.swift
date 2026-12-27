import Foundation

/// Only native observations advance eligibility. A connector call, new request
/// ID, reconnect, or first-seen task can never create a new-turn observation.
final class StudioMeetingGate {
    private let lock=NSRecursiveLock()
    private var running=false
    private var needsBaseline=true
    private var seen=[String:(studio:String,turn:String)]()
    private var active=Set<String>(),eligible=Set<String>(),revoked=Set<String>()
    private var attempts=[String:String]()
    private var blocked=Set<String>()
    private var policies=[String:Int]()
    private var instanceEpoch=UUID().uuidString
    var epoch:String {lock.lock();defer{lock.unlock()};return instanceEpoch}

    static func key(studio:String,thread:String,turn:String) -> String {studio+"/"+thread+"/"+turn}
    private static func valid(studio:String,thread:String,turn:String,source:String) -> Bool {
        guard studio.range(of:#"^[a-f0-9]{24}\z"#,options:.regularExpression) != nil,
              !StudioFloor.oldTemporaryRooms.contains(studio) else {return false}
        let identity=StudioFloor.identity(thread)
        guard identity.source==source,thread==(source=="codex" ? identity.id:source+":"+identity.id) else {return false}
        switch source {
        case "codex":return UUID(uuidString:identity.id) != nil && UUID(uuidString:turn) != nil
        case "antigravity":
            guard UUID(uuidString:identity.id) != nil else {return false}
        case "deepseek":
            guard identity.id.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil else {return false}
        case "cindy":
            return identity.id != turn && [identity.id,turn].allSatisfy {
                $0.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
            }
        default:return false
        }
        guard let number=Int(turn),number>=0,String(number)==turn else {return false}
        return true
    }
    func start() {lock.lock();defer{lock.unlock()};running=true}
    func observe(_ rows:[WorkRow]) {
        lock.lock();defer{lock.unlock()}
        var current=Set<String>()
        for row in rows where row["parent"] as? String=="" && row["guest"]==nil && row["temporary"] as? Bool != true {
            guard let thread=row["id"] as? String,let turn=row["turn"] as? String,!turn.isEmpty,
                  let studio=row["studio"] as? String,let source=row["source"] as? String,
                  Self.valid(studio:studio,thread:thread,turn:turn,source:source) else {continue}
            let key=Self.key(studio:studio,thread:thread,turn:turn)
            // Keep the highest native provider counter. A stale snapshot must
            // not reset this baseline and manufacture another eligible turn.
            if ["antigravity","deepseek"].contains(source),let old=seen[thread],
               let previous=Int(old.turn),let next=Int(turn),next<previous {continue}
            if needsBaseline {revoked.insert(key)}
            if let old=seen[thread],old.turn != turn || old.studio != studio {
                let previous=Self.key(studio:old.studio,thread:thread,turn:old.turn)
                eligible.remove(previous);revoked.insert(previous)
                if !needsBaseline && running && old.studio==studio && !revoked.contains(key) {eligible.insert(key)}
                else {revoked.insert(key)}
            } else if seen[thread]==nil {
                // Unknown/preexisting conversations are baselined conservatively.
                revoked.insert(key)
            }
            seen[thread]=(studio,turn)
            if StudioFloor.active(row) {current.insert(key)}
        }
        active=current
        needsBaseline=false
    }
    func bindPolicy(studio:String,revision:Int) {
        lock.lock();defer{lock.unlock()}
        if policies[studio] != revision {
            revoke(studio:studio)
            policies[studio]=revision
        }
    }
    func revoke(studio:String?=nil) {
        lock.lock();defer{lock.unlock()}
        let remembered=Set(seen.map{Self.key(studio:$0.value.studio,thread:$0.key,turn:$0.value.turn)})
        for key in active.union(eligible).union(remembered) where studio==nil || key.hasPrefix(studio!+"/") {
            revoked.insert(key);eligible.remove(key)
        }
    }
    func allowed(_ key:String) -> Bool {
        lock.lock();defer{lock.unlock()}
        return running && active.contains(key) && eligible.contains(key) && !revoked.contains(key) && !blocked.contains(key)
    }
    /// Persist intent and launch the official platform within this lock.
    /// stop() and policy revocation cannot overtake this final handoff.
    func submit<T>(key:String,request:String,revision:Int,studio:String,epoch:String?=nil,body:()->T?) -> T? {
        lock.lock();defer{lock.unlock()}
        guard epoch==nil || epoch==instanceEpoch else {return nil}
        guard key.hasPrefix(studio+"/"),allowed(key),policies[studio]==revision,
              UUID(uuidString:request) != nil,attempts[request]==nil else {return nil}
        attempts[request]=key
        guard let result=body() else {blocked.insert(key);return nil}
        return result
    }
    func fail(_ key:String) {lock.lock();defer{lock.unlock()};blocked.insert(key)}
    func stop() {
        lock.lock();defer{lock.unlock()}
        running=false;revoke();eligible.removeAll()
    }
    func resume() {
        lock.lock();defer{lock.unlock()}
        revoke();eligible.removeAll();instanceEpoch=UUID().uuidString;running=true;needsBaseline=true
    }
}
