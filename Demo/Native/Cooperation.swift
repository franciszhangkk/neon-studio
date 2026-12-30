import Foundation
import CoreFoundation

/// Keep absolute project paths native. Web actions carry opaque IDs only.
enum Cooperation {
    // Only an explicitly installed connector is put back while the GUI is
    // running. The pipe has one writer, so even SIGKILL of the GUI causes
    // EOF in the cleanup worker. Never keep a background launch service.
    final class ConnectorSession {
        private var process:Process?
        private var writer:FileHandle?

        private(set) var ready=false
        private(set) var starting=false
        var changed:(()->Void)?

        // State transitions run on the main queue. A successful spawn does
        // not imply that the worker has acquired its locks or restored files.
        func start() {
            #if STUDIO_E2E || STUDIO_TEST || COLLABORATION_TEST
            ready=true
            #else
            if process?.isRunning == true {
                // Resume may bind a new listening socket. Refresh the local
                // runtime hint without reinstalling or reauthorizing anything.
                do {try writer?.write(contentsOf:Data([1]))} catch {failed()}
                return
            }
            ready=false
            guard let script=Cooperation.tool("connector_session") else {failed();return}
            let worker=Process(),input=Pipe(),output=Pipe()
            worker.executableURL=StudioPython.runtime()
            worker.arguments=["-I","-B",script.path]
            worker.standardInput=input
            guard fcntl(input.fileHandleForWriting.fileDescriptor,F_SETNOSIGPIPE,1)==0 else {
                failed();return
            }
            worker.standardOutput=output
            worker.standardError=FileHandle.nullDevice
            worker.terminationHandler={ [weak self] finished in
                DispatchQueue.main.async { [weak self] in
                    guard let self,self.process === finished else {return}
                    self.failed()
                }
            }
            do {
                try worker.run()
                writer=input.fileHandleForWriting
                process=worker
                starting=true
                DispatchQueue.global(qos:.utility).async { [weak self] in
                    let signal=output.fileHandleForReading.readData(ofLength:6)
                    DispatchQueue.main.async { [weak self] in
                        guard let self,self.process === worker else {return}
                        guard worker.isRunning,signal==Data("ready\n".utf8) else {self.failed();return}
                        self.starting=false
                        self.ready=true
                        self.changed?()
                    }
                }
            } catch {try? input.fileHandleForWriting.close();failed()}
            #endif
        }

        private func failed() {
            ready=false;starting=false
            try? writer?.close()
            writer=nil;process=nil
            changed?()
        }

        func stop() {
            ready=false;starting=false
            guard let worker=process else {return}
            try? writer?.close()
            writer=nil
            process=nil
            // Normal quit waits briefly for local writes. A slow removable
            // drive must not prevent quitting or kill the worker mid-restore.
            let deadline=ProcessInfo.processInfo.systemUptime+1.5
            while worker.isRunning && ProcessInfo.processInfo.systemUptime<deadline {usleep(10_000)}
        }
    }

