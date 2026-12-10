import AppIntents
import SwiftUI
import WidgetKit

struct ClipEntry: TimelineEntry {
    let date: Date
    let clip: Clip?
}

struct TopClipProvider: TimelineProvider {
    func placeholder(in context: Context) -> ClipEntry {
        ClipEntry(date: .now, clip: Clip(id: 0, title: "曲名", artist: "アーティスト", start: 64, end: 103, length: 240, art: nil, reactions: [:]))
    }

    func getSnapshot(in context: Context, completion: @escaping (ClipEntry) -> Void) {
        if context.isPreview { completion(placeholder(in: context)); return }
        Task { completion(ClipEntry(date: .now, clip: await CoolAPI.weeklyTop(limit: 1).first)) }
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<ClipEntry>) -> Void) {
        Task {
            let entry = ClipEntry(date: .now, clip: await CoolAPI.weeklyTop(limit: 1).first)
            completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(60 * 60))))
        }
    }
}

struct TopClipView: View {
    @Environment(\.widgetFamily) private var family
    let entry: ClipEntry

    var body: some View {
        if let c = entry.clip {
            switch family {
            case .systemMedium: medium(c)
            case .accessoryCircular: circular(c)
            case .accessoryRectangular: rectangular(c)
            case .accessoryInline: Text("♪ \(c.title) \(c.range)")
            default: small(c)
            }
        } else if family == .accessoryInline || family == .accessoryCircular || family == .accessoryRectangular {
            Text("cool")
        } else {
            EmptyClip().padding(14)
        }
    }

    private func small(_ c: Clip) -> some View { ClipSmall(clip: c, label: "今週いちばん") }

    private func medium(_ c: Clip) -> some View { ClipMedium(clip: c, label: "今週いちばん反応された切り抜き") }

    private func circular(_ c: Clip) -> some View {
        ZStack {
            AccessoryWidgetBackground()
            Circle()
                .trim(from: max(0, c.start / c.length), to: min(1, c.end / c.length))
                .stroke(style: StrokeStyle(lineWidth: 5, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .padding(4)
            Circle().frame(width: 18, height: 18)
            Circle().fill(.background).frame(width: 5, height: 5)
        }
        .widgetAccentable()
    }

    private func rectangular(_ c: Clip) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text("今週1位 \(c.range)").font(rounded(12)).widgetAccentable()
            Text(c.title).font(rounded(14)).lineLimit(1)
            Text(c.artist).font(rounded(11, .medium)).lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

struct TopClipWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TopClip", provider: TopClipProvider()) { entry in
            TopClipView(entry: entry)
                .modifier(SkyContainer())
                .widgetURL(entry.clip?.url)
        }
        .contentMarginsDisabled()
        .configurationDisplayName("今週の切り抜き")
        .description("今週いちばん反応された切り抜き。中の大きさでは、その場で反応できます")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
