import Foundation

// Dispatch receipts use the same identities as the activity feed. A bare
// UUID belongs to Codex. Harness uses turn numbers, Antigravity uses the
// user input step (including 0), and Cindy uses message IDs.
enum DispatchProvider: String, Codable, CaseIterable {
    case codex, deepseek, cindy, antigravity

    func validThread(_ thread:String) -> Bool {
        switch self {
        case .codex: return UUID(uuidString:thread) != nil
        case .antigravity:
            let prefix=rawValue+":"
            guard thread.hasPrefix(prefix),let id=UUID(uuidString:String(thread.dropFirst(prefix.count))) else {return false}
            return thread==prefix+id.uuidString.lowercased()
        case .deepseek, .cindy:
            return thread.range(of:"^"+rawValue+#":[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
        }
    }
    func validTurn(_ turn:String, in thread:String, after previous:String="") -> Bool {
        guard turn != previous,validThread(thread) else {return false}
        switch self {
        case .codex: return UUID(uuidString:turn) != nil
        case .deepseek, .antigravity:
            guard let n=Int(turn), n>=0, n<=9_007_199_254_740_991, String(n)==turn,
                  self != .antigravity || n<=Int32.max else {return false}
            return previous.isEmpty || (Int(previous).map { n > $0 } ?? false)
        case .cindy:
            // CindySource represents a subagent using its run ID for both fields.
            return thread != "cindy:"+turn &&
                turn.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
        }
    }
}

// Persist room display names, identifiers, timestamps and economy state.
// Paths and activity text stay outside the ledger.
struct Parcel: Codable {
    var id: String
    var turn: String
    var at: Double
    var assistants: Int
    var read = false
    var studio: String? = nil
    var provider: String? = nil
    // User-chosen local label only. Never derive persistent labels from a transcript.
    var archiveLabel: String? = nil
    var key: String { id + "/" + turn }
    var json: [String:Any] {
        var row:[String:Any] = ["id":id,"turn":turn,"at":at,"assistants":assistants,"read":read,"key":key,"studio":studio ?? "", "source":provider ?? "codex"]
        row["archiveLabel"]=archiveLabel
        return row
    }
}

// Encodes as a plain {normalizedConversationID: 0...4} dictionary. A damaged
// appearance must not prevent loading the user's receipts and credit balance.
private struct StaffLooks: Codable {
    private static let choices=0..<5
    private(set) var slots=[String:Int]()
    private var needsRepair=false
    private struct Entry: Decodable {
        let slot:Int?
        init(from decoder:Decoder) { slot=try? decoder.singleValueContainer().decode(Int.self) }
    }
    init() {}
    init(from decoder:Decoder) {
        guard let saved=try? [String:Entry](from:decoder) else { needsRepair=true; return }
        for (id,entry) in saved {
            if let slot=entry.slot,Self.choices.contains(slot),Self.valid(id) { slots[id]=slot }
            else { needsRepair=true }
        }
    }
    func encode(to encoder:Encoder) throws { try slots.encode(to:encoder) }

    fileprivate static func valid(_ id:String)->Bool {
        !id.isEmpty && !id.contains("/") && !id.contains("\\") && !id.contains(where: \.isWhitespace)
    }
    private static func source(_ id:String)->String {
        guard let colon=id.firstIndex(of:":") else { return "codex" }
        return String(id[..<colon])
    }
    private struct Group: Hashable {
        let source:String
        let studio:String
    }
    private struct Member {
        let id:String
        let lead:String
        let group:Group
        let priority:Int // active, awaiting review, then historical
        var order:(Int,String,Int,String) { (priority,lead,id==lead ? 0:1,id) }
    }

    mutating func assign(_ rows:[[String:Any]],parcels:[Parcel],badges:[String:Int])->Bool {
        var crew=[String:Member]()
        for row in rows {
            guard let state=row["state"] as? String,state=="working" || state=="waiting",
                  let id=row["id"] as? String,Self.valid(id),let parent=row["parent"] as? String,
                  let turn=row["turn"] as? String,!turn.isEmpty else {continue}
            let group=Group(source:Self.source(id),studio:row["studio"] as? String ?? "")
            crew[id]=Member(id:id,lead:parent.isEmpty ? id : parent,group:group,priority:0)
        }
        // Newest first. Multiple outstanding rounds reserve only one look.
        for p in parcels where !p.read && crew[p.id]==nil && Self.valid(p.id) {
            let group=Group(source:Self.source(p.id),studio:p.studio ?? "")
            crew[p.id]=Member(id:p.id,lead:p.id,group:group,priority:1)
        }
        // Only the ledger can introduce a historical identity. A terminal
        // snapshot of an unseen conversation is never a hiring event.
        func history(_ id:String) {
            guard slots[id]==nil,crew[id]==nil,Self.valid(id) else {return}
            let group=Group(source:Self.source(id),studio:"")
            crew[id]=Member(id:id,lead:id,group:group,priority:2)
        }
        for p in parcels where p.read { history(p.id) }
        for id in badges.keys { history(id) }

        let newcomers=crew.values.filter { slots[$0.id]==nil }.sorted { $0.order<$1.order }
        let repaired=needsRepair
        needsRepair=false
        guard !newcomers.isEmpty else { return repaired }

        let empty=Array(repeating:0,count:Self.choices.count)
        var room=[Group:[Int]](),meeting=[String:[Int]](),platform=[String:[Int]]()
        func reserve(_ p:Member,_ slot:Int) {
            guard p.priority<2 else {return}
            room[p.group,default:empty][slot]+=1
            meeting[p.lead,default:empty][slot]+=1
        }
        // Reserve returning workers before processing any new arrival, even
        // when the first row in this poll belongs to a newcomer.
        for (id,slot) in slots {
            platform[Self.source(id),default:empty][slot]+=1
            if let p=crew[id] { reserve(p,slot) }
        }
        for p in newcomers {
            let local=room[p.group] ?? empty,table=meeting[p.lead] ?? empty
            let total=platform[p.group.source] ?? empty
            let slot=Self.choices.min { (local[$0],table[$0],total[$0],$0)<(local[$1],table[$1],total[$1],$1) }!
            slots[p.id]=slot
            platform[p.group.source,default:empty][slot]+=1
            reserve(p,slot)
        }
        return true
    }
}

struct StudioBook: Codable {
    private static func localDay(_ time:Double) -> Int? {
        guard time.isFinite else { return nil }
        var calendar=Calendar(identifier:.gregorian)
        calendar.timeZone = .current
        let date=calendar.dateComponents([.year,.month,.day],from:Date(timeIntervalSince1970:time))
        guard let year=date.year, let month=date.month, let day=date.day else { return nil }
        return year*10000 + month*100 + day
    }

    private struct Social: Codable {
        static let prices=["cafe":60,"roof":90,"games":150,"spa":180]
        static let free:Set<String> = ["chat","meal","cheer"]
        static let cast=Set(["codex","antigravity","cindy","deepseek"].flatMap { source in
            (0..<5).map { "cast:\(source):\($0)" }
        })
        struct Activity: Codable, Equatable {
            let day:Int
            let kind:String
        }
        struct Bond: Codable {
            let a:String
            let b:String
            // At most five entries. Keeping the day of each point prevents
            // duplicates even if the local clock crosses midnight twice.
            var activities=[Activity]()
        }
        var rooms=[String]()
        var bonds=[Bond]()
    }
    private var social:Social?

    // A print stores its own cast and lighting. A later roster refresh or
    // outfit reassignment must not alter the pictures in the cabinet.
    private struct Polaroid: Codable {
        struct Subject: Codable, Equatable {
            let id, name, source:String
            let style:Int
            var valid:Bool {
                StaffLooks.valid(id) && !name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty &&
                name.count<=80 && !name.contains(where:{ $0.isNewline }) &&
                Social.cast.contains("cast:\(source):\(style)")
            }
            var json:[String:Any] { ["id":id,"name":name,"style":style,"source":source] }
        }
        let id, room, phase, weather:String
        let a,b:Subject
        let cute, manual:Bool
        var day:Int?
        var at:Double?
        var json:[String:Any] {
            ["id":id,"room":room,"phase":phase,"weather":weather,"a":a.json,"b":b.json,
             "cute":cute,"manual":manual,"day":day ?? 0,"at":at ?? 0]
        }
        var sameDisplayName:Bool {
            a.name.trimmingCharacters(in:.whitespacesAndNewlines) == b.name.trimmingCharacters(in:.whitespacesAndNewlines)
        }
        var sameAppearance:Bool {
            a.source==b.source && a.style==b.style
        }
        func samePair(_ shot:Self)->Bool {
            (a.id==shot.a.id && b.id==shot.b.id) || (a.id==shot.b.id && b.id==shot.a.id)
        }
        func sameNames(_ shot:Self)->Bool {
            let x=a.name.trimmingCharacters(in:.whitespacesAndNewlines), y=b.name.trimmingCharacters(in:.whitespacesAndNewlines)
            let sx=shot.a.name.trimmingCharacters(in:.whitespacesAndNewlines), sy=shot.b.name.trimmingCharacters(in:.whitespacesAndNewlines)
            return (x==sx && y==sy) || (x==sy && y==sx)
        }
        func sameLooks(_ shot:Self)->Bool {
            (a.source==shot.a.source && a.style==shot.a.style && b.source==shot.b.source && b.style==shot.b.style) ||
            (a.source==shot.b.source && a.style==shot.b.style && b.source==shot.a.source && b.style==shot.a.style)
        }
        func sameCouple(_ shot:Self)->Bool {
            samePair(shot) || sameNames(shot) || sameLooks(shot)
        }
        func matches(_ shot:Self)->Bool {
            sameCouple(shot) && (day==shot.day || room==shot.room)
        }
    }
    // Optional for pre-album saves. The original order is the accession number.
    private var polaroids:[Polaroid]?

