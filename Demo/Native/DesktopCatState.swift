import Foundation

struct DesktopCatNotice:Hashable {
    let id:String
    let action:String
    let key:String
}

// Only task identities and public status are used. The companion never
// receives prompts, approval commands, transcripts or authority to approve.
struct DesktopCatInbox {
    private(set) var notices=[DesktopCatNotice]()
    private var initialized=false
    private var pending=Set<String>()
    private var due:Double?
    private var lastSound = -Double.infinity

    static func collect(book:[String:Any],rows:[[String:Any]])->[DesktopCatNotice] {
        var result=[DesktopCatNotice](),identities=Set<String>()
        func add(_ id:String,_ action:String,_ key:String) {
            if identities.insert(id).inserted {result.append(DesktopCatNotice(id:id,action:action,key:key))}
        }
        for row in rows where row["state"] as? String == "waiting" && row["waitingKind"] as? String == "approval" {
            guard let id=row["id"] as? String,let turn=row["turn"] as? String,!id.isEmpty,!turn.isEmpty else {continue}
            let key=id+"/"+turn
            let approvals=(row["approvals"] as? [[String:Any]] ?? []).compactMap{$0["approvalId"] as? String}
            for token in approvals.isEmpty ? [key] : approvals {add("approval:"+token,"waiting",key)}
        }
        // Match the studio's readyDeliveries: one newest unread receipt per
        // conversation, held back while another turn is in progress.
        var busy=Set(rows.filter{["working","waiting"].contains($0["state"] as? String ?? "")}.compactMap { row -> String? in
            let parent=row["parent"] as? String ?? ""
            return parent.isEmpty ? row["id"] as? String : parent
        })
        for parcel in book["parcels"] as? [[String:Any]] ?? [] {
            guard parcel["read"] as? Bool == false,let id=parcel["id"] as? String,
                  let key=parcel["key"] as? String,!key.isEmpty,busy.insert(id).inserted else {continue}
            add("delivery:"+key,"delivery",key)
        }
        return result.sorted { ($0.action == "waiting" ? 0:1,$0.id)<($1.action == "waiting" ? 0:1,$1.id) }
    }
    mutating func update(_ next:[DesktopCatNotice],now:Double,audible:Bool)->Bool {
        let old=Set(notices.map(\.id)),ids=Set(next.map(\.id))
        let added=ids.subtracting(old)
        notices=next
        pending.formIntersection(ids)
        let fresh=initialized && !added.isEmpty
        if fresh && audible {
            pending.formUnion(added)
            if due==nil {due=max(now+0.7,lastSound+8)}
        }
        initialized=true
        if !audible || pending.isEmpty {silence()}
        return fresh
    }
    mutating func silence() {pending=[];due=nil}
    mutating func takeSound(now:Double,audible:Bool)->Bool {
        guard audible else {silence();return false}
        guard let due,now>=due,!pending.isEmpty else {return false}
        silence();lastSound=now
        return true
    }
    var label:String { label(english:false) }
    func label(english:Bool)->String {
        let approvals=notices.filter{$0.action=="waiting"}.count
        let deliveries=notices.count-approvals
        return [(approvals>0 ? (english ? "\(approvals) to approve" : "\(approvals) 待审批"):nil),(deliveries>0 ? (english ? "\(deliveries) ready" : "\(deliveries) 待查收"):nil)].compactMap{$0}.joined(separator:" · ")
    }
}
