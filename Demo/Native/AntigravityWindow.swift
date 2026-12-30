import AppKit
import ApplicationServices
import Security

/// Operate the visible desktop editor only. The app's local web addresses
/// identify controls, and are never opened or used as a service endpoint.
final class AntigravityDesktop: AntigravityWindow, AntigravityNavigator {
    private typealias AX = AXUIElement
    private typealias Stop = AntigravityStop
    private static let bundle = "com.google.antigravity"
    private let unavailable=Stop("请打开 Antigravity 桌面，展开项目侧栏，再试一次。")
    private let switched=Stop("Antigravity 已切窗或输入框失去焦点，请先核对草稿。")
    private let review=Stop("请在 Antigravity 选择 Request Review（请求审核），工作室不会更改权限。")
    private let clipboard=Stop("剪贴板正在使用或无法安全恢复，请稍后再试。")
    private var process:NSRunningApplication?
    private var root:AX?
    private var window:AX?
    private var destination:AntigravityDestination?
    private var editor:AX?
    private var port:Int?
    private var until=Date.distantPast

    static func requestAccess()->Bool {
        let key=kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String
        return AXIsProcessTrustedWithOptions([key:true] as CFDictionary)
    }

    // Validate the actual running guest as well as the bundle identifier.
    private func signedApp(_ pid:pid_t)->Bool {
        var code:SecCode?,requirement:SecRequirement?
        let attributes=[kSecGuestAttributePid as String:pid] as CFDictionary
        let rule="anchor apple generic and identifier \"com.google.antigravity\" and certificate leaf[subject.OU] = EQHXZ8M8AV"
        guard SecCodeCopyGuestWithAttributes(nil,attributes,[],&code)==errSecSuccess,
              SecRequirementCreateWithString(rule as CFString,[],&requirement)==errSecSuccess,
              let code,let requirement else {return false}
        return SecCodeCheckValidity(code,[],requirement)==errSecSuccess
    }

    private func value(_ element:AX,_ key:String)->CFTypeRef? {
        var object:CFTypeRef?
        guard AXUIElementCopyAttributeValue(element,key as CFString,&object) == .success else {return nil}
        return object
    }
    private func element(_ e:AX,_ key:String)->AX? {
        guard let item=value(e,key),CFGetTypeID(item)==AXUIElementGetTypeID() else {return nil}
        return (item as! AX)
    }
    private func string(_ e:AX,_ key:String)->String? { value(e,key) as? String }
    private func children(_ e:AX)->[AX] { value(e,kAXChildrenAttribute) as? [AX] ?? [] }
    private func role(_ e:AX)->String {string(e,kAXRoleAttribute) ?? ""}
    private func label(_ e:AX)->String {
        for key in [kAXDescriptionAttribute,kAXTitleAttribute] {
            if let name=string(e,key),!name.isEmpty {return name}
        }
        return ""
    }
    private func address(_ e:AX)->URL? {
        let keys=role(e)=="AXLink" ? [kAXURLAttribute,kAXValueAttribute] : [kAXURLAttribute,kAXDocumentAttribute]
        for key in keys {
            if let url=AntigravityDestination.accessibilityURL(value(e,key)) {return url}
        }
        return nil
    }
    private func enabled(_ e:AX)->Bool { value(e,kAXEnabledAttribute) as? Bool == true }

    private func isSidebar(_ group:AX)->Bool {
        AntigravitySidebar.matches(name:label(group),subrole:string(group,kAXSubroleAttribute) ?? "",
            hasHome:children(group).contains { child in
                guard self.role(child)=="AXLink",let url=self.address(child) else {return false}
                return url.port==self.port && url.path=="/" && url.query==nil
            })
    }

