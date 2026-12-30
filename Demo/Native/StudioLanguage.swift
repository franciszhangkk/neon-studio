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
        if let translated = notices[text] { return translated }
        // deepseek_dispatch.py appends a bounded stage and error category.
        // Match that suffix only. Never rewrite embedded paths or arbitrary text.
        if text.hasPrefix(deepSeekUnavailable),
           let translated = notices[deepSeekUnavailable] {
            let code = String(text.dropFirst(deepSeekUnavailable.count))
            if code.range(of: #"\A \[DS:[a-z-]{1,32}:[a-z-]{1,32}\]\z"#, options: .regularExpression) != nil {
                return translated + code
            }
        }
        return text
    }

    private static let deepSeekUnavailable = "无法连接本机 DeepSeek，请检查 Harness 安装、登录和工作室预设。"

    static func presentation(_ source: [String:Any], fields: [String] = ["error"]) -> [String:Any] {
        guard english else { return source }
        var result = source
        for field in fields {
            if let text = source[field] as? String { result[field] = notice(text) }
        }
        return result
    }

    static func collaborationPresentation(_ source: [String:Any]) -> [String:Any] {
        guard english else { return source }
        var result = presentation(source, fields:["runtimeMessage","message"])
        guard let projects = source["projects"] as? [[String:Any]] else { return result }
        result["projects"] = projects.map { project -> [String:Any] in
            guard let text = project["migrationError"] as? String, !text.isEmpty else { return project }
            // The registry joins up to three complete warnings with a space.
            // Translate only a sequence of known messages, never arbitrary text.
            let parts = text.components(separatedBy:"。 ")
            guard parts.count <= 3 else { return project }
            var translations: [String] = []
            for (index, part) in parts.enumerated() {
                let message = index == parts.count - 1 ? part : part + "。"
                guard let translated = notices[message] else { return project }
                translations.append(translated)
            }
            var localized = project
            localized["migrationError"] = translations.joined(separator:" ")
            return localized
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
        "等待回复超时": "Timed out waiting for a reply.",
        "主任务已结束，本次讨论中断": "The main task ended and the discussion was interrupted.",
        "交付或答复状态未确认，不会自动重试。": "Could not confirm delivery or a reply. There will be no automatic retry.",
        "工作室曾中断，交付结果不明，不会恢复或重发。": "Neon Studio was interrupted. Delivery is unconfirmed. The request will not resume or be sent again.",
        "确认后未及时发出首问": "The first question was not sent in time after confirmation.",
        "会前确认已过期": "Meeting confirmation expired.",
        "无效项目。": "Invalid project.",
        "项目记录目录或文件权限不正确。": "Check permissions for the project record and its folder.",
        "项目记录位置无效。": "Invalid project record location.",
        "项目记录格式不兼容。": "Incompatible project record format.",
        "项目记录过大。": "The project record exceeds the size limit.",
        "项目标识无效。": "Invalid project ID.",
        "项目手动操作未开启。": "Manual actions are off for this project.",
        "此项目尚未允许工作室手动操作，或项目记录不可用。": "Manual actions are disabled or the project record is unavailable.",
        "项目标识不唯一。": "The project ID is not unique.",
        "项目未登记或标识不唯一。": "The project is unregistered or its ID is not unique.",
        "项目记录已变化。": "The project record changed.",
        "项目设置刚刚发生变化，请重新读取。": "Project settings changed. Reload them and try again.",
        "项目记录不可用。": "Project record unavailable.",
        "协作设置包含重复字段。": "Collaboration settings contain duplicate fields.",
        "项目协作设置不完整或版本不兼容，已禁止邀请。": "Collaboration settings are incomplete or incompatible. Invitations are disabled.",
        "请明确选择参与平台和允许的邀请方向。": "Choose the participating platforms and who can invite whom.",
        "协作设置必须是当前用户的私有普通文件。": "Collaboration settings must be a private, regular file owned by the current user.",
        "协作设置目录不可用。": "The collaboration settings folder is unavailable.",
        "协作设置目录必须仅供当前用户访问。": "Only the current user may access the collaboration settings folder.",
        "协作设置过大，已禁止邀请。": "Collaboration settings exceed the size limit. Invitations are disabled.",
        "无效的协作设置版本。": "Invalid collaboration settings version.",
        "协作设置过大。": "Collaboration settings exceed the size limit.",
        "协作设置参数不完整。": "Collaboration settings are missing required fields.",
        "无法读取手动交接与派工许可，请检查项目或更新工作室。": "Could not read handoff or dispatch permissions. Check the project or update Neon Studio.",
        "协作组件不可用，请重新安装或更新霓虹工作室插件。": "Collaboration unavailable. Reinstall or update the Neon Studio plugin.",
        "未能运行协作服务，请检查本机 Python 3 和项目目录权限。": "Could not start collaboration. Check Python 3 and project folder permissions.",
        "缺少会议服务，请更新工作室。": "Meeting service missing. Update Neon Studio.",
        "项目设置无效。": "Invalid project settings.",
        "连接器配置已更改或项目不可访问。已保留无法核对的内容，请检查项目设置并重载原应用。": "The connector settings changed or the project is unavailable. Unverified content is unchanged. Check the project settings and reload the original app.",
        "未能安全清理旧 AGENTS 协作规则，已保留有冲突的文件。请检查项目访问权限或自定义内容，工作室将在下次启动时重试。": "Could not safely remove old AGENTS rules. Conflicting files are unchanged. Check project permissions or custom edits. Neon Studio will try again on its next launch.",
        "旧 DeepSeek 预设无法安全核对，已保留原件。请检查自定义内容。": "Could not verify the old DeepSeek preset. The original is unchanged. Check any custom edits.",
        "工作室协作服务尚未就绪，未修改项目。": "Collaboration is not ready yet. The project is unchanged.",
        "旧 DeepSeek 预设未能安全更新，请检查自定义内容并重装预设。": "Could not safely update the old DeepSeek preset. Check custom edits and reinstall the preset.",
        "正在准备项目连接器，基础监控正常工作。": "Preparing project connectors. Basic monitoring is active.",
        "项目连接器未就绪，请检查项目设置并重新打开工作室。基础监控正常工作。": "Project connectors are unavailable. Check the project settings and reopen Neon Studio. Basic monitoring is active.",
        "项目配置已更改，已停止自动恢复连接器。请检查项目设置，按需重新安装。": "Project settings changed. Automatic connector restoration has stopped. Check the project settings and reinstall the connector if needed.",
        "工作室正在使用项目连接器，未执行迁移。": "Neon Studio is using the project connectors. Migration was skipped.",
        "项目设置正忙，请稍后重试。": "Project settings are busy. Try again shortly.",
        "无效项目路径。": "Invalid project path.",
        "项目路径无法验证。": "Could not verify the project path.",
        "配置目录位置无效或包含符号链接。": "The configuration directory has an invalid path or contains a symbolic link.",
        "配置文件刚刚发生变化，未覆盖。": "The configuration file just changed. Nothing was overwritten.",
        "无效的锁文件。": "Invalid lock file.",
        "工作室设置目录必须由当前用户专用。": "Only the current user may access the Neon Studio settings directory.",
        "工作室设置锁文件不安全。": "The Neon Studio settings lock file is unsafe.",
        "配置必须是当前用户的普通文件且不超过 2 MB。": "The configuration must be a regular file owned by the current user and no larger than 2 MB.",
        "配置文件刚刚发生变化。": "The configuration file just changed.",
        "无法校验 Codex 配置，请使用工作室内置运行环境。": "Could not verify Codex settings. Use the runtime included with Neon Studio.",
        "Codex 配置格式不兼容，已保留原文件。": "Incompatible Codex configuration format. The original file is unchanged.",
        "Codex 工具配置已被编辑，未覆盖。": "The Codex tool settings were edited. Nothing was overwritten.",
        "此操作会修改其他 Codex 设置，已保留原文件。": "This action would change other Codex settings. The original file is unchanged.",
        "旧协作标记不完整或有多处，未覆盖。": "Legacy collaboration markers are incomplete or duplicated. Nothing was overwritten.",
        "旧协作规则已被编辑，未覆盖。": "The legacy collaboration rules were edited. Nothing was overwritten.",
        "登记的旧协作规则与项目不一致，未覆盖。": "The registered legacy rules do not match this project. Nothing was overwritten.",
        "更新后的配置文件超过 2 MB，未覆盖。": "The updated configuration would exceed 2 MB. Nothing was overwritten.",
        "配置文件无法安全更新。": "Could not safely update the configuration file.",
        "配置文件内容已变化。": "The configuration file contents changed.",
        "配置目录已变化。": "The configuration directory changed.",
        "旧配置记录不可识别。": "Could not read the previous settings record.",
        "连接器配置与原登记不一致，已保留原文件。": "The connector settings do not match the registration. The original file is unchanged.",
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
        "检测到配置路径包含符号链接，已停止。": "Stopped because the configuration path contains a symbolic link.",
        "配置必须是普通文件且不超过 2 MB。": "The configuration must be a regular file no larger than 2 MB.",
        "配置包含重复键，请检查。": "The configuration contains duplicate keys. Check the file.",
        "无法确定当前 Python 运行环境，请重新打开工作室。": "Could not identify the Python runtime. Reopen Neon Studio.",
        "项目 JSON 配置格式不兼容。": "The project's JSON configuration format is incompatible.",
        "已有同名 Antigravity 工具，已保留原配置。": "An Antigravity tool with this name already exists. The configuration is unchanged.",
        "不能安全合并项目设置。": "Could not safely merge the project settings.",
        "已有同名 Codex 工具或内联设置，保留原配置。": "A Codex tool with this name or an inline setting already exists. The configuration is unchanged.",
        "MCP 设置不是对象。": "MCP settings must be an object.",
        "项目协作设置无法验证，连接器已撤销；未覆盖原授权文件。": "Could not verify collaboration settings. The connector was removed. The original permissions file is unchanged.",
        "项目协作设置必须通过独立的设置接口提交。": "Use the dedicated settings interface to change project collaboration settings.",
        "旧邀请入口已撤销，需显式迁移高级连接器。在途请求尚需核验，监控照常。": "The old invitation connection was removed. Migrate the advanced connector manually and check pending requests. Monitoring is still active.",
        "部分旧邀请记录未能完成撤销或手动许可保留，新协作服务暂不启动。请检查本机设置。": "Could not revoke some old invitations or preserve manual permissions. The new collaboration service is paused. Check local settings.",
        "项目旧配置记录不可识别，已停止迁移。": "Could not read the previous project settings. Migration stopped.",
        "高级连接器迁移未完成，旧邀请已撤销。用户修改已保留，请检查项目配置。": "Advanced connector migration is incomplete. Old invitations were revoked. Your changes were kept. Check the project settings.",
        "未知设置。": "Unknown setting.",
        "项目设置过大。": "Project settings exceed the size limit.",
        "无法更新项目配置，请检查文件格式、位置和访问权限。": "Could not update the project configuration. Check the file format, location and permissions.",
        "该任务正在派发或已经处理，请先查看档案室的派工记录。": "This request is in progress or already handled. Check the archive dispatch history.",
        "未确认派工结果，请先在原应用核对，请勿重复发送。": "Dispatch status unknown. Check the original app before sending again.",
        "无法读取交接摘要模板，请重新打开工作室。": "Could not read the handoff summary template. Reopen Neon Studio.",
        "摘要材料格式无效，请重新打开交接单后再试。": "Invalid summary data. Reopen the handoff and try again.",
        "摘要材料最多 48000 字节，请精简本次要求或随附资料。": "Summary input is limited to 48,000 bytes. Shorten your instructions or reference materials.",
        "摘要请求编码后最多 60000 字节，请精简材料中的换行或特殊字符。": "The encoded summary request exceeds 60,000 bytes. Reduce line breaks or special characters.",
        "无法启动本机派工服务。": "Could not start the local dispatch service.",
        "暂时无法读取本机交接记录，请返回档案室确认状态。": "Could not read local handoff records. Check their status in the archive.",
        "交接单信息无效，请重新选择项目、对话和交接内容。": "Invalid handoff. Reselect the project, chat and handoff materials.",
        "本机交接单暂不可用，请检查工作室目录权限。": "Local handoffs are unavailable. Check Neon Studio's folder permissions.",
        "无法领取交接单，请核对项目、接收平台、主对话和有效期。": "Could not claim the handoff. Check the project, recipient platform, main chat and expiration time.",
        "请填写交接内容，最多 12000 个 UTF-8 字节。": "Enter handoff details up to 12,000 UTF-8 bytes.",
        "交接单已处理、已过期或不存在，无法撤回。": "Cannot withdraw a handoff that was processed, expired or is missing.",
        "请检查交接单内容和长度。": "Check the handoff text and length.",
        "对方还有待领的交接单，请先处理或撤回，避免混用。": "The recipient already has a pending handoff. Resolve or withdraw it first.",
        "该对话还有待领的交接单，请先处理或撤回，避免混用。": "A handoff is already pending in this chat. Resolve or withdraw it first.",
        "该对话还有待领交接单，请先领取或撤回，避免混用。": "A handoff is already pending in this chat. Claim or withdraw it first.",
        "对话忙碌、已换轮或无法核对空闲状态，请重新选择。": "The chat is busy, has moved to another turn or could not be verified as idle. Select it again.",
        "未收到明确的启动回执，请先到 Codex 核对，避免重复派工。": "Codex did not confirm the start. Check Codex before dispatching again.",
        "无法连接本机 Codex，请检查应用版本和登录状态。": "Could not connect to Codex on this Mac. Check the app version and sign-in status.",
        "请确认目标是当前已启用项目下的 Codex 主对话。": "Choose a main Codex chat in the current enabled project.",
        "Codex 未接受任务，请核对原对话。": "Codex did not accept this task. Check the original chat.",
        "Codex 无法建立该会话，请检查版本、账号与项目设置。": "Codex could not open this chat. Check your app version, account and project settings.",
        "当前环境无法确认受限的项目权限，请在 Codex 内操作。": "Could not verify project restrictions. Continue in Codex.",
        "请确认目标是本项目的 DeepSeek 主对话，并重新选择交接内容。": "Choose a main DeepSeek chat in this project and reselect the handoff materials.",
        "DeepSeek 对话已换轮、仍有排队任务或正被占用，请核对原对话。": "The DeepSeek chat has moved to another turn, has queued tasks or is busy. Check the original chat.",
        deepSeekUnavailable: "Could not connect to DeepSeek on this Mac. Check the Harness installation, sign-in status and studio preset.",
        "无法沿用此对话的模型、预设或权限，请在 DeepSeek 内继续。": "Could not reuse this chat's model, preset or permissions. Continue in DeepSeek.",
        "尚未确认这次派工的结果，请先回 DeepSeek 核对，避免重复发送。": "Dispatch status is unknown. Check DeepSeek before sending again.",
        "请重新选择已启用项目中的 Cindy 主对话和交接内容。": "Reselect a main Cindy chat in an enabled project and the handoff materials.",
        "请打开 Cindy，在工作室「本机连接」中更新并启用霓虹工作室插件。": "Open Cindy, then update and enable the Neon Studio plugin under Local Connections.",
        "未能确认这次派工的结果，请先在 Cindy 检查原任务或队列，避免重复发送。": "Dispatch status is unknown. Check the original task or queue in Cindy before sending again.",
        "该 Cindy 对话已换轮、仍在工作或有待处理事项，请核对后再试。": "The Cindy chat has moved to another turn, is busy or needs attention. Check it before trying again.",
        "请在 Cindy 确认插件的目标投递权限，任务权限保留默认即可。": "Check the plugin's delivery permissions in Cindy. You can keep the default task permissions.",
        "请确认本机 Cindy 已添加此项目，且接手任务仍在原项目中。": "Check that this project was added to Cindy on this Mac and that the receiving task is still in the same project.",
        "请在 Cindy 检查插件的任务模型和来源。": "Check the plugin's task model and source in Cindy.",
        "Cindy 拒绝了这次投递，请检查任务和输入内容。": "Cindy rejected the dispatch. Check the task and input.",
        "派工确认已过期，未发送任务。": "Dispatch confirmation expired. The task was not sent.",
        "请更新霓虹工作室插件到 1.5.1 以整理补充材料。": "Update the Neon Studio plugin to 1.5.1 to summarize additional materials.",
        "请确认目标为本机项目普通任务，完全访问任务请在 Cindy 内继续。": "Choose a regular local project task. Continue tasks with full access in Cindy.",
        "Cindy 未接受派工，请检查插件和任务设置。": "Cindy did not accept the dispatch. Check the plugin and task settings.",
        "这份交接单已处理，请先查看派工记录。": "This handoff has already been processed. Check the dispatch history.",
        "未能核实 Cindy 目标，未发送任务。请检查授权和插件连接。": "Could not verify the Cindy recipient. The task was not sent. Check permissions and the plugin connection.",
        "请核对项目协作状态，或等上一张 Cindy 交接单投递完毕。": "Check project collaboration or wait for the previous Cindy handoff to finish.",
        "无法核对本机 Cindy 与项目设置。": "Could not verify local Cindy and project settings.",
        "请检查交接内容，并选择同项目的 Antigravity 桌面主对话。": "Check the handoff and select a main Antigravity desktop chat in the same project.",
        "未能唯一定位 Antigravity 桌面项目，请先在该目录的项目里完成一次普通对话。": "Could not identify a unique Antigravity desktop project. Complete a regular chat in that project folder first.",
        "对话已换轮、仍有待处理事项或无法确认空闲，请重新选择。": "The chat has moved to another turn, needs attention or could not be verified as idle. Select it again.",
        "未能确认本次派工结果，请到 Antigravity 核对，避免重复发送。": "Dispatch status is unknown. Check Antigravity before sending again.",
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
        "在 Antigravity 边栏找不到原对话，请确认项目已打开、对话未归档。": "Could not find the chat in the Antigravity sidebar. Make sure the project is open and the chat is not archived.",
        "无法核实 Antigravity 的应用签名，已停止操作。": "Could not verify the Antigravity signature. Action stopped.",
        "请在 Antigravity 展开项目侧栏，显示所选对话或项目的「新对话」按钮后重试。": "Expand the Antigravity project sidebar to show the selected chat or New Chat button, then try again.",

        // File type badges only. Never translate a user-provided filename.
        "图片": "Image", "视频": "Video", "音频": "Audio", "文档": "Document", "表格": "Spreadsheet",
        "演示": "Slides", "文本": "Text", "文件": "File"
    ]
}
