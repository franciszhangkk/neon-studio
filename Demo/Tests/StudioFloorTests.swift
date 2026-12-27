import Foundation

@main
struct StudioFloorTests {
    static func main() throws {
        let tmp=FileManager.default.temporaryDirectory.appendingPathComponent("floor-"+UUID().uuidString)
        let fm=FileManager.default
        try fm.createDirectory(at:tmp,withIntermediateDirectories:true)
        defer{try? fm.removeItem(at:tmp)}
        let save=tmp.appendingPathComponent("studio-test.json")
        let root=tmp.appendingPathComponent("甲/工作室")
        let other=tmp.appendingPathComponent("乙/工作室")
        for folder in [root,other] { try fm.createDirectory(at:folder,withIntermediateDirectories:true) }
        let alias=tmp.appendingPathComponent("快捷入口")
        try fm.createSymbolicLink(at:alias,withDestinationURL:root)
        let a=StudioFloor.folderID(root.path),b=StudioFloor.folderID(other.path)
        precondition(a != b)
        precondition(StudioFloor.folderID(alias.path)==a)
        precondition(StudioFloor.folderID(root.path+"/../工作室")==a)
        func row(_ id: String, parent:String="",turn:String="0",state:String="working",project:String?=nil)->WorkRow {
            ["id":id,"parent":parent,"turn":turn,"state":state,"project":project ?? root.path,"at":100.0]
        }
        let names=["codex","cindy","antigravity"]
        var workers=[WorkRow]()
        for source in names {
            // Child comes first and reports its own different cwd. The parent's
            // assignment must win, regardless of order or matching local names.
            let rows=StudioFloor.normalize([
                row("child",parent:"same",project:other.path),
                row("same",project:source=="cindy" ? alias.path:root.path),
                row("orphan",parent:"missing")
            ],source:source)
            precondition(rows.count==2)
            let prefix=source=="codex" ? "":source+":"
            precondition(rows[0]["id"] as? String==prefix+"child")
            precondition(rows[0]["parent"] as? String==prefix+"same")
            precondition(rows[1]["id"] as? String==prefix+"same")
            precondition(rows[1]["parent"] as? String=="")
            for r in rows {
                precondition(r["source"] as? String==source)
                precondition(r["studio"] as? String==a)
                let name=r["folderName"] as? String
                precondition(name=="工作室")
                precondition(r["project"]==nil)
                let identity=StudioFloor.identity(r["id"] as! String)
                precondition(identity.source==source)
                precondition(["child","same"].contains(identity.id))
            }
            workers+=rows
        }
        precondition(Set(workers.compactMap{$0["id"] as? String}).count==6)
        let idle=row("old",state:"done")
        let activeChild=row("child",parent:"old")
        let oldChild=row("other",parent:"old",state:"done")
        precondition(StudioFloor.visible(workers+[idle,oldChild],since:101,parcels:[]).count==6)
        precondition(StudioFloor.visible([idle,activeChild],since:101,parcels:[]).count==2)
        precondition(StudioFloor.visible([idle],since:101,parcels:[Parcel(id:"old",turn:"0",at:100,assistants:0)]).count==1)
        let second=StudioFloor.normalize([row("other",state:"waiting",project:other.path)],source:"codex")
        precondition(second[0]["studio"] as? String==b && second[0]["folderName"] as? String=="工作室")
        let floating=names.map{StudioFloor.normalize([row("n",project:"")],source:$0)[0]}
        precondition(Set(floating.compactMap{$0["studio"] as? String}).count==3)
        precondition(floating.allSatisfy{$0["folderName"] as? String=="临时工作区" && $0["temporary"] as? Bool==true})
        precondition(workers.allSatisfy{$0["temporary"] as? Bool==false})
        let inactive=["done","failed","aborted","unknown","activity"].map{row("old",state:$0)}
        precondition(!inactive.contains(where:StudioFloor.active))
        precondition(second.allSatisfy(StudioFloor.active))
        // A generic project name is valid; only explicit harness markers and
        // confirmed old fixture identities are excluded from monitoring.
        let fixture=tmp.appendingPathComponent("fixture/project")
        try fm.createDirectory(at:fixture,withIntermediateDirectories:true)
        let marked=fixture.appendingPathComponent(".neon-live-project")
        try Data("fixture".utf8).write(to:marked)
        precondition(StudioFloor.isMonitoringFixture(fixture.path+"/nested"))
        precondition(StudioFloor.isMonitoringFixture("/tmp/ns-t3/project"))
        precondition(!StudioFloor.isMonitoringFixture(root.appendingPathComponent("project").path))
        let testRows=[row("test",project:fixture.path),row("helper",parent:"test",project:root.path),row("real")]
        precondition(StudioFloor.monitoringRows(testRows).map{$0["id"] as! String} == ["real"])
        var polluted=StudioBook()
        // Persisted legacy ID, independent of symlink resolution on this machine.
        let bad="87bb5be6024f4840a5b8b946"
        polluted.themes=[bad:0,a:1]
        polluted.recent=[bad,a]
        polluted.roomNames=[bad:"project",a:"工作室"]
        polluted.roomActivity=[bad:200,a:100]
        polluted.parcels=[Parcel(id:"test",turn:"1",at:200,assistants:0,studio:bad)]
        precondition(polluted.prepare([],legacy:a))
        precondition(polluted.recent == [a] && polluted.themes == [a:1])
        precondition(polluted.roomNames?[bad] == nil && polluted.roomActivity?[bad] == nil && polluted.parcels.isEmpty)
        precondition(!polluted.prepare([],legacy:a))
        requestTargets()

        // An actual pre-0.3 shape, including a bought lamp and an in-flight
        // Codex turn. The new optional fields must decode and migrate once.
        let old="""
        {"credits":0,"lamp":true,"parcels":[{"id":"past","turn":"old","at":12,"assistants":1,"read":false}],"observed":["same/0"]}
        """
        try Data(old.utf8).write(to:save)
        var book=try StudioBook.load(save)
        var legacyOnly=book
        precondition(legacyOnly.prepare([],legacy:a,legacyName:root.path))
        precondition(legacyOnly.recent==[a] && legacyOnly.roomNames==[a:"工作室"])
        precondition(!legacyOnly.prepare([],legacy:a,legacyName:"工作室"))
        precondition(book.prepare(workers+second,legacy:a))
        precondition(!book.prepare(workers+second,legacy:a))
        precondition(book.themes?.count==2 && book.themes?[a]==0 && book.themes?[b] != book.themes?[a])
        precondition(book.lamps==[a] && book.parcels[0].studio==a && book.unread==1)
        precondition(book.parcels[0].json["source"] as? String=="codex")
        precondition(!book.buyLamp(b) && !book.buyLamp("invalid") && book.credits==0)
        precondition(book.restyle(a,theme:2))
        precondition(!book.restyle(a,theme:2) && !book.restyle(a,theme:5) && !book.restyle("invalid",theme:1))

        // Only the two new provider roots need observation. The Codex root
        // remains eligible because its old observed key was left untouched.
        let otherProviders=workers.filter{($0["source"] as? String) != "codex"}
        precondition(book.observe(otherProviders))
        let complete=workers.map{r -> WorkRow in var t=r;t["state"]="done";return t}
        let pending=complete.map{r -> WorkRow in var t=r;if t["parent"] as? String=="" {t["state"]="waiting"};return t}
        precondition(!book.observe(pending) && book.credits==0)
        precondition(book.observe(complete))
        precondition(!book.observe(complete))
        precondition(book.credits==30 && book.unread==4)
        let new=book.parcels.filter{$0.turn=="0"}
        precondition(new.count==3 && Set(new.compactMap{$0.provider})==Set(names))
        precondition(new.allSatisfy{$0.studio==a && $0.assistants==1})
        precondition(!book.buyLamp(a) && !book.buyLamp("invalid") && book.credits==30)
        precondition(book.buyLamp(b) && !book.buyLamp(b) && book.credits==20)
        precondition(book.sign("cindy:same/0") && !book.sign("cindy:same/0") && book.unread==3)
        precondition(!book.prepare([],legacy:a))
        try book.save(save)
        let stored=try String(contentsOf:save,encoding:.utf8)
        precondition(!stored.contains(root.path) && !stored.contains(other.path))
        book=try StudioBook.load(save)
        precondition(!book.prepare(second+workers,legacy:a))
        precondition(book.themes?[a]==2 && book.lamps==[a,b] && book.credits==20 && book.unread==3)
        // The Codex child was previously seen only in terminal snapshots.
        // Its first live assignment must save a look without paying out again.
        precondition((book.json["looks"] as? [String:Int])?["child"]==nil)
        precondition(book.observe(workers))
        let looks=book.json["looks"] as! [String:Int]
        for source in names {
            let prefix=source=="codex" ? "":source+":"
            precondition(looks[prefix+"child"] != nil && looks[prefix+"child"] != looks[prefix+"same"])
        }
        precondition(!book.buyLamp(b) && !book.buyLamp(a) && !book.observe(workers) && !book.observe(complete))
        precondition(book.credits==20 && book.unread==3)
        precondition(JSONSerialization.isValidJSONObject(book.json))
        try recentRooms(tmp)
        try fiveThemes(tmp)
        print("PASS StudioFloor shared project, namespaced IDs, same-name folders, parent ownership, legacy migration, themes, lamps, sleep and restart, idempotent purchases")
    }

