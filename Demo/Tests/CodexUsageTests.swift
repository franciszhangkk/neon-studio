import Foundation
import SQLite3

@main struct CodexUsageTests {
    static func main() throws {
        if CommandLine.arguments.contains("--live") {
            let now=Date(),cal=Calendar.current
            let source=CodexUsage(),start=UsageDay.range(now:now,calendar:cal).first!
            for i in 0...1 {
                let t=Date()
                let row=try source.snapshot(since:start,now:now,calendar:cal)
                print("Codex usage",i==0 ? "cold" : "warm",Int(-1000*t.timeIntervalSinceNow),"ms",
                      row.days.count,"days",row.threads.count,"threads",row.quotas.count,"quota rows",
                      row.tokenNote,row.balanceNote)
                precondition(row.days.values.reduce(0,+)==row.threads.values.reduce(0){$0+$1.values.reduce(0,+)})
                precondition(row.cached.allSatisfy{ $0.value>=0 && $0.value<=(row.days[$0.key] ?? -1) })
                if i==1 {
                    let today=UsageDay.key(now,calendar:cal)
                    print("Today",row.days[today].map(String.init) ?? "unknown",
                          "cached",row.cached[today].map(String.init) ?? "unknown",
                          "days with known cache",row.cached.count)
                }
            }
            return
        }
        let fm=FileManager.default
        let root=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let folder=root.appendingPathComponent("sessions"),archive=root.appendingPathComponent("archived_sessions")
        try fm.createDirectory(at:folder,withIntermediateDirectories:true)
        try fm.createDirectory(at:archive,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:root)}
        let main=folder.appendingPathComponent("main.jsonl"),sub=archive.appendingPathComponent("sub.jsonl")
        let date=try Date("2026-12-17T01:00:00Z",strategy:.iso8601)
        var calendar=Calendar(identifier:.gregorian)
        calendar.timeZone=TimeZone(identifier:"Asia/Shanghai")!
        let today="2026-12-17",previous="2026-12-16"
        var db:OpaquePointer?
        precondition(sqlite3_open(root.appendingPathComponent("state_5.sqlite").path,&db)==SQLITE_OK)
        defer {sqlite3_close(db)}
        func exec(_ sql:String) { precondition(sqlite3_exec(db,sql,nil,nil,nil)==SQLITE_OK) }
        exec("CREATE TABLE threads (id TEXT,rollout_path TEXT,created_at INTEGER,updated_at INTEGER,thread_source TEXT)")
        @discardableResult func index(_ file:URL,_ source:String)->String {
            let id=UUID().uuidString
            exec("INSERT INTO threads VALUES ('\(id)','\(file.path)',\(Int(date.timeIntervalSince1970)-86400),\(Int(date.timeIntervalSince1970)),'\(source)')")
            return id
        }
        let mainID=index(main,"user"),childID=index(sub,"subagent")
        let reader=CodexUsage(home:root)
        func snapshot(_ now:Date=date) throws -> ProviderUsage {
            try reader.snapshot(since:UsageDay.range(now:now,calendar:calendar).first!,now:now,calendar:calendar)
        }
        func event(_ at:String,_ total:Int,_ last:Int,rate:String="null",cache:Int?=nil,sum:Int?=nil)->String {
            let recent=cache.map{",\"cached_input_tokens\":\($0)"} ?? ""
            let aggregate=sum.map{",\"cached_input_tokens\":\($0)"} ?? ""
            return """
            {"timestamp":"\(at)","type":"event_msg","payload":{"type":"token_count","info":{"total_token_usage":{"total_tokens":\(total)\(aggregate)},"last_token_usage":{"total_tokens":\(last)\(recent)}},"rate_limits":\(rate)}}

            """
        }
        let reset=Int(date.timeIntervalSince1970)+1800
        let rate="""
        {"limit_id":"codex","primary":{"window_minutes":10080,"used_percent":50.0,"resets_at":\(reset)},"secondary":{"window_minutes":300,"used_percent":100,"resets_at":\(reset)},"credits":{"balance":"17.25"}}
        """
        let before=event("2026-12-16T15:59:59Z",912,12,cache:4,sum:900)
        let after=event("2026-12-16T16:00:00.001Z",998,86,rate:rate,cache:80,sum:980)
        let large=String(repeating:"x",count:512*1024*2-91)+"\n"
        let partial=event("2026-12-16T16:05:00Z",1000,2,rate:"{\"primary\":{\"unknown\":true}}")
        try Data((large+before+after+after+partial.dropLast()).utf8).write(to:main)
        try Data(event("2026-12-16T23:59:58Z",56,56,cache:12).utf8).write(to:sub)
        let ignored=folder.appendingPathComponent("guardian.jsonl")
        try Data(event("2026-12-16T23:59:58Z",888,888).utf8).write(to:ignored)
        index(ignored,"guardian_review")
        let one=try snapshot()
        precondition(one.days==[previous:12,today:142])
        precondition(one.cached==[previous:4,today:92])
        precondition(one.threads[childID]==[today:56] && one.threads[mainID]==[previous:12,today:86])
        precondition(one.quotas.map(\.value)==["剩余 50%","剩余 0%","剩余 17.25"])
        precondition(one.quotas.map(\.fraction)==[0.5,0,nil])
        let repeated=try snapshot()
        precondition(repeated.days==one.days && repeated.cached==one.cached)
        let append=try FileHandle(forWritingTo:main)
        try append.seekToEnd()
        let newRate=rate.replacingOccurrences(of:"\"17.25\"",with:"null")
        let quotaOnly=event("2026-12-17T00:13:00Z",1000,2,rate:newRate)
        try append.write(contentsOf:Data(("\n"+quotaOnly).utf8))
        try append.close()
        let two=try snapshot()
        precondition(two.days==[previous:12,today:144])
        precondition(two.cached==[previous:4]) // one unknown read hides the whole day's subset
        precondition(two.quotas.count==2 && !two.balanceNote.isEmpty)
        let expired=try snapshot(date.addingTimeInterval(1801))
        precondition(expired.quotas.isEmpty)
        calendar.timeZone=TimeZone(secondsFromGMT:0)!
        let utc=try snapshot()
        precondition(utc.days==[previous:156] && utc.cached.isEmpty)
        try Data(event("2026-12-17T00:08:00Z",0,0,cache:0,sum:0).utf8).write(to:main,options:.atomic)
        let outside=root.appendingPathComponent("outside.jsonl")
        try Data(after.utf8).write(to:outside)
        let link=folder.appendingPathComponent("link.jsonl")
        try fm.createSymbolicLink(at:link,withDestinationURL:outside)
        index(outside,"user");index(link,"user")
        let changed=try snapshot()
        precondition(changed.days==[previous:56,today:0] && changed.threads.count==2)
        precondition(changed.cached==[previous:12,today:0])
        let resetCount=event("2026-12-17T00:08:00Z",100,100,cache:50,sum:50)
        let restarted=event("2026-12-17T00:09:00Z",5,5,cache:2,sum:2)
        let foreign=event("2026-12-17T00:10:00Z",6,1).replacingOccurrences(of:"\"payload\":{",with:"\"payload\":{\"thread_id\":\"\(childID)\",")
        try Data((resetCount+restarted+foreign).utf8).write(to:main,options:.atomic)
        let alias=folder.appendingPathComponent("alias.jsonl")
        try fm.linkItem(at:sub,to:alias)
        index(alias,"user")
        let resetRows=try snapshot()
        precondition(resetRows.days==[previous:56,today:105])
        precondition(resetRows.cached==[previous:12,today:52])
        let different=event("2026-12-17T00:12:00Z",106,6,cache:4,sum:55)
        for bad in [different, event("2026-12-17T00:12:00Z",106,6,cache:7),
                    different.replacingOccurrences(of:"\"cached_input_tokens\":4",with:"\"cached_input_tokens\":\"?\""),
                    different.replacingOccurrences(of:"\"cached_input_tokens\":4",with:"\"input_tokens\":1,\"cached_input_tokens\":4")] {
            try Data((resetCount+bad).utf8).write(to:main,options:.atomic)
            let missing=try snapshot()
            precondition(missing.days[today]==106 && missing.cached==[previous:12])
        }
        var largeDay=CodexUsage.Day()
        largeDay.add(9_007_199_254_740_991,100)
        precondition(largeDay.tokens != nil && largeDay.cached==100)
        largeDay.add(1,1)
        precondition(largeDay.tokens==nil && largeDay.cached==nil)
        print("PASS Codex token deltas, cache completeness and overflow, inherited totals, local midnight, assistant, archives, repeats, partial lines, quota expiry, timezone change and path containment")
    }
}
