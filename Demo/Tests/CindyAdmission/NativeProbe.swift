import Foundation
import Darwin

/// Exercises the production channel with a fixed public question only.
@main struct NativeProbe {
    static func emit(_ value:[String:Any]) {
        let data=try! JSONSerialization.data(withJSONObject:value,options:.sortedKeys)
        FileHandle.standardOutput.write(data+Data([10]))
    }
    static func main() {
        if CommandLine.arguments.dropFirst().first=="inheritance" {inheritance();return}
        if CommandLine.arguments.dropFirst().first=="prepare-native" || CommandLine.arguments.dropFirst().first=="prepare-worker" {
            if CommandLine.arguments[1]=="prepare-worker" {
                OperationQueue().addOperation {prepareNative();exit(0)}
                dispatchMain()
            }
            prepareNative();return
        }
        mainCommand()
    }
    static func prepareNative() {
            let guest=StudioCindyGuest(pluginID:"neon-admission-probe");guest.start();defer{guest.stop()}
            guest.diagnostic={stage,code in
                emit(["event":"PREPARATION_DIAGNOSTIC","stage":stage,"code":code,"pid":getpid()])
                if code=="RECEIVED",CommandLine.arguments.contains("--hold") {_ = readLine()}
            }
            do {
                let prepared=try guest.prepare(epoch:UUID().uuidString)
                withExtendedLifetime(prepared) {emit(["event":"PREPARED_WITHOUT_MODEL_INPUT"]);_ = readLine()}
            } catch {emit(["event":"PREPARATION_FAILED"]);exit(1)}
            return
    }
    static func mainCommand() {
        if CommandLine.arguments.count==6,CommandLine.arguments[1]=="result" {
            switch StudioCindyResult.read(database:URL(fileURLWithPath:CommandLine.arguments[2]),task:CommandLine.arguments[3],
                delivery:CommandLine.arguments[4],schedule:CommandLine.arguments[5]) {
            case .waiting:emit(["event":"WAITING"])
            case .invalid:emit(["event":"INVALID"])
            case .complete(let text):emit(["event":"COMPLETE","bytes":text.utf8.count])
            }
            return
        }
        guard CommandLine.arguments.count==5 else {exit(2)}
        do {
            let channel=try StudioCindyChannel(directory:URL(fileURLWithPath:CommandLine.arguments[1]),nonce:CommandLine.arguments[2])
            emit(["event":"LISTENING","pid":getpid()])
            let binding=try channel.receive(target:CommandLine.arguments[3],schedule:CommandLine.arguments[4],timeout:20)
            emit(["event":"READY","helperPID":binding.helperPID])
            var sent=false
            while let command=readLine() {
                do {
                    switch command {
                    case "capabilities":try channel.verifyCapabilities();emit(["event":"CAPABILITIES","supportsDispatch":true])
                    case "send":
                        if sent {emit(["event":"DUPLICATE_BLOCKED"]);continue}
                        let id=UUID().uuidString.lowercased()
                        do {
                            try channel.submit(prompt:"请用一句中文解释已连接为什么不等于已授权协作。不要使用工具、文件、网络或邀请其他 AI。",id:id)
                            sent=true
                            emit(["event":"SUBMITTING"])
                            _ = try channel.accepted(timeout:2)
                            emit(["event":"ACCEPTED"])
                        } catch StudioCindyChannel.Failure.consumed {
                            emit(["event":sent ? "DUPLICATE_BLOCKED":"CAPABILITY_NOT_VERIFIED"])
                        } catch {sent=true;emit(["event":"UNKNOWN"])}
                    case "quit":channel.complete();return
                    default:emit(["event":"INVALID_COMMAND"])
                    }
                } catch let error as StudioCindyChannel.Failure {
                    emit(["event":"REJECTED","code":String(describing:error)])
                } catch {emit(["event":"REJECTED","code":"unexpected"])}
            }
            channel.close()
        } catch {emit(["event":"STOPPED"]);exit(1)}
    }
    static func inheritance() {
        var descriptors=[Int32](repeating:0,count:2)
        guard pipe(&descriptors)==0 else {exit(1)}
        defer {for fd in descriptors {Darwin.close(fd)}}
        var info=stat()
        guard fstat(descriptors[1],&info)==0,fcntl(descriptors[1],F_SETFD,0)==0 else {exit(1)}
        // Force the entire receive-to-CLOEXEC race window to remain open. A
        // child may reuse the number, but must not inherit this pipe identity.
        for _ in 0..<100 {
            let child=Process()
            child.executableURL=URL(fileURLWithPath:"/usr/bin/python3")
            child.arguments=["-I","-c","import os,sys\ntry:\n s=os.fstat(int(sys.argv[1]))\nexcept OSError: sys.exit(0)\nsys.exit(1 if (s.st_dev,s.st_ino)==tuple(map(int,sys.argv[2:])) else 0)",String(descriptors[1]),String(info.st_dev),String(info.st_ino)]
            child.standardInput=FileHandle.nullDevice;child.standardOutput=FileHandle.nullDevice;child.standardError=FileHandle.nullDevice
            do {try child.run();child.waitUntilExit()} catch {exit(1)}
            guard child.terminationStatus==0 else {exit(1)}
        }
        emit(["event":"INHERITANCE_PASSED","children":100])
    }
}