    private static func requestTargets() {
        let at=100.125
        let lead:WorkRow=["id":"main","parent":"","turn":"turn","state":"working"]
        let child:WorkRow=["id":"helper","parent":"main","turn":"job","state":"waiting",
                           "at":at,"waitingKind":"input"]
        let pair=StudioFloor.normalize([child,lead],source:"codex")
        func target(_ rows:[WorkRow],_ key:String="helper/job",_ stamp:Double=100.125,_ kind:String="input")->String? {
            StudioFloor.requestTarget(rows,key:key,at:stamp,kind:kind)
        }
        precondition(target(pair)=="main")
        precondition(target([pair[0]])==nil)
        precondition(target(pair,"helper/old")==nil)
        precondition(target(pair,"helper/job",at.nextUp)==nil)
        precondition(target(pair,"helper/job",at,"approval")==nil)
        precondition(target(pair+[pair[0]])==nil)
        for change:WorkRow in [["state":"working"],["guest":"cindy"],["source":"cindy"]] {
            precondition(target([pair[0].merging(change){_,new in new},pair[1]])==nil)
        }
        var other=pair[1]
        other["source"]="cindy"
        precondition(target([pair[0],other])==nil)
        var forged=pair[0]
        forged["parent"]="cindy:main"
        other["id"]="cindy:main"
        precondition(target([forged,other])==nil)
        var request=child
        request["parent"]=""
        request["id"]="profile:task/42"
        request["waitingKind"]="approval"
        let cindy=StudioFloor.normalize([request],source:"cindy")
        precondition(target(cindy,"cindy:profile:task/42/job",at,"approval")=="cindy:profile:task/42")
        request["id"]="main"
        request.removeValue(forKey:"waitingKind")
        let anti=StudioFloor.normalize([request],source:"antigravity")
        precondition(target(anti,"antigravity:main/job",at,"")=="antigravity:main")
        precondition(target(anti,"antigravity:main/job")==nil)
        print("PASS request identity, stale and duplicate questions, guest exclusion and provider-bound parent lookup")
    }

