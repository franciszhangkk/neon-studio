import Foundation

/// One language for the lifetime of the process. Keeping the current document
/// stable also keeps in-flight approvals, their sender checks and drafts intact.
enum StudioLanguage {
    static let preferenceKey = "studioLanguage"

    enum Choice: String, CaseIterable {
        case system, zh, en

        func usesEnglish(preferredLanguages: [String]) -> Bool {
            switch self {
            case .zh: return false
            case .en: return true
            case .system:
                let first = preferredLanguages.first ?? "zh"
                return Locale(identifier: first).language.languageCode?.identifier != "zh"
            }
        }
    }

    static var preference: Choice {
        Choice(rawValue: UserDefaults.standard.string(forKey: preferenceKey) ?? "") ?? .system
    }

    // Single-view preview/test bundles can omit the optional English resources.
    // Never mix an English native confirmation with a Chinese web application.
    static let english: Bool = {
        guard preference.usesEnglish(preferredLanguages: Locale.preferredLanguages),
              let root = Bundle.main.resourceURL?.appendingPathComponent("Web") else { return false }
        return ["en-index.html", "en-desktop.html", "en-desktopCat.html",
                "en-desktopControls.js", "en-desktopRoster.js"].allSatisfy {
            FileManager.default.isReadableFile(atPath: root.appendingPathComponent($0).path)
        }
    }()

    static func resource(_ name: String) -> String { english ? "en-" + name : name }
}

/// Only call for authored labels, never arbitrary paths, messages or transcripts.
func studioText(_ chinese: @autoclosure () -> String, _ english: @autoclosure () -> String) -> String {
    StudioLanguage.english ? english() : chinese()
}

extension StudioLanguage {
    // Source adapters and helper scripts use stable messages. Translate only
    // known presentation fields when they leave the host, never the feed as a
    // whole. In particular, DeskStatus looks up the original step/log keys.
    static func notice(_ text: String) -> String {
        guard english else { return text }
        return notices[text] ?? text
    }

    static func presentation(_ source: [String:Any], fields: [String] = ["error"]) -> [String:Any] {
        guard english else { return source }
        var result = source
        for field in fields {
            if let text = source[field] as? String { result[field] = notice(text) }
        }
        return result
    }

    static func usagePresentation(_ report: [String:Any]) -> [String:Any] {
        guard english, let platforms = report["platforms"] as? [String:[String:Any]] else { return report }
        var result = report
        result["platforms"] = platforms.mapValues { details in
            var localized = presentation(details, fields:["tokenNote", "balanceNote"])
            if let quotas = details["quotas"] as? [[String:Any]] {
                localized["quotas"] = quotas.map { item in
                    var quota = presentation(item, fields:["title", "value"])
                    if let title = item["title"] as? String {
                        for (suffix, translated) in [
                            (" 天额度", "-day limit"), (" 小时额度", "-hour limit"), (" 分钟额度", "-minute limit"),
                            (" · 7 天", " · 7 days"), (" · 5 小时", " · 5 hours"), (" · 每日", " · daily"),
                            (" · 每月", " · monthly"), (" · 额度", " · quota")
                        ] where title.hasSuffix(suffix) {
                            quota["title"] = String(title.dropLast(suffix.count)) + translated
                            break
                        }
                    }
                    if let value = item["value"] as? String, value.hasPrefix("剩余 ") {
                        quota["value"] = String(value.dropFirst(3)) + " left"
                    }
                    return quota
                }
            }
            return localized
        }
        return result
    }

