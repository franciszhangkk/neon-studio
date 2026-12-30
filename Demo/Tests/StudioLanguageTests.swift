import Foundation

@main enum StudioLanguageTests {
    static func main() {
        let useEnglish = CommandLine.arguments.contains("--expect-english")
        precondition(StudioLanguage.Choice.system.usesEnglish(preferredLanguages:["en-GB"]))
        precondition(StudioLanguage.Choice.system.usesEnglish(preferredLanguages:["ja-JP"]))
        precondition(!StudioLanguage.Choice.system.usesEnglish(preferredLanguages:["zh-Hant-HK", "en-US"]))
        precondition(!StudioLanguage.Choice.system.usesEnglish(preferredLanguages:["zh-Hans-CN"]))
        precondition(StudioLanguage.Choice.en.usesEnglish(preferredLanguages:["zh-Hans-CN"]))
        precondition(!StudioLanguage.Choice.zh.usesEnglish(preferredLanguages:["en-US"]))
        precondition(StudioLanguage.english == useEnglish)
        for page in ["index.html","desktop.html","desktopCat.html","desktopControls.js","desktopRoster.js"] {
            precondition(StudioLanguage.resource(page) == (useEnglish ? "en-" + page : page))
        }
        let test = "项目设置无效。"
        let record: [String:Any] = ["error":test, "text":test, "project":"我的文件", "step":"读取文件"]
        let presentation = StudioLanguage.presentation(record)
        precondition(presentation["error"] as? String == (useEnglish ? "Invalid project settings." : test))
        precondition(presentation["text"] as? String == test)
        precondition(presentation["project"] as? String == "我的文件")
        precondition(presentation["step"] as? String == "读取文件")
        let unavailable = "无法连接本机 DeepSeek，请检查 Harness 安装、登录和工作室预设。"
        let cases = [
            "连接器配置已更改或项目不可访问。已保留无法核对的内容，请检查项目设置并重载原应用。",
            "未能安全清理旧 AGENTS 协作规则，已保留有冲突的文件。请检查项目访问权限或自定义内容，工作室将在下次启动时重试。",
            "旧 DeepSeek 预设无法安全核对，已保留原件。请检查自定义内容。",
            "工作室协作服务尚未就绪，未修改项目。",
            "旧 DeepSeek 预设未能安全更新，请检查自定义内容并重装预设。",
            "正在准备项目连接器，基础监控正常工作。",
            "项目连接器未就绪，请检查项目设置并重新打开工作室。基础监控正常工作。",
            "项目配置已更改，已停止自动恢复连接器。请检查项目设置，按需重新安装。",
            "工作室正在使用项目连接器，未执行迁移。",
            "项目设置正忙，请稍后重试。",
            "已有同名 Codex 工具或内联设置，保留原配置。",
            "已有同名 Antigravity 工具，已保留原配置。",
            "无法更新项目配置，请检查文件格式、位置和访问权限。",
            "部分旧邀请记录未能完成撤销或手动许可保留，新协作服务暂不启动。请检查本机设置。",
            "未收到明确的启动回执，请先到 Codex 核对，避免重复派工。",
            "未能核实 Cindy 目标，未发送任务。请检查授权和插件连接。",
            "未能唯一定位 Antigravity 桌面项目，请先在该目录的项目里完成一次普通对话。",
            "该对话还有待领交接单，请先领取或撤回，避免混用。",
            "交接单信息无效，请重新选择项目、对话和交接内容。",
            "本机交接单暂不可用，请检查工作室目录权限。",
            "等待回复超时", "主任务已结束，本次讨论中断", "交付或答复状态未确认，不会自动重试。",
            "工作室曾中断，交付结果不明，不会恢复或重发。", "确认后未及时发出首问", "会前确认已过期",
            unavailable
        ]
        for message in cases {
            let result = StudioLanguage.presentation(["error":message, "text":message, "details":message])
            let error = result["error"] as! String
            precondition(!error.isEmpty && (useEnglish ? error.range(of:#"\p{Han}"#,options:.regularExpression) == nil : error == message))
            precondition(result["text"] as? String == message && result["details"] as? String == message)
        }
        let grouped = [cases[1],cases[0]].joined(separator:" ")
        let unknown = grouped + "。 用户的备注"
        let projects = [["name":cases[0], "migrationError":grouped], ["migrationError":unknown]]
        let collaboration = StudioLanguage.collaborationPresentation([
            "projects":projects, "runtimeMessage":cases[5], "message":cases[4], "name":cases[1]])
        let labels = collaboration["projects"] as! [[String:Any]]
        precondition(labels[0]["migrationError"] as? String == [cases[1],cases[0]].map(StudioLanguage.notice).joined(separator:" "))
        precondition(labels[1]["migrationError"] as? String == unknown)
        precondition(labels[0]["name"] as? String == cases[0])
        precondition(collaboration["message"] as? String == StudioLanguage.notice(cases[4]))
        precondition(collaboration["runtimeMessage"] as? String == StudioLanguage.notice(cases[5]))
        precondition(collaboration["name"] as? String == cases[1])
        for suffix in [" [DS:inspect-before:missing-file]", " [DS:session-directory:timeout]", " [DS:request:unavailable]"] {
            precondition(StudioLanguage.notice(unavailable + suffix) == StudioLanguage.notice(unavailable) + suffix)
        }
        for other in ["A " + test, unavailable + " [DS:stage:kind]\nuser text", unavailable + " [DS:stage:user/path]"] {
            precondition(StudioLanguage.notice(other) == other)
        }
        let source: [String:Any] = ["quotas":[["title":"5 小时额度", "value":"剩余 42%"]], "tokenNote":"本机没有可用的用量记录", "days":["test":24]]
        let report: [String:Any] = ["platforms":["codex":source] as [String:Any]]
        let localized = StudioLanguage.usagePresentation(report)
        let provider = (localized["platforms"] as! [String:[String:Any]])["codex"]!
        let quota = (provider["quotas"] as! [[String:Any]])[0]
        precondition(quota["title"] as? String == (useEnglish ? "5-hour limit" : "5 小时额度"))
        precondition(quota["value"] as? String == (useEnglish ? "42% left" : "剩余 42%"))
        precondition(provider["days"] as? [String:Int] == ["test":24])
        precondition(provider["tokenNote"] as? String == (useEnglish ? "No local usage records." : "本机没有可用的用量记录"))
        print("PASS language selection, resource routing and content preservation", StudioLanguage.preference.rawValue, useEnglish ? "en" : "zh")
    }
}
