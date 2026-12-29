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
    @ObservedObject private var blocked = Stores.blocked
    @State private var period = "week"
    @State private var songs = false
    @State private var kind: Kind?
    /// 読んだ並びを、期間・曲か切り抜きか・種類ごとに持っておく。切り替えたら先に出して、裏で読み直す
    @State private var cache: [String: [RankRow]] = [:]
    /// 並びごとに、サーバーから読んだ数（隠した人の分も数える）と、まだ続きがあるか
    @State private var served: [String: Int] = [:]
    @State private var more: [String: Bool] = [:]
    @State private var loadingMore = false
    /// 引っぱって読み直し終えたら増やす（軽く震わせる）
    @State private var refreshed = 0
    /// 引っぱって読み直した時刻
    @State private var updatedAt: Date?
    @State private var error: String?
    @Environment(\.tabActive) private var tabActive
    @Environment(\.navigate) private var navigate

    private var key: String { "\(period)-\(songs)-\(kind?.rawValue ?? "all")" }
    private var rows: [RankRow]? { cache[key] }

    private let periods = [("week", "今週"), ("month", "今月"), ("all", "全期間")]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 12) {
                header
                controls
                kinds
                content
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 100)
        }
        .scrollIndicators(.hidden)
        // 下に引っぱって読み直す（今の期間・種類の並びを1ページ目から）
        .refreshable {
            // ローカルや速い回線では一瞬で読み終わり、印が見えないまま並びも変わらないので、
            // 印は少なくとも 0.8 秒出し、読み直した時刻を見出しの下に出す
            let began = Date.now
            await load()
            let rest = 0.8 - Date.now.timeIntervalSince(began)
            if rest > 0 { try? await Task.sleep(for: .seconds(rest)) }
            withAnimation(.easeOut(duration: 0.2)) { updatedAt = .now }
            refreshed += 1
        }
        .coolHaptic(.impact(weight: .light), trigger: refreshed)
        .background(SkyBackground())
        .foregroundStyle(Color.ink)
        .navigationDestination(for: RankRoute.self) { r in
            SongDetailView(songId: r.songId, clip: r.start.flatMap { s in r.end.map { (s, $0) } }, video: r.youtubeId)
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .task(id: key) { await load() }
        // 出さないにした人の切り抜きを、すぐ並びから消す
        .onChange(of: blocked.people) { Task { await load() } }
        .onChange(of: tabActive) { _, on in if on { Task { await load() } } }
    }

    // MARK: 上

    private var header: some View {
        HStack {
            VStack(alignment: .leading, spacing: 0) {
                Text("ランキング").font(AppFont.jp(24)).accessibilityAddTraits(.isHeader)
                HStack(spacing: 6) {
                    Text(songs ? "切り抜きが多い曲" : "リアクションが多い切り抜き")
                    if let updatedAt {
                        Label("\(updatedAt.formatted(date: .omitted, time: .shortened)) に更新", systemImage: "arrow.clockwise")
                            .labelStyle(.titleAndIcon)
                            .transition(.opacity)
                    }
                }
                .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            }
            Spacer()
            AccountButton()
        }
        .padding(.top, 4)
    }

    /// 期間と、切り抜きか曲かを1行に
    private var controls: some View {
        HStack {
            CoolSeg(items: periods.map(\.1), on: Binding(get: { periods.firstIndex { $0.0 == period } ?? 0 }, set: { period = periods[$0].0 }))
            Spacer(minLength: 6)
            CoolSeg(items: ["切り抜き", "曲"], on: Binding(get: { songs ? 1 : 0 }, set: { songs = $0 == 1 }))
        }
    }

    /// 種類は横に流れる札。押すとその種類で絞る
    private var kinds: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 6) {
                chip("すべて", kind == nil) { kind = nil }
                ForEach(Kind.allCases) { k in chip(k.label, kind == k) { kind = kind == k ? nil : k } }
            }
        }
        .scrollIndicators(.hidden)
        .scrollClipDisabled()
    }

    private func chip(_ label: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(AppFont.jp(12))
                .foregroundStyle(on ? .white : Color.ink)
                .padding(.horizontal, 12).frame(height: 30)
                .background(on ? Color.skyInk : .white.opacity(0.85), in: Capsule())
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    @ViewBuilder private var content: some View {
        if let rows {
            if rows.isEmpty {
                podium([])
                empty
            } else {
                podium(Array(rows.prefix(3)))
                if rows.count > 3 { list(Array(rows.dropFirst(3))) }
            }
        } else if let error {
            LoadFailed(message: error) { await load() }.frame(maxWidth: .infinity).padding(.top, 40)
        } else {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
        }
    }

    // MARK: 1〜3位

    /// 1位を真ん中に、2位・3位を左右に。まだないときも形は残し、ジャケットのない円盤を置く
    private func podium(_ top: [RankRow]) -> some View {
        HStack(alignment: .bottom, spacing: 6) {
            ForEach([1, 0, 2], id: \.self) { i in
                if i < top.count {
                    NavigationLink(value: route(top[i])) { place(top[i], i + 1) }.buttonStyle(.plain)
                } else if top.isEmpty {
                    blank(i + 1)
                } else {
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 1)
                }
            }
        }
        .padding(.vertical, 16).padding(.horizontal, 8)
        .frame(maxWidth: .infinity)
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private func badge(_ n: Int) -> some View {
        HStack(spacing: 3) {
            Image(systemName: "crown.fill").font(.system(size: n == 1 ? 12 : 10, weight: .bold))
            Text("\(n)位").font(AppFont.jp(n == 1 ? 14 : 12))
        }
        .foregroundStyle(n == 1 ? Color.ink : .white)
        .padding(.horizontal, 10).frame(height: n == 1 ? 28 : 24)
        .background(n == 1 ? Color.sun : n == 2 ? Color(hex: 0x9AA5AF) : Color(hex: 0xC08457), in: Capsule())
    }

    private func place(_ r: RankRow, _ n: Int) -> some View {
        VStack(spacing: 6) {
            badge(n)
            Dial(size: n == 1 ? 118 : 84, length: r.song.length, start: r.clip ? r.start : -1, end: r.clip ? r.end : -1, art: r.song.artwork(300), playing: n == 1)
            Text(r.song.title).font(AppFont.jp(n == 1 ? 15 : 13)).lineLimit(1)
            Text(r.clip ? r.sub : r.song.artistName).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            score(r, big: n == 1)
        }
        .foregroundStyle(Color.ink)
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(n)位 \(r.song.title)、\(r.clip ? r.sub : r.song.artistName)、\(scoreLabel(r))")
    }

    private func blank(_ n: Int) -> some View {
        VStack(spacing: 6) {
            badge(n)
            Dial(size: n == 1 ? 118 : 84, length: 1, start: -1, end: -1, art: nil)
            Text("まだありません").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(n)位 まだありません")
    }

    /// 数：切り抜きは期間内のリアクション（⚡）、曲は切り抜きの本数（✂）
    private func score(_ r: RankRow, big: Bool = false) -> some View {
        HStack(spacing: 3) {
            Image(systemName: r.clip ? "bolt.fill" : "scissors").font(.system(size: big ? 11 : 10, weight: .bold))
            Text("\(r.score)").font(AppFont.num(big ? 15 : 13))
        }
        .padding(.horizontal, 9).frame(height: big ? 26 : 22)
        .background(big ? Color.sun : Color.pale, in: Capsule())
        .accessibilityLabel(scoreLabel(r))
    }

    private func scoreLabel(_ r: RankRow) -> String { r.clip ? "リアクション \(r.score)" : "切り抜き \(r.score)本" }

    // MARK: 4位から

    private func list(_ rest: [RankRow]) -> some View {
        // 下まで来たときだけ読み足すよう、行は見えるところまで作る
        LazyVStack(spacing: 0) {
            ForEach(Array(rest.enumerated()), id: \.element.id) { i, r in
                NavigationLink(value: route(r)) {
                    HStack(spacing: 12) {
                        // 100位まで出すので、3桁でも1行に収める
                        Text("\(i + 4)").font(AppFont.num(16)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(Color.sub).frame(width: 30)
                        Dial(size: 44, length: r.song.length, start: r.clip ? r.start : -1, end: r.clip ? r.end : -1, art: r.song.artwork(100))
                        VStack(alignment: .leading, spacing: 1) {
                            Text(r.song.title).font(AppFont.jp(14)).lineLimit(1)
                            Text(r.clip ? "\(r.song.artistName)・\(r.sub)" : r.song.artistName).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                        }
                        Spacer(minLength: 4)
                        score(r)
                    }
                    .foregroundStyle(Color.ink)
                    .padding(.horizontal, 12).frame(height: 58)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                // 下まで来たら続きを読み足す（100位まで）
                .onAppear { if i == rest.count - 1 { Task { await loadMore() } } }
                if i < rest.count - 1 { Divider().padding(.leading, 90) }
            }
            if more[key] == true {
                ProgressView().frame(maxWidth: .infinity).frame(height: 52)
            }
        }
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    /// 絞った種類（か期間）にまだないとき
    private var empty: some View {
        let p = periods.first { $0.0 == period }?.1 ?? ""
        let when = period == "all" ? "" : "\(p)の"
        return VStack(spacing: 10) {
            Text(kind.map { "\(when)「\($0.label)」の\(songs ? "曲" : "切り抜き")は\nまだありません" } ?? "\(when)\(songs ? "曲" : "切り抜き")は\nまだありません")
                .font(AppFont.jp(14)).multilineTextAlignment(.center)
            Text("最初の1つになりませんか").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            Button { navigate(.post) } label: {
                Label(kind.map { "\($0.label)で切り抜く" } ?? "切り抜く", systemImage: "scissors").font(AppFont.jp(15))
                    .padding(.horizontal, 20).frame(height: 46).background(Color.sun, in: Capsule())
            }
            .buttonStyle(.plain)
        }
        .frame(maxWidth: .infinity).padding(.vertical, 22)
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private func route(_ r: RankRow) -> RankRoute {
        RankRoute(songId: r.song.id, start: r.clip ? r.start : nil, end: r.clip ? r.end : nil, youtubeId: r.clip ? r.youtubeId : nil)
    }

    /// サーバーから offset 番目から1ページ読む。返すのは並べる行・読んだ数・続きがあるか
    private func fetch(offset: Int) async throws -> (rows: [RankRow], count: Int, hasMore: Bool) {
        let (period, songs, kind) = (period, songs, kind)
        if songs {
            let r = try await API.rankSongs(period, kind, offset: offset)
            return (r.list.map { s in
                RankRow(id: s.song.id, song: s.song, start: s.sample?.seconds ?? 0, end: s.sample?.endSeconds ?? 0, sub: "切り抜き \(s.posts)", score: s.posts, clip: false)
            }, r.list.count, r.hasMore)
        }
        let r = try await API.rankMoments(period, kind, offset: offset)
        return (visible(r.list) { blockKey($0.authorKey, $0.id) }.map { m in
            RankRow(id: String(m.id), song: m.song, start: m.seconds, end: m.endSeconds, sub: "\(m.kind.label)・\(clock(m.seconds))", score: period == "all" ? m.likes : (m.periodLikes ?? m.likes), clip: true, youtubeId: m.youtubeId)
        }, r.list.count, r.hasMore)
    }

    /// 1ページ目から読み直す
    private func load() async {
        let k = key
        error = nil
        do {
            let r = try await fetch(offset: 0)
            cache[k] = r.rows
            served[k] = r.count
            more[k] = r.hasMore && r.count < API.rankingMax
        } catch {
            if !Task.isCancelled, cache[k] == nil, k == key { self.error = error.localizedDescription }
        }
    }

    /// 続きを読み足す。同じ行が重なって返ってきたら（並びが読むあいだに変わったとき）落とす
    private func loadMore() async {
        let k = key
        guard more[k] == true, !loadingMore, let offset = served[k], offset < API.rankingMax else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let r = try await fetch(offset: offset)
            guard k == key else { return }
            let have = Set((cache[k] ?? []).map(\.id))
            cache[k, default: []] += r.rows.filter { !have.contains($0.id) }
            served[k] = offset + r.count
            more[k] = r.hasMore && r.count > 0 && offset + r.count < API.rankingMax
        } catch {
            // 読めなかったら、次に下まで来たときにもう一度
        }
    }
}
