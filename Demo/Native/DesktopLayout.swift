import AppKit

enum MiniOrientation: String, CaseIterable {
    case horizontal, vertical

    var title: String {
        self == .horizontal ? "横向庭院" : "竖向小楼"
    }
}

/// Normalized window origin in the target screen's visible frame. The screen
/// identity is supplied by the host, so geometry never depends on live screens.
struct MiniPlacement: Codable {
    var screen: String
    var x: Double
    var y: Double
}

/// One geometry description drives both WebKit artwork and native hot spots.
/// All local coordinates are points, with their origin at the TOP LEFT.
struct DesktopMiniLayout {
    let size: NSSize
    let rooms: [NSRect]
    let pet: NSRect
    /// Top edge of the 32-point-high shortcut buttons.
    let controlY: CGFloat
    var capacity: Int { rooms.count }

    /// Leave both rooftop stops clear: in a horizontal courtyard the first
    /// office's landing can lie LEFT of the central starting position.
    var attentionWidth: CGFloat {
        let roofCenter=min(size.width/2,rooms.first.map{$0.maxX-18} ?? size.width/2)
        return min(146,max(1,roofCenter-max(pet.width,82)/2-12))
    }

    /// A small doorbell on the lower window frame, well below task bubbles.
    static func greet(in room: NSRect) -> NSRect {
        let side=min(24,max(1,min(room.width,room.height)-12))
        return NSRect(x:room.minX+min(6,max(0,room.width-side)),
                      y:room.maxY-side-min(6,max(0,room.height-side)),width:side,height:side)
    }

    var toy: NSRect {
        let side=min(24,max(1,min(size.width,size.height)-16))
        return NSRect(x:max(0,size.width-side-8),y:min(8,max(0,(rooms.first?.minY ?? 40)-side-4)),
                      width:side,height:side)
    }

    static func anchors(in room:NSRect,seat:Int) -> (foot:NSPoint,bubble:NSPoint) {
        (NSPoint(x:room.minX+room.width*(seat == 0 ? 122 : 296)/418,
                 y:room.minY+room.height*344/425),
         NSPoint(x:room.minX+room.width*(seat == 0 ? 110 : 308)/418,
                 y:room.minY+room.height*187/425))
    }

    var json: [String: Any] {
        func pair(_ x: CGFloat, _ y: CGFloat) -> [Double] { [Double(x), Double(y)] }
        func rect(_ value: NSRect) -> [Double] {
            [Double(value.minX), Double(value.minY), Double(value.width), Double(value.height)]
        }
        let entries: [[String: Any]] = rooms.map { room in
            let seats: [[String: Any]] = (0..<2).map { index in
                let point=Self.anchors(in:room,seat:index)
                return ["foot":pair(point.foot.x,point.foot.y),"bubble":pair(point.bubble.x,point.bubble.y)]
            }
            return ["rect": rect(room), "greet":rect(Self.greet(in:room)),
                    "title": [Double(room.midX), Double(room.minY + room.height * 0.03),
                              Double(max(1, room.width - 12))],
                    "seats": seats]
        }
        return ["width": Double(size.width), "height": Double(size.height),
                "rooms": entries, "pet": rect(pet), "toy":rect(toy), "controlY": Double(controlY)]
    }

