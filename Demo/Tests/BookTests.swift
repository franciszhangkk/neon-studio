import Foundation
@main struct BookTests {
    static func main() throws {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("studio-test-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at:url) }
        func row(_ state:String,_ turn:String="t1",_ parent:String="")->[String:Any] {
            ["id":parent.isEmpty ? "lead" : "child" + turn, "turn":turn, "parent":parent, "state":state, "at":100.0]
        }
        var b = try StudioBook.load(url)
        precondition(!b.observe([row("done","old")]))
        precondition(!b.purchase())
        let helpers = [row("done","a","lead"),row("done","b","lead")]
        b.observe([row("working")] + helpers)
        let initialBadge=(b.json["badges"] as? [String:Int])?["lead"]
        precondition(initialBadge==0 && (b.json["badges"] as? [String:Int])?.count==1)
        b.observe([row("waiting")])
        precondition(!b.observe([row("unknown")]))
        precondition(b.credits == 0 && b.parcels.isEmpty)
        try b.save(url)
        b = try StudioBook.load(url)
        b.observe([row("done")] + helpers)
        b.observe([row("done")])
        b.observe([row("working")])
        b.observe([row("done")])
        precondition(b.credits == 10 && b.unread == 1 && b.parcels.first?.assistants == 2)
        precondition(b.purchase())
        precondition(!b.purchase())
        precondition(b.sign("lead/t1"))
        precondition(!b.sign("lead/t1"))
        for s in ["aborted","failed"] {
            b.observe([row("working",s)])
            b.observe([row(s,s)])
            b.observe([row("done",s)])
        }
        try b.save(url)
        b = try StudioBook.load(url)
        precondition(b.lamp && b.credits == 0 && b.unread == 0)
        b.observe([row("working","t2")])
        b.observe([row("done","t2")])
        precondition(b.credits == 10 && b.unread == 1 && b.parcels.count == 2)
        precondition((b.json["badges"] as? [String:Int])?["lead"]==initialBadge)
        try archiveTests(url)
        try appearanceTests(url)
        try expansionTests(url)
        try leisureTests(url)
        try catTests(url)
        try socialTests(url)
        print("PASS history, subagents, duplicate events, waiting, abort, failure, sign, lamp, restart, follow-up")
    }

    private static func leisureTests(_ url:URL) throws {
        let old=#"{"credits":80,"lamp":true,"observed":[],"parcels":[]}"#
        try Data(old.utf8).write(to:url)
        var book=try StudioBook.load(url)
        func leisure()->[String:Any] { book.json["leisure"] as! [String:Any] }
        func days()->Int { leisure()["days"] as! Int }
        func catDays()->Int { leisure()["catDays"] as! Int }
        precondition(catDays()==0 && leisure()["catName"] as? String=="年糕")
        precondition(book.renameCat("豆包") == .catRequired)
        precondition(leisure()["cat"] as? Bool==false && leisure()["garden"] as? Bool==false)
        precondition(leisure()["catPrice"] as? Int==60 && leisure()["gardenPrice"] as? Int==120)
        precondition(leisure()["style"] as? String=="wisteria" && days()==0)
        precondition(book.updateLeisure("garden/0") == .invalid)
        precondition(book.updateLeisure("sakura") == .gardenRequired && book.credits==80)
        func unlockFirstRoom(_ target:inout StudioBook,_ pick:String="cafe") {
            precondition(target.storyAction(#"{"op":"begin","chapter":1}"#,at:1) == .updated)
            precondition(target.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:1) == .updated)
            precondition(target.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":""#+pick+#""}"#,at:1) == .updated)
        }
        var poor=StudioBook()
        poor.credits=59
        precondition(poor.updateLeisure("cat") == .storyLocked)
        unlockFirstRoom(&poor,"cafe")
        precondition(poor.updateLeisure("cat") == .insufficientCredits(60))
        precondition(poor.updateLeisure("garden") == .insufficientCredits(120) && poor.credits==59)
        poor.credits=60
        precondition(poor.updateLeisure("cat",at:100) == .updated && poor.credits==0)
        precondition(poor.updateLeisure("wisteria") == .gardenRequired)
        precondition(poor.renameCat("团子") == .updated && poor.credits==0)
        var solo:[String:Any]=["id":"solo","turn":"one","parent":"","state":"working","at":101.0]
        poor.observe([solo])
        solo["state"]="done"
        poor.observe([solo])
        let catOnly=poor.json["leisure"] as! [String:Any]
        precondition(catOnly["catDays"] as? Int==1 && catOnly["days"] as? Int==0 && poor.credits==10)

        let calendar=Calendar.current
        let midnight=calendar.startOfDay(for:Date())
        func day(_ offset:Int)->Double {
            calendar.date(byAdding:.day,value:offset,to:midnight)!.timeIntervalSince1970
        }
        func finish(_ turn:String,_ at:Double,_ state:String="done",parent:String="") {
            var row:[String:Any]=["id":"lead" + parent,"parent":parent,"turn":turn,"state":"working","at":at]
            book.observe([row])
            row["state"]=state
            book.observe([row])
            book.observe([row])
        }
        unlockFirstRoom(&book,"cafe")
        book.credits=170
        finish("before",day(-2))
        precondition(book.updateLeisure("garden",at:day(0)-100) == .updated && book.credits==60)
        precondition(book.updateLeisure("garden") == .alreadyOwned && days()==0)
        precondition(leisure()["garden"] as? Bool==true && leisure()["cat"] as? Bool==false)
        precondition(book.renameCat("豆包") == .catRequired)
        precondition(book.updateLeisure("cat",at:day(0)) == .updated && book.credits==0)
        precondition(book.updateLeisure("sakura") == .updated && book.credits==0)
        finish("late",day(0)-101)
        finish("aborted",day(0)-90,"aborted")
        finish("failed",day(0)-80,"failed")
        finish("helper",day(0)-70,parent:"lead")
        precondition(days()==0 && book.credits==10)
        finish("first",day(0)-1)
        precondition(days()==1 && catDays()==0)
        finish("second",day(0))
        precondition(days()==2 && catDays()==1 && book.credits==30)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(book.lamp && leisure()["cat"] as? Bool==true && leisure()["garden"] as? Bool==true)
        precondition(leisure()["style"] as? String=="sakura" && days()==2)
        precondition(book.updateLeisure("cat") == .alreadyOwned)
        precondition(book.updateLeisure("wisteria") == .updated && leisure()["style"] as? String=="wisteria")
        finish("same day",day(0)+60)
        finish("prior day",day(0)-2)
        precondition(days()==2 && catDays()==1 && book.credits==50)
        finish("after break",day(5))
        precondition(days()==3 && catDays()==2)
        for n in 6...20 {
            finish("day\(n)",day(n))
            precondition(catDays()==min(7,n-3))
        }
        precondition(days()==15 && catDays()==7 && book.credits==210 && book.unread==22)
        print("PASS company purchases, styles, local midnight, delayed deliveries, growth cap, legacy saves and restart")
    }

    private static func catTests(_ url:URL) throws {
        // An older cat has no purchase timestamp. Keep every existing garden
        // day, but never infer the cat's age from the garden or old receipts.
        let old="""
        {"credits":20,"lamp":true,"observed":[],"themes":{"a":1},"desks":{"a":8},
         "leisure":{"cat":true,"gardenBoughtAt":100,"style":"sakura","deliveryDays":[20200101,20200102]},
         "parcels":[{"id":"lead","turn":"old","at":200,"assistants":0,"read":false}]}
        """
        try Data(old.utf8).write(to:url)
        var book=try StudioBook.load(url)
        func items()->[String:Any] { book.json["leisure"] as! [String:Any] }
        func age()->Int { items()["catDays"] as! Int }
        func name()->String { items()["catName"] as! String }
        let midnight=Calendar.current.startOfDay(for:Date()).timeIntervalSince1970
        precondition(items()["cat"] as? Bool==true && name()=="年糕" && age()==0)
        precondition(book.observe([],launchedAt:midnight-300))
        precondition(book.renameCat("  豆包　") == .updated && name()=="豆包")
        for text in ["", "   ", "一二三四五六七八九", "猫\n猫", "猫\t咪", "a\u{0}b",
                     "a\u{200B}b", "\u{200D}", "猫\u{202E}", "猫\u{2028}猫", "\u{0301}", "\u{FE0F}",
                     "\u{2800}", "<猫>", "猫&猫", "\"", "'", "\u{60}"] {
            precondition(book.renameCat(text) == .invalid && name()=="豆包")
        }
        let eight="一二三四五六七🐈‍⬛"
        precondition(book.renameCat(eight) == .updated && name()==eight)
        precondition(book.renameCat(eight+"猫") == .invalid && name()==eight)
        precondition(book.renameCat("🍡") == .updated && book.credits==20)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(!book.observe([],launchedAt:midnight+100))
        precondition(book.credits==20 && book.unread==1 && book.desks==["a":8] && book.lamp)
        precondition(age()==0 && name()=="🍡" && items()["days"] as? Int==2 && items()["style"] as? String=="sakura")
        func deliver(_ id:String,_ at:Double,_ terminal:String="done",parent:String="") {
            var row:[String:Any]=["id":id,"studio":id,"turn":"one","state":"working","at":at,"parent":parent]
            book.observe([row])
            row["state"]=terminal
            book.observe([row])
            precondition(!book.observe([row]))
        }
        deliver("late",midnight-301)
        deliver("interrupted",midnight-260,"aborted")
        deliver("failed",midnight-240,"failed")
        deliver("helper",midnight-180,parent:"lead")
        precondition(age()==0 && book.credits==30 && items()["days"] as? Int==3)
        deliver("new",midnight-1)
        deliver("other-project",midnight-2)
        precondition(age()==1 && items()["days"] as? Int==3)
        deliver("third-project",midnight)
        precondition(age()==2 && items()["days"] as? Int==4 && book.credits==60)
        precondition(book.renameCat("雪") == .updated && age()==2 && book.credits==60)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(name()=="雪" && age()==2 && items()["days"] as? Int==4)
        print("PASS cat migration, naming, ownership, local day boundaries, separate garden growth and restart")
    }

    private static func socialTests(_ url:URL) throws {
        let old="""
        {"credits":360,"lamp":true,"themes":{"a":1},"desks":{"a":8},"observed":[],
         "leisure":{"cat":true,"catName":"米粒","style":"sakura","deliveryDays":[20200101]},
         "parcels":[
           {"id":"cindy:lead","turn":"two","at":300,"assistants":0,"read":false},
           {"id":"cindy:lead","turn":"one","at":200,"assistants":1,"read":true},
           {"id":"lead","turn":"one","at":100,"assistants":0,"read":true}]}
        """
        try Data(old.utf8).write(to:url)
        var book=try StudioBook.load(url)
        let midnight=Calendar.current.startOfDay(for:Date()).timeIntervalSince1970
        func rooms()->[String] { book.socialJSON()["rooms"] as! [String] }
        func bonds(_ at:Double)->[[String:Any]] { book.socialJSON(at:at)["bonds"] as! [[String:Any]] }
        let a="cast:codex:0", b="cast:cindy:3", c="cast:antigravity:4"
        func invite(_ x:String,_ y:String,_ kind:String)->String { #"["\#(x)","\#(y)","\#(kind)"]"# }
        let prices=["cafe":60,"roof":90,"games":150,"spa":180]
        let state=book.json["social"] as! [String:Any]
        precondition(state["prices"] as? [String:Int]==prices && rooms().isEmpty && bonds(midnight).isEmpty)
        var fresh=StudioBook()
        precondition(fresh.bond(invite(a,b,"chat"),at:midnight) == .updated && fresh.credits==0)
        precondition(fresh.bond(invite(b,a,"chat"),at:midnight) == .replay)
        precondition(fresh.bond(invite(a,b,"cat")) == .roomRequired)
        precondition(fresh.bond(invite(a,b,"feed")) == .roomRequired)
        precondition(fresh.storyAction(#"{"op":"begin","chapter":1}"#,at:midnight) == .updated)
        precondition(fresh.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:midnight) == .updated)
        precondition(fresh.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":"cafe"}"#,at:midnight) == .updated)
        fresh.credits=180
        precondition(fresh.updateLeisure("cat") == .updated)
        precondition(fresh.bond(invite(a,b,"cat"),at:midnight) == .updated)
        precondition(fresh.bond(invite(b,a,"cat"),at:midnight) == .replay)
        precondition(fresh.bond(invite(a,b,"feed")) == .roomRequired)
        precondition(fresh.updateLeisure("garden") == .updated)
        precondition(fresh.bond(invite(a,b,"feed"),at:midnight) == .updated)
        precondition(fresh.bond(invite(b,a,"feed"),at:midnight) == .replay && fresh.credits==0)
        precondition(JSONSerialization.isValidJSONObject(fresh.json))
        for (kind,price) in [("roof",90),("games",150)] {
            fresh.credits=price-1
            precondition(fresh.buildRoom(kind) == .insufficientCredits(price) && fresh.credits==price-1)
            precondition(book.bond(invite(a,b,kind)) == .roomRequired)
        }
        precondition(fresh.buildRoom("spa") == .storyLocked)
        precondition(book.buildRoom("cafe") == .storyLocked)
        precondition(book.buildRoom("spa") == .storyLocked)
        for kind in ["","chat","meal","cafe/0"," cafe","roof ","Spa","garden"] {
            precondition(book.buildRoom(kind) == .invalid)
        }
        for value in ["","null","{}","[]","[0,1,2]",#"["a","b","chat","extra"]"#,
                      #"["a","b"]"#,#"["cast:codex:0","cast:cindy:3","chat",]"#,
                      invite(a,a,"chat"),invite(b,c,"unknown"),invite(a,b,"meal ")] {
            precondition(book.bond(value) == .invalid)
        }
        for id in ["","cast","cast:codex","cast:codex:00","cast:cindy:-1","cast:antigravity:5",
                   "cast:gemini:0","cast:codex:1:2","cast:codex: 1","cast:codex:+1",
                   "employee:","employee:unknown","employee:lead/one","employee: lead","lead"] {
            precondition(book.bond(invite(id,b,"chat")) == .unavailable)
        }
        let lead="employee:lead", other="employee:cindy:lead"
        precondition(book.bond(invite(lead,other,"cheer")) == .unavailable)
        precondition(book.bond(invite(lead,c,"chat"),busy:["lead"]) == .unavailable)
        precondition(book.credits==360 && rooms().isEmpty && bonds(midnight).isEmpty && book.unread==1)

        precondition(book.bond(invite(a,b,"chat"),at:midnight-1) == .updated)
        precondition(book.bond(invite(b,a,"chat"),at:midnight-1) == .replay)
        let first=bonds(midnight-1)
        precondition(first.count==1 && first[0]["a"] as? String==b && first[0]["b"] as? String==a)
        precondition(first[0]["today"] as? [String]==["chat"] && first[0]["points"] as? Int==1)
        precondition(bonds(midnight)[0]["today"] as? [String]==[])
        // Unlock Act 1..6 so spa is story-granted and cafe is purchasable in shop.
        for ch in 1...6 {
            if ch==6 { book.credits=400 }
            precondition(book.storyAction(#"{"op":"begin","chapter":\#(ch)}"#,at:midnight) == .updated)
            precondition(book.storyAction(#"{"op":"advance","chapter":\#(ch),"step":0}"#,at:midnight) == .updated)
            let choice=ch==1 ? "cat" : ch==2 ? "cozy" : ch==3 ? "share" : ch==4 ? "star" : ch==5 ? "coop" : "laugh"
            precondition(book.storyAction(#"{"op":"advance","chapter":\#(ch),"step":1,"choice":"\#(choice)"}"#,at:midnight) == .updated)
            precondition(book.storyAction(#"{"op":"advance","chapter":\#(ch),"step":2}"#,at:midnight) == .updated)
            precondition(book.storyAction(#"{"op":"advance","chapter":\#(ch),"step":3}"#,at:midnight) == .updated)
            if ch<6 { precondition(book.storyAction(#"{"op":"complete","chapter":\#(ch),"step":4}"#,at:midnight) == .updated) }
        }
        book.credits=360
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(book.buildRoom("spa") == .alreadyOwned && book.credits==360)
        precondition(book.bond(invite(b,a,"chat"),at:midnight) == .updated)
        precondition(book.bond(invite(a,b,"chat"),at:midnight-1) == .replay)
        precondition(book.bond(invite(a,b,"chat"),at:midnight+60) == .replay)
        for kind in ["meal","cheer","spa"] {
            precondition(book.bond(invite(a,b,kind),at:midnight) == .updated)
        }
        precondition(book.credits==360 && book.bond(invite(b,a,"meal"),at:midnight+172800) == .replay)
        let capped=bonds(midnight)
        precondition(capped.first { $0["a"] as? String==b && $0["b"] as? String==a }?["points"] as? Int==5)
        precondition(capped.first { $0["a"] as? String==b && $0["b"] as? String==a }?["today"] as? [String]==["chat","meal","cheer","spa"])
        precondition(bonds(midnight+172800).first { $0["a"] as? String==b && $0["b"] as? String==a }?["today"] as? [String]==[])
        for kind in ["cafe","games","roof"] {
            let previous=book.credits
            precondition(book.buildRoom(kind) == .built && book.credits==previous-prices[kind]!)
        }
        precondition(book.credits==60 && book.buildRoom("roof") == .alreadyOwned)
        precondition(book.archive("cindy:lead/two"))
        precondition(book.bond(invite(lead,other,"cafe"),busy:["cindy:lead"]) == .unavailable)
        for kind in ["cafe","roof","games","spa"] {
            precondition(book.bond(invite(lead,other,kind),at:midnight) == .updated)
            precondition(book.bond(invite(other,lead,kind),at:midnight) == .replay)
        }
        precondition(book.bond(invite(c,lead,"chat"),at:midnight) == .updated)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(rooms()==["spa","cafe","games","roof"] && book.credits==60)
        precondition(book.bond(invite(lead,c,"chat"),at:midnight) == .replay)
        precondition(bonds(midnight).filter { ($0["a"] as? String)?.hasPrefix("employee:story:") != true }.compactMap{$0["points"] as? Int}==[5,4,1])
        precondition(book.unread==0 && book.parcels.count==3 && book.lamp && book.desks==["a":8])
        precondition((book.json["leisure"] as? [String:Any])?["catName"] as? String=="米粒")
        print("PASS social rooms, prices, free activities, unordered pairs, eligibility, daily reset, replay cap and migration")

        // Open the pre-album book and make sure replay, swapped positions,
        // a new day and a manual retake all have distinct semantics.
        func pictures()->[[String:Any]] { book.json["polaroids"] as! [[String:Any]] }
        func shot(_ manual:Bool=false,swap:Bool=false,style:Int=2,place:String="garden",phase:String="night")->String {
            let x:[String:Any]=["id":"lead","source":"codex","name":"玥","style":style]
            let y:[String:Any]=["id":"cindy:lead","source":"cindy","name":"阿星","style":4]
            let data:[String:Any]=["a":swap ? y:x,"b":swap ? x:y,"id":UUID().uuidString,"room":place,
                                   "phase":phase,"weather":"clear","cute":true,"manual":manual]
            return String(decoding:try! JSONSerialization.data(withJSONObject:data),as:UTF8.self)
        }
        let firstShot=shot()
        precondition(pictures().isEmpty && book.collectPhoto(firstShot,at:midnight) == .unavailable)
        precondition(book.bond(invite(lead,other,"chat"),at:midnight) == .updated)
        precondition(book.collectPhoto(firstShot,busy:["lead"],at:midnight) == .unavailable)
        precondition(book.collectPhoto(shot(style:9),at:midnight) == .invalid)
        precondition(book.collectPhoto(shot(place:"office"),at:midnight) == .invalid)
        let sameNameShot:String = {
            let x:[String:Any]=["id":"lead","source":"codex","name":"阿星","style":2]
            let y:[String:Any]=["id":"cindy:lead","source":"cindy","name":"阿星","style":4]
            let data:[String:Any]=["a":x,"b":y,"id":UUID().uuidString,"room":"garden","phase":"night","weather":"clear","cute":true,"manual":false]
            return String(decoding:try! JSONSerialization.data(withJSONObject:data),as:UTF8.self)
        }()
        let sameLookShot:String = {
            let x:[String:Any]=["id":"lead","source":"codex","name":"玥","style":2]
            let y:[String:Any]=["id":"cindy:lead","source":"codex","name":"阿星","style":2]
            let data:[String:Any]=["a":x,"b":y,"id":UUID().uuidString,"room":"garden","phase":"night","weather":"clear","cute":true,"manual":false]
            return String(decoding:try! JSONSerialization.data(withJSONObject:data),as:UTF8.self)
        }()
        precondition(book.collectPhoto(sameNameShot,at:midnight) == .invalid)
        precondition(book.collectPhoto(sameLookShot,at:midnight) == .invalid)
        precondition(book.collectPhoto(firstShot,at:midnight) == .saved)
        precondition(book.collectPhoto(shot(swap:true),at:midnight+1) == .duplicate)
        let second=shot(true)
        precondition(book.collectPhoto(second,at:midnight+2) == .saved)
        precondition(book.collectPhoto(second,at:midnight+3) == .duplicate)
        // Auto captures cap to once per pair per day, once per pair per room, and at most 2 auto photos per pair.
        precondition(book.collectPhoto(shot(style:1),at:midnight+4) == .duplicate)
        precondition(book.collectPhoto(shot(phase:"sunset"),at:midnight+5) == .duplicate)
        precondition(book.collectPhoto(shot(place:"games"),at:midnight+6) == .duplicate)
        precondition(book.collectPhoto(shot(place:"garden"),at:midnight+90000) == .duplicate)
        precondition(book.collectPhoto(shot(place:"games"),at:midnight+90000) == .saved)
        precondition(book.collectPhoto(shot(place:"cafe"),at:midnight+180000) == .duplicate)
        try book.save(url)
        book=try StudioBook.load(url)
        let snapshot=pictures()
        precondition(snapshot.count==3 && snapshot[0]["at"] as? Double == midnight)
        precondition((snapshot[0]["a"] as? [String:Any])?["name"] as? String == "玥")
        precondition((snapshot[0]["a"] as? [String:Any])?["style"] as? Int == 2)
        precondition(book.collectPhoto(firstShot,at:midnight+172800) == .duplicate)
        let removedID=snapshot[2]["id"] as! String
        precondition(book.deletePhoto(removedID) == .removed)
        precondition(book.deletePhoto(removedID) == .notFound)
        precondition(pictures().count==2)
        precondition(book.credits==60 && book.parcels.count==3 && book.unread==0)
        print("PASS Polaroids persist names, costumes and time, reject same-name/duplicate auto captures, keep manual retakes and allow deletion")
    }

    private static func expansionTests(_ url:URL) throws {
        // An older book can have two rooms with the same display name.
        let old="""
        {"credits":80,"lamp":false,"lamps":["a"],"themes":{"a":3,"b":4},
         "roomNames":{"a":"设计","b":"设计"},"observed":[],"recent":["a","b"],
         "parcels":[{"id":"lead","turn":"one","at":100,"assistants":0,"read":false,"studio":"a"}]}
        """
        try Data(old.utf8).write(to:url)
        var book=try StudioBook.load(url)
        func desks()->[String:Int] { book.json["desks"] as! [String:Int] }
        precondition(desks().isEmpty && book.credits==80)
        precondition(book.json["deskPrice"] as? Int==20 && book.json["deskStep"] as? Int==4)
        let crowded=(0..<10).map { n in
            ["studio":"a","id":"worker-\(n)","turn":"one","state":"working","parent":""] as [String:Any]
        }
        book.observe(crowded)
        precondition(!book.observe(crowded) && desks().isEmpty && book.credits==80)
        for request in ["","a","/4","a/","a/04","a/+4","a/-4","a/0","a/5","a/4.0",
                        "a/ 4","a/4/0","a//4","a/4/","a/9999999999999999999999999"] {
            precondition(book.expandDesks(request) == .invalid)
        }
        precondition(book.expandDesks("missing/4") == .unknownStudio)
        precondition(book.expandDesks("a/8") == .stale)
        precondition(desks().isEmpty && book.credits==80)
        precondition(book.expandDesks("a/4") == .expanded)
        precondition(book.expandDesks("a/4") == .stale)
        precondition(desks()==["a":8] && book.credits==60)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(book.expandDesks("a/4") == .stale && book.credits==60)
        precondition(book.expandDesks("b/4") == .expanded)
        precondition(book.expandDesks("a/8") == .expanded)
        precondition(desks()==["a":12,"b":8] && book.credits==20)
        precondition(book.expandDesks("a/12") == .expanded)
        precondition(book.expandDesks("a/12") == .stale)
        precondition(book.expandDesks("b/8") == .insufficientCredits)
        precondition(book.credits==0 && desks()==["a":16,"b":8])
        // Old expanded saves use the full allowance until a choice is made.
        precondition(book.deskSelection==nil)
        for request in ["","a/16","missing/4/8","a/4/8","a/16/16","a/16/20","a/16/0","a/16/6",
                        "a/16/08","a/16/+8","a/16/8/4","a/16/999999999999999999999"] {
            precondition(!book.selectDesks(request))
        }
        precondition(book.selectDesks("a/16/8") && !book.selectDesks("a/16/4"))
        precondition(book.selectDesks("b/8/4") && book.credits==0)
        precondition(book.json["deskSelection"] as? [String:Int]==["a":8,"b":4])
        book.recent=["b"]
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(book.desks==["a":16,"b":8] && book.credits==0)
        precondition(book.themes==["a":3,"b":4] && book.lamps==["a"] && book.unread==1)
        precondition(book.deskSelection==["a":8,"b":4])
        book.credits=20
        precondition(book.expandDesks("a/16") == .stale && book.credits==20)
        precondition(book.selectDesks("a/8/16") && book.selectDesks("b/4/8"))
        precondition(book.deskSelection==[:] && book.credits==20 && book.desks==["a":16,"b":8])
        book.credits=19
        precondition(book.expandDesks("a/16") == .insufficientCredits && book.credits==19)

        // Do not sell another upgrade against an invalid saved capacity.
        let damaged="""
        {"credits":20,"lamp":false,"themes":{"a":0,"b":2},"observed":[],"parcels":[],
         "desks":{"a":7,"b":\(Int.max),"missing":12}}
        """
        try Data(damaged.utf8).write(to:url)
        book=try StudioBook.load(url)
        precondition(desks().isEmpty && book.expandDesks("a/4") == .invalid)
        precondition(book.expandDesks("b/4") == .invalid && book.credits==20)
        precondition(book.expandDesks("missing/12") == .unknownStudio)
        print("PASS desk expansion, explicit pricing, stale and malformed quotes, per-room capacity, old saves and restart")
    }

    private static func appearanceTests(_ url:URL) throws {
        func member(_ id:String,_ parent:String="",state:String="working",turn:String="one",room:String="office")->[String:Any] {
            let source=id.split(separator:":").count>1 ? String(id.prefix { $0 != ":" }) : "codex"
            return ["id":id,"parent":parent,"turn":turn,"state":state,"source":source,"studio":room,
                    "at":100.0,"step":"不要记录这段原文","project":"/private/unrelated"]
        }
        func looks(_ b:StudioBook)->[String:Int] { b.json["looks"] as! [String:Int] }
        func badges(_ b:StudioBook)->[String:Int] { b.json["badges"] as! [String:Int] }
        let sources=["","cindy:","antigravity:"]
        let cast=sources.flatMap { prefix in
            (0..<5).map { n in member(prefix+"id\(n)",n==0 ? "":prefix+"id0") }
        }
        var book=StudioBook(),reversed=StudioBook()
        let past=(0..<200).map { member("past\($0)",state:"done") }
        precondition(!book.observe(past) && looks(book).isEmpty)
        precondition(book.observe(cast+past) && reversed.observe(Array(cast.reversed())))
        let initial=looks(book),numbers=badges(book)
        precondition(initial.count==15 && initial==looks(reversed) && numbers.count==3)
        for prefix in sources {
            precondition(Set((0..<5).compactMap { initial[prefix+"id\($0)"] })==Set(0..<5))
        }
        let extra=(5..<13).map { member("id\($0)","id0") }
        precondition(book.observe(extra+cast))
        let full=looks(book)
        precondition(initial.allSatisfy { full[$0.key]==$0.value })
        let counts=(0..<5).map { slot in (0..<13).filter { full["id\($0)"]==slot }.count }
        precondition(counts.sorted()==[2,2,3,3,3] && badges(book)==numbers)
        precondition(!book.observe(Array((extra+cast).reversed())))
        try book.save(url)
        let stored=try String(contentsOf:url,encoding:.utf8).replacingOccurrences(of:"\\/",with:"/")
        precondition(!stored.contains("/private/unrelated") && !stored.contains("不要记录这段原文"))
        book=try StudioBook.load(url)
        precondition(looks(book)==full && !book.observe(cast+extra))
        precondition(!book.observe([member("id1","id0",state:"waiting"),member("id0",state:"waiting")]))
        precondition(book.observe([member("id0",state:"done")]) && book.archive("id0/one"))
        precondition(book.observe([member("id0",turn:"two"),member("id1","id0",turn:"two")]))
        precondition(looks(book)==full && badges(book)==numbers && book.credits==10 && book.unread==0)

        // A receipt reserves a look even without a connector row. Returning
        // identities must count before any newcomer in the same poll.
        var review=StudioBook()
        precondition(review.observe([member("a"),member("b")]))
        precondition(review.observe([member("a",state:"done"),member("b")]))
        precondition(review.observe([member("e"),member("d"),member("c"),member("b")]))
        precondition(Set(looks(review).values)==Set(0..<5))
        let fixed=looks(review)
        precondition(review.observe([member("assistant","a"),member("a",turn:"two"),member("b"),
                                     member("c"),member("d"),member("e")]))
        precondition(looks(review)["assistant"] != fixed["a"] && fixed.allSatisfy { looks(review)[$0.key]==$0.value })
        precondition(review.credits==10 && review.unread==1)

        // A pre-looks book has archived receipts, an unclaimed delivery and
        // existing names. Seats on the current team take priority in migration.
        let legacy="""
        {"credits":20,"lamp":true,"observed":["live0/one"],"badges":{"live0":0,"review":1,"past":2},"parcels":[
          {"id":"review","turn":"t","at":30,"assistants":0,"read":false,"studio":"office"},
          {"id":"past","turn":"t","at":20,"assistants":1,"read":true,"studio":"office"}]}
        """
        try Data(legacy.utf8).write(to:url)
        book=try StudioBook.load(url)
        let oldNames=badges(book)
        let live=(0..<4).map { member("live\($0)",$0==0 ? "":"live0") }
        precondition(book.observe(live+past) && !book.observe(live))
        precondition(looks(book).count==6 && looks(book)["review"]==4 && looks(book)["past"] != nil)
        precondition(badges(book)==oldNames && book.credits==20 && book.unread==1 && book.lamp)

        // Invalid entries must not poison intact slots or the ledger. The
        // occupants of a different room do not take the last local free slot.
        let bad="""
        {"credits":20,"lamp":false,"observed":[],"parcels":[],"looks":{
          "alpha":0,"beta":1,"gamma":2,"delta":3,"away":4,"repair":-1,
          "bad1":5,"bad2":"3","bad3":2.25,"bad4":null,"bad5":true,"":0,"/private/dir":3}}
        """
        try Data(bad.utf8).write(to:url)
        book=try StudioBook.load(url)
        precondition(looks(book)==["alpha":0,"beta":1,"gamma":2,"delta":3,"away":4])
        let arrivals=[member("repair"),member("away",room:"elsewhere"),member("alpha"),
                      member("beta"),member("gamma"),member("delta")]
        precondition(book.observe(arrivals) && looks(book)["repair"]==4 && book.credits==20)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(!book.observe(arrivals) && looks(book).count==6)
        let broken=#"{"credits":30,"lamp":false,"observed":[],"parcels":[],"looks":"invalid"}"#
        try Data(broken.utf8).write(to:url)
        book=try StudioBook.load(url)
        precondition(book.observe([]) && !book.observe([]) && looks(book).isEmpty && book.credits==30)
        print("PASS 15 looks, balanced overflow, meetings, pending receipts, project scope, order, reuse, migration and repairs")
    }

    private static func archiveTests(_ url:URL) throws {
        var book=StudioBook()
        func row(_ id:String,_ turn:String,_ state:String,_ at:Double=100,_ parent:String="")->[String:Any] {
            ["id":id,"parent":parent,"turn":turn,"at":at,"state":state,"studio":"office",
             "source":id.hasPrefix("cindy:") ? "cindy":"codex"]
        }
        func deliver(_ id:String,_ turn:String,_ at:Double) {
            precondition(book.observe([row(id,turn,"working",at)]))
            precondition(book.observe([row(id,turn,"done",at)]))
        }
        deliver("lead","one",80)
        deliver("lead","two",90)
        precondition(book.unread==2 && book.pendingConversations([])==1)
        precondition(book.sign("lead/two") && !book.archive("lead/two"))
        precondition(book.unread==1 && book.parcels.last?.read==false)
        deliver("cindy:lead","one",95)
        deliver("lead-extra","one",98)
        deliver("lead","three",100)
        precondition(book.unread==4 && book.pendingConversations([])==3)
        precondition(book.pendingConversations([row("helper","work","working",100,"lead")])==2)
        precondition(book.pendingConversations([row("helper","work","waiting",100,"lead")])==2)
        precondition(book.pendingConversations([row("lead","four","unknown")])==3)
        let next=[row("lead","four","working")]
        precondition(book.observe(next))
        precondition(book.pendingConversations(next)==2 && book.unread==4)
        try book.save(url)
        book=try StudioBook.load(url)
        precondition(book.pendingConversations(next)==2)
        // The panel still points to "three" when another turn arrives in the
        // same second. Neither the new turn nor another provider can be signed.
        let done=[row("lead","four","done")]
        precondition(book.observe(done) && book.pendingConversations(done)==3)
        precondition(book.unread==5 && book.credits==60)
        var expected=book
        precondition(expected.sign("lead/one") && expected.sign("lead/three"))
        precondition(!book.archive("") && !book.archive("lead/missing"))
        precondition(book.archive("lead/three") && !book.archive("lead/three"))
        let snapshot=try JSONSerialization.data(withJSONObject:expected.json,options:.sortedKeys)
        try book.save(url)
        book=try StudioBook.load(url)
        let actual=try JSONSerialization.data(withJSONObject:book.json,options:.sortedKeys)
        precondition(actual==snapshot && book.unread==3 && book.pendingConversations([])==3)
        precondition(!book.observe(done) && book.credits==60)
        for terminal in ["aborted","failed"] {
            let work=[row("lead",terminal,"working")]
            precondition(book.observe(work) && book.pendingConversations(work)==2)
            let ended=[row("lead",terminal,terminal)]
            precondition(book.observe(ended) && book.pendingConversations(ended)==3)
        }
        precondition(book.archive("lead/four") && !book.sign("lead/four"))
        precondition(book.unread==2 && book.pendingConversations([])==2 && book.credits==60)
        precondition(book.parcels.count==6)

        // Pre-studio save, with an out-of-order receipt. A later timestamp
        // cannot be acknowledged even if it appears behind the anchor.
        let legacy="""
        {"credits":30,"lamp":false,"observed":[],"parcels":[
          {"id":"old","turn":"anchor","at":20,"assistants":0,"read":false},
          {"id":"old","turn":"newer","at":30,"assistants":2,"read":false},
          {"id":"old","turn":"older","at":10,"assistants":1,"read":false}]}
        """
        try Data(legacy.utf8).write(to:url)
        book=try StudioBook.load(url)
        precondition(book.archive("old/anchor") && !book.archive("old/anchor"))
        precondition(book.parcels.map(\.read)==[true,false,true])
        precondition(book.pendingConversations([])==1 && book.unread==1 && book.credits==30)
        print("PASS explicit archive boundary, equal-time race, per-thread badge, single receipt, legacy history and restart")
    }
}
