import Foundation
import Darwin
import CoreFoundation

/// No launch daemon or helper owns this listener. Killing the GUI closes all
/// channels. A client has one epoch handshake and one bounded request.
final class StudioLocalSocket {
    private let lock=NSLock()
    private var listener:Int32 = -1,owner:Int32 = -1
    private var peers=Set<Int32>()
    private var path="",epoch=""
    private var socketIdentity:(device:dev_t,inode:ino_t)?
    private let queue=DispatchQueue(label:"studio.collaboration.accept",qos:.utility)
    private let workers=OperationQueue()
    var handler:((WorkRow)->WorkRow)?
    private(set) var error=""
    init(){workers.maxConcurrentOperationCount=4}
    func start(directory:URL,epoch:String) -> Bool {
        lock.lock();defer{lock.unlock()}
        guard listener<0 else {return false}
        let fm=FileManager.default
        do {
            try fm.createDirectory(at:directory,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
            var directoryInfo=stat()
            // Foundation rewrites /private/tmp as /tmp even though the latter
            // is the symlink. Use the filesystem's canonical path instead.
            guard let canonical=realpath(directory.path,nil) else {throw CocoaError(.fileReadNoPermission)}
            defer {free(canonical)}
            guard String(cString:canonical)==directory.path,
                  lstat(directory.path,&directoryInfo)==0,directoryInfo.st_mode & S_IFMT==S_IFDIR,
                  directoryInfo.st_uid==getuid(),directoryInfo.st_mode & 0o7777==0o700 else {throw CocoaError(.fileReadNoPermission)}
            let ownerPath=directory.appendingPathComponent("owner.lock").path
            owner=open(ownerPath,O_CREAT|O_RDWR|O_NOFOLLOW|O_NONBLOCK|O_CLOEXEC,0o600)
            var ownerInfo=stat(),ownerPathInfo=stat()
            guard owner>=0,fstat(owner,&ownerInfo)==0,
                  ownerInfo.st_mode & S_IFMT==S_IFREG,ownerInfo.st_uid==getuid(),ownerInfo.st_nlink==1,
                  ownerInfo.st_mode & 0o7777==0o600,ownerInfo.st_size==0,
                  flock(owner,LOCK_EX|LOCK_NB)==0,lstat(ownerPath,&ownerPathInfo)==0,
                  ownerPathInfo.st_dev==ownerInfo.st_dev,ownerPathInfo.st_ino==ownerInfo.st_ino else {throw CocoaError(.fileLocking)}
            path=directory.appendingPathComponent("runtime.sock").path
            var stale=stat()
            if lstat(path,&stale)==0 {
                guard stale.st_mode & S_IFMT==S_IFSOCK,stale.st_uid==getuid(),stale.st_nlink==1,
                      stale.st_mode & 0o7777==0o600,Darwin.unlink(path)==0 else {throw CocoaError(.fileReadNoPermission)}
            } else if errno != ENOENT {
                throw CocoaError(.fileReadNoPermission)
            }
            listener=socket(AF_UNIX,SOCK_STREAM,0)
            guard listener>=0,fcntl(listener,F_SETFD,FD_CLOEXEC)==0 else {throw CocoaError(.fileWriteUnknown)}
            guard bindListener(directory:directory,identity:directoryInfo) else {throw CocoaError(.fileWriteUnknown)}
            var bound=stat()
            guard lstat(path,&bound)==0,bound.st_mode & S_IFMT==S_IFSOCK,bound.st_uid==getuid(),bound.st_nlink==1 else {throw CocoaError(.fileReadNoPermission)}
            socketIdentity=(bound.st_dev,bound.st_ino)
            guard chmod(path,0o600)==0,listen(listener,8)==0 else {throw CocoaError(.fileWriteUnknown)}
            self.epoch=epoch
            self.error=""
            let fd=listener
            queue.async{[weak self] in self?.acceptLoop(fd,epoch:epoch)}
            return true
        } catch {
            self.error="本机协作入口不可用，监控继续运行。"
            if listener>=0 {Darwin.close(listener);listener = -1}
            removeOwnedSocket()
            if owner>=0 {Darwin.close(owner);owner = -1}
            return false
        }
    }
    private func bindListener(directory:URL,identity:stat) -> Bool {
        func bindAt(_ name:String) -> Bool {
            var address=sockaddr_un();address.sun_family=sa_family_t(AF_UNIX)
            guard name.utf8.count<MemoryLayout.size(ofValue:address.sun_path) else {return false}
            withUnsafeMutableBytes(of:&address.sun_path){$0.copyBytes(from:Array(name.utf8)+[0])}
            return withUnsafePointer(to:&address){ptr in ptr.withMemoryRebound(to:sockaddr.self,capacity:1){
                Darwin.bind(listener,$0,socklen_t(MemoryLayout<sockaddr_un>.size))==0
            }}
        }
        if path.utf8.count<MemoryLayout.size(ofValue:sockaddr_un().sun_path) {return bindAt(path)}
        // Darwin limits sun_path in bytes. A temporary private alias lets
        // bind create the socket in the verified home directory, including
        // on another volume, without changing the multithreaded GUI's cwd.
        var template=Array("/private/tmp/.neon-bind.XXXXXX".utf8CString)
        guard mkdtemp(&template) != nil else {return false}
        let temporary=String(cString:template)
        defer {rmdir(temporary)}
        var info=stat()
        guard lstat(temporary,&info)==0,info.st_mode & S_IFMT==S_IFDIR,
              info.st_uid==geteuid(),info.st_mode & 0o7777==0o700 else {return false}
        let alias=temporary+"/d"
        guard symlink(directory.path,alias)==0 else {return false}
        defer {unlink(alias)}
        guard fstatat(AT_FDCWD,alias,&info,0)==0,info.st_dev==identity.st_dev,
              info.st_ino==identity.st_ino else {return false}
        return bindAt(alias+"/runtime.sock")
    }
    private func acceptLoop(_ fd:Int32,epoch:String) {
        while true {
            let peer=accept(fd,nil,nil)
            if peer<0 {if errno==EINTR {continue};return}
            lock.lock()
            guard listener==fd,self.epoch==epoch else {lock.unlock();Darwin.close(peer);return}
            guard peers.count<8,fcntl(peer,F_SETFD,FD_CLOEXEC)==0 else {lock.unlock();Darwin.close(peer);continue}
            peers.insert(peer);lock.unlock()
            workers.addOperation{[weak self] in
                guard let self else {Darwin.close(peer);return}
                self.serve(peer,epoch:epoch)
            }
        }
    }
    private func serve(_ peer:Int32,epoch:String) {
        defer {
            lock.lock();peers.remove(peer);lock.unlock()
            Darwin.close(peer)
        }
        var uid:uid_t=0,gid:gid_t=0
        guard getpeereid(peer,&uid,&gid)==0,uid==getuid() else {return}
        var timeout=timeval(tv_sec:5,tv_usec:0),one:Int32=1
        guard setsockopt(peer,SOL_SOCKET,SO_NOSIGPIPE,&one,socklen_t(MemoryLayout<Int32>.size))==0,
              setsockopt(peer,SOL_SOCKET,SO_RCVTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))==0,
              setsockopt(peer,SOL_SOCKET,SO_SNDTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))==0 else {return}
        let deadline=ProcessInfo.processInfo.systemUptime+5
        guard send(["protocol":1,"epoch":epoch],peer) else {return}
        var data=Data(),byte:UInt8=0
        while data.count<32768 {
            let left=deadline-ProcessInfo.processInfo.systemUptime
            guard left>0 else {return}
            var remaining=timeval(tv_sec:Int(left),tv_usec:max(1,Int32((left-floor(left))*1_000_000)))
            guard setsockopt(peer,SOL_SOCKET,SO_RCVTIMEO,&remaining,socklen_t(MemoryLayout<timeval>.size))==0 else {return}
            guard recv(peer,&byte,1,0)==1 else {return}
            if byte==10 {break};data.append(byte)
        }
        guard ProcessInfo.processInfo.systemUptime<deadline,data.count<32768,
              let body=try? JSONSerialization.jsonObject(with:data) as? WorkRow,
              let version=body["protocol"] as? NSNumber,CFGetTypeID(version) != CFBooleanGetTypeID(),
              ["s","i","l","q","S","I","L","Q"].contains(String(cString:version.objCType)),version.int64Value==1,
              body["epoch"] as? String==epoch,
              let id=body["requestId"] as? String,UUID(uuidString:id) != nil else {return}
        lock.lock();let alive=listener>=0 && self.epoch==epoch;lock.unlock()
        guard alive else {return}
        var response=handler?(body) ?? ["ok":false,"error":"工作室协作尚未就绪。"]
        response["protocol"]=1;response["epoch"]=epoch;response["requestId"]=id
        _ = send(response,peer)
    }
    private func send(_ value:WorkRow,_ peer:Int32)->Bool {
        guard var data=try? JSONSerialization.data(withJSONObject:value),data.count<65536 else {return false}
        data.append(10)
        return data.withUnsafeBytes{raw in
            var pos=0
            while pos<raw.count {
                let n=Darwin.send(peer,raw.baseAddress!.advanced(by:pos),raw.count-pos,0)
                if n<=0 {return false};pos+=n
            };return true
        }
    }
    func stop() {
        lock.lock();defer{lock.unlock()}
        if listener>=0 {shutdown(listener,SHUT_RDWR);Darwin.close(listener);listener = -1}
        for peer in peers {shutdown(peer,SHUT_RDWR)}
        if owner>=0 {
            removeOwnedSocket()
            Darwin.close(owner);owner = -1
        }
    }
    private func removeOwnedSocket() {
        defer {socketIdentity=nil}
        guard let identity=socketIdentity,!path.isEmpty else {return}
        var info=stat()
        if lstat(path,&info)==0,info.st_mode & S_IFMT==S_IFSOCK,info.st_uid==getuid(),
           info.st_dev==identity.device,info.st_ino==identity.inode {_ = Darwin.unlink(path)}
    }
    deinit {stop()}
}
