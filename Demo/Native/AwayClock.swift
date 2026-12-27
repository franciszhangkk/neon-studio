// Track one continuous absence, even across idle, hidden and locked states.
// AwayReport owns the 60-second threshold and closes the interval on nil.
struct AwayClock {
    private var previousTime:Double?
    private var wasVisible=false
    private var quietSince=0.0
    private var away=false

    mutating func sample(now:Double, visible:Bool, idle:Double) -> Double? {
        guard now.isFinite else { return away ? quietSince : nil }
        defer { previousTime=now; wasVisible=visible }

        // An idle counter can predate launch or the return to this window.
        guard let last=previousTime, now>=last, !visible || wasVisible else {
            quietSince=now
            away = !visible
            return away ? now : nil
        }
        if !visible {
            if !away { quietSince=now }
            away=true
            return quietSince
        }
        guard idle.isFinite, idle>=0 else {
            quietSince=now
            away=false
            return nil
        }

        // Both clocks are sampled separately. Hold the exact start across
        // small timing differences; any fresh input ends a running interval,
        // even if the next poll comes more than a second after that input.
        let input=now-idle
        if idle<1 || input>quietSince+0.1 {
            let returning=away
            quietSince=max(quietSince,input)
            away=false
            if returning || idle<1 { return nil }
        }
        away=now-quietSince>=1
        return away ? quietSince : nil
    }
}