    static func make(orientation: MiniOrientation, scale: Int, safe: NSSize) -> DesktopMiniLayout {
        let availableWidth = dimension(safe.width)
        let availableHeight = dimension(safe.height)
        // Normally these are 16/80/50 points. Small display modes reduce only
        // the decoration margins before compromising the useful room area.
        let margin = min(16, availableWidth * 0.05)
        let top = min(80, availableHeight * 0.24)
        let bottom = min(50, availableHeight * 0.20)
        let usableWidth = max(1, availableWidth - margin * 2)
        let usableHeight = max(1, availableHeight - top - bottom)
        let ratio: CGFloat = 425 / 418
        let chosenScale = [38, 50, 62].contains(scale) ? scale : 50
        var rects = [NSRect]()
        let width: CGFloat
        let height: CGFloat

        if orientation == .horizontal {
            // Match the existing compact mode's width presets. The outer
            // margins are accounted for before clamping against screen edges.
            let desired = max(min(530, usableWidth * 0.8), availableWidth * CGFloat(chosenScale) / 100)
            let contentWidth = min(desired, usableWidth, usableHeight / ratio * 3)
            let roomWidth = contentWidth / 3
            let roomHeight = roomWidth * ratio
            for index in 0..<3 {
                rects.append(NSRect(x: margin + CGFloat(index) * roomWidth, y: top,
                                    width: roomWidth, height: roomHeight))
            }
            width = contentWidth + margin * 2
            height = top + roomHeight + bottom
        } else {
            let gap: CGFloat = min(12, usableHeight * 0.025)
            // Prefer fewer floors to shrinking every room below a readable
            // width. The host uses capacity for pagination and urgent routing.
            let minimumRoomWidth = min(200, usableWidth)
            let count = max(1, min(3, Int(floor((usableHeight + gap) / (minimumRoomWidth * ratio + gap)))))
            let preferred: CGFloat = chosenScale == 38 ? 230 : chosenScale == 62 ? 310 : 270
            let roomWidth = min(preferred, usableWidth,
                                max(1, usableHeight - CGFloat(count - 1) * gap) / CGFloat(count) / ratio)
            let roomHeight = roomWidth * ratio
            for index in 0..<count {
                rects.append(NSRect(x: margin, y: top + CGFloat(index) * (roomHeight + gap),
                                    width: roomWidth, height: roomHeight))
            }
            width = roomWidth + margin * 2
            height = top + CGFloat(count) * roomHeight + CGFloat(count - 1) * gap + bottom
        }
        let petWidth = min(70, max(1, width - margin * 2))
        let petHeight = min(55, max(1, top - 12))
        let pet = NSRect(x: (width - petWidth) / 2, y: (top - petHeight) / 2,
                         width: petWidth, height: petHeight)
        return DesktopMiniLayout(size: NSSize(width: width, height: height), rooms: rects,
                                 pet: pet, controlY: max(0, height - min(44, bottom)))
    }

    /// Screen coordinates have their origin at the BOTTOM LEFT. x/y represent
    /// the remaining travel range, so x=1 always means the right screen edge.
    static func frame(size: NSSize, in safe: NSRect, placement: MiniPlacement?,
                      orientation: MiniOrientation) -> NSRect {
        let bounds = validFrame(safe)
        let width = min(dimension(size.width), bounds.width)
        let height = min(dimension(size.height), bounds.height)
        let x = unit(placement?.x ?? (orientation == .horizontal ? 0.5 : 1))
        let y = unit(placement?.y ?? (orientation == .horizontal ? 0 : 0.5))
        return NSRect(x: bounds.minX + CGFloat(x) * max(0, bounds.width - width),
                      y: bounds.minY + CGFloat(y) * max(0, bounds.height - height),
                      width: width, height: height)
    }

    static func placement(frame: NSRect, in safe: NSRect, screen: String) -> MiniPlacement {
        let bounds = validFrame(safe)
        let travelX = max(0, bounds.width - dimension(frame.width))
        let travelY = max(0, bounds.height - dimension(frame.height))
        let x = travelX > 0 ? Double((frame.minX - bounds.minX) / travelX) : 0.5
        let y = travelY > 0 ? Double((frame.minY - bounds.minY) / travelY) : 0.5
        return MiniPlacement(screen: screen, x: unit(x), y: unit(y))
    }

    private static func dimension(_ value: CGFloat) -> CGFloat {
        value.isFinite ? max(1, value) : 1
    }
    private static func unit(_ value: Double) -> Double {
        value.isFinite ? min(1, max(0, value)) : 0.5
    }
    private static func validFrame(_ rect: NSRect) -> NSRect {
        NSRect(x: rect.origin.x.isFinite ? rect.origin.x : 0,
               y: rect.origin.y.isFinite ? rect.origin.y : 0,
               width: dimension(rect.width), height: dimension(rect.height))
    }
}
