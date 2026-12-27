import Foundation
import Darwin

/// A second view of requests held by the original Codex process. No requests
/// or decisions survive a connection, and closing this view never denies one.
final class StudioCodexApprovalStore {
    private var connections=Set<String>()
    private var ready=Set<String>()
    private var seen=[String:Set<String>]()
    private var pending=[String:[String:WorkRow]]()
    private(set) var studios=Set<String>()
    var readyCount:Int {ready.count}

    func configure(_ values:Set<String>) {
        studios=values
        for id in pending.keys {
            pending[id]=pending[id]?.filter { studios.contains($0.value["studio"] as? String ?? "") }
        }
    }
    func connect(_ id:String) { connections.insert(id) }
    func contains(_ id:String)->Bool { connections.contains(id) }
    func disconnect(_ id:String) {
        connections.remove(id);ready.remove(id);seen.removeValue(forKey:id);pending.removeValue(forKey:id)
    }
    static func uuid(_ value:String)->Bool { UUID(uuidString:value)?.uuidString.lowercased()==value }

    @discardableResult func accept(_ event:WorkRow,connection:String)->Bool {
        guard connections.contains(connection),event["requestId"] as? String==connection,
              event["source"] as? String=="codex",let state=event["state"] as? String else {return false}
        if state=="ready" {ready.insert(connection);return true}
        if state=="disconnected" {disconnect(connection);return true}
        guard ready.contains(connection),let aid=event["approvalId"] as? String,Self.uuid(aid),
              let thread=event["threadId"] as? String,Self.uuid(thread),
              let turn=event["turnId"] as? String,Self.uuid(turn) else {return false}
        if state=="approvalResolved" {
            guard let old=pending[connection]?[aid],old["threadId"] as? String==thread,
                  old["turnId"] as? String==turn,let status=event["status"] as? String,
                  ["allowed","denied","stale"].contains(status) else {return false}
            pending[connection]?.removeValue(forKey:aid)
            return true
        }
        guard state=="approval",seen[connection]?.contains(aid) != true,
              (pending[connection]?.count ?? 0)<128,(seen[connection]?.count ?? 0)<10000,
              let studio=event["studio"] as? String,studios.contains(studio),
              let kind=event["kind"] as? String,kind.utf8.count<=80,
              let title=event["title"] as? String,!title.isEmpty,title.count<=256,
              let details=event["details"] as? String,!details.isEmpty,details.utf8.count<=128*1024,
              let allow=event["canAllow"] as? Bool else {return false}
        if let raw=event["expiresAt"] {
            guard let expiry=raw as? Double,expiry.isFinite,expiry>Date().timeIntervalSince1970,
                  expiry<Date().timeIntervalSince1970+900 else {return false}
        }
        var item:WorkRow=["approvalId":aid,"dispatchId":connection,"threadId":thread,"turnId":turn,
                          "studio":studio,"kind":kind,"title":title,"details":details,"canAllow":allow,
                          "state":"pending","at":Date().timeIntervalSince1970]
        if let expiry=event["expiresAt"] as? Double {item["expiresAt"]=expiry}
        if let label=event["allowLabel"] as? String,label.count<=40 {item["allowLabel"]=label}
        pending[connection,default:[:]][aid]=item
        seen[connection,default:[]].insert(aid)
        return true
    }

    func decide(_ data:WorkRow,send:(WorkRow)->Bool)->String {
        guard let id=data["dispatchId"] as? String,ready.contains(id),
              let aid=data["approvalId"] as? String,var row=pending[id]?[aid],
              let thread=row["threadId"] as? String,let turn=row["turnId"] as? String,
              data["value"] as? String==thread+"/"+turn,
              studios.contains(row["studio"] as? String ?? ""),row["state"] as? String=="pending",
              let decision=data["decision"] as? String,["allow","deny"].contains(decision),
              decision=="deny" || row["canAllow"] as? Bool==true else {return "stale"}
        if let expiry=row["expiresAt"] as? Double,expiry<=Date().timeIntervalSince1970 {return "stale"}
        row["state"]="sending";pending[id]?[aid]=row
        let sent=send(["action":"approvalDecision","requestId":id,"source":"codex","approvalId":aid,
                       "threadId":thread,"turnId":turn,"decision":decision])
        if !sent {pending[id]?[aid]?["state"]="uncertain"}
        return sent ? "sending":"uncertain"
    }

