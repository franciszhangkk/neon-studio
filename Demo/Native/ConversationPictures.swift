import Foundation
import CryptoKit

/// Only the currently open public transcript can issue media identifiers.
/// The web view cannot supply file names to the native decoder.
struct ConversationPictures {
    struct Attachment {
        let isVideo: Bool
        let file: URL
        let root: URL
        func render(large: Bool) throws -> LocalRaster.Preview {
            try LocalRaster.render(file,roots:[root],large:large)
        }
    }
    private(set) var files=[String:Attachment]()
    private static let videoTypes=Set(["mov","mp4","m4v"])
    private static let types=Set(["png","jpg","jpeg","webp","gif","heic","heif"])
    private static let looseSpaces = try! NSRegularExpression(
        pattern: #"\]\(([^<>\[\]()\n\r"']{1,2048}\.(?:png|jpe?g|webp|gif|heic|heif|mov|mp4|m4v))\)"#, options:.caseInsensitive)
    private static let pathLine = try! NSRegularExpression(
        pattern: #"^(?:[-*]\s+)?(?:[^\r\n`:：]{1,32}[:：]\s*)?(?:`)?((?:file:///|/|~/|\./)[^`\r\n<>]{1,2048}\.(?:png|jpe?g|webp|gif|heic|heif|mov|mp4|m4v))`?$"#,options:.caseInsensitive)

    // Plain local paths on their own line and inline code paths are common
    // in agent results. Fenced code, raw HTML and remote links stay inert.
    private static func references(_ text:String) -> [String] {
        guard text.contains("."),text.utf8.count<=1024*1024 else {return []}
        let markdown=looseSpaces.stringByReplacingMatches(in:text,range:NSRange(text.startIndex...,in:text),withTemplate:"](<$1>)")
        guard let parsed=try? AttributedString(markdown:markdown) else { return [] }
        var refs=[String]()
        for run in parsed.runs {
            if refs.count>=48 {break}
            if let url=run.imageURL ?? run.link {
                guard url.scheme==nil || url.isFileURL,
                      (url.host ?? "").isEmpty || url.host?.lowercased()=="localhost",
                      url.user==nil,url.password==nil,url.port==nil,url.query==nil,
                      let path=url.path().removingPercentEncoding else {continue}
                refs.append(path)
            }else if run.presentationIntent?.components.contains(where:{
                if case .codeBlock = $0.kind { return true }; return false
            }) != true {
                let chunk=String(parsed[run.range].characters)
                for line in chunk.split(whereSeparator:\.isNewline) where refs.count<48 {
                    let s=line.trimmingCharacters(in:.whitespaces)
                    guard s.utf8.count<=4096,let match=pathLine.firstMatch(in:s,range:NSRange(s.startIndex...,in:s)),
                          let r=Range(match.range(at:1),in:s) else {continue}
                    let path=String(s[r])
                    refs.append(path.hasPrefix("file:///") ? String(path.dropFirst(7)).removingPercentEncoding ?? "" : path)
                }
            }
        }
        return refs
    }

    mutating func attach(to body:inout [String:Any],project:String,home:URL=FileManager.default.homeDirectoryForCurrentUser) {
        let generated=body.removeValue(forKey:"_generatedFiles") as? [String] ?? []
        let imageTime=body.removeValue(forKey:"_imageTime") as? Double ?? 0
        guard var messages=body["messages"] as? [[String:Any]] else {return}
        var roots=[".codex/generated_images",".gemini/antigravity/brain",".gemini/antigravity-ide/brain",
                   "Desktop","Documents","Downloads","Pictures","Movies"].map { home.appendingPathComponent($0,isDirectory:true) }
        var folder:URL?
        if project.hasPrefix("/"),!project.hasPrefix("//"),!project.contains("\0") {
            let url=URL(fileURLWithPath:project,isDirectory:true).standardizedFileURL
            if url.pathComponents.count>2,url.path != home.path { folder=url; roots.insert(url,at:0) }
        }
        // Prefer the most recent replies if a very long thread has many attachments.
        func resolve(_ refs:[String],onlyNew:Bool) -> [[String:String]] {
            var list=[[String:String]](),seen=Set<String>()
            for ref in refs where files.count<32 {
                let ext=(ref as NSString).pathExtension.lowercased()
                let isVideo=Self.videoTypes.contains(ext)
                guard !ref.isEmpty,ref.utf8.count<=4096,!ref.hasPrefix("//"),
                      ref.rangeOfCharacter(from:.controlCharacters)==nil,!ref.contains("\\"),
                      !ref.contains(":"),!ref.split(separator:"/").contains(".."),
                      Self.types.contains(ext) || (isVideo && !onlyNew) else {continue}
                let file:URL
                if ref.hasPrefix("~/") { file=home.appendingPathComponent(String(ref.dropFirst(2)),isDirectory:false) }
                else if ref.hasPrefix("/") { file=URL(fileURLWithPath:ref,isDirectory:false) }
                else if let folder {file=folder.appendingPathComponent(ref,isDirectory:false)}
                else { continue }
                let path=file.standardizedFileURL.path
                guard let root=roots.first(where:{path.hasPrefix($0.path+"/")}),
                      !path.dropFirst(root.path.count+1).split(separator:"/").contains(where:{$0.hasPrefix(".")}) else {continue}
                let id=SHA256.hash(data:Data(path.utf8)).prefix(16).map{String(format:"%02x",$0)}.joined()
                guard seen.insert(id).inserted, !onlyNew || files[id]==nil else {continue}
                files[id]=Attachment(isVideo:isVideo,file:file,root:root)
                list.append(["id":id,"kind":isVideo ? "video":"image","ref":onlyNew ? "" : ref,"name":file.lastPathComponent])
            }
            return list
        }
        for i in messages.indices.reversed() where files.count<32 {
            guard let text=messages[i]["text"] as? String else {continue}
            let list=resolve(Self.references(text),onlyNew:false)
            if !list.isEmpty {messages[i]["pictures"]=list}
        }
        let extra=resolve(generated,onlyNew:true)
        if !extra.isEmpty {
            let index=messages.firstIndex{($0["at"] as? Double ?? 0)>imageTime} ?? messages.endIndex
            messages.insert(["role":"assistant","at":imageTime,"imageOnly":true,"text":"","pictures":extra],at:index)
        }
        body["messages"]=messages
    }
}
