import SwiftUI

private let youtubeLink = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//.ignoresCase()

/// 版の違い（「(Live)」「[Remastered]」など）を除いた曲名
private let versionSuffix = /\s*[(（\[［【][^)）\]］】]*[)）\]］】]\s*$/

private func titleKey(_ title: String) -> String {
    let base = title.replacing(versionSuffix, with: "").trimmingCharacters(in: .whitespaces)
    return (base.isEmpty ? title : base).precomposedStringWithCompatibilityMapping.lowercased().replacing(/\s+/, with: "")
}

/// 同じアーティストの同じ曲名は1つにまとめる。版の付いていないものを残す
func oneEach(_ songs: [Song]) -> [Song] {
    var order: [String] = []
    var groups: [String: [Song]] = [:]
    for s in songs {
        let key = "\(s.artistId):\(titleKey(s.title))"
        if groups[key] == nil { order.append(key) }
        groups[key, default: []].append(s)
    }
    return order.compactMap { k in
        let list = groups[k] ?? []
        return list.first { (try? versionSuffix.firstMatch(in: $0.title)) == nil } ?? list.first
    }
}

/// 曲の画面を、動画と始める位置を決めて開く
struct SongRoute: Hashable {
    let songId: String
    var video: String? = nil
    var start: Double? = nil
    /// 渡すと start〜end をくり返す
    var end: Double? = nil
}

// Apple は同じ回線から検索が続くと数分断るので、打ち終わってから送る
private let typingPause: Duration = .milliseconds(500)

struct SongSearch: View {
    @Binding var query: String
    var placeholder = "曲名・アーティスト名、または YouTube のリンクを貼る"
    @State private var found: (term: String, songs: [Song], error: String?)?

    private var term: String { query.trimmingCharacters(in: .whitespaces) }
    private var isLink: Bool { term.firstMatch(of: youtubeLink) != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.sub)
                TextField(placeholder, text: $query)
                    .font(AppFont.jp(16, bold: false))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.sub) }
                        .accessibilityLabel("消す")
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 13)
            .background(.white, in: Capsule())

            if isLink {
                LinkResolver(url: term)
            } else if !term.isEmpty {
                if let f = found, f.term == term {
                    if let e = f.error {
                        Text(e).font(AppFont.jp(13)).foregroundStyle(.red).padding(.horizontal, 8)
                    } else if f.songs.isEmpty {
                        Text("見つかりませんでした").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 8)
                    } else {
                        Card(padding: 8) {
                            VStack(spacing: 0) {
                                ForEach(oneEach(f.songs)) { s in
                                    NavigationLink(value: s) { SongRow(song: s) }
                                        .buttonStyle(.plain)
                                }
                            }
                        }
                    }
                } else {
                    // 待っている間も出して、反応がないように見せない
                    Text("探しています…").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 8)
                        .accessibilityAddTraits(.updatesFrequently)
                }
            }
        }
        .task(id: query) {
            let q = term
            guard !q.isEmpty, !isLink else { return }
            try? await Task.sleep(for: typingPause)
            guard !Task.isCancelled else { return }
            do {
                let songs = try await API.search(q)
                guard !Task.isCancelled else { return }
                found = (q, songs, nil)
            } catch is CancellationError {
            } catch {
                guard !Task.isCancelled else { return }
                found = (q, [], error.localizedDescription)
            }
        }
    }
}

/// 貼られた YouTube のリンクから曲の候補を出し、選ぶとその動画で曲の画面を開く
private struct LinkResolver: View {
    let url: String
    @State private var found: (url: String, data: Resolved?, error: String?)?
    @State private var busy = false
    @State private var route: SongRoute?

    var body: some View {
        Group {
            if let f = found, f.url == url {
                if let data = f.data {
                    Card(padding: 14) {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 6) {
                                Text("どの曲ですか？").font(AppFont.jp(15))
                                if let s = data.start { Text("\(clock(s)) から").font(AppFont.num(12)).foregroundStyle(Color.sub) }
                            }
                            if data.candidates.isEmpty {
                                Text("曲が見つかりませんでした。曲名で探してみてください。").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                            }
                            ForEach(data.candidates) { s in
                                Button { choose(s, data) } label: { SongRow(song: s) }
                                    .buttonStyle(.plain)
                                    .disabled(busy)
                            }
                        }
                    }
                } else {
                    Text(f.error ?? "動画を調べられませんでした").font(AppFont.jp(13)).foregroundStyle(.red).padding(.horizontal, 8)
                }
            } else {
                Text("動画を調べています…").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 8)
            }
        }
        .task(id: url) {
            do {
                let data = try await API.resolve(url)
                found = (url, data, nil)
            } catch {
                found = (url, nil, error.localizedDescription)
            }
        }
        .navigationDestination(item: $route) { r in
            SongView(songId: r.songId, video: r.video, startAt: r.start)
        }
    }

    private func choose(_ song: Song, _ data: Resolved) {
        busy = true
        Task {
            defer { busy = false }
            try? await API.saveSong(song)
            guard let video = try? await API.addVideo(song.id, url: url) else { return }
            let same = video.youtubeId == data.youtubeId
            route = SongRoute(songId: song.id, video: video.youtubeId, start: same ? data.start : nil)
        }
    }
}

