import Foundation
import Darwin

/// Owns Cindy's official script descriptors in the App process. The helper
/// transfers descriptors only; it never receives a model question. No reconnect,
/// partial-write continuation, persisted prompt, or automatic retry exists here.
final class StudioCindyChannel {
    enum Failure:Error {case unavailable, identity, protocolMismatch, consumed, unknown, timeout, closed, io(Int32)}
    struct Binding:Equatable {
        let target:String,schedule:String,run:String,helperPID:Int32
    }
    private let lock=NSLock(),rpc=NSLock()
    private var listener:Int32 = -1,peer:Int32 = -1,reader:Int32 = -1,writer:Int32 = -1
    private var socketIdentity:(dev_t,ino_t)?
    private var stopped=false,verified=false,consumed=false
    private let path:String,nonce:String
    private(set) var binding:Binding?
    private var dispatchID:String?

    init(directory:URL,nonce:String) throws {
        path=directory.appendingPathComponent("admission.sock").path
        self.nonce=nonce
        var info=stat()
        guard nonce.range(of:#"^[a-f0-9]{32}\z"#,options:.regularExpression) != nil,
              path.utf8.count<104,let canonical=realpath(directory.path,nil) else {throw Failure.identity}
        defer {free(canonical)}
        guard String(cString:canonical)==directory.path,
              lstat(directory.path,&info)==0,info.st_mode & S_IFMT==S_IFDIR,
              info.st_uid==getuid(),info.st_mode & 0o7777==0o700,
              lstat(path,&info) != 0,errno==ENOENT else {throw Failure.identity}
        listener=socket(AF_UNIX,SOCK_STREAM,0)
        do {
            guard listener>=0,fcntl(listener,F_SETFD,FD_CLOEXEC)==0,
                  fcntl(listener,F_SETFL,O_NONBLOCK)==0 else {throw Failure.unavailable}
            var address=sockaddr_un();address.sun_family=sa_family_t(AF_UNIX)
            withUnsafeMutableBytes(of:&address.sun_path){$0.copyBytes(from:Array(path.utf8)+[0])}
            let rc=withUnsafePointer(to:&address){p in p.withMemoryRebound(to:sockaddr.self,capacity:1){
                Darwin.bind(listener,$0,socklen_t(MemoryLayout<sockaddr_un>.size))
            }}
            guard rc==0,lstat(path,&info)==0,info.st_mode & S_IFMT==S_IFSOCK,
                  info.st_uid==getuid() else {throw Failure.unavailable}
            socketIdentity=(info.st_dev,info.st_ino)
            guard chmod(path,0o600)==0,listen(listener,1)==0 else {throw Failure.unavailable}
        } catch {close();throw error}
    }

    /// Must match the plugin-owned blank Ask task and its manual schedule. A
    /// fresh nonce and socket are required for each attempt and App instance.
    func receive(target:String,schedule:String,timeout:Double=15) throws -> Binding {
        rpc.lock();defer{rpc.unlock()}
        guard Self.identifier(target),Self.identifier(schedule) else {throw Failure.identity}
        let deadline=ProcessInfo.processInfo.systemUptime+max(0,min(timeout,120))
        while true {
            lock.lock()
            guard !stopped,listener>=0,peer<0 else {lock.unlock();throw Failure.unavailable}
            let accepted=Darwin.accept(listener,nil,nil),code=errno
            if accepted>=0 {
                peer=accepted
                var uid:uid_t=0,gid:gid_t=0
                let valid=getpeereid(peer,&uid,&gid)==0 && uid==getuid() &&
                    fcntl(peer,F_SETFD,FD_CLOEXEC)==0 && fcntl(peer,F_SETFL,O_NONBLOCK)==0
                Darwin.close(listener);listener = -1
                lock.unlock()
                guard valid else {close();throw Failure.identity}
                break
            }
            lock.unlock()
            guard code==EAGAIN || code==EINTR else {close();throw Failure.unavailable}
            try pause(until:deadline)
        }
        do {
            var bytes=[UInt8](repeating:0,count:65536)
            // Darwin CMSG alignment is 4 bytes; reserve more than two FDs so
            // malformed/excess transfers can be closed instead of leaking.
            var control=[UInt32](repeating:0,count:32),count=0,flags:Int32=0
            var descriptors=[Int32]()
            defer {for fd in descriptors {Darwin.close(fd)}}
            while true {
                lock.lock()
                guard !stopped,peer>=0 else {lock.unlock();throw Failure.unavailable}
                var used=0
                count=bytes.withUnsafeMutableBytes { data in
                    control.withUnsafeMutableBytes { ancillary in
                        var vector=iovec(iov_base:data.baseAddress,iov_len:data.count)
                        return withUnsafeMutablePointer(to:&vector) { v in
                            var message=msghdr(msg_name:nil,msg_namelen:0,msg_iov:v,msg_iovlen:1,
                                msg_control:ancillary.baseAddress,msg_controllen:socklen_t(ancillary.count),msg_flags:0)
                            let result=recvmsg(peer,&message,0)
                            used=Int(message.msg_controllen);flags=message.msg_flags
                            return result
                        }
                    }
                }
                let code=errno
                if count>0 {
                    control.withUnsafeBytes { raw in
                        var offset=0
                        while offset+MemoryLayout<cmsghdr>.size<=used {
                            let header=raw.load(fromByteOffset:offset,as:cmsghdr.self)
                            let length=Int(header.cmsg_len),start=offset+Self.align(MemoryLayout<cmsghdr>.size)
                            guard length>=MemoryLayout<cmsghdr>.size,offset+length<=used else {break}
                            if header.cmsg_level==SOL_SOCKET && header.cmsg_type==SCM_RIGHTS {
                                var index=start
                                while index+MemoryLayout<Int32>.size<=offset+length {
                                    let fd=raw.load(fromByteOffset:index,as:Int32.self)
                                    descriptors.append(fd)
                                    // Also tested against Foundation Process with a
                                    // deliberately unmarked FD window on macOS.
                                    _ = fcntl(fd,F_SETFD,FD_CLOEXEC)
                                    index+=MemoryLayout<Int32>.size
                                }
                            }
                            offset+=Self.align(length)
                        }
                    }
                }
                lock.unlock()
                if count>0 {break}
                guard count<0,(code==EAGAIN || code==EINTR) else {throw Failure.protocolMismatch}
                try pause(until:deadline)
            }
            guard flags & (MSG_CTRUNC|MSG_TRUNC)==0,descriptors.count==2 else {throw Failure.protocolMismatch}
            var packet=Data(bytes.prefix(count))
            while !packet.contains(10) && packet.count<65536 {
                packet.append(try readByte(control:true,until:deadline))
            }
            guard let end=packet.firstIndex(of:10),end<65535,
                  let value=try JSONSerialization.jsonObject(with:packet.prefix(upTo:end)) as? [String:Any],
                  Set(value.keys)==Set(["nonce","pid","targetSessionId","scheduleId","runId"]),
                  value["nonce"] as? String==nonce,value["targetSessionId"] as? String==target,
                  value["scheduleId"] as? String==schedule,
                  let run=value["runId"] as? String,Self.identifier(run),
                  let pid=value["pid"] as? Int,pid>1,pid<=Int(Int32.max) else {throw Failure.identity}
            var released=Data(packet.suffix(from:packet.index(after:end)))
            while released.count<9 {released.append(try readByte(control:true,until:deadline))}
            guard released==Data("released\n".utf8) else {throw Failure.protocolMismatch}
            for fd in descriptors {
                var fdInfo=stat()
                guard fstat(fd,&fdInfo)==0,[S_IFIFO,S_IFSOCK].contains(fdInfo.st_mode & S_IFMT),
                      fcntl(fd,F_GETFD)&FD_CLOEXEC != 0,
                      fcntl(fd,F_SETFL,fcntl(fd,F_GETFL)|O_NONBLOCK)==0 else {throw Failure.identity}
            }
            guard descriptors[0] != descriptors[1],fcntl(descriptors[1],F_SETNOSIGPIPE,1)==0 else {throw Failure.identity}
            let result=Binding(target:target,schedule:schedule,run:run,helperPID:Int32(pid))
            lock.lock()
            guard !stopped else {lock.unlock();throw Failure.unavailable}
            reader=descriptors.removeFirst();writer=descriptors.removeFirst();binding=result
            lock.unlock()
            return result
        } catch {close();throw error}
    }

    func verifyCapabilities(timeout:Double=5) throws {
        rpc.lock();defer{rpc.unlock()}
        lock.lock();verified=false;lock.unlock()
        let id=UUID().uuidString.lowercased()
        try write(["type":"call","id":id,"method":"host.capabilities","params":[:]])
        let row=try result(id,timeout:timeout)
        guard row["ok"] as? Bool==true,let value=row["result"] as? [String:Any],
              value["protocol"] as? String=="cindy-script/1",
              (value["granted"] as? [String])?.contains("sessions.dispatch")==true,
              let methods=value["methods"] as? [[String:Any]],
              methods.contains(where:{$0["method"] as? String=="sessions.dispatch" && $0["available"] as? Bool==true})
        else {throw Failure.unavailable}
        lock.lock();defer{lock.unlock()}
        guard !stopped else {throw Failure.unavailable}
        verified=true
    }

    /// Call only inside the App's final gate. One nonblocking write, consumed
    /// before attempting it. An exception is UNKNOWN, never permission to retry.
    func submit(prompt:String,id:String) throws {
        rpc.lock();defer{rpc.unlock()}
        lock.lock()
        guard !stopped,verified,let binding,!consumed else {lock.unlock();throw Failure.consumed}
        consumed=true;dispatchID=id
        lock.unlock()
        guard Self.identifier(id),!prompt.isEmpty,prompt.utf8.count<=60000,!prompt.contains("\0") else {throw Failure.protocolMismatch}
        try write(["type":"call","id":id,"method":"sessions.dispatch","params":[
            "message":prompt,"target_session_id":binding.target,"idempotency_key":id]])
    }

    /// SENT requires the official ACK, not the preparation file or a local write.
    func accepted(timeout:Double=10) throws -> String {
        rpc.lock();defer{rpc.unlock()}
        lock.lock();let id=dispatchID,target=binding?.target;lock.unlock()
        guard let id,let target else {throw Failure.unavailable}
        let row=try result(id,timeout:timeout)
        guard row["ok"] as? Bool==true,let value=row["result"] as? [String:Any],
              value["target_session_id"] as? String==target,
              let delivery=value["delivery_id"] as? String,!delivery.isEmpty,delivery.utf8.count<=512 else {throw Failure.unknown}
        return delivery
    }

    func complete() {
        rpc.lock();defer{rpc.unlock()}
        try? write(["type":"complete","resultText":"Neon channel finished"])
        close()
    }
    func close() {
        lock.lock();defer{lock.unlock()}
        stopped=true;verified=false
        for fd in [listener,peer,reader,writer] where fd>=0 {Darwin.close(fd)}
        listener = -1;peer = -1;reader = -1;writer = -1
        if let identity=socketIdentity {
            var info=stat()
            if lstat(path,&info)==0,info.st_dev==identity.0,info.st_ino==identity.1,
               info.st_mode & S_IFMT==S_IFSOCK,info.st_uid==getuid() {_ = unlink(path)}
            socketIdentity=nil
        }
    }
    private static func identifier(_ text:String)->Bool {
        text.range(of:#"^[A-Za-z0-9_-]{1,128}\z"#,options:.regularExpression) != nil
    }
    private static func align(_ size:Int)->Int {(size+3) & ~3}
    private func pause(until deadline:Double) throws {
        guard ProcessInfo.processInfo.systemUptime<deadline else {throw Failure.timeout}
        Thread.sleep(forTimeInterval:0.002)
    }
    private func readByte(control:Bool=false,until deadline:Double) throws -> UInt8 {
        while true {
            lock.lock()
            let fd=control ? peer:reader
            guard !stopped,fd>=0 else {lock.unlock();throw Failure.unavailable}
            var byte:UInt8=0
            let count=Darwin.read(fd,&byte,1),code=errno
            lock.unlock()
            if count==1 {return byte}
            if count==0 {throw Failure.closed}
            guard code==EAGAIN || code==EINTR else {throw Failure.io(code)}
            try pause(until:deadline)
        }
    }
    private func result(_ id:String,timeout:Double) throws -> [String:Any] {
        let deadline=ProcessInfo.processInfo.systemUptime+max(0,min(timeout,30))
        var data=Data()
        while data.count<65536 {
            let byte=try readByte(until:deadline)
            if byte==10 {
                guard let row=try JSONSerialization.jsonObject(with:data) as? [String:Any],
                      row["protocol"] as? String=="cindy-script/1",row["type"] as? String=="call_result",
                      row["id"] as? String==id else {throw Failure.protocolMismatch}
                return row
            }
            data.append(byte)
        }
        throw Failure.protocolMismatch
    }
    private func write(_ frame:[String:Any]) throws {
        var frame=frame;frame["protocol"]="cindy-script/1"
        var data=try JSONSerialization.data(withJSONObject:frame,options:[.sortedKeys]);data.append(10)
        guard data.count<=65536 else {throw Failure.protocolMismatch}
        lock.lock();defer{lock.unlock()}
        guard !stopped,writer>=0,peer>=0 else {throw Failure.unavailable}
        var byte:UInt8=0
        let state=recv(peer,&byte,1,MSG_PEEK|MSG_DONTWAIT)
        guard state<0,errno==EAGAIN else {throw Failure.unavailable}
        let count=data.withUnsafeBytes{Darwin.write(writer,$0.baseAddress,$0.count)}
        guard count==data.count else {throw Failure.unknown}
    }
    deinit {close()}
}
