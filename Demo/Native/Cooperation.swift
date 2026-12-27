import Foundation
import CoreFoundation

/// Keep absolute project paths native. Web actions carry opaque IDs only.
enum Cooperation {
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
    static func run(_ name:String, args:[String]=[],input:[String:Any]?=nil) -> String {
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
        if task.terminationStatus==0 {return ""}
        return (try? JSONSerialization.jsonObject(with:data) as? [String:Any])?["error"] as? String ?? failure
    }
}
