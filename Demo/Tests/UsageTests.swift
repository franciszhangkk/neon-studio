import Foundation

@main enum UsageTests {
    static func main() {
        if CommandLine.arguments.contains("--live") {
            let dashboard=UsageReader().read()
            let today=dashboard.days.last!
            print("Local usage summary for",today)
            for key in dashboard.platforms.keys.sorted() {
                let usage=dashboard.platforms[key]!
                print(key,usage.days[today].map(String.init) ?? "unreported","cached",usage.cached[today].map(String.init) ?? "unreported",
                      usage.quotas.map { [$0.title,$0.value,String(Int($0.asOf)),String(Int($0.resetsAt ?? 0))] })
            }
            return
        }
        if CommandLine.arguments.contains("--check-cli") {
            let result=AgQuota.fetch()
            print("CLI quota windows",result.quotas.count,"login needed",result.login,"status",result.note)
            return
        }
        do {try checkProfiles()} catch {fatalError("CLI test fixture failed")}
        var calendar=Calendar(identifier:.gregorian)
        calendar.timeZone=TimeZone(identifier:"America/Los_Angeles")!
        let date=Date(timeIntervalSince1970:1773039600)
        let keys=UsageDay.range(now:date,calendar:calendar).map{UsageDay.key($0,calendar:calendar)}
        precondition(keys.count==7 && keys.first=="2026-03-03" && keys.last=="2026-03-09" && Set(keys).count==7)
        let sample=Data(#"""
        {"command":{"data":{"groups":[{"name":"Gemini","buckets":[
           {"remaining_fraction":0.4321,"window":"weekly","reset_time":"2026-03-13T17:21:05.432Z"},
           {"remaining_fraction":0,"window":"5h"},
           {"remaining_fraction":1,"window":"5h","reset_time":"1970-01-01T00:00:00Z"},
           {"remaining_fraction":0.4,"window":"5h","reset_time":"2023-10-11T00:00:00Z"},
           {"remaining_fraction":1.2,"window":"5h"},
           {"window":"weekly"}
        ]}]}}}
        """#.utf8)
        let quotas=AgQuota.parse(sample,now:date).quotas
        precondition(quotas.count==3 && quotas[0].value=="剩余 43.21%" && quotas[0].resetsAt != nil)
        precondition(quotas[1].fraction==0 && quotas[2].fraction==1 && quotas[2].resetsAt==nil)
        precondition(AgQuota.parse(Data(),now:date).quotas.isEmpty)
        precondition(quotas[0].json(at:quotas[0].resetsAt!)==nil)
        precondition(UsageQuota(title:"额度",value:"0",fraction:0,asOf:20).json(at:22) != nil)
        let data=ProviderUsage(days:[keys[0]:0,keys[1]:-1,"1999-01-01":123],
                                cached:[keys[0]:0,keys[1]:5],
                                threads:["known":[keys[0]:0],"other":[keys[1]:414]])
        let snapshot=UsageReport(at:date,days:keys,platforms:["cindy":data])
        let report=snapshot.json(known:["cindy:known","other"],cli:nil,busy:false,now:date)
        precondition(JSONSerialization.isValidJSONObject(report))
        let sources=report["platforms"] as! [String:[String:Any]]
        let cindy=sources["cindy"]!
        precondition(cindy["days"] as! [String:Int] == [keys[0]:0])
        precondition(cindy["cached"] as! [String:Int] == [keys[0]:0])
        precondition(cindy["threads"] as! [String:[String:Int]] == ["cindy:known":[keys[0]:0]])
        print("PASS usage calendar across DST, reported zero, reset, unknown and expired quota windows")
    }

    private static func checkProfiles() throws {
        let fm=FileManager.default, home=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let profile=home.appendingPathComponent("Library/Application Support/NeonStudio/GeminiProfile")
        try fm.createDirectory(at:profile,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:home)}
        let marker=profile.appendingPathComponent("login-verified")
        var calls=[String]()
        var response=AgQuota(quotas:[UsageQuota(title:"Gemini",value:"剩余 80%",asOf:1)],note:"connected")
        func check() -> AgQuota {
            calls=[]
            return AgQuota.resolve(home:home) { url in
                calls.append(url.path)
                return response
            }
        }
        precondition(check().login && calls.isEmpty)
        try Data().write(to:marker)
        let result=check()
        precondition(!result.login && result.quotas.count==1 && calls==[profile.path])
        let env=AgQuota.cliEnvironment(home:profile,directory:home)
        precondition(env["HOME"]==profile.path && env["TMPDIR"]==home.path)
        precondition(env["AGY_CLI_FORCE_FILE_TOKEN_STORAGE"]=="1")
        response=AgQuota(note:"network")
        precondition(check().note=="network" && calls==[profile.path])
        response=AgQuota(note:"signed out",login:true)
        precondition(check().login && calls==[profile.path])
        try fm.removeItem(at:marker)
        let target=home.appendingPathComponent("other")
        try Data().write(to:target)
        try fm.createSymbolicLink(at:marker,withDestinationURL:target)
        precondition(check().login && calls.isEmpty)
        print("PASS single CLI profile, missing verification, network, signed out and symlink rejection")
    }
}
