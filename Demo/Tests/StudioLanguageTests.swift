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