    enum PhotoResult { case saved, duplicate, invalid, unavailable }
    mutating func collectPhoto(_ value:String, busy:Set<String> = [], at time:Double=Date().timeIntervalSince1970) -> PhotoResult {
        guard value.utf8.count<=8192,
              var shot=try? JSONDecoder().decode(Polaroid.self,from:Data(value.utf8)),
              UUID(uuidString:shot.id) != nil, shot.a.valid, shot.b.valid, shot.a.id != shot.b.id,
              !shot.sameDisplayName, !shot.sameAppearance,
              let room=Floor(rawValue:shot.room),floorAvailable(room),
              ["dawn","day","sunset","night"].contains(shot.phase),
              ["clear","rain","snow"].contains(shot.weather),let day=Self.localDay(time) else { return .invalid }
        for subject in [shot.a,shot.b] where subject.id.hasPrefix("story:") {
            guard let actor=Self.storyActors.first(where:{$0["id"] as? String==subject.id}),
                  actor["name"] as? String==subject.name,actor["source"] as? String==subject.source,
                  actor["style"] as? Int==subject.style else {return .invalid}
        }
        let a="employee:"+shot.a.id,b="employee:"+shot.b.id
        guard canSocialize(a,busy:busy),canSocialize(b,busy:busy),
              social?.bonds.contains(where:{ $0.a==min(a,b) && $0.b==max(a,b) && $0.activities.count>=5 })==true
        else { return .unavailable }
        shot.day=day;shot.at=time
        if polaroids?.contains(where:{ $0.id==shot.id || (!shot.manual && $0.matches(shot)) })==true { return .duplicate }
        if !shot.manual {
            let autoCount=polaroids?.filter { !$0.manual && $0.sameCouple(shot) }.count ?? 0
            if autoCount>=2 { return .duplicate }
        }
        if polaroids==nil { polaroids=[] }
        polaroids?.append(shot)
        return .saved
    }

    enum PhotoDeleteResult { case removed, protected, notFound }
    mutating func deletePhoto(_ id:String) -> PhotoDeleteResult {
        guard let index=polaroids?.firstIndex(where:{ $0.id==id }), let target=polaroids?[index] else { return .notFound }
        let isStoryShot = target.manual && target.room=="spa" && Set([target.a.id,target.b.id])==Self.storyIDs
        if isStoryShot && story?.chapter==4 {
            let others=polaroids?.filter { $0.id != id && $0.manual && $0.room=="spa" && Set([$0.a.id,$0.b.id])==Self.storyIDs }.count ?? 0
            if others==0 { return .protected }
        }
        polaroids?.remove(at:index)
        return .removed
    }

    private mutating func sanitizePolaroids() {
        guard let existing=polaroids, !existing.isEmpty else { return }
        var kept=[Polaroid]()
        for shot in existing {
            guard shot.a.id != shot.b.id, !shot.sameDisplayName, !shot.sameAppearance else { continue }
            if !shot.manual {
                if kept.contains(where:{ $0.matches(shot) }) { continue }
                if kept.filter({ !$0.manual && $0.sameCouple(shot) }).count>=2 { continue }
            }
            kept.append(shot)
        }
        polaroids=kept
    }


    // Company purchases stay with the floor when projects rotate out.
    private struct Leisure: Codable {
        static let catPrice=60, gardenPrice=120, maxCatDays=7, maxGardenDays=15
        static let scopePrice=80, grillPrice=80
        var scope:Bool?
        var grill:Bool?
        var cat=false
        var catBoughtAt:Double?
        var catDeliveryDays:Set<Int>?
        var catName:String?
        var gardenBoughtAt:Double?
        var style="wisteria"
        var deliveryDays=Set<Int>()

        var json:[String:Any] {
            ["cat":cat, "catDays":catDeliveryDays?.count ?? 0, "catName":catName ?? "年糕",
             "scope":scope ?? false, "scopePrice":Self.scopePrice,
             "grill":grill ?? false, "grillPrice":Self.grillPrice,
             "garden":gardenBoughtAt != nil, "style":style,
             "days":deliveryDays.count, "catPrice":Self.catPrice, "gardenPrice":Self.gardenPrice]
        }

        mutating func recordDelivery(at time:Double) {
            // A delayed receipt can arrive after purchase or out of order.
            let growCat = cat && time >= (catBoughtAt ?? .infinity) && (catDeliveryDays?.count ?? 0)<Self.maxCatDays
            let growGarden = time >= (gardenBoughtAt ?? .infinity) && deliveryDays.count<Self.maxGardenDays
            guard growCat || growGarden, let key=StudioBook.localDay(time) else { return }
            if growGarden { deliveryDays.insert(key) }
            if growCat {
                if catDeliveryDays==nil { catDeliveryDays=[] }
                catDeliveryDays?.insert(key)
            }
        }
    }
    private var leisure:Leisure?
    var hasCustomCatName:Bool { leisure?.catName != nil }

    // Generated by scripts/backdrops.cjs from the renderer catalogue.
    static let backdrops:[(id:String,price:Int)] = [("city",0),("sea",60),("mountain",90),("orbit",150)]

    struct MusicAlbum {
        let id: String
        let title: String
        let tracks: [String]
        let requiredAlbum: String?
    }
    static let musicAlbums: [MusicAlbum] = [
        MusicAlbum(id:"album1", title:"专辑一 · 霓虹夜班 Vol.1", tracks:["lofi","piano","drift","cafe","neon"], requiredAlbum:nil),
        MusicAlbum(id:"album2", title:"专辑二 · 像素假日 Vol.2", tracks:["rainy","harbor","arcade","onsen","dawn"], requiredAlbum:"album1")
    ]
    static let musicTrackIDs: [String] = musicAlbums.flatMap(\.tracks)
    static func musicAlbum(forTrack id:String) -> MusicAlbum? {
        musicAlbums.first { $0.tracks.contains(id) }
    }
    static func isMusicAlbumUnlocked(_ albumId:String, owned:Set<String>) -> Bool {
        guard let album = musicAlbums.first(where:{ $0.id == albumId }) else { return false }
        guard let required = album.requiredAlbum,
              let previous = musicAlbums.first(where:{ $0.id == required }) else { return true }
        return !previous.tracks.isEmpty && previous.tracks.allSatisfy { owned.contains($0) }
    }

    // Permanent unlocks are independent of what is selected. The original
    // cat keeps its name, growth and purchase receipt in Leisure.
    private struct Life: Codable {
        static let cats:Set<String> = ["orange","tux","cream","smoke","calico","snowball","tabby","lihua","maine","cindy"]
        static let prices=["tux":40,"cream":60,"smoke":80,"calico":110,"snowball":140,"tabby":180,"lihua":200,"maine":220,"cindy":240,
                           "rain":30,"snow":60,
                           "lofi":30,"piano":50,"drift":80,"cafe":100,"neon":120,
                           "rainy":100,"harbor":120,"arcade":140,"onsen":160,"dawn":180]
            .merging(StudioBook.backdrops.dropFirst().map { ($0.id,$0.price) }) { original,_ in original }
        static let options=["weather":["clear","rain","snow"],"backdrop":StudioBook.backdrops.map(\.id),
                            "music":[""]+StudioBook.musicTrackIDs]
        var owned=Set<String>()
        var roof=[String](), work=[String]()
        var weather="clear", backdrop=StudioBook.backdrops[0].id, music=""