    private static let notices = [
        // Connection and provider status.
        "暂时无法读取本地记录": "Could not read local records.",
        "暂时无法读取 Antigravity 桌面记录": "Could not read Antigravity desktop records.",
        "部分 Antigravity 会话暂不可用": "Some Antigravity chats are unavailable.",
        "未找到 Cindy 桌面记录": "No Cindy desktop records found.",
        "暂时无法读取 Cindy 桌面记录": "Could not read Cindy desktop records.",
        "部分 Cindy 数据暂不可用": "Some Cindy data is unavailable.",
        "未接入 Cindy 审批事件": "Cindy approval events are not connected.",
        "请先安装并启动 DeepSeek Harness": "Install and launch DeepSeek Harness first.",
        "暂时无法读取 Harness 会话": "Could not read Harness chats.",
        "已识别本机记录": "Local records found.",
        "已识别本机记录 · 部分记录暂不可读": "Local records found. Some could not be read.",
        "型号列表已变化，请刷新后重选。": "The model list changed. Refresh and choose again.",
        "此型号或档位已不可用，请刷新后重选。": "This model or reasoning level is unavailable. Refresh and choose again.",
        "此来源已离线或分享已失效，请刷新后重选。": "The source is offline or the share expired. Refresh and choose again.",
        "Cindy 正在选择模型，请稍后再试。": "A model is being selected in Cindy. Try again shortly.",
        "请检查 Cindy 插件的授权。": "Check the Cindy plugin permissions.",
        "已取消，保留原选择。": "Cancelled. Your previous selection was kept.",
        "选择超时，请刷新后重试。": "Selection timed out. Refresh and try again.",
        "当前 Cindy 账号或插件连接已变化，请重新打开型号列表。": "Your Cindy account or plugin connection changed. Reopen the model list.",
        "无法读写 Cindy 的选模设置，请检查插件连接。": "Could not access Cindy model settings. Check the plugin connection.",
        "暂时无法从 Cindy 读取型号，请刷新后重试。": "Could not load Cindy models. Refresh and try again.",

        // Token and balance reports.
        "主额度": "Primary limit",
        "附加额度": "Additional limit",
        "Codex 点数": "Codex credits",
        "不限量": "Unlimited",
        "等待 Codex 提供新的额度快照": "Waiting for updated quota information from Codex.",
        "本机仅提供额度比例，未提供点数余额": "Only quota percentages are available locally. Credit balance unavailable.",
        "本机主对话和助手，含缓存读取": "Local chats and assistants, including cache reads.",
        "本机主对话和助手，含缓存读取。部分记录不可用，仅统计已读取的用量": "Partial local chat and assistant totals, including cache reads. Some records were unavailable.",
        "近 7 天没有可用的 Codex 额度快照": "No Codex quota information in the last seven days.",
        "本机没有可用的用量记录": "No local usage records.",
        "本机没有可用的用量记录，部分记录无法读取": "No local usage data available. Some records could not be read.",
        "桌面与 CLI 的本地记录，含缓存读写和助手": "Local desktop and CLI records, including cache reads, writes and assistants.",
        "桌面与 CLI 的本地记录，含缓存读写和助手，部分记录无法读取": "Partial desktop and CLI totals, including cache reads, writes and assistants.",
        "本地对话记录不含剩余额度": "Local chats do not include remaining quota.",
        "CLI 暂未提供可用的模型额度": "Model quotas are not available from the CLI yet.",
        "与会议室共用 Gemini 登录 · 桌面端账号未核对": "Uses the meeting room’s Gemini login. Desktop account unverified.",
        "连接 Gemini 后可同步模型额度": "Connect Gemini to sync model quotas.",
        "未找到 Gemini 自带的 agy，无法同步模型额度": "Model quota sync requires the agy tool bundled with Gemini.",
        "CLI 额度暂时不可用，请稍后刷新": "CLI quota unavailable. Refresh later.",
        "Gemini 登录已失效，请重新连接": "Gemini sign-in expired. Please reconnect.",
        "未读取到 Cindy 本机日账": "No local Cindy daily totals found.",
        "仅部分本机账本可读，含缓存读写": "Partial local totals, including cache reads and writes.",
        "本机各账号合计，含缓存读写": "All local accounts, including cache reads and writes.",
        "多个 Cindy 账号，暂时无法确认当前钱包": "Multiple Cindy accounts found. Current wallet unknown.",
        "未找到 Cindy 本机账户": "No local Cindy account found.",
        "暂无 Cindy 菜单栏余额记录": "No Cindy menu bar balance available.",
        "组织剩余额度": "Organization quota left",
        "Cindy 钱包": "Cindy wallet",
        "菜单栏历史读数，当前余额待更新": "Previous menu bar reading. Waiting for the current balance.",
        "Cindy 菜单栏读数，订阅额度另计": "Cindy menu bar reading. Subscription quotas are separate.",
        "Harness 本机记录，不含会议 CLI 调用": "Local Harness records, excluding meeting CLI calls.",
        "额度请在 Harness 账号中查看": "Check your Harness account for quota details.",
        "暂时无法读取本机用量": "Could not read local usage.",
        "暂无可用余额记录": "No balance records available.",

        // Native collaboration, connector setup and handoffs.
        "高级协作尚未启动。": "Advanced collaboration has not started.",
        "仅明确授权项目的新轮次可以协作；新识别的会话先建立基线。": "Only new turns in authorized projects can collaborate. Newly detected chats are observed first.",
        "本机协作入口不可用，监控继续运行。": "Local collaboration unavailable. Monitoring is still active.",
        "协作历史记录无法核验，高级协作已停用；监控继续运行。": "Could not verify collaboration history. Advanced collaboration is off. Monitoring is still active.",
        "工作室已停止接受邀请。": "Neon Studio is no longer accepting invitations.",
        "无效项目。": "Invalid project.",
        "无法读取手动交接与派工许可，请检查项目或更新工作室。": "Could not read handoff or dispatch permissions. Check the project or update Neon Studio.",
        "协作组件不可用，请重新安装或更新霓虹工作室插件。": "Collaboration unavailable. Reinstall or update the Neon Studio plugin.",
        "未能运行协作服务，请检查本机 Python 3 和项目目录权限。": "Could not start collaboration. Check Python 3 and project folder permissions.",
        "缺少会议服务，请更新工作室。": "Meeting service missing. Update Neon Studio.",
        "项目设置无效。": "Invalid project settings.",
        "项目文件夹已变化，请重新打开项目并确认许可。": "The project folder changed. Reopen the project and confirm permissions.",
        "此项目未启用协作或配置已更换，请在工作室启用并新开主任务。": "Collaboration is disabled or the configuration changed. Enable it in Neon Studio and start a new main task.",
        "项目高级连接器未安装或版本已变化，请在工作室更新连接器。基础监控不受影响。": "Install or update the advanced connector in Neon Studio. Basic monitoring is unaffected.",
        "此项目尚未授权该平台发起此项 AI 协作。": "This project has not authorized the platform to start this collaboration.",
        "项目协作设置刚刚改变，请刷新后再操作。": "Project collaboration settings changed. Refresh and try again.",
        "无法更新项目协作设置，请刷新并检查访问权限。": "Could not update project collaboration settings. Refresh and check permissions.",
        "手动交接与派工设置无效。": "Invalid manual handoff and dispatch settings.",
        "手动交接与派工设置过大。": "Manual handoff and dispatch settings exceed the size limit.",
        "项目身份已变化。": "The project identity changed.",
        "请选择单独的项目文件夹。": "Choose a single project folder.",
        "工作室设置目录不可用。": "Neon Studio settings folder unavailable.",
        "项目协作设置不完整。": "Incomplete project collaboration settings.",
        "配置刚刚发生变化，未覆盖。": "The configuration changed. Nothing was overwritten.",
        "工具配置已被编辑，未覆盖。": "Tool settings were edited. Nothing was overwritten.",
        "协作段落已被编辑，未覆盖。": "The collaboration section was edited. Nothing was overwritten.",
        "已存在协作规则，请先停用旧配置。": "Collaboration rules already exist. Disable the previous configuration first.",
        "该任务正在派发或已经处理，请先查看档案室的派工记录。": "This request is in progress or already handled. Check the archive dispatch history.",
        "未确认派工结果，请先在原应用核对，请勿重复发送。": "Dispatch status unknown. Check the original app before sending again.",
        "无法读取交接摘要模板，请重新打开工作室。": "Could not read the handoff summary template. Reopen Neon Studio.",
        "摘要材料格式无效，请重新打开交接单后再试。": "Invalid summary data. Reopen the handoff and try again.",
        "摘要材料最多 48000 字节，请精简本次要求或随附资料。": "Summary input is limited to 48,000 bytes. Shorten your instructions or reference materials.",
        "摘要请求编码后最多 60000 字节，请精简材料中的换行或特殊字符。": "The encoded summary request exceeds 60,000 bytes. Reduce line breaks or special characters.",
        "无法启动本机派工服务。": "Could not start the local dispatch service.",
        "暂时无法读取本机交接记录，请返回档案室确认状态。": "Could not read local handoff records. Check their status in the archive.",
        "请填写交接内容，最多 12000 个 UTF-8 字节。": "Enter handoff details up to 12,000 UTF-8 bytes.",
        "交接单已处理、已过期或不存在，无法撤回。": "Cannot withdraw a handoff that was processed, expired or is missing.",
        "请检查交接单内容和长度。": "Check the handoff text and length.",
        "对方还有待领的交接单，请先处理或撤回，避免混用。": "The recipient already has a pending handoff. Resolve or withdraw it first.",
        "该对话还有待领的交接单，请先处理或撤回，避免混用。": "A handoff is already pending in this chat. Resolve or withdraw it first.",
        "Codex 未接受任务，请核对原对话。": "Codex did not accept this task. Check the original chat.",
        "Codex 无法建立该会话，请检查版本、账号与项目设置。": "Codex could not open this chat. Check your app version, account and project settings.",
        "当前环境无法确认受限的项目权限，请在 Codex 内操作。": "Could not verify project restrictions. Continue in Codex.",
        "Antigravity 的项目或对话已变化，请核对原对话。": "The project or chat changed in Antigravity. Check the original chat.",
        "输入框已有草稿或内容发生变化，请在 Antigravity 核对，工作室没有点击发送。": "The draft is not empty or changed. Check Antigravity. Neon Studio did not click Send.",
        "请在 Antigravity 核对这次交接，避免重复发送。": "Check the handoff in Antigravity to avoid sending it twice.",
        "Antigravity 正在处理另一项操作，请稍后再打开对话。": "Antigravity is busy. Reopen the chat shortly.",
        "另一份交接单正在使用 Antigravity，请稍后再试。": "Another handoff is using Antigravity. Try again shortly.",
        "暂时无法核实 Antigravity 项目，请检查连接。": "Could not verify the Antigravity project. Check the connection.",
        "请打开 Antigravity 桌面，展开项目侧栏，再试一次。": "Open Antigravity, expand the project sidebar and try again.",
        "Antigravity 已切窗或输入框失去焦点，请先核对草稿。": "The Antigravity window or input focus changed. Check the draft first.",
        "请在 Antigravity 选择 Request Review（请求审核），工作室不会更改权限。": "Select Request Review in Antigravity. Neon Studio will not change your permissions.",
        "剪贴板正在使用或无法安全恢复，请稍后再试。": "The clipboard is busy or cannot be safely restored. Try again shortly.",
        "无法识别 Antigravity 当前对话页面，请重新打开它的对话窗口后重试。": "Could not identify the Antigravity chat. Reopen its window and try again.",
        "请在系统设置的「辅助功能」中允许霓虹工作室。": "Allow Neon Studio under Accessibility in System Settings.",
        "无法核实 Antigravity 的应用签名，已停止操作。": "Could not verify the Antigravity signature. Action stopped.",
        "请在 Antigravity 展开项目侧栏，显示所选对话或项目的「新对话」按钮后重试。": "Expand the Antigravity project sidebar to show the selected chat or New Chat button, then try again.",

        // File type badges only. Never translate a user-provided filename.
        "图片": "Image", "视频": "Video", "音频": "Audio", "文档": "Document", "表格": "Spreadsheet",
        "演示": "Slides", "文本": "Text", "文件": "File"
    ]
}
