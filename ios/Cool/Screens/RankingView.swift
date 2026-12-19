import SwiftUI

private struct RankRow: Identifiable, Hashable {
    let id: String
    let song: Song
    let start: Double
    let end: Double
    let sub: String
    let score: Int
    let clip: Bool
    var youtubeId: String? = nil
}

struct RankRoute: Hashable {
    let songId: String
    let start: Double?
    let end: Double?
    var youtubeId: String? = nil
}

struct RankingView: View {
    @State private var period = "week"
    @State private var songs = false
    @State private var kind: Kind?
    /// 読んだ並びを、期間・曲か切り抜きか・種類ごとに持っておく。切り替えたら先に出して、裏で読み直す
    @State private var cache: [String: [RankRow]] = [:]
    @State private var error: String?
    @Environment(\.tabActive) private var tabActive

    private var key: String { "\(period)-\(songs)-\(kind?.rawValue ?? "all")" }
    private var rows: [RankRow]? { cache[key] }

    private let periods = [("week", "今週"), ("month", "今月"), ("all", "全期間")]

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack(alignment: .top) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(periods.first { $0.0 == period }?.1 ?? "")のランキング").font(AppFont.jp(28))
                            Text(songs ? "切り抜きが多い曲" : "リアクションが多い切り抜き").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                        }
                        Spacer()
                        AccountButton()
                    }
                    controls
                    content
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationDestination(for: RankRoute.self) { r in
            SongView(songId: r.songId, clip: r.start.flatMap { s in r.end.map { (s, $0) } }, video: r.youtubeId)
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .task(id: key) { await load() }
        .onChange(of: tabActive) { _, on in if on { Task { await load() } } }
    }

    private var controls: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 2) {
                ForEach(periods, id: \.0) { p in seg(p.1, period == p.0) { period = p.0 } }
            }
            .padding(4).background(.white.opacity(0.85), in: Capsule())
            HStack(spacing: 10) {
                HStack(spacing: 2) {
                    seg("切り抜き", !songs) { songs = false }
                    seg("曲", songs) { songs = true }
                }
                .padding(4).background(.white.opacity(0.85), in: Capsule())
                Menu {
                    Button("すべての種類") { kind = nil }
                    ForEach(Kind.allCases) { k in Button(k.label) { kind = k } }
                } label: {
                    HStack(spacing: 4) {
                        Text(kind?.label ?? "すべての種類").font(AppFont.jp(13))
                        Image(systemName: "chevron.down").font(.system(size: 10, weight: .bold))
                    }
                    .foregroundStyle(Color.ink)
                    .padding(.horizontal, 14).padding(.vertical, 9)
                    .background(.white.opacity(0.85), in: Capsule())
                }
            }
        }
    }

    private func seg(_ t: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(t).font(AppFont.jp(13))
                .foregroundStyle(on ? .white : Color.ink)
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(on ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder private var content: some View {
        if let rows {
            if rows.isEmpty {
                VStack(spacing: 10) {
                    LogoDisc(size: 90, arc: true, spin: true)
                    Text("まだありません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                }
                .frame(maxWidth: .infinity).padding(.top, 30)
            } else {
                podium(Array(rows.prefix(3)))
                if rows.count > 3 {
                    Card(padding: 8) {
                        VStack(spacing: 0) {
                            ForEach(Array(rows.dropFirst(3).enumerated()), id: \.element.id) { i, r in
                                NavigationLink(value: route(r)) {
                                    HStack(spacing: 12) {
                                        Text("\(i + 4)").font(AppFont.num(17)).foregroundStyle(Color.sub).frame(width: 26)
                                        Dial(size: 46, length: r.song.length, start: r.start, end: r.end, art: r.song.artwork(100))
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(r.song.title).font(AppFont.jp(14)).lineLimit(1)
                                            Text("\(r.song.artistName)・\(r.sub)").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                                        }
                                        Spacer()
                                        Text("+\(r.score)").font(AppFont.num(15))
                                    }
                                    .foregroundStyle(Color.ink)
                                    .padding(.horizontal, 10).padding(.vertical, 8)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        } else if let error {
            Text(error).font(AppFont.jp(13)).foregroundStyle(.red)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    private func podium(_ top: [RankRow]) -> some View {
        let order = top.count == 3 ? [1, 0, 2] : Array(top.indices)
        return Card {
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(order, id: \.self) { i in
                    let r = top[i]
                    NavigationLink(value: route(r)) {
                        VStack(spacing: 6) {
                            Text("\(i + 1)位").font(AppFont.jp(12))
                                .padding(.horizontal, 10).padding(.vertical, 3)
                                .background(i == 0 ? Color.sun : Color.pale, in: Capsule())
                            Dial(size: i == 0 ? 120 : 84, length: r.song.length, start: r.start, end: r.end, art: r.song.artwork(300), playing: i == 0)
                            Text(r.song.title).font(AppFont.jp(i == 0 ? 14 : 12)).lineLimit(1)
                            Text(r.sub).font(AppFont.jp(10, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                            Text("+\(r.score)").font(AppFont.num(13))
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .background(Color.sun.opacity(i == 0 ? 1 : 0.5), in: Capsule())
                        }
                        .foregroundStyle(Color.ink)
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.plain)
                }
            }
        }
    }

    private func route(_ r: RankRow) -> RankRoute {
        RankRoute(songId: r.song.id, start: r.clip ? r.start : nil, end: r.clip ? r.end : nil, youtubeId: r.clip ? r.youtubeId : nil)
    }

    private func load() async {
        let (k, period, songs, kind) = (key, period, songs, kind)
        error = nil
        do {
            if songs {
                cache[k] = try await API.rankSongs(period, kind).map { s in
                    RankRow(id: s.song.id, song: s.song, start: s.sample?.seconds ?? 0, end: s.sample?.endSeconds ?? 0, sub: "切り抜き \(s.posts)", score: s.score, clip: false)
                }
            } else {
                cache[k] = try await visible(API.rankMoments(period, kind)) { $0.authorKey }.map { m in
                    RankRow(id: String(m.id), song: m.song, start: m.seconds, end: m.endSeconds, sub: "\(m.kind.label) \(clock(m.seconds))", score: period == "all" ? m.likes : (m.periodLikes ?? m.likes), clip: true, youtubeId: m.youtubeId)
                }
            }
        } catch {
            if !Task.isCancelled, cache[k] == nil, k == key { self.error = error.localizedDescription }
        }
    }
}
