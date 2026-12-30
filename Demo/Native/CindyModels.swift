import Foundation
import CryptoKit
import Darwin

// Only the plugin sees Cindy's complete routes. A picker page can return an
// opaque, account-scoped catalogue key and one of that entry's effort values.
struct CindyModels {
    private static let salt=UUID().uuidString
    private let support: URL
    init(support: URL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")) {
        self.support=support.standardizedFileURL.resolvingSymlinksInPath()
    }
    static func key(_ s:String) -> Bool {
        s.range(of:#"^[a-f0-9]{32}\z"#,options:.regularExpression) != nil
    }
    static func text(_ s:String,limit:Int=256) -> Bool {
        !s.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && s.utf16.count<=limit &&
        s.rangeOfCharacter(from:.controlCharacters)==nil && !s.contains("/Users/") && !s.contains("://")
    }

    private struct Heart:Decodable {
        let version:Int, at:Double
        let unified,initiator,dispatch,listenerRequired:Bool?
        // Project handoffs use Cindy's own task settings, not the meeting model.
        var supportsDispatch:Bool { dispatch==true && unified==true && mode=="models" }
        let mode,route,selection,model,label,source,effort:String?
        func status(_ profile:String) -> [String:Any] {
            if mode==nil || mode=="quick" {return ["cindy":true,"cindyMode":"quick"]}
            guard mode=="models" || mode=="opus" else {return ["cindy":false]}
            let known=["ready","checking","MODEL","SHARE","SELECTION","CAPABILITY","ROUTE_UNAVAILABLE","PERMISSION_DENIED"]
            let state=route.flatMap{known.contains($0) ? $0:nil} ?? "CATALOGUE"
            var row:[String:Any]=["cindy":state=="ready","cindyMode":mode!,
                                  "cindyRoute":state,"cindyUnified":unified==true]
            row["cindyInitiator"]=initiator==true
            row["cindyListenerRequired"]=listenerRequired==true
            row["cindyDispatch"]=supportsDispatch
            guard mode=="models" else {return row}
            row["cindyProfile"]=profile
            if let selection, CindyModels.key(selection), let model,CindyModels.text(model),
               let label,CindyModels.text(label),unified==true {
                row["cindySelection"]=selection
                row["cindyModel"]=model
                row["cindyLabel"]=label
                if let source,CindyModels.text(source) {row["cindySource"]=source}
                if let effort,CindyModels.text(effort,limit:32) {row["cindyEffort"]=effort}
            } else if state=="ready" {
                row["cindy"]=false
                row["cindyRoute"]="SELECTION"
            }
            return row
        }
    }
    private func read<T:Decodable>(_ type:T.Type,_ file:URL,limit:Int) -> T? {
        guard file.resolvingSymlinksInPath().path==file.standardizedFileURL.path,
              let attrs=try? file.resourceValues(forKeys:[.isRegularFileKey,.fileSizeKey]),
              attrs.isRegularFile==true,(attrs.fileSize ?? Int.max)<=limit,
              let data=try? Data(contentsOf:file),data.count<=limit else {return nil}
        return try? JSONDecoder().decode(type,from:data)
    }
    private struct Connection {
        let folder:URL, profile:String, beat:Heart
    }
    private func current(_ now:Double = Date().timeIntervalSince1970) -> Connection? {
        let root=support.appendingPathComponent("Cindy/owners")
        let names=(try? FileManager.default.contentsOfDirectory(atPath:root.path)) ?? []
        let active=names.compactMap { name -> Connection? in
            guard name.range(of:#"^[a-f0-9]{20}\z"#,options:.regularExpression) != nil else {return nil}
            let folder=root.appendingPathComponent(name+"/ghost-fs/_ns__local__studio-discussion")
            guard let heart=read(Heart.self,folder.appendingPathComponent("heartbeat.json"),limit:8192),
                  heart.version==1,(-3.0..<12.0).contains(now-heart.at) else {return nil}
            let profile=SHA256.hash(data:Data((Self.salt+name).utf8)).prefix(12).map{String(format:"%02x",$0)}.joined()
            return Connection(folder:folder,profile:profile,beat:heart)
        }
        return active.count==1 ? active.first:nil
    }
    func status(_ now:Double=Date().timeIntervalSince1970) -> [String:Any] {
        guard let c=current(now) else {return ["cindy":false,"cindyDispatch":false]}
        return c.beat.status(c.profile)
    }

    // Only the worker receives the actual owner directory. Re-read the
    // heartbeat after confirmation and reject a switch since the sheet opened.
    func dispatchOwner(profile:String) -> String? {
        guard let c=current(),c.profile==profile,c.beat.supportsDispatch else {return nil}
        return c.folder.deletingLastPathComponent().deletingLastPathComponent().lastPathComponent
    }

    // Cindy can only see its own mailbox. Publish a short-lived local
    // availability hint there, never a permission, topic or conversation ID.
    // A late refresh after sleep or quit cannot revive the previous instance.
    final class Listener {
        let epoch=UUID().uuidString.lowercased().replacingOccurrences(of:"-",with:"")
        private let lock=NSLock()
        private let queue=DispatchQueue(label:"studio.cindy.listener",qos:.utility)
        private let interval:TimeInterval
        private var stopped=false,folder:URL?
        private var timer:DispatchSourceTimer?
        private var activity:NSObjectProtocol?
        private let name="studio-listener.json"

        init(interval:TimeInterval=2) {
            self.interval=max(0.05,interval)
        }
        deinit {
            cancelKeepalive()
        }
        func stop() {
            lock.lock();defer{lock.unlock()}
            stopped=true
            cancelKeepalive()
            if let folder {publish(folder,online:false)}
            folder=nil
        }
        func refresh(_ target:URL?) {
            lock.lock();defer{lock.unlock()}
            guard !stopped else {return}
            if let folder,folder != target {publish(folder,online:false)}
            folder=target
            if let target {
                publish(target,online:true)
                ensureKeepalive()
            } else {
                cancelKeepalive()
            }
        }
        private func ensureKeepalive() {
            if activity==nil {
                activity=ProcessInfo.processInfo.beginActivity(
                    options:.userInitiatedAllowingIdleSystemSleep,
                    reason:"Neon Studio Cindy collaboration listener")
            }
            guard timer==nil else {return}
            let source=DispatchSource.makeTimerSource(queue:queue)
            let leeway=DispatchTimeInterval.milliseconds(min(200,max(10,Int(interval*100))))
            source.schedule(deadline:.now()+interval,repeating:interval,leeway:leeway)
            source.setEventHandler { [weak self] in self?.beat() }
            timer=source
            source.resume()
        }
        private func cancelKeepalive() {
            timer?.cancel()
            timer=nil
            if let token=activity {
                ProcessInfo.processInfo.endActivity(token)
                activity=nil
            }
        }
        private func beat() {
            lock.lock();defer{lock.unlock()}
            guard !stopped,let folder else {return}
            publish(folder,online:true)
        }
        private func publish(_ target:URL,online:Bool) {
            let dir=open(target.path,O_RDONLY|O_DIRECTORY|O_NOFOLLOW_ANY|O_CLOEXEC)
            guard dir>=0 else {return}
            defer {close(dir)}
            var info=stat()
            guard fstat(dir,&info)==0,info.st_uid==geteuid(),info.st_mode & 0o022==0 else {return}
            let fd=openat(dir,name,O_RDONLY|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC)
            if fd>=0 {
                defer {close(fd)}
                guard fstat(fd,&info)==0,info.st_uid==geteuid(),info.st_nlink==1,
                      info.st_mode & S_IFMT==S_IFREG,info.st_size>0,info.st_size<=256 else {return}
                let handle=FileHandle(fileDescriptor:fd,closeOnDealloc:false)
                guard let data=try? handle.read(upToCount:257),data.count==info.st_size,
                      let old=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
                      old.count==3,old["version"] as? Int==1,old["at"] as? Double != nil,
                      let previous=old["epoch"] as? String,CindyModels.key(previous) else {return}
                if !online {
                    if previous==epoch {unlinkat(dir,name,0)}
                    return
                }
            } else if errno != ENOENT || !online {return}
            let beat:[String:Any]=["version":1,"epoch":epoch,"at":Date().timeIntervalSince1970]
            guard let bytes=try? JSONSerialization.data(withJSONObject:beat) else {return}
            let tmp=".listener-"+UUID().uuidString
            let out=openat(dir,tmp,O_WRONLY|O_CREAT|O_EXCL|O_NOFOLLOW|O_CLOEXEC,0o600)
            guard out>=0 else {return}
            defer {close(out);unlinkat(dir,tmp,0)}
            guard bytes.withUnsafeBytes({ Darwin.write(out,$0.baseAddress,bytes.count) })==bytes.count else {return}
            if fd>=0 {
                var current=stat()
                guard fstatat(dir,name,&current,AT_SYMLINK_NOFOLLOW)==0,
                      current.st_dev==info.st_dev,current.st_ino==info.st_ino else {return}
                renameat(dir,tmp,dir,name)
            } else {
                linkat(dir,tmp,dir,name,0)
            }
        }
    }

    func pendingInvitation(listener:Listener) -> Bool {
        let connection=current()
        listener.refresh(connection?.beat.initiator==true && connection?.beat.listenerRequired==true ? connection?.folder:nil)
        guard let c=connection,c.beat.initiator==true,
              let request=read(Stamp.self,c.folder.appendingPathComponent("outgoing.json"),limit:32768),
              c.beat.listenerRequired != true || request.listenerEpoch==listener.epoch,
              Self.key(request.id), (request.expires ?? 0)>Date().timeIntervalSince1970 else {return false}
        return read(Stamp.self,c.folder.appendingPathComponent("incoming.json"),limit:65536)?.id != request.id
    }

    struct Entry:Decodable {
        struct Level:Decodable { let id,name:String }
        let key,name,id,source,provider,agent,defaultEffort:String
        let efforts:[Level], visible:Bool
        var valid:Bool {
            CindyModels.key(key) && [name,id,source,provider,agent].allSatisfy{CindyModels.text($0)}
            && (defaultEffort.isEmpty || CindyModels.text(defaultEffort,limit:32))
            && efforts.count<=128 && efforts.allSatisfy{CindyModels.text($0.id,limit:32) && CindyModels.text($0.name)}
        }
        var json:[String:Any] {
            ["key":key,"name":name,"id":id,"source":source,"provider":provider,"agent":agent,
             "defaultEffort":defaultEffort,"visible":visible,"efforts":efforts.map{["id":$0.id,"name":$0.name]}]
        }
    }
    private struct Reply:Decodable {
        let id:String
        let error,activeKey,activeEffort:String?
        let models:[Entry]?
        let native,partial,saved:Bool?
    }
    private struct Choice:Decodable { let key,effort:String }
    private struct Stamp:Decodable { let id:String; let expires:Double?; let listenerEpoch:String? }

    static func failure(_ code:String, native:Bool=false) -> [String:Any] {
        let errors=[
            "SELECTION":"型号列表已变化，请刷新后重选。",
            "MODEL":"此型号或档位已不可用，请刷新后重选。",
            "ROUTE_UNAVAILABLE":"此来源已离线或分享已失效，请刷新后重选。",
            "BUSY":"Cindy 正在选择模型，请稍后再试。",
            "PERMISSION_DENIED":"请检查 Cindy 插件的授权。",
            "CANCELLED":"已取消，保留原选择。",
            "EXPIRED":"选择超时，请刷新后重试。",
            "PROFILE":"当前 Cindy 账号或插件连接已变化，请重新打开型号列表。",
            "STORAGE":"无法读写 Cindy 的选模设置，请检查插件连接。"]
        return ["error":errors[code] ?? "暂时无法从 Cindy 读取型号，请刷新后重试。",
                "models":[],"saved":false,"native":native,"partial":false]
    }

    // Run only on explicit picker actions, off the floor polling queue.
    func request(_ op:String, value:String="", profile:String) -> [String:Any] {
        guard let connection=current(),connection.profile==profile,
              connection.beat.mode=="models",connection.beat.unified==true else {return Self.failure("PROFILE")}
        let request=connection.folder.appendingPathComponent("model-request.json")
        let response=connection.folder.appendingPathComponent("model-response.json")
        let limit=16*1024*1024
        let timeout:Double=op=="pick" ? 180:30
        let id=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()
        let now=Date().timeIntervalSince1970
        var job:[String:Any]=["id":id,"expires":now+timeout,"op":op]
        if op=="choose" {
            guard value.utf8.count<=1024,let choice=try? JSONDecoder().decode(Choice.self,from:Data(value.utf8)),
                  Self.key(choice.key),choice.effort.isEmpty || Self.text(choice.effort,limit:32)
            else {return Self.failure("SELECTION")}
            job["key"]=choice.key
            job["effort"]=choice.effort
        } else if op != "list" && op != "pick" {return Self.failure("SELECTION")}
        for file in [request,response] {
            guard (try? FileManager.default.destinationOfSymbolicLink(atPath:file.path))==nil,
                  file.resolvingSymlinksInPath().path==file.path else {return Self.failure("STORAGE")}
        }
        if let other=read(Stamp.self,request,limit:4096), (other.expires ?? 0)>now {return Self.failure("BUSY")}
        do {
            try JSONSerialization.data(withJSONObject:job).write(to:request,options:.atomic)
        } catch {return Self.failure("STORAGE")}
        defer {
            for file in [request,response] where read(Stamp.self,file,limit:limit)?.id==id {
                try? FileManager.default.removeItem(at:file)
            }
        }
        let end=ProcessInfo.processInfo.systemUptime+timeout
        while ProcessInfo.processInfo.systemUptime<end {
            Thread.sleep(forTimeInterval:0.16)
            if let reply=read(Reply.self,response,limit:limit),reply.id==id {
                guard current()?.profile==profile else {return Self.failure("PROFILE")}
                if let error=reply.error {return Self.failure(error,native:reply.native==true)}
                guard let list=reply.models,list.count<=32000,list.allSatisfy({$0.valid}),
                      Set(list.map(\.key)).count==list.count,let saved=reply.saved,saved==(op != "list"),
                      let active=reply.activeKey,active.isEmpty || list.contains(where:{$0.key==active}),
                      let effort=reply.activeEffort,effort.isEmpty || Self.text(effort,limit:32)
                else {return Self.failure("CATALOGUE",native:reply.native==true)}
                if saved {
                    // The response and heartbeat are separate atomic files.
                    for _ in 0..<25 {
                        if let beat=current(),beat.profile==profile,beat.beat.selection != connection.beat.selection {break}
                        Thread.sleep(forTimeInterval:0.12)
                    }
                    guard let after=current(),after.profile==profile,
                          after.beat.selection != connection.beat.selection else {return Self.failure("PROFILE")}
                }
                return ["models":list.map(\.json),"activeKey":active,"activeEffort":effort,
                        "saved":saved,"partial":reply.partial==true,"native":reply.native==true,"error":""]
            }
            if let changed=current(),changed.profile != profile {return Self.failure("PROFILE")}
        }
        return Self.failure("EXPIRED")
    }
}
