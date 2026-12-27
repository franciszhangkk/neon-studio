import Foundation

// A missing day means the source didn't report a counter. A measured zero
// stays distinct from a missing value, including at the midnight boundary.
enum UsageDay {
    static func key(_ date: Date, calendar: Calendar) -> String {
        let c = calendar.dateComponents([.year,.month,.day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }

    static func range(now: Date, calendar: Calendar) -> [Date] {
        let today = calendar.startOfDay(for: now)
        return (-6...0).compactMap { calendar.date(byAdding: .day, value: $0, to: today) }
    }
}

struct UsageQuota {
    let title: String
    let value: String
    let fraction: Double?
    let asOf: Double
    let resetsAt: Double?

    init(title:String, value:String, fraction:Double? = nil, asOf:Double, resetsAt:Double? = nil) {
        self.title=title
        self.value=value
        self.fraction=fraction
        self.asOf=asOf
        self.resetsAt=resetsAt
    }

    func json(at time: Double) -> [String:Any]? {
        guard asOf.isFinite, asOf>0, asOf<=time+60, !title.isEmpty, !value.isEmpty else { return nil }
        var row: [String:Any] = ["title":title, "value":value, "asOf":asOf]
        if let end=resetsAt {
            guard end.isFinite, end>time else { return nil }
            row["resetsAt"]=end
        }
        if let f=fraction {
            guard f.isFinite, (0...1).contains(f) else { return nil }
            row["fraction"]=f
        }
        return row
    }
}

struct ProviderUsage {
    var days: [String:Int] = [:]
    var cached: [String:Int] = [:] // subset of days, never added to the total again
    var threads: [String:[String:Int]] = [:]
    var quotas: [UsageQuota] = []
    var tokenNote = ""
    var balanceNote = ""
}