    // Search structural containers only. Never fetch a transcript's AXValue.
    private func find(_ start:AX,role wanted:String,depth:Int,shallowest:Bool=false,
                      where test:(AX)->Bool={_ in true}) throws ->[AX] {
        var queue=[(start,0)],cursor=0,hits=[AX]()
        var limit=depth
        while cursor<queue.count {
            guard cursor<1800,Date()<until else {throw unavailable}
            let (node,level)=queue[cursor];cursor+=1
            if level>limit {break}
            let kind=role(node)
            if kind==wanted && test(node) {
                hits.append(node)
                if shallowest {limit=level}
                continue
            }
            guard level<limit,["AXWindow","AXGroup","AXScrollArea","AXSplitGroup","AXWebArea",
                                 "AXList","AXRow","AXLayoutArea","AXSection","AXLandmarkNavigation"].contains(kind)
            else {continue}
            if kind=="AXWebArea" && level>0 {continue}
            if wanted=="AXTextArea" && kind=="AXGroup" && isSidebar(node) {continue}
            for child in children(node) {queue.append((child,level+1))}
        }
        return hits
    }

    private func foreground() throws -> AX {
        guard let process,let root,!process.isTerminated,Date()<until,
              NSWorkspace.shared.frontmostApplication?.processIdentifier==process.processIdentifier,
              let win=element(root,kAXFocusedWindowAttribute),role(win)=="AXWindow",
              window.map({CFEqual($0,win)}) ?? true else {throw switched}
        return win
    }

    private func web(waitForPage:Bool=false) throws -> (AX,URL) {
        // Electron 2.42 inserts native AXGroup wrappers that are omitted by
        // accessibility inspectors. Keep the node/time budget, not a 5-level cap.
        // After activation the window may exist before either web view does.
        // Only wait for an absent page, never accept an ambiguous page or a switch.
        let deadline=Date().addingTimeInterval(waitForPage ? 5:0)
        var areas=[AX](),pages=[(AX,URL)]()
        repeat {
            areas=try find(foreground(),role:"AXWebArea",depth:32)
            pages=areas.compactMap { area in
                guard let url=address(area) else {return nil}
                return (area,url)
            }
            if !pages.isEmpty || Date()>=deadline {break}
            Thread.sleep(forTimeInterval:0.1)
        } while true
        guard pages.count==1,let page=pages.first,port==nil || port==page.1.port else {
            // Structural diagnostics only: no labels, messages, input or URLs.
            var tree=[[String:Any]]()
            func inspect(_ node:AX,_ depth:Int) {
                guard depth<=32,tree.count<80 else {return}
                var row:[String:Any]=["depth":depth,"role":role(node)]
                if role(node)=="AXWebArea" {
                    for key in [kAXURLAttribute,kAXDocumentAttribute] {
                        if let raw=value(node,key) {
                            row[key+"Type"]=String(describing:type(of:raw))
                            row[key+"Local"]=AntigravityDestination.accessibilityURL(raw) != nil
                        }
                    }
                }
                tree.append(row)
                if role(node) != "AXWebArea" {for child in children(node) {inspect(child,depth+1)}}
            }
            if let window {inspect(window,0)}
            let report:[String:Any]=["areas":areas.count,"pages":pages.count,"tree":tree]
            let folder=FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/NeonStudio")
            if let data=try? JSONSerialization.data(withJSONObject:report,options:[.prettyPrinted,.sortedKeys]) {
                try? data.write(to:folder.appendingPathComponent("anti-navigation-diagnostic.json"),options:.atomic)
            }
            throw Stop("无法识别 Antigravity 当前对话页面，请重新打开它的对话窗口后重试。")
        }
        return page
    }

    private func current() throws -> AX {
        let (page,url)=try web()
        guard destination?.matches(url)==true else {throw Stop.changed}
        return page
    }

    private func focusMatches(_ field:AX)->Bool {
        guard let root,let active=element(root,kAXFocusedUIElementAttribute) else {return false}
        return CFEqual(active,field)
    }

    private func matches(_ field:AX,_ text:String)->Bool {
        if let actual=string(field,kAXValueAttribute) {return actual.utf8.elementsEqual(text.utf8)}
        // Chromium may omit AXValue on an untouched empty editor.
        return text.isEmpty && value(field,kAXNumberOfCharactersAttribute) as? Int == 0
    }

