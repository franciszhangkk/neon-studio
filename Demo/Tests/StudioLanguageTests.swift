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
