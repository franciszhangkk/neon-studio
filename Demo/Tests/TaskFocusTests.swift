import Foundation

@main struct TaskFocusTests {
    static func main() {
        func check(_ request:String,_ subject:String,_ intent:String,line:UInt=#line){
            let result=TaskFocus.infer(request)
            precondition(result==TaskFocus(subject:subject,intent:intent),"Unexpected topic at \(line): \(String(describing:result))")
        }
        check("能不能让员工结合当前任务说一句话？比如你刚刚在改气泡，就说「我在给大家换新气泡啦」","气泡","tune")
        check("把员工头顶气泡改得更可爱一些","气泡","tune")
        check("帮我修复头顶气泡重叠的问题","气泡","fix")
        check("接手任务\n帮我修复气泡\n\n随附资料（仅作参考，以接手任务为准）\n请增加离开汇报","气泡","fix")
        check("先别改气泡，帮我调整灯光","灯光","tune")
        check("给工作室加个离开汇报","离开汇报","make")
        check("帮我整理一下这批视频素材","素材","sort")
        check("帮我调研一下市面上有哪些竞品","竞品","research")
        check("核对销售数据","数据","review")
        check("做一个给美术看的 PPT","演示稿","make")
        check("fix the login button","按钮","fix")
        check("给剧中角色写一段对白","对白","write")
        check("画一张头像","头像","draw")
        check("给猫咪画个新头像","小猫头像","draw")
        check("给短片添加字幕","短片字幕","make")
        check("我想知道头顶气泡怎么用","气泡","review")
        check("帮我写一段工位上的气泡文案","气泡文案","write")
        check("调一下工位状态","工位状态","tune")
        check("我需要一份离开期间的汇报","离开汇报","tune")
        for request in ["好哒","继续","请看 /private/工作室/头像.png","https://demo.test/代码","请执行 `echo 气泡`","不要改气泡"]{
            precondition(TaskFocus.infer(request)==nil)
        }
        print("PASS task requests, intent, negation, ambiguity and private path filtering")

        var cache=ActiveTaskFocus(), stamp=1.0,calls=0
        let worker:[String:Any]=["id":"a","turn":"one","parent":"","state":"working","step":"更新文件"]
        var target=worker
        var answer:String?="给小青画张头像，备注 secret-913"
        func poll(_ on:Bool=true) -> [String:String]? {
            var rows=[target]
            cache.apply(&rows,enabled:on,stamp:{_ in stamp}){ id,turn in
                calls+=1
                return answer
            }
            precondition(!String(describing:rows).contains("secret"))
            return rows[0]["taskFocus"] as? [String:String]
        }
        precondition(poll(false)==nil && calls==0)
        precondition(poll()==["subject":"头像","intent":"draw"])
        target["step"]="运行测试"
        precondition(poll()?["subject"]=="头像" && calls==1)
        stamp+=1;answer="修改气泡"
        precondition(poll()?["subject"]=="气泡" && calls==2)
        target["turn"]="two"; answer="好"
        precondition(poll()==nil && calls==3)
        target["id"]="cindy:a";answer=nil
        precondition(poll()==nil && calls==4)
        answer="调研竞品"
        precondition(poll()?["subject"]=="竞品" && calls==5)
        for state in ["waiting","done","failed","aborted","unknown"] {
            target["state"]=state;precondition(poll()==nil && calls==5)
        }
        target=worker;target["parent"]="b";precondition(poll()==nil && calls==5)
        target=worker;target["guest"]=true;precondition(poll()==nil && calls==5)
        target=worker;precondition(poll(false)==nil && calls==5)
        precondition(poll()?["subject"]=="竞品" && calls==6)
        print("PASS task cache isolation, steering, status priorities, prompt retry and opt-out")
    }
}
