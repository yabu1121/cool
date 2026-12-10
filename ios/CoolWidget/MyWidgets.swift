import AppIntents
import SwiftUI
import UIKit
import WidgetKit

struct MyData {
    struct Jacket: Identifiable {
        let id: String
        let image: UIImage?
    }
    var reacted: [Jacket]
    var mine: [Jacket]
    var myClips: Int
    var reactionsOnMine: Int
    var topMine: Clip?
}

enum MyAPI {
    private struct Me: Decodable {
        struct Song: Decodable {
            let id: String
            let title: String
            let artistName: String
            let artworkUrl: String?
            let durationMs: Int?
        }
        struct Item: Decodable {
            let id: Int
            let seconds: Double
            let endSeconds: Double
            let likes: Int
            let song: Song
        }
        let reacted: [Item]
        let mine: [Item]
    }

    private static func image(_ s: String?, _ size: Int) async -> UIImage? {
        guard let s, let url = URL(string: s.replacingOccurrences(of: "300x300bb", with: "\(size)x\(size)bb")),
              let (d, _) = try? await URLSession.shared.data(from: url) else { return nil }
        return UIImage(data: d)?.preparingThumbnail(of: CGSize(width: size, height: size))
    }

    static func load(jackets limit: Int) async -> MyData? {
        var c = URLComponents(url: CoolAPI.base.appending(path: "api/me"), resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "deviceId", value: CoolAPI.deviceId)]
        var req = URLRequest(url: c.url!)
        if let t = CoolAPI.sessionToken { req.setValue("Bearer \(t)", forHTTPHeaderField: "Authorization") }
        guard let (data, _) = try? await URLSession.shared.data(for: req),
              let me = try? JSONDecoder().decode(Me.self, from: data) else { return nil }
        func jackets(_ items: [Me.Item]) async -> [MyData.Jacket] {
            var seen = Set<String>()
            var out: [MyData.Jacket] = []
            for item in items where !seen.contains(item.song.id) && out.count < limit {
                seen.insert(item.song.id)
                out.append(MyData.Jacket(id: item.song.id, image: await image(item.song.artworkUrl, 160)))
            }
            return out
        }
        let reacted = await jackets(me.reacted)
        let mine = await jackets(me.mine)
        var top: Clip?
        if let m = me.mine.max(by: { $0.likes < $1.likes }) {
            top = Clip(id: m.id, title: m.song.title, artist: m.song.artistName, start: m.seconds, end: m.endSeconds,
                       length: m.song.durationMs.map { Double($0) / 1000 } ?? 300, art: await image(m.song.artworkUrl, 200), reactions: [:])
        }
        return MyData(reacted: reacted, mine: mine, myClips: me.mine.count, reactionsOnMine: me.mine.reduce(0) { $0 + $1.likes }, topMine: top)
    }
}

struct MyEntry: TimelineEntry {
    let date: Date
    let data: MyData?
}

struct MyProvider: TimelineProvider {
    var jackets: Int

    func placeholder(in context: Context) -> MyEntry {
        let blank = (0..<jackets).map { MyData.Jacket(id: "\($0)", image: nil) }
        return MyEntry(date: .now, data: MyData(reacted: blank, mine: blank, myClips: 3, reactionsOnMine: 12, topMine: nil))
    }

    func getSnapshot(in context: Context, completion: @escaping (MyEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(MyEntry(date: .now, data: await MyAPI.load(jackets: jackets))) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<MyEntry>) -> Void) {
        Task {
            let entry = MyEntry(date: .now, data: await MyAPI.load(jackets: jackets))
            completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(60 * 60))))
        }
    }
}

enum CollectionKind: String, AppEnum {
    case reacted, mine

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "表示"
    static let caseDisplayRepresentations: [CollectionKind: DisplayRepresentation] = [
        .reacted: "反応した曲",
        .mine: "切り抜いた曲",
    ]
}

struct CollectionConfig: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "コレクション"
    static let description = IntentDescription("並べる曲を選ぶ")

    @Parameter(title: "表示", default: .reacted) var kind: CollectionKind
}

struct CollectionEntry: TimelineEntry {
    let date: Date
    let kind: CollectionKind
    let data: MyData?
}

