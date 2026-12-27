import Foundation

extension ProfileCatalog {
    // Keep these on-demand reads separate from the mutable poll readers and
    // serialize pages so that clicking through the archive cannot flood I/O.
    static let queue: OperationQueue = {
        let queue=OperationQueue()
        queue.name="studio.profiles"
        queue.qualityOfService = .userInitiated
        queue.maxConcurrentOperationCount=1
        return queue
    }()

    func load(project:String,expires:Double) -> [WorkRow] {
        #if STUDIO_TEST
        return items { _ in nil }
        #else
        let deadline=min(expires,ProcessInfo.processInfo.systemUptime+6)
        let allows:(String)->Bool={ $0.hasPrefix("/") && StudioFloor.folderID($0)==studio }
        var loaded=[String:WorkRow]()
        var groups=Dictionary(grouping:entries.filter(\.readFinal),by:\.id)
        for key in entries.map(\.id) {
            guard ProcessInfo.processInfo.systemUptime<deadline else {break}
            guard let group=groups.removeValue(forKey:key) else {continue}
            let (source,id)=StudioFloor.identity(key)
            let turns=group.map(\.turn)
            switch source {
            case "codex":
                let reader=TranscriptReader(project:project,allProjects:true)
                let results=try? reader.profile(id:id,turns:Set(turns),allows:allows,deadline:deadline)
                for entry in group {loaded[entry.key]=results?[entry.turn]}
            case "cindy":
                let reader=CindySource()
                for entry in group where ProcessInfo.processInfo.systemUptime<deadline {
                    loaded[entry.key]=reader.profile(id:id,turn:entry.turn,allows:allows)
                }
            case "antigravity":
                let reader=AntigravitySource()
                for entry in group where ProcessInfo.processInfo.systemUptime<deadline {
                    loaded[entry.key]=reader.profile(id:id,turn:entry.turn,allows:allows)
                }
            case "deepseek":
                let results=try? DeepSeek.run(["catalog",id,turns.joined(separator:",")])
                for entry in group {loaded[entry.key]=results?[entry.turn] as? WorkRow}
            default:break
            }
        }
        return items { entry in
            guard let body=loaded[entry.key],let folder=body["project"] as? String else {return nil}
            return (folder,body)
        }
        #endif
    }
}
