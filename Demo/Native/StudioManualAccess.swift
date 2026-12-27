import AppKit

/// The native confirmation is the only UI path that changes manual permission.
/// Opening an archive, installing a connector, or authorizing meetings cannot do it.
enum StudioManualAccess {
    struct Request: Decodable {
        let studio: String
        let allowed: Bool

        static func parse(_ text: String) -> Request? {
            guard text.utf8.count <= 1024, let data=text.data(using:.utf8),
                  let request=try? JSONDecoder().decode(Request.self,from:data),
                  request.studio.range(of:#"^[a-f0-9]{24}\z"#,options:.regularExpression) != nil
            else {return nil}
            return request
        }
    }
    enum Outcome { case saved, cancelled, failed(String) }

    static func present(project:String, allowed:Bool, window:NSWindow,
                        completion:@escaping (Outcome)->Void) {
        guard window.isVisible,window.attachedSheet==nil else {
            completion(.failed(studioText("请先关闭当前确认框，再设置手动交接与派工。", "Close the open confirmation before changing handoff and dispatch permissions.")));return
        }
        DispatchQueue.global(qos:.userInitiated).async { [weak window] in
            let result=Cooperation.manualStatus(project)
            DispatchQueue.main.async { [weak window] in
                guard let window,window.isVisible,window.attachedSheet==nil else {
                    completion(.cancelled);return
                }
                let state:Cooperation.ManualStatus
                switch result {
                case .success(let value):state=value
                case .failure(let error):completion(.failed(error.localizedDescription));return
                }
                let alert=NSAlert()
                alert.messageText=allowed ? studioText("允许此项目手动交接与派工？", "Allow manual handoffs and dispatch for this project?"):studioText("撤销此项目手动交接与派工许可？", "Revoke manual handoffs and dispatch for this project?")
                alert.informativeText=studioText("项目：\(URL(fileURLWithPath:project).lastPathComponent)\n\(project)\n\n", "Project · \(URL(fileURLWithPath:project).lastPathComponent)\n\(project)\n\n") +
                    (allowed ? studioText("允许你在工作室为这个项目投递交接材料、发起模型任务，以及手动回复和处理支持的审批。派工可能使用目标平台的额度，每次开工仍需单独确认。\n\n本次只保存许可，不发送任务，不开启自动邀请。可随时在项目档案室撤销。", "This allows you to send handoff materials, start AI tasks, reply manually, and review supported approvals in this project. Each dispatch requires confirmation and may use the receiving account’s quota.\n\nSaving this permission does not send a task or enable automatic invitations. You can revoke it in the project archive at any time.") :
                     studioText("撤销后，这个项目不能再从工作室发起新的交接、派工、手动回复或审批操作。\n\n不会强行停止已在目标平台运行的任务，也不会收回已发送的材料。自动邀请设置保持不变，可在会议室单独管理。", "Revoking access prevents new handoffs, dispatches, manual replies, and approvals from Neon Studio for this project.\n\nRunning tasks will continue and sent materials cannot be recalled. Automatic invitations are unchanged. Manage them separately in the meeting room."))
                alert.addButton(withTitle:allowed ? studioText("允许此项目", "Allow for Project"):studioText("撤销许可", "Revoke Access"))
                alert.addButton(withTitle:studioText("取消", "Cancel")).keyEquivalent="\u{1b}"
                alert.beginSheetModal(for:window) { choice in
                    guard choice == .alertFirstButtonReturn else {completion(.cancelled);return}
                    DispatchQueue.global(qos:.userInitiated).async {
                        // Never re-read and silently overwrite a permission changed
                        // while the confirmation sheet was open.
                        let error=Cooperation.setManualAccess(project,allowed:allowed,expectedRevision:state.revision,
                                                              expectedProjectID:state.id)
                        DispatchQueue.main.async {
                            completion(error.isEmpty ? .saved:.failed(error))
                        }
                    }
                }
            }
        }
    }
}
