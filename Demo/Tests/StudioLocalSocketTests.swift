import Foundation
import Darwin

@main enum StudioLocalSocketTests {
    struct Failure:Error,CustomStringConvertible {let description:String}
    static func check(_ value:Bool,_ message:String="Socket test failed",line:UInt=#line) throws {
        if !value {throw Failure(description:"Line \(line): \(message)")}
    }
    final class Client {
        let fd:Int32
        init(_ directory:URL,line:UInt=#line) throws {
            fd=socket(AF_UNIX,SOCK_STREAM,0);precondition(fd>=0)
            var timeout=timeval(tv_sec:2,tv_usec:0),one:Int32=1
            setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))
            setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))
            setsockopt(fd,SOL_SOCKET,SO_NOSIGPIPE,&one,socklen_t(MemoryLayout<Int32>.size))
            var address=sockaddr_un();address.sun_family=sa_family_t(AF_UNIX)
            let path=directory.appendingPathComponent("runtime.sock").path
            precondition(path.utf8.count<104)
            withUnsafeMutableBytes(of:&address.sun_path){$0.copyBytes(from:Array(path.utf8)+[0])}
            let result=withUnsafePointer(to:&address){ptr in ptr.withMemoryRebound(to:sockaddr.self,capacity:1){Darwin.connect(fd,$0,socklen_t(MemoryLayout<sockaddr_un>.size))}}
            guard result==0 else {let code=errno;Darwin.close(fd);throw Failure(description:"Client connect at line \(line) failed with errno \(code)")}
        }
        func read()->WorkRow? {
            var data=Data(),byte:UInt8=0
            while data.count<65536 {
                if recv(fd,&byte,1,0) != 1 {return nil}
                if byte==10 {return (try? JSONSerialization.jsonObject(with:data)) as? WorkRow}
                data.append(byte)
            }
            return nil
        }
        @discardableResult func send(_ value:WorkRow)->Bool {
            var data=try! JSONSerialization.data(withJSONObject:value);data.append(10)
            return data.withUnsafeBytes{bytes in
                var position=0
                while position<bytes.count {
                    let sent=Darwin.send(fd,bytes.baseAddress!.advanced(by:position),bytes.count-position,0)
                    if sent<=0 {return false};position+=sent
                }
                return true
            }
        }
        deinit {shutdown(fd,SHUT_RDWR);Darwin.close(fd)}
    }
    static func packet(_ epoch:String,protocol version:Any=1)->WorkRow {
        ["protocol":version,"epoch":epoch,"requestId":UUID().uuidString.lowercased(),"name":"synthetic"]
    }
    static func child(_ directory:URL,_ epoch:String) throws ->Process {
        let task=Process(),ready=Pipe()
        task.executableURL=URL(fileURLWithPath:CommandLine.arguments[0])
        task.arguments=["--server",directory.path,epoch]
        task.standardOutput=ready
        try task.run()
        if String(data:ready.fileHandleForReading.availableData,encoding:.utf8) != "ready\n" {
            stop(task);throw Failure(description:"Synthetic socket process failed to become ready")
        }
        return task
    }
    static func stop(_ task:Process) {
        if task.isRunning {kill(task.processIdentifier,SIGKILL);task.waitUntilExit()}
    }
    static func main() throws {
        if CommandLine.arguments.count==4 && CommandLine.arguments[1]=="--server" {
            let directory=URL(fileURLWithPath:CommandLine.arguments[2]),epoch=CommandLine.arguments[3]
            let listener=StudioLocalSocket()
            listener.handler={_ in ["ok":true,"text":"handled"]}
            guard listener.start(directory:directory,epoch:epoch) else {
                FileHandle.standardError.write(Data(("Synthetic listener startup failed: "+listener.error+"\n").utf8));return
            }
            FileHandle.standardOutput.write(Data("ready\n".utf8))
            dispatchMain()
        }
        let fm=FileManager.default
        let root=URL(fileURLWithPath:"/private/tmp").appendingPathComponent("studio-socket-"+String(UUID().uuidString.prefix(8)))
        try fm.createDirectory(at:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer {try? fm.removeItem(at:root)}
        let epoch1=UUID().uuidString,epoch2=UUID().uuidString
        var process=try child(root,epoch1)
        defer {stop(process)}
        let resident=try Client(root)
        try check(resident.read()?["epoch"] as? String==epoch1)
        // The caller stays alive while the entire listener process is killed.
        stop(process)
        process=try child(root,epoch2)
        _=resident.send(packet(epoch1))
        try check(resident.read()==nil,"A living connector cannot send through a killed App connection")
        do {
            let replay=try Client(root)
            try check(replay.read()?["epoch"] as? String==epoch2)
            replay.send(packet(epoch1));try check(replay.read()==nil,"Old-epoch packets must not enter the new instance")
        }
        do {
            let fresh=try Client(root);try check(fresh.read()?["epoch"] as? String==epoch2)
            let request=packet(epoch2);fresh.send(request)
            let reply=fresh.read()
            try check(reply?["ok"] as? Bool==true && reply?["requestId"] as? String==request["requestId"] as? String)
            try check(fresh.read()==nil,"One connection handles at most one packet")
        }
        // Use the production Python connector against this native listener.
        // The listener is synthetic and never dispatches to an AI provider.
        func checkPythonClient(_ directory:URL) throws {
            let python=Process()
            let module=URL(fileURLWithPath:#filePath).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("Discussion").path
            python.executableURL=URL(fileURLWithPath:"/usr/bin/python3")
            python.arguments=["-c","""
            import sys
            from pathlib import Path
            sys.dont_write_bytecode=True
            sys.path.insert(0,sys.argv[2])
            import collaboration_client as client
            client.ROOT=Path(sys.argv[1])
            client.TIMEOUT=2
            assert client.active_instance() is not None
            assert client.request('synthetic',{},project=sys.argv[1],host='codex')=='handled'
            """,directory.path,module]
            try python.run();python.waitUntilExit()
            try check(python.terminationStatus==0,"Production Python client must interoperate with the native listener")
        }
        try checkPythonClient(root)
        do {
            let long=root.appendingPathComponent(String(repeating:"中文用户名",count:7))
                .appendingPathComponent("Library/Application Support/NeonStudio/CollaborationRuntime")
            let socket=long.appendingPathComponent("runtime.sock")
            try check(socket.path.utf8.count>=104)
            let original=fm.currentDirectoryPath
            let listener=StudioLocalSocket()
            listener.handler={_ in ["ok":true,"text":"handled"]}
            defer {listener.stop()}
            for _ in 0..<2 {
                try check(listener.start(directory:long,epoch:UUID().uuidString),"Long UTF-8 path must bind")
                try check(fm.currentDirectoryPath==original)
                try check(fm.fileExists(atPath:socket.path))
                try check(!StudioLocalSocket().start(directory:long,epoch:UUID().uuidString))
                try checkPythonClient(long)
                listener.stop()
                try check(!fm.fileExists(atPath:socket.path))
            }
            try Data("preserve".utf8).write(to:socket)
            try check(!listener.start(directory:long,epoch:UUID().uuidString))
            try check(String(contentsOf:socket,encoding:.utf8)=="preserve")
        }
        // A second App may not unlink or take over a live listener.
        do {
            let contender=StudioLocalSocket();try check(!contender.start(directory:root,epoch:UUID().uuidString))
            let fresh=try Client(root);try check(fresh.read()?["epoch"] as? String==epoch2)
            fresh.send(packet(epoch2));try check(fresh.read()?["ok"] as? Bool==true)
        }
        // Filling the bounded peer set rejects excess peers without killing accept.
        var held=[Client]()
        for index in 0..<8 {
            let client=try Client(root);held.append(client)
            if index<4 {try check(client.read()?["epoch"] as? String==epoch2)}
        }
        do {let excess=try Client(root);try check(excess.read()==nil)}
        held.removeAll()
        do {
            // Peer shutdown is processed asynchronously by the bounded worker
            // queue. Probe for recovered capacity without submitting any task.
            var ready:Client?
            let deadline=ProcessInfo.processInfo.systemUptime+3
            while ready==nil && ProcessInfo.processInfo.systemUptime<deadline {
                let candidate:Client
                do {candidate=try Client(root)}
                catch {throw Failure(description:"\(error); synthetic listener running=\(process.isRunning), status=\(process.isRunning ? -1:process.terminationStatus)")}
                if candidate.read()?["epoch"] as? String==epoch2 {ready=candidate}
                else {usleep(10_000)}
            }
            try check(ready != nil,"Capacity rejection must leave accept loop alive")
            let after=ready!
            after.send(packet(epoch2));try check(after.read()?["ok"] as? Bool==true)
        }
        // NSNumber Boolean bridging must not relax the integer protocol version.
        for version:Any in [true,2,"1",1.5] {
            let invalid=try Client(root);try check(invalid.read() != nil)
            invalid.send(packet(epoch2,protocol:version))
            try check(invalid.read()==nil,"Protocol must use integer 1")
        }
        // Trickle input cannot restart the five-second handshake budget.
        do {
            let slow=try Client(root);try check(slow.read() != nil)
            let started=ProcessInfo.processInfo.systemUptime
            usleep(3_000_000)
            var byte:UInt8=123,timeout=timeval(tv_sec:4,tv_usec:0)
            try check(Darwin.send(slow.fd,&byte,1,0)==1)
            setsockopt(slow.fd,SOL_SOCKET,SO_RCVTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))
            try check(recv(slow.fd,&byte,1,0)==0,"Slow input must be closed by the total handshake deadline")
            try check(ProcessInfo.processInfo.systemUptime-started<6.5)
        }
        stop(process)
        // Unsafe preexisting lock/socket entries fail closed without replacing
        // them, including symlinks, shared inodes and non-regular lock files.
        for kind in ["lock-mode","lock-link","lock-symlink","lock-fifo","socket-file","socket-symlink"] {
            let directory=root.appendingPathComponent(kind)
            try fm.createDirectory(at:directory,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            let owner=directory.appendingPathComponent("owner.lock"),socket=directory.appendingPathComponent("runtime.sock")
            let target=directory.appendingPathComponent("target")
            try Data().write(to:target);try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:target.path)
            switch kind {
            case "lock-mode":try Data().write(to:owner);try fm.setAttributes([.posixPermissions:0o644],ofItemAtPath:owner.path)
            case "lock-link":try fm.linkItem(at:target,to:owner)
            case "lock-symlink":try fm.createSymbolicLink(at:owner,withDestinationURL:target)
            case "lock-fifo":try check(mkfifo(owner.path,0o600)==0)
            case "socket-file":try Data("preserve".utf8).write(to:socket)
            default:try fm.createSymbolicLink(at:socket,withDestinationURL:target)
            }
            let listener=StudioLocalSocket()
            try check(!listener.start(directory:directory,epoch:UUID().uuidString),"Unsafe local IPC entry must be refused")
            try check(fm.fileExists(atPath:target.path))
            if kind=="socket-file" {try check(String(contentsOf:socket,encoding:.utf8)=="preserve")}
        }
        // Cleanup must remove only the socket inode created by this instance.
        do {
            let directory=root.appendingPathComponent("replaced"),listener=StudioLocalSocket()
            try check(listener.start(directory:directory,epoch:UUID().uuidString))
            let socket=directory.appendingPathComponent("runtime.sock")
            try fm.removeItem(at:socket);try Data("preserve".utf8).write(to:socket)
            listener.stop()
            try check(String(contentsOf:socket,encoding:.utf8)=="preserve")
        }
        print("PASS local socket: real SIGKILL with resident client, epoch isolation, bounded peers, exclusive owner, strict metadata, Python/native wire, safe IPC paths and single-shot response")
    }
}
