import Foundation

@main struct LifeTests {
    typealias Object = [String:Any]
    typealias Positions = [String:[Int]]

    private static func life(_ book:StudioBook)->Object {book.json["life"] as! Object}
    private static func array(_ book:StudioBook,_ field:String)->[String] {life(book)[field] as! [String]}
    private static func snapshot(_ book:StudioBook)->Data {
        try! JSONSerialization.data(withJSONObject:book.json,options:[.sortedKeys])
    }
    private static func change(_ op:String,_ id:String,_ price:Int?=nil)->String {
        var fields:Object=["op":op,"id":id]
        fields["price"]=price
        return String(decoding:try! JSONSerialization.data(withJSONObject:fields),as:UTF8.self)
    }
    private static func positions(_ book:StudioBook)->Positions {
        let decor=book.json["decor"] as! Object
        return (decor["positions"] as! [String:Positions])["garden"] ?? [:]
    }
    private static func yard(_ book:StudioBook,_ points:Positions)->String {
        let decor=book.json["decor"] as! Object
        let fields:Object=["room":"garden","inventory":(decor["layout"] as! [String:[String:Int]])["garden"]!,
                           "order":decor["deck"]!,"before":positions(book),"after":points]
        return String(decoding:try! JSONSerialization.data(withJSONObject:fields),as:UTF8.self)
    }
    static func main() throws {
        let url=FileManager.default.temporaryDirectory.appendingPathComponent("studio-life-"+UUID().uuidString)
        defer {try? FileManager.default.removeItem(at:url)}
        var old=StudioBook()
        old.credits=123
        precondition(old.storyAction(#"{"op":"begin","chapter":1}"#,at:1) == .updated)
        precondition(old.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:1) == .updated)
        precondition(old.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":"cafe"}"#,at:1) == .updated)
        precondition(old.updateLeisure("cat") == .updated && old.renameCat("元宵") == .updated)
        try old.save(url)
        let migrated=try StudioBook.load(url)
        precondition(migrated.credits==63 && array(migrated,"owned")==["orange"] && array(migrated,"roof")==["orange"])
        precondition((migrated.json["leisure"] as! Object)["catName"] as? String=="元宵")
        print("PASS existing pet, name, credit balance and default rooftop placement on old saves")

        var book=StudioBook()
        var prices=["tux":40,"cream":60,"smoke":80,"calico":110,"snowball":140,"tabby":180,"lihua":200,"maine":220,"cindy":240,
                    "rain":30,"snow":60,"lofi":30,"piano":50,"drift":80,"cafe":100,"neon":120,
                    "rainy":100,"harbor":120,"arcade":140,"onsen":160,"dawn":180]
        for item in StudioBook.backdrops.dropFirst() {
            precondition(item.price>0 && prices[item.id]==nil)
            prices[item.id]=item.price
        }
        precondition(prices["sea"]==60 && prices["mountain"]==90 && prices["orbit"]==150)
        precondition(life(book)["prices"] as? [String:Int]==prices)
        precondition(array(book,"owned").isEmpty && array(book,"roof").isEmpty && array(book,"work").isEmpty)
        precondition(book.weather=="clear" && life(book)["backdrop"] as? String=="city" && life(book)["music"] as? String=="")
        book.credits=29
        let clean=snapshot(book)
        for invalid in ["","null",change("buy","orange",30),change("buy","clear",0),change("buy","rain"),
                        change("buy","rain",1),change("buy","unknown",30),change("roof","sea"),
                        change("weather","piano"),change("phase","night"),change("backdrop","sea",0),
                        #"{"op":"buy","id":"rain","price":30,"price":0}"#,
                        #"{"op":"buy","id":"rain","price":30,}"#,
                        #"{"op":"buy","id":"rain","price":true}"#] {
            precondition(book.lifeChange(invalid) == .invalid,invalid)
        }
        precondition(book.lifeChange(change("buy","snowball",140)) == .catRequired)
        precondition(book.lifeChange(change("buy","rain",30)) == .insufficientCredits(30))
        for (op,id) in [("roof","orange"),("work","cream"),("weather","rain"),("backdrop","sea"),("music","piano")] {
            precondition(book.lifeChange(change(op,id)) == .locked)
        }
        precondition(snapshot(book)==clean)
        print("PASS authoritative prices, strict requests, locks, insufficient credits and unchanged state")

        book.credits=prices.values.reduce(60,+)
        for id in ["snow","piano","orbit"] {
            precondition(book.lifeChange(change("buy",id,prices[id])) == .updated)
        }
        precondition(book.weather=="clear" && array(book,"roof").isEmpty)
        precondition(book.storyAction(#"{"op":"begin","chapter":1}"#,at:1) == .updated)
        precondition(book.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:1) == .updated)
        precondition(book.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":"cafe"}"#,at:1) == .updated)
        precondition(book.updateLeisure("cat") == .updated && array(book,"roof")==["orange"])
        precondition(book.lifeChange(change("roof","snowball")) == .locked)
        // Album 2 tracks stay strictly locked until all 5 Album 1 tracks are owned.
        let album2Tracks=["rainy","harbor","arcade","onsen","dawn"]
        for id in album2Tracks {
            precondition(book.lifeChange(change("buy",id,prices[id])) == .locked, "Album 2 track bought early: \(id)")
        }
        let orderedKeys=prices.keys.filter { !album2Tracks.contains($0) }.sorted() + album2Tracks
        for id in orderedKeys {
            let price=prices[id]!
            let quote=change("buy",id,price)
            if !array(book,"owned").contains(id) {
                let before=book.credits
                precondition(book.lifeChange(quote) == .updated && book.credits==before-price, "Buy failed: \(id)")
            }
            precondition(book.lifeChange(quote) == .unchanged)
        }
        precondition(book.credits==0 && Set(array(book,"owned"))==Set(prices.keys).union(["orange"]))
        let albums=life(book)["albums"] as! [Object]
        precondition(albums.count==2 && albums[0]["id"] as? String=="album1" && albums[0]["complete"] as? Bool==true && albums[0]["owned"] as? Int==5 && albums[0]["total"] as? Int==5)
        precondition(albums[1]["id"] as? String=="album2" && albums[1]["unlocked"] as? Bool==true && albums[1]["complete"] as? Bool==true && albums[1]["owned"] as? Int==5 && albums[1]["total"] as? Int==5 && albums[1]["comingSoon"] as? Bool==false)
        for (op,ids) in [("weather",["rain","clear","snow"]),("backdrop",StudioBook.backdrops.dropFirst().map(\.id)+["city","sea"]),
                         ("music",["piano","","drift","lofi","cafe","neon","rainy","harbor","arcade","onsen","dawn"])] {
            for id in ids {
                precondition(book.lifeChange(change(op,id)) == .updated)
                precondition(life(book)[op] as? String==id && book.lifeChange(change(op,id)) == .unchanged)
            }
        }
        precondition(book.weather=="snow")
        print("PASS all permanent unlocks, independent snow and snowball, switching and free defaults")

        for id in ["tux","cream"] {precondition(book.lifeChange(change("roof",id)) == .updated)}
        for id in ["smoke","calico","snowball"] {precondition(book.lifeChange(change("work",id)) == .updated)}
        let full=snapshot(book)
        precondition(book.lifeChange(change("roof","calico")) == .full)
        precondition(book.lifeChange(change("work","orange")) == .full)
        precondition(book.lifeChange(change("roof","tabby")) == .full)
        precondition(book.lifeChange(change("work","smoke")) == .unchanged && full==snapshot(book))
        precondition(book.lifeChange(change("store","orange")) == .updated)
        precondition(book.lifeChange(change("roof","calico")) == .updated)
        precondition(book.lifeChange(change("work","tabby")) == .updated)
        precondition(array(book,"roof")==["tux","cream","calico"] && array(book,"work")==["smoke","snowball","tabby"])
        precondition(book.lifeChange(change("store","tux")) == .updated)
        precondition(book.lifeChange(change("store","smoke")) == .updated)
        precondition(book.lifeChange(change("roof","maine")) == .updated)
        precondition(book.lifeChange(change("work","maine")) == .updated)
        precondition(book.lifeChange(change("roof","lihua")) == .updated)
        precondition(array(book,"roof")==["cream","calico","lihua"] && array(book,"work")==["snowball","tabby","maine"])
        try book.save(url)
        let saved=try StudioBook.load(url)
        precondition(snapshot(saved)==snapshot(book) && saved.credits==0 && saved.weather=="snow")
        var raw=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as! Object
        raw["life"]=["owned":["orange","smoke","tux","snowball",1,"lofi","unknown"] as [Any],
                     "roof":["orange","smoke","orange","snowball","tux"],"work":["orange","tux","lofi"],
                     "weather":"rain","music":"lofi","backdrop":"smoke"] as Object
        try JSONSerialization.data(withJSONObject:raw).write(to:url)
        let repaired=try StudioBook.load(url)
        precondition(array(repaired,"roof")==["orange","smoke","snowball"] && array(repaired,"work")==["tux"])
        precondition(repaired.weather=="clear" && life(repaired)["music"] as? String=="lofi" && life(repaired)["backdrop"] as? String=="city")
        let partialAlbums=life(repaired)["albums"] as! [Object]
        precondition(partialAlbums[0]["owned"] as? Int==1 && partialAlbums[0]["complete"] as? Bool==false && partialAlbums[1]["unlocked"] as? Bool==false)
        print("PASS six distinct residents, atomic capacity checks, storage, persistent choices, album unlock gating and damaged fields")

        var roof=StudioBook()
        roof.credits=400
        for id in ["gate","pond","tea4","arch","lamp5","pot2","vine1","string2","bed6","p13"] {
            precondition(roof.placeFreely(yard(roof,[id:[100,200,1]])) == .locked,id)
        }
        precondition(roof.buildRoom("roof") == .built && roof.updateLeisure("garden") == .updated)
        for (level,price) in [10,20,40].enumerated() {
            precondition(roof.upgradeFloor(#"{"room":"garden","level":\#(level+1),"price":\#(price)}"#) == .upgraded)
        }
        let balance=roof.credits
        let points=["bench":[-147,198],"pond":[261,254,1],"gate":[1101,191,2],"tea1":[-302,366,3],
                    "bed6":[1218,407,0],"pot4":[-382,146,1],"string3":[124,207,4],"lamp5":[124,207,4],"vine1":[685,308,2]]
        for bad in [["bench":[-383,210]],["pond":[0,145,0]],["pond":[300,210,4]],["gate":[33,196,4]],
                    ["lamp5":[0,300,-1]],["vine1":[130,330,5]],["arch":[85,311,1,1]],
                    ["tea5":[200,267,1]],["bench":[225,168],"arch":[225,168,3]]] {
            precondition(roof.placeFreely(yard(roof,bad)) == .invalid)
        }
        let request=yard(roof,points)
        precondition(roof.placeFreely(request) == .upgraded && roof.placeFreely(request) == .stale)
        try roof.save(url)
        roof=try StudioBook.load(url)
        precondition(positions(roof)==points && roof.credits==balance)
        precondition(roof.furnish(#"{"room":"garden","item":2,"from":1,"to":0,"occupant":0,"price":0}"#) == .upgraded)
        precondition(positions(roof)==points.filter { !["lamp5","string3"].contains($0.key) })
        print("PASS full-width roof, rotation, ownership, storage, invalid coordinates, stale drafts and reload")
    }
}
