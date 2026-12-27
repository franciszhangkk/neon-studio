import Foundation
import CryptoKit

typealias WorkRow = [String:Any]

// Normalize provider IDs before they reach the ledger. Keep bare Codex UUIDs
// so pre-0.3 receipts and turns already in flight retain their original keys.
enum StudioFloor {
    // Older books might have a theme for an unassigned session, with no rows
    // left to tell us it was temporary.
    static let oldTemporaryRooms = Set(["codex","antigravity","cindy","deepseek"].map { folderID("unassigned:"+$0) })
    // IDs of live-test rooms leaked by builds predating fixture isolation.
    // Match identities, never a display name: real projects may be named project.
    static let legacyFixtureRooms: Set<String> = [
        "66772e127d4638e01ecd0f02", "87bb5be6024f4840a5b8b946"
    ]
    static func isMonitoringFixture(_ path:String) -> Bool {
        guard path.hasPrefix("/") else { return false }
        if legacyFixtureRooms.contains(folderID(path)) { return true }
        var folder=URL(fileURLWithPath:path).standardizedFileURL.resolvingSymlinksInPath()
        while folder.path != "/" {
            if FileManager.default.fileExists(atPath:folder.appendingPathComponent(".neon-live-project").path) { return true }
            folder.deleteLastPathComponent()
        }
        return false
    }
    static func monitoringRows(_ input:[WorkRow]) -> [WorkRow] {
        let blocked=Set(input.compactMap { row -> String? in
            guard row["parent"] as? String == "",
                  isMonitoringFixture(row["project"] as? String ?? "") else { return nil }
            return row["id"] as? String
        })
        return input.filter {
            !blocked.contains($0["id"] as? String ?? "") &&
            !blocked.contains($0["parent"] as? String ?? "")
        }
    }
    static func folderID(_ folder:String) -> String {
        let path = folder.hasPrefix("/") ? URL(fileURLWithPath:folder).standardizedFileURL.resolvingSymlinksInPath().path : folder
        return SHA256.hash(data:Data(path.precomposedStringWithCanonicalMapping.utf8)).prefix(12).map {String(format:"%02x",$0)}.joined()
    }
    static func identity(_ key:String) -> (source:String,id:String) {
        let parts=key.split(separator:":",maxSplits:1)
        return parts.count == 2 ? (String(parts[0]),String(parts[1])) : ("codex",key)
    }

    // Resolve against the current poll, never a parent or URL supplied by the page.
    // A later question can reuse the same conversation and turn.
    static func requestTarget(_ rows:[WorkRow], key:String, at:Double, kind:String) -> String? {
        guard at.isFinite else { return nil }
        var target:String?
        for row in rows {
            guard let id=row["id"] as? String, !id.isEmpty,
                  let turn=row["turn"] as? String, !turn.isEmpty, id+"/"+turn==key else { continue }
            guard target==nil, row["guest"]==nil, row["state"] as? String=="waiting",
                  (row["at"] as? NSNumber)?.doubleValue==at,
                  (row["waitingKind"] as? String ?? "")==kind,
                  let source=row["source"] as? String, ["codex","cindy","antigravity","deepseek"].contains(source),
                  identity(id).source==source, let parent=row["parent"] as? String else { return nil }
            if parent.isEmpty {
                target=id
            } else {
                guard identity(parent).source==source,
                      rows.contains(where: {
                          $0["id"] as? String==parent && $0["parent"] as? String=="" &&
                          $0["source"] as? String==source && $0["guest"]==nil
                      }) else { return nil }
                target=parent
            }
        }
        return target
    }

