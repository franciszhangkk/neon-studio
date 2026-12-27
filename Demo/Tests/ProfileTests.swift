import Foundation

@main enum ProfileTests {
    static func main() throws {
        let folder="/tmp/studio-"+UUID().uuidString
        let studio=StudioFloor.folderID(folder),other=StudioFloor.folderID(folder+"-other")
        let owner=UUID().uuidString
        let archive=Parcel(id:owner,turn:"old",at:42,assistants:0,studio:studio)
        let active:WorkRow=["id":owner,"turn":"new","state":"working","source":"codex","studio":studio,
                            "parent":"","taskFocus":["subject":"气泡","intent":"tune"],"prompt":"PRIVATE"]
        let current=owner+"/new"
        func page(_ keys:[String],rows:[WorkRow]=[active],visible:[WorkRow]=[active],
                  parcels:[Parcel]=[archive],disabled:Set<String>=[],speech:Bool=true,english:Bool=false) -> ProfileCatalog? {
            ProfileCatalog(studio:studio,keys:keys,visible:visible,
                desk:StudioHandoff(rows:rows,parcels:parcels),disabled:disabled,taskSpeech:speech,english:english)
        }
        precondition(page([])==nil && page(Array(repeating:current,count:13))==nil)
        precondition(page([owner+"/../escape","untrusted","cindy:guess/main"])!.entries.isEmpty)
        precondition(page([current],visible:[])!.entries.isEmpty)
        for patch:WorkRow in [["parent":"parent"],["guest":true],["temporary":true],["source":"cindy"],["studio":other]] {
            let row=active.merging(patch){_,new in new}
            precondition(page([current,archive.key],rows:[row],visible:[row])!.entries.isEmpty)
        }
        let wrong=Parcel(id:owner,turn:"wrong",at:1,assistants:0,studio:other)
        precondition(page([wrong.key],parcels:[wrong])!.entries.isEmpty)
        let copy=Parcel(id:owner,turn:"new",at:1,assistants:0,studio:studio)
        let inFlight=page([current],parcels:[copy])!.items { _ in preconditionFailure("read a working turn") }
        precondition(inFlight.first?["title"] as? String=="调整气泡")
        let en=page([current],english:true)!.items { _ in preconditionFailure("read a working turn") }.first!
        precondition(en["title"] as? String=="" && en["controlledFocus"] as? [String:String]==["subject":"气泡","intent":"tune"])
        let muted=page([current],speech:false,english:true)!.items { _ in preconditionFailure("speech disabled") }
        precondition(muted.first?["controlledFocus"]==nil)
        for blocked in [page([current,archive.key],disabled:["codex"]),page([current,archive.key],speech:false)] {
            let rows=blocked!.items{ _ in preconditionFailure("disabled provider") }
            precondition(rows.count==2 && rows.allSatisfy{$0["title"] as? String=="" && $0["unavailable"] as? Bool==true})
        }
        let profile=page([current,archive.key,archive.key])!
        let privateMessages:[WorkRow]=[
            ["role":"user","text":"PRIVATE user","final":true],
            ["role":"assistant","text":"PRIVATE draft","final":false],
            ["role":"assistant","text":"PRIVATE questions","final":true,"questions":["?"]],
            ["role":"tool","text":"PRIVATE tool","final":true]
        ]
        let summary="""
        好的。已完成！
        ```shell
        PRIVATE command
        ```
        # 工位气泡避让
        小窗里已把气泡移到工位下方。请验收。
        [demo.md](/Users/PRIVATE/plan.md) 和 `layout.swift`
        https://example.org/PRIVATE
        PRIVATE@example.org
        password=PRIVATE
        /Users/PRIVATE/credentials.txt
        """
        func body(_ answer:String?=summary,_ name:String="工作室主页") -> WorkRow {
            let messages=privateMessages+(answer.map{[["role":"assistant","text":$0,"final":true] as WorkRow]} ?? [])
            return ["name":name,"messages":messages,"_generatedFiles":["/Users/PRIVATE/output.png"]]
        }
        var reads=[String]()
        let result=profile.items { entry in reads.append(entry.key);return (folder,body()) }
        precondition(reads==[archive.key] && result.count==2)
        precondition(result[0]["title"] as? String=="调整气泡" && result[0]["topic"] as? String=="")
        let record=result[1]
        precondition(record["title"] as? String=="工位气泡避让")
        precondition(record["excerpt"] as? String=="小窗里已把气泡移到工位下方。")
        precondition(record["topic"] as? String=="工作室主页" && record["unavailable"] as? Bool==false)
        precondition(record["filenames"] as? [String]==["demo.md","layout.swift"])
        let serialized=String(decoding:try JSONSerialization.data(withJSONObject:result),as:UTF8.self)
        precondition(!serialized.contains("PRIVATE") && !serialized.contains("plan.md"))
        let renamed=Parcel(id:owner,turn:"old",at:1,assistants:0,studio:studio,archiveLabel:"定稿")
        let manual=page([renamed.key],parcels:[renamed])!
        precondition(manual.items{_ in (folder,body())}.first?["title"] as? String=="定稿")
        precondition(manual.items{_ in nil}.first?["title"] as? String=="定稿")
        precondition(manual.items{_ in (folder+"-other",body())}.first?["topic"] as? String=="")
        precondition(manual.items{_ in (folder,body(nil))}.first?["unavailable"] as? Bool==true)
        let empty=profile.items{_ in (folder,body("好的！已完成。","password=PRIVATE"))}.last!
        precondition(empty["topic"] as? String=="" && empty["title"] as? String=="" && empty["excerpt"] as? String=="")
        let inline=profile.items{_ in (folder,body("好的，已修复气泡避让，窄窗口也可以显示完整内容。\n已替换[气泡.png](/Users/PRIVATE/temp.png)和`logo.svg`。"))}.last!
        precondition(inline["title"] as? String=="已修复气泡避让")
        precondition(inline["excerpt"] as? String=="已修复气泡避让，窄窗口也可以显示完整内容。")
        precondition(inline["filenames"] as? [String]==["气泡.png","logo.svg"])
        let long=profile.items{_ in (folder,body(String(repeating:"灯光",count:500)))}.last!
        precondition((long["title"] as? String)?.count==32 && (long["excerpt"] as? String)?.count==140)
        let providers=[("cindy","chat","message"),("deepseek","chat","17"),("antigravity",UUID().uuidString,"0")]
        for (provider,id,turn) in providers {
            let item=Parcel(id:provider+":"+id,turn:turn,at:1,assistants:0,studio:studio,provider:provider)
            let source=page([item.key],rows:[],visible:[],parcels:[item])!
            precondition(source.entries.first?.source==provider && source.entries.first?.readFinal==true)
        }
        print("PASS Profile page limits, identity, topic, private content, original excerpt, filename and label fallback")
    }
}