    private func composer(_ page:AX) throws -> AX {
        let candidates=try find(page,role:"AXTextArea",depth:8) {self.label($0)=="Message input"}
        guard candidates.count==1,let field=candidates.first,enabled(field) else {throw unavailable}
        return field
    }

    private func controls(_ field:AX) throws -> [AX] {
        // On Desktop 2.41 the editor and its controls share a short, local
        // ancestor. Never select a "Send" in an unrelated panel or message.
        var node=field
        for _ in 0..<4 {
            guard let parent=element(node,kAXParentAttribute),role(parent)=="AXGroup" else {break}
            node=parent
            let buttons=children(node).filter {["AXButton","AXPopUpButton"].contains(role($0))}
            let presets=buttons.filter{label($0).hasPrefix("Agent permissions preset")}
            if !presets.isEmpty {
                guard presets.count==1,let preset=presets.first,enabled(preset),
                      label(preset)=="Agent permissions preset selector, current: Request Review" else {throw review}
                return buttons
            }
        }
        throw review
    }

    private func check(_ field:AX,expected:String) throws -> [AX] {
        guard let node=try? current(),let currentField=try? composer(node),
              CFEqual(field,currentField),focusMatches(field) else {throw switched}
        let buttons=try controls(field)
        guard matches(field,expected) else {throw Stop.draft}
        _=try current()
        guard focusMatches(field) else {throw switched}
        return buttons
    }

    private enum Reveal {case sidebar,project,more}

    // On 2.43 a project's heading and its /?project=… link share a row.
    // The link is an identity anchor only. Never press it to reveal a chat.
    private func disclosure(_ anchor:AX) throws -> (Reveal,AX)? {
        guard let controls=element(anchor,kAXParentAttribute),
              let header=element(controls,kAXParentAttribute) else {return nil}
        let headings=try find(header,role:"AXHeading",depth:2)
        guard headings.count==1,let heading=headings.first,
              let button=children(heading).first,role(button)=="AXButton",
              let expanded=value(button,kAXExpandedAttribute) as? Bool else {return nil}
        if !expanded {return (.project,button)}

        // Only walk adjacent chat rows of this project. Stop at any other
        // structure, especially another project, a menu or an archive action.
        guard let row=element(header,kAXParentAttribute),children(row).count==1,
              let list=element(row,kAXParentAttribute) else {return nil}
        let rows=children(list)
        guard let index=rows.firstIndex(where:{CFEqual($0,row)}) else {return nil}
        for sibling in rows.dropFirst(index+1) {
            let contents=children(sibling)
            guard contents.count==1,let item=contents.first else {return nil}
            if role(item)=="AXButton" {return AntigravitySidebar.more(label(item)) ? (.more,item):nil}
            let links=try find(item,role:"AXLink",depth:2)
            guard links.count==1,let link=links.first,let url=address(link),url.port==port,
                  url.path.hasPrefix("/c/") else {return nil}
        }
        return nil
    }

