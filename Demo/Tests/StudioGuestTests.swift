import Foundation
import Darwin

@main enum StudioGuestTests {
    static func main() throws {
        func check(_ value:Bool,file:StaticString=#file,line:UInt=#line) {precondition(value,file:file,line:line)}
        let fm=FileManager.default
        let root=fm.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent("guest-test-"+UUID().uuidString)
        try fm.createDirectory(at:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer {try? fm.removeItem(at:root)}
        let fixture=root.appendingPathComponent("official_fixture.py"),marker=root.appendingPathComponent("submitted")
        try Data(#"""
        import fcntl,json,os,stat,sys,time
        mode=sys.argv[1]
        if mode=='timeout':
            sys.stdin.read()
            time.sleep(10)
        elif mode in ('timeout-final','timeout-pipe','timeout-eof'):
            sys.stdin.read()
            print(json.dumps({'type':'thread.started'}),flush=True)
            print(json.dumps({'type':'turn.started'}),flush=True)
            print(json.dumps({'type':'item.completed','item':{'type':'agent_message','phase':'final_answer','text':'private timed-out fixture answer'}}),flush=True)
            print(json.dumps({'type':'turn.completed'}),flush=True)
            if mode=='timeout-pipe':
                # The bounded fixture child inherits stdout after the CLI
                # itself exits. No real CLI or external process is started.
                if os.fork()==0:
                    time.sleep(1)
                    os._exit(0)
                os._exit(0)
            if mode=='timeout-eof':
                os.close(1)
            time.sleep(10)
        elif mode=='large':
            sys.stdin.read()
            sys.stdout.write('x'*(4*1024*1024+1))
        elif mode=='nonzero':
            sys.stdin.read()
            print(json.dumps({'type':'error','message':'private body must never be returned'}))
            sys.exit(1)
        elif mode=='nonzero-final':
            sys.stdin.read()
            print(json.dumps({'type':'thread.started'}))
            print(json.dumps({'type':'turn.started'}))
            print(json.dumps({'type':'error','message':'Reconnecting... 1/5'}))
            print(json.dumps({'type':'item.completed','item':{'type':'agent_message','phase':'final_answer','text':'must not accept exit failure'}}))
            print(json.dumps({'type':'turn.completed'}))
            sys.exit(1)
        else:
            info=os.fstat(0)
            assert stat.S_ISREG(info.st_mode) and stat.S_IMODE(info.st_mode)==0o600
            assert info.st_nlink==0
            assert fcntl.fcntl(0,fcntl.F_GETFL)&os.O_ACCMODE==os.O_RDONLY
            prompt=sys.stdin.read()
            if mode=='gemini':
                assert os.environ.get('AGY_CLI_FORCE_FILE_TOKEN_STORAGE')=='1'
                message=json.loads(prompt)
                assert message['event']=='user'
                prompt=message['message']['content']
            else:
                assert 'AGY_CLI_FORCE_FILE_TOKEN_STORAGE' not in os.environ
            assert prompt=='公开概要 ' + 'x'*20000 + ' 完整结束'
            with open(sys.argv[2],'a') as f: f.write('delivered\n')
            if mode=='gemini':
                print(json.dumps({'event':'result','result':{'status':'SUCCESS','response':'已收到完整公开概要'}}))
            elif mode=='deepseek':
                print(json.dumps({'type':'session','sessionId':'fixture'}))
                print(json.dumps({'type':'thinking','text':'private reasoning must never be returned'}))
                print(json.dumps({'type':'final','sessionId':'fixture','reason':{'kind':'completed'},'text':'已收到完整公开概要'}))
            else:
                print(json.dumps({'type':'item.completed','item':{'type':'reasoning','text':'private reasoning must never be returned'}}))
                print(json.dumps({'type':'item.completed','item':{'type':'agent_message','text':'已收到完整公开概要'}}))
                print(json.dumps({'type':'turn.completed'}))
        """#.utf8).write(to:fixture)
        func prepared(_ mode:String="ok",executable:String="/usr/bin/python3",provider:String="codex") throws -> StudioGuest.Prepared {
            let work=root.appendingPathComponent(UUID().uuidString)
            try fm.createDirectory(at:work,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            var env=["HOME":work.path,"PATH":"/usr/bin:/bin"]
            if provider=="gemini" {
                let profile=work.appendingPathComponent("GeminiProfile")
                try fm.createDirectory(at:profile,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
                env=StudioGuest.geminiEnvironment(home:profile,work:work)
                check(env["HOME"]==profile.path && env["TMPDIR"]==work.path)
            }
            return StudioGuest.Prepared(provider:provider,model:nil,executable:URL(fileURLWithPath:executable),
                arguments:[fixture.path,mode,marker.path],environment:env,workspace:work)
        }
        let prompt="公开概要 "+String(repeating:"x",count:20000)+" 完整结束"
        precondition(!StudioGuest.capability("cindy") && !StudioGuest.capability("unknown"))
        do {
            let task=try prepared()
            _ = try task.input(prompt:prompt)
            precondition(!fm.fileExists(atPath:marker.path),"Preparing and dropping an input cannot execute a job")
        }
        do {
            let task=try prepared(),submission=try task.input(prompt:prompt)
            precondition(!fm.fileExists(atPath:marker.path))
            let running=try submission.launch()
            precondition(running.processIdentifier>0)
            let answer=try running.finish(timeout:3)
            precondition(answer.text=="已收到完整公开概要" && !answer.text.contains("private"))
            precondition(running.diagnostics?.collectionComplete==true && running.diagnostics?.timedOut==false)
            precondition(running.diagnostics?.processRunning==false && running.diagnostics?.stdoutEOF==true)
            do {_ = try submission.launch();preconditionFailure("Duplicate launch must fail")}
            catch StudioGuest.Failure.launched {}
            do {_ = try running.finish();preconditionFailure("A result cannot be read twice")}
            catch StudioGuest.Failure.launched {}
        }
        check(try String(contentsOf:marker,encoding:.utf8)=="delivered\n")
        for provider in ["gemini","deepseek"] {
            let task=try prepared(provider,provider:provider)
            let running=try task.input(prompt:prompt).launch()
            check(try running.finish(timeout:3).text=="已收到完整公开概要")
        }
        check(try String(contentsOf:marker,encoding:.utf8)==String(repeating:"delivered\n",count:3))
        for bad in ["", " \n", "public\0hidden", String(repeating:"a",count:65537)] {
            let task=try prepared()
            do {_ = try task.input(prompt:bad);preconditionFailure("Invalid input must fail")}
            catch StudioGuest.Failure.input {}
        }
        do {
            let task=try prepared(provider:"gemini")
            do {_ = try task.input(prompt:"请看 @/Users/example/file");preconditionFailure("File mentions forbidden")}
            catch StudioGuest.Failure.input {}
        }
        do {
            let task=try prepared(executable:root.appendingPathComponent("missing").path)
            let request=try task.input(prompt:prompt)
            do {_ = try request.launch();preconditionFailure("Missing executable must fail")}
            catch StudioGuest.Failure.launch {}
            do {_ = try request.launch();preconditionFailure("Failed launch is not retryable")}
            catch StudioGuest.Failure.launched {}
        }
        for mode in ["timeout","timeout-final","timeout-pipe","timeout-eof","large","nonzero","nonzero-final"] {
            let task=try prepared(mode),running=try task.input(prompt:prompt).launch()
            let start=ProcessInfo.processInfo.systemUptime
            let expectTimeout=mode.hasPrefix("timeout")
            do {_ = try running.finish(timeout:expectTimeout ? 0.3:3);preconditionFailure("Invalid guest must fail")}
            catch StudioGuest.Failure.timeout {precondition(expectTimeout)}
            catch StudioGuest.Failure.output {precondition(!expectTimeout)}
            if expectTimeout {
                guard let metadata=running.diagnostics else {preconditionFailure("Timeout must preserve safe metadata")}
                precondition(metadata.timedOut && !metadata.collectionComplete)
                precondition(metadata.processRunning == (mode != "timeout-pipe"))
                precondition(metadata.stdoutEOF == (mode == "timeout-eof"))
                precondition(metadata.exitStatus == (mode == "timeout-pipe" ? 0:nil))
                precondition(metadata.hasCompletionEvent == (mode != "timeout"))
                precondition(metadata.hasFinalText == (mode != "timeout"))
                if mode=="timeout" {precondition(metadata.byteCount==0)}
                let json=try JSONSerialization.data(withJSONObject:metadata.json)
                precondition(!String(decoding:json,as:UTF8.self).contains("private timed-out"))
                let decoded=try JSONSerialization.jsonObject(with:json) as! [String:Any]
                if mode != "timeout-pipe" {precondition(decoded["exitStatus"] is NSNull)}
                do {_ = try running.finish();preconditionFailure("Timeout remains consumed")}
                catch StudioGuest.Failure.launched {}
            }
            if ["nonzero","nonzero-final"].contains(mode) {
                precondition(running.diagnostics?.exitStatus==1)
                precondition(running.diagnostics?.eventTypes["error"]==1)
                let metadata=try JSONSerialization.data(withJSONObject:running.diagnostics!.json)
                precondition(!String(decoding:metadata,as:UTF8.self).contains("private body"))
            }
            precondition(ProcessInfo.processInfo.systemUptime-start<4)
        }
        func parse(_ provider:String,_ events:[[String:Any]]) throws -> StudioGuest.Answer {
            let lines=try events.map {String(decoding:try JSONSerialization.data(withJSONObject:$0),as:UTF8.self)}.joined(separator:"\n")
            return try StudioGuest.parse(provider:provider,model:nil,data:Data(lines.utf8))
        }
        let message:[String:Any]=["type":"item.completed","item":["type":"agent_message","text":"public final"]]
        let done:[String:Any]=["type":"turn.completed"]
        check(try parse("codex",[message,done]).text=="public final")
        let thread:[String:Any]=["type":"thread.started"]
        let turn:[String:Any]=["type":"turn.started"]
        let final:[String:Any]=["type":"item.completed","item":["type":"agent_message","phase":"final_answer","text":"public final"]]
        let reconnect:[String:Any]=["type":"error","message":"Reconnecting... 1/5 (stream disconnected before completion: private fixture data)"]
        let warning:[String:Any]=["type":"item.completed","item":["type":"error","severity":"warning","message":"Under-development features enabled: private fixture data"]]
        let commentary:[String:Any]=["type":"item.completed","item":["type":"agent_message","phase":"commentary","text":"private commentary must never be returned"]]
        let partial:[String:Any]=["type":"item.completed","item":["type":"agent_message","phase":"partial_answer","text":"private partial must never be returned"]]
        let analysis:[String:Any]=["type":"item.completed","item":["type":"agent_message","phase":"analysis","text":"private reasoning must never be returned"]]
        check(try parse("codex",[thread,warning,turn,reconnect,commentary,partial,final,done]).text=="public final")
        check(try parse("codex",[thread,turn,["type":"error","message":"Reconnecting... waiting for network"],final,done]).text=="public final")
        check(try parse("codex",[thread,turn,commentary,final,done]).text=="public final")
        let gemini:[String:Any]=["event":"result","result":["status":"SUCCESS","response":"public final"]]
        check(try parse("gemini",[gemini]).text=="public final")
        let first:[String:Any]=["type":"session","sessionId":"id"]
        let deep:[String:Any]=["type":"final","sessionId":"id","reason":["kind":"completed"],"text":"public final"]
        check(try parse("deepseek",[first,deep]).text=="public final")
        let invalid:[(String,[[String:Any]])]=[
            ("codex",[message]),("codex",[message,["type":"turn.failed"]]),
            ("codex",[thread,turn,reconnect,final,["type":"turn.failed"]]),
            ("codex",[thread,turn,["type":"error","message":"Authentication failed"],final,done]),
            ("codex",[thread,turn,["type":"error","message":"Unknown private failure"],final,done]),
            ("codex",[thread,turn,["type":"error","message":"Reconnecting... maybe"],final,done]),
            ("codex",[thread,turn,["type":"error","message":"prefix Reconnecting... 1/5"],final,done]),
            ("codex",[thread,turn,["type":"item.completed","item":["type":"error","message":"unclassified nonfatal item" ]],final,done]),
            ("codex",[thread,turn,["type":"item.completed","item":["type":"error","severity":"fatal","message":"failure"]],final,done]),
            ("codex",[thread,turn,reconnect,message,done]),
            ("codex",[thread,turn,warning,message,done]),
            ("codex",[thread,turn,reconnect,commentary,done]),
            ("codex",[thread,turn,partial,done]),
            ("codex",[thread,turn,analysis,done]),
            ("codex",[thread,turn,analysis,final,done]),
            ("codex",[thread,turn,["type":"item.completed","item":["type":"agent_message","phase":"unknown","text":"private"]],final,done]),
            ("codex",[thread,turn,["type":"item.completed","item":["type":"agent_message","phase":NSNull(),"text":"private"]],done]),
            ("codex",[thread,turn,message,message,done]),
            ("codex",[thread,turn,commentary,message,done]),
            ("codex",[thread,turn,final,final,done]),
            ("codex",[thread,turn,final,done,done]),
            ("codex",[thread,turn,final,done,commentary]),
            ("codex",[thread,turn,final,done,reconnect]),
            ("codex",[thread,turn,turn,final,done]),
            ("codex",[thread,thread,turn,final,done]),
            ("codex",[thread,turn,final,turn,done]),
            ("codex",[reconnect,final,done]),
            ("codex",[["type":"item.completed","item":["type":"command_execution","text":"hidden"]],message,done]),
            ("codex",[["type":"item.updated","item":["type":"command_execution","text":"hidden"]],message,done]),
            ("codex",[["type":"unexpected"],message,done]),
            ("gemini",[gemini,gemini]),
            ("gemini",[["event":"step_update","step_update":["tool_name":"read_file"]],gemini]),
            ("gemini",[["event":"step_update","step_update":["tool_info":["name":"read_file"]]],gemini]),
            ("gemini",[["event":"unexpected"],gemini]),
            ("gemini",[["event":"result","result":["status":"ERROR","response":"not final"]]]),
            ("deepseek",[first,["type":"final","sessionId":"another","reason":["kind":"completed"],"text":"wrong"]]),
            ("deepseek",[first,["type":"tool"],deep]),("cindy",[gemini])]
        for (provider,events) in invalid {
            do {_ = try parse(provider,events);preconditionFailure("Invalid response must fail")}
            catch StudioGuest.Failure.output {}
        }
        // Workspaces and unlinked input descriptors are gone when their last
        // submission/running owner is released; only synthetic fixture files remain.
        check(try fm.contentsOfDirectory(atPath:root.path).sorted()==["official_fixture.py","submitted"])
        print("PASS native guest: one launch, private input, final-only parsing; timeout metadata for no response, completed-but-running, inherited pipe and EOF-with-running process; no timeout becomes success")
    }
}
