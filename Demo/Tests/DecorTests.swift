import Foundation

@main struct DecorTests {
    private static let prices=["garden":[10,20,40], "cat":[10,20,30], "cafe":[10,20,30],
                               "games":[10,20,30], "spa":[10,20,30]]
    private static func decor(_ book:StudioBook)->[String:Any] { book.json["decor"] as! [String:Any] }
    private static func levels(_ book:StudioBook)->[String:Int] { decor(book)["levels"] as! [String:Int] }
    private static func auto(_ book:StudioBook)->Bool { decor(book)["auto"] as! Bool }
    private static func snapshot(_ book:StudioBook)->Data {
        try! JSONSerialization.data(withJSONObject:book.json,options:[.sortedKeys])
    }
    private static func quote(_ room:String,_ level:Int=1,_ price:Int=10)->String {
        #"{"room":"\#(room)","level":\#(level),"price":\#(price)}"#
    }

    static func main() throws {
        let url=FileManager.default.temporaryDirectory.appendingPathComponent("studio-decor-"+UUID().uuidString)
        defer { try? FileManager.default.removeItem(at:url) }
        var shop=try StudioBook.load(url)
        shop.credits=200
        for item in ["scope","grill"] {
            precondition(shop.updateLeisure(item) == .storyLocked && shop.credits==200)
        }
        for ch in 1...4 {
            precondition(shop.storyAction(#"{"op":"begin","chapter":\#(ch)}"#,at:1) == .updated)
            precondition(shop.storyAction(#"{"op":"advance","chapter":\#(ch),"step":0}"#,at:1) == .updated)
            let choice=ch==1 ? "cat" : ch==2 ? "cozy" : ch==3 ? "share" : "star"
            precondition(shop.storyAction(#"{"op":"advance","chapter":\#(ch),"step":1,"choice":"\#(choice)"}"#,at:1) == .updated)
            precondition(shop.storyAction(#"{"op":"advance","chapter":\#(ch),"step":2}"#,at:1) == .updated)
            precondition(shop.storyAction(#"{"op":"advance","chapter":\#(ch),"step":3}"#,at:1) == .updated)
            precondition(shop.storyAction(#"{"op":"complete","chapter":\#(ch),"step":4}"#,at:1) == .updated)
        }
        shop.credits=200
        try shop.save(url)
        shop=try StudioBook.load(url)
        for item in ["scope","grill"] {
            precondition(shop.updateLeisure(item) == .alreadyOwned && shop.credits==200)
            precondition((shop.json["leisure"] as! [String:Any])[item] as? Bool==true)
        }
        print("PASS rooftop story-exclusive lock, story grant, duplicate prevention and restart")
        var b=StudioBook()
        precondition(decor(b)["prices"] as? [String:[Int]]==prices)
        precondition(levels(b)==prices.mapValues { _ in 0 } && auto(b))
        b.credits=9
        precondition(b.upgradeFloor(quote("garden")) == .insufficientCredits(10))
        precondition(b.credits==9 && levels(b)["garden"]==0)
        b.credits=100
        let start=snapshot(b)
        for room in ["cat","cafe","games","spa"] {
            precondition(b.upgradeFloor(quote(room)) == .locked)
        }
        for payload in ["", "garden", "null", "[]", "{}", quote("roof"), quote("chat"), quote("CAT"),
                        quote("garden",0), quote("garden",-1), quote("garden",4), quote("garden",Int.max),
                        quote("garden",1,-10), quote("garden",1,0), quote("garden",1,20),
                        #"{"room":"garden","level":true,"price":10}"#,
                        #"{"room":"garden","level":1,"price":"10"}"#,
                        #"{"room":"garden","level":1.5,"price":10}"#,
                        #"{"room":"garden","level":1,"price":10,}"#,
                        #"{"room":"garden","level":1,"level":2,"price":10}"#,
                        #"{"room":"garden","level":1,"price":10,"credits":100}"#,
                        #"{"room":"garden","level":1}"#, String(repeating:" ",count:300)+quote("garden")] {
            precondition(b.upgradeFloor(payload) == .invalid, payload)
        }
        precondition(b.upgradeFloor(quote("garden",2,20)) == .stale)
        precondition(b.setAutoBreak("true") == .invalid && b.setAutoBreak("yes") == .unchanged)
        precondition(snapshot(b)==start)
        print("PASS native floor prices, locks, malformed and out-of-order quotes, insufficient funds")

        // The deck is always available. Decorating it cannot grant a koi pond,
        // garden annex, or pet. Replaying a stale quote cannot charge twice.
        precondition(b.upgradeFloor(quote("garden")) == .upgraded && b.credits==90)
        precondition(b.setAutoBreak("no") == .updated && b.setAutoBreak("no") == .unchanged)
        try b.save(url)
        b=try StudioBook.load(url)
        precondition(!auto(b) && levels(b)["garden"]==1 && b.credits==90)
        precondition(b.upgradeFloor(quote("garden")) == .stale && b.credits==90)
        precondition(b.upgradeFloor(quote("garden",2,20)) == .upgraded)
        precondition(b.upgradeFloor(quote("garden",3,30)) == .invalid)
        precondition(b.upgradeFloor(quote("garden",3,40)) == .upgraded && b.credits==30)
        precondition((b.json["leisure"] as! [String:Any])["garden"] as? Bool==false)
        precondition(b.socialJSON()["rooms"] as? [String]==[])
        precondition(b.upgradeFloor(quote("cat")) == .locked)
        precondition(b.updateLeisure("cat") == .storyLocked)
        precondition(b.storyAction(#"{"op":"begin","chapter":1}"#,at:1) == .updated)
        precondition(b.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:1) == .updated)
        precondition(b.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":"cafe"}"#,at:1) == .updated)
        b.credits=60
        precondition(b.updateLeisure("cat") == .updated && b.credits==0)
        precondition(b.upgradeFloor(quote("cat")) == .insufficientCredits(10))
        precondition(b.setAutoBreak("yes") == .updated)
        try b.save(url)
        b=try StudioBook.load(url)
        precondition(auto(b) && levels(b)["garden"]==3 && levels(b)["cat"]==0 && b.credits==0)
        print("PASS roof independent of pet, pond and annex, replay protection and automatic break preference")

        // Existing books have no decor field. Preserve all previous progress
        // and confirm each room can be improved without buying it again.
        let legacy=#"""
        {"credits":310,"lamp":true,"lamps":["a"],"themes":{"a":1},"desks":{"a":8},
         "recent":["a"],"observed":[],"badges":{"artist":2},"looks":{"artist":1},
         "parcels":[{"id":"artist","turn":"t1","studio":"a","at":100,"assistants":0,"read":true}],
         "leisure":{"cat":true,"catName":"白糖","catBoughtAt":10,"gardenBoughtAt":20,"style":"sakura",
                    "catDeliveryDays":[20260101,20260102],"deliveryDays":[20260102]},
         "social":{"rooms":["spa","roof","games","cafe"],"bonds":[{"a":"cast:cindy:1","b":"employee:artist",
                   "activities":[{"day":20260101,"kind":"cafe"}]}]}}
        """#
        try Data(legacy.utf8).write(to:url)
        b=try StudioBook.load(url)
        precondition(levels(b)==prices.mapValues { _ in 0 } && auto(b))
        var original=b.json
        let oldItems=original["leisure"] as! [String:Any]
        precondition(oldItems["days"] as? Int==1 && oldItems["catDays"] as? Int==2 && oldItems["catName"] as? String=="白糖")
        for room in prices.keys.sorted() {
            for (offset,cost) in prices[room]!.enumerated() {
                let payload=quote(room,offset+1,cost), before=b.credits
                precondition(b.upgradeFloor(payload) == .upgraded)
                precondition(b.credits==before-cost && levels(b)[room]==offset+1)
                try b.save(url)
                b=try StudioBook.load(url)
                precondition(b.upgradeFloor(payload) == .stale && b.credits==before-cost)
            }
        }
        precondition(b.credits==0 && levels(b)==prices.mapValues { _ in 3 })
        original["credits"]=0
        original["decor"]=decor(b)
        let expected=try JSONSerialization.data(withJSONObject:original,options:[.sortedKeys])
        precondition(snapshot(b)==expected)
        print("PASS legacy save, all fifteen floor upgrades, restart and preservation of previous purchases and employees")

        // Only the malformed or inaccessible entries should be ignored.
        let damaged=#"""
        {"credits":20,"lamp":false,"observed":[],"parcels":[],"social":{"rooms":["spa","games"],"bonds":[]},
         "decor":{"levels":{"garden":2,"cat":2,"cafe":1,"games":4,"spa":"oops","bad":3},
                  "auto":false,"prices":{"garden":[0,0,0]}}}
        """#
        try Data(damaged.utf8).write(to:url)
        b=try StudioBook.load(url)
        precondition(levels(b)==["garden":2,"cat":0,"cafe":0,"games":0,"spa":0] && !auto(b))
        precondition(b.upgradeFloor(quote("garden",3,0)) == .invalid)
        precondition(b.upgradeFloor(quote("garden",3,40)) == .insufficientCredits(40))
        precondition(b.upgradeFloor(quote("games")) == .upgraded && b.credits==10)
        precondition(b.upgradeFloor(quote("spa")) == .upgraded && b.credits==0)
        print("PASS partial save recovery and authoritative native pricing")
        let layout:(StudioBook)->[String:[String:Int]]={ decor($0)["layout"] as! [String:[String:Int]] }
        func move(_ item:Int,_ from:Int,_ to:Int,_ price:Int=0,_ occupant:Int=0,_ room:String="garden")->String {
            #"{"room":"\#(room)","item":\#(item),"from":\#(from),"to":\#(to),"occupant":\#(occupant),"price":\#(price)}"#
        }
        precondition(layout(b)["garden"]==["1":1,"2":1] && layout(b)["cat"]==[:])
        precondition(b.furnish(move(2,-1,1,20)) == .stale)
        precondition(b.furnish(move(2,1,0)) == .upgraded)
        try b.save(url)
        b=try StudioBook.load(url)
        precondition(layout(b)["garden"]==["1":1,"2":0] && !auto(b))
        precondition(b.furnish(move(2,0,1)) == .upgraded && b.credits==0)
        precondition(b.furnish(move(4,-1,1,10)) == .storyLocked)
        precondition(b.furnish(move(5,-1,1,20)) == .insufficientCredits(20))
        precondition(b.furnish(move(4,-1,1,10,0,"cat")) == .locked)
        var play=StudioBook()
        play.credits=200
        let invalid=snapshot(play)
        for test in [move(0,-1,1,10),move(14,-1,1,10),move(4,-1,11,10),move(4,-1,0,10),
                     move(3,-1,2,40),move(4,-1,2,-10),move(4,-1,2,0),move(4,-2,1,0),
                     move(4,-1,2,10,0,"roof"),move(12,-1,1,40,0,"cafe"),"{}",move(4,-1,1,10)+","] {
            precondition(play.furnish(test) == .invalid,test)
        }
        precondition(snapshot(play)==invalid)
        let newTree=move(10,-1,5,120)
        precondition(play.furnish(newTree) == .upgraded && play.credits==80)
        precondition(play.furnish(newTree) == .stale && play.credits==80)
        precondition(play.furnish(move(3,-1,1,40)) == .upgraded && play.credits==40 && levels(play)["garden"]==0)
        precondition(play.furnish(move(5,-1,5,20)) == .stale && play.credits==40)
        precondition(play.furnish(move(5,-1,5,20,10)) == .upgraded && play.credits==20)
        precondition(layout(play)["garden"]==["3":1,"5":5,"10":0])
        precondition(play.furnish(move(10,0,8)) == .upgraded)
        precondition(play.furnish(move(5,5,8,0,10)) == .upgraded)
        precondition(play.furnish(move(5,5,8,0,10)) == .stale)
        precondition(play.furnish(move(5,8,0)) == .upgraded && play.credits==20)
        try play.save(url)
        play=try StudioBook.load(url)
        precondition(play.credits==20 && layout(play)["garden"]==["3":1,"5":0,"10":5])
        print("PASS independent fixtures, paid placements, swaps, storage, stale quotes, legacy conversion and restart")
        try Data(legacy.utf8).write(to:url)
        var all=try StudioBook.load(url)
        all.credits=200
        for ch in 1...4 {
            precondition(all.storyAction(#"{"op":"begin","chapter":\#(ch)}"#,at:1) == .updated)
            precondition(all.storyAction(#"{"op":"advance","chapter":\#(ch),"step":0}"#,at:1) == .updated)
            let choice=ch==1 ? "cat" : ch==2 ? "cozy" : ch==3 ? "share" : "star"
            precondition(all.storyAction(#"{"op":"advance","chapter":\#(ch),"step":1,"choice":"\#(choice)"}"#,at:1) == .updated)
            precondition(all.storyAction(#"{"op":"advance","chapter":\#(ch),"step":2}"#,at:1) == .updated)
            precondition(all.storyAction(#"{"op":"advance","chapter":\#(ch),"step":3}"#,at:1) == .updated)
            precondition(all.storyAction(#"{"op":"complete","chapter":\#(ch),"step":4}"#,at:1) == .updated)
        }
        all.credits=3300
        let catalog=decor(all)["catalog"] as! [String:[Int]]
        for room in prices.keys {
            let costs=catalog[room]!
            precondition(costs.count==(room=="garden" ? 13 : 11))
            for id in (1...costs.count).reversed() {
                if (room=="garden" && (id==4 || id==6)) || (room=="cat" && id==4) { continue }
                let slot=max(1,id-3)
                let occ=id>3 && room=="garden" && slot==2 ? 6 : 0
                precondition(all.furnish(move(id,-1,slot,costs[id-1],occ,room)) == .upgraded)
            }
        }
        precondition(all.credits==0 && layout(all).values.reduce(0) { $0+$1.count }==57)
        try all.save(url)
        let restored=try StudioBook.load(url)
        precondition(snapshot(restored)==snapshot(all))
        print("PASS 57 decorations on five floors (54 bought + 3 story-granted)")
        // Furniture pads are independent of the decorative slots. Permuting the
        // empty pads must never grant a paid facility, even after a restart.
        func deck(_ b:StudioBook)->[String] { decor(b)["deck"] as! [String] }
        func arrange(_ item:String,_ before:[String],_ to:Int,_ cost:Int=0)->String {
            let q:[String:Any]=["item":item,"before":before,"to":to,"price":cost]
            return String(decoding:try! JSONSerialization.data(withJSONObject:q),as:UTF8.self)
        }
        let initial=["bench","scope","grill"]
        precondition(deck(restored)==initial && deck(shop)==initial)
        var roof=StudioBook()
        let freeMove=arrange("bench",initial,2)
        precondition(roof.arrangeDeck(freeMove) == .upgraded && deck(roof)==["scope","bench","grill"])
        precondition(roof.arrangeDeck(freeMove) == .stale)
        let positions=deck(roof)
        let unbuilt=roof.json["leisure"] as! [String:Any]
        precondition(unbuilt["scope"] as? Bool==false && unbuilt["grill"] as? Bool==false)
        let buy=arrange("grill",positions,2,80)
        precondition(roof.arrangeDeck(buy) == .storyLocked)
        roof.credits=200
        let noChange=snapshot(roof)
        for request in [arrange("pond",positions,2),arrange("scope",positions,0,80),
                        arrange("grill",positions,4,80),arrange("grill",positions,2,0),
                        arrange("grill",positions,2,-1),arrange("scope",positions,2,40),
                        "{}",String(repeating:" ",count:256)+buy] {
            precondition(roof.arrangeDeck(request) == .invalid)
        }
        precondition(snapshot(roof)==noChange)
        for ch in 1...4 {
            precondition(roof.storyAction(#"{"op":"begin","chapter":\#(ch)}"#,at:1) == .updated)
            precondition(roof.storyAction(#"{"op":"advance","chapter":\#(ch),"step":0}"#,at:1) == .updated)
            let choice=ch==1 ? "cat" : ch==2 ? "cozy" : ch==3 ? "share" : "star"
            precondition(roof.storyAction(#"{"op":"advance","chapter":\#(ch),"step":1,"choice":"\#(choice)"}"#,at:1) == .updated)
            precondition(roof.storyAction(#"{"op":"advance","chapter":\#(ch),"step":2}"#,at:1) == .updated)
            precondition(roof.storyAction(#"{"op":"advance","chapter":\#(ch),"step":3}"#,at:1) == .updated)
            precondition(roof.storyAction(#"{"op":"complete","chapter":\#(ch),"step":4}"#,at:1) == .updated)
        }
        roof.credits=0
        precondition(roof.arrangeDeck(arrange("grill",deck(roof),2)) == .upgraded)
        let originalLeisure=try JSONSerialization.data(withJSONObject:roof.json["leisure"]!,options:.sortedKeys)
        var seen=Set<[String]>()
        for (item,dest) in [("scope",2),("bench",2),("bench",1),("scope",2),("scope",1),("bench",3)] {
            let before=deck(roof)
            seen.insert(before)
            precondition(roof.arrangeDeck(arrange(item,before,dest)) == .upgraded)
            try roof.save(url)
            roof=try StudioBook.load(url)
            precondition(roof.credits==0 && deck(roof)[dest-1]==item)
            let current=try JSONSerialization.data(withJSONObject:roof.json["leisure"]!,options:.sortedKeys)
            precondition(current==originalLeisure)
        }
        precondition(seen.count==6)
        var damagedDeck=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as! [String:Any]
        var contents=damagedDeck["decor"] as! [String:Any]
        contents["deck"]=["grill","grill","bench"]
        damagedDeck["decor"]=contents
        try JSONSerialization.data(withJSONObject:damagedDeck).write(to:url)
        roof=try StudioBook.load(url)
        precondition(deck(roof)==initial && roof.updateLeisure("scope") == .alreadyOwned && roof.updateLeisure("grill") == .alreadyOwned)
        print("PASS all roof permutations, single charge, empty pads, stale request, damaged layout and restart")

        func interiors(_ b:StudioBook)->[String:[String]] { decor(b)["interiors"] as! [String:[String]] }
        func move(_ room:String,_ item:String,_ before:[String],_ to:Int)->String {
            let q:[String:Any]=["room":room,"item":item,"before":before,"to":to]
            return String(decoding:try! JSONSerialization.data(withJSONObject:q),as:UTF8.self)
        }
        try Data(legacy.utf8).write(to:url)
        var rooms=try StudioBook.load(url), locked=StudioBook()
        let defaults=interiors(rooms)
        precondition(defaults.count==4 && interiors(locked)==defaults)
        for (room,items) in defaults {
            let item=["cat":"rug","cafe":"brew","games":"screen","spa":"tea"][room]!
            let q=move(room,item,items,3)
            precondition(locked.arrangeRoom(q) == .locked)
            precondition(rooms.arrangeRoom(move(room,item,items,4)) == .invalid)
            precondition(rooms.arrangeRoom(move(room,"scope",items,2)) == .invalid)
            precondition(rooms.arrangeRoom(q) == .upgraded && rooms.arrangeRoom(q) == .stale)
            precondition(rooms.credits==310 && levels(rooms)[room]==0 && interiors(rooms)[room]?[2]==item)
        }
        let before=interiors(rooms)
        let tree=move("cat","tree",before["cat"]!,1)
        precondition(rooms.arrangeRoom(tree) == .stale)
        precondition(rooms.furnish(#"{"room":"cat","item":2,"from":-1,"to":1,"occupant":0,"price":20}"#) == .upgraded)
        precondition(rooms.arrangeRoom(tree) == .upgraded && rooms.credits==290)
        try rooms.save(url)
        let saved=try StudioBook.load(url)
        precondition(interiors(saved)==interiors(rooms) && saved.credits==290)
        var raw=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as! [String:Any]
        var savedDecor=raw["decor"] as! [String:Any]
        var order=savedDecor["interiors"] as! [String:Any]
        order["cafe"]=["table","table","brew"]
        order["games"]=123
        savedDecor["interiors"]=order
        raw["decor"]=savedDecor
        try JSONSerialization.data(withJSONObject:raw).write(to:url)
        let repaired=try StudioBook.load(url)
        for room in defaults.keys {
            precondition(interiors(repaired)[room]==(["games","cafe"].contains(room) ? defaults : interiors(saved))[room])
        }
        print("PASS independent room orders, fixture ownership, free swaps, stale edits, repair and restart")

        try Data(legacy.utf8).write(to:url)
        var canvas=try StudioBook.load(url)
        let drag=#"{"room":"cat","order":["sofa","rug","tree"],"inventory":{},"before":{},"after":{"rug":[329,286],"tree":[155,170]}}"#
        precondition(locked.placeFreely(drag) == .locked)
        precondition(canvas.placeFreely(drag.replacingOccurrences(of:"329",with:"-900")) == .invalid)
        precondition(canvas.placeFreely(drag.replacingOccurrences(of:"rug\":[329",with:"scope\":[329")) == .invalid)
        precondition(canvas.placeFreely(drag.replacingOccurrences(of:"155,170",with:"329,286")) == .invalid)
        let yard=#"{"room":"garden","order":["bench","scope","grill"],"inventory":{},"before":{},"after":{"grill":[109,180]}}"#
        precondition(canvas.placeFreely(yard) == .locked)
        precondition(canvas.placeFreely(drag) == .upgraded)
        precondition(canvas.placeFreely(drag) == .stale)
        precondition(canvas.placeFreely(yard.replacingOccurrences(of:"\"grill\":[",with:"\"bench\":[")) == .upgraded)
        precondition(canvas.credits==310 && levels(canvas)["cat"]==0)
        try canvas.save(url)
        canvas=try StudioBook.load(url)
        let coordinates=decor(canvas)["positions"] as! [String:[String:[Int]]]
        precondition(coordinates["garden"]?["bench"]==[109,180] && coordinates["cat"]?["tree"]==[155,170])
        precondition(canvas.credits==310 && canvas.placeFreely(drag) == .stale)
        precondition(canvas.placeFreely(#"{"room":"spa","order":["bath","tea","soak"],"inventory":{},"before":{},"after":{"p4":[35,202]}}"#) == .locked)
        print("PASS free coordinates, ownership, stale saves, floor isolation and persistence")

        typealias Points=[String:[Int]]
        func pointMap(_ book:StudioBook,_ room:String)->Points {
            (decor(book)["positions"] as! [String:Points])[room] ?? [:]
        }
        func place(_ book:StudioBook,_ room:String,_ points:Points)->String {
            let request:[String:Any]=["room":room,"order":interiors(book)[room]!,
                "inventory":layout(book)[room]!,"before":pointMap(book,room),"after":points]
            return String(decoding:try! JSONSerialization.data(withJSONObject:request),as:UTF8.self)
        }
        let old=pointMap(canvas,"cat")
        let rotated=old.merging(["rug":[329,286,3]]) { _,new in new }
        let turn=place(canvas,"cat",rotated)
        precondition(canvas.placeFreely(turn) == .upgraded && canvas.placeFreely(turn) == .stale)
        precondition(canvas.placeFreely(place(canvas,"games",["arcade":[125,212,2]])) == .locked)
        precondition(canvas.placeFreely(place(canvas,"spa",["p11":[700,205,1]])) == .locked)
        try canvas.save(url)
        canvas=try StudioBook.load(url)
        precondition(pointMap(canvas,"cat")==rotated && pointMap(canvas,"garden")==coordinates["garden"])
        precondition(canvas.credits==310)
        let sites=[[32,253],[718,253],[249,108],[501,108],[247,261],[503,261],[31,98],[719,98]]
        var furnished=restored
        for (room,fixtures) in defaults {
            for direction in 0...3 {
                var points=Points()
                for (i,id) in fixtures.enumerated() {points[id]=[125+i*250,212,direction]}
                for (i,site) in sites.enumerated() {points["p"+String(i+4)]=site+[direction]}
                let request=place(furnished,room,points)
                precondition(furnished.placeFreely(request) == .upgraded)
                precondition(furnished.placeFreely(request) == .stale)
                precondition(pointMap(furnished,room)==points)
            }
            let fixture=fixtures[0],prior=snapshot(furnished)
            for invalid in [[fixture:[125,212,-1]],[fixture:[125,212,4]],[fixture:[125,212,0,1]],
                            [fixture:[249,108,1]],["p6":[501,108,1]],["p10":[31,99,2]],
                            ["p10":[31,98,4]],["p12":[35,210,1]],["p7":[745,240,0]],
                            ["p4":[150,212,0],fixture:[150,212,3]]] {
                precondition(furnished.placeFreely(place(furnished,room,invalid)) == .invalid)
            }
            precondition(snapshot(furnished)==prior)
        }
        try furnished.save(url)
        let reopened=try StudioBook.load(url)
        precondition(snapshot(reopened)==snapshot(furnished) && reopened.credits==restored.credits)
        print("PASS four indoor orientations, legacy pairs, all 44 furnishings, wall shelf anchors, ownership and restart")
    }
}
