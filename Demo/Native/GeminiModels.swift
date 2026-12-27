import Foundation

// The CLI and the meeting picker share one profile. Only fetch the catalogue
// on demand, never in the two-second floor refresh.
struct GeminiModels: Decodable {
    let models: [String]
    let automatic: String
    private enum CodingKeys: String, CodingKey { case models, automatic = "default" }

    static func valid(_ model: String) -> Bool {
        model.utf8.count <= 128 && model.range(of: #"^gemini-[0-9][a-z0-9.-]*\z"#, options: .regularExpression) != nil
    }

    static func decode(_ data: Data) throws -> Self {
        guard data.count <= 65536 else { throw CocoaError(.fileReadTooLarge) }
        let list = try JSONDecoder().decode(Self.self, from: data)
        guard list.models.count <= 256, list.models.contains(list.automatic),
              list.models.allSatisfy(valid), Set(list.models).count == list.models.count
        else { throw CocoaError(.fileReadCorruptFile) }
        return list
    }

    static func fetch() throws -> Self {
        guard let script = Bundle.main.url(forResource:"gemini",withExtension:"py")
        else { throw CocoaError(.fileNoSuchFile) }
        let proc = Process(), pipe = Pipe()
        proc.executableURL = StudioPython.runtime()
        proc.arguments = ["-I", "-B", script.path, "--models"]
        proc.standardInput = FileHandle.nullDevice
        proc.standardError = FileHandle.nullDevice
        proc.standardOutput = pipe
        try proc.run()
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        proc.waitUntilExit()
        guard proc.terminationStatus == 0 else { throw CocoaError(.fileReadUnknown) }
        return try decode(data)
    }
}

struct GeminiModelStore {
    private struct Preference: Codable {
        let version: Int
        let model: String
    }
    private let folder: URL
    private var file: URL { folder.appendingPathComponent("gemini-model.json") }
    private let fm = FileManager.default

    init(support: URL = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support")) {
        folder = support.standardizedFileURL.resolvingSymlinksInPath().appendingPathComponent("NeonStudio/Discussions")
    }

    private func inspect() throws -> Int? {
        for url in [folder.deletingLastPathComponent(), folder, file] {
            guard (try? fm.destinationOfSymbolicLink(atPath:url.path)) == nil
            else { throw CocoaError(.fileReadNoPermission) }
        }
        do {
            let attrs = try fm.attributesOfItem(atPath:file.path)
            guard attrs[.type] as? FileAttributeType == .typeRegular else { throw CocoaError(.fileReadCorruptFile) }
            return (attrs[.size] as? NSNumber)?.intValue ?? Int.max
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile { return nil }
    }

    // A missing file is automatic. A damaged setting must be repaired explicitly.
    func load() throws -> String {
        guard let size = try inspect() else { return "" }
        guard size <= 4096 else { throw CocoaError(.fileReadTooLarge) }
        let p = try JSONDecoder().decode(Preference.self, from: Data(contentsOf:file))
        guard p.version == 1, p.model.isEmpty || GeminiModels.valid(p.model)
        else { throw CocoaError(.fileReadCorruptFile) }
        return p.model
    }

    func save(_ model: String, from list: GeminiModels?) throws {
        guard model.isEmpty || (GeminiModels.valid(model) && list?.models.contains(model) == true)
        else { throw CocoaError(.fileWriteInvalidFileName) }
        _ = try inspect()
        try fm.createDirectory(at:folder, withIntermediateDirectories:true, attributes:[.posixPermissions:0o700])
        _ = try inspect()
        let data = try JSONEncoder().encode(Preference(version:1, model:model))
        try data.write(to:file,options:.atomic)
    }
}
