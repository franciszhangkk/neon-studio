import Foundation
import Darwin

// Compiled only into the separately identified GUI acceptance bundle. The
// production gate, Sources, host validators and confirmation sheet are intact.
enum StudioAcceptance {
    private static let config:WorkRow = {
        guard Bundle.main.bundleIdentifier?.hasPrefix("local.neon.live-harness.")==true,
              let file=Bundle.main.url(forResource:"live-scope",withExtension:"json",subdirectory:"Discussion"),
              let bytes=try? Data(contentsOf:file),
              let value=try? JSONSerialization.jsonObject(with:bytes) as? WorkRow,
              let path=value["root"] as? String,path.hasPrefix("/private/tmp/"),path.hasSuffix("/NeonStudio"),
              let project=value["project"] as? String,let token=value["token"] as? String,
              let marker=try? Data(contentsOf:URL(fileURLWithPath:path).appendingPathComponent(".neon-live-harness.json")),marker==bytes,
              (try? String(contentsOfFile:project+"/.neon-live-project",encoding:.utf8))==token
        else {fatalError("Invalid isolated GUI acceptance scope")}
        for directory in [path,project] {
            guard let canonical=realpath(directory,nil) else {fatalError("Missing acceptance directory")}
            defer{free(canonical)}
            let attrs=try? FileManager.default.attributesOfItem(atPath:directory)
            guard String(cString:canonical)==directory,attrs?[.ownerAccountID] as? UInt32==getuid(),
                  attrs?[.posixPermissions] as? Int==0o700 else {fatalError("Unsafe acceptance directory")}
        }
        return value
    }()
    static var root:URL {URL(fileURLWithPath:config["root"] as! String)}
    static var project:String {config["project"] as! String}
    static func event(_ name:String,_ values:WorkRow=[:]) {
        var row=values;row["event"]=name;row["at"]=Date().timeIntervalSince1970;row["pid"]=getpid()
        guard let bytes=try? JSONSerialization.data(withJSONObject:row,options:.sortedKeys) else {return}
        let fd=open(root.appendingPathComponent("gui-events.jsonl").path,O_WRONLY|O_CREAT|O_APPEND|O_NOFOLLOW,0o600)
        guard fd>=0 else {return};defer{close(fd)}
        let line=bytes+Data([10]);_ = line.withUnsafeBytes{write(fd,$0.baseAddress,line.count)}
    }
    private static var previous=Data()
    static func observed(_ rows:[WorkRow],epoch:String) {
        let own=rows.filter{$0["studio"] as? String==StudioFloor.folderID(project)}.map { row in
            row.filter{["id","source","state","turn","parent","guest"].contains($0.key)}
        }
        let counts=Dictionary(grouping:rows,by:{$0["source"] as? String ?? "unknown"}).mapValues{$0.count}
        let value:WorkRow=["rows":own,"monitoredCounts":counts,"epoch":epoch]
        guard let encoded=try? JSONSerialization.data(withJSONObject:value,options:.sortedKeys),encoded != previous else {return}
        previous=encoded;event("observed",value)
    }
}
