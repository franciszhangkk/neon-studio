import Foundation

@main enum ConversationPicturesTests {
    static func main() throws {
        let home=URL(fileURLWithPath:"/Users/tester",isDirectory:true)
        let project=home.appendingPathComponent("Work/测试 场景",isDirectory:true)
        func extract(_ text:String,folder:String?=nil) -> [String] {
            var batch=ConversationPictures()
            var body:[String:Any]=["messages":[["role":"assistant","text":text]]]
            batch.attach(to:&body,project:folder ?? project.path,home:home)
            let m=(body["messages"] as! [[String:Any]])[0]
            let list=m["pictures"] as? [[String:String]] ?? []
            precondition(m["text"] as? String==text && list.count==batch.files.count)
            return list.map{batch.files[$0["id"]!]!.file.standardizedFileURL.path}
        }
        func check(_ text:String,_ paths:[String],folder:String?=nil){
            let found=extract(text,folder:folder)
            precondition(found==paths,"Expected \(paths) found \(found) for \(text)")
        }
        let file=project.appendingPathComponent("场景 A.png")
        for s in ["![场景](场景%20A.png)","![场景](<场景 A.png>)","[图](./场景 A.png)",
                  "![图](\(file.path))","![图](\(file.absoluteString))","[图](\(file.absoluteString))",
                  "结果：\(file.path)","`\(file.path)`", "![场景][pic]\n\n[pic]: <场景 A.png>"] {
            check(s,[file.path])
        }
        let generated="/Users/tester/.codex/generated_images/task/face.png"
        check("![生成图](~/.codex/generated_images/task/face.png)",[generated],folder:"")
        var batch=ConversationPictures()
        var body:[String:Any]=["_generatedFiles":[generated,file.path],"_imageTime":10.0,
            "messages":[["role":"assistant","text":"![图](场景%20A.png)","at":11.0]]]
        batch.attach(to:&body,project:project.path,home:home)
        let messages=body["messages"] as! [[String:Any]]
        precondition(messages.count==2 && messages[0]["imageOnly"] as? Bool==true)
        precondition(batch.files.count==2 && (messages[0]["pictures"] as! [[String:String]]).count==1)
        precondition(!String(describing:body).contains(home.path) && body["_generatedFiles"]==nil)
        check("![A](a.JPG)\n\n[B](b.webp)\n\n[A](a.JPG)",[project.path+"/a.JPG",project.path+"/b.webp"])
        check("![local](file:///Users/tester/Pictures/猫咪.heic)",["/Users/tester/Pictures/猫咪.heic"],folder:"")
        check("![relative](scene.png)",[],folder:"")
        check("[成片](短片 A.mp4)",[project.path+"/短片 A.mp4"])
        check("![竖版](./vertical.MOV)",[project.path+"/vertical.MOV"])
        check("`/Users/tester/Movies/night.m4v`",["/Users/tester/Movies/night.m4v"],folder:"")
        check("[视频](file:///Users/tester/Downloads/%E5%A4%9C%20A.mp4)",["/Users/tester/Downloads/夜 A.mp4"])
        for bad in ["https://example.org/movie.mp4","../clip.mp4","file://remote/share/a.mov","audio.mp3","list.m3u8"] {
            check("[不载入](\(bad))",[])
        }
        var mixed=ConversationPictures()
        var assets:[String:Any]=["messages":[["text":"![海报](cover.png)\n\n[播放](night.mp4)"]]]
        mixed.attach(to:&assets,project:project.path,home:home)
        precondition(mixed.files.count==2 && mixed.files.values.filter(\.isVideo).count==1)
        for text in ["![x](https://example.com/x.png)","![x](//example.com/x.png)","![x](file://server/share/x.png)",
                     "![x](../outside.png)","![x](%2E%2E/outside.png)","![x](project/.hidden/b.png)",
                     "![x](/etc/p.png)","![x](~/.ssh/key.png)","![x](/Users/tester/Library/Private.png)",
                     "![x](data:image/png;base64,AA)","![x](a.svg)","<img src=\"./x.png\">",
                     "```md\n![x](a.png)\n```","```txt\n/Users/tester/Desktop/fake.png\n```",
                     "`![x](a.png)`"] {
            check(text,[])
        }
        precondition(extract((1...90).map{"![图](\($0).png)"}.joined(separator:"\n")).count==32)
        print("PASS local picture references, native project roots, generated files, encoded paths and remote exclusions")
    }
}