    func rows(_ originals:[WorkRow])->[WorkRow] {
        var result=originals
        let all=pending.values.flatMap { Array($0.values) }.filter {
            studios.contains($0["studio"] as? String ?? "") && ready.contains($0["dispatchId"] as? String ?? "") &&
            ($0["expiresAt"] as? Double ?? .infinity)>Date().timeIntervalSince1970
        }
        let groups=Dictionary(grouping:all) { ($0["threadId"] as? String ?? "")+"/"+($0["turnId"] as? String ?? "") }
        for key in groups.keys.sorted() {
            guard let items=groups[key],let first=items.first,
                  let thread=first["threadId"] as? String,let turn=first["turnId"] as? String,
                  let studio=first["studio"] as? String,items.allSatisfy({$0["studio"] as? String==studio}) else {continue}
            let index=result.firstIndex { $0["id"] as? String==thread }
            var row:WorkRow
            if let index {
                let old=result[index]
                guard old["source"] as? String=="codex",old["studio"] as? String==studio,
                      old["parent"] as? String=="",old["guest"]==nil,old["temporary"] as? Bool != true,
                      old["turn"] as? String==turn else {continue}
                row=old
            } else {
                let at=first["at"] as? Double ?? Date().timeIntervalSince1970
                row=["id":thread,"turn":turn,"source":"codex","studio":studio,"parent":"",
                     "temporary":false,"at":at,"start":at,"log":[WorkRow](),"assistants":0]
            }
            let existing=row["approvals"] as? [WorkRow] ?? []
            row["approvals"]=existing+items.sorted { ($0["at"] as? Double ?? 0)<($1["at"] as? Double ?? 0) }
            row["state"]="waiting";row["waitingKind"]="approval";row["step"]="等待你审批"
            if let index {result[index]=row} else {result.append(row)}
        }
        return result
    }
}

final class StudioCodexApprovals {
    private final class Connection {
        let id=UUID().uuidString.lowercased(),manifest:URL,process=Process(),channel=DispatchDecisionChannel()
        init(_ manifest:URL) {self.manifest=manifest}
    }
    private let directory:URL
    private let english:Bool
    private let store=StudioCodexApprovalStore()
    private var connections=[String:Connection]()
    private var retryAfter=[String:Double]()
    var onChange:(()->Void)?
    var onResult:((String,String,String)->Void)?

    init(directory:URL=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent(
        "Library/Application Support/NeonStudio/CodexApprovalRelays"),english:Bool=false) {
        self.directory=directory
        self.english=english
    }

