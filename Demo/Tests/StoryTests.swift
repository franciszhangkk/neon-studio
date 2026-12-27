import Foundation

@main struct StoryTests {
    typealias Object = [String:Any]
    static let instant=1_800_000_000.0
    static func json(_ value:Any)->String {String(decoding:try! JSONSerialization.data(withJSONObject:value,options:.sortedKeys),as:UTF8.self)}
    static func state(_ book:StudioBook)->Object {book.json["story"] as! Object}
    static func snap(_ book:StudioBook)->String {json(book.json)}
    static func command(_ op:String,_ chapter:Int?=nil,_ step:Int?=nil,_ choice:String?=nil)->String {
        var fields:Object=["op":op]
        fields["chapter"]=chapter;fields["step"]=step;fields["choice"]=choice
        return json(fields)
    }
    static func apply(_ book:inout StudioBook,_ op:String,_ chapter:Int?=nil,_ step:Int?=nil,_ choice:String?=nil)->StudioBook.StoryResult {
        book.storyAction(command(op,chapter,step,choice),at:instant)
    }
    static func pieces(_ book:StudioBook,_ room:String)->[String:Int] {
        (book.json["decor"] as! Object)["layout"].flatMap {($0 as? [String:[String:Int]])?[room]} ?? [:]
    }
    static func points(_ book:StudioBook)->Int {
        let rows=(book.json["social"] as! Object)["bonds"] as! [Object]
        return rows.first { $0["a"] as? String=="employee:story:che" && $0["b"] as? String=="employee:story:man" }?["points"] as? Int ?? 0
    }
    static func photo(_ a:String="story:che",_ b:String="story:man",_ room:String="spa",name:String="小澈",manual:Bool=true)->String {
        json(["id":UUID().uuidString,"room":room,"phase":"day","weather":"clear","cute":true,"manual":manual,
              "a":["id":a,"name":name,"source":"codex","style":0],
              "b":["id":b,"name":"小满","source":"cindy","style":1]] as Object)
    }
    static func prepare(_ book:inout StudioBook,_ chapter:Int,firstRoom:String="cat") {
        precondition(apply(&book,"begin",chapter) == .updated)
        precondition(apply(&book,"advance",chapter,0) == .updated)
        let pick=chapter==1 ? firstRoom : chapter==2 ? "cozy" : chapter==3 ? "share" : chapter==4 ? "star" : chapter==5 ? "coop" : "laugh"
        precondition(apply(&book,"advance",chapter,1,pick) == .updated)
    }
    static func toEnding(_ book:inout StudioBook,_ chapter:Int) {
        precondition(apply(&book,"advance",chapter,2) == .updated)
        precondition(apply(&book,"advance",chapter,3,"quiet") == .updated)
    }
    static func main() throws {
        var empty=StudioBook()
        precondition(state(empty)["enrolled"] as? Bool==false)
        precondition((state(empty)["actors"] as! [Object]).isEmpty)
        precondition(empty.bond(json(["employee:story:che","employee:story:man","chat"]),at:instant) == .unavailable)
        let pristine=snap(empty)
        for invalid in ["", "null", "[]", "{}", command("gift"),command("bootstrap",1),command("preference",nil,nil,"unknown"),
                        command("advance",7,0),command("advance",1,4),command("complete",1,0),
                        #"{"op":"bootstrap","op":"bootstrap"}"#,
                        #"{"op":"bootstrap",}"#, #"{"op":"advance","chapter":true,"step":0}"#,
                        #"{"op":"bootstrap","assets":["spa"]}"#,command("advance",1,0,"<b>"),String(repeating:"x",count:513)] {
            precondition(empty.storyAction(invalid,at:instant) == .invalid,invalid)
            precondition(snap(empty)==pristine)
        }
        precondition(empty.storyAction(command("bootstrap"),at:.nan) == .invalid)
        precondition(apply(&empty,"begin",2) == .stale)
        precondition(apply(&empty,"complete",1,4) == .stale)
        precondition(snap(empty)==pristine)
        precondition(apply(&empty,"bootstrap") == .updated)
        let initial=snap(empty)
        precondition(apply(&empty,"bootstrap") == .unchanged && snap(empty)==initial)
        precondition(empty.credits==0 && empty.parcels.isEmpty)
        precondition(state(empty)["starterCredits"] as? Int==0)
        precondition((empty.json["life"] as! Object)["owned"] as? [String]==["lofi"])
        precondition((empty.json["life"] as! Object)["music"] as? String=="")
        precondition(apply(&empty,"preference",nil,nil,"wander") == .updated)
        precondition(state(empty)["welcome"] as? Bool==true && state(empty)["route"] as? String=="wander")
        precondition(apply(&empty,"notice") == .updated && apply(&empty,"notice") == .unchanged)
        print("PASS strict bounded commands, zero-credit clean start, free base music and persisted welcome preference")

        // Story-exclusive facilities and encounter pieces cannot be purchased directly in the shop.
        var buyer=StudioBook();buyer.credits=500
        precondition(buyer.updateLeisure("cat") == .storyLocked)
        precondition(buyer.buildRoom("cafe") == .storyLocked)
        precondition(buyer.updateLeisure("grill") == .storyLocked)
        precondition(buyer.updateLeisure("scope") == .storyLocked)
        precondition(buyer.buildRoom("spa") == .storyLocked)
        precondition(buyer.furnish(json(["room":"garden","item":4,"from":-1,"to":1,"occupant":0,"price":10] as Object)) == .storyLocked)
        precondition(buyer.furnish(json(["room":"garden","item":6,"from":-1,"to":2,"occupant":0,"price":30] as Object)) == .storyLocked)
        precondition(buyer.arrangeDeck(json(["item":"grill","before":["bench","scope","grill"],"to":2,"price":80] as Object)) == .storyLocked)
        precondition(buyer.arrangeDeck(json(["item":"scope","before":["bench","scope","grill"],"to":1,"price":80] as Object)) == .storyLocked)
        precondition(buyer.credits==500)
        // Non-story facilities remain purchasable with work credits.
        precondition(buyer.updateLeisure("garden") == .updated && buyer.credits==380)
        precondition(buyer.buildRoom("roof") == .built && buyer.credits==290)
        precondition(buyer.buildRoom("games") == .built && buyer.credits==140)
        print("PASS story-exclusive facilities/decor are blocked from direct shop purchase while non-story rooms stay purchasable")

        let url=FileManager.default.temporaryDirectory.appendingPathComponent("studio-story-"+UUID().uuidString+".json")
        defer {try? FileManager.default.removeItem(at:url)}
        for route in ["cat","cafe"] {
            var book=StudioBook()
            precondition(apply(&book,"bootstrap") == .updated)
            for chapter in 1...6 {
                if chapter==2 {
                    precondition(apply(&book,"begin",2) == .unavailable,"Act 2 opened at 0 credits without lit floor")
                    book.credits=50
                    precondition(book.canBeginStory(2))
                    book.credits=0
                    // Buy 2 more movable items (total 3 in firstRoom) to light floor effect.
                    book.credits=50
                    precondition(book.furnish(json(["room":route,"item":5,"from":-1,"to":2,"occupant":0,"price":20] as Object)) == .upgraded)
                    precondition(book.furnish(json(["room":route,"item":6,"from":-1,"to":3,"occupant":0,"price":30] as Object)) == .upgraded)
                    precondition(book.credits==0 && book.canBeginStory(2))
                }
                if chapter==3 {
                    precondition(apply(&book,"begin",3) == .unavailable,"Act 3 opened without second room + 2 days or 100 earned")
                    book.credits=60
                    if route=="cat" { precondition(book.buildRoom("cafe") == .built) }
                    else { precondition(book.updateLeisure("cat") == .updated) }
                    precondition(book.claimDailyTask("rest",at:instant) == .claimed(5))
                    precondition(book.claimDailyTask("rest",at:instant+86400) == .claimed(5))
                    precondition(book.canBeginStory(3))
                    book.credits=0
                }
                if chapter==4 {
                    precondition(apply(&book,"begin",4) == .unavailable,"Act 4 opened without roof/pond + 3 days or 180 earned")
                    book.credits=90
                    precondition(book.buildRoom("roof") == .built)
                    precondition(book.claimDailyTask("rest",at:instant+2*86400) == .claimed(5))
                    precondition(book.canBeginStory(4))
                    book.credits=0
                }
                if chapter==5 {
                    precondition(apply(&book,"begin",5) == .unavailable,"Act 5 opened without games/ambience + 5 days or 280 earned")
                    book.credits=150
                    precondition(book.buildRoom("games") == .built)
                    precondition(book.claimDailyTask("rest",at:instant+3*86400) == .claimed(5))
                    precondition(book.claimDailyTask("rest",at:instant+4*86400) == .claimed(5))
                    precondition(book.canBeginStory(5))
                    book.credits=0
                }
                if chapter==6 {
                    precondition(apply(&book,"begin",6) == .unavailable,"Act 6 opened without 7 days or 400 earned")
                    precondition(book.claimDailyTask("rest",at:instant+5*86400) == .claimed(5))
                    precondition(book.claimDailyTask("rest",at:instant+6*86400) == .claimed(5))
                    precondition(book.canBeginStory(6))
                    book.credits=0
                }
                prepare(&book,chapter,firstRoom:route)
                precondition(state(book)["enrolled"] as? Bool==true)
                precondition((state(book)["actors"] as! [Object]).count==2)
                if chapter==1 {
                    precondition(state(book)["firstRoom"] as? String==route)
                    precondition(pieces(book,route)["4"]==1)
                    let changed=snap(book)
                    precondition(apply(&book,"advance",1,1,route=="cat" ? "cafe" : "cat") == .stale)
                    precondition(snap(book)==changed)
                }
                if chapter==2 {precondition(book.credits==30 && points(book)>=2); book.credits=0}
                if chapter==3 {precondition(points(book)>=3)}
                if chapter==5 {precondition(((book.json["life"] as! Object)["owned"] as! [String]).contains("rain"))}
                if chapter==6 {
                    precondition(points(book)==5)
                    precondition(book.collectPhoto(photo("story:fake"),at:instant) == .invalid)
                    precondition(book.collectPhoto(photo(name:"冒名"),at:instant) == .invalid)
                }
                try book.save(url)
                let reloaded=try StudioBook.load(url)
                precondition(snap(reloaded)==snap(book))
                book=reloaded
                toEnding(&book,chapter)
                if chapter==4 {
                    let slot=pieces(book,"garden")["6"]!
                    let store=json(["room":"garden","item":6,"from":slot,"to":0,"occupant":0,"price":0] as Object)
                    precondition(book.furnish(store) == .upgraded)
                    let before=snap(book)
                    precondition(apply(&book,"complete",chapter,4) == .unavailable && snap(book)==before)
                    let restore=json(["room":"garden","item":6,"from":0,"to":slot,"occupant":0,"price":0] as Object)
                    precondition(book.furnish(restore) == .upgraded)
                }
                if chapter==6 {
                    let before=snap(book)
                    precondition(apply(&book,"complete",chapter,4) == .unavailable && snap(book)==before)
                    for (idx,(room,manual)) in [("garden",false),("spa",false),(route,true)].enumerated() {
                        precondition(book.collectPhoto(photo("story:che","story:man",room,manual:manual),at:instant + Double(idx)*86400) == .saved)
                        let unconfirmed=snap(book)
                        precondition(apply(&book,"complete",chapter,4) == .unavailable && snap(book)==unconfirmed,"Wrong photograph completed act six")
                        try book.save(url);book=try StudioBook.load(url)
                        precondition(state(book)["chapter"] as? Int==6 && state(book)["step"] as? Int==4)
                        precondition(apply(&book,"complete",chapter,4) == .unavailable && snap(book)==unconfirmed,"Reload bypassed photograph requirement")
                    }
                    precondition(book.collectPhoto(photo(),at:instant) == .saved)
                }
                precondition(apply(&book,"complete",chapter,4) == .updated)
                precondition(state(book)["completed"] as? Int==chapter && state(book)["chapter"] as? Int==0)
                let done=snap(book)
                precondition(apply(&book,"complete",chapter,4) == .unchanged)
                precondition(apply(&book,"begin",chapter) == .stale)
                precondition(snap(book)==done)
                precondition(book.credits==0 && book.parcels.isEmpty)
                let leisure=book.json["leisure"] as! Object
                precondition(leisure["days"] as? Int==0 && leisure["catDays"] as? Int==0)
            }
            precondition(points(book)==5)
            let life=book.json["life"] as! Object,leisure=book.json["leisure"] as! Object
            precondition(Set(life["owned"] as! [String])==Set(["lofi","orange","rain"]))
            precondition(life["weather"] as? String=="clear" && life["backdrop"] as? String=="city" && life["music"] as? String=="")
            precondition(leisure["cat"] as? Bool==true && leisure["garden"] as? Bool==false)
            precondition(leisure["scope"] as? Bool==true && leisure["grill"] as? Bool==true)
            precondition(Set((book.json["social"] as! Object)["rooms"] as! [String])==Set(["cafe","roof","games","spa"]))
            precondition(pieces(book,"garden")["4"] != nil && pieces(book,"garden")["6"] != nil)
            let photos=book.json["polaroids"] as! [Object]
            precondition(photos.count==4 && photos.filter{($0["manual"] as? Bool)==true && ($0["room"] as? String)=="spa"}.count==1)
            print("PASS full six-act "+route+" route with active days, floor effect, zero-regret rain grant, garden discovery and manual spa photo")
        }
        // Cumulative delivery / earned-credit thresholds (50/100/180/280/400) unlock Acts 2..6 even after spending credits.
        var saver=StudioBook();precondition(apply(&saver,"bootstrap") == .updated)
        prepare(&saver,1,firstRoom:"cat");toEnding(&saver,1);precondition(apply(&saver,"complete",1,4) == .updated)
        saver.credits=49;precondition(!saver.canBeginStory(2))
        for i in 1...5 { saver.parcels.append(Parcel(id:"w",turn:"t\(i)",at:instant+Double(i),assistants:0,read:true)) }
        saver.credits=0;precondition(saver.canBeginStory(2),"Spending credits should never roll back cumulative delivery progress")
        prepare(&saver,2);toEnding(&saver,2);precondition(apply(&saver,"complete",2,4) == .updated)
        saver.credits=99;precondition(!saver.canBeginStory(3))
        saver.credits=100;precondition(saver.canBeginStory(3))
        prepare(&saver,3);toEnding(&saver,3);precondition(apply(&saver,"complete",3,4) == .updated)
        saver.credits=179;precondition(!saver.canBeginStory(4))
        saver.credits=180;precondition(saver.canBeginStory(4))
        prepare(&saver,4);toEnding(&saver,4);precondition(apply(&saver,"complete",4,4) == .updated)
        saver.credits=279;precondition(!saver.canBeginStory(5))
        saver.credits=280;precondition(saver.canBeginStory(5))
        prepare(&saver,5);toEnding(&saver,5);precondition(apply(&saver,"complete",5,4) == .updated)
        saver.credits=399;precondition(!saver.canBeginStory(6))
        saver.credits=400;precondition(saver.canBeginStory(6))
        print("PASS cumulative delivery & earned thresholds (50/100/180/280/400) unlock Acts 2..6 without punishing spending")

        // Daily Journal & 6x4 Star Achievement Trophies tests
        var ach=StudioBook()
        precondition(ach.claimDailyTask("work",at:instant) == .requirementNotMet)
        precondition(ach.claimDailyTask("rest",at:instant) == .claimed(5) && ach.credits==5)
        precondition(ach.claimDailyTask("rest",at:instant+60) == .alreadyClaimed && ach.credits==5)
        precondition(ach.recordUsageMetrics(maxDailyTokens:1_500_000))
        precondition(ach.claimTrophy("tok_1") == .claimed(10) && ach.claimTrophy("tok_2") == .claimed(10))
        precondition(ach.claimTrophy("tok_2") == .alreadyClaimed && ach.claimTrophy("tok_3") == .locked)
        precondition(ach.claimTrophy("tower_1") == .locked)
        // Night delivery parcel (01:00 local) unlocks night_1 and multi_1; legacy alias night_owl maps to night_1.
        var nightCal=Calendar(identifier:.gregorian); nightCal.timeZone = .current
        let nightDate=nightCal.date(from:DateComponents(year:2026,month:5,day:10,hour:1,minute:15))!.timeIntervalSince1970
        ach.parcels.append(Parcel(id:"w-night",turn:"t1",at:nightDate,assistants:0,read:true,provider:"codex"))
        precondition(ach.claimTrophy("night_1") == .claimed(10))
        precondition(ach.claimTrophy("night_owl") == .alreadyClaimed,"Legacy night_owl should alias night_1")
        precondition(ach.claimTrophy("night_2") == .locked)
        precondition(ach.claimTrophy("multi_1") == .claimed(10) && ach.claimTrophy("multi_2") == .locked)
        precondition(ach.credits==45)
        print("PASS daily journal tasks and 6x4 star achievement trophies")

        // Legacy saves preserve owned/stored assets and migrate old 4-act completed -> 6-act completed cleanly.
        var old=StudioBook();old.credits=500
        precondition(apply(&old,"bootstrap") == .updated)
        prepare(&old,1,firstRoom:"cat")
        precondition(old.renameCat("老朋友") == .updated)
        precondition(old.lifeChange(json(["op":"buy","id":"rain","price":30])) == .updated)
        precondition(old.lifeChange(json(["op":"weather","id":"rain"])) == .updated)
        precondition(old.furnish(json(["room":"cat","item":4,"from":1,"to":0,"occupant":0,"price":0])) == .upgraded)
        let balance=old.credits
        try old.save(url)
        var raw=try JSONSerialization.jsonObject(with:Data(contentsOf:url)) as! Object
        raw["story"]=["initialized":true,"completed":4,"firstRoom":"cat"] as Object
        try JSONSerialization.data(withJSONObject:raw).write(to:url)
        let migrated=try StudioBook.load(url)
        precondition(state(migrated)["completed"] as? Int==6 && migrated.credits==balance && migrated.weather=="rain")
        precondition(pieces(migrated,"cat")["4"]==0 && (migrated.json["leisure"] as! Object)["catName"] as? String=="老朋友")
        raw["story"]=["initialized":true,"completed":999,"chapter":2,"step":98,"choices":["bad":"<script>"]] as Object
        try JSONSerialization.data(withJSONObject:raw).write(to:url)
        let recovered=try StudioBook.load(url)
        precondition(recovered.credits==balance && recovered.weather=="rain")
        precondition(state(recovered)["completed"] as? Int==0 && state(recovered)["chapter"] as? Int==0)
        print("PASS legacy 4-act->6-act migration, stored item preservation, ambience and malformed-state recovery")
    }
}
