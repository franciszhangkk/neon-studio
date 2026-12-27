import AppKit
import WebKit
import CryptoKit
import UniformTypeIdentifiers

final class StudioController: NSObject, NSApplicationDelegate, WKScriptMessageHandler, WKNavigationDelegate, NSWindowDelegate {
    private var win: NSWindow!
    private var web: WKWebView!
    private var status: NSStatusItem!
    private var display: StudioDisplay!
    private let project: String = {
        #if STUDIO_E2E
        return StudioAcceptance.project
        #else
        // Preserve the original development build's save key without distributing its absolute path.
        let folder=Bundle.main.bundleURL.deletingLastPathComponent()
        if FileManager.default.fileExists(atPath:folder.appendingPathComponent("Demo/Native/App.swift").path) {
            return folder.path
        }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/NeonStudio").path
        #endif
    }()
    private lazy var saveURL: URL = {
        #if STUDIO_E2E
        return StudioAcceptance.root.appendingPathComponent("book.json")
        #else
        let id = SHA256.hash(data:Data(project.utf8)).prefix(12).map { String(format:"%02x",$0) }.joined()
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/NeonStudio/" + id + ".json")
        #endif
    }()
    private var book = StudioBook()
    private var rows = [[String:Any]]()
    #if STUDIO_E2E
    private let replies = StudioReplies(directory:StudioAcceptance.root.appendingPathComponent("Replies"))
    #else
    private let replies = StudioReplies()
    #endif
    private var isReady = false, isPolling = false, isLoading = true, locked = false
    private enum GuideDestination { case help, onboarding }
    private var pendingGuide: GuideDestination?
    private var issue = "", lastSent = Data(), warning = ""
    private var storyReceipt=[String:Any](), storyRevision=0
    private var timer: Timer?
    private let queue = DispatchQueue(label:"studio.sources",qos:.utility)
    private let discussionQueue = DispatchQueue(label:"studio.discussions",qos:.utility)
    private lazy var reader = Sources(project: project)
    private var latestPlatformRows=[WorkRow]()
    private var latestPlatformRowsAt:TimeInterval=0
    private var discussionSnapshot:DiscussionSource.Snapshot?
    private var refreshingDiscussion=false, deepseekReady=false
    private var answeredInvitations=[String:Double]()
    private let handoffQueue=DispatchQueue(label:"studio.handoffs",qos:.userInitiated)
    private let dispatches=CodexDispatch()
    private lazy var desktopApprovals:StudioCodexApprovals = {
        #if STUDIO_E2E
        let bridge=StudioCodexApprovals(directory:StudioAcceptance.root.appendingPathComponent("CodexApprovalRelays"))
        #else
        let bridge=StudioCodexApprovals()
        #endif
        bridge.onChange = { [weak self] in self?.publish() }
        bridge.onResult = { [weak self] id,approval,status in
            guard let self,self.studioPage(self.web.url) else {return}
            self.web.callAsyncJavaScript("window.studioApprovalResult(dispatchId,approvalId,status)",
                arguments:["dispatchId":id,"approvalId":approval,"status":status],
                in:nil,in:.page,completionHandler:nil)
        }
        return bridge
    }()
    private let pictureQueue = DispatchQueue(label:"studio.dialogue.pictures",qos:.userInitiated)
    private let questionQueue = DispatchQueue(label:"studio.question",qos:.userInitiated)
    private var pictureTurn: Int?
    private var pictures = ConversationPictures()
    private let video = StudioVideo()
    private var previewFiles = [DeliveryPreview.Item]()
    private var absence = AwayClock()
    private var away = AwayReport()
    private var suspended = Set<Notification.Name>()
    private var invitationRevision=0
    #if STUDIO_TEST
    private let discussion = DiscussionSource(support:FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    private let modelStore = GeminiModelStore(support:FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    #elseif STUDIO_E2E
    private let discussion = DiscussionSource(support:StudioAcceptance.root.deletingLastPathComponent())
    private let modelStore = GeminiModelStore(support:StudioAcceptance.root.deletingLastPathComponent())
    #else
    private let discussion = DiscussionSource()
    private let modelStore = GeminiModelStore()
    #endif
    private lazy var geminiSelection: String? = try? modelStore.load()
    private var geminiList: GeminiModels?
    private var fetchingModels = false
    private let cindyModels = CindyModels()
    private var fetchingCindy = false
    private var cindyStatusRevision=0
    private var configuring=false, processingInvitation=false
    private var projectSettingsRevision=0
    private var enabledProjects=Cooperation.installed()
    private var collaborationProjects=[WorkRow]()
    private var collaborationStopping=false,collaborationPrepared=false
    private lazy var collaboration:StudioCollaboration = {
        #if STUDIO_E2E
        let service=StudioCollaboration(root:StudioAcceptance.root)
        service.guestDiagnostics={id,summary in
            StudioAcceptance.event("guest-diagnostics",["requestId":id,"summary":summary])
        }
        #else
        let service=StudioCollaboration()
        #endif
        service.refreshObservation={ [weak self] project in
            guard let self else {return []}
            let settings=DispatchQueue.main.sync {(self.disabledSources,self.taskSpeech)}
            return Sources(project:project).poll(excluding:settings.0,taskSpeech:settings.1).0
        }
        service.verify={ project,source,thread,turn in
            let reader=Sources(project:project)
            let (rows,_,_)=reader.poll()
            return rows.contains{ row in
                row["id"] as? String==thread && row["turn"] as? String==turn &&
                row["studio"] as? String==StudioFloor.folderID(project) && row["parent"] as? String=="" &&
                row["guest"]==nil && row["source"] as? String==source && StudioFloor.active(row)
            }
        }
        service.confirm={ [weak self] topic,question,provider in
            let completed=DispatchSemaphore(value:0),answer=ConfirmationAnswer()
            DispatchQueue.main.async { [weak self] in
                guard let self,!self.collaborationStopping,self.web.window?.isVisible==true,
                      let owner=self.web.window,owner.attachedSheet==nil else {completed.signal();return}
                let alert=NSAlert()
                alert.messageText="允许本次 AI 协作？"
                alert.informativeText="受邀平台：\(provider)\n议题：\(topic)\n\n\(question)\n\n公开发言将发送给该平台，可能使用账号额度。"
                alert.addButton(withTitle:"允许本次");alert.addButton(withTitle:"取消")
                alert.beginSheetModal(for:owner) {response in answer.set(response == .alertFirstButtonReturn);completed.signal()}
                #if STUDIO_E2E
                StudioAcceptance.event("confirmation",["provider":provider])
                #endif
                DispatchQueue.main.asyncAfter(deadline:.now()+45) { [weak owner,weak alert] in
                    guard let owner,let alert,owner.attachedSheet===alert.window else {return}
                    owner.endSheet(alert.window,returnCode:.alertSecondButtonReturn)
                }
            }
            guard completed.wait(timeout:.now()+45) == .success else {return false}
            return answer.get()
        }
        service.changed={ [weak self] in DispatchQueue.main.async{self?.refreshDiscussion()} }
        return service
    }()
    private final class ConfirmationAnswer {
        let lock=NSLock();var value=false
        func set(_ value:Bool){lock.lock();self.value=value;lock.unlock()}
        func get()->Bool{lock.lock();defer{lock.unlock()};return value}
    }
    private var actionProjects=StudioProjects.manualProjects(legacy:Cooperation.installed())
    private var folders=[String:String]()
    private var setupMessage=""
    private var discussionFeed = DiscussionSource.Feed(rows:[],status:[:])
    private var online=[String](), notes=[String:String](), names=[String:String]()
    // Local task monitoring is independent of the user's project invitation rules.
    #if STUDIO_TEST
    private var disabledSources=Set<String>()
    #else
    private var disabledSources=Set(UserDefaults.standard.stringArray(forKey:"disabledTaskSources") ?? [])
    #endif
    private let usageQueue=DispatchQueue(label:"studio.usage",qos:.utility)
    private let usageReader=UsageReader()
    private var lastUsage:UsageReport?, cliQuota:AgQuota?, cliChecked:Date?
    private var readingUsage=false, readingQuota=false
    private var cindyBridge=false
    private static let onboardingKeys:Set<String> = ["welcome","connect","delivery","shop","expand","meeting","handoff","rest","tour"]
    #if STUDIO_TEST
    private var playMemory=""
    private var guideSeen=false
    private var onboardingSeen=Set<String>()
    #else
    private var playMemory=UserDefaults.standard.string(forKey:"studioPlayV1") ?? ""
    private var guideSeen:Bool { UserDefaults.standard.bool(forKey:"studioGuideSeen") }
    private var onboardingSeen:Set<String> {
        Set(UserDefaults.standard.stringArray(forKey:"studioOnboardingSeenV1") ?? []).intersection(Self.onboardingKeys)
    }
    #endif
    private lazy var legacy = StudioFloor.folderID(project)
    private var taskSpeech:Bool { (UserDefaults.standard.object(forKey:"taskSpeech") as? Bool) ?? true }
    private var preference: [String:Any] {
        let d = UserDefaults.standard
        return ["phase":"auto",
                "weather":book.weather,
                "quick":d.bool(forKey:"quickMotion"),
                "playMemory":playMemory,
                "guideSeen":guideSeen,
                "onboarding":["version":1,"seen":onboardingSeen.sorted()],
                "taskSpeech":taskSpeech,
                "cute":(d.object(forKey:"cuteCrew") as? Bool) ?? true]
    }
    private let launched = Date().timeIntervalSince1970
    private var pinned: Bool { win.level == .floating }

    func applicationDidFinishLaunching(_ notification: Notification) {
        StudioPluginLifetime.start { [weak self] in self?.show() }
        NSApp.appearance = NSAppearance(named:.darkAqua)
        let main = NSMenu()
        let application = NSMenuItem()
        main.addItem(application)
        let appmenu = NSMenu()
        appmenu.addItem(withTitle:"隐藏霓虹工作室",action:#selector(NSApplication.hide(_:)),keyEquivalent:"h")
        appmenu.addItem(withTitle:"收起到菜单栏",action:#selector(hideStudio),keyEquivalent:"w").target = self
        appmenu.addItem(withTitle:"退出霓虹工作室",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        application.submenu = appmenu
        let edit = NSMenuItem()
        main.addItem(edit)
        let editMenu = NSMenu(title:"编辑")
        editMenu.addItem(withTitle:"剪切",action:#selector(NSText.cut(_:)),keyEquivalent:"x")
        editMenu.addItem(withTitle:"复制",action:#selector(NSText.copy(_:)),keyEquivalent:"c")
        editMenu.addItem(withTitle:"粘贴",action:#selector(NSText.paste(_:)),keyEquivalent:"v")
        editMenu.addItem(withTitle:"全选",action:#selector(NSText.selectAll(_:)),keyEquivalent:"a")
        edit.submenu = editMenu
        NSApp.mainMenu = main
        status = NSStatusBar.system.statusItem(withLength:NSStatusItem.variableLength)
        if let b = status.button {
            b.action = #selector(toggleWindow)
            b.sendAction(on:[.leftMouseUp,.rightMouseUp])
            b.target = self
            b.toolTip = "霓虹工作室"
            b.image = NSImage(systemSymbolName:"cpu", accessibilityDescription:"打开霓虹工作室")
        }
        let cfg = WKWebViewConfiguration()
        StudioDisplay.install(in:cfg)
        cfg.userContentController.add(self,name:"office")
        cfg.websiteDataStore = .nonPersistent()
        web = StudioWebView(configuration:cfg)
        web.navigationDelegate = self
        web.underPageBackgroundColor = NSColor(srgbRed:0.04,green:0.065,blue:0.12,alpha:1)
        let frame = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1300,height:800)
        let width = min(1320,frame.width * 0.92,(frame.height - 154) * 1.77)
        win = NSWindow(contentRect:NSRect(x:0,y:0,width:width,height:width*941/1672+124),
            styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],
            backing:.buffered,defer:false)
        win.title = "霓虹工作室 · mac 智能桌面"
        #if STUDIO_E2E
        win.title = "Neon Acceptance · 独立验收"
        #endif
        win.isReleasedWhenClosed = false
        win.titleVisibility = .hidden
        win.titlebarAppearsTransparent = true
        let tb = NSToolbar(identifier:"StudioTop")
        win.toolbar = tb
        win.toolbarStyle = .unified
        win.collectionBehavior = [.fullScreenNone]
        win.contentMinSize = NSSize(width:650,height:460)
        win.contentView = web
        win.delegate = self
        win.center()
        win.setFrameAutosaveName("NeonStudio1")
        // Enlarge the previous default once on bigger displays. Preserve custom frames.
        if !UserDefaults.standard.bool(forKey:"ExpandedDefaultFrame") {
            if width > 1161, abs(win.frame.width - 1160) < 1 {
                let size=NSSize(width:width,height:width*941/1672+124)
                let center=NSPoint(x:win.frame.midX,y:win.frame.midY)
                let target=NSRect(x:center.x-size.width/2,y:center.y-size.height/2,width:size.width,height:size.height)
                win.setFrame(win.constrainFrameRect(target,to:win.screen),display:false)
            }
            UserDefaults.standard.set(true,forKey:"ExpandedDefaultFrame")
        }
        display=StudioDisplay(window:win,web:web,main:main)
        display.onOpen={ [weak self] in self?.show() }
        display.onGuide={ [weak self] in self?.showGuide() }
        display.onOnboarding={ [weak self] in self?.showOnboarding() }
        display.onReturnToDesktop={ [weak self] in self?.hideStudio() }
        let help = NSMenu(title:"帮助")
        help.addItem(withTitle:"使用指南",action:#selector(showOnboarding),keyEquivalent:"").target = self
        help.addItem(withTitle:"帮助中心",action:#selector(showGuide),keyEquivalent:"?").target = self
        let helpItem = NSMenuItem(title:help.title,action:nil,keyEquivalent:"")
        helpItem.submenu = help
        main.addItem(helpItem)
        NSApp.helpMenu = help
        display.onChange={ [weak self] mode in
            guard let self else {return}
            if mode == .window { self.show() } else { self.hideStudio() }
            self.lastSent=Data()
            self.publish()
        }
        display.configure()
        if display.mode == .window {
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
        #if STUDIO_TEST
        if CommandLine.arguments.contains("--history"), let old = try? StudioBook.load(saveURL) {
            book.parcels = Array(old.parcels.prefix(1))
        }
        #else
        do {
            try StudioPluginLifetime.migrateSaveIfNeeded(to:saveURL)
            book = try StudioBook.load(saveURL)
        } catch {
            locked = true
            warning = "存档读取失败，已暂停结算，旧文件已保留"
        }
        #endif
        guard let root = Bundle.main.resourceURL?.appendingPathComponent("Web") else { return }
        #if STUDIO_TEST
        runSmokeTest(web)
        #endif
        web.loadFileURL(root.appendingPathComponent("index.html"),allowingReadAccessTo:root)
        #if STUDIO_TEST
        if CommandLine.arguments.contains("--meeting") {
            enabledProjects=[]
            actionProjects=[]
            discussionFeed=discussion.snapshot([])
            isLoading=false
            return
        }
        if CommandLine.arguments.contains("--one") {
            online=["codex"]
            seedReturnFixture(root:root,rows:&rows,book:&book,names:&names,away:&away)
        }
        if CommandLine.arguments.contains("--markdown") || CommandLine.arguments.contains("--pictures") || CommandLine.arguments.contains("--videos") || CommandLine.arguments.contains("--one") || CommandLine.arguments.contains("--approvals") {
            isLoading = false
            return
        }
        if CommandLine.arguments.contains("--cindy-models") {
            discussionFeed = DiscussionSource.Feed(rows:[],status:cindyModels.status())
            isLoading = false
            return
        }
        if CommandLine.arguments.contains("--gemini-models") {
            // Fetch the verified catalogue, with an empty floor and disposable settings.
            discussionFeed = DiscussionSource.Feed(rows:[],status:["gemini":true])
            isLoading = false
            return
        }
        if CommandLine.arguments.contains("--zones") {
            book.credits=20
            book.themes=["play":0,"film":1,"garden":2,"space":3]
            book.roomNames=["play":"像素城计划","film":"夜航短片","garden":"灵感资料库","space":"星轨导航"]
            book.recent=["play","film","garden","space"]
            isLoading=false
            return
        }
        if CommandLine.arguments.contains("--leisure") {
            book.credits=150
            isLoading=false
            return
        }
        #endif
        let workspace = NSWorkspace.shared.notificationCenter
        for event in [NSWorkspace.willSleepNotification, NSWorkspace.didWakeNotification,
                      NSWorkspace.screensDidSleepNotification, NSWorkspace.screensDidWakeNotification,
                      NSWorkspace.sessionDidResignActiveNotification, NSWorkspace.sessionDidBecomeActiveNotification] {
            workspace.addObserver(self,selector:#selector(presenceChanged(_:)),name:event,object:nil)
        }
        poll()
        #if !STUDIO_TEST
        prepareCollaboration()
        #endif
        timer = Timer.scheduledTimer(withTimeInterval:2,repeats:true) { [weak self] _ in self?.poll() }
    }

    private func prepareCollaboration() {
        discussionQueue.async { [weak self] in
            let error=Cooperation.run("setup_project",args:["retire-legacy"])
            DispatchQueue.main.async { [weak self] in
                guard let self,!self.collaborationStopping else {return}
                if error.isEmpty {
                    self.collaborationPrepared=true
                    if self.suspended.isEmpty {self.collaboration.start()}
                } else {self.collaboration.unavailable("旧入口尚未安全撤销："+error)}
                self.refreshDiscussion()
            }
        }
    }
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply {
        collaborationStopping=true;collaboration.stop()
        #if STUDIO_E2E
        StudioAcceptance.event("normal-quit")
        #endif
        return .terminateNow
    }
    func applicationWillTerminate(_ notification:Notification) {collaborationStopping=true;collaboration.stop()}

    // Take a baseline before a sleep or window change can suspend polling.
    // Only a completed task poll can end a trip, so the wake-up snapshot counts.
    private func updateAway(leaving:Bool=false) {
        guard !isLoading else {return}
        let now=Date().timeIntervalSince1970
        let active=display.activeWindow
        let visible = !leaving && suspended.isEmpty && (NSApp.isActive || active.isKeyWindow) && active.isVisible &&
            !active.isMiniaturized && active.occlusionState.contains(.visible)
        let input:[CGEventType] = [.mouseMoved,.keyDown,.leftMouseDown,.rightMouseDown,.leftMouseDragged,.scrollWheel,.flagsChanged]
        let idle=visible ? input.map {CGEventSource.secondsSinceLastEventType(.combinedSessionState,eventType:$0)}.min() ?? 0 : 0
        let since=absence.sample(now:now,visible:visible,idle:idle)
        away.update(rows:rows,parcels:book.parcels,online:online,since:since,now:now)
    }
    @objc private func presenceChanged(_ note:Notification) {
        switch note.name {
        case NSWorkspace.didWakeNotification: suspended.remove(NSWorkspace.willSleepNotification)
        case NSWorkspace.screensDidWakeNotification: suspended.remove(NSWorkspace.screensDidSleepNotification)
        case NSWorkspace.sessionDidBecomeActiveNotification: suspended.remove(NSWorkspace.sessionDidResignActiveNotification)
        default: suspended.insert(note.name); collaboration.stop();display.suspend(true); updateAway(leaving:true); return
        }
        if suspended.isEmpty {
            if collaborationPrepared && !collaborationStopping {collaboration.resume()}
            display.suspend(false);poll()
        }
    }
    private func syncDesktopVisibility() {
        display?.syncStudioVisibility()
    }
    func windowDidMiniaturize(_ notification:Notification) {syncDesktopVisibility()}
    func windowDidDeminiaturize(_ notification:Notification) {syncDesktopVisibility()}
    func applicationDidResignActive(_ notification:Notification) { syncDesktopVisibility();updateAway(leaving:true) }
    func applicationDidBecomeActive(_ notification:Notification) { syncDesktopVisibility();if timer != nil {poll()} }
    func windowDidChangeOcclusionState(_ notification:Notification) {
        syncDesktopVisibility()
        guard timer != nil else {return}
        if win.occlusionState.contains(.visible) {poll()} else {updateAway(leaving:true)}
    }
    @objc private func hideStudio() {
        display.dismissRequest()
        video.close()
        updateAway(leaving:true)
        DeliveryPreview.dismiss()
        win.orderOut(nil)
        display.setStudioVisible(false)
    }
    @objc private func toggleWindow() {
        if NSApp.currentEvent?.type == .rightMouseUp || NSApp.currentEvent?.modifierFlags.contains(.control) == true {
            display.popUp()
        } else if display.activeWindow.isVisible && (NSApp.isActive || display.activeWindow.isKeyWindow) { hideStudio() }
        else { show() }
    }
    private func show() {
        display.dismissRequest()
        display.setStudioVisible(true)
        if win.isMiniaturized { win.deminiaturize(nil) }
        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        poll()
    }
    @objc private func showGuide() {
        pendingGuide = .help
        show()
        openPendingGuide()
    }
    @objc private func showOnboarding() {
        pendingGuide = .onboarding
        show()
        openPendingGuide()
    }
    private func openPendingGuide() {
        guard isReady, let destination=pendingGuide else { return }
        pendingGuide = nil
        let script=destination == .onboarding ? "window.StudioOnboarding.start()" : "window.StudioGuide.open()"
        web.evaluateJavaScript(script,completionHandler:nil)
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool {
        show()
        return true
    }
    func windowShouldClose(_ sender:NSWindow) -> Bool { hideStudio(); return false }
    func windowWillResize(_ sender:NSWindow,to size:NSSize) -> NSSize {
        // Preserve the whole floor at any window size.
        var w = max(650,size.width)
        if abs(size.width-sender.frame.width) < 1 {
            w = max(650,(size.height - 124) * 1672 / 941)
        }
        if let screen = sender.screen { w = min(w,screen.visibleFrame.width,(screen.visibleFrame.height-124)*1672/941) }
        return NSSize(width:w,height:w*941/1672+124)
    }

    private func poll() {
        guard !isPolling else { return }
        isPolling = true
        let observer = reader
        let disabled=disabledSources
        let speak=taskSpeech
        queue.async { [weak self] in
            let sampledAt=ProcessInfo.processInfo.systemUptime
            let (platformRows,notes,online) = observer.poll(excluding:disabled,taskSpeech:speak)
            let cindyBridge=observer.cindy.bridgeOnline
            let paths=observer.folders
            let deepseekReady=observer.deepseek.configured
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.isPolling = false
                guard self.disabledSources==disabled,self.taskSpeech==speak else {self.poll();return}
                self.isLoading = false
                self.folders=paths
                self.online=online
                self.notes=notes
                self.cindyBridge=cindyBridge
                self.deepseekReady=deepseekReady
                self.latestPlatformRows=platformRows
                self.latestPlatformRowsAt=sampledAt
                self.collaboration.observe(platformRows,projects:self.collaborationProjects,sampledAt:sampledAt)
                #if STUDIO_E2E
                StudioAcceptance.observed(platformRows,epoch:self.collaboration.gate.epoch)
                #endif
                self.issue=online.isEmpty && disabled.isEmpty ? "暂时无法连接本机任务，正在重试" : ""
                self.applyObservedRows(freshObservation:true)
                self.refreshDiscussion()
            }
        }
    }

    /// A slow or unavailable meeting connector cannot delay the first task
    /// display or later monitoring polls. Only this queue reads meeting state.
    private func refreshDiscussion() {
        guard !refreshingDiscussion else {return}
        refreshingDiscussion=true
        let revision=invitationRevision,projectRevision=projectSettingsRevision,cindyRevision=cindyStatusRevision
        let disabled=disabledSources,ready=deepseekReady
        discussionQueue.async { [weak self] in
            guard let self else {return}
            var snapshot=self.discussion.readSnapshot()
            snapshot.status["deepseek"]=disabled.contains("deepseek") ? (try? DeepSeek.run(["status"])["deepseek"] as? Bool) ?? false:ready
            snapshot.status["deepseekModel"]="deepseek-flash"
            let projects=Cooperation.installed()
            let collaborationProjects=Cooperation.collaborationProjects()
            let manual=StudioProjects.manualProjects(legacy:projects)
            #if !STUDIO_TEST
            let waitingInvitation=self.cindyModels.pendingInvitation()
            #endif
            DispatchQueue.main.async { [weak self] in
                guard let self else {return}
                self.refreshingDiscussion=false
                if self.discussionFeed.status["gemini"] as? Bool != snapshot.status["gemini"] as? Bool {
                    self.cliChecked=nil;self.cliQuota=nil
                }
                if revision != self.invitationRevision {
                    snapshot.status.merge(self.discussion.invitationStatus) { _,fresh in fresh }
                }
                if cindyRevision != self.cindyStatusRevision {
                    snapshot.status=snapshot.status.filter{!$0.key.hasPrefix("cindy")}
                    snapshot.status.merge(self.discussionFeed.status.filter{$0.key.hasPrefix("cindy")}) { _,fresh in fresh }
                }
                let now=Date().timeIntervalSince1970
                self.answeredInvitations=self.answeredInvitations.filter {$0.value>now}
                for nonce in self.answeredInvitations.keys {snapshot.dismissConfirmation(nonce)}
                self.discussionSnapshot=snapshot
                // An explicit settings change can overtake this read. Re-read
                // manual permission on action; this projection never grants it.
                if !self.configuring && projectRevision==self.projectSettingsRevision {
                    self.enabledProjects=projects;self.actionProjects=manual
                    self.collaborationProjects=collaborationProjects
                    self.collaboration.observe(self.latestPlatformRows,projects:collaborationProjects,sampledAt:self.latestPlatformRowsAt)
                }
                self.applyObservedRows()
                #if !STUDIO_TEST
                // Cindy's outgoing mailbox carries initiator calls only. The
                // client must enter this App's native gate; it cannot deliver.
                if waitingInvitation && !self.processingInvitation {
                    self.processingInvitation=true
                    DispatchQueue.global(qos:.utility).async {
                        _ = Cooperation.run("cindy_host")
                        DispatchQueue.main.async {self.processingInvitation=false}
                    }
                }
                #endif
            }
        }
    }

    private func refreshActionProjects() {
        actionProjects=StudioProjects.manualProjects(legacy:Cooperation.installed())
    }

    private func applyObservedRows(freshObservation:Bool=false) {
        // Always project onto the latest host rows, even if the meeting read
        // started before a new turn, source disconnect or host completion.
        var feed=discussionSnapshot?.project(latestPlatformRows) ?? DiscussionSource.Feed(rows:latestPlatformRows,status:[:])
        // Old mailbox confirmations carry no authority in the native runtime.
        feed.status["confirmations"]=[WorkRow]()
        discussionFeed=feed
        let all=replies.update(feed.rows,projects:actionProjects)
        rows=all
        dispatches.reconcile(all)
        names[legacy]=URL(fileURLWithPath:project).lastPathComponent
        for row in all {
            if let id=row["studio"] as? String,let title=row["folderName"] as? String {names[id]=title}
        }
        var next=book
        let changed=next.prepare(all,legacy:legacy,legacyName:URL(fileURLWithPath:project).lastPathComponent)
        if next.observe(all,launchedAt:launched) || changed {commit(next)}
        if freshObservation {updateAway()}
        publish()
    }
    @discardableResult private func commit(_ next: StudioBook) -> Bool {
        guard !locked else { return false }
        do {
            #if !STUDIO_TEST
            try next.save(saveURL)
            #endif
            book = next
            warning = ""
            return true
        } catch {
            warning = "暂时无法保存，请检查存档目录权限"
            return false
        }
    }
    private func sendUsage() {
        guard isReady, let snapshot=lastUsage else {return}
        let looks=book.json["looks"] as? [String:Int] ?? [:]
        let report=snapshot.json(known:Set(looks.keys),cli:cliQuota,busy:readingQuota || readingUsage)
        web.callAsyncJavaScript("window.usageFeed(report)",arguments:["report":report],
                                in:nil,in:.page,completionHandler:nil)
    }

    private func syncUsage(_ mode:String) {
        let now=Date(), force=mode=="refresh"
        // Employee details only need the local counters. Only the usage panel
        // asks the official CLI for an account snapshot.
        let expired=cliQuota?.quotas.contains { ($0.resetsAt ?? .infinity)<=now.timeIntervalSince1970 } ?? false
        if mode != "local", !readingQuota,
           cliChecked.map({now.timeIntervalSince($0) >= (force || expired ? 3 : 300)}) ?? true {
            readingQuota=true
            DispatchQueue.global(qos:.utility).async { [weak self] in
                let quota=AgQuota.fetch()
                DispatchQueue.main.async {
                    guard let self else {return}
                    self.readingQuota=false
                    self.cliChecked=Date()
                    self.cliQuota=quota
                    self.sendUsage()
                }
            }
        }
        let fresh=lastUsage.map {
            Calendar.current.isDate($0.at,inSameDayAs:now) && (0..<Double(force ? 1 : 30)).contains(now.timeIntervalSince($0.at))
        } ?? false
        guard !readingUsage, !fresh else {sendUsage();return}
        readingUsage=true
        let reader=usageReader
        usageQueue.async { [weak self] in
            let report=reader.read()
            DispatchQueue.main.async {
                guard let self else {return}
                self.lastUsage=report
                self.readingUsage=false
                var dayTotals=[String:Int]()
                for usage in report.platforms.values {
                    for (dayKey,val) in usage.days where val > 0 { dayTotals[dayKey,default:0] += val }
                }
                let peak=dayTotals.values.max() ?? 0
                if peak > 0 {
                    var next=self.book
                    if next.recordUsageMetrics(maxDailyTokens:peak) { _=self.commit(next) }
                }
                self.sendUsage()
            }
        }
    }

    private func sendCindyList(_ report:[String:Any]) {
        web.callAsyncJavaScript("window.cindyModelFeed(report)",arguments:["report":report],in:nil,in:.page,completionHandler:nil)
    }

    private func requestCindyList(_ op:String,value:String="") {
        guard !fetchingCindy, let profile=discussionFeed.status["cindyProfile"] as? String else {
            sendCindyList(CindyModels.failure("PROFILE"))
            return
        }
        fetchingCindy=true
        let service=cindyModels
        if op=="pick" {
            NSRunningApplication.runningApplications(withBundleIdentifier:"com.xd.cindycn").first?.activate(options:[])
        }
        DispatchQueue.global(qos:.userInitiated).async { [weak self] in
            let result=service.request(op,value:value,profile:profile)
            let current=service.status()
            DispatchQueue.main.async { [weak self] in
                guard let self else {return}
                self.fetchingCindy=false
                guard current["cindyProfile"] as? String==profile,
                      self.discussionFeed.status["cindyProfile"] as? String==profile else {
                    self.sendCindyList(CindyModels.failure("PROFILE"))
                    return
                }
                // Publish the persisted selection before delivering the catalogue.
                self.cindyStatusRevision += 1
                self.discussionFeed.status=self.discussionFeed.status.filter{!$0.key.hasPrefix("cindy")}
                self.discussionFeed.status.merge(current) { _,new in new }
                if var snapshot=self.discussionSnapshot {
                    snapshot.status=snapshot.status.filter{!$0.key.hasPrefix("cindy")}
                    snapshot.status.merge(current) { _,new in new }
                    self.discussionSnapshot=snapshot
                }
                self.publish()
                self.sendCindyList(result)
            }
        }
    }

    private func sendGeminiList(error:String = "", saved:Bool = false) {
        let report: [String:Any] = ["models":geminiList?.models ?? [],"automatic":geminiList?.automatic ?? "",
                                    "error":error,"saved":saved]
        web.callAsyncJavaScript("window.geminiModelFeed(report)",arguments:["report":report],in:nil,in:.page,completionHandler:nil)
    }

    private func loadGeminiList() {
        guard !fetchingModels else { return }
        geminiSelection = try? modelStore.load()
        geminiList = nil
        publish()
        guard discussionFeed.status["gemini"] as? Bool == true else {
            sendGeminiList(error:"请先登录 Gemini，再刷新型号。")
            return
        }
        fetchingModels = true
        DispatchQueue.global(qos:.utility).async { [weak self] in
            let list = try? GeminiModels.fetch()
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.fetchingModels = false
                self.geminiList = list
                self.sendGeminiList(error:list == nil ? "未能读取型号，请刷新或重新登录 Gemini。" : "")
            }
        }
    }

    private func publish() {
        #if STUDIO_TEST
        if CommandLine.arguments.contains("--approvals") {return}
        #endif
        guard isReady, !isLoading else { return }
        var displayRows=dispatches.approvalRows(rows,projects:actionProjects,disabled:disabledSources)
        #if !STUDIO_TEST
        desktopApprovals.synchronize(projects:actionProjects,disabled:disabledSources,
                                     script:Cooperation.tool("codex_desktop_approvals"))
        displayRows=desktopApprovals.approvalRows(displayRows)
        #endif
        let unread = book.pendingConversations(rows)
        let meetingWaiting = (discussionFeed.status["confirmations"] as? [WorkRow])?.isEmpty==false
        let waiting = meetingWaiting || displayRows.contains { $0["state"] as? String == "waiting" }
        let approval = displayRows.contains { $0["state"] as? String == "waiting" && $0["waitingKind"] as? String == "approval" }
        let symbol = !issue.isEmpty ? "exclamationmark.triangle" : waiting ? "hand.raised.fill" : unread > 0 ? "envelope.badge.fill" : "cpu"
        // Meeting notes are public speeches from our own tool, independent
        // of the original private conversation and the persistent ledger.
        let visible=StudioFloor.visible(displayRows,since:max(launched,Date().timeIntervalSince1970-300),parcels:book.parcels)
        let report=away.json
        let errors=report?["errors"] as? [WorkRow] ?? []
        let relevant = Set((visible+errors).compactMap{$0["studio"] as? String} + book.parcels.compactMap(\.studio))
        var discussionStatus = discussionFeed.status
        let enabled=Set(collaborationProjects.compactMap{$0["studio"] as? String})
        var seen=Set<String>()
        let suggested:[[String:String]]=visible.compactMap { row in
            guard let key=row["studio"] as? String, !enabled.contains(key),
                  let path=folders[key], seen.insert(key).inserted else {return nil}
            let folder=URL(fileURLWithPath:path)
            return ["studio":key,"name":folder.lastPathComponent,"parent":folder.deletingLastPathComponent().lastPathComponent]
        }
        var collaborationStatus=collaboration.status
        collaborationStatus.merge(["projects":collaborationProjects,"suggested":Array(suggested.prefix(3)),
                                   "busy":configuring,"message":setupMessage]) {_,fresh in fresh}
        discussionStatus["collaboration"]=collaborationStatus
        discussionStatus["geminiModel"] = geminiSelection
        discussionStatus["geminiModelError"] = geminiSelection == nil
        var payload: [String:Any] = ["online":online,"notes":notes,"cindyBridge":cindyBridge,"disabledSources":disabledSources.sorted(),
            "projectAccess":actionProjects,
            "discussionStatus":discussionStatus,"names":names.filter{relevant.contains($0.key)},
            "prefs":preference,"project":URL(fileURLWithPath:project).lastPathComponent,
            "book":discussionFeed.decorate(book), "rows":visible.map(replies.decorate),"issue":issue,"warning":warning,"pinned":pinned]
        payload["storyReceipt"]=storyReceipt
        payload["away"]=report
        payload["codexDesktopApprovals"]=desktopApprovals.status
        #if !STUDIO_TEST
        payload["dispatches"]=dispatches.records
        #endif
        guard let data = try? JSONSerialization.data(withJSONObject:payload,options:[.sortedKeys]),
              data != lastSent else { return }
        lastSent = data
        status.button?.image = NSImage(systemSymbolName:symbol,accessibilityDescription:"打开霓虹工作室")
        status.button?.toolTip = approval ? "有请求等你审批" : meetingWaiting ? "有会议邀请等你确认" : waiting ? "有员工在等你" : unread > 0 ? "有 \(unread) 个对话待查收" : "霓虹工作室"
        NSApp.dockTile.badgeLabel = waiting ? "!" : unread > 0 ? String(unread) : nil
        web.callAsyncJavaScript("window.studioFeed(feed)",arguments:["feed":payload],in:nil,in:.page) { [weak self] result in
            if case .failure = result { self?.lastSent = Data() }
            else {
                self?.display.refreshRoster()
                if let saved=payload["book"] as? [String:Any] {self?.display.updateCompanion(book:saved,rows:visible)}
            }
        }
    }

    private var openingAntigravity=false
    private func finishJump(_ ok:Bool, source:String, message:String="") {
        web.callAsyncJavaScript("window.openResult(ok,source,message)",
            arguments:["ok":ok,"source":source,"message":message],in:nil,in:.page,completionHandler:nil)
    }
    private func openAntigravity(_ id:String,studio:String?) {
        guard !openingAntigravity else {return}
        openingAntigravity=true
        func finish(_ ok:Bool,_ message:String="") {
            DispatchQueue.main.async { [weak self] in
                self?.openingAntigravity=false
                self?.finishJump(ok,source:"antigravity",message:message)
            }
        }
        DispatchQueue.global(qos:.userInitiated).async {
            do {
                let target=try AntigravitySource().navigation(id:id)
                guard studio==nil || StudioFloor.folderID(target.folder)==studio,
                      let destination=AntigravityDestination(project:target.project,target:"antigravity:"+target.conversation)
                else {throw AntigravityStop.changed}
                DispatchQueue.main.async {
                    guard let url=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.antigravity") else {
                        finish(false,"未找到 Antigravity，请检查安装。");return
                    }
                    NSWorkspace.shared.openApplication(at:url,configuration:.init()) { app,error in
                        guard app != nil,error==nil else {finish(false,"未能打开 Antigravity。");return}
                        DispatchQueue.global(qos:.userInitiated).async {
                            do {
                                guard try AntigravitySource().navigation(id:id)==target else {throw AntigravityStop.changed}
                                try AntigravityNavigation.open(destination,window:AntigravityDesktop())
                                finish(true)
                            } catch {finish(false,(error as? AntigravityStop)?.reason ?? "无法定位原对话，请检查 Antigravity 的项目侧栏。")}
                        }
                    }
                }
            } catch {finish(false,(error as? AntigravityStop)?.reason ?? "未能在本机记录中定位原对话，请检查它是否已归档或移到其他项目。")}
        }
    }
    // Harness currently accepts dsh://open, without a session identifier.
    // Open the installed application directly, even if a browser host is running.
    private func openHarness(jump:Bool=false) {
        let workspace=NSWorkspace.shared
        let app=URL(fileURLWithPath:"/Applications/DeepSeek Harness.app")
        let id="com.deepseek.dsh"
        let installed=Bundle(url:app)?.bundleIdentifier==id ? app : workspace.urlForApplication(withBundleIdentifier:id)
        func finished(_ ok:Bool) {
            if jump { self.finishJump(ok,source:"deepseek") }
            else if !ok { self.web.evaluateJavaScript("window.toast('请检查 DeepSeek Harness 桌面版安装')") }
        }
        guard let installed else {finished(false);return}
        workspace.openApplication(at:installed,configuration:.init()) { running,error in
            let ok=running?.bundleIdentifier==id && error==nil
            DispatchQueue.main.async {finished(ok)}
        }
    }
    private func jump(_ key:String) {
        let (source,id)=StudioFloor.identity(key)
        let row=rows.first{ $0["id"] as? String==key && $0["guest"]==nil &&
            ($0["parent"] as? String=="" || source=="antigravity") }
        guard dispatches.known(key) || row != nil ||
            book.parcels.contains(where:{ $0.id == key }) else { finishJump(false,source:source); return }
        var ok=false
        switch source {
        case "codex":
            if UUID(uuidString:id) != nil, let url=URL(string:"codex://threads/"+id) {ok=NSWorkspace.shared.open(url)}
        case "cindy":
            if let url=reader.cindy.target(id:id) {ok=NSWorkspace.shared.open(url)}
        case "deepseek":openHarness(jump:true);return
        case "antigravity":
            openAntigravity(id,studio:row?["studio"] as? String ?? book.parcels.first{$0.id==key}?.studio)
            return
        default:break
        }
        finishJump(ok,source:source)
    }
    private func rejectPurchase(_ message:String) {
        // Reconcile a stale quote even when no new poll is pending.
        lastSent=Data()
        publish()
        web.callAsyncJavaScript("window.toast(message)",arguments:["message":message],
                                in:nil,in:.page,completionHandler:nil)
    }
    private func openCindyPackage() {
        if StudioPluginLifetime.managed {
            web.evaluateJavaScript("window.toast('完整插件已包含连接功能，请在 Cindy 中检查霓虹工作室插件的启用状态。')")
            if let app=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.xd.cindycn") {
                NSWorkspace.shared.openApplication(at:app,configuration:.init(),completionHandler:nil)
            }
            return
        }
        guard discussionFeed.status["cindyInitiator"] as? Bool != true ||
              discussionFeed.status["cindyDispatch"] as? Bool != true else {return}
        guard let url=Bundle.main.url(forResource:"NeonStudio",withExtension:"cindy"),
              let app=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.xd.cindycn")
        else { web.evaluateJavaScript("window.setupResult(false)");return }
        NSWorkspace.shared.open([url],withApplicationAt:app,configuration:.init()) { [weak self] target,_ in
            DispatchQueue.main.async { self?.web.evaluateJavaScript(target == nil ? "window.setupResult(false)" : "window.setupResult(true)") }
        }
    }
    private func configureProject(_ action:String,_ selection:String) {
        guard !configuring else { return }
        configuring=true
        projectSettingsRevision += 1
        setupMessage=""
        publish()
        DispatchQueue.global(qos:.userInitiated).async {
            let error=Cooperation.run("setup_project",args:[action,selection])
            let projects=Cooperation.installed()
            let collaborationProjects=Cooperation.collaborationProjects()
            DispatchQueue.main.async {
                self.configuring=false
                self.projectSettingsRevision += 1
                self.enabledProjects=projects
                self.collaborationProjects=collaborationProjects
                self.actionProjects=StudioProjects.manualProjects(legacy:projects)
                self.setupMessage=error.isEmpty ? (action=="install" ? "高级连接器已安装。首次更新请重载旧连接器，再单独开启项目协作。" : "项目连接器已移除。") : error
                self.publish()
            }
        }
    }
    private func chooseProject() {
        let picker=NSOpenPanel()
        picker.canChooseFiles=false
        picker.canChooseDirectories=true
        picker.allowsMultipleSelection=false
        picker.prompt="安装高级连接器"
        picker.message="选择一个可信项目，安装 Codex、Antigravity 的项目协作连接器。安装后仍需单独开启 AI 协作；任务监控无需此步骤。"
        picker.beginSheetModal(for:win) { [weak self] answer in
            if answer == .OK,let url=picker.url { self?.configureProject("install",url.path) }
        }
    }

    private func setManualProjectAccess(_ request:StudioManualAccess.Request) {
        guard !configuring,!locked,let owner=web.window,owner.isVisible,owner.attachedSheet==nil,
              let path=folders[request.studio] ?? StudioProjects.projectPath(studio:request.studio),
              StudioFloor.folderID(path)==request.studio,
              rows.contains(where:{$0["studio"] as? String==request.studio}) ||
                book.parcels.contains(where:{$0.studio==request.studio}) ||
                actionProjects.contains(where:{$0["studio"] as? String==request.studio}) else {
            web.callAsyncJavaScript("window.toast(message)",arguments:["message":"无法核对项目文件夹，请打开该项目的原对话，等工作室识别后再设置手动许可。"],in:nil,in:.page,completionHandler:nil)
            return
        }
        configuring=true;projectSettingsRevision+=1;publish()
        StudioManualAccess.present(project:path,allowed:request.allowed,window:owner) { [weak self] outcome in
            guard let self else {return}
            self.configuring=false;self.projectSettingsRevision+=1
            self.refreshActionProjects()
            self.publish()
            let message:String
            switch outcome {
            case .saved:message=request.allowed ? "已允许此项目手动交接与派工。核对交接单后可单独确认开工。":"已撤销此项目手动许可。已运行的任务不受强制中断。"
            case .cancelled:return
            case .failed(let error):message=error
            }
            self.web.callAsyncJavaScript("window.toast(message)",arguments:["message":message],in:nil,in:.page,completionHandler:nil)
        }
    }

    private func studioPage(_ url:URL?) -> Bool {
        guard let url,url.isFileURL, let root=Bundle.main.resourceURL else {return false}
        let page=root.appendingPathComponent("Web/index.html")
        return url.standardizedFileURL.path==page.path && page.resolvingSymlinksInPath().path==page.path
    }

    private func handoffSummaryPrompt() -> String? {
        guard let url=Bundle.main.url(forResource:"handoff_summary",withExtension:"json",subdirectory:"Discussion"),
              let bytes=try? Data(contentsOf:url),bytes.count<=12000,
              let value=try? JSONSerialization.jsonObject(with:bytes) as? WorkRow,
              let prompt=value["prompt"] as? String,prompt.hasPrefix("接手任务\n"),
              StudioHandoff.validText(prompt) else {return nil}
        return prompt
    }

    private func summaryInputPreview(_ input:[String:String]) -> NSScrollView {
        let scroll=NSScrollView(frame:NSRect(x:0,y:0,width:440,height:230))
        scroll.hasVerticalScroller=true
        scroll.borderType = .bezelBorder
        let text=NSTextView(frame:scroll.contentView.bounds)
        text.isEditable=false
        text.isSelectable=true
        text.isRichText=false
        text.font = .systemFont(ofSize:12)
        text.textContainerInset=NSSize(width:8,height:8)
        text.isVerticallyResizable=true
        text.isHorizontallyResizable=false
        text.autoresizingMask=[.width]
        text.maxSize=NSSize(width:CGFloat.greatestFiniteMagnitude,height:CGFloat.greatestFiniteMagnitude)
        text.textContainer?.containerSize=NSSize(width:scroll.contentSize.width,height:CGFloat.greatestFiniteMagnitude)
        text.textContainer?.widthTracksTextView=true
        text.string="本次要求\n"+(input["task"] ?? "")+"\n\n随附材料\n"+(input["materials"] ?? "")
        scroll.documentView=text
        return scroll
    }

    private func startDispatch(_ data:WorkRow,provider:DispatchProvider) {
        guard let requestId=data["requestId"] as? String,UUID(uuidString:requestId) != nil else {return}
        let notify:(WorkRow)->Void = { [weak self] event in
            guard let self,self.studioPage(self.web.url) else {return}
            var payload=event
            payload["requestId"]=requestId
            payload["source"]=provider.rawValue
            self.web.callAsyncJavaScript("window.codexDispatch.receive(result)",arguments:["result":payload],
                                         in:nil,in:.page,completionHandler:nil)
        }
        #if STUDIO_TEST
        notify(["state":"refused","error":"演练不启动真实任务。"])
        #else
        let invalid:WorkRow=["state":"refused","error":"请在项目档案室检查手动交接与派工许可，并确认 \(provider.title) 已连接、接手对话空闲。自动邀请授权不能代替手动许可。"]
        // Freeze the bundled prompt and incoming strings for this confirmation.
        // Later edits in WebKit cannot change the native request shown here.
        let isSummary=data["purpose"] as? String=="handoffSummary"
        let summaryPrompt=isSummary ? handoffSummaryPrompt():nil
        if isSummary {
            guard let summaryPrompt else {
                notify(["state":"refused","error":CodexDispatch.SummaryInputFailure.template.rawValue]);return
            }
            do {_ = try CodexDispatch.summaryRequestText(prompt:summaryPrompt,input:data["summaryInput"])}
            catch {
                notify(["state":"refused","error":error.localizedDescription]);return
            }
        }
        let summaryInput=isSummary ? data["summaryInput"] as? [String:String]:nil
        let profile=discussionFeed.status["cindyProfile"] as? String
        if provider == .cindy && (profile==nil || discussionFeed.status["cindyDispatch"] as? Bool != true) {
            notify(["state":"refused","error":"请在「本机连接」更新并启用 Cindy 的霓虹工作室插件，确认目标派工权限。"])
            return
        }
        func validate()->WorkRow? {
            self.refreshActionProjects()
            guard data["source"] as? String==provider.rawValue,!self.configuring,
                  !self.disabledSources.contains(provider.rawValue),!self.locked else {return nil}
            return CodexDispatch.request(data,desk:StudioHandoff(rows:self.rows,parcels:self.book.parcels),
                                         projects:self.actionProjects,summaryPrompt:summaryPrompt)
        }
        guard let owner=web.window,owner.isVisible,owner.attachedSheet==nil,let req=validate(),
              let target=req["target"] as? String,let studio=req["studio"] as? String,
              let text=req["text"] as? String else {notify(invalid);return}
        let alert=NSAlert()
        let projectName=names[studio] ?? String(studio.suffix(5))
        alert.messageText=isSummary ? "让原对话整理交接摘要？" : target.isEmpty ? "在「\(projectName)」新建 \(provider.title) 对话并开工？" :
            "在「\(projectName)」继续 \(provider.title) 对话 · \(target.suffix(5).uppercased())？"
        let summary=String(text.dropFirst("接手任务\n".count).prefix(while:{!$0.isNewline}))
        alert.informativeText=(isSummary ? "项目：\(projectName)\n来源：\(provider.title) 对话 · \(target.suffix(5).uppercased())\n\n本次要求和随附材料将发送给来源平台 \(provider.title)，结合原对话当前可见的上下文整理目标、进度和注意事项。请核对下方材料快照。摘要生成后先供你核对，不会自动交给接手人。原对话可能已有历史压缩，摘要会注明缺失或不确定的背景。" : String(summary.prefix(80))+(summary.count>80 ? "…" : "")) +
            "\n\n"+provider.confirmation(new:target.isEmpty)
        if let summaryInput,summaryInput.values.contains(where:{!$0.isEmpty}) {
            alert.accessoryView=summaryInputPreview(summaryInput)
        } else if isSummary {
            alert.informativeText=alert.informativeText.replacingOccurrences(of:"请核对下方材料快照。",with:"本次没有新增要求或随附材料。")
        }
        alert.addButton(withTitle:isSummary ? "确认整理":"确认开工")
        alert.addButton(withTitle:"取消").keyEquivalent="\u{1b}"
        alert.beginSheetModal(for:owner) { [weak self] choice in
            guard let self else {return}
            guard choice == .alertFirstButtonReturn else {notify(["state":"cancelled"]);return}
            guard self.studioPage(self.web.url),validate() != nil else {notify(invalid);return}
            if provider == .antigravity && !AntigravityDesktop.requestAccess() {
                notify(["state":"refused","error":"请在系统设置 → 隐私与安全性 → 辅助功能中允许「霓虹工作室」，再点开工。本次未发送。"])
                return
            }
            var work=req
            if provider == .cindy {
                guard let profile,let account=self.cindyModels.dispatchOwner(profile:profile) else {
                    notify(["state":"refused","error":"Cindy 账号或插件连接已变化，请重新选择接手人。"])
                    return
                }
                work["cindyOwner"]=account
            }
            guard self.dispatches.reserve(req) else {
                notify(["state":"refused","error":CodexDispatch.busy]);return
            }
            let approvalChannel=self.dispatches.openApprovalChannel(requestId)
            self.publish()
            let script=Cooperation.tool(provider.helper)
            DispatchQueue.global(qos:.userInitiated).async { [work] in
                let receive:(WorkRow)->Void = { event in
                    DispatchQueue.main.async {
                        if let state=event["state"] as? String,["approval","approvalResolved"].contains(state) {
                            guard self.dispatches.acceptApproval(event,id:requestId) else {return}
                            if state=="approvalResolved",let aid=event["approvalId"] as? String,
                               let status=event["status"] as? String,self.studioPage(self.web.url) {
                                self.web.callAsyncJavaScript("window.studioApprovalResult(dispatchId,approvalId,status)",
                                    arguments:["dispatchId":requestId,"approvalId":aid,"status":status],
                                    in:nil,in:.page,completionHandler:nil)
                            }
                            self.publish()
                            return
                        }
                        guard let ticket=self.dispatches.accept(event,id:requestId) else {return}
                        if ticket.state=="started" {
                            var next=self.book
                            if next.trackDispatchStart(ticket.threadId,turn:ticket.turnId,provider:ticket.provider) {self.commit(next)}
                        }
                        var payload=ticket.json
                        payload["error"]=event["error"]
                        notify(payload)
                        self.publish()
                        self.poll()
                    }
                }
                if provider == .antigravity {
                    AntigravityDispatch.run(work,script:script,window:AntigravityDesktop(),authorized:{
                        DispatchQueue.main.sync {
                            self.studioPage(self.web.url) && self.suspended.isEmpty && validate() != nil
                        }
                    },onEvent:receive)
                } else {
                    CodexDispatch.run(work,script:script,channel:approvalChannel,onEvent:receive)
                }
            }
        }
        #endif
    }

    private func handoff(_ op:String,_ data:WorkRow) {
        guard let token=data["token"] as? String,!token.isEmpty,token.utf8.count<=128 else {return}
        refreshActionProjects()
        let respond: (WorkRow)->Void = { [weak self] result in
            guard let self, self.studioPage(self.web.url) else {return}
            var response=result
            response["token"]=token
            self.web.callAsyncJavaScript("window.studioHandoff.receive(resp)",arguments:["resp":response],
                                         in:nil,in:.page,completionHandler:nil)
        }
        let copy: (String)->Void = { text in
            let board=NSPasteboard.general
            board.clearContents()
            respond(board.setString(text,forType:.string) ? ["ok":true] : StudioHandoff.error("无法复制，请重试。"))
        }
        let studio=data["studio"] as? String ?? "", ticket=data["ticket"] as? String ?? ""
        let invalid=StudioHandoff.error("请检查项目、收件人和交接内容后再试。")
        let desk=StudioHandoff(rows:rows,parcels:book.parcels)
        let request: WorkRow
        switch op {
        case "catalog":
            guard let keys=data["keys"] as? [String] else {return respond(invalid)}
            let snapshot: (StudioController)->ProfileCatalog? = { controller in
                let ledger=StudioHandoff(rows:controller.rows,parcels:controller.book.parcels)
                let since=max(controller.launched,Date().timeIntervalSince1970-300)
                return ProfileCatalog(studio:studio,keys:keys,
                    visible:StudioFloor.visible(ledger.rows,since:since,parcels:ledger.parcels),
                    desk:ledger,disabled:controller.disabledSources,taskSpeech:controller.taskSpeech)
            }
            guard let page=snapshot(self) else {return respond(invalid)}
            guard page.entries.contains(where:\.readFinal) else {
                return respond(["ok":true,"items":page.items{ _ in nil }])
            }
            guard ProfileCatalog.queue.operationCount<4 else {
                return respond(StudioHandoff.error("档案室正在查找其他资料，稍后再试。"))
            }
            let projectFolder=project
            let expires=ProcessInfo.processInfo.systemUptime+12
            ProfileCatalog.queue.addOperation { [weak self] in
                // A queued request may predate a change in reading consent.
                let authorized=DispatchQueue.main.sync { [weak self] in
                    guard let self,let fresh=snapshot(self),!self.locked else {return false}
                    return page.entries.filter(\.readFinal).allSatisfy(fresh.entries.contains)
                }
                let items=authorized ? page.load(project:projectFolder,expires:expires) : []
                DispatchQueue.main.async { [weak self] in
                    guard let self,let fresh=snapshot(self),!self.locked else {return respond(invalid)}
                    // A provider may have been disconnected, a foreground
                    // turn resumed or an archive removed during the read.
                    let kept=Set(page.entries.filter(fresh.entries.contains).map(\.key))
                    respond(["ok":true,"items":items.filter{kept.contains($0["key"] as? String ?? "")}])
                }
            }
            return
        case "label":
            var next=book
            guard let key=data["key"] as? String, let label=data["label"] as? String,
                  next.labelDelivery(key,studio:studio,label:label),commit(next) else {
                return respond(StudioHandoff.error("档案名未保存，请检查长度和存档权限。"))
            }
            publish()
            return respond(["ok":true])
        case "summaryRead":
            guard let requestId=data["requestId"] as? String else {return respond(invalid)}
            func authorized() -> CodexDispatch.Ticket? {
                self.refreshActionProjects()
                guard !self.locked,StudioHandoff.enabled(studio,in:self.actionProjects),
                      let ticket=self.dispatches.completedSummary(requestId:requestId,studio:studio),
                      !self.disabledSources.contains(ticket.provider.rawValue),
                      StudioHandoff(rows:self.rows,parcels:self.book.parcels).member(ticket.from,studio:studio)
                else {return nil}
                return ticket
            }
            guard let ticket=authorized() else {return respond(invalid)}
            let source=reader
            queue.async {
                var folder=""
                let body=source.read(ticket.threadId,turn:ticket.turnId,projectFolder:{folder=$0})
                let text=StudioHandoff.summaryText(body,folder:folder,studio:studio)
                DispatchQueue.main.async {
                    guard authorized() != nil else {return respond(invalid)}
                    if let text {respond(["ok":true,"text":text,"at":ticket.at])}
                    else {respond(StudioHandoff.error("无法完整读取这次交接摘要，请打开来源对话核对。不会用最新回复或短摘录替代。"))}
                }
            }
            return
        case "read":
            guard let key=data["key"] as? String, let parcel=desk.delivery(studio:studio,key:key) else {return respond(invalid)}
            let source=reader
            queue.async {
                var folder=""
                let body=source.read(parcel.id,turn:parcel.turn,projectFolder:{folder=$0})
                let text=StudioHandoff.excerpt(body,folder:folder,studio:studio)
                DispatchQueue.main.async {
                    if let text {respond(["ok":true,"text":text])}
                    else {respond(StudioHandoff.error("这份交付没有可提取的最终回复。"))}
                }
            }
            return
        case "put":
            guard !configuring, let item=desk.submission(data,projects:actionProjects) else {return respond(invalid)}
            request=item
        case "list": request=["op":"list"]
        case "ticket","cancel":
            guard StudioHandoff.validTicket(ticket) else {return respond(invalid)}
            request=op=="ticket" ? ["op":"list"] : ["op":"cancel","ticket":ticket]
        case "copy":
            guard let text=data["text"] as? String, StudioHandoff.validText(text) else {return respond(invalid)}
            return copy(text)
        case "open":
            guard let id=data["target"] as? String,!id.isEmpty,
                  rows.contains(where:{$0["id"] as? String==id && $0["parent"] as? String=="" && $0["guest"]==nil})
                    || book.parcels.contains(where:{$0.id==id}) else {return respond(invalid)}
            jump(id) // openResult reports the platform's actual jump capability.
            return respond(["ok":true])
        default: return respond(invalid)
        }
        handoffQueue.async { [weak self] in
            if op=="put", !StudioHandoff.enabled(studio,in:StudioProjects.manualProjects(legacy:Cooperation.installed())) {
                DispatchQueue.main.async { respond(StudioHandoff.error("项目协作未开启，可以先复制交接稿。")) }
                return
            }
            let result=StudioHandoff.exchange(request,script:Cooperation.tool("handoffs"))
            if op=="ticket", let items=result["items"] as? [WorkRow] {
                let command=StudioHandoff.instruction(ticket,items:items,projects:StudioProjects.manualProjects(legacy:Cooperation.installed()))
                DispatchQueue.main.async {
                    guard let self,self.studioPage(self.web.url) else {return}
                    if let command {copy(command)}
                    else {respond(StudioHandoff.error("无法复制，请检查项目是否已启用、交接单是否仍待领取。"))}
                }
            } else {
                DispatchQueue.main.async {respond(result)}
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController,didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.request.url?.isFileURL == true,
              let data = message.body as? [String:Any], let action = data["action"] as? String else { return }
        if let provider=DispatchProvider.allCases.first(where:{$0.action==action}) {
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            startDispatch(data,provider:provider)
            return
        }
        let value = data["value"] as? String ?? ""
        var next = book
        switch action {
        case "storyAction":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            let result=next.storyAction(value)
            let request=(try? JSONSerialization.jsonObject(with:Data(value.utf8))) as? [String:Any] ?? [:]
            var status=result.rawValue,detail=""
            if result == .updated && !commit(next) {
                status="saveFailed";detail="故事进度未保存，请重试。已拥有内容不会被回收。"
            } else if result == .stale {detail="故事进度已更新，请从当前场景继续。"}
            else if result == .invalid {detail="这一步的信息不完整，请重新选择。"}
            else if result == .unavailable {
                detail=(request["op"] as? String)=="begin" ? "尚未满足这一幕的解锁条件，先攒积分或在商店解锁对应设施吧。" : "请先完成当前场景中的摆放或合影，再收好这一幕。"
            }
            storyRevision+=1
            storyReceipt=["revision":storyRevision,"op":request["op"] as? String ?? "",
                          "chapter":request["chapter"] as? Int ?? 0,"step":request["step"] as? Int ?? 0,
                          "status":status,"message":detail]
            lastSent=Data()
        case "playMemory":
            // Only the shop key, badge number and two story masks are persisted.
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url),
                  value.utf8.count<=48,
                  value.range(of:#"\A(?:cafe|cat|pond|games|spa|scope|grill|roof)?\.[0-9]{1,16}\.[0-9]{1,2}\.[0-9]{1,2}\z"#,options:.regularExpression) != nil else {return}
            playMemory=value
            #if !STUDIO_TEST
            UserDefaults.standard.set(value,forKey:"studioPlayV1")
            #endif
            return
        case "handoff":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            handoff(value,data)
            return
        case "ready":
            display.dismissRequest()
            display.syncControls()
            isReady = true; lastSent = Data(); syncUsage("local")
            StudioPluginLifetime.ready()
            openPendingGuide()
        case "guideSeen":
            #if STUDIO_TEST
            guideSeen=true
            #else
            UserDefaults.standard.set(true,forKey:"studioGuideSeen")
            #endif
        case "onboardingSeen":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url),
                  Self.onboardingKeys.contains(value),!onboardingSeen.contains(value) else {return}
            #if STUDIO_TEST
            onboardingSeen.insert(value)
            #else
            var seen=onboardingSeen
            seen.insert(value)
            UserDefaults.standard.set(seen.sorted(),forKey:"studioOnboardingSeenV1")
            #endif
        case "displayMenu": DispatchQueue.main.async { [weak self] in self?.display.popUp() }
        case "returnDesktop": hideStudio()
        case "dismissRequest": display.dismissRequest()
        case "pin": win.level = pinned ? .normal : .floating;syncDesktopVisibility()
        case "buy": if next.buyLamp(value) { commit(next) }
        case "buildRoom":
            switch next.buildRoom(value) {
            case .built:
                guard commit(next) else { return rejectPurchase("扩建未保存，未扣积分") }
            case .alreadyOwned: lastSent=Data()
            case .invalid: return rejectPurchase("找不到这间房，未扣积分")
            case .storyLocked: return rejectPurchase("这间房需要完成故事任务解锁，不能直接购买")
            case .insufficientCredits(let price): return rejectPurchase("积分不足，扩建需要 \(price) 积分")
            }
        case "lifeChange":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            switch next.lifeChange(value) {
            case .updated:
                guard commit(next) else {return rejectPurchase("未能保存这次更改，未扣积分")}
            case .unchanged: lastSent=Data()
            case .catRequired: return rejectPurchase("请先购买猫窝，再迎接新的猫咪")
            case .locked: return rejectPurchase("还没解锁，先去商店看看吧")
            case .full: return rejectPurchase("这里已经有三只猫咪，请先收回一只")
            case .invalid: return rejectPurchase("选项或价格已变化，请重新选择。未扣积分")
            case .insufficientCredits(let price): return rejectPurchase("积分不足，解锁需要 \(price) 积分")
            }
        case "arrangeDeck", "arrangeRoom", "placeFreely", "furnish", "upgradeFloor":
            let result:StudioBook.FloorUpgrade
            switch action {
            case "placeFreely": result=next.placeFreely(value)
            case "arrangeRoom": result=next.arrangeRoom(value)
            case "arrangeDeck": result=next.arrangeDeck(value)
            case "furnish": result=next.furnish(value)
            default: result=next.upgradeFloor(value)
            }
            switch result {
            case .upgraded:
                guard commit(next) else { return rejectPurchase("装修未保存，未扣积分") }
            case .locked: return rejectPurchase("请先解锁这一层，再购买装修")
            case .storyLocked: return rejectPurchase("这件物品需要完成故事任务解锁，不能直接购买")
            case .stale: return rejectPurchase("摆放位置或库存已更新，请重新选择。本次未扣积分")
            case .invalid: return rejectPurchase("装修报价有误，未扣积分")
            case .insufficientCredits(let price): return rejectPurchase("积分不足，装修需要 \(price) 积分")
            }
        case "autoBreak":
            switch next.setAutoBreak(value) {
            case .updated:
                guard commit(next) else { return rejectPurchase("自动休息设置未保存，请稍后再试") }
            case .unchanged: lastSent=Data()
            case .invalid: return rejectPurchase("请重新选择自动休息设置")
            }
        case "claimDailyTask":
            switch next.claimDailyTask(value) {
            case .claimed:
                guard commit(next) else { return rejectPurchase("今日手账未保存，请稍后再试") }
            case .alreadyClaimed: lastSent=Data()
            case .requirementNotMet: return rejectPurchase("今天先完成一次真实交付，再来领取这项奖励吧")
            case .invalid: return rejectPurchase("手账条目无效")
            }
        case "claimTrophy":
            switch next.claimTrophy(value) {
            case .claimed:
                guard commit(next) else { return rejectPurchase("奖杯奖励未保存，请稍后再试") }
            case .alreadyClaimed: lastSent=Data()
            case .locked: return rejectPurchase("还没有达到这枚奖杯的解锁条件")
            case .invalid: return rejectPurchase("奖杯条目无效")
            }
        case "deletePhoto":
            switch next.deletePhoto(value) {
            case .removed:
                guard commit(next) else { return rejectPurchase("合影未能删除，请稍后再试") }
            case .protected: return rejectPurchase("当前故事正需要这张足汤合影，完成这一幕后再整理吧")
            case .notFound: lastSent=Data()
            }
        case "bond", "collectPhoto":
            // Recheck the latest task snapshot in case an invitation was
            // chosen just as either employee received a new assignment.
            var busy=Set<String>()
            for row in rows where StudioFloor.active(row) {
                if let id=row["id"] as? String { busy.insert(id) }
                if let parent=row["parent"] as? String, !parent.isEmpty { busy.insert(parent) }
            }
            if action=="collectPhoto" {
                switch next.collectPhoto(value,busy:busy) {
                case .saved:
                    guard commit(next) else { return rejectPurchase("合影未保存，请检查存档目录权限") }
                case .duplicate: lastSent=Data()
                case .unavailable: return rejectPurchase("搭档状态已变，这次合影没有入柜")
                case .invalid: return rejectPurchase("合影信息不完整，未能入柜")
                }
                break
            }
            switch next.bond(value,busy:busy) {
            case .updated:
                guard commit(next) else { return rejectPurchase("没能保存这次活动，请稍后再试") }
            case .replay: lastSent=Data()
            case .roomRequired: return rejectPurchase("请先扩建这间房")
            case .unavailable: return rejectPurchase("请重新选择两位空闲同事")
            case .invalid: return rejectPurchase("活动信息有误，请重新选择")
            }
        case "catName":
            switch next.renameCat(value) {
            case .updated:
                guard commit(next) else { return rejectPurchase("猫咪名字未保存，请稍后再试") }
                lastSent=Data()
            case .catRequired: return rejectPurchase("请先购入猫窝，再给猫咪起名")
            case .invalid: return rejectPurchase("请填写 1 至 8 个可见字符，避开控制字符和特殊符号")
            }
        case "leisure":
            switch next.updateLeisure(value) {
            case .updated:
                guard commit(next) else { return rejectPurchase("布置未保存，未扣积分") }
            case .alreadyOwned: return rejectPurchase("已购入，无需重复购买")
            case .gardenRequired: return rejectPurchase("请先购入锦鲤池，再切换庭院风格")
            case .storyLocked: return rejectPurchase("这项设施需要完成故事任务解锁，不能直接购买")
            case .invalid: return rejectPurchase("布置信息有误，未扣积分")
            case .insufficientCredits(let price): return rejectPurchase("积分不足，购买需要 \(price) 积分")
            }
        case "selectDesks":
            guard next.selectDesks(value) else { return rejectPurchase("工区数量已变动，请重新选择") }
            guard commit(next) else { return rejectPurchase("工区设置未保存，请重试") }
        case "expandDesks":
            let rejection:String?
            switch next.expandDesks(value) {
            case .expanded: rejection=commit(next) ? nil : "扩建未保存，未扣积分"
            case .unknownStudio: rejection="找不到这间工作室，未扣积分"
            case .invalid: rejection="工位信息有误，未扣积分"
            case .stale: rejection="工位数已更新，本次未扣积分"
            case .insufficientCredits: rejection="积分不足，扩建需要 \(StudioBook.deskPrice) 积分"
            }
            if let rejection { return rejectPurchase(rejection) }
        case "theme":
            let parts=value.split(separator:"/")
            if parts.count==2,let style=Int(parts[1]),next.restyle(String(parts[0]),theme:style){ commit(next) }
        case "read": if next.sign(value), commit(next) { updateAway() }
        case "archive": if next.archive(value), commit(next) { updateAway() }
        case "saveReceiptPng", "copyReceiptPng":
            guard message.webView===web, message.frameInfo.isMainFrame,
                  let comma=value.firstIndex(of:","), value.hasPrefix("data:image/png;base64,"),
                  let pngData=Data(base64Encoded:String(value[value.index(after:comma)...])),
                  pngData.count<=4_000_000, let img=NSImage(data:pngData) else {
                web.callAsyncJavaScript("window.receiptResult?.(false,'小票图片生成失败')",in:nil,in:.page,completionHandler:nil)
                return
            }
            if action=="copyReceiptPng" {
                let pb=NSPasteboard.general
                pb.clearContents()
                let ok=pb.writeObjects([img])
                web.callAsyncJavaScript("window.receiptResult?.(ok,msg)",
                    arguments:["ok":ok,"msg":ok ? "已复制收工小票到剪贴板" : "复制失败，请尝试保存为图片"],
                    in:nil,in:.page,completionHandler:nil)
                return
            }
            let panel=NSSavePanel()
            panel.allowedContentTypes=[.png]
            panel.nameFieldStringValue=(data["name"] as? String ?? "霓虹工作室-收工小票.png")
            let done:(NSApplication.ModalResponse)->Void = { response in
                guard response == .OK, let dest=panel.url else { return }
                do {
                    try pngData.write(to:dest,options:.atomic)
                    self.web.callAsyncJavaScript("window.receiptResult?.(true,'收工小票已保存为图片')",in:nil,in:.page,completionHandler:nil)
                } catch {
                    self.web.callAsyncJavaScript("window.receiptResult?.(false,'保存失败，请检查目标文件夹权限')",in:nil,in:.page,completionHandler:nil)
                }
            }
            if let win=web.window { panel.beginSheetModal(for:win,completionHandler:done) }
            else { done(panel.runModal()) }
            return
        case "dismissAway": away.dismiss(value)
        case "open": jump(value); return
        case "requestQuestions":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url),
                  let nonce=data["token"] as? Int, let at=data["at"] as? Double,
                  let ref=data["ref"] as? String,
                  let q=replies.question(rows,key:value,at:at,ref:ref) else {return}
            // Read only after the task is opened. The desktop roster and
            // periodic feed contain neither question text nor answer choices.
            let source=reader.dialogue
            questionQueue.async { [weak self] in
                let questions=source.questions(id:q.thread,turn:q.turn,item:q.item)
                DispatchQueue.main.async { [weak self] in
                    guard let self,self.studioPage(self.web.url),
                          self.replies.question(self.rows,key:value,at:at,ref:ref) != nil else {return}
                    self.web.callAsyncJavaScript("window.studioQuestions(token,ref,questions)",
                        arguments:["token":nonce,"ref":ref,"questions":questions],
                        in:nil,in:.page,completionHandler:nil)
                }
            }
            return
        case "decideApproval":
            guard message.webView===web,message.frameInfo.isMainFrame,
                  studioPage(message.frameInfo.request.url),studioPage(web.url),
                  let id=data["dispatchId"] as? String,let aid=data["approvalId"] as? String else {return}
            refreshActionProjects()
            let available=web.window?.isVisible==true && !locked && !configuring && suspended.isEmpty
            let outcome=available ? (desktopApprovals.contains(id) ?
                desktopApprovals.decide(data,projects:actionProjects,disabled:disabledSources) :
                dispatches.decideApproval(data,projects:actionProjects,disabled:disabledSources)) : "failed"
            web.callAsyncJavaScript("window.studioApprovalResult(dispatchId,approvalId,status)",
                arguments:["dispatchId":id,"approvalId":aid,"status":outcome],
                in:nil,in:.page,completionHandler:nil)
            publish()
            return
        case "sendAnswer":
            guard data["kind"] as? String == "input", let at = data["at"] as? Double,
                  let id = data["replyID"] as? String, let answer = data["draft"] as? String else { return }
            refreshActionProjects()
            guard let row=rows.first(where:{ ($0["id"] as? String ?? "")+"/"+($0["turn"] as? String ?? "")==value }),
                  let studio=row["studio"] as? String,StudioHandoff.enabled(studio,in:actionProjects) else {
                web.callAsyncJavaScript("window.studioAnswerResult(key,at,status,replyID)",
                    arguments:["key":value,"at":at,"status":"stale","replyID":id],in:nil,in:.page,completionHandler:nil)
                publish()
                return
            }
            replies.send(rows,key:value,at:at,id:id,answer:answer,script:Cooperation.tool("replies")) { [weak self] result in
                self?.web.callAsyncJavaScript("window.studioAnswerResult(key,at,status,replyID)",
                    arguments:["key":value,"at":at,"status":result,"replyID":id],in:nil,in:.page,completionHandler:nil)
                self?.publish()
                self?.poll()
            }
            publish()
            return
        case "openRequest":
            // The separate manual fallback copies only on an explicit action.
            guard let at = data["at"] as? Double, let kind = data["kind"] as? String,
                  let target = StudioFloor.requestTarget(rows, key:value, at:at, kind:kind)
            else {
                web.evaluateJavaScript("window.toast('请求已更新，请查看最新提醒')")
                poll()
                return
            }
            if let draft = data["draft"] as? String {
                guard kind == "input", !draft.isEmpty, draft.utf8.count <= 128*1024 else { return }
                let board = NSPasteboard.general
                board.clearContents()
                guard board.setString(draft, forType:.string) else {
                    web.evaluateJavaScript("window.toast('复制失败，请选中草稿手动复制')")
                    return
                }
            }
            jump(target)
            return
        case "answerInvitation":
            web.evaluateJavaScript("window.toast('旧会议确认已失效；新版会议会单独请求确认。')")
            return
        case "discussionPause","setInvitation","setStrategy":
            web.evaluateJavaScript("window.toast('请在对应项目的 AI 协作设置中修改。')")
            return
        case "geminiModels":
            loadGeminiList()
            return
        case "geminiModel":
            guard let model = data["value"] as? String, !fetchingModels,
                  model.isEmpty || discussionFeed.status["gemini"] as? Bool == true
            else { sendGeminiList(error:"请刷新型号后重试。"); return }
            do {
                try modelStore.save(model, from:geminiList)
                geminiSelection = model
                publish()
                sendGeminiList(saved:true)
            } catch { sendGeminiList(error:"未能保存，请检查设置文件或刷新型号。") }
            return
        case "deepseekOpen":
            openHarness()
            return
        case "geminiLogin":
            guard let url=Bundle.main.url(forResource:"Gemini登录",withExtension:"command"),
                  NSWorkspace.shared.open(url) else {
                web.evaluateJavaScript("window.toast('请在 Demo/Discussion 里双击 Gemini登录.command')")
                return
            }
            cliChecked=nil
            cliQuota=nil
            return
        case "cindyModels":requestCindyList("list");return
        case "cindyModel":requestCindyList("choose",value:value);return
        case "cindyPick":requestCindyList("pick");return
        case "showCindyPackage":
            if StudioPluginLifetime.managed { openCindyPackage(); return }
            if let package=Bundle.main.url(forResource:"NeonStudio",withExtension:"cindy") {
                NSWorkspace.shared.activateFileViewerSelecting([package])
            }
            return
        case "showCodexApprovalLauncher":
            guard message.webView===web,message.frameInfo.isMainFrame,
                  studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            if let launcher=Bundle.main.url(forResource:"Codex审批连接启动",withExtension:"command") {
                NSWorkspace.shared.activateFileViewerSelecting([launcher])
            }
            return
        case "cindySetup":openCindyPackage();return
        case "setManualProjectAccess":
            guard message.webView===web,message.frameInfo.isMainFrame,
                  studioPage(message.frameInfo.request.url),studioPage(web.url),
                  let request=StudioManualAccess.Request.parse(value) else {return}
            setManualProjectAccess(request)
            return
        case "installProjectConnector","enableProject":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url) else {return}
            if value.isEmpty {chooseProject()}
            else if collaborationProjects.contains(where:{$0["id"] as? String==value}) {configureProject("install",value)}
            else if let path=folders[value], StudioFloor.folderID(path)==value,
                    rows.contains(where:{$0["studio"] as? String==value}) {
                configureProject("install",path)
            }
            return
        case "removeProjectConnector","disableProject":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url),
                  let row=collaborationProjects.first(where:{$0["id"] as? String==value}),let studio=row["studio"] as? String else {return}
            collaboration.revoke(studio);configureProject("uninstall",value)
            return
        case "setProjectCollaboration":
            guard message.webView===web,studioPage(message.frameInfo.request.url),studioPage(web.url),!configuring,
                  value.utf8.count<=65536,let bytes=value.data(using:.utf8),
                  let body=try? JSONSerialization.jsonObject(with:bytes) as? WorkRow,
                  let id=body["id"] as? String,let settings=body["settings"] as? WorkRow,
                  let row=collaborationProjects.first(where:{$0["id"] as? String==id}),let studio=row["studio"] as? String else {return}
            collaboration.revoke(studio);configuring=true;projectSettingsRevision+=1
            setupMessage="";publish()
            discussionQueue.async { [weak self] in
                let error=Cooperation.setPolicy(id,settings:settings)
                let projects=Cooperation.collaborationProjects()
                DispatchQueue.main.async { [weak self] in
                    guard let self else {return}
                    self.projectSettingsRevision+=1;self.configuring=false
                    self.collaborationProjects=projects
                    self.collaboration.observe(self.latestPlatformRows,projects:projects,sampledAt:self.latestPlatformRowsAt)
                    self.setupMessage=error.isEmpty ? "项目协作设置已保存。当前进行中的轮次不会获得新授权；准备好后的新轮次生效。":error
                    self.publish()
                }
            }
            return
        case "follow":
            guard let parcel=book.parcels.first(where: { $0.key==value }) else {
                let id=String(value.prefix { $0 != "/" })
                finishJump(false,source:StudioFloor.identity(id).source)
                return
            }
            jump(parcel.id)
            return
        case "cute":
            UserDefaults.standard.set(value == "yes",forKey:"cuteCrew")
        case "quick":
            UserDefaults.standard.set(value == "yes",forKey:"quickMotion")
        case "taskSpeech":
            UserDefaults.standard.set(value == "yes",forKey:"taskSpeech")
            if !taskSpeech {
                for index in rows.indices {rows[index].removeValue(forKey:"taskFocus")}
            }
            poll()
        case "copyMarkdown":
            guard !value.isEmpty, value.utf8.count <= 2*1024*1024 else { return }
            let pasteboard = NSPasteboard.general
            pasteboard.clearContents()
            let copied = pasteboard.setString(value, forType:.string)
            web.evaluateJavaScript(copied ? "window.toast('已复制到剪贴板')" : "window.toast('请选中文字后复制')")
            return
        case "previewFile","revealFile":
            guard let token=data["token"] as? Int, token==pictureTurn,
                  let item=previewFiles.first(where:{$0.id==value}) else {return}
            if !DeliveryPreview.show(item,in:win,reveal:action=="revealFile") {
                web.evaluateJavaScript("window.toast('文件已移动或更新，请重新读取交付')")
            }
            return
        case "videoPoster","playVideo":
            guard let token=data["token"] as? Int,token==pictureTurn,
                  let movie=pictures.files[value],movie.isVideo else {return}
            if action=="videoPoster" {video.poster(movie,id:value,token:token,in:web)}
            else {video.play(movie,in:web)}
            return
        case "closeVideo":
            video.close()
            return
        case "releasePictures":
            if let token=data["token"] as? Int, token==pictureTurn {
                video.select("")
                previewFiles.removeAll()
                DeliveryPreview.dismiss()
                pictureTurn=nil
                pictures=ConversationPictures()
            }
            return
        case "conversationPicture":
            guard let token=data["token"] as? Int, pictureTurn == token,
                  let picture=pictures.files[value],!picture.isVideo,let large=data["large"] as? Bool else {return}
            pictureQueue.async { [weak self] in
                let result = try? picture.render(large:large)
                DispatchQueue.main.async { [weak self] in
                    guard let self, self.pictureTurn == token else {return}
                    let payload:[String:Any] = ["token":token,"id":value,"large":large,
                        "src":result?.dataURL ?? "","w":result?.width ?? 0,"h":result?.height ?? 0]
                    self.web.callAsyncJavaScript("window.chatPictures.receive(payload)",
                        arguments:["payload":payload],in:nil,in:.page,completionHandler:nil)
                }
            }
            return
        case "dialogue":
            guard let nonce = data["token"] as? Int else { return }
            let pair = value.split(separator:"/",maxSplits:1).map(String.init)
            guard pair.count==2 else { return }
            let id=pair[0],turn=pair[1]
            let parcel = book.parcels.first { $0.key == value }
            let permitted = parcel != nil || StudioFloor.visible(rows,since:max(launched,Date().timeIntervalSince1970-300),parcels:book.parcels).contains { $0["id"] as? String == id && $0["turn"] as? String == turn }
            let deliveryStudio = parcel?.studio
            previewFiles.removeAll()
            DeliveryPreview.dismiss()
            video.select(value)
            pictureTurn=nonce
            pictures=ConversationPictures()
            #if STUDIO_TEST
            if CommandLine.arguments.contains("--videos") {
                var body=videoFixture()
                let folder=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(".build/video-sample")
                pictures.attach(to:&body,project:folder.path)
                web.callAsyncJavaScript("window.studioDialogue(token,body)",arguments:["token":nonce,"body":body],
                                        in:nil,in:.page,completionHandler:nil)
                return
            }
            if CommandLine.arguments.contains("--pictures") {
                var body=pictureFixture()
                pictures.attach(to:&body,project:Bundle.main.resourceURL!.appendingPathComponent("Web").path)
                web.callAsyncJavaScript("window.studioDialogue(token,body)",arguments:["token":nonce,"body":body],
                                        in:nil,in:.page,completionHandler:nil)
                return
            }
            #endif
            let source = reader
            queue.async { [weak self] in
                var folder=""
                let read = { source.read(id,turn:turn,projectFolder:{folder=$0}) }
                var body:WorkRow?
                if permitted {
                    #if STUDIO_TEST
                    if CommandLine.arguments.contains("--one") {
                        folder=Bundle.main.resourceURL!.appendingPathComponent("Web").path
                        body=pictureFixture()
                    } else { body=read() }
                    #else
                    body=read()
                    #endif
                }
                var pictures=ConversationPictures()
                var files=[DeliveryPreview.Item]()
                if var content=body {
                    if let deliveryStudio, folder.hasPrefix("/"), StudioFloor.folderID(folder)==deliveryStudio {
                        files=DeliveryPreview.candidates(body:content,project:folder)
                        if !files.isEmpty {content["previews"]=files.map(\.payload)}
                    }
                    pictures.attach(to:&content,project:folder)
                    body=content
                }
                DispatchQueue.main.async { [weak self,body,pictures,files] in
                    guard self?.pictureTurn==nonce else {return}
                    self?.pictures=pictures
                    self?.previewFiles=files
                    // Pass the original text as structured data, never interpolated JavaScript.
                    self?.web.callAsyncJavaScript("window.studioDialogue(token,body)",
                        arguments:["token":nonce,"body":body ?? ["unavailable":true]],
                        in:nil, in:.page, completionHandler:nil)
                }
            }
            return
        case "usage":
            #if STUDIO_TEST
            if CommandLine.arguments.contains("--usage") {return}
            #endif
            guard ["open","refresh","local"].contains(value) else {return}
            syncUsage(value)
            return
        case "connectSource","disconnectSource":
            guard ["codex","antigravity","cindy","deepseek"].contains(value) else {return}
            if action=="connectSource" {disabledSources.remove(value)}
            else {disabledSources.insert(value)}
            #if !STUDIO_TEST
            UserDefaults.standard.set(disabledSources.sorted(),forKey:"disabledTaskSources")
            #endif
            poll()
            return
        case "refresh": poll()
        case "hide": hideStudio()
        default: return
        }
        publish()
    }
    func webView(_ webView: WKWebView,decidePolicyFor action: WKNavigationAction,decisionHandler: @escaping (WKNavigationActionPolicy)->Void) {
        // Only the bundled page runs inside the studio. Follow explicit web
        // link clicks in the default browser, never local files or app schemes.
        if action.navigationType == .linkActivated {
            decisionHandler(.cancel)
            guard action.sourceFrame.isMainFrame, action.sourceFrame.request.url?.isFileURL == true,
                  let url=action.request.url, let scheme=url.scheme?.lowercased(),
                  ["https","http"].contains(scheme), url.host != nil,
                  url.user == nil, url.password == nil else { return }
            NSWorkspace.shared.open(url)
            return
        }
        decisionHandler(action.request.url?.isFileURL == true ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        video.select("")
        previewFiles.removeAll()
        DeliveryPreview.dismiss()
        pictureTurn=nil
        pictures=ConversationPictures()
        isReady = false
        webView.reload()
    }
}

@main enum NeonStudio {
    static func main() {
        let app = NSApplication.shared
        guard StudioPluginLifetime.prepare() else { return }
        let controller = StudioController()
        app.setActivationPolicy(.regular)
        app.delegate = controller
        withExtendedLifetime(controller) { app.run() }
    }
}