    private static func fiveThemes(_ tmp:URL) throws {
        let save=tmp.appendingPathComponent("themes.json")
        let rows=StudioFloor.normalize((0..<12).map { n -> WorkRow in
            ["id":"project-\(n)","parent":"","turn":"turn","state":n==2 ? "waiting":"working",
             "at":Double(n+1),"project":tmp.appendingPathComponent("project-\(n)").path]
        },source:"codex")
        let ids=rows.map { $0["studio"] as! String }
        let first=Array(rows.prefix(5))
        var batch=StudioBook(),sequential=StudioBook()
        var child=rows[0]
        child["id"]="assistant"
        child["parent"]=rows[0]["id"]
        precondition(batch.prepare([child]+first,legacy:ids[0]))
        precondition(ids.prefix(5).compactMap { batch.themes?[$0] }==[0,1,2,3,4])
        precondition(batch.themes?.count==5 && batch.recent==Array(ids.prefix(5).suffix(4).reversed()))
        precondition(!batch.prepare(Array(first.reversed()),legacy:ids[0]))
        for i in 0..<5 {
            precondition(sequential.prepare([rows[i]],legacy:ids[0]))
            precondition(sequential.themes?[ids[i]]==i)
        }
        precondition(sequential.themes==batch.themes && sequential.recent==batch.recent)
        precondition(batch.prepare(rows,legacy:ids[0]))
        let counts=(0..<5).map { theme in ids.filter { batch.themes?[$0]==theme }.count }
        precondition(counts==[3,3,2,2,2])
        precondition(!batch.prepare([],legacy:ids[0]) && batch.recent==Array(ids.suffix(4).reversed()))

        // A manual duplicate stays put. Even if new projects arrive before
        // these rows, their themes must be reserved when planning this floor.
        var custom=StudioBook()
        precondition(custom.prepare(Array(first.prefix(3)),legacy:ids[0]))
        precondition(custom.restyle(ids[0],theme:3) && custom.restyle(ids[1],theme:4))
        precondition(custom.restyle(ids[2],theme:3) && !custom.restyle(ids[1],theme:4))
        precondition(!custom.restyle(ids[0],theme:-1) && !custom.restyle(ids[1],theme:5))
        custom.credits=10
        precondition(custom.buyLamp(ids[1]))
        try custom.save(save)
        custom=try StudioBook.load(save)
        precondition(!custom.prepare([],legacy:ids[0]))
        precondition(custom.prepare(Array(rows.prefix(6).reversed()),legacy:ids[0]))
        precondition(ids.prefix(3).compactMap { custom.themes?[$0] }==[3,4,3])
        precondition(Set(ids[3...5].compactMap { custom.themes?[$0] })==[0,1,2])
        precondition(custom.lamps==[ids[1]] && custom.credits==0)

        // The two rarest saved themes are on the two retained idle rooms.
        // Leave both alone and choose the least used of the other three.
        var retained=StudioBook()
        retained.themes=Dictionary(uniqueKeysWithValues:zip(ids,[0,0,0,0,1,2,3,3,4,4,4]))
        retained.recent=[ids[5],ids[4],ids[3]]
        retained.roomActivity=[ids[5]:6,ids[4]:5,ids[3]:4]
        precondition(retained.prepare([rows[11]],legacy:ids[0]))
        precondition(retained.recent==[ids[11],ids[5],ids[4],ids[3]] && retained.themes?[ids[11]]==3)
        print("PASS five themes, simultaneous and sequential projects, overflow, manual selection and restart")
    }

