import Foundation

@main struct AwayReportTests {
    typealias Row=[String:Any]

    static func row(_ id:String, _ state:String, _ at:Double, turn:String="one",
                    parent:String="", kind:String="input")->Row {
        ["id":id,"turn":turn,"parent":parent,"state":state,"at":at,"studio":"room",
         "source":id.hasPrefix("cindy:") ? "cindy" : "codex","waitingKind":kind,
         "step":"private-test-text","discussion":["title":"private-test-text"]]
    }
    static func receipt(_ id:String, _ at:Double, turn:String="one")->Parcel {
        Parcel(id:id,turn:turn,at:at,assistants:0)
    }
    static func main() {
        var report=AwayReport()
        func poll(_ now:Double, _ since:Double?, _ rows:[Row], _ parcels:[Parcel]=[],
                  online:[String]=["codex","cindy"]) {
            report.update(rows:rows,parcels:parcels,online:online,since:since,now:now)
        }
        func events(_ key:String)->[Row] { report.json![key] as! [Row] }
        func keys(_ key:String)->[String] { events(key).map { $0["key"] as! String } }
        func deliveries()->[String] { report.json!["deliveries"] as! [String] }
        let old=row("old","waiting",20)
        poll(20,nil,[old])
        poll(35,30,[row("quick","waiting",31)])
        poll(89.9,nil,[row("quick","waiting",31)])
        precondition(report.json==nil)

        // No polls while asleep. The return poll itself includes new events,
        // late historical imports, a duplicate old request and a failed helper.
        let historical=receipt("legacy",100)
        poll(100,nil,[old,row("bad","failed",80)],[historical])
        poll(100,100,[old,row("bad","failed",80)],[historical])
        let waiting=row("cindy:helper","waiting",120,parent:"cindy:lead")
        let failed=row("failed","failed",122)
        let fresh=receipt("done",152)
        let parcels=[fresh,historical,receipt("late",20)]
        poll(160,nil,[waiting,waiting,failed,row("old","waiting",115),row("other","failed",80),
                      row("bad","failed",140),row("child","failed",130,parent:"foo"),
                      row("future","waiting",202),row("nan","aborted",.nan)],parcels)
        let first=report.json!["id"] as! String
        precondition(report.json!["since"] as? Double==100 && report.json!["until"] as? Double==160)
        precondition(keys("waits")==["cindy:helper/one"] && events("waits")[0]["at"] as? Double==120)
        precondition(keys("errors")==["failed/one"] && deliveries()==[fresh.key])
        precondition(events("errors")[0]["state"] as? String=="failed")
        let data=try! JSONSerialization.data(withJSONObject:report.json!)
        precondition(!String(decoding:data,as:UTF8.self).contains("private-test-text"))
        report.dismiss("stale")
        poll(164,nil,[waiting,failed,row("new","waiting",162)],parcels)
        precondition(report.json?["id"] as? String==first && keys("waits")==["cindy:helper/one"])
        poll(168,nil,[row("cindy:helper","working",167,parent:"cindy:lead"),
                      row("failed","working",167,turn:"two")],parcels)
        precondition(keys("waits").isEmpty && keys("errors").isEmpty && deliveries()==[fresh.key])
        var archived=fresh
        archived.read=true
        poll(169,nil,[],[archived])
        precondition(report.json==nil)

        // A known hand can go down and up in the same turn. A transient
        // request and a failure followed by a retry must both disappear.
        poll(190,nil,[old])
        poll(210,200,[row("old","working",201),row("temporary","waiting",202),
                       row("retry","aborted",205),row("aged","aborted",207)])
        let again=row("old","waiting",212)
        poll(275,200,[again,row("temporary","done",218),row("retry","working",220,turn:"two")])
        precondition(report.json==nil)
        let newest=receipt("done",272,turn:"two")
        let recent=[newest,receipt("done",240),receipt("busy",229),receipt("active",228)]
        let finalRows=[again,row("helper","working",240,parent:"busy"),row("active","waiting",252,turn:"two")]
        poll(800,nil,finalRows,recent)
        precondition(keys("waits")==["old/one","active/two"] && keys("errors")==["aged/one"])
        precondition(events("errors")[0]["state"] as? String=="aborted" && deliveries()==[newest.key])
        let second=report.json!["id"] as! String
        report.dismiss(first)
        precondition(report.json?["id"] as? String==second && second != first)
        poll(810,803,finalRows,recent)
        poll(820,nil,finalRows,recent)
        precondition(report.json?["id"] as? String==second)
        report.dismiss(second)
        poll(821,nil,finalRows,recent)
        precondition(report.json==nil)

        // A stale connector cannot announce a pending request or an error.
        // A saved receipt remains actionable even without its provider.
        let stale=[row("cindy:x","failed",840),row("cindy:y","waiting",842)]
        let persisted=receipt("cindy:z",855)
        poll(852,830,stale)
        poll(898,nil,stale,[persisted],online:["codex"])
        precondition(keys("waits").isEmpty && keys("errors").isEmpty && deliveries()==[persisted.key])
        poll(900,nil,[],[receipt("cindy:z",900,turn:"two"),persisted])
        precondition(report.json==nil)
        poll(910,910,[])
        poll(980,nil,[])
        precondition(report.json==nil)

        // A retry can already be delivered by the time its signal ages out.
        poll(1010,1000,[row("retried","failed",1007),row("stopped","aborted",1009)])
        let retry=receipt("retried",1030,turn:"two")
        poll(1070,nil,[],[retry])
        precondition(keys("errors")==["stopped/one"] && deliveries()==[retry.key])
        poll(1080,nil,[],[receipt("stopped",1075,turn:"two"),retry])
        precondition(keys("errors").isEmpty && deliveries()==[retry.key])
        print("PASS away threshold, sleep, live waits, failures, receipts, follow-ups, offline sources and dismissal")
    }
}