        enum CodingKeys:String,CodingKey { case owned, roof, work, weather, backdrop, music }
        private struct Item: Decodable {
            let id:String?
            init(from decoder:Decoder) { id=try? decoder.singleValueContainer().decode(String.self) }
        }
        init() {}
        init(from decoder:Decoder) {
            // Recover individual fields. A broken preference must never
            // discard other purchases, archived work or the credit balance.
            guard let data=try? decoder.container(keyedBy:CodingKeys.self) else {return}
            func list(_ key:CodingKeys) -> [String] {
                (try? data.decode([Item].self,forKey:key).compactMap(\.id)) ?? []
            }
            owned=Set(list(.owned).filter { $0=="orange" || Self.prices[$0] != nil })
            var available=owned.intersection(Self.cats)
            func placed(_ key:CodingKeys)->[String] {
                var ids=[String]()
                for id in list(key) where ids.count<3 && available.remove(id) != nil {ids.append(id)}
                return ids
            }
            roof=placed(.roof)
            work=placed(.work)
            func selection(_ key:CodingKeys,_ fallback:String)->String {
                guard let id=try? data.decode(String.self,forKey:key), owned.contains(id),
                      Self.options[key.rawValue]?.contains(id)==true else {return fallback}
                return id
            }
            weather=selection(.weather,weather)
            backdrop=selection(.backdrop,backdrop)
            music=selection(.music,music)
        }
        var json:[String:Any] {
            let albums:[[String:Any]] = StudioBook.musicAlbums.map { album in
                let ownedCount = album.tracks.filter { owned.contains($0) }.count
                return [
                    "id": album.id,
                    "title": album.title,
                    "unlocked": StudioBook.isMusicAlbumUnlocked(album.id, owned:owned),
                    "complete": !album.tracks.isEmpty && ownedCount == album.tracks.count,
                    "owned": ownedCount,
                    "total": album.tracks.count,
                    "tracks": album.tracks,
                    "comingSoon": album.tracks.isEmpty
                ]
            }
            return ["owned":owned.sorted(),"roof":roof,"work":work,"prices":Self.prices,
                    "weather":weather,"backdrop":backdrop,"music":music,"albums":albums]
        }
    }
    private var life:Life?
    // Campaign progress is separate from real deliveries and from the shop.
    // A command can advance only the currently persisted scene. Rewards are
    // fixed here, never supplied by the web page, and commit with progress.
    static let storyChapterCount = 6
    private struct StoryProgress: Codable {
        var initialized=false, welcome=false, enrolled=false, noticeShown=false
        var route="", completed=0, chapter=0, step=0, firstRoom="", starterCredits=0
        var schemaVersion=2
        var choices=[String:String]()
        enum CodingKeys:String,CodingKey { case initialized,welcome,enrolled,noticeShown,route,completed,chapter,step,firstRoom,choices,starterCredits,schemaVersion }
        init() {}
        init(from decoder:Decoder) {
            guard let c=try? decoder.container(keyedBy:CodingKeys.self) else {return}
            initialized=(try? c.decode(Bool.self,forKey:.initialized)) ?? false
            starterCredits=(try? c.decode(Int.self,forKey:.starterCredits))==20 ? 20 : 0
            welcome=(try? c.decode(Bool.self,forKey:.welcome)) ?? false
            noticeShown=(try? c.decode(Bool.self,forKey:.noticeShown)) ?? false
            let savedRoute=(try? c.decode(String.self,forKey:.route)) ?? ""
            route=["work","wander","close"].contains(savedRoute) ? savedRoute : ""
            let savedSchema=(try? c.decode(Int.self,forKey:.schemaVersion)) ?? 1
            let rawDone=(try? c.decode(Int.self,forKey:.completed)) ?? 0
            let done:Int
            if savedSchema < 2 {
                // Migrate legacy 4-act (or 8-chapter) progress to 6-act smoothly:
                // legacy completed 4 (finished old campaign) becomes completed 6 with all 6 acts replayable.
                switch rawDone {
                case 0: done=0
                case 1: done=1
                case 2: done=3
                case 3: done=4
                case 4...8: done=StudioBook.storyChapterCount
                default: done=0
                }
            } else {
                done=(0...StudioBook.storyChapterCount).contains(rawDone) ? rawDone : ((StudioBook.storyChapterCount+1)...8).contains(rawDone) ? StudioBook.storyChapterCount : 0
            }
            completed=done
            schemaVersion=2
            let room=(try? c.decode(String.self,forKey:.firstRoom)) ?? ""
            firstRoom=["cat","cafe"].contains(room) ? room : ""
            let current=(try? c.decode(Int.self,forKey:.chapter)) ?? 0
            let node=(try? c.decode(Int.self,forKey:.step)) ?? 0
            if savedSchema >= 2 && completed<StudioBook.storyChapterCount && current==completed+1 && (0...4).contains(node) {
                chapter=current;step=node
            } else if savedSchema < 2 && current > 0 && completed < StudioBook.storyChapterCount {
                let mapped = current==1 ? 1 : current==2 ? 3 : current==3 ? 4 : 6
                if mapped == completed+1 && (0...4).contains(node) { chapter=mapped; step=node }
            }
            // A damaged branch must restart its plan, not award both rooms.
            if chapter==1 && step>=2 && firstRoom.isEmpty {step=1}
            enrolled=((try? c.decode(Bool.self,forKey:.enrolled)) ?? false) || chapter>0 || completed>0
            if let saved=try? c.decode([String:String].self,forKey:.choices) {
                choices=saved.filter { entry in
                    entry.key.range(of:#"^[1-6]:[0-4]$"#,options:.regularExpression) != nil &&
                    entry.value.range(of:#"^[A-Za-z0-9_-]{1,64}$"#,options:.regularExpression) != nil
                }
            }
        }
        var json:[String:Any] {
            ["version":2,"initialized":initialized,"welcome":welcome,"enrolled":enrolled,
             "noticeShown":noticeShown,"route":route,"completed":completed,"chapter":chapter,
             "step":step,"firstRoom":firstRoom,"choices":choices,"starterCredits":starterCredits,
             "actors":enrolled ? StudioBook.storyActors : []]
        }
    }
    private var story:StoryProgress?
    private var activeDays:Set<Int>?
    private var dailyClaims:[String:[String]]?
    private struct Metrics: Codable {
        var maxDailyTokens:Int = 0
        var maxTaskDurationSec:Int = 0
        var hasNightDelivery:Bool = false
        var nightDeliveries:Int = 0
        var claimedTrophies:[String] = []
        enum CodingKeys:String,CodingKey { case maxDailyTokens,maxTaskDurationSec,hasNightDelivery,nightDeliveries,claimedTrophies }
        init() {}
        init(from decoder:Decoder) {
            guard let c=try? decoder.container(keyedBy:CodingKeys.self) else { return }
            maxDailyTokens=(try? c.decode(Int.self,forKey:.maxDailyTokens)) ?? 0
            maxTaskDurationSec=(try? c.decode(Int.self,forKey:.maxTaskDurationSec)) ?? 0
            hasNightDelivery=(try? c.decode(Bool.self,forKey:.hasNightDelivery)) ?? false
            nightDeliveries=(try? c.decode(Int.self,forKey:.nightDeliveries)) ?? (hasNightDelivery ? 1 : 0)
            claimedTrophies=(try? c.decode([String].self,forKey:.claimedTrophies)) ?? []
        }
        func json(nightCount:Int) -> [String:Any] {
            ["maxDailyTokens":maxDailyTokens,"maxTaskDurationSec":maxTaskDurationSec,
             "hasNightDelivery":hasNightDelivery || nightCount > 0,
             "nightDeliveries":max(nightDeliveries, nightCount),
             "claimedTrophies":claimedTrophies]
        }
    }
    private var metrics:Metrics?
    static let storyIDs:Set<String> = ["story:che","story:man"]
    static let storyActors:[[String:Any]] = [
        ["id":"story:che","name":"小澈","source":"codex","style":0,"hobby":"cat"],
        ["id":"story:man","name":"小满","source":"cindy","style":1,"hobby":"ramen"]
    ]
    enum StoryResult:String { case updated, unchanged, invalid, stale, unavailable }
    private struct StoryCommand:Decodable {
        let op:String
        let chapter:Int?
        let step:Int?
        let choice:String?
    }
    mutating func storyAction(_ value:String,at time:Double=Date().timeIntervalSince1970)->StoryResult {
        guard time.isFinite, value.utf8.count<=512,
              value.range(of:#",\s*[}\]]\s*$"#,options:.regularExpression)==nil,
              let object=try? JSONSerialization.jsonObject(with:Data(value.utf8)) as? [String:Any],
              Set(object.keys).isSubset(of:["op","chapter","step","choice"]),
              let q=try? JSONDecoder().decode(StoryCommand.self,from:Data(value.utf8)) else {return .invalid}
        // Reject duplicate keys rather than relying on JSONDecoder's last value.
        let re=try! NSRegularExpression(pattern:#""(?:op|chapter|step|choice)"\s*:"#)
        guard re.numberOfMatches(in:value,range:NSRange(value.startIndex...,in:value))==object.count else {return .invalid}
        if let choice=q.choice,choice.range(of:#"^[A-Za-z0-9_-]{1,64}$"#,options:.regularExpression)==nil {return .invalid}
        var state=story ?? StoryProgress()
        switch q.op {
        case "bootstrap":
            guard object.count==1 else {return .invalid}
            guard !state.initialized else {return .unchanged}
            state.initialized=true
            storyGrantLife("lofi")
        case "preference":
            guard object.count==2,let choice=q.choice,["work","wander","close"].contains(choice) else {return .invalid}
            guard !state.welcome || state.route != choice else {return .unchanged}
            state.welcome=true;state.route=choice
        case "notice":
            guard object.count==1 else {return .invalid}
            guard !state.noticeShown else {return .unchanged}
            state.noticeShown=true
        case "begin":
            guard object.count==2,let chapter=q.chapter,(1...Self.storyChapterCount).contains(chapter) else {return .invalid}
            if state.chapter==chapter {return .unchanged}
            guard state.chapter==0,chapter==state.completed+1 else {return .stale}
            guard canBeginStory(chapter) else {return .unavailable}
            state.chapter=chapter;state.step=0;state.enrolled=true
        case "advance":
            guard object.count==3 || object.count==4,let chapter=q.chapter,let step=q.step,
                  (1...Self.storyChapterCount).contains(chapter),(0...3).contains(step) else {return .invalid}
            guard state.chapter==chapter,state.step==step,chapter==state.completed+1 else {return .stale}
            if chapter==1 && step==1 {
                guard let choice=q.choice,["cat","cafe"].contains(choice) else {return .invalid}
                state.firstRoom=choice
            }
            if let choice=q.choice {state.choices["\(chapter):\(step)"]=choice}
            if step==1 {
                storyGrantChapter(chapter,firstRoom:state.firstRoom,at:time)
                if chapter==2 {storyBond(atLeast:2,chapter:chapter,at:time)}
                if chapter==3 {storyBond(atLeast:3,chapter:chapter,at:time)}
                if chapter==6 {storyBond(atLeast:5,chapter:chapter,at:time)}
            }
            state.step+=1
        case "complete":
            guard object.count==3,let chapter=q.chapter,q.step==4,(1...Self.storyChapterCount).contains(chapter) else {return .invalid}
            if state.completed>=chapter {return .unchanged}
            guard state.chapter==chapter,state.step==4,chapter==state.completed+1 else {return .stale}
            if chapter==4 {
                let pieces=decor?.layout["garden"] ?? [:]
                guard (pieces["4"] ?? 0)>0,(pieces["6"] ?? 0)>0 else {return .unavailable}
            }
            if chapter==6 {
                guard polaroids?.contains(where:{ $0.manual && $0.room=="spa" && Set([$0.a.id,$0.b.id])==Self.storyIDs })==true else {return .unavailable}
            }
            if chapter==1 {storyBond(atLeast:1,chapter:chapter,at:time)}
            if chapter==4 {storyBond(atLeast:4,chapter:chapter,at:time)}
            state.completed=chapter;state.chapter=0;state.step=0
        default:return .invalid
        }
        story=state
        return .updated
    }
    private mutating func storyGrantLife(_ id:String) {
        var state=currentLife
        state.owned.insert(id)
        life=state
    }
    private mutating func storyGrantFacility(_ id:String,at time:Double) {
        if Social.prices[id] != nil {
            if social==nil {social=Social()}
            if social?.rooms.contains(id) != true {social?.rooms.append(id)}
            return
        }
        var state=leisure ?? Leisure()
        switch id {
        case "cat":
            if !state.cat {state.cat=true;state.catBoughtAt=time}
        case "pond":
            if state.gardenBoughtAt==nil {state.gardenBoughtAt=time}
        case "scope":state.scope=true
        case "grill":state.grill=true
        default:return
        }
        leisure=state
        // Persist the same original-cat initialization as a shop purchase.
        life=currentLife
    }
    private mutating func storyGrantFurniture(_ room:Floor,_ item:Int) {
        guard floorAvailable(room) else {return}
        var state=decor ?? Decor()
        let key=room.rawValue,id=String(item)
        var pieces=state.layout[key] ?? [:]
        guard pieces[id]==nil else {return} // Owned but stored remains stored.
        let slot=item<=3 ? 1 : (1...room.slots).first { candidate in
            !pieces.contains { (Int($0.key) ?? 0)>3 && $0.value==candidate }
        } ?? 0
        pieces[id]=slot
        state.layout[key]=pieces
        decor=state
    }
    private var storyEarnedCredits:Int {
        max(parcels.count * 10, credits)
    }
    var activeDayCount:Int {
        var days=activeDays ?? []
        for p in parcels { if let d=Self.localDay(p.at) { days.insert(d) } }
        return days.count
    }
    private var hasLitFloorEffect:Bool {
        let layout=decor?.layout ?? [:]
        return layout.values.contains { pieces in
            pieces.filter { (Int($0.key) ?? 0) > 3 && $0.value > 0 }.count >= 3
        }
    }
    private var hasCustomAmbience:Bool {
        let owned=currentLife.owned
        return owned.contains("rain") || owned.contains("snow") || owned.contains("sea") || owned.contains("mountain") || owned.contains("orbit")
    }
    func canBeginStory(_ chapter:Int)->Bool {
        switch chapter {
        case 1: return true
        case 2: return hasLitFloorEffect || storyEarnedCredits >= 50
        case 3: return (leisure?.cat == true && social?.rooms.contains("cafe") == true && activeDayCount >= 2) || storyEarnedCredits >= 100
        case 4: return ((social?.rooms.contains("roof") == true || leisure?.gardenBoughtAt != nil) && activeDayCount >= 3) || storyEarnedCredits >= 180
        case 5: return ((social?.rooms.contains("games") == true || hasCustomAmbience) && activeDayCount >= 5) || storyEarnedCredits >= 280
        case 6: return (activeDayCount >= 7 && (story?.completed ?? 0) >= 5) || storyEarnedCredits >= 400
        default: return false
        }
    }
    private var storyFirstRoomChosen:Bool {
        let room=story?.firstRoom ?? ""
        return room=="cat" || room=="cafe"
    }
    func isStoryExclusiveFacility(_ id:String)->Bool {
        switch id {
        case "grill","scope","spa": return true
        case "cat","cafe": return !storyFirstRoomChosen
        default: return false
        }
    }
    private func isStoryExclusiveFurniture(_ room:Floor,_ item:Int)->Bool {
        room == .garden && (item==4 || item==6)
    }
    private mutating func storyGrantChapter(_ chapter:Int,firstRoom:String,at time:Double) {
        switch chapter {
        case 1:
            storyGrantFacility(firstRoom,at:time)
            storyGrantFurniture(firstRoom=="cat" ? .cat : .cafe,4)
        case 2:
            credits += 30
        case 3:
            storyGrantFacility("grill",at:time)
        case 4:
            storyGrantFacility("scope",at:time)
            storyGrantFurniture(.garden,4);storyGrantFurniture(.garden,6)
        case 5:
            let owned=currentLife.owned
            if !owned.contains("rain") { storyGrantLife("rain") }
            else if !owned.contains("piano") { storyGrantLife("piano") }
            else { credits += 30 }
        case 6:
            storyGrantFacility("spa",at:time)
        default:break
        }
    }

    enum DailyClaimResult: Equatable { case claimed(Int), alreadyClaimed, requirementNotMet, invalid }
    mutating func claimDailyTask(_ id:String, at time:Double=Date().timeIntervalSince1970) -> DailyClaimResult {
        let rewards=["work":10,"rest":5,"space":5]
        guard let reward=rewards[id], let today=Self.localDay(time) else { return .invalid }
        let key=String(today)
        var claims=dailyClaims ?? [:]
        if claims[key]?.contains(id) == true { return .alreadyClaimed }
        if id=="work" {
            let workedToday=parcels.contains { Self.localDay($0.at) == today }
            guard workedToday else { return .requirementNotMet }
        }
        var list=claims[key] ?? []
        list.append(id)
        claims[key]=list
        // Keep only the most recent 7 days of claim keys.
        let keep=claims.keys.sorted().suffix(7)
        dailyClaims=claims.filter { keep.contains($0.key) }
        if activeDays==nil { activeDays=[] }
        activeDays?.insert(today)
        credits += reward
        return .claimed(reward)
    }

    @discardableResult mutating func recordUsageMetrics(maxDailyTokens:Int) -> Bool {
        guard maxDailyTokens > 0 else { return false }
        var m=metrics ?? Metrics()
        guard maxDailyTokens > m.maxDailyTokens else { return false }
        m.maxDailyTokens=maxDailyTokens
        metrics=m
        return true
    }

    private var nightDeliveryCount:Int {
        let fromParcels=parcels.reduce(0) { count, p in
            guard p.at.isFinite else { return count }
            let h=Calendar.current.component(.hour,from:Date(timeIntervalSince1970:p.at))
            return count + ((h >= 23 || h < 5) ? 1 : 0)
        }
        let m=metrics ?? Metrics()
        return max(m.nightDeliveries, m.hasNightDelivery ? 1 : 0, fromParcels)
    }

    private var openFloorCount:Int {
        1 + (leisure?.cat == true ? 1 : 0) +
        (social?.rooms.contains("cafe") == true ? 1 : 0) +
        (social?.rooms.contains("games") == true ? 1 : 0) +
        (social?.rooms.contains("spa") == true ? 1 : 0)
    }

    private static let legacyTrophyAlias:[String:String] = [
        "night_owl":"night_1",
        "multi_ai":"multi_2",
        "full_house":"tower_4"
    ]

    private func canonicalTrophyID(_ id:String) -> String {
        Self.legacyTrophyAlias[id] ?? id
    }

    private func trophySatisfied(_ id:String) -> Bool {
        let m=metrics ?? Metrics()
        let providers=Set(parcels.map { $0.provider ?? "codex" })
        let nights=nightDeliveryCount
        let floors=openFloorCount
        switch canonicalTrophyID(id) {
        case "tok_1": return m.maxDailyTokens >= 100_000
        case "tok_2": return m.maxDailyTokens >= 1_000_000
        case "tok_3": return m.maxDailyTokens >= 5_000_000
        case "tok_4": return m.maxDailyTokens >= 20_000_000
        case "dur_1": return m.maxTaskDurationSec >= 180
        case "dur_2": return m.maxTaskDurationSec >= 600
        case "dur_3": return m.maxTaskDurationSec >= 1800
        case "dur_4": return m.maxTaskDurationSec >= 3600
        case "del_1": return parcels.count >= 1
        case "del_2": return parcels.count >= 10
        case "del_3": return parcels.count >= 50
        case "del_4": return parcels.count >= 100
        case "night_1": return nights >= 1
        case "night_2": return nights >= 5
        case "night_3": return nights >= 15
        case "night_4": return nights >= 30
        case "multi_1": return providers.count >= 1
        case "multi_2": return providers.count >= 2
        case "multi_3": return providers.count >= 3
        case "multi_4": return providers.count >= 4
        case "tower_1": return floors >= 2
        case "tower_2": return floors >= 3
        case "tower_3": return floors >= 4
        case "tower_4": return floors >= 5
        default: return false
        }
    }

    enum TrophyClaimResult: Equatable { case claimed(Int), alreadyClaimed, locked, invalid }
    mutating func claimTrophy(_ id:String) -> TrophyClaimResult {
        let canonical=canonicalTrophyID(id)
        let valid:Set<String> = [
            "tok_1","tok_2","tok_3","tok_4",
            "dur_1","dur_2","dur_3","dur_4",
            "del_1","del_2","del_3","del_4",
            "night_1","night_2","night_3","night_4",
            "multi_1","multi_2","multi_3","multi_4",
            "tower_1","tower_2","tower_3","tower_4"
        ]
        guard valid.contains(canonical) else { return .invalid }
        var m=metrics ?? Metrics()
        let claimedSet=Set(m.claimedTrophies.map(canonicalTrophyID))
        if claimedSet.contains(canonical) { return .alreadyClaimed }
        guard trophySatisfied(canonical) else { return .locked }
        m.claimedTrophies.append(canonical)
        metrics=m
        credits += 10
        return .claimed(10)
    }
    private mutating func storyBond(atLeast target:Int,chapter:Int,at time:Double) {
        guard let day=Self.localDay(time) else {return}
        if social==nil {social=Social()}
        let a="employee:story:che",b="employee:story:man"
        if social?.bonds.contains(where:{$0.a==a && $0.b==b}) != true {
            social?.bonds.append(Social.Bond(a:a,b:b))
        }
        guard let i=social?.bonds.firstIndex(where:{$0.a==a && $0.b==b}) else {return}
        while let count=social?.bonds[i].activities.count,count<min(target,5) {
            social?.bonds[i].activities.append(Social.Activity(day:day,kind:"story:\(chapter):\(count)"))
        }
    }
    private var currentLife:Life {
        var state=life ?? Life()
        if leisure?.cat==true {
            // Existing saves and the first purchase of a cat house show
            // the original pet on the roof until the player moves it.
            if state.owned.insert("orange").inserted && state.roof.count<3 {state.roof.append("orange")}
        } else {
            state.owned.subtract(Life.cats)
            state.roof=[]
            state.work=[]
        }
        return state
    }
    var weather:String { life?.weather ?? "clear" }
    // Every player owns the starter desktop companion, including older saves.
    // This free entitlement does not buy a cat lounge or change story progress.
    var desktopCats:[String] {currentLife.owned.intersection(Life.cats).union(["orange"]).sorted()}
    private struct LifeQuote:Decodable {
        let op,id:String
        let price:Int?
    }
    enum LifeChange:Equatable {
        case updated, unchanged, invalid, catRequired, locked, full, insufficientCredits(Int)
    }
    mutating func lifeChange(_ request:String)->LifeChange {
        guard request.utf8.count<=256,
              let q=try? JSONDecoder().decode(LifeQuote.self,from:Data(request.utf8)),
              request.filter({$0==","}).count==(q.op=="buy" ? 2 : 1) else {return .invalid}
        var state=currentLife
        let id=q.id
        switch q.op {
        case "buy":
            guard let price=Life.prices[id],price==q.price else {return .invalid}
            guard !Life.cats.contains(id) || leisure?.cat==true else {return .catRequired}
            if let album=StudioBook.musicAlbum(forTrack:id),
               !StudioBook.isMusicAlbumUnlocked(album.id, owned:state.owned) { return .locked }
            guard !state.owned.contains(id) else {return .unchanged}
            guard credits>=price else {return .insufficientCredits(price)}
            state.owned.insert(id)
            credits-=price
        case "roof","work","store":
            guard Life.cats.contains(id) else {return .invalid}
            guard state.owned.contains(id) else {return .locked}
            let before=state.roof.contains(id) ? "roof" : state.work.contains(id) ? "work" : "store"
            guard before != q.op else {return .unchanged}
            // Check capacity before removal. A rejected transfer never
            // displaces a resident or loses a cat from the origin.
            if q.op=="roof" && state.roof.count>=3 || q.op=="work" && state.work.count>=3 {return .full}
            state.roof.removeAll { $0==id }
            state.work.removeAll { $0==id }
            if q.op=="roof" {state.roof.append(id)}
            if q.op=="work" {state.work.append(id)}
        default:
            guard let options=Life.options[q.op],options.contains(id) else {return .invalid}
            guard id==options.first || state.owned.contains(id) else {return .locked}
            let field:WritableKeyPath<Life,String> = q.op=="weather" ? \.weather : q.op=="backdrop" ? \.backdrop : \.music
            guard state[keyPath:field] != id else {return .unchanged}
            state[keyPath:field]=id
        }
        life=state
        return .updated
    }

    // The RF deck exists before either the koi pond or the garden annex.
    // Floor decoration is independent of those purchases and delivery days.
    // Item IDs are stable and local to a floor. 1...3 are the original fixtures.
    // A missing key means unowned, zero means stored. Only movable items share slots.
    private enum Floor: String, CaseIterable, CodingKey, Decodable {
        case garden, cat, cafe, games, spa
        var prices:[Int] { self == .garden ? [10,20,40] : [10,20,30] }
        var catalog:[Int] {
            prices + [10,20,30,50,70,90,120,180] + (self == .garden ? [40,150] : [])
        }
        var slots:Int { self == .garden ? 10 : 8 }
        func accepts(_ item:Int, at slot:Int) -> Bool {
            (1...catalog.count).contains(item) && (0...(item <= 3 ? 1 : slots)).contains(slot)
        }
    }

    private struct Decor: Codable {
        static let prices=Dictionary(uniqueKeysWithValues:Floor.allCases.map { ($0.rawValue,$0.prices) })
        static let catalog=Dictionary(uniqueKeysWithValues:Floor.allCases.map { ($0.rawValue,$0.catalog) })
        static let originalDeck=["bench","scope","grill"]
        static let roofAnnex:Set<String> = ["gate","arch","tea1","tea2","tea3","tea4"]
        // Each decorative set is bought once. Its individual pieces can
        // then be moved, turned or stored without changing the receipt.
        static let roofSets=["pot1":1,"pot2":1,"pot3":1,"pot4":1,
                             "bed1":1,"bed2":1,"bed3":1,"bed4":1,"bed5":1,"bed6":1,
                             "lamp1":2,"lamp2":2,"lamp3":2,"lamp4":2,"lamp5":2,"lamp6":2,
                             "string1":2,"string2":2,"string3":2,"vine1":3,"vine2":3]
        // A position is reserved even when a fixture is stored. Moving a
        // neighbour never installs it or changes the purchase ledger.
        static let defaults=["cat":["sofa","rug","tree"],"cafe":["brew","table","pastry"],
                             "games":["arcade","screen","handheld"],"spa":["bath","tea","soak"]]
        static let fixtures=["sofa":1,"tree":2,"pastry":1,"arcade":2]
        typealias Positions=[String:[Int]]
        var positions=[String:Positions]()
        var interiors=defaults
        var deck=originalDeck
        var layout=prices.mapValues { _ in [String:Int]() }
        var auto=true
        // Compatibility for older readers. Never infer a missing fixture from a later purchase.
        var levels:[String:Int] {
            layout.mapValues { pieces in (1...3).prefix { pieces[String($0)] == 1 }.count }
        }
        var json:[String:Any] {
            ["levels":levels,"prices":Self.prices,"auto":auto,"catalog":Self.catalog,"layout":layout,"deck":deck,"interiors":interiors,"positions":positions]
        }
        enum CodingKeys:String,CodingKey { case layout, auto, deck, interiors, positions }
        enum Legacy:String,CodingKey { case levels }
        struct ItemKey:CodingKey {
            let stringValue:String
            let intValue:Int?
            init(stringValue:String) { self.stringValue=stringValue; intValue=Int(stringValue) }
            init(intValue:Int) { self.init(stringValue:String(intValue)) }
        }

        // RoomPlan.sites uses four wall shelves above the walkable floor.
        // A small object may turn on its assigned shelf without extending
        // the permitted floor area for other objects.
        static let shelves=[3:[249,108],4:[501,108],7:[31,98],8:[719,98]]
        static func validPoint(_ id:String,_ xy:[Int],in room:Floor,inventory:[String:Int])->Bool {
            let roof=room == .garden
            let extra=roof && (roofSets[id] != nil || roofAnnex.contains(id) && id != "gate")
            // Legacy pairs face forward. A third value is the clockwise
            // quarter-turn, or 4 only for a stored roof accessory.
            guard xy.count==2 || xy.count==3 && (0...(extra ? 4 : 3)).contains(xy[2]) else {return false}
            let allowed=roof ? originalDeck : defaults[room.rawValue] ?? []
            if !allowed.contains(id) && !extra && !(roof && (id=="pond" || id=="gate")) {
                guard id.hasPrefix("p"),let n=Int(id.dropFirst()),id=="p"+String(n),
                      (4...room.catalog.count).contains(n) else { return false }
                if !roof,let slot=inventory[String(n)],let shelf=shelves[slot],xy.starts(with:shelf) {return true}
            }
            return (roof ? -382...1218 : 6...744).contains(xy[0])
                && (roof ? 146...407 : 112...331).contains(xy[1])
        }
        init() {}
        init(from decoder:Decoder) {
            guard let data=try? decoder.container(keyedBy:CodingKeys.self) else { return }
            auto=(try? data.decode(Bool.self,forKey:.auto)) ?? true
            if let order=try? data.decode([String].self,forKey:.deck),
               order.sorted()==Self.originalDeck.sorted() { deck=order }
            let placed=try? data.nestedContainer(keyedBy:Floor.self,forKey:.positions)
            let orders=try? data.nestedContainer(keyedBy:Floor.self,forKey:.interiors)
            let rooms=try? data.nestedContainer(keyedBy:Floor.self,forKey:.layout)
            let legacy=try? decoder.container(keyedBy:Legacy.self).nestedContainer(keyedBy:Floor.self,forKey:.levels)
            for room in Floor.allCases {
                if let expected=Self.defaults[room.rawValue],
                   let order=try? orders?.decode([String].self,forKey:room),
                   expected.sorted()==order.sorted() { interiors[room.rawValue]=order }
                var items=[String:Int]()
                if let entries=try? rooms?.nestedContainer(keyedBy:ItemKey.self,forKey:room) {
                    var occupied=Set<Int>()
                    for id in 1...room.catalog.count {
                        guard let slot=try? entries.decode(Int.self,forKey:ItemKey(intValue:id)) else { continue }
                        // Recover conflicting or obsolete positions into storage without losing purchases.
                        let valid=room.accepts(id,at:slot) && (id<=3 || slot==0 || occupied.insert(slot).inserted)
                        items[String(id)]=valid ? slot : 0
                    }
                } else if let level=try? legacy?.decode(Int.self,forKey:room), (1...3).contains(level) {
                    for id in 1...level { items[String(id)]=1 }
                }
                layout[room.rawValue]=items
                if let saved=try? placed?.nestedContainer(keyedBy:ItemKey.self,forKey:room) {
                    var valid=Positions()
                    for key in saved.allKeys {
                        guard var xy=try? saved.decode([Int].self,forKey:key) else {continue}
                        // The old deck's last strip at the back is now
                        // railing. Preserve the rest of an existing layout.
                        if room == .garden && xy.count==2 && (125...145).contains(xy[1]) {xy[1]=146}
                        if Self.validPoint(key.stringValue,xy,in:room,inventory:items) {valid[key.stringValue]=xy}
                    }
                    positions[room.rawValue]=valid
                }
            }
        }
    }
    private var decor:Decor?
    var themes: [String:Int]?
    var lamps: Set<String>?
    // Unexpanded studios, including those in earlier saves, get one block.
    static let deskStep=4, deskPrice=20
    private(set) var desks: [String:Int]?
    // Only store a preference below the purchased maximum. Existing saves
    // keep all purchased wings enabled, even when the floor folds one away.
    private(set) var deskSelection: [String:Int]?
    static let residentZones=4
    // Keep four candidates even when a single project uses several zones.
    var recent: [String]?
    var roomNames: [String:String]?
    var roomActivity: [String:Double]?
    // One badge per main conversation. A follow-up keeps the same employee
    // even after a restart, regardless of concurrent threads or delivery order.
    private var badges: [String:Int]?
    private var looks: StaffLooks?
    var credits = 0
    var lamp = false
    var parcels = [Parcel]()
    private var observed = Set<String>()

    var unread: Int { parcels.filter { !$0.read }.count }
    mutating func labelDelivery(_ key:String, studio:String, label:String) -> Bool {
        let title=label.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !studio.isEmpty, let index=parcels.firstIndex(where:{$0.key==key && $0.studio==studio}),
              title.utf8.count<=144, title.count<=36,
              title.rangeOfCharacter(from:.controlCharacters)==nil else {return false}
        parcels[index].archiveLabel=title.isEmpty ? nil : title
        return true
    }

    // A follow-up temporarily takes its conversation off the Dock counter.
    // The outstanding receipts remain available in the history.
    func pendingConversations(_ rows:[[String:Any]]) -> Int {
        var pending=Set(parcels.lazy.filter { !$0.read }.map(\.id))
        for row in rows {
            guard let state=row["state"] as? String, state=="working" || state=="waiting",
                  let id=row["id"] as? String, let parent=row["parent"] as? String else { continue }
            pending.remove(parent.isEmpty ? id : parent)
        }
        return pending.count
    }

    func socialJSON(at time:Double=Date().timeIntervalSince1970) -> [String:Any] {
        let state=social ?? Social(), day=Self.localDay(time)
        let bonds:[[String:Any]]=state.bonds.map { bond in
            let today=bond.activities.filter { $0.day==day }.map(\.kind)
            return ["a":bond.a,"b":bond.b,"points":bond.activities.count,"today":today]
        }
        return ["rooms":state.rooms,"prices":Social.prices,"bonds":bonds]
    }

    var json: [String:Any] {
        let capacity=(desks ?? [:]).filter { themes?[$0.key] != nil && Self.validDeskCount($0.value) }
        let choices=(deskSelection ?? [:]).filter { Self.validDeskCount($0.value) && $0.value < (capacity[$0.key] ?? 0) }
        return ["credits":credits, "lamp":lamp, "themes":themes ?? [:], "lamps":Array(lamps ?? []).sorted(),
         "desks":capacity, "deskSelection":choices, "deskStep":Self.deskStep, "deskPrice":Self.deskPrice, "leisure":(leisure ?? Leisure()).json,
         "social":socialJSON(), "decor":(decor ?? Decor()).json, "life":currentLife.json, "desktopCats":desktopCats,
         "polaroids":(polaroids ?? []).map(\.json), "story":(story ?? StoryProgress()).json,
         "activeDays":activeDayCount, "dailyClaims":dailyClaims ?? [:],
         "metrics":(metrics ?? Metrics()).json(nightCount:nightDeliveryCount),
         "recent":recent ?? [], "roomNames":roomNames ?? [:], "badges":badges ?? [:],
         "looks":looks?.slots ?? [:], "parcels":parcels.map(\.json)]
    }

    private mutating func issueBadge(_ id:String)->Bool {
        guard !id.isEmpty, badges?[id]==nil else {return false}
        let number=badges?.count ?? 0
        badges?[id]=number
        return true
    }

    // A verified turn/start may precede a short completion between two polls.
    // Track this exact turn only. The usual observation of "done" still
    // controls credit, delivery and the employee's receipt.
    mutating func trackDispatchStart(_ thread:String,turn:String,provider:DispatchProvider)->Bool {
        guard provider.validTurn(turn,in:thread) else { return false }
        let key=thread+"/"+turn
        guard !parcels.contains(where:{$0.key==key}) else {return false}
        // Before the first poll leave legacy badge migration to observe().
        let badge=badges != nil && issueBadge(thread)
        return observed.insert(key).inserted || badge
    }

    // Only award main turns we actually saw working. A cold start never mines old history.
    @discardableResult mutating func observe(_ rows: [[String:Any]], launchedAt:Double=Date().timeIntervalSince1970) -> Bool {
        var dirty = false
        // Older books only recorded cat ownership. Save a boundary even on
        // an idle first poll, without backfilling earlier deliveries.
        if leisure?.cat==true && leisure?.catBoughtAt==nil {
            leisure?.catBoughtAt=launchedAt
            dirty=true
        }
        if badges == nil {
            badges=[:]
            for parcel in parcels.reversed() {
                if issueBadge(parcel.id) { dirty=true }
            }
            // Upgrade in-flight 0.4 turns as well as completed deliveries.
            for key in observed.sorted() {
                if let id=key.split(separator:"/",maxSplits:1).first,issueBadge(String(id)) {dirty=true}
            }
        }
        for row in rows {
            guard row["parent"] as? String == "",
                  let id = row["id"] as? String, !id.isEmpty,
                  let turn = row["turn"] as? String, !turn.isEmpty,
                  let state = row["state"] as? String else { continue }
            let key = id + "/" + turn
            if state == "working" || state == "waiting" {
                if issueBadge(id) { dirty=true }
                if !observed.contains(key) && !parcels.contains(where: { $0.key == key }) {
                    observed = observed.filter { !$0.hasPrefix(id + "/") }
                    observed.insert(key)
                    dirty = true
                }
            } else if ["done","aborted","failed"].contains(state), observed.remove(key) != nil {
                dirty = true
                guard state == "done", !parcels.contains(where: { $0.key == key }) else { continue }
                let count = rows.filter { $0["parent"] as? String == id && $0["state"] as? String == "done" }.count
                let at=row["at"] as? Double ?? Date().timeIntervalSince1970
                parcels.insert(Parcel(id:id,turn:turn,at:at,assistants:count,studio:row["studio"] as? String,provider:row["source"] as? String),at:0)
                credits += 10
                leisure?.recordDelivery(at:at)
                if let d=Self.localDay(at) {
                    if activeDays==nil { activeDays=[] }
                    activeDays?.insert(d)
                }
                var m=metrics ?? Metrics()
                if let start=row["start"] as? Double, start.isFinite, at>=start {
                    let dur=Int(min(86400, at - start))
                    if dur > m.maxTaskDurationSec { m.maxTaskDurationSec=dur }
                }
                let hour=Calendar.current.component(.hour,from:Date(timeIntervalSince1970:at))
                if hour >= 23 || hour < 5 {
                    m.hasNightDelivery=true
                    m.nightDeliveries += 1
                }
                metrics=m
            }
        }
        if looks==nil { looks=StaffLooks() }
        if looks?.assign(rows,parcels:parcels,badges:badges ?? [:])==true { dirty=true }
        return dirty
    }

    mutating func buyLamp(_ studio:String) -> Bool {
        guard credits>=10, themes?[studio] != nil, lamps?.contains(studio) != true else { return false }
        credits-=10
        if lamps==nil { lamps=[] }
        lamps?.insert(studio)
        return true
    }

    enum LeisureChange: Equatable { case updated, invalid, alreadyOwned, gardenRequired, storyLocked, insufficientCredits(Int) }

    mutating func updateLeisure(_ value:String, at:Double=Date().timeIntervalSince1970) -> LeisureChange {
        var items=leisure ?? Leisure()
        switch value {
        case "cat":
            guard !items.cat else { return .alreadyOwned }
            guard !isStoryExclusiveFacility("cat") else { return .storyLocked }
            guard credits>=Leisure.catPrice else { return .insufficientCredits(Leisure.catPrice) }
            credits-=Leisure.catPrice
            items.cat=true
            items.catBoughtAt=at
        case "garden":
            guard items.gardenBoughtAt==nil else { return .alreadyOwned }
            guard credits>=Leisure.gardenPrice else { return .insufficientCredits(Leisure.gardenPrice) }
            credits-=Leisure.gardenPrice
            items.gardenBoughtAt=at
        case "scope","grill":
            let telescope=value=="scope"
            guard (telescope ? items.scope : items.grill) != true else { return .alreadyOwned }
            guard !isStoryExclusiveFacility(value) else { return .storyLocked }
            let cost=telescope ? Leisure.scopePrice : Leisure.grillPrice
            guard credits>=cost else { return .insufficientCredits(cost) }
            credits-=cost
            if telescope { items.scope=true } else { items.grill=true }
        case "sakura","wisteria":
            guard items.gardenBoughtAt != nil else { return .gardenRequired }
            items.style=value
        default: return .invalid
        }
        leisure=items
        return .updated
    }

    enum CatRename { case updated, catRequired, invalid }

    mutating func renameCat(_ value:String) -> CatRename {
        guard leisure?.cat==true else { return .catRequired }
        let name=value.trimmingCharacters(in:.whitespacesAndNewlines)
        guard (1...8).contains(name.count) else { return .invalid }
        // Count grapheme clusters, including joined emoji, as a single name
        // character. Exclude invisible clusters, controls and HTML delimiters.
        let blocked=CharacterSet.controlCharacters.union(.newlines).union(.illegalCharacters)
            .union(CharacterSet(charactersIn:"<>&\"'`\u{2800}"))
        for character in name {
            let scalars=character.unicodeScalars
            guard let base=scalars.first, !CharacterSet.nonBaseCharacters.contains(base) else { return .invalid }
            for scalar in scalars {
                if scalar == "\u{200D}", base.properties.isEmoji, scalars.last != scalar { continue }
                if scalar.properties.isVariationSelector, scalar != base { continue }
                if blocked.contains(scalar) || scalar.properties.isDefaultIgnorableCodePoint { return .invalid }
            }
        }
        leisure?.catName=name
        return .updated
    }

    enum RoomBuild: Equatable { case built, alreadyOwned, invalid, storyLocked, insufficientCredits(Int) }

    mutating func buildRoom(_ kind:String) -> RoomBuild {
        guard let price=Social.prices[kind] else { return .invalid }
        guard social?.rooms.contains(kind) != true else { return .alreadyOwned }
        guard !isStoryExclusiveFacility(kind) else { return .storyLocked }
        guard credits>=price else { return .insufficientCredits(price) }
        if social==nil { social=Social() }
        social?.rooms.append(kind)
        credits-=price
        return .built
    }

    private func floorAvailable(_ room:Floor) -> Bool {
        switch room {
        case .garden: return true
        case .cat: return leisure?.cat == true
        case .cafe,.games,.spa: return social?.rooms.contains(room.rawValue) == true
        }
    }

    private struct DeckQuote: Decodable {
        let item:String
        let before:[String]
        let to, price:Int
    }

    // Ownership and placement commit together. An unpurchased facility only
    // reserves its future pad, so the other furniture can move into that space.
    mutating func arrangeDeck(_ request:String) -> FloorUpgrade {
        guard request.utf8.count<=256, request.filter({ $0=="," }).count==5,
              let q=try? JSONDecoder().decode(DeckQuote.self,from:Data(request.utf8)),
              (1...3).contains(q.to), Decor.originalDeck.contains(q.item) else { return .invalid }
        var state=decor ?? Decor()
        guard q.before==state.deck, let source=state.deck.firstIndex(of:q.item) else { return .stale }
        let owned=q.item=="bench" || (q.item=="scope" ? leisure?.scope : leisure?.grill)==true
        if owned {
            guard q.price==0, source != q.to-1 else { return .stale }
        } else {
            guard q.price==(q.item=="scope" ? Leisure.scopePrice : Leisure.grillPrice) else { return .invalid }
            switch updateLeisure(q.item) {
            case .updated: break
            case .storyLocked: return .storyLocked
            case .insufficientCredits(let price): return .insufficientCredits(price)
            default: return .invalid
            }
        }
        state.deck.swapAt(source,q.to-1)
        decor=state
        return .upgraded
    }

    private struct RoomQuote: Decodable {
        let room:Floor
        let item:String
        let before:[String]
        let to:Int
    }

    mutating func arrangeRoom(_ request:String) -> FloorUpgrade {
        guard request.utf8.count<=256, request.filter({ $0=="," }).count==5,
              let q=try? JSONDecoder().decode(RoomQuote.self,from:Data(request.utf8)),
              (1...3).contains(q.to), Decor.defaults[q.room.rawValue]?.contains(q.item)==true else { return .invalid }
        guard floorAvailable(q.room) else { return .locked }
        var state=decor ?? Decor()
        let room=q.room.rawValue
        guard q.before==state.interiors[room], let source=q.before.firstIndex(of:q.item),
              source != q.to-1 else { return .stale }
        if let id=Decor.fixtures[q.item], state.layout[room]?[String(id)] != 1 { return .stale }
        state.interiors[room]?.swapAt(source,q.to-1)
        decor=state
        return .upgraded
    }

    // Coordinates never confer ownership. A single commit replaces the
    // draft for one floor and cannot overwrite a concurrent purchase or edit.
    private struct FreePlacement:Decodable {
        let room:Floor
        let order:[String]
        let inventory:[String:Int]
        let before,after:Decor.Positions
    }
    mutating func placeFreely(_ request:String)->FloorUpgrade {
        guard request.utf8.count<=4096,
              let q=try? JSONDecoder().decode(FreePlacement.self,from:Data(request.utf8)) else { return .invalid }
        guard floorAvailable(q.room) else { return .locked }
        var state=decor ?? Decor()
        let key=q.room.rawValue
        guard q.before==(state.positions[key] ?? [:]),q.before != q.after,
              q.inventory==state.layout[key],q.order==(q.room == .garden ? state.deck : state.interiors[key]) else { return .stale }
        var occupied=Set<[Int]>()
        for (id,xy) in q.after {
            guard Decor.validPoint(id,xy,in:q.room,inventory:q.inventory) else {return .invalid}
            let stored=xy.count==3 && xy[2]==4
            if !stored && !occupied.insert(Array(xy.prefix(2))).inserted {return .invalid}
            if id=="scope" && leisure?.scope != true || id=="grill" && leisure?.grill != true { return .locked }
            if id=="pond" && leisure?.gardenBoughtAt==nil {return .locked}
            if Decor.roofAnnex.contains(id) && social?.rooms.contains("roof") != true {return .locked}
            if let item=Decor.roofSets[id],q.inventory[String(item)] != 1 {return .locked}
            // In the cat room and cafe the base basket and cushions move
            // even before the sofa, tree or pastry case has been purchased.
            if id=="arcade" && q.inventory["2"] != 1 { return .locked }
            if id.hasPrefix("p"),Int(id.dropFirst()) != nil,(q.inventory[String(id.dropFirst())] ?? 0)==0 { return .locked }
        }
        state.positions[key]=q.after
        decor=state
        return .upgraded
    }

    private struct Placement: Decodable {
        let room:Floor
        let item, from, to, occupant, price:Int
    }

    mutating func furnish(_ request:String) -> FloorUpgrade {
        guard request.utf8.count<=256, request.filter({ $0=="," }).count==5,
              let q=try? JSONDecoder().decode(Placement.self,from:Data(request.utf8)),
              q.room.accepts(q.item,at:q.to), q.from != q.to,
              q.from == -1 || q.room.accepts(q.item,at:q.from),
              q.to>0 || q.from>0 else { return .invalid }
        guard floorAvailable(q.room) else { return .locked }
        var state=decor ?? Decor()
        let key=q.room.rawValue, id=String(q.item)
        var pieces=state.layout[key] ?? [:]
        guard (pieces[id] ?? -1)==q.from else { return .stale }
        let price=q.from == -1 ? q.room.catalog[q.item-1] : 0
        guard q.price==price else { return .invalid }
        if q.from == -1 && isStoryExclusiveFurniture(q.room,q.item) { return .storyLocked }
        let occupant=q.item>3 && q.to>0 ? pieces.first { (Int($0.key) ?? 0)>3 && $0.value==q.to }?.key : nil
        guard (occupant.flatMap(Int.init) ?? 0)==q.occupant else { return .stale }
        guard credits>=price else { return .insufficientCredits(price) }
        // Moving swaps two positions. A new purchase/replacement stores the displaced piece.
        if let occupant { pieces[occupant]=max(q.from,0) }
        pieces[id]=q.to
        if q.item>3 {
            state.positions[key]?.removeValue(forKey:"p"+id)
            if let occupant { state.positions[key]?.removeValue(forKey:"p"+occupant) }
        }
        if q.room == .games && q.item==2 && q.to==0 { state.positions[key]?.removeValue(forKey:"arcade") }
        if q.room == .garden && q.to==0 {
            for (piece,set) in Decor.roofSets where set==q.item {
                state.positions[key]?.removeValue(forKey:piece)
            }
        }
        state.layout[key]=pieces
        decor=state
        credits-=price
        return .upgraded
    }

    private struct FloorQuote: Decodable {
        let room:Floor
        let level:Int
        let price:Int
    }
    enum FloorUpgrade: Equatable { case upgraded, invalid, locked, storyLocked, stale, insufficientCredits(Int) }

    mutating func upgradeFloor(_ request:String) -> FloorUpgrade {
        // Exactly three scalar fields. JSONDecoder otherwise accepts repeated
        // keys and trailing commas. Prices always come from the native table.
        guard request.utf8.count<=256, request.filter({ $0=="," }).count==2,
              let quote=try? JSONDecoder().decode(FloorQuote.self,from:Data(request.utf8)),
              (1...quote.room.prices.count).contains(quote.level) else { return .invalid }
        let price=quote.room.prices[quote.level-1]
        guard quote.price==price else { return .invalid }
        guard floorAvailable(quote.room) else { return .locked }
        var state=decor ?? Decor()
        guard state.levels[quote.room.rawValue] == quote.level-1 else { return .stale }
        guard credits>=price else { return .insufficientCredits(price) }
        guard state.layout[quote.room.rawValue]?[String(quote.level)] == nil else { return .stale }
        state.layout[quote.room.rawValue]?[String(quote.level)]=1
        decor=state
        credits-=price
        return .upgraded
    }

    enum BreakPreference { case updated, unchanged, invalid }
    mutating func setAutoBreak(_ value:String) -> BreakPreference {
        guard value=="yes" || value=="no" else { return .invalid }
        let enabled=value=="yes"
        var state=decor ?? Decor()
        guard state.auto != enabled else { return .unchanged }
        state.auto=enabled
        decor=state
        return .updated
    }

    enum BondResult { case updated, replay, invalid, roomRequired, unavailable }

    private func canSocialize(_ key:String, busy:Set<String>) -> Bool {
        if Social.cast.contains(key) { return true }
        guard key.hasPrefix("employee:") else { return false }
        let id=String(key.dropFirst("employee:".count))
        guard StaffLooks.valid(id), !busy.contains(id) else { return false }
        if id.hasPrefix("story:") {return Self.storyIDs.contains(id) && story?.enrolled==true}
        var archived=false
        for parcel in parcels where parcel.id==id {
            if !parcel.read { return false }
            archived=true
        }
        return archived
    }

    mutating func bond(_ value:String, busy:Set<String> = [], at time:Double=Date().timeIntervalSince1970) -> BondResult {
        // JSONDecoder also accepts a trailing comma; the web bridge sends
        // a strict JSON array containing exactly two identities and a kind.
        guard let args=try? JSONDecoder().decode([String].self,from:Data(value.utf8)),args.count==3,
              value.range(of:#",\s*\]\s*$"#,options:.regularExpression)==nil,
              args[0] != args[1], let day=Self.localDay(time) else { return .invalid }
        let a=min(args[0],args[1]), b=max(args[0],args[1]), kind=args[2]
        if kind=="cat" {
            guard leisure?.cat==true else { return .roomRequired }
        } else if kind=="feed" {
            guard leisure?.gardenBoughtAt != nil else { return .roomRequired }
        } else if !Social.free.contains(kind) {
            guard Social.prices[kind] != nil else { return .invalid }
            guard social?.rooms.contains(kind)==true else { return .roomRequired }
        }
        guard canSocialize(a,busy:busy), canSocialize(b,busy:busy) else { return .unavailable }
        let activity=Social.Activity(day:day,kind:kind)
        if let i=social?.bonds.firstIndex(where:{ $0.a==a && $0.b==b }), let bond=social?.bonds[i] {
            guard bond.activities.count<5,!bond.activities.contains(activity) else { return .replay }
            social?.bonds[i].activities.append(activity)
        } else {
            if social==nil { social=Social() }
            social?.bonds.append(Social.Bond(a:a,b:b,activities:[activity]))
        }
        return .updated
    }

    enum DeskPurchase { case expanded, invalid, unknownStudio, stale, insufficientCredits }

    private static func validDeskCount(_ n:Int) -> Bool {
        // The count must round-trip exactly through a JavaScript number.
        n>=deskStep && n<(1<<53) && n.isMultiple(of:deskStep)
    }

    // A free change quotes the selected size, not the number of desks that
    // happen to be visible. Never route this operation through a purchase.
    mutating func selectDesks(_ request:String) -> Bool {
        let parts=request.split(separator:"/",omittingEmptySubsequences:false)
        guard parts.count==3, !parts[0].isEmpty, let expected=Int(parts[1]), let target=Int(parts[2]),
              String(expected)==parts[1], String(target)==parts[2],
              Self.validDeskCount(expected), Self.validDeskCount(target), expected != target else { return false }
        let id=String(parts[0])
        guard themes?[id] != nil, let limit=desks?[id], Self.validDeskCount(limit), target<=limit else { return false }
        let selected=deskSelection?[id].flatMap { Self.validDeskCount($0) && $0<limit ? $0 : nil } ?? limit
        guard expected==selected else { return false }
        if target==limit { deskSelection?[id]=nil }
        else {
            if deskSelection==nil { deskSelection=[:] }
            deskSelection?[id]=target
        }
        return true
    }

    // A request quotes the capacity shown when the user clicked. The game
    // supplies both the price and the number of desks, never the web page.
    mutating func expandDesks(_ request:String) -> DeskPurchase {
        let parts=request.split(separator:"/",maxSplits:1,omittingEmptySubsequences:false)
        guard parts.count==2,!parts[0].isEmpty,let expected=Int(parts[1]),
              String(expected)==parts[1],Self.validDeskCount(expected) else { return .invalid }
        let studio=String(parts[0])
        guard themes?[studio] != nil else { return .unknownStudio }
        let current=desks?[studio] ?? Self.deskStep
        guard Self.validDeskCount(current),Self.validDeskCount(current+Self.deskStep) else { return .invalid }
        guard current==expected else { return .stale }
        if let choice=deskSelection?[studio], Self.validDeskCount(choice), choice<current { return .stale }
        guard credits>=Self.deskPrice else { return .insufficientCredits }
        if desks==nil { desks=[:] }
        desks?[studio]=current+Self.deskStep
        deskSelection?[studio]=nil
        credits-=Self.deskPrice
        return .expanded
    }

    mutating func purchase() -> Bool {
        guard !lamp, credits >= 10 else { return false }
        credits -= 10
        lamp = true
        return true
    }

    mutating func sign(_ key: String) -> Bool {
        guard let i = parcels.firstIndex(where: { $0.key == key }), !parcels[i].read else { return false }
        parcels[i].read = true
        return true
    }

    // Receipts are inserted newest first. A delivery that arrived after the
    // user opened this view is before the anchor, even with the same timestamp.
    mutating func archive(_ key:String) -> Bool {
        guard let index=parcels.firstIndex(where: { $0.key==key }), !parcels[index].read else { return false }
        let anchor=parcels[index]
        for i in index..<parcels.count where parcels[i].id==anchor.id && parcels[i].at<=anchor.at {
            parcels[i].read=true
        }
        return true
    }

    static func load(_ url: URL) throws -> StudioBook {
        guard FileManager.default.fileExists(atPath:url.path) else { return StudioBook() }
        var book=try JSONDecoder().decode(StudioBook.self,from:Data(contentsOf:url))
        for room in Floor.allCases where !book.floorAvailable(room) {
            book.decor?.layout[room.rawValue]=[:]
        }
        book.sanitizePolaroids()
        return book
    }

    func save(_ url: URL) throws {
        try FileManager.default.createDirectory(at:url.deletingLastPathComponent(),withIntermediateDirectories:true)
        try JSONEncoder().encode(self).write(to:url,options:.atomic)
    }
}
