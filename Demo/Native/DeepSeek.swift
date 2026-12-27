import Foundation

// All session reads run off the main thread. No credential value enters WebKit.
final class DeepSeek {
    static let home=FileManager.default.homeDirectoryForCurrentUser
    static let node=home.appendingPathComponent(".local/share/neon-dsh/node_modules/node/bin/node")
    static let folder=home.appendingPathComponent(".dsh")
    private(set) var note=""
    private(set) var configured=false
    private var cached:[String:Any]?
    private var stamp=[URL:Date]()
    private let directory:URL
    private let readRecord:([String]) throws -> [String:Any]

    init(directory:URL = DeepSeek.folder,
         readRecord:@escaping ([String]) throws -> [String:Any] = DeepSeek.run) {
        self.directory=directory
        self.readRecord=readRecord
    }

    static func run(_ args:[String]) throws -> [String:Any] {
        guard let script=Bundle.main.url(forResource:"deepseek",withExtension:"cjs",subdirectory:"Discussion")
        else {throw CocoaError(.fileNoSuchFile)}
        let task=Process(),pipe=Pipe()
        task.executableURL=node
        task.arguments=[script.path]+args
        task.standardInput=FileHandle.nullDevice
        task.standardOutput=pipe
        task.standardError=FileHandle.nullDevice
        task.environment=["HOME":home.path,"PATH":"/usr/bin:/bin"]
        try task.run()
        let data=pipe.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard task.terminationStatus==0,let result=try JSONSerialization.jsonObject(with:data) as? [String:Any]
        else {throw CocoaError(.fileReadCorruptFile)}
        return result
    }
    func snapshot() throws -> [[String:Any]] {
        note="请先安装并启动 DeepSeek Harness"
        configured=false
        let root=directory.appendingPathComponent("sessions")
        let keys:Set<URLResourceKey>=[.contentModificationDateKey,.isSymbolicLinkKey]
        guard let files=FileManager.default.enumerator(at:root,includingPropertiesForKeys:Array(keys),options:[.skipsHiddenFiles]),
              root.resolvingSymlinksInPath().path==root.path else {throw CocoaError(.fileReadNoSuchFile)}
        var dates=[URL:Date]()
        func track(_ file:URL){
            if let entry=try? file.resourceValues(forKeys:keys),entry.isSymbolicLink==false {
                dates[file]=entry.contentModificationDate
            }
        }
        track(directory.appendingPathComponent(".credentials.yaml"))
        for case let file as URL in files where file.lastPathComponent.hasPrefix("session.v4.jsonl") {track(file)}
        note="暂时无法读取 Harness 会话"
        if cached==nil || dates != stamp {
            let data=try readRecord(["poll"])
            cached=data
            stamp=dates
        }
        configured=cached?["deepseek"] as? Bool == true
        note="已识别本机记录"
        if cached?["skipped"] as? Int ?? 0 > 0 {note+=" · 部分记录暂不可读";stamp=[:]}
        return cached?["rows"] as? [[String:Any]] ?? []
    }
    /// Separate from both the cached snapshot and the conversation viewer.
    func taskPrompt(id:String,turn:String) -> String? {
        guard id.range(of:"^[A-Za-z0-9_-]{1,128}$",options:.regularExpression) != nil,
              let n=Int(turn),n>=0,String(n)==turn,
              let text=(try? readRecord(["task-prompt",id,turn]))?["prompt"] as? String,
              !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty else{return nil}
        return String(text.prefix(2048))
    }
    static func read(_ id:String,_ turn:String,_ project:((String)->Void)?) -> [String:Any]? {
        guard var row=try? run(["read",id,turn]),row["messages"] != nil else {return nil}
        if let path=row.removeValue(forKey:"project") as? String,path.hasPrefix("/") {project?(path)}
        return row
    }
    static func usage(_ since:Date,_ now:Date,_ calendar:Calendar)throws->ProviderUsage {
        let result=try run(["usage",String(since.timeIntervalSince1970*1000)])
        var usage=ProviderUsage(tokenNote:"Harness 本机记录，不含会议 CLI 调用",balanceNote:"额度请在 Harness 账号中查看")
        if let counts=result["counts"] as? [String:[String:[String:Int]]] {
            for (id,days) in counts {
                for (day,count) in days {
                    guard let total=count["total"],total>=0,total<1_000_000_000_000 else {continue}
                    usage.threads[id,default:[:]][day]=total
                    usage.days[day,default:0]+=total
                    usage.cached[day,default:0]+=min(total,max(0,count["cache"] ?? 0))
                }
            }
        }
        return usage
    }
}