    private static func recentRooms(_ tmp:URL) throws {
        let save=tmp.appendingPathComponent("recent.json")
        func folder(_ leaf:String)->String { tmp.appendingPathComponent(leaf).path }
        func id(_ leaf:String)->String { StudioFloor.folderID(folder(leaf)) }
        let a=id("甲"), b=id("乙"), c=id("丙"), d=id("丁"), e=id("戊"), other=id("未开工")
        func event(_ leaf:String,_ at:Double,_ state:String="working",_ source:String="codex")->WorkRow {
            StudioFloor.normalize([["id":"task-"+leaf,"parent":"","turn":"1","at":at,"state":state,
                                   "project":leaf.isEmpty ? "" : folder(leaf),"step":"不应存储的对话"]],
                                  source:source)[0]
        }
        let history=[event("未开工",9999,"done"),event("未开工",9988,"activity"),event("未开工",9977,"unknown")]
        var book=StudioBook()
        precondition(book.prepare(history,legacy:other,legacyName:"未开工"))
        precondition(book.recent==[] && book.roomNames==[:] && book.themes==[:])
        let temp=event("",1000,"working","future")
        precondition(book.prepare([temp],legacy:a))
        precondition(book.themes?[temp["studio"] as! String] != nil)
        precondition(!book.prepare([],legacy:a) && book.recent==[] && book.roomNames==[:])
        let rows=[event("甲",10),event("丙",30),event("乙",20,"waiting","cindy")]
        precondition(book.prepare(rows+history,legacy:a))
        precondition(book.recent==[c,b,a] && book.roomNames==[a:"甲",b:"乙",c:"丙"])
        precondition(Set([a,b,c].compactMap { book.themes?[$0] }).count==3)
        precondition(!book.prepare(Array(rows.reversed()),legacy:a))
        precondition(!book.prepare([],legacy:a))
        let oldTheme=book.themes?[a],previous=Set(book.themes!.values)
        book.credits=10
        precondition(book.buyLamp(a))
        precondition(book.prepare([event("丁",40)],legacy:a))
        precondition(book.recent==[d,c,b,a] && !previous.contains(book.themes![d]!))
        precondition(book.themes?[a]==oldTheme && book.lamps==[a])

        // A child may supply the newest event, and multiple sources can share
        // one room. All live assignments stay visible even above four.
        var child=event("乙",50,"working","cindy")
        child["parent"]=child["id"]
        child["id"]="cindy:helper"
        let all=rows+[child,event("丁",40),event("戊",45),event("乙",42,"working","antigravity")]
        precondition(book.prepare(all,legacy:a))
        precondition(book.recent==[b,e,d,c])
        let live=StudioFloor.visible(all,since:2000,parcels:[])
        precondition(Set(live.compactMap{$0["studio"] as? String})==[a,b,c,d,e])
        precondition(!book.prepare(Array(all.reversed()),legacy:a))
        precondition(book.prepare([event("甲",60,"done"),event("丙",60,"aborted")]+history,legacy:a))
        let tied=book.recent!
        precondition(Set(tied.prefix(2))==[a,c] && tied.suffix(2)==[b,e])
        precondition(book.lamps==[a] && book.themes?[a]==oldTheme)
        precondition(!book.prepare([],legacy:a))
        try book.save(save)
        let persisted=try String(contentsOf:save,encoding:.utf8).replacingOccurrences(of:"\\/",with:"/")
        precondition(!persisted.contains(tmp.path) && !persisted.contains("不应存储的对话"))
        precondition(!persisted.contains(other) && !persisted.contains("未开工"))
        book=try StudioBook.load(save)
        precondition(!book.prepare([],legacy:a) && book.recent==tied)
        precondition(!book.prepare([event("丁",44,"done"),event("戊",75,"unknown"),event("戊",80,"activity")],legacy:a))
        precondition(book.prepare([event("丁",65)],legacy:a))
        precondition(book.recent==[d]+tied.prefix(3))
        precondition(book.json["recent"] as? [String]==book.recent)
        precondition(book.json["roomNames"] as? [String:String]==book.roomNames)
        precondition(book.json["roomActivity"]==nil)

        // 0.3/0.4 contain only decorations and receipts. Recover a short
        // list even if all connectors are unavailable, skipping temporary IDs.
        let floating=StudioFloor.folderID("unassigned:antigravity")
        var old=StudioBook()
        old.themes=[a:2,b:1,c:0,d:1,floating:2]
        old.lamps=[a]
        old.parcels=[Parcel(id:"receipt",turn:"1",at:30,assistants:0,studio:c),
                     Parcel(id:"earlier",turn:"2",at:10,assistants:0,studio:b),
                     Parcel(id:"floating",turn:"3",at:90,assistants:0,studio:floating)]
        try old.save(save)
        book=try StudioBook.load(save)
        precondition(book.recent==nil && book.roomNames==nil)
        precondition(book.prepare([],legacy:a,legacyName:"甲"))
        precondition(book.recent==[c,b,a,d] && book.roomNames==[a:"甲"])
        precondition(book.prepare([event("丁",40,"done")]+history,legacy:a))
        precondition(book.recent==[d,c,b,a] && book.roomNames==[a:"甲",d:"丁"])
        precondition(book.themes==old.themes && book.lamps==old.lamps && book.unread==3)
        precondition(!book.prepare([],legacy:a))
        var three=old
        three.themes?[e]=2
        three.recent=[e,d,a]
        three.roomNames=[a:"甲",b:"乙",c:"丙",d:"丁",e:"戊"]
        three.roomActivity=[e:60,d:50,a:40]
        try three.save(save)
        three=try StudioBook.load(save)
        precondition(three.prepare([],legacy:a))
        precondition(three.recent==[e,d,a,c] && three.roomActivity?[c]==30)
        precondition(!three.prepare([],legacy:a))
        var receiptsOnly=StudioBook()
        receiptsOnly.parcels=[old.parcels[0]]
        precondition(receiptsOnly.prepare(history,legacy:other,legacyName:"未开工"))
        precondition(receiptsOnly.themes==[c:0] && receiptsOnly.recent==[c] && receiptsOnly.roomNames==[:])
        print("PASS newest four, extra live rooms, timestamp ordering, idle replacement, migration, temporary exclusions, room-name privacy")
    }
}