struct SongRow: View {
    let song: Song
    var trailing: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            AsyncImage(url: song.artwork(100)) { $0.resizable().scaledToFill() } placeholder: { Color.pale }
                .frame(width: 48, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(song.title).font(AppFont.jp(15)).lineLimit(1)
                Text(song.artistName).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer()
            if let trailing { Text(trailing).font(AppFont.num(14)).foregroundStyle(Color.sub) }
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 10).padding(.vertical, 8)
        .contentShape(Rectangle())
    }
}

/// 折り返して並べる
struct FlowLayout: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let rows = arrange(proposal.width ?? .infinity, subviews)
        return CGSize(width: proposal.width ?? rows.map(\.width).max() ?? 0, height: rows.map(\.height).reduce(0, +) + spacing * CGFloat(max(0, rows.count - 1)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var y = bounds.minY
        for row in arrange(bounds.width, subviews) {
            var x = bounds.minX
            for i in row.items {
                let s = subviews[i].sizeThatFits(.unspecified)
                subviews[i].place(at: CGPoint(x: x, y: y + (row.height - s.height) / 2), proposal: .unspecified)
                x += s.width + spacing
            }
            y += row.height + spacing
        }
    }

    private func arrange(_ width: CGFloat, _ subviews: Subviews) -> [(items: [Int], width: CGFloat, height: CGFloat)] {
        var rows: [(items: [Int], width: CGFloat, height: CGFloat)] = []
        var cur: (items: [Int], width: CGFloat, height: CGFloat) = ([], 0, 0)
        for i in subviews.indices {
            let s = subviews[i].sizeThatFits(.unspecified)
            let add = cur.items.isEmpty ? s.width : cur.width + spacing + s.width
            if add > width, !cur.items.isEmpty {
                rows.append(cur)
                cur = ([i], s.width, s.height)
            } else {
                cur = (cur.items + [i], add, max(cur.height, s.height))
            }
        }
        if !cur.items.isEmpty { rows.append(cur) }
        return rows
    }
}

struct ExploreView: View {
    @State private var query = ""
    @State private var popular = false
    @State private var kind: Kind?
    /// 読んだ一覧を、並び順と種類ごとに持っておく。切り替えたら先に出して、裏で読み直す
    @State private var results: [String: [SongSummary]] = [:]
    @State private var failure: (key: String, error: String)?
    @Environment(\.tabActive) private var tabActive
    /// 種類ごとの数（丸の大きさ）。絞らずに全部の曲から数える
    @State private var all: [SongSummary] = []

