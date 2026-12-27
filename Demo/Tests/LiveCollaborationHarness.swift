import Foundation
import Darwin

/// Live test lifecycle only. All admission, validation, guest launch and source
/// readers below are the production classes, compiled without test overrides.
@main enum LiveCollaborationHarness {
    struct Failure:Error,CustomStringConvertible {let description:String}
    final class Evidence {
        private let handle:FileHandle,lock=NSLock()
        init(_ root:URL) throws {
            let fd=open(root.appendingPathComponent("timeline.jsonl").path,O_WRONLY|O_APPEND|O_CREAT|O_NOFOLLOW|O_CLOEXEC,0o600)
            var info=stat()
            guard fd>=0,fstat(fd,&info)==0,info.st_mode & S_IFMT==S_IFREG,info.st_uid==getuid(),
                  info.st_nlink==1,info.st_mode & 0o7777==0o600 else {
                if fd>=0 {close(fd)};throw Failure(description:"Timeline is not a private file")
            }
            handle=FileHandle(fileDescriptor:fd,closeOnDealloc:true)
        }
        func emit(_ event:String,_ values:WorkRow=[:]) {
            let allowed:Set<String>=["epoch","pid","source","id","turn","state","allowed","count","revision","registered","nonce","provider","accepted","running","online","receipt","projectId","stage","code"]
            var record:WorkRow=["event":event,"at":Date().timeIntervalSince1970]
            for (key,value) in values where allowed.contains(key) {record[key]=value}
            guard var bytes=try? JSONSerialization.data(withJSONObject:record,options:.sortedKeys) else {return}
            bytes.append(10);lock.lock();defer{lock.unlock()}
            try? handle.write(contentsOf:bytes);try? handle.synchronize()
            FileHandle.standardOutput.write(bytes)
        }
    }
    final class Confirmation {
        let condition=NSCondition()
        var nonce:String?,answer:Bool?
        func request(_ provider:String,evidence:Evidence)->Bool {
            condition.lock();defer{condition.unlock()}
            guard nonce==nil else {return false}
            let value=UUID().uuidString.lowercased();nonce=value;answer=nil
            evidence.emit("confirmation",["nonce":value,"provider":provider])
            let until=Date().addingTimeInterval(45)
            while answer==nil && condition.wait(until:until) {}
            let accepted=answer==true;nonce=nil;answer=nil
            evidence.emit("confirmation-result",["nonce":value,"accepted":accepted])
            return accepted
        }
        func reply(_ value:String,allow:Bool) {
            condition.lock();defer{condition.unlock()}
            guard nonce==value else {return};answer=allow;condition.broadcast()
        }
        func cancel() {condition.lock();answer=false;condition.broadcast();condition.unlock()}
    }
    final class Session {
        let root:URL,project:String,studio:String,evidence:Evidence
        let service:StudioCollaboration,sources:Sources,confirmation=Confirmation()
        let queue=DispatchQueue(label:"neon.live.real-sources",qos:.utility)
        private var timer:DispatchSourceTimer?
        private var seen=[String:String](),receipts=[String:String]()
        private var cindyBusy=false,stopping=false
        init(root:URL,project:String,cindyPlugin:String) throws {
            self.root=root;self.project=project;studio=StudioFloor.folderID(project)
            evidence=try Evidence(root)
            let guest=StudioCindyGuest(pluginID:cindyPlugin)
            guest.diagnostic={ [evidence] stage,code in evidence.emit("cindy-preparation",["stage":stage,"code":code]) }
            service=StudioCollaboration(root:root,cindyGuest:guest)
            sources=Sources(project:project)
            service.refreshObservation={ [weak self] path in
                guard let self,path==self.project else {return []}
                return Sources(project:path).poll().0.filter{$0["studio"] as? String==self.studio}
            }
            service.verify={ [weak self] path,source,thread,turn in
                guard let self,path==self.project else {return false}
                let (rows,_,_)=Sources(project:path).poll()
                let valid=rows.contains {row in
                    row["id"] as? String==thread && row["turn"] as? String==turn &&
                    row["studio"] as? String==self.studio && row["parent"] as? String=="" &&
                    row["guest"]==nil && row["source"] as? String==source && StudioFloor.active(row)
                }
                self.evidence.emit("verify",["source":source,"id":thread,"turn":turn,"accepted":valid])
                return valid
            }
            service.confirm={ [weak self] _,_,provider in
                guard let self else {return false}
                return self.confirmation.request(provider,evidence:self.evidence)
            }
            service.changed={ [weak self] in self?.queue.async {self?.scanReceipts()} }
        }
        func start(once:Bool) {
            service.start()
            evidence.emit("started",["pid":getpid(),"epoch":service.gate.epoch,"running":service.status["runtimeRunning"] ?? false])
            queue.async { [self] in
                poll()
                if once {stop();return}
                let timer=DispatchSource.makeTimerSource(queue:queue)
                timer.schedule(deadline:.now()+2,repeating:2)
                timer.setEventHandler { [weak self] in self?.poll() }
                self.timer=timer;timer.resume()
                evidence.emit("ready",["pid":getpid(),"epoch":service.gate.epoch,"running":service.status["runtimeRunning"] ?? false])
            }
        }
        private func poll() {
            guard !stopping else {return}
            let sampledAt=ProcessInfo.processInfo.systemUptime
            let (all,_,online)=sources.poll()
            let rows=all.filter {$0["studio"] as? String==studio}
            let projects=Cooperation.collaborationProjects().filter {$0["studio"] as? String==studio}
            service.observe(rows,projects:projects,sampledAt:sampledAt)
            var latest=[String:String]()
            for row in rows {
                guard let id=row["id"] as? String,let turn=row["turn"] as? String,
                      let source=row["source"] as? String,let state=row["state"] as? String,
                      ["codex","antigravity","cindy","deepseek"].contains(source),
                      id.range(of:#"^[A-Za-z0-9_:-]{1,180}\z"#,options:.regularExpression) != nil,
                      turn.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil else {continue}
                let key=StudioMeetingGate.key(studio:studio,thread:id,turn:turn)
                let allowed=service.gate.allowed(key),signature=turn+"/"+state+"/"+String(allowed)
                latest[id]=signature
                if seen[id] != signature {evidence.emit("observed",["source":source,"id":id,"turn":turn,"state":state,"allowed":allowed])}
            }
            seen=latest
            evidence.emit("poll",["count":rows.count,"online":online,"epoch":service.gate.epoch])
            scanReceipts()
            // Production dispatcher rechecks genuine Cindy session_context and
            // its DB. The bootstrap filters out every other project first.
            if !cindyBusy {
                cindyBusy=true
                DispatchQueue.global(qos:.utility).async { [weak self] in
                    _ = Cooperation.run("cindy_host")
                    self?.queue.async {self?.cindyBusy=false}
                }
            }
        }
        private func scanReceipts() {
            let directory=root.appendingPathComponent("CollaborationRuntime/receipts")
            for file in (try? FileManager.default.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil)) ?? [] {
                guard file.pathExtension=="json",UUID(uuidString:file.deletingPathExtension().lastPathComponent) != nil,
                      let data=try? Data(contentsOf:file),data.count<=65536,
                      let row=try? JSONSerialization.jsonObject(with:data) as? WorkRow,
                      let id=row["requestId"] as? String,UUID(uuidString:id) != nil,
                      let state=row["state"] as? String,["SUBMITTING","SENT","UNKNOWN","REPLIED"].contains(state),
                      let turn=row["turn"] as? String,turn.hasPrefix(studio+"/") else {continue}
                if receipts[id] != state {receipts[id]=state;evidence.emit("receipt",["receipt":id,"state":state])}
            }
        }
        func command(_ line:String) {
            let args=line.split(separator:" ").map(String.init)
            if args==["quit"] {queue.async {self.stop()}}
            else if args==["status"] {queue.async {self.poll()}}
            else if args.count==3,args[0]=="confirm",UUID(uuidString:args[1]) != nil,["allow","deny"].contains(args[2]) {
                confirmation.reply(args[1],allow:args[2]=="allow")
            } else {evidence.emit("invalid-command")}
        }
        private func stop() {
            guard !stopping else {return};stopping=true;timer?.cancel();confirmation.cancel();service.stop();scanReceipts()
            evidence.emit("stopped",["pid":getpid(),"epoch":service.gate.epoch,"running":false])
            exit(0)
        }
    }
    static func main() throws {
        var args=Array(CommandLine.arguments.dropFirst()),values=[String:String](),once=false
        while !args.isEmpty {
            let key=args.removeFirst()
            if key=="--once" {once=true;continue}
            guard ["--root","--project","--resources","--cindy-plugin"].contains(key),!args.isEmpty,values[key]==nil else {throw Failure(description:"Use --root --project --resources [--cindy-plugin] [--once]")}
            values[key]=args.removeFirst()
        }
        guard let rootPath=values["--root"],let project=values["--project"],let resources=values["--resources"],
              let bundled=Bundle.main.url(forResource:"live-scope",withExtension:"json",subdirectory:"Discussion"),
              let scope=try JSONSerialization.jsonObject(with:Data(contentsOf:bundled)) as? WorkRow,
              scope["root"] as? String==rootPath,scope["project"] as? String==project,scope["resources"] as? String==resources,
              let token=scope["token"] as? String,token.range(of:#"^[a-f0-9]{32}\z"#,options:.regularExpression) != nil else {
            throw Failure(description:"Arguments must exactly match the prepared private scope")
        }
        let root=URL(fileURLWithPath:rootPath)
        let marker=try JSONSerialization.jsonObject(with:Data(contentsOf:root.appendingPathComponent(".neon-live-harness.json"))) as? WorkRow
        guard marker?["token"] as? String==token,
              try String(contentsOf:URL(fileURLWithPath:project).appendingPathComponent(".neon-live-project"),encoding:.utf8)==token else {
            throw Failure(description:"Scope identity changed")
        }
        let cindyPlugin=values["--cindy-plugin"] ?? "studio-discussion"
        guard ["studio-discussion","neon-admission-probe"].contains(cindyPlugin) else {throw Failure(description:"Unknown test plugin namespace")}
        let session=try Session(root:root,project:project,cindyPlugin:cindyPlugin)
        session.start(once:once)
        DispatchQueue.global(qos:.utility).async {while let line=readLine() {session.command(line)}}
        dispatchMain()
    }
}
