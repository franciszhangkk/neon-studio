import Foundation
import SQLite3
import Darwin

/// Only read token_count envelopes for indexed user threads and their assistants.
/// Kept on the usage queue. Cursors contain counters, never rollout content.
final class CodexUsage {
    private enum Failure: Error { case index, file }
    private let home: URL
    private var cache: [String:Cursor] = [:]
    private var timeZone: TimeZone?
    private var lowerBound: Date?
    private let decoder=JSONDecoder()

    init(home: URL? = nil) {
        self.home=(home ?? FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent(".codex")).resolvingSymlinksInPath()
    }

    private struct Event: Decodable {
        let type, timestamp:String
        let payload:Payload
        struct Payload:Decodable {
            let type:String
            let thread_id:String?
            let info:Info?
            let rate_limits:Limits?
            // A changed quota schema must not invalidate known token counters.
            enum Key:CodingKey {case type,thread_id,info,rate_limits}
            init(from decoder:Decoder) throws {
                let c=try decoder.container(keyedBy:Key.self)
                type=try c.decode(String.self,forKey:.type)
                thread_id=try c.decodeIfPresent(String.self,forKey:.thread_id)
                info=try? c.decode(Info.self,forKey:.info)
                rate_limits=try? c.decode(Limits.self,forKey:.rate_limits)
            }
        }
        struct Info:Decodable {
            let total_token_usage,last_token_usage:Count?
        }
        struct Count:Decodable {
            let total_tokens:Int
            let reportsCache:Bool
            let cached:Int?
            enum Key:CodingKey {case total_tokens,input_tokens,cached_input_tokens}
            init(from decoder:Decoder) throws {
                let c=try decoder.container(keyedBy:Key.self)
                total_tokens=try c.decode(Int.self,forKey:.total_tokens)
                reportsCache=c.contains(.cached_input_tokens)
                let input=c.contains(.input_tokens) ? try? c.decode(Int.self,forKey:.input_tokens) : total_tokens
                if let input,input<=total_tokens,let n=try? c.decode(Int.self,forKey:.cached_input_tokens),n>=0,n<=input {
                    cached=n
                } else {cached=nil}
            }
            func cacheRead(previous:Count?,last:Count?,tokens:Int)->Int? {
                guard last?.total_tokens==tokens,let value=last?.cached else {return nil}
                guard reportsCache else {return value}
                guard let cached,cached>=value else {return nil}
                if let old=previous,old.total_tokens<total_tokens {
                    if old.reportsCache && old.cached != cached-value {return nil}
                } else if total_tokens==tokens && cached != value {return nil}
                return value
            }
        }
    }

    private struct Limits:Decodable {
        let limit_id:String?
        let primary,secondary:Window?
        let credits:Credits?
        struct Window:Decodable {
            let used_percent:Double
            let window_minutes:Int?
            let resets_at:Double?
        }
        struct Credits:Decodable {
            let balance:Amount?
            let unlimited:Bool?
        }
        struct Amount:Decodable {
            let value:String?
            init(from decoder:Decoder) throws {
                let c=try decoder.singleValueContainer()
                let raw=(try? c.decode(String.self)) ?? (try? c.decode(Decimal.self)).map { NSDecimalNumber(decimal:$0).stringValue }
                if let raw,raw.utf8.count<=32,raw.range(of:"^[0-9]+([.][0-9]+)?$",options:.regularExpression) != nil {
                    value=raw
                } else { value=nil }
            }
        }

        func add(to result:inout ProviderUsage,at time:Double,now:Date) {
            for (index,window) in [primary,secondary].enumerated() {
                guard let window, (0...100).contains(window.used_percent),
                      window.resets_at.map({$0 > now.timeIntervalSince1970}) ?? true else {continue}
                let title:String
                if let m=window.window_minutes,m>0 {
                    title=m%1440==0 ? "\(m/1440) 天额度" : m%60==0 ? "\(m/60) 小时额度" : "\(m) 分钟额度"
                } else { title=index==0 ? "主额度" : "附加额度" }
                let left=100-window.used_percent
                let value=String(format:"%.2f",locale:Locale(identifier:"en_US_POSIX"),left)
                    .replacingOccurrences(of:"\\.?0+$",with:"",options:.regularExpression)
                result.quotas.append(UsageQuota(title:title,value:"剩余 \(value)%",fraction:left/100,
                                                 asOf:time,resetsAt:window.resets_at))
            }
            if credits?.unlimited==true {
                result.quotas.append(UsageQuota(title:"Codex 点数",value:"不限量",asOf:time))
            } else if let amount=credits?.balance?.value {
                result.quotas.append(UsageQuota(title:"Codex 点数",value:"剩余 \(amount)",asOf:time))
            } else {
                result.balanceNote=result.quotas.isEmpty ? "等待 Codex 提供新的额度快照" : "本机仅提供额度比例，未提供点数余额"
            }
        }
    }