    private var key: String { "\(popular)-\(kind?.rawValue ?? "")" }

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    HStack {
                        Text("曲を探す").font(AppFont.jp(28))
                        Spacer()
                        AccountButton()
                    }
                    SongSearch(query: $query, placeholder: "曲名・アーティスト名")
                    if query.isEmpty {
                        bubbles
                        list
                    }
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .task { await loadAll() }
        .task(id: key) { await load() }
        .onChange(of: tabActive) { _, on in
            guard on else { return }
            Task { await loadAll() }
            Task { await load() }
        }
    }

    private func loadAll() async {
        if let songs = try? await API.clippedSongs(popular: true) { all = songs }
    }

    private func load() async {
        let (k, popular, kind) = (key, popular, kind)
        do {
            results[k] = try await API.clippedSongs(popular: popular, kind: kind)
            if failure?.key == k { failure = nil }
        } catch {
            if !Task.isCancelled { failure = (k, error.localizedDescription) }
        }
    }

    private var bubbles: some View {
        var totals: [Kind: Int] = [:]
        for s in all { for (k, n) in s.kinds ?? [:] { if let kk = Kind(rawValue: k) { totals[kk, default: 0] += n } } }
        let maxN = max(1, totals.values.max() ?? 0)
        return FlowLayout(spacing: 8) {
            ForEach(Kind.allCases) { k in
                let n = totals[k] ?? 0
                let d = (max(CGFloat(k.label.count * 14 + 20), 64) + CGFloat(n) / CGFloat(maxN) * 56).rounded()
                let on = kind == k
                Button { kind = on ? nil : k } label: {
                    VStack(spacing: 0) {
                        Text(k.label).font(AppFont.jp(d > 100 ? 15 : 13)).lineLimit(1).fixedSize()
                        Text("\(n)").font(AppFont.num(12)).foregroundStyle(on ? Color.ink.opacity(0.7) : Color.sub)
                    }
                    .foregroundStyle(Color.ink)
                    .frame(width: d, height: d)
                    .background(on ? Color.sun : .white, in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(k.label) \(n)")
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("種類で絞る")
    }

    private var list: some View {
        Card(padding: 8) {
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Text(kind.map { "\($0.label)の曲" } ?? "すべての曲").font(AppFont.jp(15))
                    Spacer()
                    HStack(spacing: 2) {
                        seg("新しい順", !popular) { popular = false }
                        seg("多い順", popular) { popular = true }
                    }
                    .padding(3).background(Color.pale, in: Capsule())
                }
                .padding(10)
                if let songs = results[key] {
                    if songs.isEmpty {
                        Text("まだ切り抜かれた曲がありません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(10)
                    } else {
                        ForEach(songs) { s in
                            NavigationLink(value: s.song) { ClippedSongRow(summary: s) }
                                .buttonStyle(.plain)
                        }
                    }
                } else if let f = failure, f.key == key {
                    Text(f.error).font(AppFont.jp(13)).foregroundStyle(.red).padding(10)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding()
                }
            }
        }
    }

    private func seg(_ t: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(t).font(AppFont.jp(12))
                .foregroundStyle(on ? .white : Color.ink)
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(on ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// 切り抜かれた曲の行。いちばん反応の多い区間のレコードと、種類の内訳
private struct ClippedSongRow: View {
    let summary: SongSummary

    var body: some View {
        let s = summary
        HStack(spacing: 12) {
            Dial(
                size: 68, length: s.song.length, start: s.top?.seconds ?? -1, end: s.top?.endSeconds ?? -1, art: s.song.artwork(100),
                others: (s.marks ?? []).map { ($0.seconds, $0.endSeconds) }
            )
            VStack(alignment: .leading, spacing: 2) {
                Text(s.song.title).font(AppFont.jp(15)).lineLimit(1)
                Text("\(s.song.artistName)・切り抜き \(s.total)").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                let kinds = Kind.allCases.compactMap { k in (s.kinds?[k.rawValue]).map { "\(k.label) \($0)" } }
                if !kinds.isEmpty {
                    Text(kinds.joined(separator: "・")).font(AppFont.jp(11)).foregroundStyle(Color.skyInk).lineLimit(1)
                }
            }
            Spacer(minLength: 4)
            if let top = s.top { Text(clock(top.seconds)).font(AppFont.num(14)) }
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 10).padding(.vertical, 8)
        .contentShape(Rectangle())
    }
}

struct PostView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @State private var recent: [API.MeMoment] = []

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0xFFE89A), .paper], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text("切り抜く").font(AppFont.jp(28))
                        Spacer()
                        Button { dismiss() } label: {
                            Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink)
                                .frame(width: 40, height: 40).background(.white, in: Circle())
                        }
                        .accessibilityLabel("閉じる")
                    }
                    HStack(spacing: 6) {
                        step(1, "曲を選ぶ", on: true)
                        step(2, "流しながら2回タップ", on: false)
                        step(3, "種類を選ぶ", on: false)
                    }
                    SongSearch(query: $query, placeholder: "曲名か YouTube のリンク")
                    Text("曲を選んだあと、2:14 のように時間を打っても選べます。")
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 8)
                    if query.isEmpty && !recent.isEmpty {
                        Text("最近反応した曲").font(AppFont.jp(15)).padding(.leading, 4)
                        ScrollView(.horizontal) {
                            HStack(alignment: .top, spacing: 14) {
                                ForEach(recent) { m in
                                    NavigationLink(value: m.song) {
                                        VStack(spacing: 6) {
                                            Dial(size: 84, length: m.song.length, start: -1, end: -1, art: m.song.artwork(300), others: [(m.seconds, m.endSeconds)])
                                            Text(m.song.title).font(AppFont.jp(12)).lineLimit(1).frame(maxWidth: 100)
                                        }
                                        .foregroundStyle(Color.ink)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            .padding(.horizontal, 4)
                        }
                        .scrollIndicators(.hidden)
                    }
                }
                .padding(18)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .task {
            Track.send(.post_open)
            guard let me = try? await API.me() else { return }
            var seen = Set<String>()
            recent = Array((me.reacted + me.mine).filter { seen.insert($0.song.id).inserted }.prefix(8))
        }
    }

    private func step(_ n: Int, _ label: String, on: Bool) -> some View {
        HStack(spacing: 5) {
            Text("\(n)").font(AppFont.num(11)).foregroundStyle(on ? .white : Color.ink)
                .frame(width: 18, height: 18).background(on ? Color.ink : .white, in: Circle())
            Text(label).font(AppFont.jp(11))
        }
        .padding(.horizontal, 8).padding(.vertical, 5)
        .background(.white.opacity(on ? 1 : 0.7), in: Capsule())
    }
}
