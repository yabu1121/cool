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
            EmptyClip()
        }
    }

    private func small(_ c: Clip) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top) {
                MiniDial(clip: c, size: 62)
                Spacer()
                Text("今週").font(rounded(11))
                    .padding(.horizontal, 7).padding(.vertical, 3)
                    .background(Color.sun, in: Capsule())
            }
            Spacer(minLength: 0)
            Text(c.range).font(rounded(17))
            Text(c.title).font(rounded(13)).lineLimit(1)
            Text(c.artist).font(rounded(11, .medium)).foregroundStyle(Color.sub).lineLimit(1)
        }
        .foregroundStyle(Color.ink)
    }

    private func medium(_ c: Clip) -> some View {
        HStack(spacing: 14) {
            MiniDial(clip: c, size: 108)
            VStack(alignment: .leading, spacing: 4) {
                Text("今週いちばん反応された切り抜き").font(rounded(10)).foregroundStyle(Color.sub)
                Text(c.range).font(rounded(20))
                Text(c.title).font(rounded(14)).lineLimit(1)
                Text(c.artist).font(rounded(11, .medium)).foregroundStyle(Color.sub).lineLimit(1)
                HStack(spacing: 5) {
                    ForEach(WidgetReactions.kinds, id: \.id) { r in
                        let on = WidgetReactions.mine(c.id, r.id)
                        Button(intent: ReactIntent(momentId: c.id, kind: r.id)) {
                            HStack(spacing: 2) {
                                Image(systemName: r.symbol).font(.system(size: 10, weight: .bold))
                                Text("\(c.reactions[r.id] ?? 0)").font(rounded(11))
                            }
                            .foregroundStyle(on ? r.fg : Color.sub)
                            .padding(.horizontal, 7).padding(.vertical, 5)
                            .background(on ? r.bg : Color.ring, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.top, 2)
            }
            .foregroundStyle(Color.ink)
            Spacer(minLength: 0)
        }
    }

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
        .configurationDisplayName("今週の切り抜き")
        .description("今週いちばん反応された切り抜き。中の大きさでは、その場で反応できます")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryCircular, .accessoryRectangular, .accessoryInline])
    }
}