    struct ManualStatus {
        let id:String
        let revision:Int
        let manualAllowed:Bool
    }
    struct ManualAccessError: LocalizedError {
        let message:String
        var errorDescription:String? {message}
    }
    static func tool(_ name:String) -> URL? {
        Bundle.main.url(forResource:name,withExtension:"py",subdirectory:"Discussion")
    }
    static func installed() -> [[String:Any]] {
        #if STUDIO_E2E
        let dir=StudioAcceptance.root.appendingPathComponent("Cooperation")
        #else
        let dir=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/NeonStudio/Cooperation")
        #endif
        guard dir.resolvingSymlinksInPath().path==dir.path,
              let files=try? FileManager.default.contentsOfDirectory(at:dir,includingPropertiesForKeys:nil) else {return []}
        return files.sorted { $0.lastPathComponent < $1.lastPathComponent }.compactMap { file in
            let key=file.deletingPathExtension().lastPathComponent
            guard file.pathExtension=="json",key.range(of:#"^[a-f0-9]{64}\z"#,options:.regularExpression) != nil,
                  file.resolvingSymlinksInPath().path==file.path,
                  let bytes=try? Data(contentsOf:file),bytes.count<2_000_000,
                  let state=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
                  let path=state["project"] as? String,let active=state["enabled"] as? Bool else {return nil}
            let folder=URL(fileURLWithPath:path)
            return ["id":key,"active":active,"studio":StudioFloor.folderID(path),
                    "name":folder.lastPathComponent,"parent":folder.deletingLastPathComponent().lastPathComponent]
        }
    }
    /// Public project settings omit absolute paths and never infer permission
    /// from the presence of an installed connector.
    static func collaborationProjects() -> [[String:Any]] {
        guard let script=tool("setup_project") else {return []}
        let task=Process(),out=Pipe()
        task.executableURL=StudioPython.runtime()
        task.arguments=["-I","-B",script.path,"list"]
        task.standardInput=FileHandle.nullDevice
        task.standardOutput=out
        task.standardError=FileHandle.nullDevice
        do {try task.run()} catch {return []}
        let data=out.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard task.terminationStatus==0,data.count<2_000_000,
              let result=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              let projects=result["projects"] as? [[String:Any]] else {return []}
        return projects
    }
    static func setPolicy(_ id:String,settings:[String:Any]) -> String {
        guard id.range(of:#"^[a-f0-9]{64}\z"#,options:.regularExpression) != nil else {return "无效项目。"}
        return run("setup_project",args:["policy",id],input:settings)
    }
    /// Read before showing the native confirmation; the write uses this revision.
    /// Invalid records stay errors rather than appearing as an ungranted project.
    static func manualStatus(_ path:String) -> Result<ManualStatus,ManualAccessError> {
        let unavailable=ManualAccessError(message:"无法读取手动交接与派工许可，请检查项目或更新工作室。")
        guard let script=tool("setup_project") else {return .failure(unavailable)}
        let task=Process(),out=Pipe()
        task.executableURL=StudioPython.runtime()
        task.arguments=["-I","-B",script.path,"manual-status",path]
        task.standardInput=FileHandle.nullDevice
        task.standardOutput=out
        task.standardError=FileHandle.nullDevice
        do {try task.run()} catch {return .failure(unavailable)}
        let data=out.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard data.count<=16384,
              let result=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
              let error=result["error"] as? String else {return .failure(unavailable)}
        guard task.terminationStatus==0,error.isEmpty else {
            return .failure(error.isEmpty ? unavailable:ManualAccessError(message:error))
        }
        guard let state=result["manual"] as? [String:Any],
              Set(state.keys)==Set(["id","revision","manualAllowed"]),
              let id=state["id"] as? String,id.range(of:#"^[a-f0-9]{64}\z"#,options:.regularExpression) != nil,
              let value=state["revision"] as? NSNumber,CFGetTypeID(value) != CFBooleanGetTypeID(),
              let revision=Int(value.stringValue),(0...9_007_199_254_740_991).contains(revision),
              let allowed=state["manualAllowed"] as? NSNumber,CFGetTypeID(allowed)==CFBooleanGetTypeID()
        else {return .failure(unavailable)}
        return .success(ManualStatus(id:id,revision:revision,manualAllowed:allowed.boolValue))
    }
    static func setManualAccess(_ path:String,allowed:Bool,expectedRevision:Int,expectedProjectID:String) -> String {
        run("setup_project",args:["manual",path],
            input:["manualAllowed":allowed,"expectedRevision":expectedRevision,"expectedProjectID":expectedProjectID])
    }
    static func run(_ name:String, args:[String]=[],input:[String:Any]?=nil,listenerEpoch:String?=nil,warning:((String)->Void)?=nil) -> String {
        let failure=StudioPython.requiresBundledRuntime
            ? "协作组件不可用，请重新安装或更新霓虹工作室插件。"
            : "未能运行协作服务，请检查本机 Python 3 和项目目录权限。"
        guard let script=tool(name) else {return "缺少会议服务，请更新工作室。"}
        let task=Process(),out=Pipe(),pipe=Pipe()
        let bytes:Data?
        if let input {
            guard let encoded=try? JSONSerialization.data(withJSONObject:input),encoded.count<=65536 else {return "项目设置无效。"}
            bytes=encoded
            task.standardInput=pipe
        } else {bytes=nil;task.standardInput=FileHandle.nullDevice}
        task.executableURL=StudioPython.runtime()
        task.arguments=["-I","-B",script.path]+args
        if name=="cindy_host",let listenerEpoch {
            var environment=ProcessInfo.processInfo.environment
            environment["NEON_CINDY_LISTENER"]=listenerEpoch
            task.environment=environment
        }
        task.standardOutput=out
        task.standardError=FileHandle.nullDevice
        do {try task.run()} catch {return failure}
        if let bytes {
            let handle=pipe.fileHandleForWriting
            _ = fcntl(handle.fileDescriptor,F_SETNOSIGPIPE,1)
            do {try handle.write(contentsOf:bytes);try handle.close()} catch {
                try? handle.close()
                if task.isRunning {task.terminate()}
                return failure
            }
        }
        let data=out.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        if task.terminationStatus==0 {
            if let warning,let body=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
               let message=body["warning"] as? String {warning(message)}
            return ""
        }
        return (try? JSONSerialization.jsonObject(with:data) as? [String:Any])?["error"] as? String ?? failure
    }
}