    // Cached input is already included in tokens. A missing component poisons
    // only that day's breakdown, across all contributing files and appends.
    struct Day {
        private(set) var tokens:Int?=0
        private(set) var cached:Int?=0
        mutating func add(_ count:Int?,_ read:Int?) {
            guard let n=count,n>=0,let previous=tokens,n<=9_007_199_254_740_991-previous else {
                tokens=nil;cached=nil;return
            }
            tokens=previous+n
            if let read,read>=0,read<=n,let old=cached {cached=old+read}
            else {cached=nil}
        }
    }

    private struct Cursor {
        let inode:UInt64
        var modified:timespec
        var size=0,offset=0
        var previous:Event.Count?
        var days=[String:Day]()
        var limit:(time:Double,value:Limits)?
        var incomplete=false
    }

    // Do not hold a transaction on Codex's live database while reading rollouts.
    private func sources(since:Date) throws -> [(id:String,path:String,created:Double)] {
        // Foundation also normalizes /private/var to /var. SQLite's
        // NOFOLLOW requires a canonical parent directory.
        guard let parent=realpath(home.path,nil) else {throw Failure.index}
        defer {free(parent)}
        let file=URL(fileURLWithPath:String(cString:parent)).appendingPathComponent("state_5.sqlite")
        let fm=FileManager.default
        let journal=fm.fileExists(atPath:file.path+"-wal") || fm.fileExists(atPath:file.path+"-journal")
        guard !journal || fm.fileExists(atPath:file.path+"-shm") else {throw Failure.index}
        let uri=file.absoluteString+(journal ? "?mode=ro" : "?mode=ro&immutable=1")
        var db:OpaquePointer?,stmt:OpaquePointer?
        defer {sqlite3_finalize(stmt);sqlite3_close(db)}
        guard sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil)==SQLITE_OK
            else {throw Failure.index}
        sqlite3_busy_timeout(db,150)
        let sql="""
            SELECT id,rollout_path,created_at FROM threads
            WHERE updated_at>=? AND thread_source IN ('user','subagent')
            ORDER BY updated_at DESC,id
            """
        guard sqlite3_prepare_v2(db,sql,-1,&stmt,nil)==SQLITE_OK,
              sqlite3_bind_double(stmt,1,since.timeIntervalSince1970)==SQLITE_OK else {throw Failure.index}
        var rows=[(String,String,Double)]()
        while true {
            switch sqlite3_step(stmt) {
            case SQLITE_ROW:
                guard let raw=sqlite3_column_text(stmt,0),let path=sqlite3_column_text(stmt,1) else {continue}
                let id=String(cString:raw)
                if UUID(uuidString:id) != nil {rows.append((id,String(cString:path),sqlite3_column_double(stmt,2)))}
            case SQLITE_DONE: return rows
            default: throw Failure.index
            }
        }
    }

    func snapshot(since:Date,now:Date,calendar:Calendar) throws -> ProviderUsage {
        let files=try sources(since:since)
        if timeZone != calendar.timeZone || since < (lowerBound ?? since) {cache.removeAll()}
        timeZone=calendar.timeZone;lowerBound=since
        let start=UsageDay.key(since,calendar:calendar),end=UsageDay.key(now,calendar:calendar)
        var result=ProviderUsage(),next=[String:Cursor](),seen=Set<UInt64>(),incomplete=false
        var totals=[String:Day]()
        var latest:(time:Double,value:Limits)?
        for file in files {
            do {
                let url=URL(fileURLWithPath:file.path).standardizedFileURL
                guard url.pathExtension=="jsonl",url.resolvingSymlinksInPath().path==url.path,
                    ["sessions","archived_sessions"].contains(where:{url.path.hasPrefix(home.appendingPathComponent($0).path+"/")})
                    else {throw Failure.file}
                let fd=open(url.path,O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
                guard fd>=0 else {throw Failure.file}
                defer {close(fd)}
                var st=stat()
                guard fstat(fd,&st)==0,st.st_mode & S_IFMT==S_IFREG,st.st_size>=0 else {throw Failure.file}
                guard seen.insert(st.st_ino).inserted else {continue}
                let size=Int(st.st_size),stamp=st.st_mtimespec
                var c=Cursor(inode:st.st_ino,modified:stamp)
                if let old=cache[file.id],old.inode==st.st_ino,
                   size>old.size || (size==old.size && stamp.tv_sec==old.modified.tv_sec && stamp.tv_nsec==old.modified.tv_nsec) {
                    c=old
                }
                if size>c.size {
                    try scan(fd,size:size,cursor:&c) { line,cursor in
                        self.record(line,id:file.id,created:file.created,since:since,now:now,calendar:calendar,cursor:&cursor)
                    }
                }
                c.size=size;c.modified=stamp
                c.days=c.days.filter{$0.key>=start}
                for (day,n) in c.days where day<=end {
                    totals[day,default:Day()].add(n.tokens,n.cached)
                    if let tokens=n.tokens {result.threads[file.id,default:[:]][day]=tokens}
                }
                if let limit=c.limit,limit.time>=since.timeIntervalSince1970,limit.time>(latest?.time ?? 0) {
                    latest=limit
                }
                if c.incomplete {incomplete=true}
                next[file.id]=c
            } catch {incomplete=true}
        }
        cache=next
        result.days=totals.compactMapValues(\.tokens)
        result.cached=totals.compactMapValues(\.cached)
        if totals.count != result.days.count {incomplete=true}
        result.tokenNote="本机主对话和助手，含缓存读取" + (incomplete ? "。部分记录不可用，仅统计已读取的用量" : "")
        if let latest {
            latest.value.add(to:&result,at:latest.time,now:now)
        } else {result.balanceNote="近 7 天没有可用的 Codex 额度快照"}
        return result
    }

    private func record(_ line:Data,id:String,created:Double,since:Date,now:Date,calendar:Calendar,cursor c:inout Cursor) {
        guard let e=try? decoder.decode(Event.self,from:line),e.type=="event_msg",e.payload.type=="token_count",
              e.payload.thread_id==nil || e.payload.thread_id==id,
              let date=(try? Date(e.timestamp,strategy:.iso8601.time(includingFractionalSeconds:true))) ??
                       (try? Date(e.timestamp,strategy:.iso8601)),
              date.timeIntervalSince1970>=created-1,date<=now.addingTimeInterval(60) else {return}
        let p=e.payload
        if let limits=p.rate_limits,limits.limit_id==nil || limits.limit_id=="codex",
           date.timeIntervalSince1970>=(c.limit?.time ?? 0) {
            c.limit=(date.timeIntervalSince1970,limits)
        }
        guard let usage=p.info?.total_token_usage,usage.total_tokens>=0 else {return}
        let total=usage.total_tokens
        let old=c.previous
        guard total != old?.total_tokens else {return}
        c.previous=usage
        guard date>=since else {return}
        // Repeated quota snapshots keep the exact cumulative count. A resumed
        // or forked thread can also inherit a nonzero baseline on its first row.
        let last=p.info?.last_token_usage?.total_tokens
        let tokens:Int
        if let baseline=old?.total_tokens,total>baseline {
            tokens=min(total-baseline,last ?? total-baseline)
            if tokens != total-baseline {c.incomplete=true}
        } else if let last,last<=total {
            tokens=last
        } else if total==0 {tokens=0}
        else {c.incomplete=true;return}
        guard (0...1_000_000_000).contains(tokens) else {c.incomplete=true;return}
        let read=usage.cacheRead(previous:old,last:p.info?.last_token_usage,tokens:tokens)
        c.days[UsageDay.key(date,calendar:calendar),default:Day()].add(tokens,read)
    }

    // Large tool output and images share the JSONL. Skip them in bounded chunks,
    // decoding just the small token_count records. Retry an unterminated tail on append.
    private func scan(_ fd:Int32,size:Int,cursor c:inout Cursor,
                      inspect:(Data,inout Cursor)->Void) throws {
        let limit=64*1024,chunk=512*1024
        let marker:StaticString="\"token_count\""
        var pos=c.offset,tail=Data(),long=false
        let buffer=UnsafeMutableRawPointer.allocate(byteCount:chunk,alignment:16)
        defer {buffer.deallocate()}
        while pos<size {
            let n=pread(fd,buffer,min(size-pos,chunk),off_t(pos))
            if n<0 && errno==EINTR {continue}
            guard n>0 else {throw Failure.file}
            var index=0
            while index<n {
                let begin=buffer+index
                let stop=memchr(begin,10,n-index)
                let count=(stop ?? buffer+n)-begin
                if !long && count+tail.count<=limit {
                    if stop==nil || !tail.isEmpty {
                        tail.append(begin.assumingMemoryBound(to:UInt8.self),count:count)
                        if stop != nil,tail.prefix(512).range(of:Data("\"token_count\"".utf8)) != nil {
                            inspect(tail,&c)
                        }
                    } else if memmem(begin,min(count,512),marker.utf8Start,marker.utf8CodeUnitCount) != nil {
                        inspect(Data(bytes:begin,count:count),&c)
                    }
                } else {long=true}
                index+=count+1
                if stop != nil {
                    c.offset=pos+index
                    if !tail.isEmpty {tail.removeAll(keepingCapacity:true)}
                    long=false
                }
            }
            pos+=n
        }
    }
}
