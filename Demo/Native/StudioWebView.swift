import AppKit
import WebKit

/// The transparent title bar shares its space with responsive HTML controls.
/// Cache their frames so the original mouse-down can start a native drag
/// without waiting for a WebKit round trip.
final class StudioWebView: WKWebView {
    private final class Header: NSObject, WKScriptMessageHandler {
        var width: CGFloat = 0
        var area = CGRect.zero
        var controls = [CGRect]()

        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.frameInfo.isMainFrame, message.webView?.url?.isFileURL == true,
                  let data = message.body as? [String: Any],
                  let width = data["width"] as? Double,
                  let frames = data["frames"] as? [[Double]],
                  frames.allSatisfy({ $0.count == 4 }) else { return }
            let rects = frames.map { CGRect(x: $0[0], y: $0[1], width: $0[2], height: $0[3]) }
            self.width = width
            area = rects.first ?? .zero
            controls = Array(rects.dropFirst())
        }
    }

    private let header = Header()
    private var dragAnchor: NSPoint?

    init(configuration: WKWebViewConfiguration) {
        let scripts = configuration.userContentController
        scripts.add(header, contentWorld: .defaultClient, name: "studioHeader")
        scripts.addUserScript(WKUserScript(source: Self.measureHeader, injectionTime: .atDocumentEnd,
                                          forMainFrameOnly: true, in: .defaultClient))
        super.init(frame: .zero, configuration: configuration)
    }

    required init?(coder: NSCoder) { nil }

    private func isTitle(_ event: NSEvent) -> Bool {
        guard let window, event.window === window, !inLiveResize,
              abs(bounds.width - header.width) < 1 else { return false }
        var point = convert(event.locationInWindow, from: nil)
        if !isFlipped { point.y = bounds.height - point.y }
        return header.area.contains(point) && !header.controls.contains { $0.contains(point) }
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool {
        if let event, isTitle(event) { return true }
        return super.acceptsFirstMouse(for: event)
    }

    override func mouseDown(with event: NSEvent) {
        dragAnchor = nil
        guard let window, isTitle(event), !event.modifierFlags.contains(.control) else {
            super.mouseDown(with: event)
            return
        }
        if event.clickCount == 2 {
            window.zoom(nil)
        } else {
            dragAnchor = event.locationInWindow
            window.performDrag(with: event)
        }
    }

    // AppKit normally takes over the drag. If it leaves the event stream
    // with WebKit, keep the point originally grabbed under the pointer.
    override func mouseDragged(with event: NSEvent) {
        guard let window, let anchor = dragAnchor else {
            super.mouseDragged(with: event)
            return
        }
        // Window-local positions can be stale when drag events queue up.
        let cursor = event.cgEvent?.unflippedLocation ?? window.convertPoint(toScreen: event.locationInWindow)
        var frame = window.frame
        frame.origin = NSPoint(x: cursor.x - anchor.x, y: cursor.y - anchor.y)
        let screen = NSScreen.screens.first { $0.frame.contains(cursor) } ?? window.screen
        window.setFrameOrigin(window.constrainFrameRect(frame, to: screen).origin)
    }

    override func mouseUp(with event: NSEvent) {
        if dragAnchor != nil { dragAnchor = nil; return }
        super.mouseUp(with: event)
    }

    private static let measureHeader = """
    (() => {
      const bar = document.querySelector('body > header');
      if (!bar) return;
      const report = () => {
        const controls = bar.querySelectorAll('button, summary, a, input, select, textarea, [role=button], [data-do]');
        const frames = document.querySelector('dialog[open]') ? [] :
          [bar, ...controls].map(el => {
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height];
          });
        window.webkit.messageHandlers.studioHeader.postMessage({width: innerWidth, frames});
      };
      const sizes = new ResizeObserver(report);
      for (const el of [bar, ...bar.children]) sizes.observe(el);
      new MutationObserver(report).observe(document.body, {
        subtree: true, attributes: true, attributeFilter: ['open']
      });
      report();
    })();
    """
}