struct CollectionProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> CollectionEntry {
        let blank = (0..<16).map { MyData.Jacket(id: "\($0)", image: nil) }
        return CollectionEntry(date: .now, kind: .reacted, data: MyData(reacted: blank, mine: blank, myClips: 0, reactionsOnMine: 0, topMine: nil))
    }

    func snapshot(for configuration: CollectionConfig, in context: Context) async -> CollectionEntry {
        if context.isPreview { return placeholder(in: context) }
        return CollectionEntry(date: .now, kind: configuration.kind, data: await MyAPI.load(jackets: 16))
    }

    func timeline(for configuration: CollectionConfig, in context: Context) async -> Timeline<CollectionEntry> {
        let entry = CollectionEntry(date: .now, kind: configuration.kind, data: await MyAPI.load(jackets: 16))
        return Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(60 * 60)))
    }
}

struct JacketGridView: View {
    @Environment(\.widgetFamily) private var family
    let entry: CollectionEntry

    var body: some View {
        let mine = entry.kind == .mine
        let small = family == .systemSmall
        let cols = small ? 2 : 4
        let rows = family == .systemLarge ? 4 : 2
        let all = (mine ? entry.data?.mine : entry.data?.reacted) ?? []
        let items = Array(all.prefix(cols * rows))
        VStack(alignment: .leading, spacing: small ? 6 : 8) {
            HStack {
                Heading(text: mine ? "切り抜いた曲" : "反応した曲", size: small ? 11 : 12)
                Spacer(minLength: 0)
                if !small { Text("\(all.count)曲").font(WFont.num(11)).foregroundStyle(Color.skyInk) }
            }
            if items.isEmpty {
                Text(mine ? "切り抜いた曲がここに並びます" : "反応した曲がここに並びます")
                    .font(rounded(11, .medium)).foregroundStyle(Color.sub)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                GeometryReader { geo in
                    let gap: CGFloat = 6
                    let side = min((geo.size.width - gap * CGFloat(cols - 1)) / CGFloat(cols), (geo.size.height - gap * CGFloat(rows - 1)) / CGFloat(rows))
                    VStack(spacing: gap) {
                        ForEach(0..<rows, id: \.self) { r in
                            HStack(spacing: gap) {
                                ForEach(0..<cols, id: \.self) { c in
                                    let i = r * cols + c
                                    Group {
                                        if i < items.count, let img = items[i].image {
                                            Image(uiImage: img).resizable().scaledToFill()
                                        } else {
                                            Color.white.opacity(0.45)
                                        }
                                    }
                                    .frame(width: side, height: side)
                                    .clipShape(RoundedRectangle(cornerRadius: small ? 9 : 12, style: .continuous))
                                    .shadow(color: Color.ink.opacity(i < items.count ? 0.18 : 0), radius: 4, y: 3)
                                }
                            }
                        }
                    }
                    .frame(width: geo.size.width, height: geo.size.height, alignment: .top)
                }
            }
        }
    }
}

struct MyJacketsWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "MyJackets", intent: CollectionConfig.self, provider: CollectionProvider()) { entry in
            JacketGridView(entry: entry)
                .modifier(SkyContainer())
                .widgetURL(URL(string: "cool://me"))
        }
        .configurationDisplayName("コレクション")
        .description("反応した曲か、切り抜いた曲のジャケットを並べる")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}

struct MyReactionsView: View {
    let entry: MyEntry

    var body: some View {
        let d = entry.data
        ZStack(alignment: .topLeading) {
            Cloud(width: 50).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing).offset(y: -6)
            VStack(alignment: .leading, spacing: 0) {
                Text("自分の切り抜きへの反応").font(WFont.jp(10)).foregroundStyle(Color.skyInk)
                HStack(alignment: .firstTextBaseline, spacing: 2) {
                    Text("\(d?.reactionsOnMine ?? 0)").font(WFont.num(46))
                    Text("件").font(WFont.jp(13))
                }
                Spacer(minLength: 0)
                if let top = d?.topMine {
                    HStack(spacing: 8) {
                        Vinyl(clip: top, size: 36)
                        VStack(alignment: .leading, spacing: 0) {
                            Text(top.title).font(WFont.jp(12)).lineLimit(1)
                            Text(top.range).font(WFont.num(10)).foregroundStyle(Color.skyInk)
                        }
                    }
                } else {
                    Text("切り抜くと、ここに反応が出ます").font(WFont.jp(10)).foregroundStyle(Color.skyInk)
                }
            }
        }
        .foregroundStyle(Color.ink)
    }
}

struct MyReactionsWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MyReactions", provider: MyProvider(jackets: 0)) { entry in
            MyReactionsView(entry: entry)
                .modifier(SkyContainer())
                .widgetURL(entry.data?.topMine?.url ?? URL(string: "cool://me"))
        }
        .configurationDisplayName("自分の切り抜きへの反応")
        .description("自分の切り抜きに付いたリアクションの合計と、いちばん反応された切り抜き")
        .supportedFamilies([.systemSmall])
    }
}
