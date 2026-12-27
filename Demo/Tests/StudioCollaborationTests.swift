import Foundation
import Darwin

@main enum StudioCollaborationTests {
    struct Failure:Error,CustomStringConvertible {let description:String}
    static func check(_ value:Bool,_ message:String="Coordinator test failed",line:UInt=#line) throws {
        if !value {throw Failure(description:"Line \(line): \(message)")}
    }
    final class Fixture {
        let root:URL,project:URL,script:URL,marker:URL
        let service:StudioCollaboration
        var revision=1,enabled=true,verified=true,resultMode="ok"
        var beforePrepare:(()->Void)?
        var beforeContext:((WorkRow)->Void)?
        var prepareCount=0
        let host:String,thread:String,source:String,baseline:String,current:String,next:String
        var studio:String {StudioFloor.folderID(project.path)}
        var lead:String {source=="codex" ? thread:source+":"+thread}
        var policy:WorkRow {
            let providers=["codex","gemini","cindy","deepseek"]
            return ["revision":revision,"enabled":enabled,"participants":providers,
                    "invitations":Dictionary(uniqueKeysWithValues:providers.map {host in (host,providers.filter{$0 != host})}),
                    "conditions":["choice","verify","coupled"],"confirm":false]
        }
        init(_ host:String="codex",root supplied:URL?=nil,identity:WorkRow?=nil) throws {
            let fm=FileManager.default
            root=supplied ?? URL(fileURLWithPath:"/private/tmp").appendingPathComponent("ns-co-"+String(UUID().uuidString.prefix(8)))
            self.host=host;source=host=="gemini" ? "antigravity":host
            thread=identity?["thread"] as? String ?? (host=="codex" || host=="gemini" ? UUID().uuidString.lowercased():"test-session")
            baseline=identity?["baseline"] as? String ?? (host=="gemini" || host=="deepseek" ? "0":UUID().uuidString.lowercased())
            current=identity?["current"] as? String ?? (host=="gemini" || host=="deepseek" ? "1":UUID().uuidString.lowercased())
            next=identity?["next"] as? String ?? (host=="gemini" || host=="deepseek" ? "2":UUID().uuidString.lowercased())
            project=root.appendingPathComponent("project");script=root.appendingPathComponent("official.py");marker=root.appendingPathComponent("sent")
            try fm.createDirectory(at:project,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            try fm.setAttributes([.posixPermissions:0o700],ofItemAtPath:root.path)
            for path in ["Cooperation/setup.lock","CollaborationPolicies/policy.lock"] {
                let target=root.appendingPathComponent(path)
                try fm.createDirectory(at:target.deletingLastPathComponent(),withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
                if !fm.fileExists(atPath:target.path) {fm.createFile(atPath:target.path,contents:Data(),attributes:[.posixPermissions:0o600])}
            }
            try Data(#"""
            import json,os,sys,time
            provider,marker,mode=sys.argv[1:]
            prompt=sys.stdin.read()
            if provider=='gemini': prompt=json.loads(prompt)['message']['content']
            assert '公开' in prompt
            with open(marker,'a') as out: out.write(provider+'\n')
            if mode=='hold':
                with open(marker+'.pid','w') as out: out.write(str(os.getpid()))
                with open(os.path.join(os.path.dirname(marker),'ready'),'w') as out: out.write('received')
                time.sleep(30)
            if mode=='unknown':
                print('{}')
            elif provider=='gemini':
                print(json.dumps({'event':'result','result':{'status':'SUCCESS','response':'独立建议'}}))
            elif provider=='deepseek':
                print(json.dumps({'type':'session','sessionId':'synthetic'}))
                print(json.dumps({'type':'final','sessionId':'synthetic','reason':{'kind':'completed'},'text':'独立建议'}))
            else:
                print(json.dumps({'type':'item.completed','item':{'type':'agent_message','text':'独立建议'}}))
                print(json.dumps({'type':'turn.completed'}))
            """#.utf8).write(to:script)
            service=StudioCollaboration(root:root)
            service.testCapability={provider in ["codex","gemini","deepseek"].contains(provider)}
            service.verify={ [weak self] _,_,_,_ in self?.verified==true }
            service.testContext={ [weak self] request in
                guard let self,self.enabled else {return nil}
                self.beforeContext?(request)
                if request["name"] as? String=="validate_answer" {return ["ok":true,"text":request["text"] ?? ""]}
                let args=request["args"] as? WorkRow ?? [:]
                var value:WorkRow=["ok":true,"policy":self.policy,"grade":"C","independent":false]
                if request["name"] as? String=="ask_colleague" {
                    value["topic"]=args["topic"];value["question"]=args["question"]
                } else if request["name"] as? String=="end_discussion" {value["conclusion"]=args["conclusion"]}
                return value
            }
            service.testPrepare={ [weak self] provider,model in
                guard let self else {preconditionFailure("Fixture must outlive its synthetic preparation")}
                self.prepareCount+=1
                self.beforePrepare?()
                let workspace=self.root.appendingPathComponent("guest-"+UUID().uuidString)
                try! fm.createDirectory(at:workspace,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
                return StudioGuest.Prepared(provider:provider,model:model,executable:URL(fileURLWithPath:"/usr/bin/python3"),
                    arguments:["-I",self.script.path,provider,self.marker.path,self.resultMode],
                    environment:["HOME":workspace.path,"PATH":"/usr/bin:/bin"],workspace:workspace)
            }
        }
        func start() throws {
            service.start();try check(service.status["runtimeRunning"] as? Bool==true,"Fixture coordinator failed to start")
            observe(baseline);observe(current)
        }
        func observe(_ turn:String) {
            service.observe([["id":lead,"turn":turn,"studio":studio,"source":source,"parent":"","state":"working"]],
                            projects:[["studio":studio,"policy":policy]])
        }
        func request(_ name:String,_ args:WorkRow,turn:String?=nil,id:String?=nil)->WorkRow {
            ["protocol":1,"epoch":service.gate.epoch,"requestId":id ?? UUID().uuidString.lowercased(),
             "project":project.path,"host":host,"thread":thread,"turn":turn ?? current,"name":name,"args":args]
        }
        func status(turn:String?=nil)->WorkRow {
            service.testHandle(request("discussion_status",["features":"choice,verify,coupled","reason":"公开方案需要交叉核验"],turn:turn))
        }
        func ask(_ provider:String?=nil,question:String="请复核公开方案",turn:String?=nil,id:String?=nil)->WorkRow {
            service.testHandle(request("ask_colleague",["provider":provider ?? (host=="codex" ? "gemini":"codex"),
                "mode":"C","topic":"公开实现方案","question":question],turn:turn,id:id))
        }
        var sent:Int {((try? String(contentsOf:marker,encoding:.utf8)) ?? "").split(separator:"\n").count}
        func clean() {service.stop();try? FileManager.default.removeItem(at:root)}
    }
    static func payload(_ response:WorkRow)->WorkRow? {
        guard response["ok"] as? Bool==true,let text=response["text"] as? String else {return nil}
        return (try? JSONSerialization.jsonObject(with:Data(text.utf8))) as? WorkRow
    }
    static func crashChild(_ root:URL,_ point:String) throws {
        let fixture=try Fixture(root:root)
        let identity:WorkRow=["thread":fixture.thread,"baseline":fixture.baseline,"current":fixture.current,"next":fixture.next]
        try JSONSerialization.data(withJSONObject:identity).write(to:root.appendingPathComponent("identity"))
        try fixture.start();_ = fixture.status()
        func readyAndBlock() {
            try! Data(point.utf8).write(to:root.appendingPathComponent("ready"))
            DispatchSemaphore(value:0).wait()
        }
        if point=="prepare" {fixture.beforePrepare=readyAndBlock}
        else if point=="final" {
            var checks=0
            fixture.beforeContext={request in
                if request["name"] as? String=="ask_colleague" {
                    checks+=1;if checks==2 {readyAndBlock()}
                }
            }
        } else {fixture.resultMode="hold"}
        _ = fixture.ask()
        throw Failure(description:"Synthetic App was expected to be killed at \(point)")
    }
    static func crashCases() throws {
        let fm=FileManager.default
        for point in ["prepare","final","received"] {
            let root=URL(fileURLWithPath:"/private/tmp").appendingPathComponent("ns-cr-"+String(UUID().uuidString.prefix(8)))
            try fm.createDirectory(at:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            let process=Process()
            process.executableURL=URL(fileURLWithPath:CommandLine.arguments[0])
            process.arguments=["--crash",root.path,point]
            process.standardOutput=FileHandle.nullDevice
            defer {
                if process.isRunning {kill(process.processIdentifier,SIGKILL);process.waitUntilExit()}
                // A killed App cannot promise cancellation after official handoff.
                // This PID belongs only to the synthetic fixture created above.
                if let raw=try? String(contentsOf:root.appendingPathComponent("sent.pid"),encoding:.utf8),let pid=Int32(raw),pid>1 {_ = kill(pid,SIGKILL)}
                try? fm.removeItem(at:root)
            }
            try process.run()
            let deadline=ProcessInfo.processInfo.systemUptime+8
            while !fm.fileExists(atPath:root.appendingPathComponent("ready").path) && process.isRunning && ProcessInfo.processInfo.systemUptime<deadline {usleep(10_000)}
            try check(fm.fileExists(atPath:root.appendingPathComponent("ready").path),"Crash checkpoint \(point) did not become ready")
            kill(process.processIdentifier,SIGKILL);process.waitUntilExit()
            try check(process.terminationReason == .uncaughtSignal && process.terminationStatus==SIGKILL)
            if let raw=try? String(contentsOf:root.appendingPathComponent("sent.pid"),encoding:.utf8),let pid=Int32(raw),pid>1 {_ = kill(pid,SIGKILL)}
            let identity=try JSONSerialization.jsonObject(with:Data(contentsOf:root.appendingPathComponent("identity"))) as! WorkRow
            let reopened=try Fixture(root:root,identity:identity)
            defer {reopened.service.stop()}
            let expected=point=="received" ? 1:0
            try check(reopened.sent==expected,"Only a completed native handoff may reach the official fixture")
            reopened.service.start();try check(reopened.service.status["runtimeRunning"] as? Bool==true)
            reopened.observe(reopened.current)
            try check(payload(reopened.status())?["inviteCount"] as? Int==0)
            try check(reopened.ask(question:"存活agent更换请求ID后重问")["ok"] as? Bool==false)
            try check(reopened.sent==expected && reopened.prepareCount==0,"Reopen must not resume or retry a killed turn")
            if point=="received" {
                let directory=root.appendingPathComponent("CollaborationRuntime/receipts")
                let receipt=try fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil).first!
                let record=try JSONSerialization.jsonObject(with:Data(contentsOf:receipt)) as! WorkRow
                try check(record["state"] as? String=="UNKNOWN")
                let meeting=try fm.contentsOfDirectory(at:root.appendingPathComponent("Discussions"),includingPropertiesForKeys:nil).first!
                let value=try JSONSerialization.jsonObject(with:Data(contentsOf:meeting)) as! WorkRow
                try check(value["state"] as? String=="failed")
            }
        }
    }
    static func main() throws {
        if CommandLine.arguments.count==4 && CommandLine.arguments[1]=="--crash" {
            try crashChild(URL(fileURLWithPath:CommandLine.arguments[2]),CommandLine.arguments[3]);return
        }
        // Acceptance diagnostics must survive both successful and invalid
        // replies without retaining the actual guest output.
        for mode in ["ok","unknown"] {
            let fixture=try Fixture();defer{fixture.clean()}
            fixture.resultMode=mode
            var summaries=[WorkRow]()
            fixture.service.guestDiagnostics={_,summary in summaries.append(summary)}
            try fixture.start();_ = fixture.status();_ = fixture.ask()
            try check(summaries.count==1)
            try check(summaries[0]["collectionComplete"] as? Bool==true)
            let bytes=try JSONSerialization.data(withJSONObject:summaries[0])
            try check(!String(decoding:bytes,as:UTF8.self).contains("独立建议"))
        }
        // A real fresh snapshot can beat the UI timer without admitting an
        // unknown conversation or resurrecting an old turn after reopening.
        for host in ["codex","gemini","deepseek"] {
            let fixture=try Fixture(host);defer{fixture.clean()}
            try fixture.start()
            let staleTime=ProcessInfo.processInfo.systemUptime
            let fresh:WorkRow=["id":fixture.lead,"turn":fixture.next,"studio":fixture.studio,
                "source":fixture.source,"parent":"","state":"working"]
            fixture.service.refreshObservation={_ in [fresh]}
            try check(payload(fixture.status(turn:fixture.next))?["inviteCount"] as? Int==2)
            var stale=fresh;stale["turn"]=fixture.current
            fixture.service.observe([stale],projects:[],sampledAt:staleTime)
            try check(payload(fixture.ask(turn:fixture.next))?["opinion"] as? String=="独立建议")
            fixture.service.stop();fixture.service.resume()
            try check(payload(fixture.status(turn:fixture.next))?["inviteCount"] as? Int==0)
            try check(fixture.ask(turn:fixture.next)["ok"] as? Bool==false && fixture.sent==1)
        }
        do {
            let fixture=try Fixture("deepseek");defer{fixture.clean()}
            fixture.service.start()
            fixture.service.refreshObservation={_ in [["id":fixture.lead,"turn":fixture.current,
                "studio":fixture.studio,"source":fixture.source,"parent":"","state":"working"]]}
            try check(payload(fixture.status())?["inviteCount"] as? Int==0)
            try check(fixture.ask()["ok"] as? Bool==false && fixture.sent==0)
        }
        for reopen in [false,true] {
            let fixture=try Fixture("deepseek");defer{fixture.clean()}
            try fixture.start()
            fixture.service.refreshObservation={_ in
                fixture.service.stop()
                if reopen {fixture.service.resume()}
                return [["id":fixture.lead,"turn":fixture.next,"studio":fixture.studio,
                         "source":fixture.source,"parent":"","state":"working"]]
            }
            try check(payload(fixture.status(turn:fixture.next))?["inviteCount"] as? Int==0)
            try check(fixture.sent==0 && fixture.prepareCount==0)
        }
        // A transient missing row between assessment and invitation must not
        // override a newer trusted native observation of that same live turn.
        for host in ["codex","gemini","deepseek"] {
            let fixture=try Fixture(host);defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            let fresh:WorkRow=["id":fixture.lead,"turn":fixture.current,"studio":fixture.studio,
                "source":fixture.source,"parent":"","state":"working"]
            fixture.service.observe([],projects:[])
            fixture.service.refreshObservation={_ in [fresh]}
            try check(payload(fixture.ask())?["opinion"] as? String=="独立建议","Fresh native turn must recover a transient observation gap")
            fixture.service.observe([],projects:[])
            try check(fixture.service.testHandle(fixture.request("end_discussion",["conclusion":"采纳公开建议"]))["ok"] as? Bool==true)
            try check(fixture.sent==1)
        }
        for boundary in ["stopped","reopened","revoked","missing","ended"] {
            let fixture=try Fixture("gemini");defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            fixture.service.observe([],projects:[])
            fixture.service.refreshObservation={_ in
                if boundary=="stopped" || boundary=="reopened" {fixture.service.stop()}
                if boundary=="reopened" {fixture.service.resume()}
                if boundary=="revoked" {fixture.service.revoke(fixture.studio)}
                if boundary=="missing" {return []}
                return [["id":fixture.lead,"turn":fixture.current,"studio":fixture.studio,
                         "source":fixture.source,"parent":"","state":boundary=="ended" ? "done":"working"]]
            }
            try check(fixture.ask()["ok"] as? Bool==false,"Refresh must not bypass \(boundary)")
            try check(fixture.sent==0 && fixture.prepareCount==0)
        }
        // A stale grant or fresh plugin heartbeat cannot re-enable Cindy guests.
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            fixture.service.testCapability={_ in true}
            try fixture.start()
            let providers=payload(fixture.status())?["availableProviders"] as? [String] ?? []
            try check(providers.contains("gemini") && providers.contains("deepseek"))
            try check(!providers.contains("cindy"))
            try check(fixture.ask("cindy")["ok"] as? Bool==false)
            try check(fixture.prepareCount==0 && fixture.sent==0)
        }
        // All four hosts initiate through the same native admission and launch.
        for host in ["codex","gemini","cindy","deepseek"] {
            let fixture=try Fixture(host);defer{fixture.clean()}
            try fixture.start()
            try check(payload(fixture.status())?["inviteCount"] as? Int==2)
            try check(payload(fixture.ask())?["opinion"] as? String=="独立建议")
            try check(fixture.sent==1)
            let closed=fixture.service.testHandle(fixture.request("end_discussion",["conclusion":"采纳已核验的公开建议"]))
            try check(closed["ok"] as? Bool==true)
            try check(fixture.ask(question:"重复结案后的邀请")["ok"] as? Bool==false)
            try check(fixture.sent==1)
        }
        // Revalidation after preparation must precede any executable handoff.
        for change in ["stop","revoke","policy","identity","restart"] {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            fixture.beforePrepare={ [weak fixture] in
                guard let fixture else {return}
                switch change {
                case "stop":fixture.service.stop()
                case "revoke":fixture.service.revoke(fixture.studio)
                case "policy":fixture.revision+=1
                case "identity":fixture.verified=false
                default:fixture.service.stop();fixture.service.resume();fixture.observe(fixture.current)
                }
            }
            try check(fixture.ask()["ok"] as? Bool==false,"A \(change) during preparation must deny launch")
            try check(fixture.prepareCount==1 && fixture.sent==0)
        }
        // Native admission shares the exact locks used by the settings writers.
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            let previous=fixture.service.testContext!
            fixture.service.testContext={request in
                var checked=previous(request)
                if request["name"] as? String=="discussion_status" {checked?["independent"]=true}
                return checked
            }
            try check(payload(fixture.status())?["inviteCount"] as? Int==0)
            try check(fixture.ask()["ok"] as? Bool==false && fixture.sent==0,"A later private/solo assessment revokes cached invitation rights")
        }
        for path in ["Cooperation/setup.lock","CollaborationPolicies/policy.lock"] {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            let fd=open(fixture.root.appendingPathComponent(path).path,O_RDWR|O_NOFOLLOW)
            try check(fd>=0);defer{close(fd)}
            try check(flock(fd,LOCK_EX|LOCK_NB)==0)
            try check(fixture.ask()["ok"] as? Bool==false && fixture.sent==0,"A settings writer excludes launch")
        }
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();_ = fixture.status()
            var checks=0,blocked=[Bool]()
            fixture.beforeContext={request in
                guard request["name"] as? String=="ask_colleague" else {return}
                checks+=1
                if checks==2 {
                    for path in ["Cooperation/setup.lock","CollaborationPolicies/policy.lock"] {
                        let fd=open(fixture.root.appendingPathComponent(path).path,O_RDWR|O_NOFOLLOW)
                        precondition(fd>=0);defer{close(fd)}
                        blocked.append(flock(fd,LOCK_EX|LOCK_NB) != 0)
                    }
                }
            }
            try check(fixture.ask()["ok"] as? Bool==true)
            try check(blocked==[true,true] && fixture.sent==1,"Both shared locks must span final validation and handoff")
            fixture.beforeContext=nil
        }
        // A missing final result is UNKNOWN; new IDs/providers cannot retry it.
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();fixture.resultMode="unknown";_ = fixture.status()
            try check(fixture.ask()["ok"] as? Bool==false)
            try check(fixture.sent==1)
            fixture.resultMode="ok"
            try check(fixture.ask("deepseek",question:"使用新ID换平台补问")["ok"] as? Bool==false)
            try check(fixture.sent==1 && fixture.prepareCount==1)
            let receipts=try FileManager.default.contentsOfDirectory(atPath:fixture.root.appendingPathComponent("CollaborationRuntime/receipts").path)
            try check(receipts.count==1,"UNKNOWN intent remains durable")
        }
        // A fresh coordinator repairs uncertain durable state without resending.
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();fixture.resultMode="unknown";_ = fixture.status();_ = fixture.ask()
            fixture.service.stop()
            let receiptDir=fixture.root.appendingPathComponent("CollaborationRuntime/receipts")
            let receipt=try FileManager.default.contentsOfDirectory(at:receiptDir,includingPropertiesForKeys:nil).first!
            var record=try JSONSerialization.jsonObject(with:Data(contentsOf:receipt)) as! WorkRow
            record["state"]="SENT"
            try JSONSerialization.data(withJSONObject:record).write(to:receipt)
            let meetingDir=fixture.root.appendingPathComponent("Discussions")
            let meeting=try FileManager.default.contentsOfDirectory(at:meetingDir,includingPropertiesForKeys:nil).first!
            var value=try JSONSerialization.jsonObject(with:Data(contentsOf:meeting)) as! WorkRow
            value["state"]="asking"
            try JSONSerialization.data(withJSONObject:value).write(to:meeting)
            let reopened=StudioCollaboration(root:fixture.root);defer{reopened.stop()}
            reopened.testContext=fixture.service.testContext;reopened.testPrepare=fixture.service.testPrepare
            reopened.testCapability=fixture.service.testCapability;reopened.verify=fixture.service.verify
            reopened.start()
            try check(reopened.status["runtimeRunning"] as? Bool==true)
            let repairedReceipt=try JSONSerialization.jsonObject(with:Data(contentsOf:receipt)) as! WorkRow
            let repairedMeeting=try JSONSerialization.jsonObject(with:Data(contentsOf:meeting)) as! WorkRow
            try check(repairedReceipt["state"] as? String=="UNKNOWN" && repairedMeeting["state"] as? String=="failed")
            try check(fixture.sent==1,"Receipt recovery is not an executable queue")
            reopened.observe([["id":fixture.lead,"turn":fixture.current,"studio":fixture.studio,"source":fixture.source,"parent":"","state":"working"]],projects:[["studio":fixture.studio,"policy":fixture.policy]])
            try check(!reopened.gate.allowed(StudioMeetingGate.key(studio:fixture.studio,thread:fixture.lead,turn:fixture.current)))
        }
        // App reopen preserves the running agent but baselines its old turn.
        do {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();_ = fixture.status();try check(fixture.ask()["ok"] as? Bool==true)
            fixture.service.stop();fixture.service.resume();fixture.observe(fixture.current)
            try check(payload(fixture.status())?["inviteCount"] as? Int==0)
            try check(fixture.ask(question:"重开后重复旧轮次")["ok"] as? Bool==false)
            try check(fixture.sent==1)
            fixture.observe(fixture.next)
            try check(payload(fixture.status(turn:fixture.next))?["inviteCount"] as? Int==2)
            try check(fixture.ask(question:"新轮次公开问题",turn:fixture.next)["ok"] as? Bool==true)
            try check(fixture.sent==2)
        }
        // Corrupt history disables only coordination; it cannot crash this process.
        for damage in ["missing-host","wrong-turn","bad-messages","bad-state","bad-epoch","bad-key","bad-json"] {
            let fixture=try Fixture();defer{fixture.clean()}
            try fixture.start();fixture.resultMode="unknown";_ = fixture.status();_ = fixture.ask()
            fixture.service.stop()
            let fm=FileManager.default
            let receipt=try fm.contentsOfDirectory(at:fixture.root.appendingPathComponent("CollaborationRuntime/receipts"),includingPropertiesForKeys:nil).first!
            let meeting=try fm.contentsOfDirectory(at:fixture.root.appendingPathComponent("Discussions"),includingPropertiesForKeys:nil).first!
            var record=try JSONSerialization.jsonObject(with:Data(contentsOf:receipt)) as! WorkRow
            var value=try JSONSerialization.jsonObject(with:Data(contentsOf:meeting)) as! WorkRow
            value["state"]="asking"
            switch damage {
            case "missing-host":value.removeValue(forKey:"host")
            case "wrong-turn":value["turn"]=UUID().uuidString.lowercased()
            case "bad-messages":value["messages"]="damaged"
            case "bad-state":record["state"]="future-state"
            case "bad-epoch":record["epoch"]="damaged"
            case "bad-key":record["turn"]="invalid/identity"
            default:break
            }
            try JSONSerialization.data(withJSONObject:record).write(to:receipt)
            try JSONSerialization.data(withJSONObject:value).write(to:meeting)
            if damage=="bad-json" {try Data("{broken".utf8).write(to:receipt)}
            fixture.service.resume()
            try check(fixture.service.status["runtimeRunning"] as? Bool==false,"\(damage) must disable coordination without terminating App")
            try check(fixture.sent==1)
        }
        try crashCases()
        print("PASS native coordinator: four initiators, final real synthetic launch, stop/reopen, prepare revocation, shared disk locks, UNKNOWN recovery and SIGKILL before/after official handoff")
    }
}
