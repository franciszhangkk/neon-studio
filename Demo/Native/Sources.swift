import Foundation

// A failed connector must not suppress other providers, or complete their turns.
// Use on one serial queue. Full transcripts are only read for the selected turn.
final class Sources {
    let codex:CodexReader
    let dialogue:TranscriptReader
    let cindy:CindySource
    let deepseek:DeepSeek
    let anti:AntigravitySource
    // Monitoring owns read-only sources, not a collaboration installation or
    // project authorization. Injectable stores also exercise cold app startup.
    init(project:String,codexHome:URL? = nil,cindy:CindySource = CindySource(),
         deepseek:DeepSeek = DeepSeek(),anti:AntigravitySource = AntigravitySource()) {
        codex=CodexReader(project:project,home:codexHome,allProjects:true)
        dialogue=TranscriptReader(project:project,home:codexHome,allProjects:true)
        self.cindy=cindy
        self.deepseek=deepseek
        self.anti=anti
    }
    private(set) var folders=[String:String]()
    private var focuses=ActiveTaskFocus()
    func poll(excluding disabled:Set<String> = [],taskSpeech:Bool=false)->([WorkRow],[String:String],[String]) {
        folders.removeAll()
        var rows=[WorkRow](),notes=[String:String](),online=[String]()
        func collect(_ source:String,_ snapshot:() throws -> [WorkRow],_ note:()->String) {
            guard !disabled.contains(source) else {return}
            do {
                let tasks=StudioFloor.monitoringRows(try snapshot())
                for task in tasks where task["parent"] as? String == "" {
                    guard let path=task["project"] as? String,path.hasPrefix("/") else { continue }
                    let url=URL(fileURLWithPath:path).standardizedFileURL
                    guard url.resolvingSymlinksInPath().path==url.path else {continue}
                    folders[StudioFloor.folderID(path)]=url.path
                }
                rows += StudioFloor.normalize(tasks,source:source)
                online.append(source)
                notes[source]=note()
            } catch {
                notes[source]=note().isEmpty ? "暂时无法读取本地记录" : note()
            }
        }
        collect("codex",codex.snapshot,{""})
        collect("antigravity",anti.snapshot,{self.anti.note})
        collect("cindy",cindy.snapshot,{self.cindy.note})
        collect("deepseek",deepseek.snapshot,{self.deepseek.note})
        focuses.apply(&rows,enabled:taskSpeech,stamp:codex.requestStamp) { key,turn in
            let (source,id)=StudioFloor.identity(key)
            switch source {
            case "codex":return dialogue.taskPrompt(id:id,turn:turn)
            case "antigravity":return anti.taskPrompt(id:id,turn:turn)
            case "cindy":return cindy.taskPrompt(id:id,turn:turn)
            case "deepseek":return deepseek.taskPrompt(id:id,turn:turn)
            default:return nil
            }
        }
        return (rows,notes,online)
    }
    // Keep the selected conversation's project path on the native side.
    func read(_ key:String, turn:String, projectFolder: ((String)->Void)? = nil) -> WorkRow? {
        let (source,id)=StudioFloor.identity(key)
        switch source {
        case "codex":return try? dialogue.read(id:id,turn:turn,projectFolder:projectFolder)
        case "antigravity":return try? anti.read(id:id,turn:turn,projectFolder:projectFolder)
        case "deepseek":return DeepSeek.read(id,turn,projectFolder)
        case "cindy":return try? cindy.read(id:id,turn:turn,projectFolder:projectFolder)
        default:return nil
        }
    }
}
