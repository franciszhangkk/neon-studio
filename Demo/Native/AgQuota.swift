import Foundation

/// Read the signed-in Antigravity CLI's quota, independently of desktop usage.
/// Use exactly the same CLI home as Discussion/gemini.py. Never silently
/// switch accounts when a quota is missing or the connection fails.
struct AgQuota {
    var quotas: [UsageQuota] = []
    var note: String
    var login = false

    private struct Response: Decodable {
        struct Command: Decodable { let data: Groups }
        struct Groups: Decodable { let groups:[Group] }
        struct Group: Decodable { let name:String; let buckets:[Bucket] }
        struct Bucket: Decodable {
            let window: String?
            let remaining_fraction: Double?
            let reset_time: String?
        }
        let command: Command
    }

    static func parse(_ data: Data, now: Date) -> AgQuota {
        let unavailable = AgQuota(note:"CLI 暂未提供可用的模型额度")
        guard data.count <= 512*1024, let payload=try? JSONDecoder().decode(Response.self,from:data) else { return unavailable }
        var result = AgQuota(note:"与会议室共用 Gemini 登录 · 桌面端账号未核对")
        let fmt = NumberFormatter()
        fmt.locale=Locale(identifier:"en_US_POSIX")
        fmt.numberStyle = .percent
        fmt.maximumFractionDigits=2
        for group in payload.command.data.groups.prefix(16) {
            let name=group.name
            guard !name.isEmpty, name.count<=60, !name.contains("@"),
                  name.rangeOfCharacter(from:.controlCharacters)==nil else {continue}
            for bucket in group.buckets.prefix(8) {
                guard let fraction=bucket.remaining_fraction, (0...1).contains(fraction),
                      let value=fmt.string(from:NSNumber(value:fraction)) else {continue}
                let window: String
                switch bucket.window {
                case "weekly": window="7 天"
                case "5h": window="5 小时"
                case "daily": window="每日"
                case "monthly": window="每月"
                default: window="额度"
                }
                var reset:Double?
                if let raw=bucket.reset_time, !raw.isEmpty {
                    guard let date=(try? Date(raw,strategy:.iso8601)) ??
                            (try? Date(raw,strategy:.iso8601.time(includingFractionalSeconds:true))) else {continue}
                    // New, unused windows can have an epoch sentinel instead of a deadline.
                    if date>now {reset=date.timeIntervalSince1970}
                    else if date.timeIntervalSince1970 != 0 || fraction != 1 {continue}
                }
                result.quotas.append(UsageQuota(title:name+" · "+window,value:"剩余 "+value,
                    fraction:fraction,asOf:now.timeIntervalSince1970,resetsAt:reset))
            }
        }
        return result.quotas.isEmpty ? unavailable : result
    }

    static func fetch() -> AgQuota {
        let deadline=DispatchTime.now() + .seconds(19)
        return resolve(home:FileManager.default.homeDirectoryForCurrentUser) {
            query(home:$0,deadline:deadline)
        }
    }

    static func resolve(home:URL, query:(URL)->AgQuota) -> AgQuota {
        let meeting=home.appendingPathComponent("Library/Application Support/NeonStudio/GeminiProfile")
        let marker=meeting.appendingPathComponent("login-verified")
        guard marker.resolvingSymlinksInPath().path==marker.standardizedFileURL.path,
              (try? marker.resourceValues(forKeys:[.isRegularFileKey]).isRegularFile)==true else {
            return AgQuota(note:"连接 Gemini 后可同步模型额度",login:true)
        }
        return query(meeting)
    }

    static func cliEnvironment(home:URL, directory:URL) -> [String:String] {
        // The meeting profile is an isolated HOME without a macOS login keychain.
        // Match StudioGuest and gemini.py even when a quota check refreshes OAuth.
        ["HOME":home.path,"PATH":"/usr/bin:/bin:/usr/sbin:/sbin",
         "TMPDIR":directory.path,"LANG":"en_US.UTF-8","NO_COLOR":"1",
         "AGY_CLI_FORCE_FILE_TOKEN_STORAGE":"1"]
    }

    private static func query(home:URL,deadline:DispatchTime) -> AgQuota {
        let exe=URL(fileURLWithPath:"/Applications/Gemini.app/Contents/Helpers/agy")
        let fm=FileManager.default
        guard fm.isExecutableFile(atPath:exe.path), exe.resolvingSymlinksInPath().path==exe.path else {
            return AgQuota(note:"未找到 Gemini 自带的 agy，无法同步模型额度")
        }
        let failed=AgQuota(note:"CLI 额度暂时不可用，请稍后刷新")
        let directory=fm.temporaryDirectory.appendingPathComponent("studio-usage-"+UUID().uuidString)
        do {
            try fm.createDirectory(at:directory,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            defer {try? fm.removeItem(at:directory)}
            let task=Process(), pipe=Pipe(), errorPipe=Pipe()
            task.executableURL=exe
            task.currentDirectoryURL=directory
            task.environment=cliEnvironment(home:home,directory:directory)
            task.arguments=["usage","--json"]
            task.standardInput=FileHandle.nullDevice
            task.standardOutput=pipe
            task.standardError=errorPipe
            try task.run()
            // Drain both streams without retaining diagnostics, account fields or file paths.
            var output=Data(), signIn=false, tail=Data()
            let fd=pipe.fileHandleForReading.fileDescriptor, err=errorPipe.fileHandleForReading.fileDescriptor
            var files=[pollfd(fd:fd,events:Int16(POLLIN),revents:0),pollfd(fd:err,events:Int16(POLLIN),revents:0)]
            var buffer=[UInt8](repeating:0,count:8192)
            while task.isRunning || files.contains(where:{$0.fd>=0}) {
                if DispatchTime.now()>=deadline || output.count>512*1024 {
                    if task.isRunning {task.terminate()}
                    return failed
                }
                if poll(&files,2,80)<=0 {continue}
                for i in files.indices where files[i].revents != 0 {
                    let count=read(files[i].fd,&buffer,buffer.count)
                    if count<=0 {files[i].fd = -1;continue}
                    if i==0 { output.append(contentsOf:buffer.prefix(count)) }
                    else {
                        tail.append(contentsOf:buffer.prefix(count))
                        if String(decoding:tail,as:UTF8.self).lowercased().contains("please sign in") {signIn=true}
                        tail=tail.suffix(64)
                    }
                }
            }
            guard task.terminationStatus==0 else {
                return signIn ? AgQuota(note:"Gemini 登录已失效，请重新连接",login:true) : failed
            }
            return parse(output,now:Date())
        } catch {return failed}
    }
}
