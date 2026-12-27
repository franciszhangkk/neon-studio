import Foundation

@main struct GeminiModelsTests {
    static func main() throws {
        let fm = FileManager.default
        let base = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at:base) }
        let folder = base.appendingPathComponent("NeonStudio/Discussions")
        let file = folder.appendingPathComponent("gemini-model.json")
        let store = GeminiModelStore(support:base)
        func rejects(_ op:() throws -> Void) {
            do { try op(); fatalError("Unexpected success") } catch {}
        }
        let initial = try store.load()
        precondition(initial.isEmpty && !fm.fileExists(atPath:file.path))
        let low = "gemini-4-neon-low", high = "gemini-4-neon-high"
        func decode(_ names:[String]) throws -> GeminiModels {
            try GeminiModels.decode(JSONSerialization.data(withJSONObject:["models":names,"default":low]))
        }
        let list = try decode([low,high])
        precondition(list.automatic == low && list.models.count == 2)
        for bad in [[], [high], [low,low], [low,"other-ai"], [low,"gemini-2<script>"], [low,"gemini-3\n"]] {
            rejects { _ = try decode(bad) }
        }
        rejects { try store.save(high,from:nil) }
        try store.save(high,from:list)
        let reopened = try GeminiModelStore(support:base).load()
        precondition(reopened == high)
        let json = try JSONSerialization.jsonObject(with:Data(contentsOf:file)) as! [String:Any]
        precondition(json["version"] as? Int == 1 && json["model"] as? String == high)
        rejects { try store.save("gemini-4-carbon-high",from:list) }
        rejects { try store.save(high,from:decode([low])) }
        let preserved = try store.load()
        precondition(preserved == high)
        for invalid in ["{", #"{"version":2,"model":""}"#, #"{"version":1,"model":"auto"}"#] {
            try Data(invalid.utf8).write(to:file)
            rejects { _ = try store.load() }
        }
        try store.save("",from:nil)
        let reset = try store.load()
        precondition(reset.isEmpty)
        let target = base.appendingPathComponent("original")
        try fm.moveItem(at:file,to:target)
        try fm.createSymbolicLink(at:file,withDestinationURL:target)
        rejects { _ = try store.load() }
        rejects { try store.save(low,from:list) }
        try fm.removeItem(at:folder)
        try fm.createSymbolicLink(at:folder,withDestinationURL:base)
        rejects { try store.save(low,from:list) }
        print("PASS Gemini catalogue, persistence, stale selection, reset, corrupt settings and link isolation")
    }
}
