import Foundation
import CryptoKit

@main enum StudioProjectsTests {
    static func main() throws {
        let fm=FileManager.default
        let temp=fm.temporaryDirectory.resolvingSymlinksInPath().appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at:temp,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:temp)}
        let project=temp.appendingPathComponent("项目:带\"引号\\路径"),root=temp.appendingPathComponent("Projects")
        try fm.createDirectory(at:project,withIntermediateDirectories:false)
        guard let resolved=realpath(project.path,nil) else {fatalError("Missing fixture project")}
        let projectPath=String(cString:resolved)
        free(resolved)
        let key=SHA256.hash(data:Data(projectPath.utf8)).map{String(format:"%02x",$0)}.joined()
        let studio=StudioFloor.folderID(project.path)
        let legacy:[WorkRow] = [["id":key,"studio":studio,"active":true]]
        func allowed() -> Bool {
            StudioHandoff.enabled(studio,in:StudioProjects.manualProjects(legacy:legacy,directory:root))
        }
        precondition(allowed(),"Missing new store must preserve old explicit manual permission")
        precondition(!fm.fileExists(atPath:root.path),"Reading must not create records")
        try fm.createDirectory(at:root,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        let file=root.appendingPathComponent(key+".json")
        var record:WorkRow=["version":1,"id":key,"project":projectPath,"revision":1,"manualAllowed":false]
        func save() throws {
            try JSONSerialization.data(withJSONObject:record).write(to:file,options:.atomic)
            try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
        }
        try save();precondition(!allowed())
        record["manualAllowed"]=true
        try save();precondition(allowed())
        precondition(StudioProjects.manualProjects(legacy:[],directory:root).allSatisfy {$0["project"]==nil},
                     "Web projection must never expose absolute project paths")
        precondition(StudioProjects.manualProjects(legacy:[],directory:root,includePaths:true).first?["project"] as? String==projectPath,
                     "Native settings can recover a validated project's path")
        func writeRaw(_ text:String) throws {
            try Data(text.utf8).write(to:file,options:.atomic)
            try fm.setAttributes([.posixPermissions:0o600],ofItemAtPath:file.path)
        }
        let valid=String(decoding:try JSONSerialization.data(withJSONObject:record),as:UTF8.self)
        for duplicate in ["\"manualAllowed\":false", "\"manualAllowed\":true", "\"version\":2",
                          "\"id\":\"wrong\"", "\"manual\\u0041llowed\":true"] {
            try writeRaw("{"+duplicate+","+valid.dropFirst())
            precondition(!allowed(),"Leading duplicate fields must fail closed")
            try writeRaw(valid.dropLast()+","+duplicate+"}")
            precondition(!allowed(),"Trailing duplicate fields must fail closed")
        }
        try writeRaw("{");precondition(!allowed())
        try save();precondition(allowed(),"Colons and escaped quotes inside project strings are legal")
        for invalid:Any in [1,"true",NSNull()] {
            record["manualAllowed"]=invalid
            try save();precondition(!allowed(),"Invalid new record must shadow legacy")
        }
        record["manualAllowed"]=true
        for invalid:Any in [true,2,1.5,"1"] {
            record["version"]=invalid
            try save();precondition(!allowed())
        }
        record["version"]=1
        for invalid:Any in [true,0,9_007_199_254_740_992] {
            record["revision"]=invalid
            try save();precondition(!allowed())
        }
        record["revision"]=1
        record["project"]=temp.path
        try save();precondition(!allowed(),"Cannot retarget a permission")
        record["project"]=projectPath
        try save();precondition(allowed())
        try fm.setAttributes([.posixPermissions:0o644],ofItemAtPath:file.path)
        precondition(!allowed())
        try save()
        let moved=temp.appendingPathComponent("saved.json")
        try fm.moveItem(at:file,to:moved)
        try fm.createSymbolicLink(at:file,withDestinationURL:moved)
        precondition(!allowed())
        try fm.removeItem(at:file)
        try fm.moveItem(at:moved,to:file)
        try fm.setAttributes([.posixPermissions:0o755],ofItemAtPath:root.path)
        precondition(!allowed())
        print("PASS manual project projection, legacy preservation, strict types, duplicate keys, macOS aliases, revocation and unsafe records")
    }
}
