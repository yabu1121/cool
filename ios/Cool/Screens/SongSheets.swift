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
        let list = visible(detail.moments) { blockKey($0.authorKey, $0.id) }.sorted { $0.seconds < $1.seconds }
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

/// 本家順（公式・ライブ・カバー、同じなら再生の多い順）か、人気順（再生の多い順）
func sortVideos(_ videos: [Video], popular: Bool) -> [Video] {
    videos.sorted {
        popular ? ($0.views ?? -1) > ($1.views ?? -1) : ($0.order, -($0.views ?? -1)) < ($1.order, -($1.views ?? -1))
    }
}

/// 動画の1行：サムネイル・題名・チャンネルと長さ。選んでいる動画には印
struct VideoRow: View {
    let video: Video
    var big = false
    var on = false

    var body: some View {
        HStack(spacing: 12) {
            AsyncImage(url: video.thumbnail) { $0.resizable().scaledToFill() } placeholder: { Color.ink.opacity(0.85) }
                .frame(width: big ? 136 : 96, height: big ? 76 : 54)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(video.title).font(AppFont.jp(14)).lineLimit(2).multilineTextAlignment(.leading)
                Text([video.channel, video.seconds.map { clock($0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: "・"))
                    .font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer(minLength: 0)
            if on { Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.skyDeep).font(.title3).accessibilityLabel("選んでいる動画") }
        }
        .foregroundStyle(Color.ink)
        .contentShape(Rectangle())
    }
}

/// 「もっと見る（N本）」
struct MoreRow: View {
    let count: Int
    var fill: Color = .white

    var body: some View {
        HStack {
            Text("もっと見る（\(count)本）").font(AppFont.jp(14))
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold))
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 16).frame(height: 44)
        .background(fill, in: Capsule())
    }
}

/// 動画を変える（「…」から出す）：3本まで見せ、もっと見るで全部の一覧へ進む（戻れる）
struct VideoSheet: View {
    let videos: [Video]
    let current: String?
    var onPick: (Video) -> Void
    var onPaste: () -> Void

    var body: some View {
        let sorted = sortVideos(videos, popular: false)
        // 選んでいる動画は先頭に
        let top = (sorted.filter { $0.youtubeId == current } + sorted.filter { $0.youtubeId != current }).prefix(3)
        NavigationStack {
            VStack(alignment: .leading, spacing: 12) {
                Text("切り抜く動画").font(AppFont.jp(19)).accessibilityAddTraits(.isHeader)
                ForEach(Array(top)) { v in
                    Button { onPick(v) } label: { VideoRow(video: v, on: v.youtubeId == current) }.buttonStyle(.plain)
                }
                if videos.count > 3 {
                    NavigationLink { AllVideosList(videos: videos, current: current, onPick: onPick, onPaste: onPaste) } label: { MoreRow(count: videos.count) }
                        .buttonStyle(.plain)
                }
                Button(action: onPaste) {
                    Label("ほかの動画のリンクを貼る", systemImage: "link").font(AppFont.jp(13)).foregroundStyle(Color.skyInk).frame(minHeight: 36)
                }
                Spacer(minLength: 0)
            }
            .padding(22)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.paper)
            .toolbar(.hidden, for: .navigationBar)
        }
        .foregroundStyle(Color.ink)
    }
}

/// この曲の動画の全部の一覧。本家順と人気順で並べ替えられる
struct AllVideosList: View {
    let videos: [Video]
    let current: String?
    var onPick: (Video) -> Void
    var onPaste: () -> Void
    @State private var popular = 0

    var body: some View {
        List {
            Section {
                ForEach(sortVideos(videos, popular: popular == 1)) { v in
                    Button { onPick(v) } label: { VideoRow(video: v, on: v.youtubeId == current) }.buttonStyle(.plain)
                }
            } header: {
                CoolSeg(items: ["本家順", "人気順"], on: $popular).textCase(nil).padding(.bottom, 4)
            }
            Section {
                Button(action: onPaste) {
                    Label("ほかの動画のリンクを貼る", systemImage: "link").font(AppFont.jp(14)).foregroundStyle(Color.skyInk)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(Color.paper)
        .navigationTitle("切り抜く動画")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
    }
}
