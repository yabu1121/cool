import Security
import SwiftUI
import UIKit
import WidgetKit

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
    static let sky = Color(hex: 0x7CC6EE)
    static let skyPale = Color(hex: 0xBFE3F6)
    static let ring = Color(hex: 0xE0EFF8)
    static let ink = Color(hex: 0x2A323D)
    static let sub = Color(hex: 0x5B6675)
    static let sun = Color(hex: 0xFFD84D)
}

func clock(_ s: Double) -> String {
    let v = max(0, Int(s))
    return "\(v / 60):\(String(format: "%02d", v % 60))"
}

func rounded(_ size: CGFloat, _ weight: Font.Weight = .bold) -> Font {
    .system(size: size, weight: weight, design: .rounded)
}

struct Clip: Identifiable {
    let id: Int
    let title: String
    let artist: String
    let start: Double
    let end: Double
    let length: Double
    var art: UIImage?
    var reactions: [String: Int]

    var url: URL { URL(string: "cool://c/\(id)")! }
    var range: String { "\(clock(start))–\(clock(end))" }
}

enum CoolAPI {
    static let defaults = UserDefaults(suiteName: "group.net.y4bu.cool") ?? .standard

    static var base: URL {
        #if DEBUG
        return URL(string: "http://localhost:5179")!
        #else
        return URL(string: "https://morceau.y4bu.net")!
        #endif
    }

    /// アプリがログインをしまう名前（Keychain.service と同じ）
    private static var sessionService: String {
        #if DEBUG
        return "net.y4bu.cool.session.\(base.host() ?? "cool")"
        #else
        return "net.y4bu.cool.session.cool.y4bu.net"
        #endif
    }

    static var sessionToken: String? {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: sessionService,
            kSecAttrAccessGroup as String: "group.net.y4bu.cool", kSecReturnData as String: true,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }

    static var deviceId: String {
        if let id = defaults.string(forKey: "cool:device") { return id }
        let id = UUID().uuidString.lowercased()
        defaults.set(id, forKey: "cool:device")
        return id
    }

    private struct Payload: Decodable {
        struct Song: Decodable {
            let title: String
            let artistName: String
            let artworkUrl: String?
            let durationMs: Int?
        }
        struct Item: Decodable {
            let id: Int
            let seconds: Double
            let endSeconds: Double
            let reactions: [String: Int]?
            let song: Song
        }
        let moments: [Item]
    }

    static func clips(_ path: String, limit: Int, art: Int = 200) async -> [Clip] {
        guard let url = URL(string: path, relativeTo: base),
              let (data, _) = try? await URLSession.shared.data(from: url),
              let p = try? JSONDecoder().decode(Payload.self, from: data) else { return [] }
        var out: [Clip] = []
        for m in p.moments.prefix(limit) {
            var image: UIImage?
            if let s = m.song.artworkUrl, let u = URL(string: s.replacingOccurrences(of: "300x300bb", with: "\(art)x\(art)bb")),
               let (d, _) = try? await URLSession.shared.data(from: u) {
                image = UIImage(data: d)?.preparingThumbnail(of: CGSize(width: art, height: art))
            }
            out.append(Clip(
                id: m.id, title: m.song.title, artist: m.song.artistName, start: m.seconds, end: m.endSeconds,
                length: m.song.durationMs.map { Double($0) / 1000 } ?? 300, art: image, reactions: m.reactions ?? [:]
            ))
        }
        return out
    }

    static func weeklyTop(limit: Int) async -> [Clip] {
        let top = await clips("/api/ranking?period=week&type=moments", limit: limit)
        return top.isEmpty ? await clips("/api/moments", limit: limit) : top
    }

    static func react(_ momentId: Int, _ kind: String, on: Bool) async -> Bool {
        var req = URLRequest(url: base.appending(path: "api/moments/\(momentId)/reactions"))
        req.httpMethod = on ? "POST" : "DELETE"
        if let t = sessionToken { req.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["deviceId": deviceId, "kind": kind])
        guard let (_, res) = try? await URLSession.shared.data(for: req) else { return false }
        return (res as? HTTPURLResponse).map { (200..<300).contains($0.statusCode) } ?? false
    }
}

enum WidgetReactions {
    static let kinds: [(id: String, name: String, symbol: String, bg: Color, fg: Color)] = [
        ("cool", "カッケー", "bolt.fill", .sun, .ink),
        ("shimiru", "シミル", "drop.fill", Color(hex: 0xBFE3F6), Color(hex: 0x1B6E9E)),
        ("agaru", "アガる", "arrow.up", Color(hex: 0xFFD3C2), Color(hex: 0xB2441E)),
        ("toriha", "トリハダ", "sparkles", Color(hex: 0xE3DAF5), Color(hex: 0x5B3F99)),
    ]

    private static let key = "cool:rx"

    static func mine(_ momentId: Int, _ kind: String) -> Bool {
        (CoolAPI.defaults.stringArray(forKey: key) ?? []).contains("\(momentId):\(kind)")
    }

    static func set(_ momentId: Int, _ kind: String, _ on: Bool) {
        var list = Set(CoolAPI.defaults.stringArray(forKey: key) ?? [])
        if on { list.insert("\(momentId):\(kind)") } else { list.remove("\(momentId):\(kind)") }
        CoolAPI.defaults.set(Array(list), forKey: key)
    }
}

struct MiniDial: View {
    let clip: Clip
    var size: CGFloat

    var body: some View {
        let ring = size * 0.08
        ZStack {
            Circle().stroke(Color.ring, lineWidth: ring)
            Circle()
                .trim(from: max(0, clip.start / clip.length), to: min(1, clip.end / clip.length))
                .stroke(Color.sun, style: StrokeStyle(lineWidth: ring * 1.3, lineCap: .round))
                .rotationEffect(.degrees(-90))
            Group {
                if let art = clip.art {
                    Image(uiImage: art).resizable().scaledToFill()
                } else {
                    Color.ink
                }
            }
            .clipShape(Circle())
            .padding(ring * 1.6)
            Circle().fill(.white).frame(width: size * 0.09)
        }
        .frame(width: size, height: size)
    }
}

struct SkyContainer: ViewModifier {
    func body(content: Content) -> some View {
        content.containerBackground(for: .widget) { SkyBackground() }
    }
}

struct EmptyClip: View {
    var body: some View {
        VStack(spacing: 6) {
            Text("モルソ").font(rounded(20)).foregroundStyle(Color.ink)
            Text("まだ切り抜きがありません").font(rounded(12, .semibold)).foregroundStyle(Color.sub)
        }
    }
}
