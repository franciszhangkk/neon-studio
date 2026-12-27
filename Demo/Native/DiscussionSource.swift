import Foundation
import CryptoKit

// Only this tool's public meeting notes are shared with the floor. Never put
// speeches in StudioBook or infer a relationship from an application or folder.
struct DiscussionSource {
    fileprivate struct Speech: Decodable {
        var speaker, text: String
        var at: Double
        var model: String? = nil
        var label: String? = nil
        var json: WorkRow {
            var item:WorkRow = ["speaker":speaker,"text":text,"at":at]
            if speaker=="cindy",let model,CindyModels.text(model) {
                if let label,CindyModels.text(label) {item["model"]=label}
                else if ["claude-opus-5-5","anthropic/claude-opus-5-5"].contains(model) {item["model"]="Opus 5.5"}
            }
            if speaker=="deepseek",let model,model.range(of:"^deepseek-[a-z0-9.-]{1,64}$",options:.regularExpression) != nil {item["model"]=model}
            if speaker=="gemini",let model,GeminiModels.valid(model) { item["model"]=model }
            return item
        }
    }
    fileprivate struct Identity {
        let leader,thread,turn:String
        static func source(_ platform:String) -> String { platform=="gemini" ? "antigravity" : platform }
        var leadID: String { leader=="codex" ? thread : Self.source(leader)+":"+thread }
        var key: String { leadID + "/" + turn }
        var filename:String {
            if leader=="codex" { return thread+"-"+turn+".json" }
            let digest=SHA256.hash(data:Data((thread+"\n"+turn).utf8)).map {String(format:"%02x",$0)}.joined()
            return leader+"-"+digest+".json"
        }
        var validIdentity:Bool {
            switch leader {
            case "codex": return UUID(uuidString:thread) != nil && UUID(uuidString:turn) != nil
            case "gemini": return UUID(uuidString:thread) != nil &&
                turn.range(of:"^[0-9]{1,18}\\z",options:.regularExpression) != nil
            case "cindy","deepseek": return [thread,turn].allSatisfy {
                $0.range(of:"^[A-Za-z0-9_-]{1,128}\\z",options:.regularExpression) != nil
            }
            default: return false
            }
        }
    }
    fileprivate struct Session: Decodable {
        let id, thread, turn, provider, topic: String
        let host, mode, target: String?
        let guests: [String]?
        var state: String
        var at: Double
        var messages: [Speech]
        // Older records were all led by Codex and contained one provider.
        var leader: String { host ?? "codex" }
        var visitors: [String] { guests ?? [provider] }
        var current: String { target ?? provider }
        var identity:Identity {Identity(leader:leader,thread:thread,turn:turn)}
        var key:String {identity.key}
        var leadID:String {identity.leadID}
        var filename:String {identity.filename}
        func guestID(_ platform:String) -> String {
            "guest:"+id+(platform==provider ? "" : ":"+platform)
        }
        var json: WorkRow {
            ["id":id,"topic":topic,"state":state,"host":leader,"mode":mode ?? "B",
             "provider":provider,"guests":visitors,"target":current,"guestID":guestID(provider),
             "guestIDs":Dictionary(uniqueKeysWithValues:visitors.map { ($0,guestID($0)) }),
             "at":at,"messages":messages.map(\.json)]
        }
        var valid: Bool {
            guard id.range(of:"^[a-f0-9]{32}\\z",options:.regularExpression) != nil,identity.validIdentity,
                  ["B","C"].contains(mode ?? "B"),visitors.first==provider,visitors.contains(current),
                  (mode=="C" ? visitors.count<=2 : visitors.count==1),
                  visitors.allSatisfy({ ["codex","gemini","cindy","deepseek"].contains($0) && $0 != leader }),
                  !topic.isEmpty,topic.count <= 80,
                  (1...7).contains(messages.count),messages.last?.at==at,
                  messages.allSatisfy({ !$0.text.isEmpty && $0.text.count<=2400 && $0.at>0 && $0.at<=at })
            else { return false }
            // Each guest enters on their first question. A pending guest has
            // not spoken yet, so include the recorded target in the order.
            var invited=[String]()
            for (i,message) in messages.enumerated() {
                if i%2==0 {
                    guard message.speaker==leader else {return false}
                } else if i==messages.count-1 && state=="failed" {
                    guard message.speaker=="system" else {return false}
                } else if !invited.contains(message.speaker) { invited.append(message.speaker) }
            }
            if !invited.contains(current) { invited.append(current) }
            guard invited==visitors else {return false}
            switch state {
            case "asking": return messages.count%2==1 && messages.count<=5
            case "closed": return messages.count%2==1 && messages.count>1 && messages[messages.count-2].speaker==current
            case "replied": return messages.count%2==0 && messages.last?.speaker==current
            case "failed": return messages.count%2==0
            default:return false
            }
        }
        mutating func reconcile(active:Bool,now:Double) {
            if state=="asking" && (!active || now-at > 110) {
                state="failed"
                messages.append(Speech(speaker:"system",text:active ? "等待回复超时" : "主任务已结束，本次讨论中断",at:min(now,at+110)))
            } else if state=="replied" && (!active || now-at > 180) {
                state="closed"
            }
        }
        func row(for platform:String,lead:WorkRow) -> WorkRow {
            let name=platform=="deepseek" ? "DeepSeek" : platform=="gemini" ? "Gemini" : platform.capitalized
            let activity=state=="asking" ? (platform==current ? "正在回复讨论":"正在听取其他意见") : state=="replied" ? "已发言，等待主理人回应" :
                state=="failed" ? "讨论未完成" : "讨论已结束"
            let phase=state=="failed" ? "failed":state=="closed" ? "done":"working"
            return ["id":guestID(platform),"parent":leadID,"turn":turn,"guest":platform,"source":Identity.source(platform),
                    "studio":lead["studio"] as? String ?? "","temporary":lead["temporary"] as? Bool ?? false,
                    "state":phase,"start":messages[0].at,"at":at,"step":name+" · "+activity,"log":[]]
        }
    }
    private let support:URL
    private var root:URL { support.appendingPathComponent("NeonStudio/Discussions") }
    private let manager=FileManager.default
    init(support:URL=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")) {
        self.support=support.standardizedFileURL.resolvingSymlinksInPath()
    }

