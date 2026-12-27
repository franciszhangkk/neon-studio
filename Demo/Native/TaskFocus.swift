import Foundation

/// An active task can contribute two controlled words, never a fragment of its
/// prompt. The renderer combines them with the current action, not the title.
struct TaskFocus: Equatable {
    let subject: String
    let intent: String

    private struct Topic {
        let subject:String
        let aliases:[String]
        let verb:String
        init(_ name:String,_ verb:String,_ aliases:String="") {
            subject=name
            self.verb=verb
            self.aliases=[name]+aliases.split(separator:"|").map(String.init)
        }
    }

    // Specific objects beat broad ones. A new subject also works with every
    // verb and stage, without adding another set of complete sentences.
    private static let topics:[Topic] = [
        Topic("气泡","tune","头顶对话框|头顶小字|头顶状态|员工自述|speech bubble|work bubble"),
        Topic("离开汇报","tune","离开期间的汇报|离开报告|离线汇报|离开小结|away report"),
        Topic("成果预览","tune","交付预览|文件预览|成果展示"),
        Topic("工位状态","tune","工作状态|工位提示|员工状态"),
        Topic("收件箱","tune","收件柜|inbox"),Topic("工位","tune","座位|办公桌"),
        Topic("审批","tune","待确认|待授权"),Topic("工作室","tune","办公室"),
        Topic("休息区","tune","茶水间"),Topic("会议室","tune","讨论室"),
        Topic("像素小人","draw","像素角色|像素员工|像素人物"),
        Topic("小猫","draw","猫咪|小猫咪|猫猫"),Topic("桌宠","draw","桌面宠物"),
        Topic("头像","draw","avatar"),Topic("表情","draw","表情包"),
        Topic("服装","draw","造型|换装|衣服"),Topic("灯光","tune","照明|光照|lighting"),
        Topic("动效","tune","过渡动画|入场动画|转场动画|特效"),
        Topic("配色","tune","颜色|色彩|色调"),Topic("字体","tune","字号|字重"),
        Topic("按钮","tune","button"),Topic("菜单","tune","menu"),Topic("侧栏","tune","侧边栏"),
        Topic("图标","draw","icon"),Topic("弹窗","tune","弹出框"),
        Topic("布局","tune","排版|间距|对齐|layout"),Topic("界面","tune","界面设计|ui 设计"),
        Topic("首页","tune","主页|首页面"),Topic("落地页","make","landing page"),
        Topic("网页","make","网站|web page"),Topic("地图","draw","场景图"),
        Topic("海报","draw","poster"),Topic("插画","draw","插图|原画"),
        Topic("背景","draw","壁纸"),Topic("封面","draw","缩略图"),
        Topic("分镜","draw","storyboard"),Topic("对白","write","台词|对话脚本"),
        Topic("剧本","write","故事脚本"),Topic("字幕","tune","字幕条|subtitles"),
        Topic("镜头","tune","运镜|分镜头"),Topic("短片","cut","短视频|宣传片|预告片"),
        Topic("配音","tune","旁白"),Topic("音效","tune","声音效果"),Topic("配乐","tune","背景音乐"),
        Topic("动画","make","animation"),Topic("视频","cut","video"),Topic("图片","draw","图像|image"),
        Topic("场景","draw","布景"),Topic("角色","draw","人设"),Topic("素材","sort","素材库"),
        Topic("竞品","research","市面上|类似产品|竞争对手|competitor"),Topic("市场","research","行业趋势"),
        Topic("数据","analyze","数据分析|指标分析"),Topic("表格","sort","excel|电子表格|spreadsheet"),
        Topic("图表","make","可视化图|统计图"),Topic("报表","make","数据报表"),
        Topic("周报","write"),Topic("日报","write"),Topic("报告","write","调研报告"),
        Topic("演示稿","make","ppt|幻灯片|演示文稿"),Topic("文档","write","说明书|readme|使用说明"),
        Topic("纪要","sort","会议记录"),Topic("笔记","sort"),Topic("文案","write","广告词|宣传语"),
        Topic("邮件","write","email"),Topic("文章","write","稿子|博客"),Topic("方案","write","策划案"),
        Topic("提示词","write","prompt"),Topic("小说","write"),Topic("故事","write","剧情"),
        Topic("登录","tune","登陆|sign in|login"),Topic("搜索","tune","搜索框"),
        Topic("设置页","tune","设置面板"),Topic("接口","tune","api 接口"),
        Topic("数据库","tune","sqlite|database"),Topic("插件","make","plugin"),
        Topic("脚本","write","script"),Topic("性能","tune","卡顿|掉帧|内存占用"),
        Topic("测试","write","单元测试|测试用例|unit test"),Topic("代码","tune","源码|code review"),
        Topic("游戏","make","小游戏|gameplay"),Topic("应用","tune","应用程序")
    ]
    private static let verbs:[(String,[String])] = [
        ("fix",["修复","修好","修一下","修一修","排查","解决","报错","没反应","闪退","bug","fix "]),
        ("test",["跑测试","测一下","测试一下","验收","验证一下","回归测试","测试下","test "]),
        ("research",["调研","搜集","搜一下","查一查","研究","找找","research "]),
        ("analyze",["分析","统计","对比","比对","分析一下","复盘","analyze "]),
        ("review",["评审","审查","检查","核对","评估","review "]),
        ("cut",["剪辑","剪一段","剪个","剪一下","剪成","剪短"]),
        ("sort",["整理","汇总","归档","梳理","分类","sort "]),
        ("write",["撰写","写一","写个","编写","起草","润色","改写","写份","write "]),
        ("draw",["画一","画个","绘制","画张","绘画","画出","draw "]),
        ("make",["新增","增加","添加","加个","加入","做个","做一个","制作","创建","生成","设计","开发","create ","add "]),
        ("tune",["调整","修改","改成","改下","改一","改个","改动","优化","美化","换新","换个","换成","改进","update ","change "]),
        ("review",["怎么看","看看","是什么","怎么用","为什么","有没有","是否","什么样","怎么做的","介绍一下"])
    ]
    // A person or scene can qualify another object in the same clause. Use a
    // closed set of common nouns instead of copying names from the request.
    private static let qualifiers:[String:[String]] = [
        "头像":["小猫","猫咪","员工","角色","桌宠"], "服装":["小猫","员工","角色"],
        "字幕":["视频","短片"], "封面":["视频","短片","文章"], "分镜":["夜景","短片","动画"],
        "按钮":["登录","搜索","审批"], "灯光":["夜景","工位","场景"], "文案":["气泡","海报","按钮"]
    ]
    static func infer(_ request:String) -> TaskFocus? {
        var text=String(request.prefix(2048)).lowercased()
        // A quoted delivery may describe a different piece of work.
        if text.hasPrefix("接手任务\n"),let marker=text.range(of:"\n\n随附资料（仅作参考，以接手任务为准）\n") {
            text=String(text[..<marker.lowerBound])
        }
        guard !text.contains("# agents.md"),!text.contains("<environment_context>") else {return nil}
        // Never mine examples in code, URLs, attachments, paths or e-mail.
        text=text.replacingOccurrences(of:#"(?s)```.*?(?:```|$)|`[^`\n]*`|https?://\S+|\S*@\S+|(?:^|\s)[~/]\S+"#,with:" ",options:.regularExpression)
        var best:(Int,TaskFocus)?
        var pending:String?
        for raw in text.split(whereSeparator:{"。！？?!；;，,\n".contains($0)}).prefix(24) {
            let part=String(raw).trimmingCharacters(in:.whitespaces)
            if part.isEmpty {continue}
            if ["不要","别改","先别","不需要","不用","别动","不改","不做","暂缓","忽略","取消"].contains(where:part.contains) {
                pending=nil
                continue
            }
            let verb=verbs.first(where:{$0.1.contains(where:part.contains)})?.0
            let example=["例如","比如","举例"].contains(where:part.contains)
            var found=false
            for topic in topics {
                guard topic.aliases.contains(where:part.contains) else {continue}
                found=true
                let prefix=qualifiers[topic.subject]?.first(where:part.contains) ?? ""
                let subject=(prefix=="猫咪" ? "小猫":prefix)+topic.subject
                let intent=verb ?? pending ?? topic.verb
                // Resolve overlapping labels such as 气泡 / 工作室 and 调研报告 / 报告.
                let priority=["应用","工作室","游戏","界面","代码","数据","图片","视频","市场"].contains(topic.subject) ? -3 : 0
                let score=(verb != nil ? 5 : pending != nil ? 3 : 0) + subject.count + priority - (example ? 3:0)
                if best==nil || score>best!.0 {best=(score,TaskFocus(subject:subject,intent:intent))}
            }
            pending=found ? nil:verb
        }
        return best?.1
    }
}

/// Cache by provider, session and turn. No prompts, conversation titles or
/// generated sentences are stored. Each cycle drops inactive entries.
struct ActiveTaskFocus {
    private struct Key: Hashable { let id,turn:String; let stamp:Double }
    private struct Entry { var focus:TaskFocus?;var attempts:Int }
    private var entries:[Key:Entry]=[:]

    mutating func apply(_ rows:inout [[String:Any]], enabled:Bool,
                        stamp:(String)->Double, prompt:(String,String)->String?) {
        var next:[Key:Entry]=[:]
        defer {entries=next}
        for index in rows.indices {
            rows[index].removeValue(forKey:"taskFocus")
            guard enabled else {continue}
            let row=rows[index]
            guard row["parent"] as? String=="", row["guest"]==nil,
                  row["state"] as? String=="working",
                  let id=row["id"] as? String,!id.isEmpty,
                  let turn=row["turn"] as? String,!turn.isEmpty else {continue}
            let key=Key(id:id,turn:turn,stamp:stamp(id))
            var entry=entries[key] ?? Entry(focus:nil,attempts:0)
            if entry.attempts<3 {
                if let text=prompt(id,turn) {
                    entry.focus=TaskFocus.infer(text)
                    entry.attempts=3
                } else {entry.attempts+=1}
            }
            next[key]=entry
            if let focus=entry.focus {rows[index]["taskFocus"]=["subject":focus.subject,"intent":focus.intent]}
        }
    }
}
