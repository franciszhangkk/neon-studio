import Foundation

@main
struct DiscussionTests {
    static func main() throws {
        let fm=FileManager.default
        let folder=fm.temporaryDirectory.appendingPathComponent("discussion-"+UUID().uuidString).resolvingSymlinksInPath()
        let root=folder.appendingPathComponent("NeonStudio/Discussions")
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:folder)}
        let source=DiscussionSource(support:folder)
        try invitationRules(source,folder,root)
        let now=Date().timeIntervalSince1970
        let thread=UUID().uuidString.lowercased(),turn=UUID().uuidString.lowercased()
        let file=root.appendingPathComponent(thread+"-"+turn+".json")
        let lead:WorkRow=["source":"codex","id":thread,"turn":turn,"parent":"","studio":"room","state":"working","at":now]
        var other=lead
        other["id"]=UUID().uuidString.lowercased()
        let active=[lead,other]
        let reports=root.appendingPathComponent("assessments")
        try fm.createDirectory(at:reports,withIntermediateDirectories:true)
        let report=reports.appendingPathComponent(file.lastPathComponent)
        let token=String(repeating:"e",count:32)
        var task:WorkRow=["host":"codex","thread":thread,"turn":turn,"at":now,"flags":["choice"],"grade":"B",
                          "reason":"两种布局各有利弊","available":1,"note":"","conditions":["choice","verify","coupled"]]
        try JSONSerialization.data(withJSONObject:task).write(to:report)
        let independent=source.snapshot(active,now:now)
        precondition((independent.rows[0]["assessment"] as? WorkRow)?["grade"] as? String=="B")
        precondition(independent.rows[1]["assessment"]==nil && independent.meetings.isEmpty)
        var newer=lead
        newer["turn"]=UUID().uuidString.lowercased()
        precondition(source.snapshot([newer],now:now).rows[0]["assessment"]==nil)
        task.merge(["state":"pending","approval":token,"topic":"预览","preview":"请复核","roster":["gemini"],"expires":now+45]){_,n in n}
        try JSONSerialization.data(withJSONObject:task).write(to:report)
        func count(_ t:Double)->Int {(source.snapshot(active,now:t).status["confirmations"] as? [WorkRow])?.count ?? -1}
        precondition(count(now)==1 && count(now+46)==0)
        var pendingSnapshot=source.readSnapshot(now:now)
        func pending(_ rows:[WorkRow],_ at:Double=now)->Int {
            (pendingSnapshot.project(rows,now:at).status["confirmations"] as? [WorkRow])?.count ?? -1
        }
        precondition(pending(active)==1 && pending([newer])==0 && pending([])==0 && pending(active,now+46)==0)
        var alreadyEnded=lead
        alreadyEnded["state"]="done"
        precondition(pending([alreadyEnded])==0)
        pendingSnapshot.dismissConfirmation(token)
        precondition(pending(active)==0,"A cached snapshot must not revive a locally answered confirmation")
        for answer in ["/yes", "/no"] {
            do {try source.answerInvitation(token+answer);preconditionFailure("Retired confirmation accepted")} catch {}
        }
        precondition(!fm.fileExists(atPath:reports.appendingPathComponent(token+".reply").path))
        precondition(count(now)==1,"Historical pending data remains a read-only projection")
        try fm.removeItem(at:report)
        print("PASS task binding without meetings, fresh turn isolation, consent expiry, revocation and single decision")
        let topic="产品图标的排列"
        var data:WorkRow=["thread":thread,"turn":turn,"topic":topic,"provider":"cindy","state":"asking",
                          "at":now,"id":String(repeating:"a",count:32)]
        var messages:[WorkRow]=[["at":now,"speaker":"codex","text":"请给我一个反例。"]]
        func write() throws {
            data["messages"]=messages
            try JSONSerialization.data(withJSONObject:data).write(to:file,options:.atomic)
        }
        let beat=folder.appendingPathComponent("Cindy/owners/00000000000000000000/ghost-fs/_ns__local__studio-discussion/heartbeat.json")
        try fm.createDirectory(at:beat.deletingLastPathComponent(),withIntermediateDirectories:true)
        try JSONSerialization.data(withJSONObject:["version":1,"at":now]).write(to:beat)
        try write()
        var cached=source.readSnapshot(now:now)
        cached.status["deepseek"]=false
        cached.status["deepseekModel"]="deepseek-flash"
        // Simulate a slow discussion read arriving after the platform task
        // finishes or starts its next turn. Never replace fresh monitoring data
        // with the old main row, or attach old guests to a different turn.
        var finished=lead
        finished["state"]="done"
        finished["at"]=now+1
        finished["step"]="新监控结果"
        finished["studio"]="current-room"
        let late=cached.project([finished],now:now+1)
        let projected=cached.project([finished],now:now+1,localize:{"en:"+$0})
        let speech=projected.meetings[thread+"/"+turn]!["messages"] as! [WorkRow]
        precondition((speech.last!["text"] as! String).hasPrefix("en:"))
        precondition(!(speech.first!["text"] as! String).hasPrefix("en:"))
        let localized=late.decorate(StudioBook(),english:true)
        precondition((localized["leisure"] as? WorkRow)?["catName"] as? String=="Mochi")
        var named=StudioBook()
        named.credits=123
        precondition(named.storyAction(#"{"op":"begin","chapter":1}"#,at:1) == .updated)
        precondition(named.storyAction(#"{"op":"advance","chapter":1,"step":0}"#,at:1) == .updated)
        precondition(named.storyAction(#"{"op":"advance","chapter":1,"step":1,"choice":"cafe"}"#,at:1) == .updated)
        precondition(named.updateLeisure("cat") == .updated && named.renameCat("年糕") == .updated)
        let custom=late.decorate(named,english:true)
        precondition((custom["leisure"] as? WorkRow)?["catName"] as? String=="年糕")
        precondition(late.rows[0]["state"] as? String=="done" && late.rows[0]["at"] as? Double==now+1)
        precondition(late.rows[0]["step"] as? String=="新监控结果")
        precondition(late.rows[1]["state"] as? String=="failed" && late.rows[1]["studio"] as? String=="current-room")
        precondition(late.status["deepseekModel"] as? String=="deepseek-flash")
        let nextTurn=cached.project([newer],now:now+2)
        precondition(nextTurn.rows.count==1 && nextTurn.rows[0]["turn"] as? String==newer["turn"] as? String)
        precondition(nextTurn.rows[0]["discussion"]==nil && nextTurn.meetings[thread+"/"+turn] != nil)
        precondition(cached.project([],now:now+2).rows.isEmpty)
        precondition(cached.project(active,now:now+120).rows[2]["state"] as? String=="failed")
        precondition(cached.project(active,now:now+86401).meetings.isEmpty)
        // A pure projection needs neither a readable cooperation service nor
        // the original files. Repeated projection does not accumulate guests.
        try fm.removeItem(at:file)
        for _ in 0..<3 {precondition(cached.project(active,now:now).rows.count==3)}
        precondition(source.readSnapshot(now:now).project(active,now:now).meetings.isEmpty)
        try write()
        print("PASS delayed discussion snapshot: current main state/turn, expiry, absent service, confirmation dismissal and no duplicated guests")
        let asking=source.snapshot(active,now:now)
        precondition(asking.status["cindy"] as? Bool==true && asking.status["paused"] as? Bool==true)
        precondition(asking.rows.count==3 && asking.rows[1]["discussion"]==nil)
        precondition(asking.rows[2]["parent"] as? String==thread && asking.rows[2]["guest"] as? String=="cindy")
        precondition(asking.rows[2]["studio"] as? String=="room")
        try JSONSerialization.data(withJSONObject:["version":1,"at":now,"mode":"opus","route":"SHARE"]).write(to:beat)
        let missing=source.snapshot(active,now:now).status
        precondition(missing["cindy"] as? Bool==false && missing["cindyRoute"] as? String=="SHARE")
        precondition(missing["cindyUnified"] as? Bool==false)
        try JSONSerialization.data(withJSONObject:["version":1,"at":now,"mode":"opus","route":"ready","unified":true]).write(to:beat)
        let connected=source.snapshot(active,now:now).status
        precondition(connected["cindy"] as? Bool==true && connected["cindyMode"] as? String=="opus")
        precondition(connected["cindyUnified"] as? Bool==true)
        let stalled=source.snapshot(active,now:now+120)
        precondition(stalled.status["cindy"] as? Bool==false && stalled.status["paused"] as? Bool==true)
        precondition(stalled.rows[2]["state"] as? String=="failed")
        var book=StudioBook()
        book.observe(asking.rows)
        precondition(book.credits==0)
        messages.append(["speaker":"cindy","text":"手机横屏时容易挡住按钮。","at":now,"model":"claude-opus-5-5"])
        data["state"]="replied"
        try write()
        let reply=source.snapshot(active,now:now+1)
        let d=reply.rows[0]["discussion"] as! WorkRow
        precondition((d["messages"] as! [WorkRow]).count==2)
        precondition((d["messages"] as! [WorkRow])[1]["model"] as? String=="Opus 5.5")
        precondition(reply.rows[2]["state"] as? String=="working")
        var complete=lead
        complete["state"]="done"
        let ended=source.snapshot([complete],now:now+2)
        precondition(ended.rows[1]["state"] as? String=="done")
        messages.append(["speaker":"codex","text":"给小屏保留安全区。","at":now])
        data["state"]="closed"
        try write()
        let closed=source.snapshot([complete],now:now+3)
        book.observe(closed.rows)
        precondition(book.credits==10 && book.parcels.count==1)
        let stored=String(decoding:try JSONEncoder().encode(book),as:UTF8.self)
        precondition(!stored.contains(topic) && !stored.contains("手机横屏"))
        var next=lead
        next["turn"]=UUID().uuidString.lowercased()
        let follow=source.snapshot([next],now:now+4)
        precondition(follow.rows.count==1 && follow.rows[0]["discussion"]==nil)
        let history=follow.decorate(book)["parcels"] as! [WorkRow]
        precondition((history[0]["discussion"] as! WorkRow)["topic"] as? String==topic)
        data["thread"]=other["id"]
        try write()
        precondition(source.snapshot(active).meetings.isEmpty)
        data["thread"]=thread
        data["provider"]="gemini"
        try write()
        precondition(source.snapshot(active).meetings.isEmpty) // provider and speaker disagree
        messages[1]["speaker"]="gemini"
        try write()
        let earlier = source.snapshot(active).rows
        precondition(earlier[2]["source"] as? String=="antigravity")
        precondition(((earlier[0]["discussion"] as! WorkRow)["messages"] as! [WorkRow])[1]["model"] == nil)
        messages[1]["model"]="gemini-4-hydrogen-medium"
        try write()
        let gemini = source.snapshot(active).rows[0]["discussion"] as! WorkRow
        precondition((gemini["messages"] as! [WorkRow])[1]["model"] as? String=="gemini-4-hydrogen-medium")
        try fm.setAttributes([.modificationDate:Date(timeIntervalSince1970:now-86401)],ofItemAtPath:file.path)
        precondition(source.snapshot(active).meetings.isEmpty && !fm.fileExists(atPath:file.path))
        let outside=folder.appendingPathComponent("other.json")
        try Data("{}".utf8).write(to:outside)
        try fm.createSymbolicLink(at:file,withDestinationURL:outside)
        precondition(source.snapshot(active).meetings.isEmpty && fm.fileExists(atPath:outside.path))
        try crossPlatform(source,root,now)
        print("PASS native discussions, provider binding, TTL, stall, pause, receipt isolation")
    }

    static func invitationRules(_ source:DiscussionSource,_ folder:URL,_ root:URL) throws {
        let manager=FileManager.default,marker=root.appendingPathComponent("paused")
        func refusedWithoutWrite() throws {
            let existed=manager.fileExists(atPath:marker.path)
            let previous=try? Data(contentsOf:marker)
            let operations:[() throws -> Void]=[
                {try source.setPaused(false)}, {try source.setPaused(true)},
                {try source.setInvitation("codex/gemini/yes")},
                {try source.setInvitation("codex/gemini/no")},
                {try source.setStrategy("reset/all")}, {try source.setStrategy("mode/active")},
                {try source.answerInvitation(String(repeating:"e",count:32)+"/yes")}
            ]
            for operation in operations {
                do {try operation();preconditionFailure("Retired write API accepted")} catch {}
                precondition(manager.fileExists(atPath:marker.path)==existed)
                precondition((try? Data(contentsOf:marker))==previous)
            }
        }
        try refusedWithoutWrite()
        precondition(source.invitationStatus["paused"] as? Bool==false)
        // Historical versions remain readable; no read grants current consent.
        let historical:WorkRow=["version":2,"paused":true,"allowed":["gemini":["codex"]],
                               "conditions":["verify"],"confirm":true]
        try JSONSerialization.data(withJSONObject:historical).write(to:marker)
        let loaded=DiscussionSource(support:folder).invitationStatus
        precondition(loaded["conditions"] as? [String]==["verify"] && loaded["confirm"] as? Bool==true)
        precondition((loaded["inviteRules"] as? [String:[String]])?["gemini"]==["codex"])
        try refusedWithoutWrite()
        try Data("bad".utf8).write(to:marker)
        precondition(source.invitationStatus["inviteRulesError"] as? Bool==true)
        try refusedWithoutWrite()
        try manager.removeItem(at:marker)
        let outside=folder.appendingPathComponent("do-not-change")
        try Data("preserve".utf8).write(to:outside)
        try manager.createSymbolicLink(at:marker,withDestinationURL:outside)
        precondition(source.invitationStatus["paused"] as? Bool==true)
        try refusedWithoutWrite()
        let preserved=try Data(contentsOf:outside)
        precondition(preserved==Data("preserve".utf8))
        try manager.removeItem(at:marker)
        try Data().write(to:marker)
        try refusedWithoutWrite()
        precondition(source.invitationStatus["paused"] as? Bool==true)
        print("PASS retired policy and confirmation APIs refuse writes, preserve pause and read historical data")
    }

    static func crossPlatform(_ source:DiscussionSource,_ root:URL,_ now:Double) throws {
        let uuid="9527aafe-3548-4d2b-8ff8-bf41a15605de",turnID="fc0478e4-21c3-408e-bd44-717560876071"
        let hosts=[
            ("codex",uuid,turnID,uuid+"-"+turnID),
            ("gemini",uuid,"0","gemini-8a26a8438fda9beebfc3e71a24bafdaace7449098d5587ac5f731a7cfe9b81fc"),
            ("deepseek","session-demo","2","deepseek-e552b78e906909e25fa81df8ae1b03b0b31455b6e0f39ef65538abe316855cca"),
            ("cindy","sid_Test-2","turn_9","cindy-21e0d23c01a90fbb9527737853b402775ae8fd848012b955ee8d4cb48064eb96")
        ]
        func platform(_ p:String)->String { p=="gemini" ? "antigravity":p }
        func say(_ p:String)->WorkRow { ["at":now,"speaker":p,"text":"公开问题或意见"] }
        for (host,thread,turn,filename) in hosts {
            let file=root.appendingPathComponent(filename+".json")
            let raw:WorkRow=["id":thread,"turn":turn,"parent":"","state":"working","at":now]
            let lead=StudioFloor.normalize([raw],source:platform(host))[0]
            let others=hosts.map{$0.0}.filter{$0 != host}
            var record:WorkRow=["thread":thread,"turn":turn,"topic":"方案取舍","host":host,
                                "at":now,"id":String(repeating:"b",count:32)]
            func sample(_ mode:String,_ invited:[String],_ target:String,_ state:String,_ speakers:[String]) throws -> DiscussionSource.Feed {
                record["mode"]=mode
                record["provider"]=invited[0]
                record["guests"]=invited
                record["target"]=target
                record["messages"]=speakers.map(say)
                record["state"]=state
                try JSONSerialization.data(withJSONObject:record).write(to:file,options:.atomic)
                return source.snapshot([lead],now:now)
            }
            let guests=Array(others.prefix(2))
            for first in others {
                let reply=try sample("B",[first],first,"replied",[host,first])
                precondition(reply.rows.count==2 && reply.rows[1]["source"] as? String==platform(first))
                precondition(reply.rows[1]["parent"] as? String==lead["id"] as? String)
                let d=reply.rows[0]["discussion"] as! WorkRow
                precondition(d["host"] as? String==host && d["mode"] as? String=="B")
            }
            let a=guests[0],b=guests[1]
            let pending=try sample("C",guests,b,"asking",[host,a,host])
            precondition(pending.rows.count==3)
            let ids=pending.rows.dropFirst().compactMap{$0["id"] as? String}
            precondition(Set(ids).count==2)
            precondition((pending.rows[2]["step"] as! String).contains("正在回复"))
            precondition((pending.rows[1]["step"] as! String).contains("听取"))
            var child=lead
            child["parent"]="another"
            precondition(source.snapshot([child],now:now).rows[0]["discussion"]==nil)
            var wrong=lead
            wrong["source"]=platform(a)
            precondition(source.snapshot([wrong],now:now).rows[0]["discussion"]==nil)
            let missing=try sample("C",guests,b,"failed",[host,a,host,"system"])
            precondition(missing.rows.count==3 && missing.rows[2]["state"] as? String=="failed")
            let final=try sample("C",guests,a,"closed",[host,a,host,b,host,a,host])
            precondition(final.rows.count==3 && final.rows[2]["state"] as? String=="done")
            var delivered=lead
            delivered["state"]="done"
            var ledger=StudioBook()
            ledger.observe(pending.rows)
            ledger.observe(source.snapshot([delivered],now:now).rows)
            let receipts=source.snapshot([],now:now).decorate(ledger)["parcels"] as! [WorkRow]
            precondition(receipts.count==1 && ledger.credits==10)
            let saved=receipts[0]["discussion"] as! WorkRow
            precondition(saved["guests"] as? [String]==guests && (saved["messages"] as! [WorkRow]).count==7)
            for (mode,list,target,speakers) in [
                ("B",guests,b,[host,a,host,b]),("C",guests,b,[host,b,host,a]),
                ("C",[host],host,[host,host]),("C",[a,a],a,[host,a]),
                ("C",guests,a,[host,a,host,b]),("A",[a],a,[host,a])
            ] {
                let invalid=try sample(mode,list,target,"replied",speakers)
                precondition(invalid.meetings.isEmpty)
            }
            record["turn"]=turn=="0" ? "1":uuid
            let mistitled=try sample("B",[a],a,"replied",[host,a])
            precondition(mistitled.meetings.isEmpty)
            try FileManager.default.removeItem(at:file)
        }
        print("PASS twelve host routes, stable guest identities, group seats, transcript validation and receipt history")
    }
}
