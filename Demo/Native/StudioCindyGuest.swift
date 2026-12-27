import Foundation
import Darwin
import CryptoKit

/// A preparation-only bridge; executable model content goes directly through
/// StudioCindyChannel from the final App gate. Existing v1.7 plugins advertise
/// no native heartbeat and remain unavailable for automatic invitations.
final class StudioCindyGuest {
    fileprivate struct Connection:Equatable {let folder:URL,database:URL,instance:String}
    private let directory:URL,pluginID:String,lock=NSRecursiveLock()
    private var active=false,occupied=false,channels=[String:StudioCindyChannel]()
    /// Fixed stage/error labels only; never includes paths, questions or host errors.
    var diagnostic:((String,String)->Void)?
    init(directory:URL=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Cindy"),
         pluginID:String="studio-discussion") {
        self.directory=directory;self.pluginID=pluginID
    }
    func start() {lock.lock();active=true;lock.unlock()}
    func stop() {
        lock.lock();active=false;let all=Array(channels.values);lock.unlock()
        for channel in all {channel.close()}
    }
    var capable:Bool {lock.lock();defer{lock.unlock()};return active && current() != nil}
    private func current()->Connection? {
        guard pluginID.range(of:#"^[a-z0-9-]{1,64}\z"#,options:.regularExpression) != nil else {return nil}
        let fm=FileManager.default,owners=directory.appendingPathComponent("owners")
        let names=(try? fm.contentsOfDirectory(atPath:owners.path)) ?? []
        let databases=((try? fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil)) ?? []).filter {
            $0.lastPathComponent.hasPrefix("cindy-") && $0.pathExtension=="db"
        }
        let now=Date().timeIntervalSince1970
        let matches=names.compactMap { name -> Connection? in
            guard name.range(of:#"^[a-f0-9]{20}\z"#,options:.regularExpression) != nil else {return nil}
            let folder=owners.appendingPathComponent(name+"/ghost-fs/_ns__local__"+pluginID)
            guard let heart=Self.read(folder.appendingPathComponent("native-heartbeat.json")),
                  heart["version"] as? Int==1,heart["ready"] as? Bool==true,
                  let at=heart["at"] as? Double,(-3.0..<8.0).contains(now-at),
                  let instance=heart["instance"] as? String,Self.id(instance) else {return nil}
            let found=databases.filter { file in
                let owner=String(file.deletingPathExtension().lastPathComponent.dropFirst(6))
                return SHA256.hash(data:Data(owner.utf8)).prefix(10).map{String(format:"%02x",$0)}.joined()==name
            }
            guard found.count==1 else {return nil}
            return Connection(folder:folder,database:found[0],instance:instance)
        }
        return matches.count==1 ? matches.first:nil
    }
    private func isCurrent(_ connection:Connection)->Bool {
        lock.lock();defer{lock.unlock()};return active && current()==connection
    }
    func prepare(epoch:String) throws -> Prepared {
        lock.lock()
        guard active,!occupied,let connection=current() else {lock.unlock();throw StudioCindyChannel.Failure.unavailable}
        occupied=true;lock.unlock()
        let id=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()
        let nonce=UUID().uuidString.replacingOccurrences(of:"-",with:"").lowercased()
        let folder=URL(fileURLWithPath:"/private/tmp/neon-cindy-"+nonce)
        var keep=false,channel:StudioCindyChannel?,stage="directory"
        defer {if !keep {diagnostic?(stage,"PREPARATION_FAILED");channel?.close();cleanup(id,folder:folder,connection:connection)}}
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        channel=try StudioCindyChannel(directory:folder,nonce:nonce)
        guard let channel else {throw StudioCindyChannel.Failure.unavailable}
        lock.lock()
        guard active else {lock.unlock();throw StudioCindyChannel.Failure.unavailable}
        channels[id]=channel;lock.unlock()
        let file=connection.folder.appendingPathComponent("native-prepare.json")
        if let other=Self.read(file),(other["expires"] as? Double ?? 0)>Date().timeIntervalSince1970 {
            throw StudioCindyChannel.Failure.unavailable
        }
        guard isCurrent(connection) else {throw StudioCindyChannel.Failure.unavailable}
        stage="request"
        try Self.write(["version":1,"id":id,"instance":epoch,"pluginInstance":connection.instance,
                        "expires":Date().timeIntervalSince1970+25,"socket":folder.appendingPathComponent("admission.sock").path,
                        "nonce":nonce],to:file)
        stage="response"
        let deadline=ProcessInfo.processInfo.systemUptime+25
        while ProcessInfo.processInfo.systemUptime<deadline {
            guard isCurrent(connection) else {throw StudioCindyChannel.Failure.unavailable}
            if let response=Self.read(connection.folder.appendingPathComponent("native-prepared.json")),response["id"] as? String==id {
                guard response["version"] as? Int==1,response["pluginInstance"] as? String==connection.instance,
                      response["state"] as? String=="prepared",response["permission"] as? String=="ask",
                      let task=response["task"] as? String,let schedule=response["schedule"] as? String else {
                    throw StudioCindyChannel.Failure.unavailable
                }
                stage="descriptors"
                do {_ = try channel.receive(target:task,schedule:schedule,timeout:max(0,deadline-ProcessInfo.processInfo.systemUptime))}
                catch let error as StudioCindyChannel.Failure {diagnostic?(stage,String(describing:error));throw error}
                diagnostic?(stage,"RECEIVED")
                stage="capabilities"
                do {try channel.verifyCapabilities(timeout:5)}
                catch let error as StudioCindyChannel.Failure {diagnostic?(stage,String(describing:error));throw error}
                stage="connection"
                guard isCurrent(connection) else {throw StudioCindyChannel.Failure.unavailable}
                keep=true
                return Prepared(owner:self,connection:connection,id:id,folder:folder,task:task,schedule:schedule,channel:channel)
            }
            Thread.sleep(forTimeInterval:0.05)
        }
        throw StudioCindyChannel.Failure.timeout
    }
    final class Prepared {
        private let owner:StudioCindyGuest,connection:Connection,id:String,folder:URL,task:String,schedule:String
        private let channel:StudioCindyChannel
        private var delivery:String?,submitted=false
        fileprivate init(owner:StudioCindyGuest,connection:Connection,id:String,folder:URL,task:String,schedule:String,channel:StudioCindyChannel) {
            self.owner=owner;self.connection=connection;self.id=id;self.folder=folder;self.task=task;self.schedule=schedule;self.channel=channel
        }
        /// Exactly one final write. The caller holds the production admission
        /// gate and has durably recorded SUBMITTING before entering this method.
        func submit(prompt:String,request:String) throws {
            guard !submitted,owner.isCurrent(connection) else {throw StudioCindyChannel.Failure.consumed}
            submitted=true
            let encoded=try JSONSerialization.data(withJSONObject:[schedule,task,request],options:[.fragmentsAllowed,.withoutEscapingSlashes])
            let expected="schedule-delivery:"+SHA256.hash(data:encoded).map{String(format:"%02x",$0)}.joined()
            guard case .waiting=StudioCindyResult.read(database:connection.database,task:task,delivery:expected,schedule:schedule,requireEmpty:true)
            else {throw StudioCindyChannel.Failure.identity}
            delivery=expected
            try channel.submit(prompt:prompt,id:request)
        }
        func acknowledge(timeout:Double) throws {
            guard submitted,let delivery,try channel.accepted(timeout:timeout)==delivery else {throw StudioCindyChannel.Failure.unknown}
        }
        func finish(timeout:Double) throws -> StudioGuest.Answer {
            guard let delivery else {throw StudioCindyChannel.Failure.unavailable}
            let deadline=ProcessInfo.processInfo.systemUptime+max(0,timeout)
            while ProcessInfo.processInfo.systemUptime<deadline {
                guard owner.isCurrent(connection) else {throw StudioCindyChannel.Failure.unavailable}
                switch StudioCindyResult.read(database:connection.database,task:task,delivery:delivery,schedule:schedule) {
                case .complete(let text):return StudioGuest.Answer(text:text,model:nil)
                case .invalid:throw StudioCindyChannel.Failure.unknown
                case .waiting:Thread.sleep(forTimeInterval:0.1)
                }
            }
            throw StudioCindyChannel.Failure.timeout
        }
        deinit {channel.complete();owner.cleanup(id,folder:folder,connection:connection)}
    }
    private func cleanup(_ id:String,folder:URL,connection:Connection) {
        for name in ["native-prepare.json","native-prepared.json"] {
            let file=connection.folder.appendingPathComponent(name)
            if Self.read(file)?["id"] as? String==id {_ = unlink(file.path)}
        }
        _ = rmdir(folder.path)
        lock.lock();channels.removeValue(forKey:id);occupied=false;lock.unlock()
    }
    private static func id(_ text:String)->Bool {text.range(of:#"^[a-f0-9]{32}\z"#,options:.regularExpression) != nil}
    private static func read(_ file:URL)->[String:Any]? {
        guard let canonical=realpath(file.path,nil) else {return nil};defer{free(canonical)}
        var info=stat()
        guard String(cString:canonical)==file.path,lstat(file.path,&info)==0,
              info.st_mode & S_IFMT==S_IFREG,info.st_uid==getuid(),info.st_nlink==1,info.st_size<=16384,
              let data=try? Data(contentsOf:file),data.count<=16384 else {return nil}
        return try? JSONSerialization.jsonObject(with:data) as? [String:Any]
    }
    private static func write(_ value:[String:Any],to file:URL) throws {
        var info=stat()
        guard let canonical=realpath(file.deletingLastPathComponent().path,nil) else {throw StudioCindyChannel.Failure.identity}
        defer {free(canonical)}
        guard String(cString:canonical)==file.deletingLastPathComponent().path else {throw StudioCindyChannel.Failure.identity}
        if lstat(file.path,&info)==0 {
            guard info.st_mode & S_IFMT==S_IFREG,info.st_uid==getuid(),info.st_nlink==1 else {throw StudioCindyChannel.Failure.identity}
        } else if errno != ENOENT {throw StudioCindyChannel.Failure.identity}
        try JSONSerialization.data(withJSONObject:value).write(to:file,options:.atomic)
        guard chmod(file.path,0o600)==0 else {throw StudioCindyChannel.Failure.identity}
    }
}
