import SwiftUI
import WidgetKit

struct RandomClipProvider: TimelineProvider {
    func placeholder(in context: Context) -> ClipEntry {
        ClipEntry(date: .now, clip: Clip(id: 0, title: "曲名", artist: "アーティスト", start: 30, end: 52, length: 240, art: nil, reactions: [:]))
    }

    func getSnapshot(in context: Context, completion: @escaping (ClipEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(ClipEntry(date: .now, clip: await CoolAPI.clips("/api/moments", limit: 1).first)) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ClipEntry>) -> Void) {
        Task {
            let picks = Array(await CoolAPI.clips("/api/moments", limit: 30).shuffled().prefix(4))
            let entries = picks.enumerated().map { i, c in
                ClipEntry(date: .now.addingTimeInterval(Double(i) * 3 * 60 * 60), clip: c)
            }
            completion(Timeline(entries: entries.isEmpty ? [ClipEntry(date: .now, clip: nil)] : entries, policy: .atEnd))
        }
    }
}

struct RandomClipView: View {
    let entry: ClipEntry

    var body: some View {
        if let c = entry.clip {
            VStack(alignment: .leading, spacing: 6) {
                HStack(alignment: .top) {
                    MiniDial(clip: c, size: 62)
                    Spacer()
                    Image(systemName: "shuffle").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.sub)
                }
                Spacer(minLength: 0)
                Text(c.range).font(rounded(17))
                Text(c.title).font(rounded(13)).lineLimit(1)
                Text(c.artist).font(rounded(11, .medium)).foregroundStyle(Color.sub).lineLimit(1)
            }
            .foregroundStyle(Color.ink)
        } else {
            EmptyClip()
        }
    }
}

struct RandomClipWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "RandomClip", provider: RandomClipProvider()) { entry in
            RandomClipView(entry: entry)
                .modifier(SkyContainer())
                .widgetURL(entry.clip?.url)
        }
        .configurationDisplayName("だれかの切り抜き")
        .description("数時間ごとに、だれかの切り抜きを1つ")
        .supportedFamilies([.systemSmall])
    }
}
