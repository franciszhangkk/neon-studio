import AppKit
import AVKit
import WebKit

/// An AVKit layer above the floor. Replacing a WebKit transcript on each
/// task update must not replace the player or move its playhead.
@MainActor final class StudioVideo: NSObject, @preconcurrency AVPlayerViewDelegate {
    private var layer: NSView?
    private var view: AVPlayerView?
    private var observation: NSKeyValueObservation?
    private var escapeMonitor: Any?
    private var playback: Task<Void,Never>?
    private var covers=[String:Task<Void,Never>]()
    private var conversation=""
    private weak var page: WKWebView?
    private var fullScreen=false
    #if STUDIO_TEST
    private(set) var expanded=false
    func playerViewDidEnterFullScreen(_ playerView:AVPlayerView) { expanded=true }
    #endif

    func select(_ key:String) {
        for task in covers.values { task.cancel() }
        covers.removeAll()
        if conversation != key { close() }
        conversation=key
    }

    func poster(_ file:ConversationPictures.Attachment,id:String,token:Int,in web:WKWebView) {
        guard covers[id]==nil else {return}
        covers[id]=Task { [weak self,weak web] in
            let cover=try? await LocalVideo.poster(file.file,root:file.root)
            guard !Task.isCancelled, let self, let web else {return}
            self.covers[id]=nil
            let record:[String:Any]=["token":token,"id":id,"large":false,"src":cover?.dataURL ?? "",
                                     "w":cover?.width ?? 0,"h":cover?.height ?? 0,"seconds":cover?.seconds ?? 0]
            web.callAsyncJavaScript("window.chatPictures.receive(record)",arguments:["record":record],
                                    in:nil,in:.page,completionHandler:nil)
        }
    }

    func play(_ file:ConversationPictures.Attachment,in web:WKWebView) {
        close()
        page=web
        let background=NSView(frame:web.bounds)
        background.autoresizingMask=[.width,.height]
        background.wantsLayer=true
        background.layer?.backgroundColor=NSColor(srgbRed:0.025,green:0.05,blue:0.10,alpha:1).cgColor
        web.addSubview(background,positioned:.above,relativeTo:nil)
        layer=background
        let title=NSTextField(labelWithString:file.file.lastPathComponent)
        title.lineBreakMode = .byTruncatingMiddle
        title.font = .systemFont(ofSize:14,weight:.medium)
        title.textColor = .white
        let back=NSButton(title:studioText("返回对话", "Back to Chat"),image:NSImage(systemSymbolName:"chevron.left",accessibilityDescription:nil)!,
                          target:self,action:#selector(close))
        back.bezelStyle = .accessoryBarAction
        back.contentTintColor=NSColor(srgbRed:0.40,green:0.96,blue:0.86,alpha:1)
        back.toolTip=studioText("关闭视频并返回对话 (Esc)", "Close video and return to chat (Esc)")
        let playerView=AVPlayerView()
        playerView.controlsStyle = .inline
        playerView.showsFullScreenToggleButton=true
        playerView.allowsPictureInPicturePlayback=false
        playerView.updatesNowPlayingInfoCenter=false
        playerView.videoGravity = .resizeAspect
        playerView.delegate=self
        view=playerView
        let spinner=NSProgressIndicator()
        spinner.style = .spinning
        for child in [title,back,playerView,spinner] as [NSView] {
            child.translatesAutoresizingMaskIntoConstraints=false
            background.addSubview(child)
        }
        NSLayoutConstraint.activate([
            back.leadingAnchor.constraint(equalTo:background.leadingAnchor,constant:88),
            back.topAnchor.constraint(equalTo:background.topAnchor,constant:14),
            title.leadingAnchor.constraint(equalTo:back.trailingAnchor,constant:16),
            title.centerYAnchor.constraint(equalTo:back.centerYAnchor),
            title.trailingAnchor.constraint(lessThanOrEqualTo:background.trailingAnchor,constant:-24),
            playerView.topAnchor.constraint(equalTo:background.topAnchor,constant:54),
            playerView.bottomAnchor.constraint(equalTo:background.bottomAnchor),
            playerView.leadingAnchor.constraint(equalTo:background.leadingAnchor),
            playerView.trailingAnchor.constraint(equalTo:background.trailingAnchor),
            spinner.centerXAnchor.constraint(equalTo:background.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo:background.centerYAnchor)
        ])
        spinner.startAnimation(nil)
        web.window?.makeFirstResponder(playerView)
        escapeMonitor=NSEvent.addLocalMonitorForEvents(matching:.keyDown) { [weak self] event in
            guard let self, !self.fullScreen,event.window===self.layer?.window else {return event}
            if event.keyCode==53 { self.close();return nil }
            if event.keyCode==49,let player=self.view?.player {
                if player.rate==0 {player.play()} else {player.pause()}
                return nil
            }
            return event
        }
        playback=Task { [weak self] in
            let item=try? await LocalVideo.item(file.file,root:file.root)
            guard !Task.isCancelled,let self,self.view===playerView else {return}
            spinner.stopAnimation(nil)
            spinner.removeFromSuperview()
            guard let item else {self.failed();return}
            let player=AVPlayer(playerItem:item)
            player.allowsExternalPlayback=false
            playerView.player=player
            self.observation=item.observe(\.status,options:[.initial,.new]) { [weak self] observed,_ in
                guard observed.status == .failed else {return}
                Task { @MainActor in
                    guard let self,self.view?.player?.currentItem===observed else {return}
                    self.failed()
                }
            }
            player.play()
        }
    }

    private func failed() {
        let web=page
        close()
        web?.evaluateJavaScript(studioText("window.toast('无法播放，请检查视频文件和编码格式')", "window.toast('Cannot play this video. Check the file and codec.')"))
    }

    func playerViewWillEnterFullScreen(_ playerView:AVPlayerView) { fullScreen=true }
    func playerViewDidExitFullScreen(_ playerView:AVPlayerView) {
        fullScreen=false
        #if STUDIO_TEST
        expanded=false
        #endif
    }

    @objc func close() {
        playback?.cancel()
        playback=nil
        observation=nil
        if let monitor=escapeMonitor { NSEvent.removeMonitor(monitor); escapeMonitor=nil }
        view?.player?.pause()
        view?.player?.replaceCurrentItem(with:nil)
        view?.player=nil
        view?.delegate=nil
        view=nil
        layer?.removeFromSuperview()
        layer=nil
        fullScreen=false
        page?.window?.makeFirstResponder(page)
        page=nil
    }
}