    static func normalize(_ input:[WorkRow], source:String) -> [WorkRow] {
        var folders=[String:(String,String,Bool)]()
        for r in input where r["parent"] as? String == "" {
            guard let id=r["id"] as? String else { continue }
            let folder=r["project"] as? String ?? ""
            if folder.hasPrefix("/") {
                folders[id]=(folderID(folder),URL(fileURLWithPath:folder).standardizedFileURL.resolvingSymlinksInPath().lastPathComponent,false)
            } else {
                folders[id]=(folderID("unassigned:"+source),"临时工作区",true)
            }
        }
        let prefix=source=="codex" ? "" : source+":"
        return input.compactMap { record in
            guard let id=record["id"] as? String, let parent=record["parent"] as? String,
                let (studio,name,temporary)=folders[parent.isEmpty ? id : parent] else {return nil}
            var row=record
            row.removeValue(forKey:"project")
            row["id"]=prefix+id
            row["parent"]=parent.isEmpty ? "" : prefix+parent
            row["studio"]=studio
            row["folderName"]=name
            row["temporary"]=temporary
            row["source"]=source
            return row
        }
    }

    // Empty parent marks a main conversation. It is never a group key.
    static func visible(_ rows:[WorkRow], since:Double, parcels:[Parcel])->[WorkRow] {
        let unread=Set(parcels.filter{!$0.read}.map(\.key))
        let live=Set(rows.compactMap { row -> String? in
            guard let id=row["id"] as? String, let parent=row["parent"] as? String else {return nil}
            if active(row) { return parent.isEmpty ? id : parent }
            guard parent.isEmpty else {return nil}
            let key=id+"/"+(row["turn"] as? String ?? "")
            if unread.contains(key) || (row["at"] as? Double ?? 0) >= since {return id}
            return nil
        })
        return rows.filter { live.contains($0["id"] as? String ?? "") || live.contains($0["parent"] as? String ?? "") }
    }

    static func active(_ row:WorkRow)->Bool {
        ["working","waiting"].contains(row["state"] as? String ?? "")
    }
}

extension StudioBook {
    private static let themeIDs=0..<5

    mutating func prepare(_ rows:[WorkRow],legacy:String,legacyName:String = "") -> Bool {
        let fixtures=StudioFloor.legacyFixtureRooms
        let hadFixtures = fixtures.contains { id in
            themes?[id] != nil || roomNames?[id] != nil || roomActivity?[id] != nil ||
            recent?.contains(id) == true || lamps?.contains(id) == true || parcels.contains { $0.studio == id }
        }
        if hadFixtures {
            for id in fixtures {
                themes?.removeValue(forKey:id)
                roomNames?.removeValue(forKey:id)
                roomActivity?.removeValue(forKey:id)
                lamps?.remove(id)
            }
            recent?.removeAll { fixtures.contains($0) }
            parcels.removeAll { fixtures.contains($0.studio ?? "") }
        }
        var changed=hadFixtures
        if themes == nil {
            themes=[:]
            if lamps == nil { lamps=[] }
            if lamp { lamps?.insert(legacy) }
            for id in lamps ?? [] { themes?[id]=0 }
            // A 0.2 receipt predates room IDs. If a later receipt already
            // names its room, don't create an unrelated legacy room as well.
            for i in parcels.indices {
                let id=parcels[i].studio ?? legacy
                parcels[i].studio=id
                themes?[id]=0
            }
            changed=true
        }
        let active=rows.filter(StudioFloor.active).compactMap{$0["studio"] as? String}
        var temporary=StudioFloor.oldTemporaryRooms
        for row in rows where row["temporary"] as? Bool == true {
            if let id=row["studio"] as? String { temporary.insert(id) }
        }
        let live=Set(active)
        let projects=live.subtracting(temporary)
        if remember(rows,projects:projects,temporary:temporary,legacy:legacy,legacyName:legacyName) { changed=true }

        guard active.contains(where:{themes?[$0]==nil}) else { return changed }
        // Count each occupied room once, including idle neighbors. A room
        // keeps its chosen theme even when several projects picked the same one.
        let idle=(recent ?? []).filter{ !live.contains($0) }.prefix(max(0,Self.residentZones-live.count))
        let onFloor=live.union(idle)
        var counts=Array(repeating:0,count:Self.themeIDs.count)
        var usage=counts
        for (id,style) in themes ?? [:] where Self.themeIDs.contains(style) {
            usage[style]+=1
            if onFloor.contains(id) { counts[style]+=1 }
        }
        for id in active where themes?[id]==nil {
            // Lowest ID breaks ties so a fresh book starts with the original
            // three designs. Count each assignment before picking the next.
            let index=Self.themeIDs.min {
                (counts[$0],usage[$0],$0) < (counts[$1],usage[$1],$1)
            }!
            themes?[id]=index
            counts[index]+=1
            usage[index]+=1
            changed=true
        }
        return changed
    }

