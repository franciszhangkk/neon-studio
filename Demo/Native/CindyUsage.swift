import Foundation
import CryptoKit
import SQLite3

/// Read Cindy's own local-day counters. The model and session tables are two
/// views of the same spending, so they must never be added to one another.
final class CindyUsage {
    private let directory: URL
    private let fm = FileManager.default
    private enum Failure: Error { case unreadable, invalid }
    private struct Store {
        let db: URL
        let owner: URL
    }

    init(directory: URL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Cindy")) {
        self.directory = directory.standardizedFileURL
    }

    private func stores() throws -> [Store] {
        let keys: Set<URLResourceKey> = [.isRegularFileKey,.isSymbolicLinkKey]
        let files = try fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:Array(keys),options:.skipsHiddenFiles)
        return files.compactMap { file in
            guard file.lastPathComponent.range(of:"^cindy-[A-Za-z0-9_-]{1,128}[.]db$",options:.regularExpression) != nil,
                  let attrs=try? file.resourceValues(forKeys:keys),
                  attrs.isRegularFile==true, attrs.isSymbolicLink==false else {return nil}
            let name=file.deletingPathExtension().lastPathComponent.dropFirst("cindy-".count)
            let digest=SHA256.hash(data:Data(name.utf8)).prefix(10).map{String(format:"%02x",$0)}.joined()
            return Store(db:file,owner:directory.appendingPathComponent("owners/"+digest))
        }
    }

    func snapshot(since:Date, now:Date, calendar:Calendar) throws -> ProviderUsage {
        let stores=try stores()
        let lower=UsageDay.key(since,calendar:calendar),upper=UsageDay.key(now,calendar:calendar)
        var usage=ProviderUsage(), readable=0
        var seen=Set<String>(),missingCache=Set<String>()
        for store in stores {
            do {
                let data=try read(store.db,lower,upper)
                var combined=usage.days,cached=usage.cached
                for (day,count) in data.days {try Self.add(count,day,to:&combined)}
                for (day,count) in data.cached {try Self.add(count,day,to:&cached)}
                usage.days=combined
                usage.cached=cached
                missingCache.formUnion(data.days.keys.filter {data.cached[$0]==nil})
                // The floor only carries session IDs. Never let one account's
                // drill-down replace another's if an ID occurs in both.
                for (id,series) in data.threads {
                    usage.threads[id]=seen.insert(id).inserted ? series : nil
                }
                readable+=1
            } catch { continue }
        }
        // A partially attributed day cannot provide a reliable cache fraction.
        if readable<stores.count {usage.cached.removeAll()}
        else {for day in missingCache {usage.cached.removeValue(forKey:day)}}
        usage.tokenNote=readable==0 ? "未读取到 Cindy 本机日账" :
            (readable<stores.count ? "仅部分本机账本可读，含缓存读写" : "本机各账号合计，含缓存读写")
        readBalances(stores,at:now.timeIntervalSince1970,into:&usage)
        return usage
    }

    private static func add(_ value:Int, _ day:String, to counts:inout [String:Int]) throws {
        let previous=counts[day] ?? 0
        guard value>=0,value<=9_007_199_254_740_991-previous else {throw Failure.invalid}
        counts[day]=previous+value
    }

    private func read(_ file:URL, _ lower:String, _ upper:String) throws -> ProviderUsage {
        let path=file.path
        let dormant = !fm.fileExists(atPath:path+"-wal") && !fm.fileExists(atPath:path+"-journal")
        if !dormant && !fm.fileExists(atPath:path+"-shm") {throw Failure.unreadable}
        for suffix in ["-wal","-shm","-journal"] {
            if (try? fm.destinationOfSymbolicLink(atPath:path+suffix)) != nil {throw Failure.unreadable}
        }
        var db:OpaquePointer?
        defer {sqlite3_close(db)}
        let uri=file.absoluteString + (dormant ? "?mode=ro&immutable=1" : "?mode=ro")
        guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil)==SQLITE_OK
            else {throw Failure.unreadable}
        sqlite3_busy_timeout(db,80)
        guard sqlite3_exec(db,"PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN",nil,nil,nil)==SQLITE_OK else {throw Failure.unreadable}

        var output=ProviderUsage(), fallback=[String:Int]()
        func scan(_ table:String, _ columns:String, _ visit:(String,OpaquePointer)throws->Void) throws -> Bool {
            var stmt:OpaquePointer?
            defer {sqlite3_finalize(stmt)}
            let sql="SELECT day,"+columns+" FROM "+table+" WHERE day BETWEEN ? AND ?"
            guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK,let stmt else {return false}
            for (i,day) in [lower,upper].enumerated() {
                guard sqlite3_bind_text(stmt,Int32(i+1),day,-1,unsafeBitCast(-1,to:sqlite3_destructor_type.self))==SQLITE_OK else {throw Failure.unreadable}
            }
            while true {
                switch sqlite3_step(stmt) {
                case SQLITE_DONE: return true
                case SQLITE_ROW:
                    guard sqlite3_column_bytes(stmt,0)==10,let day=sqlite3_column_text(stmt,0) else {throw Failure.invalid}
                    let key=String(cString:day)
                    guard key.range(of:"^[0-9]{4}-[01][0-9]-[0-3][0-9]$",options:.regularExpression) != nil else {throw Failure.invalid}
                    try visit(key,stmt)
                default: throw Failure.unreadable
                }
            }
        }
        let models=try scan("daily_model_usage","input_tokens,output_tokens,cache_read_tokens,cache_create_tokens") { day,stmt in
            for i:Int32 in 1...4 {
                guard sqlite3_column_type(stmt,i)==SQLITE_INTEGER else {throw Failure.invalid}
                let count=Int(sqlite3_column_int64(stmt,i))
                try Self.add(count,day,to:&output.days)
                if i==3 || i==4 {try Self.add(count,day,to:&output.cached)}
            }
        }
        let sessions=try scan("daily_session_usage","session_id,tokens") { day,stmt in
            guard sqlite3_column_type(stmt,2)==SQLITE_INTEGER else {throw Failure.invalid}
            let count=Int(sqlite3_column_int64(stmt,2))
            try Self.add(count,day,to:&fallback)
            guard sqlite3_column_bytes(stmt,1)<=128,let raw=sqlite3_column_text(stmt,1) else {return}
            let id=String(cString:raw)
            guard id.range(of:"^[a-zA-Z0-9_-]{1,128}$",options:.regularExpression) != nil else {return}
            try Self.add(count,day,to:&output.threads[id,default:[:]])
        }
        guard models || sessions else {throw Failure.invalid}
        for (day,count) in fallback {
            if let total=output.days[day] {
                if count>total {output.cached.removeValue(forKey:day)}
            } else {output.days[day]=count}
        }
        if dormant && (fm.fileExists(atPath:path+"-wal") || fm.fileExists(atPath:path+"-journal")) {throw Failure.unreadable}
        return output
    }

    // The menu bar retains its last successful credit observation separately
    // for every Cindy profile. Use a live status heartbeat to select a profile,
    // never the largest or most recently changed wallet among unrelated users.
    private struct Heartbeat:Decodable {let version:Int, writtenAt:Double}
    private struct Wallet:Decodable {
        struct Sample:Decodable {let atMs:Double, available:Double}
        let version:Int, key:String, samples:[Sample]
    }

    private func decode<T:Decodable>(_ type:T.Type, _ store:Store, _ relative:String) -> T? {
        let url=store.owner.appendingPathComponent(relative)
        let expected=directory.resolvingSymlinksInPath().appendingPathComponent("owners/"+store.owner.lastPathComponent+"/"+relative)
        guard let attrs=try? url.resourceValues(forKeys:[.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey]),
              attrs.isRegularFile==true,attrs.isSymbolicLink==false,(attrs.fileSize ?? Int.max)<=1_048_576,
              url.resolvingSymlinksInPath()==expected,
              let data=try? Data(contentsOf:url),data.count<=1_048_576 else {return nil}
        return try? JSONDecoder().decode(type,from:data)
    }

    private func online(_ store:Store, _ now:Double) -> Bool {
        // Count online owners, not plugins. During migration the same profile
        // can publish two heartbeats, or a different profile may still be live.
        for folder in ["_ns__local__studio-discussion","_ns__local__studio-status","_root__studio-status","studio-status","_ns/_root/studio-status"] {
            if let status=decode(Heartbeat.self,store,"ghost-fs/"+folder+"/status.json"),
               status.version==1,status.writtenAt>0,(-10...45).contains(now-status.writtenAt/1000) {return true}
        }
        return false
    }

    private func readBalances(_ stores:[Store],at now:Double,into usage:inout ProviderUsage) {
        let candidates=stores.count==1 ? stores : stores.filter{online($0,now)}
        guard candidates.count==1,let owner=candidates.first else {
            usage.balanceNote=stores.count>1 ? "多个 Cindy 账号，暂时无法确认当前钱包" : "未找到 Cindy 本机账户"
            return
        }
        usage.balanceNote="暂无 Cindy 菜单栏余额记录"
        guard let wallet=decode(Wallet.self,owner,"menubar-credit-samples.json"),
              wallet.version==1,wallet.samples.count<=2000,
              let reading=wallet.samples.max(by:{$0.atMs<$1.atMs}) else {return}
        let timestamp=reading.atMs/1000
        guard timestamp>0,timestamp<=now+10,now-timestamp<=30*86400,reading.available.isFinite else {return}
        let isBudget=wallet.key.hasPrefix("quota:")
        let currency:String
        switch wallet.key {
        case "cn:CNY","quota:cn:CNY","quota:global:CNY": currency="CNY"
        case "global:USD","quota:global:USD","quota:cn:USD": currency="USD"
        default: return
        }
        // Both are already in currency units. In quota mode Cindy records
        // max(0, budget - spend), not the budget ceiling or accumulated spend.
        guard !isBudget || reading.available>=0 else {return}
        let formatter=NumberFormatter()
        formatter.locale=Locale(identifier:"en_US_POSIX")
        formatter.numberStyle = .decimal
        formatter.minimumFractionDigits=2
        formatter.maximumFractionDigits=9
        formatter.usesGroupingSeparator=true
        guard let amount=formatter.string(from:NSNumber(value:reading.available)) else {return}
        let title=isBudget ? "组织剩余额度" : "Cindy 钱包"
        usage.quotas=[UsageQuota(title:title,value:currency+" "+amount,asOf:timestamp)]
        usage.balanceNote=now-timestamp>1800 ? "菜单栏历史读数，当前余额待更新" : "Cindy 菜单栏读数，订阅额度另计"
    }
}
