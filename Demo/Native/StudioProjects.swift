import Foundation
import CoreFoundation
import CryptoKit

/// Native projection of manual-action permissions. Monitoring never calls this.
/// Workers revalidate the project and the current target at actual submission.
enum StudioProjects {
    #if STUDIO_E2E
    static let directory=StudioAcceptance.root.appendingPathComponent("Projects")
    #else
    static let directory=FileManager.default.homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/NeonStudio/Projects")
    #endif

    /// Resolve only a strictly validated local record, including revoked ones.
    /// This path is used by native settings and is never included in Web state.
    static func projectPath(studio:String) -> String? {
        manualProjects(legacy:[],includePaths:true).first {
            $0["studio"] as? String==studio
        }?["project"] as? String
    }

    static func manualProjects(legacy:[WorkRow],directory:URL=directory,includePaths:Bool=false) -> [WorkRow] {
        let fm=FileManager.default
        guard directory.resolvingSymlinksInPath().path==directory.path else {return []}
        let attributes:[FileAttributeKey:Any]
        do {attributes=try fm.attributesOfItem(atPath:directory.path)} catch {
            let code=(error as NSError).code
            return [NSFileNoSuchFileError,NSFileReadNoSuchFileError].contains(code) ? legacy:[]
        }
        guard attributes[.type] as? FileAttributeType == .typeDirectory,
              attributes[.ownerAccountID] as? UInt32 == getuid(),
              attributes[.posixPermissions] as? Int == 0o700,
              let files=try? fm.contentsOfDirectory(at:directory,includingPropertiesForKeys:nil) else {return []}
        var result=legacy
        for entry in files.sorted(by:{$0.lastPathComponent<$1.lastPathComponent}) {
            // Foundation's enumeration can expand /var to /private/var even
            // when the requested parent uses the verified system alias.
            // Rebuild under that parent; resolving the child itself first
            // would accidentally accept a symbolic-link permission file.
            let file=directory.appendingPathComponent(entry.lastPathComponent)
            let key=file.deletingPathExtension().lastPathComponent
            guard file.pathExtension=="json",key.range(of:#"^[a-f0-9]{64}\z"#,options:.regularExpression) != nil else {continue}
            // An unreadable, revoked or incompatible new record shadows the
            // old permission. Corruption must never restore the legacy grant.
            result.removeAll { $0["id"] as? String==key || $0["studio"] as? String==String(key.prefix(24)) }
            guard file.resolvingSymlinksInPath().path==file.path,
                  let info=try? fm.attributesOfItem(atPath:file.path),
                  info[.type] as? FileAttributeType == .typeRegular,
                  info[.ownerAccountID] as? UInt32 == getuid(),
                  info[.posixPermissions] as? Int == 0o600,
                  info[.referenceCount] as? Int == 1,
                  let size=info[.size] as? Int,size<=16384,
                  let data=try? Data(contentsOf:file),data.count<=16384,
                  let record=scalarRecord(data),
                  Set(record.keys)==Set(["version","id","project","revision","manualAllowed"]),
                  integer(record["version"])==1,let revision=integer(record["revision"]),(1...9_007_199_254_740_991).contains(revision),
                  let active=boolean(record["manualAllowed"]),record["id"] as? String==key,
                  let path=record["project"] as? String,path.hasPrefix("/"),
                  !path.unicodeScalars.contains(where:{$0.value<32}) else {continue}
            let folder=URL(fileURLWithPath:path)
            var isDirectory:ObjCBool=false
            guard canonicalPath(path)==path,
                  path != "/",path != fm.homeDirectoryForCurrentUser.resolvingSymlinksInPath().path,
                  fm.fileExists(atPath:path,isDirectory:&isDirectory),isDirectory.boolValue else {continue}
            let id=SHA256.hash(data:Data(path.precomposedStringWithCanonicalMapping.utf8))
                .map{String(format:"%02x",$0)}.joined()
            guard id==key else {continue}
            var row:WorkRow=["id":key,"studio":StudioFloor.folderID(path),"active":active,
                           "name":folder.lastPathComponent,"parent":folder.deletingLastPathComponent().lastPathComponent]
            if includePaths {row["project"]=path}
            result.append(row)
        }
        return result
    }

    /// JSONSerialization silently chooses one value for duplicate keys. This
    /// schema has five scalar fields; after JSON syntax validation, exactly
    /// five colons outside strings plus the exact field set rejects duplicate
    /// keys (including escaped spellings). Scalar types are checked by caller.
    private static func scalarRecord(_ data:Data) -> WorkRow? {
        guard let text=String(data:data,encoding:.utf8),
              let record=try? JSONSerialization.jsonObject(with:data) as? WorkRow else {return nil}
        var quoted=false,escaped=false,count=0
        for byte in text.utf8 {
            if quoted {
                if escaped {escaped=false}
                else if byte==92 {escaped=true}
                else if byte==34 {quoted=false}
            } else if byte==34 {quoted=true}
            else if byte==58 {count+=1}
        }
        return count==5 ? record:nil
    }

    /// Match Python Path.resolve(), which retains /private on macOS. Foundation
    /// contracts that system alias, but monitoring IDs must keep their existing
    /// StudioFloor spelling. Storage identity and the display ID are distinct.
    private static func canonicalPath(_ path:String) -> String? {
        guard let resolved=realpath(path,nil) else {return nil}
        defer {free(resolved)}
        return String(cString:resolved)
    }

    private static func boolean(_ value:Any?) -> Bool? {
        guard let n=value as? NSNumber,CFGetTypeID(n)==CFBooleanGetTypeID() else {return nil}
        return n.boolValue
    }
    private static func integer(_ value:Any?) -> Int? {
        guard let n=value as? NSNumber,CFGetTypeID(n) != CFBooleanGetTypeID(),
              String(cString:n.objCType) != "d",String(cString:n.objCType) != "f" else {return nil}
        return Int(n.stringValue)
    }
}
