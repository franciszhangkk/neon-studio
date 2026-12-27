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

    // Search structural containers only. Never fetch a transcript's AXValue.
    private func find(_ start:AX,role wanted:String,depth:Int,
                      where test:(AX)->Bool={_ in true}) throws ->[AX] {
        var queue=[(start,0)],cursor=0,hits=[AX]()
        while cursor<queue.count {
            guard cursor<1800,Date()<until else {throw unavailable}
            let (node,level)=queue[cursor];cursor+=1
            let kind=role(node)
            if kind==wanted && test(node) {hits.append(node);continue}
            guard level<depth,["AXWindow","AXGroup","AXScrollArea","AXSplitGroup","AXWebArea",
                                 "AXList","AXRow","AXLayoutArea","AXSection","AXLandmarkNavigation"].contains(kind)
            else {continue}
            if kind=="AXWebArea" && level>0 {continue}
            if wanted=="AXTextArea" && kind=="AXGroup" && label(node)=="Sidebar" {continue}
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

    private func web() throws -> (AX,URL) {
        // Electron 2.42 inserts native AXGroup wrappers that are omitted by
        // accessibility inspectors. Keep the node/time budget, not a 5-level cap.
        let areas=try find(foreground(),role:"AXWebArea",depth:32)
        let pages=areas.compactMap { area -> (AX,URL)? in
            guard let url=address(area),AntigravityDestination.local(url) else {return nil}
            return (area,url)
        }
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

    private func navigate(_ destination:AntigravityDestination) throws {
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
        for _ in 0..<30 {
            if NSWorkspace.shared.frontmostApplication?.processIdentifier==app.processIdentifier {break}
            Thread.sleep(forTimeInterval:0.05)
        }
        window=try foreground()
        let (page,initial)=try web()
        port=initial.port
        if !destination.matches(initial) {
            let bars=try find(page,role:"AXGroup",depth:32){self.label($0)=="Sidebar"}
            guard bars.count==1,let sidebar=bars.first else {
                NSLog("Anti navigation: sidebars=%d",bars.count)
                throw unavailable
            }
            let choices=try find(sidebar,role:"AXLink",depth:32) { link in
                guard let url=self.address(link),url.port==self.port,
                      destination.matches(url,link:true) else {return false}
                return destination.conversation != nil || self.label(link)=="New Conversation in Project"
            }
            guard choices.count==1,let link=choices.first else {
                throw Stop("请在 Antigravity 展开项目侧栏，显示所选对话或项目的「新对话」按钮后重试。")
            }
            guard try web().1==initial,AXUIElementPerformAction(link,kAXPressAction as CFString) == .success else {throw switched}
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
        try navigate(destination)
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
