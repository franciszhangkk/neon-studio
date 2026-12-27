import AppKit

@main
struct DesktopLayoutTests {
    static func main() throws {
        let screens = [
            NSRect(x: 0, y: 24, width: 1440, height: 850),
            NSRect(x: -1920, y: -120, width: 1920, height: 1020),
            NSRect(x: 1440, y: 80, width: 1280, height: 720),
            NSRect(x: 0, y: 0, width: 1024, height: 560),
            NSRect(x: -600, y: 40, width: 600, height: 340),
            NSRect(x: 0, y: 0, width: 320, height: 240)
        ]
        func near(_ actual: CGFloat, _ expected: CGFloat, _ message: String) {
            precondition(abs(actual - expected) < 0.001, "\(message): \(actual) != \(expected)")
        }
        func contains(_ bounds: NSRect, _ rect: NSRect, _ message: String) {
            precondition(rect.width > 0 && rect.height > 0, "\(message): empty rect")
            precondition(bounds.insetBy(dx: -0.001, dy: -0.001).contains(rect), "\(message): \(rect) outside \(bounds)")
        }

        var layoutsChecked = 0
        for safe in screens {
            for orientation in MiniOrientation.allCases {
                for scale in [38, 50, 62] {
                    let layout = DesktopMiniLayout.make(orientation: orientation, scale: scale, safe: safe.size)
                    let bounds = NSRect(origin: .zero, size: layout.size)
                    precondition(layout.size.width <= safe.width + 0.001 && layout.size.height <= safe.height + 0.001)
                    precondition((1...3).contains(layout.capacity))
                    if orientation == .horizontal { precondition(layout.capacity == 3) }
                    contains(bounds, layout.pet, "pet must stay inside scene")
                    contains(bounds, NSRect(x: 0, y: layout.controlY, width: bounds.width, height: 32), "shortcut row")
                    precondition(layout.pet.maxY < layout.rooms[0].minY)
                    for (index, room) in layout.rooms.enumerated() {
                        contains(bounds, room, "room \(index)")
                        precondition(room.maxY <= layout.controlY + 0.001, "room must not cover shortcut row")
                        near(room.height / room.width, 425 / 418, "room aspect ratio")
                        for other in layout.rooms.dropFirst(index + 1) {
                            precondition(!room.insetBy(dx: 0.01, dy: 0.01).intersects(other), "rooms overlap")
                        }
                    }
                    let json = layout.json
                    let data = try JSONSerialization.data(withJSONObject: json)
                    let decoded = try JSONSerialization.jsonObject(with: data) as! [String: Any]
                    let entries = decoded["rooms"] as! [[String: Any]]
                    precondition(entries.count == layout.capacity)
                    func propRect(_ value:Any?) -> NSRect {
                        let v=value as! [Double]
                        precondition(v.count==4 && v.allSatisfy(\.isFinite))
                        let rect=NSRect(x:v[0],y:v[1],width:v[2],height:v[3])
                        contains(bounds,rect,"cosmetic prop stays within the scene")
                        precondition(rect.width<=24.001 && rect.height<=24.001,"cosmetic prop creates a broad hit target")
                        return rect
                    }
                    let toy=propRect(decoded["toy"])
                    precondition(toy.maxY<=layout.rooms[0].minY,"toy must stay above task rooms")
                    for (index, entry) in entries.enumerated() {
                        let room = layout.rooms[index]
                        let greet=propRect(entry["greet"])
                        contains(room,greet,"greeting stays inside its office")
                        precondition(!greet.intersects(toy),"greeting and toy overlap")
                        let seats = entry["seats"] as! [[String: [Double]]]
                        precondition(seats.count == 2)
                        for (seatIndex, seat) in seats.enumerated() {
                            let foot = seat["foot"]!, bubble = seat["bubble"]!
                            let footPoint = NSPoint(x: foot[0], y: foot[1])
                            let bubblePoint = NSPoint(x: bubble[0], y: bubble[1])
                            precondition(room.contains(footPoint) && room.contains(bubblePoint))
                            near(footPoint.x, room.minX + room.width * (seatIndex == 0 ? 122 : 296) / 418,
                                 "shared actor anchor")
                            near(bubblePoint.y, room.minY + room.height * 187 / 425, "shared bubble anchor")
                            let bubbleWidth=floor(min(134,room.width*0.46))
                            let task=NSRect(x:bubblePoint.x-bubbleWidth/2,y:bubblePoint.y-32,width:bubbleWidth,height:32)
                            precondition(!greet.intersects(task) && !toy.intersects(task),"fun props must not overlap task bubbles")
                        }
                    }
                    for point in [(0.0, 0.0), (1.0, 1.0), (0.25, 0.75), (-0.2, 1.2)] {
                        let original = MiniPlacement(screen: "test-display", x: point.0, y: point.1)
                        let frame = DesktopMiniLayout.frame(size: layout.size, in: safe, placement: original,
                                                            orientation: orientation)
                        contains(safe, frame, "positioned scene")
                        let saved = DesktopMiniLayout.placement(frame: frame, in: safe, screen: original.screen)
                        precondition(saved.screen == original.screen && (0...1).contains(saved.x) && (0...1).contains(saved.y))
                        let encoded = try JSONEncoder().encode(saved)
                        let loaded = try JSONDecoder().decode(MiniPlacement.self, from: encoded)
                        let restored = DesktopMiniLayout.frame(size: layout.size, in: safe, placement: loaded,
                                                               orientation: orientation)
                        near(restored.minX, frame.minX, "persisted x")
                        near(restored.minY, frame.minY, "persisted y")
                    }
                    let defaultFrame = DesktopMiniLayout.frame(size: layout.size, in: safe, placement: nil,
                                                                orientation: orientation)
                    if orientation == .horizontal {
                        near(defaultFrame.midX, safe.midX, "horizontal centered")
                        near(defaultFrame.minY, safe.minY, "horizontal bottom")
                    } else {
                        near(defaultFrame.maxX, safe.maxX, "vertical right edge")
                        near(defaultFrame.midY, safe.midY, "vertical centered")
                    }
                    layoutsChecked += 1
                }
            }
        }

        let roomy = DesktopMiniLayout.make(orientation: .vertical, scale: 50, safe: NSSize(width: 1440, height: 900))
        let medium = DesktopMiniLayout.make(orientation: .vertical, scale: 50, safe: NSSize(width: 1280, height: 720))
        let short = DesktopMiniLayout.make(orientation: .vertical, scale: 50, safe: NSSize(width: 1024, height: 400))
        precondition(roomy.capacity == 3 && medium.capacity == 2 && short.capacity == 1,
                     "short displays must reduce floors instead of losing the last room")
        precondition(roomy.rooms[0].width >= 200 && medium.rooms[0].width >= 200 && short.rooms[0].width >= 200)
        let safe = NSRect(x: -1280, y: 100, width: 1280, height: 720)
        let oversized = DesktopMiniLayout.frame(size: NSSize(width: 5000, height: 5000), in: safe,
                                                placement: MiniPlacement(screen: "missing", x: .nan, y: .infinity),
                                                orientation: .vertical)
        precondition(oversized == safe, "oversized and invalid persisted positions should recover visibly")
        let offscreen = DesktopMiniLayout.placement(frame: NSRect(x: 9000, y: -9000, width: 300, height: 300),
                                                    in: safe, screen: "display")
        precondition(offscreen.x == 1 && offscreen.y == 0)
        print("PASS \(layoutsChecked) mini layouts: room/pet/control bounds, bounded greeting/toy props avoiding task bubbles, shared anchors, negative screens, placement persistence, clamping and short-screen pagination")
    }
}
