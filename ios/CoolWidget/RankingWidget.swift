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
        let rows = Array(entry.clips.prefix(3))
        if rows.isEmpty {
            EmptyClip()
        } else if family == .systemLarge {
            ZStack {
                VStack(alignment: .leading, spacing: 0) {
                    Heading(text: "今週のランキング", size: 13)
                    Spacer(minLength: 0)
                    HStack(alignment: .center, spacing: 4) {
                        ForEach([1, 0, 2].filter { $0 < rows.count }, id: \.self) { i in podium(rows[i], rank: i + 1) }
                    }
                    .frame(maxWidth: .infinity)
                    Spacer(minLength: 0)
                }
                Cloud(width: 70).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomTrailing)
            }
        } else {
            VStack(alignment: .leading, spacing: 4) {
                Heading(text: "今週のランキング")
                ForEach(Array(rows.enumerated()), id: \.element.id) { i, c in
                    Link(destination: c.url) {
                        HStack(spacing: 10) {
                            Text("\(i + 1)").font(WFont.num(i == 0 ? 20 : 16)).frame(width: 18)
                                .foregroundStyle(i == 0 ? Color.ink : Color.skyInk)
                            Vinyl(clip: c, size: 34, shadow: false)
                            VStack(alignment: .leading, spacing: 0) {
                                Text(c.title).font(WFont.jp(13)).lineLimit(1)
                                Text(c.range).font(WFont.num(10)).foregroundStyle(Color.skyInk)
                            }
                            Spacer(minLength: 0)
                            Text("+\(c.reactions.values.reduce(0, +))").font(WFont.num(13))
                        }
                        .foregroundStyle(Color.ink)
                    }
                }
                Spacer(minLength: 0)
            }
        }
    }

    private func podium(_ c: Clip, rank: Int) -> some View {
        Link(destination: c.url) {
            VStack(spacing: 6) {
                Text("\(rank)位").font(WFont.num(12))
                    .padding(.horizontal, 10).padding(.vertical, 2)
                    .background(rank == 1 ? Color.sun : .white.opacity(0.75), in: Capsule())
                Vinyl(clip: c, size: rank == 1 ? 140 : 96)
                Text(c.title).font(WFont.jp(13)).lineLimit(1)
                Text(c.range).font(WFont.num(11)).foregroundStyle(Color.skyInk)
            }
            .foregroundStyle(Color.ink)
            .frame(maxWidth: rank == 1 ? 150 : 100)
            .offset(y: rank == 1 ? -14 : 10)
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
