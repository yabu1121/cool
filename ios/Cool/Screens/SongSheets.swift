import SwiftUI

/// この曲の切り抜き（曲のページの上の「切り抜き N」から出す）。押すとその区間を流す
struct SongClipsSheet: View {
    let detail: SongDetail
    /// 動画が決まっていれば、その動画の切り抜きだけ
    let video: String?
    var onPlay: (Moment) -> Void
    var onDelete: (Moment) async throws -> Void
    @State private var kind: Kind?
    @ObservedObject private var tokens = Stores.tokens
    @ObservedObject private var blocked = Stores.blocked

    private var all: [Moment] {
        let list = visible(detail.moments) { $0.authorKey }.sorted { $0.seconds < $1.seconds }
        guard let video, (detail.videos?.count ?? 0) > 1 else { return list }
        return list.filter { ($0.youtubeId ?? detail.song.youtubeId) == video }
    }

    var body: some View {
        let list = kind.map { k in all.filter { $0.kind == k } } ?? all
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("この曲の切り抜き \(all.count)").font(AppFont.jp(19))
                    Spacer()
                    Menu {
                        Button("すべて") { kind = nil }
                        ForEach(Kind.allCases) { k in Button(k.label) { kind = k } }
                    } label: {
                        HStack(spacing: 4) {
                            Text(kind?.label ?? "すべて").font(AppFont.jp(12))
                            Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
                        }
                        .foregroundStyle(Color.ink)
                        .padding(.horizontal, 12).padding(.vertical, 7).background(.white, in: Capsule())
                    }
                    .accessibilityLabel("種類で絞る")
                }
                if list.isEmpty {
                    Text("まだ切り抜かれていません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                }
                ForEach(list) { m in row(m) }
            }
            .padding(20)
        }
        .foregroundStyle(Color.ink)
    }

    private func row(_ m: Moment) -> some View {
        let mine = Stores.token(m.id) != nil || (detail.ownIds ?? []).contains(m.id)
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                Button { onPlay(m) } label: {
                    HStack(alignment: .top, spacing: 12) {
                        Image(systemName: "play.circle.fill").font(.system(size: 28)).foregroundStyle(Color.skyDeep)
                        VStack(alignment: .leading, spacing: 4) {
                            HStack(spacing: 6) {
                                Text("\(clock(m.seconds))–\(clock(m.endSeconds))").font(AppFont.num(16))
                                Text(m.kind.label).font(AppFont.jp(11)).padding(.horizontal, 8).padding(.vertical, 2).background(Color.pale, in: Capsule())
                            }
                            if !m.body.isEmpty { Text(m.body).font(AppFont.jp(14)).multilineTextAlignment(.leading) }
                            HStack(spacing: 10) {
                                Text(timeAgo(m.createdAt))
                                if mine { Text("自分の切り抜き") }
                            }
                            .font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
                        }
                        Spacer(minLength: 0)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(clock(m.seconds))から\(clock(m.endSeconds))、\(m.kind.label)を流す")
                MomentMenu(moment: m, song: detail.song, mine: mine, onDelete: mine ? { try await onDelete(m) } : nil)
            }
            ReactionBar(momentId: m.id, counts: m.reactions, disabled: mine)
        }
        .padding(12)
        .background(.white, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
    }
}