    private func load<T:Decodable>(_ type:T.Type,_ url:URL,limit:Int=131072)->T? {
        guard url.resolvingSymlinksInPath().path==url.standardizedFileURL.path,
              let attrs=try? url.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),
              attrs.isRegularFile==true,(attrs.fileSize ?? Int.max)<=limit,
              let data=try? Data(contentsOf:url), data.count<=limit else {return nil}
        return try? JSONDecoder().decode(type,from:data)
    }
    // Older tools check only for the existence of this file. Keep the marker
    // whenever any direction is restricted so old sessions cannot bypass it.
    private var pauseURL:URL {root.appendingPathComponent("paused")}
    private struct Invitations:Codable {
        static let platforms=["codex","gemini","cindy","deepseek"]
        static let balanced=["choice","verify","coupled"]
        static let options=balanced+["explore"]
        var conditions:[String]?
        var confirm:Bool?
        var version=1
        var paused=false
        // Omitted hosts allow all other platforms. An explicit [] allows none.
        var allowed=[String:[String]]()
        var valid:Bool {
            let policyOK:Bool
            if let conditions {
                policyOK=version==2 && confirm != nil && Set(conditions).count==conditions.count &&
                    Set(conditions).isSubset(of:Self.options)
            } else {policyOK=version==1 && confirm==nil}
            return policyOK && allowed.allSatisfy { host, guests in
                Self.platforms.contains(host) && Set(guests).count==guests.count &&
                    guests.allSatisfy { $0 != host && Self.platforms.contains($0) }
            }
        }
    }
    private func invitations() throws -> Invitations {
        guard root.resolvingSymlinksInPath().path==root.path else {throw CocoaError(.fileReadNoPermission)}
        let attrs:[FileAttributeKey:Any]
        do { attrs=try manager.attributesOfItem(atPath:pauseURL.path) }
        catch let e as CocoaError where e.code == .fileReadNoSuchFile || e.code == .fileNoSuchFile {
            return Invitations()
        }
        guard attrs[.type] as? FileAttributeType == .typeRegular,
              let size=attrs[.size] as? NSNumber,size.intValue<=16384 else {throw CocoaError(.fileReadCorruptFile)}
        let bytes=try Data(contentsOf:pauseURL)
        if bytes.isEmpty { return Invitations(paused:true) }
        let rules=try JSONDecoder().decode(Invitations.self,from:bytes)
        guard rules.valid else {throw CocoaError(.fileReadCorruptFile)}
        return rules
    }
    // Retired write APIs must never alter the permanent legacy pause marker.
    // Active project consent and confirmations belong to the App runtime.
    func setPaused(_ paused:Bool) throws { throw CocoaError(.fileWriteNoPermission) }
    func setInvitation(_ value:String) throws { throw CocoaError(.fileWriteNoPermission) }
    func setStrategy(_ value:String) throws { throw CocoaError(.fileWriteNoPermission) }
    var invitationStatus:WorkRow {
        guard let rules=try? invitations() else {
            return ["paused":true,"inviteRulesError":true,"inviteRules":[String:[String]]()]
        }
        return ["conditions":rules.conditions ?? Invitations.balanced,"confirm":rules.confirm ?? false,
                "paused":rules.paused,"inviteRules":rules.allowed,"inviteRulesError":false]
    }
    private var assessmentRoot:URL {root.appendingPathComponent("assessments")}
    fileprivate struct Assessment:Decodable {
        let host,thread,turn,reason,grade,note:String
        let conditions,flags:[String]
        let available:Int
        let at:Double
        let state,approval,topic,preview:String?
        let expires:Double?
        let roster:[String]?
        var identity:Identity {Identity(leader:host,thread:thread,turn:turn)}
        func valid(_ filename:String,_ now:Double)->Bool {
            identity.validIdentity && filename==identity.filename && (-5...86400).contains(now-at) &&
            ["A","B","C"].contains(grade) && (0...2).contains(available) && !reason.isEmpty &&
            reason.count<=120 && note.count<=300 && Set(conditions).isSubset(of:Invitations.options) &&
            Set(flags).isSubset(of:Invitations.options+["impact"])
        }
        var json:WorkRow {
            ["grade":grade,"reason":reason,"available":available,"note":note,
             "conditions":conditions,"flags":flags,"state":state ?? ""]
        }
        func request(_ now:Double)->WorkRow? {
            guard state=="pending",let approval,approval.range(of:"^[a-f0-9]{32}\\z",options:.regularExpression) != nil,
                  let topic,!topic.isEmpty,topic.count<=80,let preview,!preview.isEmpty,preview.count<=1600,
                  let roster, !roster.isEmpty,roster.count <= (grade=="C" ? 2 : 1),grade != "A",
                  Set(roster).count==roster.count,roster.allSatisfy({$0 != host && Invitations.platforms.contains($0)}),
                  let expires,expires>now,expires-now<=50 else {return nil}
            return ["id":approval,"host":host,"leadID":identity.leadID,"turn":turn,"grade":grade,
                    "topic":topic,"preview":preview,"roster":roster,"expires":expires]
        }
    }

    func answerInvitation(_ value:String) throws { throw CocoaError(.fileWriteNoPermission) }
    struct Feed {
        var rows:[WorkRow]
        var meetings=[String:WorkRow]()
        var assessments=[String:WorkRow]()
        var status:WorkRow
        func decorate(_ book:StudioBook, english:Bool=false) -> WorkRow {
            var data=book.json
            // A user can explicitly name the cat 年糕. Only localize an unset name.
            if english, !book.hasCustomCatName, var leisure=data["leisure"] as? WorkRow {
                leisure["catName"]="Mochi"
                data["leisure"]=leisure
            }
            if !meetings.isEmpty || !assessments.isEmpty {
                data["parcels"]=book.parcels.map { item -> WorkRow in
                    var row=item.json
                    row["assessment"]=assessments[item.key]
                    if var d=meetings[item.key] {
                        if d["state"] as? String == "replied" { d["state"]="closed" }
                        row["discussion"]=d
                    }
                    return row
                }
            }
            return data
        }
    }

    /// The slow local I/O belongs on the discussion queue. Projection is pure
    /// and must use the latest monitoring rows when that I/O eventually ends.
    struct Snapshot {
        var status:WorkRow
        fileprivate var sessions=[Session]()
        fileprivate var assessments=[Assessment]()
        fileprivate var answered=Set<String>()

        mutating func dismissConfirmation(_ nonce:String) {answered.insert(nonce)}

        func project(_ rows:[WorkRow],now:Double=Date().timeIntervalSince1970,
                     localize:(String)->String = { $0 })->Feed {
            var feed=Feed(rows:rows,status:status)
            var leads=[String:Int]()
            for (i,row) in rows.enumerated() where row["parent"] as? String == "" && row["guest"]==nil {
                if let id=row["id"] as? String,let turn=row["turn"] as? String,
                   row["source"] as? String == StudioFloor.identity(id).source {leads[id+"/"+turn]=i}
            }
            var requests=[WorkRow]()
            for a in assessments where a.valid(a.identity.filename,now) {
                let key=a.identity.key
                var details=a.json
                if a.state=="approved",let expires=a.expires,expires>0,expires<=now {
                    details["state"]="expired";details["note"]="确认后未及时发出首问"
                } else if a.state=="pending" {
                    if let request=a.request(now),let nonce=a.approval {
                        if !answered.contains(nonce),let i=leads[key],StudioFloor.active(rows[i]) {
                            requests.append(request)
                        }
                    } else {details["state"]="expired";details["note"]="会前确认已过期"}
                }
                if let note=details["note"] as? String { details["note"]=localize(note) }
                feed.assessments[key]=details
                if let i=leads[key] {feed.rows[i]["assessment"]=details}
            }
            feed.status["confirmations"]=requests.sorted {($0["expires"] as? Double ?? 0)<($1["expires"] as? Double ?? 0)}
            for var session in sessions where (-5.0...86400.0).contains(now-session.at) {
                let lead=leads[session.key]
                session.reconcile(active:lead.map {StudioFloor.active(rows[$0])} ?? false,now:now)
                // Never translate a participant's speech or alter the saved meeting.
                for i in session.messages.indices where session.messages[i].speaker=="system" {
                    session.messages[i].text=localize(session.messages[i].text)
                }
                feed.meetings[session.key]=session.json
                guard let i=lead else {continue}
                feed.rows[i]["discussion"]=session.json
                feed.rows += session.visitors.map {session.row(for:$0,lead:rows[i])}
            }
            return feed
        }
    }

    func readSnapshot(now:Double=Date().timeIntervalSince1970)->Snapshot {
        let profile=support.appendingPathComponent("NeonStudio/GeminiProfile/login-verified")
        var status=CindyModels(support:support).status(now)
        status["gemini"]=manager.fileExists(atPath:profile.path)
        status.merge(invitationStatus) { _,updated in updated }
        var snapshot=Snapshot(status:status)
        guard root.resolvingSymlinksInPath().path==root.path,
              let files=try? manager.contentsOfDirectory(at:root,includingPropertiesForKeys:[.contentModificationDateKey,.isRegularFileKey,.isSymbolicLinkKey]) else {return snapshot}
        if assessmentRoot.resolvingSymlinksInPath().path==assessmentRoot.path,
           let reports=try? manager.contentsOfDirectory(at:assessmentRoot,includingPropertiesForKeys:[.contentModificationDateKey,.isRegularFileKey,.isSymbolicLinkKey]) {
            for url in reports {
                guard let attrs=try? url.resourceValues(forKeys:[.contentModificationDateKey,.isRegularFileKey,.isSymbolicLinkKey]),
                      attrs.isRegularFile==true,attrs.isSymbolicLink==false else {continue}
                if url.pathExtension=="reply" {
                    if let date=attrs.contentModificationDate,now-date.timeIntervalSince1970>120 {try? manager.removeItem(at:url)}
                    continue
                }
                guard url.pathExtension=="json",let a=load(Assessment.self,url,limit:16384),
                      a.identity.validIdentity,a.identity.filename==url.lastPathComponent else {continue}
                if now-a.at>86400 {try? manager.removeItem(at:url);continue}
                guard a.valid(url.lastPathComponent,now) else {continue}
                snapshot.assessments.append(a)
                if let nonce=a.approval,manager.fileExists(atPath:assessmentRoot.appendingPathComponent(nonce+".reply").path) {
                    snapshot.answered.insert(nonce)
                }
            }
        }
        for url in files where url.pathExtension=="json" {
            guard url.lastPathComponent.range(of:"^(?:[0-9a-f-]{73}|(?:gemini|cindy|deepseek)-[0-9a-f]{64})\\.json\\z",options:.regularExpression) != nil,
                  let info=try? url.resourceValues(forKeys:[.contentModificationDateKey,.isRegularFileKey,.isSymbolicLinkKey]),
                  info.isRegularFile==true,info.isSymbolicLink==false else {continue}
            if let date=info.contentModificationDate,now-date.timeIntervalSince1970>86400 {
                try? manager.removeItem(at:url)
                continue
            }
            guard let session=load(Session.self,url),session.valid,
                  session.filename==url.lastPathComponent,
                  (-5.0...86400.0).contains(now-session.at) else {continue}
            snapshot.sessions.append(session)
        }
        return snapshot
    }

    func snapshot(_ rows:[WorkRow],now:Double=Date().timeIntervalSince1970)->Feed {
        readSnapshot(now:now).project(rows,now:now)
    }
}
