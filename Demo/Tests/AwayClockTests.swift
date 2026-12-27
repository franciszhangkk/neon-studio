@main struct AwayClockTests {
    static func main() {
        var clock=AwayClock()
        func sample(_ now:Double, _ idle:Double, visible:Bool=true)->Double? {
            clock.sample(now:now,visible:visible,idle:idle)
        }

        // Already idle at launch. Do not charge the time before the app opened.
        precondition(sample(100,7200)==nil)
        precondition(sample(100.5,7200.5)==nil)
        precondition(sample(102,7202)==100)
        precondition(sample(160,7260)==100)
        precondition(sample(161,0)==nil)
        precondition(sample(163,2)==161)
        precondition(sample(165,3.98)==161)

        // Input early in a two-second poll interval still ends the absence.
        precondition(sample(167,1.75)==nil)
        precondition(sample(169,3.75)==165.25)
        precondition(sample(170,0,visible:false)==165.25)
        precondition(sample(225,0,visible:false)==165.25)
        precondition(sample(226,90)==nil)
        precondition(sample(228,92)==226)
        precondition(sample(229,0.25)==nil)
        precondition(sample(230,0.5)==nil)
        precondition(sample(231,0,visible:false)==231)
        precondition(sample(232,0,visible:false)==231)
        precondition(sample(234,0)==nil)

        // Backwards wall clock, invalid input and launching out of view.
        precondition(sample(236,2)==234)
        precondition(sample(50,400)==nil)
        precondition(sample(52,.infinity)==nil)
        precondition(sample(54,-1)==nil)
        precondition(sample(56,400)==54)
        clock=AwayClock()
        precondition(sample(1000,900,visible:false)==1000)
        precondition(sample(1200,0)==nil)
        #if AWAY_REPORT_TEST
        testReports()
        #endif
        print("PASS away clock startup, idle jitter, keyboard and mouse resets, hiding, sleep and return")
    }

    #if AWAY_REPORT_TEST
    static func testReports() {
        var clock=AwayClock(), report=AwayReport()
        var receipts=[Parcel]()
        func poll(_ now:Double, _ idle:Double, visible:Bool=true) {
            let start=clock.sample(now:now,visible:visible,idle:idle)
            report.update(rows:[],parcels:receipts,online:["codex"],since:start,now:now)
        }
        poll(100,1000)
        receipts.insert(Parcel(id:"brief",turn:"1",at:101,assistants:0),at:0)
        poll(102,1002)
        poll(159.75,0)
        precondition(report.json==nil)
        poll(161.75,2)
        receipts.insert(Parcel(id:"idle",turn:"1",at:180,assistants:0),at:0)
        poll(217.75,57.99)
        poll(219.75,0)
        let id=report.json!["id"] as! String
        precondition(report.json?["since"] as? Double==159.75)
        precondition(report.json?["deliveries"] as? [String]==["idle/1"])
        poll(220,0,visible:false)
        poll(222,0)
        precondition(report.json?["id"] as? String==id)
        poll(224,2)
        poll(226,0,visible:false)
        receipts.insert(Parcel(id:"sleep",turn:"1",at:250,assistants:0),at:0)
        poll(282,120)
        precondition(report.json?["since"] as? Double==222)
        precondition(report.json?["deliveries"] as? [String]==["sleep/1"])
    }
    #endif
}
