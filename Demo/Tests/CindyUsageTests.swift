import Foundation
import CryptoKit
import SQLite3

@main struct CindyUsageTests {
    static func main() throws {
        var calendar=Calendar(identifier:.gregorian)
        calendar.timeZone=TimeZone(identifier:"Asia/Shanghai")!
        if CommandLine.arguments.contains("--live") {
            let now=Date()
            let usage=try CindyUsage().snapshot(since:UsageDay.range(now:now,calendar:calendar)[0],now:now,calendar:calendar)
            let today=UsageDay.key(now,calendar:calendar)
            let details=usage.threads.values.compactMap{$0[today]}
            print("Cindy daily counters",usage.days.count,"today",usage.days[today].map(String.init) ?? "unknown",
                  "cached",usage.cached[today].map(String.init) ?? "unknown",
                  "session sum",details.reduce(0,+),"sessions",details.count,"balance samples",usage.quotas.count)
            return
        }
        let now=calendar.date(from:DateComponents(year:2026,month:12,day:17,hour:0,minute:1))!
        let ms=Int(now.timeIntervalSince1970)*1000
        let fm=FileManager.default
        let dir=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at:dir,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:dir)}
        func db(_ account:String) -> URL {dir.appendingPathComponent("cindy-"+account+".db")}
        func writeSQL(_ account:String,_ sql:String) {
            var handle:OpaquePointer?
            precondition(sqlite3_open(db(account).path,&handle)==SQLITE_OK)
            defer {sqlite3_close(handle)}
            precondition(sqlite3_exec(handle,sql,nil,nil,nil)==SQLITE_OK)
        }
        func owner(_ account:String) -> URL {
            let digest=SHA256.hash(data:Data(account.utf8)).prefix(10).map{String(format:"%02x",$0)}.joined()
            return dir.appendingPathComponent("owners/"+digest)
        }
        func publish(_ account:String,_ file:String,_ data:[String:Any]) throws {
            let dest=owner(account).appendingPathComponent(file)
            try fm.createDirectory(at:dest.deletingLastPathComponent(),withIntermediateDirectories:true)
            try JSONSerialization.data(withJSONObject:data).write(to:dest,options:.atomic)
        }
        let statusFile="ghost-fs/_ns__local__studio-status/status.json"
        let combinedFile="ghost-fs/_ns__local__studio-discussion/status.json"
        let walletFile="menubar-credit-samples.json"
        func wallet(_ account:String,_ key:String,_ amount:Double,time:Int=0) throws {
            let at=ms+time
            try publish(account,walletFile,["version":1,"key":key,"samples":[
                ["available":amount,"atMs":at],["available":100,"atMs":at-1000]
            ]])
        }
        let reader=CindyUsage(directory:dir)
        func snapshot() throws -> ProviderUsage {
            try reader.snapshot(since:UsageDay.range(now:now,calendar:calendar)[0],now:now,calendar:calendar)
        }
        let schema="""
          CREATE TABLE daily_session_usage(day TEXT,session_id TEXT,tokens INTEGER);
          CREATE TABLE daily_model_usage(day TEXT,input_tokens INTEGER,output_tokens INTEGER,
                                         cache_read_tokens INTEGER,cache_create_tokens INTEGER);
          """
        writeSQL("a",schema+"""
          INSERT INTO daily_model_usage VALUES
            ('2026-12-10',500,0,0,0),('2026-12-11',0,0,0,0),
            ('2026-12-17',1,2,3,4),('2026-12-17',11,12,13,14),('2026-12-18',400,0,0,0);
          INSERT INTO daily_session_usage VALUES
            ('2026-12-17','one',19),('2026-12-17','two',41),('2026-12-16','one',120),
            ('2026-12-10','one',500),('2026-12-18','one',400);
          """)
        try wallet("a","cn:CNY",0)
        var result=try snapshot()
        precondition(result.days==["2026-12-11":0,"2026-12-16":120,"2026-12-17":60])
        precondition(result.cached==["2026-12-11":0,"2026-12-17":34])
        precondition(result.threads["one"]==["2026-12-16":120,"2026-12-17":19])
        precondition(result.quotas.first?.value=="CNY 0.00" && result.quotas.first?.asOf==now.timeIntervalSince1970)
        precondition(!fm.fileExists(atPath:db("a").path+"-shm") && !fm.fileExists(atPath:db("a").path+"-wal"))
        writeSQL("b",schema+"""
          INSERT INTO daily_model_usage VALUES('2026-12-17',0,0,1,0),('2026-12-16',0,0,20,2);
          INSERT INTO daily_session_usage VALUES('2026-12-17','three',1);
          """)
        try wallet("b","quota:global:USD",123.4567)
        result=try snapshot()
        precondition(result.days["2026-12-17"]==61 && result.quotas.isEmpty)
        precondition(result.cached["2026-12-17"]==35)
        precondition(result.days["2026-12-16"]==142 && result.cached["2026-12-16"]==nil)
        try publish("b",combinedFile,["version":1,"writtenAt":ms,"droppedAt":0,"sessions":[]])
        result=try snapshot()
        precondition(result.quotas.map(\.value)==["USD 123.4567"])
        try publish("b",statusFile,["version":1,"writtenAt":ms])
        result=try snapshot()
        precondition(result.quotas.count==1 && result.quotas.first?.title=="组织剩余额度")
        precondition(result.quotas.first?.value=="USD 123.4567" && result.quotas.first?.fraction==nil)
        precondition(result.days["2026-12-17"]==61) // two plugins, one wallet and one day ledger
        try publish("b",statusFile,["version":1,"writtenAt":ms-46000])
        try publish("a",statusFile,["version":1,"writtenAt":ms])
        result=try snapshot()
        precondition(result.quotas.isEmpty) // distinct owners on different plugin versions
        try publish("b",combinedFile,["version":1,"writtenAt":ms-46000])
        result=try snapshot()
        precondition(result.quotas.first?.value=="CNY 0.00")
        try publish("b",combinedFile,["version":2,"writtenAt":ms])
        result=try snapshot()
        precondition(result.quotas.first?.value=="CNY 0.00")
        try publish("b",statusFile,["version":1,"writtenAt":ms])
        result=try snapshot()
        precondition(result.quotas.isEmpty)
        try publish("b",statusFile,["version":1,"writtenAt":ms-46000])
        try wallet("a","global:USD",0.000000007,time:-3600000)
        result=try snapshot()
        precondition(result.quotas.first?.value=="USD 0.000000007" && result.balanceNote.contains("历史"))
        for (key,offset) in [("global:USD",20000),("cn:CNY",-31*86400000),("unknown",0)] {
            try wallet("a",key,10,time:offset)
            result=try snapshot()
            precondition(result.quotas.isEmpty)
        }
        try fm.removeItem(at:owner("a").appendingPathComponent(walletFile))
        try fm.createSymbolicLink(at:owner("a").appendingPathComponent(walletFile),withDestinationURL:owner("b").appendingPathComponent(walletFile))
        try fm.createSymbolicLink(at:db("duplicate"),withDestinationURL:db("a"))
        writeSQL("b","UPDATE daily_session_usage SET session_id='one';")
        writeSQL("bad",schema+"INSERT INTO daily_model_usage VALUES('2026-12-17',-1,0,0,0);")
        result=try snapshot()
        precondition(result.threads["one"]==nil && result.threads["two"]?["2026-12-17"]==41)
        precondition(result.quotas.isEmpty && result.days["2026-12-17"]==61 && result.tokenNote.contains("部分"))
        precondition(result.cached.isEmpty)
        print("PASS Cindy daily counters, session fallback, cache, date boundaries, zero, profile, budget, age, symlinks and partial stores")
    }
}
