import Foundation

@main enum StudioGuestDiagnosticsTests {
    static func main() throws {
        let secret="private_fixture_body_and_credentials_never_expose"
        func data(_ rows:[[String:Any]]) throws -> Data {
            Data(try rows.map{String(decoding:try JSONSerialization.data(withJSONObject:$0),as:UTF8.self)}.joined(separator:"\n").utf8)
        }
        let events:[[String:Any]]=[
            ["type":"thread.started","thread_id":secret],
            ["type":"item.completed","item":["type":"reasoning","text":secret]],
            ["type":"item.completed","item":["type":"agent_message","phase":"final_answer","text":secret]],
            ["type":"turn.completed","usage":["private":secret]],
            ["type":secret,"item":["type":secret,"phase":secret,"text":secret]],
            ["type":"error","message":secret,"items":[secret]],
            ["type":"item.updated","item":["type":"assistant_message","content":[secret]]]
        ]
        var bytes=try data(events)
        bytes.append(Data(("\nnot-json-"+secret+"\n[]\n").utf8))
        let result=StudioGuest.diagnose(provider:"codex",status:7,data:bytes)
        precondition(result.exitStatus==7 && result.utf8Valid && result.byteCount==bytes.count)
        precondition(result.lineCount==9 && result.jsonObjectCount==7 && result.invalidJSONCount==1 && result.nonObjectJSONCount==1)
        precondition(result.eventTypes["item.completed"]==2 && result.eventTypes["other"]==1)
        precondition(result.eventTypes["error"]==1 && result.itemTypes["other"]==1)
        precondition(result.phases["final_answer"]==1 && result.phases["other"]==1)
        precondition(result.hasCompletionEvent && result.hasFinalText && result.hasDeclaredFinalPhase)
        precondition(result.agentTextFields==1 && result.agentTextStrings==1 && result.agentContentFields==1)
        precondition(result.itemsContainers==1)
        precondition(result.streamErrorCategories==["unknown":1])
        let serialized=String(decoding:try JSONSerialization.data(withJSONObject:result.json),as:UTF8.self)
        precondition(!serialized.contains(secret) && !serialized.contains("not-json"))
        precondition(!serialized.contains("thread_id") && !serialized.contains("usage"))
        let invalid=StudioGuest.diagnose(provider:"codex",status:1,data:Data([0xff,0xfe]))
        precondition(!invalid.utf8Valid && invalid.eventTypes.isEmpty && invalid.byteCount==2)
        let empty=StudioGuest.diagnose(provider:"codex",status:0,data:Data())
        precondition(empty.utf8Valid && !empty.hasCompletionEvent && empty.jsonObjectCount==0)
        let running=StudioGuest.diagnose(provider:"codex",status:nil,data:Data())
        precondition(running.exitStatus==nil && running.json["exitStatus"] is NSNull)
        let errors=StudioGuest.diagnose(provider:"codex",status:0,data:try data([
            ["type":"error","message":"Reconnecting... 1/5 ("+secret+")"],
            ["type":"error","message":"Reconnecting... waiting for network"],
            ["type":"error","message":"Authentication failed: "+secret],
            ["type":"turn.failed","error":["message":"Rate limit: "+secret]],
            ["type":"item.completed","item":["type":"error","severity":"warning","message":"Under-development features enabled: "+secret]],
            ["type":"item.completed","item":["type":"error","severity":secret,"message":"WebSocket disconnected: "+secret]],
            ["type":"item.completed","item":["type":"error","message":secret]],
            ["type":"error","message":17]
        ]))
        precondition(errors.streamErrorCategories==["reconnecting":2,"auth":1,"rate_limit":1,"unknown":1])
        precondition(errors.itemErrorCategories==["config":1,"transport":1,"unknown":1])
        precondition(errors.errorSeverities==["warning":1,"other":1,"missing_or_nonstring":1])
        let errorsJSON=String(decoding:try JSONSerialization.data(withJSONObject:errors.json),as:UTF8.self)
        precondition(!errorsJSON.contains(secret) && !errorsJSON.contains("message") && !errorsJSON.contains("WebSocket"))
        for phase in ["analysis","commentary","partial_answer",secret] {
            let nonfinal=StudioGuest.diagnose(provider:"codex",status:0,data:try data([
                ["type":"item.completed","item":["type":"agent_message","phase":phase,"text":secret]],
                ["type":"turn.completed"]]))
            precondition(!nonfinal.hasFinalText && !nonfinal.hasDeclaredFinalPhase)
        }
        let gemini=StudioGuest.diagnose(provider:"gemini",status:0,data:try data([
            ["event":"step_update","step_update":["text_delta":secret]],
            ["event":"result","result":["status":"SUCCESS","response":secret]]]))
        precondition(gemini.eventTypes==["step_update":1,"result":1] && gemini.hasCompletionEvent && gemini.hasFinalText)
        let deepseek=StudioGuest.diagnose(provider:"deepseek",status:0,data:try data([
            ["type":"thinking","text":secret],
            ["type":"final","reason":["kind":"completed"],"text":secret]]))
        precondition(deepseek.eventTypes==["thinking":1,"final":1] && deepseek.hasCompletionEvent && deepseek.hasFinalText)
        for summary in [gemini,deepseek] {
            let json=String(decoding:try JSONSerialization.data(withJSONObject:summary.json),as:UTF8.self)
            precondition(!json.contains(secret))
        }
        print("PASS fixed guest diagnostics: exit status, JSON/type/phase counts and no bodies, arbitrary labels, IDs or credentials")
    }
}
