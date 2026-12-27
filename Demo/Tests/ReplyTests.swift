import Foundation

@main struct ReplyTests {
    static func main() throws {
        let local = CommandLine.arguments.contains("--roundtrip")
        let home = local ? URL(fileURLWithPath:ProcessInfo.processInfo.environment["HOME"]!) :
            FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let root = home.appendingPathComponent("Library/Application Support/NeonStudio/Replies")
        if !local { try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true) }
        defer { if !local { try? FileManager.default.removeItem(at:home) } }
        let folder=home.appendingPathComponent("example").path
        let project:WorkRow = ["active":true,"studio":StudioFloor.folderID(folder)]
        let id="30000000-1111-2222-3333-111111111111", turn="80000000-1111-2222-3333-aaaaaaaabbbb"
        var row:WorkRow = ["id":id,"turn":turn,"state":"waiting","source":"codex","parent":"",
            "studio":StudioFloor.folderID(folder),"at":37.0,"waitingKind":"input","questionID":"q-初稿"]
        if local {
            let reader=CodexReader(project:folder,home:home.appendingPathComponent(".codex"),allProjects:true)
            row=StudioFloor.normalize(try reader.snapshot(),source:"codex").first!
            precondition(row["questionID"] as? String=="q-初稿")
        }
        let stamp=row["at"] as! Double
        let channel=StudioReplies(directory:root)
        func projectRow(_ change:WorkRow = [:], projects:[WorkRow] = [project]) -> WorkRow {
            channel.update([row.merging(change){ _,new in new }],projects:projects)[0]
        }
        let key=id+"/"+turn
        for changes:WorkRow in [["waitingKind":"approval"],["state":"done"],["source":"cindy"],
                              ["parent":id],["guest":"gemini"],["questionID":""]] {
            let check=projectRow(changes)
            precondition(check["replyID"] == nil && check["questionID"] == nil)
        }
        let manual=projectRow(projects:[])
        let ref=manual["questionRef"] as! String
        precondition(manual["replyID"] == nil && manual["questionID"] == nil)
        precondition(channel.question([manual],key:key,at:stamp,ref:ref)?.item=="q-初稿")
        precondition(channel.question([manual],key:key,at:stamp+1,ref:ref)==nil)
        precondition(channel.question([manual],key:key,at:stamp,ref:"bad")==nil)
        var unauthorized=""
        channel.send([manual],key:key,at:stamp,id:ref,answer:"test",script:nil){unauthorized=$0}
        precondition(unauthorized=="stale")
        let current=projectRow()
        let hash=current["replyID"] as! String
        precondition(hash.count==32 && current["questionID"] == nil)
        for (at,ref) in [(stamp+1,hash),(stamp,"bad")] {
            var result=""
            channel.send([current],key:key,at:at,id:ref,answer:"test",script:nil){ result=$0 }
            precondition(result=="stale")
        }
        var empty=""
        channel.send([current],key:key,at:stamp,id:hash,answer:" ",script:nil){ empty=$0 }
        precondition(empty=="failed")
        let ack=root.appendingPathComponent(hash+".ack")
        if local {
            let script=URL(fileURLWithPath:CommandLine.arguments.last!)
            var results=[String]()
            for _ in 0..<2 {
                channel.send([current],key:key,at:stamp,id:hash,answer:"先看开放式，标注入口。\n保留 & < > 🏠",script:script) { results.append($0) }
            }
            precondition(channel.decorate(current)["replyState"] as? String == "sending")
            let end=Date(timeIntervalSinceNow:20)
            while results.isEmpty && Date()<end { RunLoop.current.run(until:Date(timeIntervalSinceNow:0.05)) }
            precondition(results==["sent"],"Unexpected status \(results)")
        } else {
            precondition(current["replyState"] as? String=="connecting")
            try Data().write(to:ack)
        }
        let restarted=StudioReplies(directory:root).update([row],projects:[project])[0]
        precondition(restarted["state"] as? String=="working" && restarted["replyID"]==nil && restarted["waitingKind"]==nil && restarted["questionRef"]==nil)
        row["questionID"]="q-第二题"
        let next=projectRow()
        precondition(channel.question([next],key:key,at:stamp,ref:ref)==nil)
        precondition(next["replyID"] as? String != hash && next["state"] as? String=="waiting")
        print("PASS reply routing, hand dismissal, isolation and restart")
    }
}
