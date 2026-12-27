import Foundation

@main struct DesktopCatModelTests {
    static func main() throws {
        var book=StudioBook();book.credits=314
        precondition(book.desktopCats==["orange"])
        let before=try JSONEncoder().encode(book)
        let saved=try JSONDecoder().decode(StudioBook.self,from:before)
        precondition(saved.desktopCats==["orange"] && saved.credits==314)
        precondition((saved.json["leisure"] as! [String:Any])["cat"] as? Bool==false)
        precondition((saved.json["life"] as! [String:Any])["owned"] as? [String]==[])
        var raw=try JSONSerialization.jsonObject(with:before) as! [String:Any]
        raw["leisure"]=["cat":true,"style":"wisteria","deliveryDays":[],"catName":"元宵"] as [String:Any]
        raw["life"]=["owned":["orange","tux","cream","rain"],"roof":["cream"],"work":[],"weather":"clear","music":"","backdrop":"city"] as [String:Any]
        let old=try JSONDecoder().decode(StudioBook.self,from:JSONSerialization.data(withJSONObject:raw))
        precondition(old.desktopCats==["cream","orange","tux"] && old.credits==314)
        precondition((old.json["life"] as! [String:Any])["roof"] as? [String]==["cream"])
        print("PASS starter entitlement works for new/old saves without spending, facilities, story or placement changes; unlocked cats are shared")

        func approval(_ token:String)->[String:Any] {
            ["id":"thread","turn":"turn","state":"waiting","waitingKind":"approval","approvals":[["approvalId":token]]]
        }
        let receipts:[String:Any]=["parcels":[["id":"done","key":"done/new","read":false],["id":"done","key":"done/old","read":false],["id":"read","key":"read/turn","read":true]]]
        let notices=DesktopCatInbox.collect(book:receipts,rows:[approval("one"),approval("one")])
        precondition(notices.count==2 && notices.first?.action=="waiting" && notices.last?.key=="done/new")
        precondition(DesktopCatInbox.collect(book:receipts,rows:[["id":"child","parent":"done","state":"working"]]).isEmpty)
        precondition(DesktopCatInbox.collect(book:receipts,rows:[["id":"done","state":"waiting","waitingKind":"input"]]).isEmpty)
        var inbox=DesktopCatInbox()
        precondition(!inbox.update(notices,now:0,audible:true) && !inbox.takeSound(now:5,audible:true))
        precondition(!inbox.update(notices.reversed(),now:10,audible:true))
        let second=DesktopCatInbox.collect(book:receipts,rows:[approval("two")])
        precondition(inbox.update(second,now:11,audible:true))
        precondition(!inbox.takeSound(now:11.5,audible:true) && inbox.takeSound(now:12,audible:true))
        precondition(!inbox.takeSound(now:14,audible:true))
        let third=DesktopCatInbox.collect(book:receipts,rows:[approval("three")])
        precondition(inbox.update(third,now:13,audible:true))
        precondition(!inbox.takeSound(now:14,audible:true) && inbox.takeSound(now:20,audible:true))
        precondition(inbox.update(second,now:21,audible:false))
        precondition(!inbox.takeSound(now:30,audible:true))
        precondition(inbox.update(third,now:31,audible:true))
        _=inbox.update([],now:31.2,audible:true)
        precondition(!inbox.takeSound(now:33,audible:true))
        precondition(inbox.update(notices,now:40,audible:true))
        precondition(!inbox.takeSound(now:42,audible:false) && !inbox.takeSound(now:45,audible:true))
        precondition(inbox.label=="1 待审批 · 1 待查收")
        print("PASS startup baseline, duplicate polls, same-turn new approvals, aggregation, cooldown, resolved alerts and hidden/muted suppression")
    }
}
