import SwiftUI
import WidgetKit

struct RankingEntry: TimelineEntry {
    let date: Date
    let clips: [Clip]
}

struct RankingProvider: TimelineProvider {
    func placeholder(in context: Context) -> RankingEntry {
        RankingEntry(date: .now, clips: (1...5).map { Clip(id: $0, title: "曲名", artist: "アーティスト", start: 60, end: 90, length: 240, art: nil, reactions: [:]) })
    }

    func getSnapshot(in context: Context, completion: @escaping (RankingEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(RankingEntry(date: .now, clips: await CoolAPI.weeklyTop(limit: 5))) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<RankingEntry>) -> Void) {
        Task {
            let entry = RankingEntry(date: .now, clips: await CoolAPI.weeklyTop(limit: 5))
            completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(60 * 60))))
        }
    }
}

struct RankingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: RankingEntry

    var body: some View {
        let rows = Array(entry.clips.prefix(family == .systemLarge ? 5 : 3))
        if rows.isEmpty {
            EmptyClip()
        } else {
            VStack(alignment: .leading, spacing: family == .systemLarge ? 10 : 6) {
                Text("今週のランキング").font(rounded(13)).foregroundStyle(Color.ink)
                ForEach(Array(rows.enumerated()), id: \.element.id) { i, c in
                    Link(destination: c.url) {
                        HStack(spacing: 10) {
                            Text("\(i + 1)").font(rounded(15)).frame(width: 16).foregroundStyle(i == 0 ? Color.ink : Color.sub)
                            MiniDial(clip: c, size: family == .systemLarge ? 50 : 34)
                            VStack(alignment: .leading, spacing: 1) {
                                Text(c.title).font(rounded(13)).lineLimit(1)
                                Text("\(c.artist)・\(c.range)").font(rounded(10, .medium)).foregroundStyle(Color.sub).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                            Text("+\(c.reactions.values.reduce(0, +))").font(rounded(12)).foregroundStyle(Color.sub)
                        }
                        .foregroundStyle(Color.ink)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }
}

struct RankingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "Ranking", provider: RankingProvider()) { entry in
            RankingView(entry: entry).modifier(SkyContainer())
        }
        .configurationDisplayName("今週のランキング")
        .description("今週リアクションが多い切り抜き")
        .supportedFamilies([.systemMedium, .systemLarge])
    }
}
