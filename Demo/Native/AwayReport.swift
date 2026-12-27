import Foundation

// Only turn identities and status metadata survive a poll. Never retain rows,
// which may include private activity text or a discussion transcript.
struct AwayReport {
    private struct Event {
        let id:String, key:String, state:String, source:String, studio:String
        let parent:String, kind:String, at:Double

        init?(_ row:[String:Any]) {
            guard let id=row["id"] as? String, !id.isEmpty,
                  let turn=row["turn"] as? String, !turn.isEmpty,
                  let parent=row["parent"] as? String, let state=row["state"] as? String,
                  let at=(row["at"] as? NSNumber)?.doubleValue, at.isFinite else { return nil }
            self.id=id
            self.key=id+"/"+turn
            self.state=state
            self.parent=parent
            self.at=at
            source=row["source"] as? String ?? "codex"
            studio=row["studio"] as? String ?? ""
            kind=row["waitingKind"] as? String ?? ""
        }

        var failed:Bool { parent.isEmpty && (state=="failed" || state=="aborted") }
        var errorJSON:[String:Any] {
            ["id":id,"key":key,"at":at,"studio":studio,"source":source,"state":state]
        }
    }

    private struct Report {
        let id=UUID().uuidString
        let since:Double, until:Double
        var waits:[Event], errors:[Event], deliveries:[String]
        var isEmpty:Bool { waits.isEmpty && errors.isEmpty && deliveries.isEmpty }
    }

    private var start:Double?
    private var previous=[String:Event]()
    private var previousReceipts=Set<String>()
    private var failures=[String:Event]()
    private var report:Report?

    var json:[String:Any]? {
        guard let r=report else {return nil}
        let waits:[[String:Any]]=r.waits.map { ["key":$0.key,"at":$0.at] }
        return ["id":r.id,"since":r.since,"until":r.until,"waits":waits,
                "deliveries":r.deliveries,"errors":r.errors.map(\.errorJSON)]
    }

    mutating func dismiss(_ id:String) {
        if report?.id==id { report=nil }
    }

    mutating func update(rows:[[String:Any]], parcels:[Parcel], online:[String], since:Double?, now:Double) {
        let connected=Set(online)
        var current=[String:Event]()
        for row in rows {
            guard let e=Event(row), connected.contains(e.source) else {continue}
            if let other=current[e.id], other.at>=e.at {continue}
            current[e.id]=e
        }
        var ready=[Parcel]()
        var latestDelivery=[String:Double]()
        if report != nil || (start != nil && since==nil) {
            // Match readyDeliveries in floor.js. Assistants hold their lead's
            // earlier receipt back while a follow-up is still running.
            var taken=Set<String>()
            for e in current.values where e.state=="working" || e.state=="waiting" {
                taken.insert(e.parent.isEmpty ? e.id : e.parent)
            }
            for parcel in parcels {
                if !parcel.read && taken.insert(parcel.id).inserted { ready.append(parcel) }
                if parcel.at > (latestDelivery[parcel.id] ?? -.infinity) { latestDelivery[parcel.id]=parcel.at }
            }
        }

        // A short trip back to the original app should keep other outstanding
        // items, but never retarget one to a later request, receipt or turn.
        if report != nil {
            let keys=Set(ready.map(\.key))
            report?.deliveries.removeAll { !keys.contains($0) }
            report?.waits.removeAll {
                guard let e=current[$0.id] else {return true}
                return e.state != "waiting" || e.key != $0.key || e.at != $0.at || e.kind != $0.kind
            }
            report?.errors.removeAll {
                if !connected.contains($0.source) || (latestDelivery[$0.id] ?? -.infinity)>$0.at {return true}
                guard let e=current[$0.id] else {return false}
                return !e.failed || e.key != $0.key || e.state != $0.state
            }
            if report?.isEmpty==true { report=nil }
        }

        if let since, start != since {
            start=since
            failures.removeAll()
        }
        if let start {
            // An unchanged wait can receive unrelated activity timestamps.
            // Only an observed resolution or a new kind of request opens it again.
            for e in current.values {
                if let old=previous[e.id], old.state=="waiting",
                   e.state != "waiting" || old.key != e.key || old.kind != e.kind {
                    previous.removeValue(forKey:e.id)
                }
                // Some sources age terminal rows out of the rolling snapshot.
                // Keep confirmed failures until contradicted by a newer state.
                if e.failed, e.at>=start, e.at<=now,
                   !(previous[e.id]?.key==e.key && previous[e.id]?.failed==true) {
                    failures[e.id]=e
                } else {
                    failures.removeValue(forKey:e.id)
                }
            }
            guard since==nil else {return}
            if now-start>=60, start.isFinite, now.isFinite {
                let waits=current.values.filter {
                    $0.state=="waiting" && $0.at>=start && $0.at<=now && previous[$0.id]?.state != "waiting"
                }.sorted { ($0.at,$0.key)<($1.at,$1.key) }
                let errors=failures.values.filter {
                    connected.contains($0.source) && (latestDelivery[$0.id] ?? -.infinity)<=$0.at
                }.sorted { ($0.at,$0.key)>($1.at,$1.key) }
                let deliveries=ready.filter {
                    $0.at>=start && $0.at<=now && !previousReceipts.contains($0.key)
                }.map(\.key)
                let next=Report(since:start,until:now,waits:waits,errors:errors,deliveries:deliveries)
                report=next.isEmpty ? nil : next
            }
            self.start=nil
            failures.removeAll()
        }
        previous=current.filter { $0.value.state=="waiting" || $0.value.failed }
        previousReceipts=Set(parcels.lazy.filter { !$0.read }.map(\.key))
    }
}
