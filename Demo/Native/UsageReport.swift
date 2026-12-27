import Foundation

// These counters are intentionally separate from StudioBook and the 2 s
// activity observer. Backfilling usage never creates staff or game credits.
struct UsageReport {
    let at: Date
    let days: [String]
    let platforms: [String:ProviderUsage]

    func json(known:Set<String>, cli:AgQuota?, busy:Bool, now:Date = Date()) -> [String:Any] {
        var sources=[String:Any]()
        let valid=Set(days)
        func clean(_ input:[String:Int]) -> [String:Int] {
            input.filter { valid.contains($0.key) && (0...9_007_199_254_740_991).contains($0.value) }
        }
        for (source,usage) in platforms {
            let prefix=source=="codex" ? "" : source+":"
            var staff=[String:[String:Int]]()
            // Only IDs already known to the floor can cross the WebKit bridge.
            for (id,series) in usage.threads where known.contains(prefix+id) {
                staff[prefix+id]=clean(series)
            }
            let ag=source=="antigravity" ? cli : nil
            let quotas=(ag?.quotas ?? usage.quotas).compactMap { $0.json(at:now.timeIntervalSince1970) }
            let cache=clean(usage.cached).filter { $0.value <= (usage.days[$0.key] ?? -1) }
            sources[source]=["days":clean(usage.days),"cached":cache,"threads":staff,"quotas":quotas,
                             "tokenNote":usage.tokenNote,"balanceNote":ag?.note ?? usage.balanceNote,
                             "login":ag?.login ?? false] as [String:Any]
        }
        return ["at":at.timeIntervalSince1970,"days":days,"platforms":sources,"busy":busy]
    }
}

/// Access only on the dedicated serial usage queue.
final class UsageReader {
    private let codex=CodexUsage(), anti=AntigravityUsage(), cindy=CindyUsage()

    func read(now:Date=Date()) -> UsageReport {
        var cal=Calendar(identifier:.gregorian)
        cal.timeZone = .current
        let range=UsageDay.range(now:now,calendar:cal)
        let days=range.map {UsageDay.key($0,calendar:cal)}
        func readOne(_ reader:(Date,Date,Calendar)throws->ProviderUsage) -> ProviderUsage {
            do { return try reader(range[0],now,cal) }
            catch {
                return ProviderUsage(tokenNote:"暂时无法读取本机用量",balanceNote:"暂无可用余额记录")
            }
        }
        return UsageReport(at:now,days:days,platforms:[
            "codex":readOne(codex.snapshot),"antigravity":readOne(anti.snapshot),"cindy":readOne(cindy.snapshot),
            "deepseek":readOne(DeepSeek.usage)
        ])
    }
}