    private func destinationLink(_ destination:AntigravityDestination,initial:URL,reveal:Bool) throws -> AX {
        let project=AntigravityDestination(project:destination.project,target:"")
        var revealed=Set<Reveal>()
        var scan=AntigravitySidebar.Scan()
        var readyBy=Date().addingTimeInterval(2)
        func expand(_ kind:Reveal,_ button:AX) throws {
            guard try web().1==initial,enabled(button),
                  kind == .more ? AntigravitySidebar.more(label(button)) : value(button,kAXExpandedAttribute) as? Bool == false,
                  AXUIElementPerformAction(button,kAXPressAction as CFString) == .success else {throw switched}
            revealed.insert(kind)
            readyBy=Date().addingTimeInterval(2)
            Thread.sleep(forTimeInterval:0.15)
        }
        while true {
            let (page,url)=try web()
            guard url==initial else {throw Stop.changed}
            if reveal && !revealed.contains(.sidebar) {
                let toggles=try find(page,role:"AXButton",depth:10,shallowest:true) {
                    AntigravitySidebar.collapsedToggle(name:self.label($0),expanded:self.value($0,kAXExpandedAttribute) as? Bool)
                }
                if toggles.count==1,let toggle=toggles.first {
                    try expand(.sidebar,toggle)
                    continue
                }
            }
            let bars=try find(page,role:"AXGroup",depth:32,shallowest:true,where:isSidebar)
            if bars.isEmpty && Date()<readyBy {
                Thread.sleep(forTimeInterval:0.1)
                continue
            }
            guard bars.count==1,let sidebar=bars.first else {throw unavailable}
            var anchors=[AX](),rows=[(URL,AX)]()
            let choices=try find(sidebar,role:"AXLink",depth:32) { link in
                guard let url=self.address(link),url.port==self.port else {return false}
                if reveal {
                    if project?.matches(url)==true {anchors.append(link)}
                    if url.path.hasPrefix("/c/") {rows.append((url,link))}
                }
                guard destination.matches(url,link:true) else {return false}
                return destination.conversation != nil || self.label(link)=="New Conversation in Project"
            }
            if choices.count==1,let link=choices.first {return link}
            guard choices.isEmpty else {throw Stop.changed}
            if reveal,anchors.count==1,let anchor=anchors.first,
               let (kind,action)=try disclosure(anchor),!revealed.contains(kind) {
                // Re-query after expansion. Never toggle a heading twice.
                try expand(kind,action)
                scan=AntigravitySidebar.Scan()
                continue
            }
            if let index=scan.next(rows.map({$0.0})) {
                let (expected,edge)=rows[index]
                guard try web().1==initial,address(edge)==expected else {throw Stop.changed}
                if AXUIElementPerformAction(edge,"AXScrollToVisible" as CFString) == .success {
                    Thread.sleep(forTimeInterval:0.15)
                    continue
                }
            }
            guard reveal && Date()<readyBy else {
                if reveal {throw Stop("在 Antigravity 边栏找不到原对话，请确认项目已打开、对话未归档。")}
                throw Stop("请在 Antigravity 展开项目侧栏，显示所选对话或项目的「新对话」按钮后重试。")
            }
            Thread.sleep(forTimeInterval:0.12)
        }
    }

    private func navigate(_ destination:AntigravityDestination,reveal:Bool=false) throws {
        guard AXIsProcessTrusted() else {throw Stop("请在系统设置的「辅助功能」中允许霓虹工作室。")}
        let apps=NSRunningApplication.runningApplications(withBundleIdentifier:Self.bundle)
        guard apps.count==1,let app=apps.first else {throw unavailable}
        guard signedApp(app.processIdentifier) else {throw Stop("无法核实 Antigravity 的应用签名，已停止操作。")}
        process=app
        self.destination=destination
        until=Date().addingTimeInterval(15)
        let ax=AXUIElementCreateApplication(app.processIdentifier)
        root=ax
        AXUIElementSetMessagingTimeout(ax,0.65)
        AXUIElementSetAttributeValue(ax,"AXManualAccessibility" as CFString,kCFBooleanTrue)
        DispatchQueue.main.sync {_ = app.activate(options:[])}
        for _ in 0..<80 {
            if NSWorkspace.shared.frontmostApplication?.processIdentifier==app.processIdentifier,
               element(ax,kAXFocusedWindowAttribute) != nil {break}
            Thread.sleep(forTimeInterval:0.05)
        }
        window=try foreground()
        let (_,initial)=try web(waitForPage:true)
        port=initial.port
        if !destination.matches(initial) {
            let link=try destinationLink(destination,initial:initial,reveal:reveal)
            guard try web().1==initial,let url=address(link),url.port==port,destination.matches(url,link:true),
                  AXUIElementPerformAction(link,kAXPressAction as CFString) == .success else {throw switched}
            for _ in 0..<40 {
                _=try foreground()
                if (try? current()) != nil {break}
                Thread.sleep(forTimeInterval:0.075)
            }
            Thread.sleep(forTimeInterval:0.25)
        }
        _=try current()
    }