    private func manifests()->[URL] {
        let fm=FileManager.default
        guard directory.resolvingSymlinksInPath()==directory.standardizedFileURL,
              let info=try? fm.attributesOfItem(atPath:directory.path),
              info[.type] as? FileAttributeType == .typeDirectory,
              info[.ownerAccountID] as? UInt32==getuid(),
              ((info[.posixPermissions] as? Int ?? 0) & 0o077)==0,
              let entries=try? fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil) else {return []}
        return entries.filter { file in
            guard file.lastPathComponent.range(of:"^[a-f0-9]{32}\\.json$",options:.regularExpression) != nil,
                  file.resolvingSymlinksInPath()==file.standardizedFileURL,
                  let attrs=try? fm.attributesOfItem(atPath:file.path),
                  attrs[.type] as? FileAttributeType == .typeRegular,
                  attrs[.ownerAccountID] as? UInt32==getuid(),
                  ((attrs[.posixPermissions] as? Int ?? 0) & 0o077)==0,
                  (attrs[.size] as? Int ?? 4097)<=4096 else {return false}
            return true // The worker validates every field and the actual socket again.
        }.sorted {$0.lastPathComponent<$1.lastPathComponent}.prefix(8).map {$0}
    }

    func synchronize(projects:[WorkRow],disabled:Set<String>,script:URL?) {
        let studios=disabled.contains("codex") ? Set<String>() : Set(projects.compactMap {
            $0["active"] as? Bool==true ? $0["studio"] as? String:nil
        })
        let changed=studios != store.studios
        store.configure(studios)
        let files=studios.isEmpty || script==nil ? []:manifests()
        let current=Set(files.map(\.path))
        for (path,connection) in connections where !current.contains(path) {stop(path,connection)}
        for file in files {
            if let connection=connections[file.path] {
                if changed && !connection.channel.send(["action":"configure","requestId":connection.id,"studios":studios.sorted()]) {
                    stop(file.path,connection)
                }
            } else if let script,(retryAfter[file.path] ?? 0)<=Date().timeIntervalSince1970 {
                start(file,script:script,studios:studios)
            }
        }
    }
    private func stop(_ path:String,_ connection:Connection) {
        guard connections[path]===connection else {return}
        connections.removeValue(forKey:path);store.disconnect(connection.id);connection.channel.close()
        // Only our observer is stopped. It must leave the original request alone.
        if connection.process.isRunning {connection.process.terminate()}
        retryAfter[path]=Date().timeIntervalSince1970+15
    }
    static func receiveEvents(from handle:FileHandle,onEvent:(WorkRow)->Void) {
        var buffer=Data()
        while true {
            // read(upToCount:) waits for its requested count or EOF on this
            // pipe. The observer stays open while awaiting clicks, so deliver
            // each available chunk instead of waiting to fill 64 KiB.
            let chunk=handle.availableData
            if chunk.isEmpty {return}
            buffer.append(chunk)
            guard buffer.count<=1024*1024 else {return}
            while let range=buffer.range(of:Data([10])) {
                let line=buffer.subdata(in:0..<range.lowerBound)
                buffer.removeSubrange(0..<range.upperBound)
                guard let event=(try? JSONSerialization.jsonObject(with:line)) as? WorkRow else {return}
                onEvent(event)
            }
        }
    }
    private func start(_ manifest:URL,script:URL,studios:Set<String>) {
        let connection=Connection(manifest)
        connections[manifest.path]=connection;store.connect(connection.id)
        DispatchQueue.global(qos:.utility).async { [weak self,english] in
            let input=Pipe(),output=Pipe(),process=connection.process
            process.executableURL=StudioPython.runtime()
            process.arguments=["-I","-B",script.path,"--manifest",manifest.path]
            process.environment=CodexDispatch.approvalEnvironment(english:english)
            process.standardInput=input;process.standardOutput=output;process.standardError=FileHandle.nullDevice
            defer {
                connection.channel.close()
                if process.isRunning {process.terminate()}
                try? output.fileHandleForReading.close()
                DispatchQueue.main.async { [weak self] in
                    guard let self,self.connections[manifest.path]===connection else {return}
                    self.stop(manifest.path,connection);self.onChange?()
                }
            }
            do {try process.run()} catch {return}
            connection.channel.attach(input.fileHandleForWriting)
            guard connection.channel.send(["action":"connect","requestId":connection.id,"studios":studios.sorted()]) else {return}
            Self.receiveEvents(from:output.fileHandleForReading) { event in
                DispatchQueue.main.async { [weak self] in
                    guard let self,self.connections[manifest.path]===connection,
                          self.store.accept(event,connection:connection.id) else {return}
                    if event["state"] as? String=="approvalResolved",let aid=event["approvalId"] as? String,
                       let status=event["status"] as? String {self.onResult?(connection.id,aid,status)}
                    self.onChange?()
                }
            }
        }
    }
    func contains(_ id:String)->Bool {store.contains(id)}
    var status:WorkRow {["connected":store.readyCount,"connecting":max(0,connections.count-store.readyCount)]}
    func approvalRows(_ rows:[WorkRow])->[WorkRow] {store.rows(rows)}
    func decide(_ data:WorkRow,projects:[WorkRow],disabled:Set<String>)->String {
        store.configure(disabled.contains("codex") ? []:Set(projects.compactMap {
            $0["active"] as? Bool==true ? $0["studio"] as? String:nil
        }))
        return store.decide(data) { value in
            guard let id=value["requestId"] as? String,
                  let connection=connections.values.first(where:{$0.id==id}) else {return false}
            return connection.channel.send(value)
        }
    }
}
