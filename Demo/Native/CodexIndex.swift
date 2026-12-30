import Foundation
import SQLite3
import Darwin

/// A short-lived read of Codex's thread index. With a live writer, SQLite
/// must see committed WAL frames. A closed database can have no sidecars
/// and a normal read-only open may fail or try to recreate them.
struct CodexIndex {
    private let path:String
    private let initial:stat
    private let live:Bool

    init?(home:URL) {
        // SQLite NOFOLLOW needs the full /private/... path on macOS.
        guard let parent=realpath(home.path,nil) else {return nil}
        defer {free(parent)}
        path=String(cString:parent)+"/state_5.sqlite"
        var info=stat()
        guard lstat(path,&info)==0,info.st_mode & S_IFMT == S_IFREG,
              !FileManager.default.fileExists(atPath:path+"-journal") else {return nil}
        initial=info
        live=FileManager.default.fileExists(atPath:path+"-wal")
        if live && !FileManager.default.fileExists(atPath:path+"-shm") {return nil}
    }

    func open(_ db:inout OpaquePointer?) -> Bool {
        let uri=URL(fileURLWithPath:path).absoluteString+(live ? "?mode=ro" : "?mode=ro&immutable=1")
        return sqlite3_open_v2(uri,&db,SQLITE_OPEN_READONLY|SQLITE_OPEN_URI|SQLITE_OPEN_NOFOLLOW,nil)==SQLITE_OK
    }

    // Never publish a dormant snapshot if Codex reopened or replaced its
    // index during the query. The next poll will use the live connection.
    var consistent:Bool {
        var info=stat()
        guard lstat(path,&info)==0,info.st_dev==initial.st_dev,info.st_ino==initial.st_ino else {return false}
        if live {return true}
        return info.st_size==initial.st_size &&
            info.st_mtimespec.tv_sec==initial.st_mtimespec.tv_sec &&
            info.st_mtimespec.tv_nsec==initial.st_mtimespec.tv_nsec &&
            !FileManager.default.fileExists(atPath:path+"-wal") &&
            !FileManager.default.fileExists(atPath:path+"-journal")
    }
}
