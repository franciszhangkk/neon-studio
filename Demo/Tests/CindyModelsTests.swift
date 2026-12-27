import Foundation

@main struct CindyModelsTests {
    static func main() throws {
        let fm=FileManager.default
        let base=fm.temporaryDirectory.appendingPathComponent(UUID().uuidString).resolvingSymlinksInPath()
        let owners=base.appendingPathComponent("Cindy/owners")
        let service=CindyModels(support:base)
        let root=owners.appendingPathComponent("aaaaaaaaaaaaaaaaaaaa/ghost-fs/_ns__local__studio-discussion")
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        defer {try? fm.removeItem(at:base)}
        let heart=root.appendingPathComponent("heartbeat.json")
        let request=root.appendingPathComponent("model-request.json")
        let response=root.appendingPathComponent("model-response.json")
        let key=String(repeating:"b",count:32)
        let selection=String(repeating:"a",count:32)
        let next=String(repeating:"c",count:32)
        func write(_ url:URL,_ dict:[String:Any]) throws {
            try JSONSerialization.data(withJSONObject:dict).write(to:url,options:.atomic)
        }
        func beat(_ token:String) throws {
            try write(heart,["at":Date().timeIntervalSince1970,"version":1,"mode":"models","unified":true,
                "route":"ready","selection":token,"model":"vendor/model","label":"模型 A","source":"本机","effort":"low"])
        }
        try beat(selection)
        let info=service.status()
        let profile=info["cindyProfile"] as! String
        precondition(info["cindy"] as? Bool == true && info["cindyModel"] as? String == "vendor/model")
        precondition(info["cindyLabel"] as? String=="模型 A" && profile != "aaaaaaaaaaaaaaaaaaaa")
        precondition(info["cindyDispatch"] as? Bool == false && service.dispatchOwner(profile:profile)==nil)
        let old:[String:Any]=["at":Date().timeIntervalSince1970,"version":1,"mode":"models",
                              "unified":true,"route":"SELECTION","initiator":true]
        try write(heart,old)
        precondition(service.status()["cindyInitiator"] as? Bool==true)
        precondition(service.status()["cindyDispatch"] as? Bool==false)
        try write(heart,old.merging(["dispatch":true]){_,v in v})
        let enabled=service.status()
        precondition(enabled["cindyDispatch"] as? Bool==true && enabled["cindy"] as? Bool==false)
        precondition(service.dispatchOwner(profile:profile)=="aaaaaaaaaaaaaaaaaaaa")
        precondition(!String(describing:enabled).contains("aaaaaaaaaaaaaaaaaaaa"))
        precondition(service.dispatchOwner(profile:"another")==nil)
        precondition(service.status(Date().timeIntervalSince1970+13)["cindyDispatch"] as? Bool==false)
        precondition(!CindyModels.key(key+"\n") && !CindyModels.text("bad\n"))
        let other=owners.appendingPathComponent("bbbbbbbbbbbbbbbbbbbb/ghost-fs/_ns__local__studio-discussion/heartbeat.json")
        try fm.createDirectory(at:other.deletingLastPathComponent(),withIntermediateDirectories:true)
        try fm.copyItem(at:heart,to:other)
        precondition(service.status()["cindy"] as? Bool == false)
        precondition(service.dispatchOwner(profile:profile)==nil)
        try fm.removeItem(at:heart)
        precondition(service.dispatchOwner(profile:profile)==nil)
        try fm.removeItem(at:other)
        try beat(selection)
        let bad=service.request("choose",value:"{}",profile:profile)
        precondition(!(bad["error"] as! String).isEmpty && !fm.fileExists(atPath:request.path))
        try fm.createSymbolicLink(at:request,withDestinationURL:heart)
        let denied=service.request("list",profile:profile)
        precondition(!(denied["error"] as! String).isEmpty)
        try fm.removeItem(at:request)

        let group=DispatchGroup()
        group.enter()
        DispatchQueue.global().async {
            defer { group.leave() }
            for _ in 0..<500 {
                if let data=try? Data(contentsOf:request),let job=try? JSONSerialization.jsonObject(with:data) as? [String:Any] {
                    precondition(job["key"] as? String==key && job["effort"] as? String=="low")
                    let row:[String:Any]=["key":key,"id":"vendor/model","name":"模型 A","source":"本机",
                        "provider":"provider","agent":"Pi","defaultEffort":"low","efforts":[["id":"low","name":"低"]],
                        "visible":false,"providerId":"never pass to UI"]
                    let reply:[String:Any]=["id":job["id"]!,"saved":true,"models":[row],"native":true,
                        "partial":false,"activeKey":key,"activeEffort":"low"]
                    let old=try! JSONSerialization.jsonObject(with:Data(contentsOf:heart)) as! [String:Any]
                    try! JSONSerialization.data(withJSONObject:old.merging(["selection":next]){_,new in new}).write(to:heart,options:.atomic)
                    try! JSONSerialization.data(withJSONObject:reply).write(to:response,options:.atomic)
                    return
                }
                Thread.sleep(forTimeInterval:0.01)
            }
            fatalError("no request")
        }
        let payload=String(decoding:try JSONSerialization.data(withJSONObject:["key":key,"effort":"low"]),as:UTF8.self)
        let result=service.request("choose",value:payload,profile:profile)
        group.wait()
        precondition(result["saved"] as? Bool==true && service.status()["cindySelection"] as? String==next)
        precondition((result["models"] as! [[String:Any]])[0]["providerId"]==nil)
        precondition(!fm.fileExists(atPath:request.path) && !fm.fileExists(atPath:response.path))
        print("PASS Cindy model bridge, dispatch capability, owner isolation, selection, receipt, cleanup and symlink checks")
    }
}