    private mutating func remember(_ rows:[WorkRow],projects:Set<String>,temporary:Set<String>,
                                   legacy:String,legacyName:String) -> Bool {
        // Only a live assignment can bring an unseen folder onto the floor.
        // Terminal rows may update rooms the player already owns.
        let known=Set((themes ?? [:]).keys).subtracting(temporary).union(projects)
        // Consult undated decorations only for migration. New providers can
        // also own temporary themes, which must stay off the idle floor.
        var candidates=recent.map { known.intersection($0) } ?? known
        candidates.formUnion(projects)
        var dates=roomActivity ?? [:]
        var names=roomNames ?? [:]
        func name(_ id:String,_ value:String) {
            let leaf=(value as NSString).lastPathComponent
            if !leaf.isEmpty && leaf != "/" && leaf != "." && leaf != ".." { names[id]=leaf }
        }
        func touch(_ id:String,_ at:Double) {
            if at.isFinite && at > (dates[id] ?? 0) { dates[id]=at }
        }
        if known.contains(legacy),names[legacy]==nil { name(legacy,legacyName) }
        // Earlier saves kept only three timestamps. Recover the missing
        // candidate from known named folders and their delivery history.
        // Never promote a provider's unidentified temporary decoration.
        let fillFromHistory = (recent?.count ?? Self.residentZones) < Self.residentZones &&
            names.keys.contains { known.contains($0) && !candidates.contains($0) }
        if fillFromHistory { candidates.formUnion(known.intersection(names.keys)) }
        if roomActivity == nil || fillFromHistory {
            for parcel in parcels {
                if let id=parcel.studio,candidates.contains(id) { touch(id,parcel.at) }
            }
        }
        for row in rows {
            guard let id=row["studio"] as? String,known.contains(id) else { continue }
            if let title=row["folderName"] as? String { name(id,title) }
            guard let state=row["state"] as? String,
                  ["working","waiting","done","aborted","failed"].contains(state) else { continue }
            candidates.insert(id)
            touch(id,(row["at"] as? NSNumber)?.doubleValue ?? 0)
        }
        // Equal timestamps keep the saved order across providers and polls.
        // For undated old decorations favor a purchased lamp, then a stable ID.
        let previous=recent ?? []
        let ordered=candidates.sorted { a,b in
            let x=dates[a] ?? 0, y=dates[b] ?? 0
            if x != y { return x>y }
            let i=previous.firstIndex(of:a) ?? Int.max, j=previous.firstIndex(of:b) ?? Int.max
            if i != j { return i<j }
            let litA=lamps?.contains(a)==true, litB=lamps?.contains(b)==true
            if litA != litB { return litA }
            return a<b
        }
        let next=Array(ordered.prefix(Self.residentZones))
        dates=dates.filter { next.contains($0.key) }
        guard recent != next || roomNames != names || roomActivity != dates else { return false }
        recent=next
        roomNames=names
        roomActivity=dates
        return true
    }

    mutating func restyle(_ id:String, theme:Int)->Bool {
        guard let old=themes?[id],old != theme,Self.themeIDs.contains(theme) else {return false}
        themes?[id]=theme
        return true
    }
}