    func open(_ destination:AntigravityDestination) throws {
        guard destination.conversation != nil else {throw Stop.changed}
        try navigate(destination,reveal:true)
    }

    func select(_ destination:AntigravityDestination) throws {
        try navigate(destination)
        let field=try composer(current())
        _=try controls(field)
        guard matches(field,"") else {throw Stop.draft}
        if !focusMatches(field) {
            _=try current()
            AXUIElementSetAttributeValue(field,kAXFocusedAttribute as CFString,kCFBooleanTrue)
            Thread.sleep(forTimeInterval:0.12)
        }
        let buttons=try check(field,expected:"")
        guard !buttons.contains(where:{label($0)=="Send message"}) else {throw Stop.draft}
        editor=field
    }

    private func paste(_ text:String,field:AX,pid:pid_t) throws {
        // The Electron editor ignores AXValue assignment. Use a single
        // process-targeted paste and restore only the clipboard we own.
        let board=NSPasteboard.general
        let previous=board.changeCount
        var saved=[NSPasteboardItem](),size=0
        guard let originals=board.pasteboardItems else {throw clipboard}
        for original in originals {
            let item=NSPasteboardItem()
            guard !original.types.isEmpty else {throw clipboard}
            for type in original.types {
                guard let data=original.data(forType:type),data.count<=8_388_608-size,
                      item.setData(data,forType:type) else {throw clipboard}
                size+=data.count
            }
            saved.append(item)
        }
        let transient=NSPasteboardItem()
        guard transient.setString(text,forType:.string),
              transient.setData(Data(),forType:NSPasteboard.PasteboardType("org.nspasteboard.TransientType")),
              let down=CGEvent(keyboardEventSource:nil,virtualKey:9,keyDown:true),
              let up=CGEvent(keyboardEventSource:nil,virtualKey:9,keyDown:false) else {throw clipboard}
        down.flags = .maskCommand
        up.flags = .maskCommand
        _=try check(field,expected:"")
        guard board.changeCount==previous else {throw clipboard}
        var owned=board.prepareForNewContents(with:.currentHostOnly)
        defer {
            if board.changeCount==owned {
                board.prepareForNewContents(with:.currentHostOnly)
                if !saved.isEmpty {_=board.writeObjects(saved)}
            }
        }
        guard board.writeObjects([transient]) else {throw clipboard}
        owned=board.changeCount
        _=try current()
        guard board.string(forType:.string)==text,focusMatches(field),
              matches(field,""),board.changeCount==owned else {throw Stop.draft}
        down.postToPid(pid)
        up.postToPid(pid)
        for _ in 0..<35 {
            Thread.sleep(forTimeInterval:0.045)
            _=try foreground()
            guard focusMatches(field),board.changeCount==owned else {throw switched}
            if string(field,kAXValueAttribute)==text {return}
        }
        throw Stop.draft
    }

    func fill(_ text:String) throws {
        guard let editor,let pid=process?.processIdentifier else {throw switched}
        try paste(text,field:editor,pid:pid)
        _=try check(editor,expected:text)
    }

    func submit(_ text:String) throws {
        guard let editor else {throw switched}
        let buttons=try check(editor,expected:text)
        let send=buttons.filter {role($0)=="AXButton" && label($0)=="Send message" && enabled($0)}
        guard send.count==1,let button=send.first else {throw Stop.draft}
        _=try current()
        guard focusMatches(editor),string(editor,kAXValueAttribute)?.utf8.elementsEqual(text.utf8)==true else {throw Stop.draft}
        // Never press Enter or retry a possibly successful AXPress.
        guard AXUIElementPerformAction(button,kAXPressAction as CFString) == .success else {throw Stop.uncertain}
    }
}
