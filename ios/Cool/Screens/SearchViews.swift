import SwiftUI

private let youtubeLink = /^(https?:\/\/)?((www|m|music)\.)?(youtube\.com|youtu\.be)\//.ignoresCase()

/// 版の違い（「(Live)」「[Remastered]」など）を除いた曲名
private let versionSuffix = /\s*[(（\[［【][^)）\]］】]*[)）\]］】]\s*$/

func titleKey(_ title: String) -> String {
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
    /// 曲を探すの形：すべて・曲・アーティストの切り替え、アーティスト、cool にある曲を先に、まだの曲には「切り抜く」
    var rich = false
    /// 初めての人に、検索欄を囲んで出す一言
    var guide: String?
    @State private var found: (term: String, songs: [Song], artists: [Artist], error: String?)?
    @State private var scope = 0
    /// cool で切り抜かれた曲（id ごと）。打った結果を、切り抜かれた曲とまだの曲に分ける
    @State private var clipped: [String: SongSummary] = [:]

    private var term: String { query.trimmingCharacters(in: .whitespaces) }
    private var isLink: Bool { term.firstMatch(of: youtubeLink) != nil }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: isLink ? "link" : "magnifyingglass").font(.system(size: 15, weight: .semibold)).foregroundStyle(Color.sub)
                TextField(placeholder, text: $query)
                    .font(AppFont.jp(15, bold: false))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.sub) }
                        .accessibilityLabel("消す")
                }
            }
            .padding(.horizontal, 16).frame(height: 48)
            .background(.white, in: Capsule())
            .tourRing(guide != nil)
            .overlay(alignment: .bottomTrailing) {
                if let guide { TourLabel(text: guide).offset(x: -16, y: 20).allowsHitTesting(false) }
            }
            // 札が下の見出しに隠れないように
            .zIndex(1)

            if isLink {
                LinkResolver(url: term, clipped: clipped)
            } else if !term.isEmpty {
                if rich { CoolSeg(items: ["すべて", "曲", "アーティスト"], on: $scope) }
                if let f = found, f.term == term {
                    if rich, f.error == nil {
                        SearchResults(songs: oneEach(f.songs), artists: f.artists, clipped: clipped, scope: scope)
                    } else if let e = f.error {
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
                async let songs = API.search(q)
                // アーティストは探せなくても曲は出す
                async let artists = rich ? ((try? await ITunes.artists(q)) ?? []) : []
                let (s, a) = try await (songs, artists)
                guard !Task.isCancelled else { return }
                // Apple のアーティスト名はローマ字で返ることがあるので、曲に付いている名前があればそちらを出す
                let named = a.map { x in Artist(id: x.id, name: s.first { $0.artistId == x.id }?.artistName ?? x.name) }
                found = (q, s, named, nil)
            } catch is CancellationError {
            } catch {
                guard !Task.isCancelled else { return }
                found = (q, [], [], error.localizedDescription)
            }
        }
        .task {
            if let list = try? await API.clippedSongs() { clipped = Dictionary(list.map { ($0.song.id, $0) }) { a, _ in a } }
        }
    }
}

/// 貼られた YouTube のリンクから曲の候補を出し、選んだ曲のその動画で曲の画面を開く
private struct LinkResolver: View {
    let url: String
    var clipped: [String: SongSummary] = [:]
    @State private var found: (url: String, data: Resolved?, error: String?)?
    @State private var busy = false
    @State private var picked: String?
    /// 選んだ曲でこの動画を使えなかったときの理由
    @State private var chooseError: String?
    @State private var route: SongRoute?

    var body: some View {
        Group {
            if let f = found, f.url == url {
                if let data = f.data { resolved(data) } else {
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
                picked = data.candidates.first?.id
            } catch {
                found = (url, nil, error.localizedDescription)
            }
        }
        .navigationDestination(item: $route) { r in
            SongView(songId: r.songId, video: r.video, startAt: r.start)
        }
    }

    @ViewBuilder private func resolved(_ data: Resolved) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            // 動画と、リンクの t= の位置
            HStack(spacing: 12) {
                AsyncImage(url: URL(string: "https://i.ytimg.com/vi/\(data.youtubeId)/mqdefault.jpg")) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                    .frame(width: 112, height: 63).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 3) {
                    Text(data.video.title).font(AppFont.jp(13)).lineLimit(2)
                    if let s = data.start { Text("\(clock(s)) から").font(AppFont.num(12)).foregroundStyle(Color.skyInk) }
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
            .accessibilityElement(children: .combine)
            if data.candidates.isEmpty {
                Text("曲が見つかりませんでした。曲名で探してみてください。").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 4)
            } else {
                Text("どの曲ですか？").font(AppFont.jp(16)).padding(.leading, 4).padding(.top, 6).accessibilityAddTraits(.isHeader)
                VStack(spacing: 0) {
                    ForEach(Array(data.candidates.enumerated()), id: \.element.id) { i, s in
                        if i > 0 { Divider().padding(.leading, 72) }
                        Button { picked = s.id } label: { candidate(s, on: picked == s.id) }.buttonStyle(.plain)
                    }
                }
                .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                Button { if let s = data.candidates.first(where: { $0.id == picked }) { choose(s, data) } } label: {
                    Label(data.start.map { "この曲の \(clock($0)) から切り抜く" } ?? "この曲で切り抜く", systemImage: "scissors").font(AppFont.jp(16))
                        .frame(maxWidth: .infinity).frame(height: 52).background(Color.sun, in: Capsule())
                        .opacity(busy || picked == nil ? 0.5 : 1)
                }
                .buttonStyle(.plain)
                .disabled(busy || picked == nil)
                .padding(.top, 6)
                if let chooseError { Text(chooseError).font(AppFont.jp(12)).foregroundStyle(.red).padding(.horizontal, 4) }
                Text("違うときは、曲名で探してください").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).frame(maxWidth: .infinity)
            }
        }
        .foregroundStyle(Color.ink)
    }

    private func candidate(_ s: Song, on: Bool) -> some View {
        let c = clipped[s.id]
        return HStack(spacing: 12) {
            Dial(size: 48, length: s.length, start: c?.top?.seconds ?? -1, end: c?.top?.endSeconds ?? -1, art: s.artwork(100))
            VStack(alignment: .leading, spacing: 2) {
                Text(s.title).font(AppFont.jp(15)).lineLimit(1)
                Text(c.map { "\(s.artistName)・切り抜き \($0.total)" } ?? "\(s.artistName)・\(clock(s.length))").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer()
            Image(systemName: on ? "checkmark.circle.fill" : "circle").font(.system(size: 22))
                .foregroundStyle(on ? Color.skyInk : Color.sub.opacity(0.5))
        }
        .padding(.horizontal, 12).frame(height: 68)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
    }

    private func choose(_ song: Song, _ data: Resolved) {
        busy = true
        chooseError = nil
        Task {
            defer { busy = false }
            do {
                try await API.saveSong(song)
                let video = try await API.addVideo(song.id, url: url)
                let same = video.youtubeId == data.youtubeId
                route = SongRoute(songId: song.id, video: video.youtubeId, start: same ? data.start : nil)
            } catch {
                // 曲と動画が合わないなど、使えなかった理由を出す（黙って何も起きないようにしない）
                chooseError = error.localizedDescription
            }
        }
    }
}

/// 打ったときの結果：アーティスト → 曲・cool で切り抜かれた → 曲・まだ切り抜かれていない
private struct SearchResults: View {
    let songs: [Song]
    let artists: [Artist]
    let clipped: [String: SongSummary]
    /// 0 すべて 1 曲 2 アーティスト
    let scope: Int

    var body: some View {
        let inCool = songs.compactMap { clipped[$0.id] }
        let notYet = songs.filter { clipped[$0.id] == nil }
        VStack(alignment: .leading, spacing: 10) {
            if scope != 1, !artists.isEmpty {
                heading("アーティスト")
                VStack(spacing: 0) {
                    ForEach(Array(artists.enumerated()), id: \.element.id) { i, a in
                        if i > 0 { Divider().padding(.leading, 72) }
                        NavigationLink(value: a) { ArtistRow(artist: a, art: songs.first { $0.artistId == a.id }?.artwork(100), inCool: clipped.values.filter { $0.song.artistId == a.id }.count) }
                            .buttonStyle(.plain)
                    }
                }
                .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            }
            if scope != 2 {
                if !inCool.isEmpty {
                    heading("曲・モルソで切り抜かれた")
                    VStack(spacing: 0) {
                        ForEach(Array(inCool.enumerated()), id: \.element.id) { i, s in
                            if i > 0 { Divider().padding(.leading, 72) }
                            NavigationLink(value: RankRoute(songId: s.song.id, start: nil, end: nil)) { ClippedSongRow(summary: s) }.buttonStyle(.plain)
                        }
                    }
                    .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                }
                if !notYet.isEmpty {
                    heading("曲・まだ切り抜かれていない").padding(.top, 4)
                    NotYetList(songs: notYet)
                }
            }
            if (scope == 2 && artists.isEmpty) || (scope == 1 && songs.isEmpty) || (scope == 0 && songs.isEmpty && artists.isEmpty) {
                Text("見つかりませんでした").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.horizontal, 8)
            }
            AppleCredit()
        }
        .foregroundStyle(Color.ink)
    }

    private func heading(_ t: String) -> some View {
        Text(t).font(AppFont.jp(14)).padding(.leading, 4).accessibilityAddTraits(.isHeader)
    }
}

/// まだ切り抜かれていない曲：Apple のジャケットの円盤（区間の弧なし）と「切り抜く」
struct NotYetList: View {
    let songs: [Song]

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(songs.enumerated()), id: \.element.id) { i, s in
                if i > 0 { Divider().padding(.leading, 72) }
                NavigationLink(value: s) {
                    HStack(spacing: 12) {
                        Dial(size: 48, length: 1, start: -1, end: -1, art: s.artwork(100))
                        VStack(alignment: .leading, spacing: 2) {
                            Text(s.title).font(AppFont.jp(15)).lineLimit(1)
                            Text("\(s.artistName)・\(clock(s.length))").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                        }
                        Spacer()
                        Label("切り抜く", systemImage: "scissors").font(AppFont.jp(12))
                            .padding(.horizontal, 12).frame(height: 32).background(Color.sun, in: Capsule())
                    }
                    .foregroundStyle(Color.ink)
                    .padding(.horizontal, 12).frame(height: 68)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityElement(children: .combine)
                .accessibilityHint("この曲を切り抜く")
            }
        }
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

private struct ArtistRow: View {
    let artist: Artist
    let art: URL?
    let inCool: Int

    var body: some View {
        HStack(spacing: 12) {
            AsyncImage(url: art) { $0.resizable().scaledToFill() } placeholder: {
                Image(systemName: "person.fill").font(.system(size: 20)).foregroundStyle(Color.sub)
                    .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.pale)
            }
            .frame(width: 46, height: 46).clipShape(Circle())
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(artist.name).font(AppFont.jp(15)).lineLimit(1)
                Text(inCool > 0 ? "モルソに \(inCool)曲" : "モルソにはまだありません").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.sub)
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 12).frame(height: 66)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// 「曲の情報は Apple Music から」
struct AppleCredit: View {
    var body: some View {
        HStack(spacing: 4) {
            Image(systemName: "applelogo").font(.system(size: 10))
            Text("曲の情報は Apple Music から").font(AppFont.jp(10, bold: false))
        }
        .foregroundStyle(Color.sub).frame(maxWidth: .infinity)
        .padding(.top, 4)
        .accessibilityElement(children: .combine)
    }
}

/// アーティストの曲の一覧。cool で切り抜かれた曲（切り抜きの多い順）→ まだの曲（cool にある曲が先、そのあと Apple のほかの曲）
struct ArtistView: View {
    let artist: Artist
    @State private var apple: [Song]?
    @State private var cool: API.ArtistSongs?
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 10) {
                Text(artist.name).font(AppFont.jp(24)).accessibilityAddTraits(.isHeader).padding(.top, 4)
                let clippedSongs = cool?.songs ?? []
                if !clippedSongs.isEmpty {
                    Text("モルソで切り抜かれた").font(AppFont.jp(14)).padding(.leading, 4)
                    VStack(spacing: 0) {
                        ForEach(Array(clippedSongs.enumerated()), id: \.element.id) { i, s in
                            if i > 0 { Divider().padding(.leading, 72) }
                            NavigationLink(value: RankRoute(songId: s.song.id, start: nil, end: nil)) { ClippedSongRow(summary: s) }.buttonStyle(.plain)
                        }
                    }
                    .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
                }
                if let apple {
                    let done = Set(clippedSongs.map(\.song.id))
                    let others = cool?.others ?? []
                    let known = done.union(others.map(\.id))
                    // 同じ曲名の版（Live・Instrumental など）は1つにまとめる。cool にある曲を先に残す
                    let rest = oneEach(others + apple.filter { !known.contains($0.id) })
                    if !rest.isEmpty {
                        Text("まだ切り抜かれていない").font(AppFont.jp(14)).padding(.leading, 4).padding(.top, 4)
                        NotYetList(songs: rest)
                    }
                    AppleCredit()
                } else if let error {
                    LoadFailed(message: error) { await load() }.frame(maxWidth: .infinity).padding(.top, 20)
                } else {
                    ProgressView().frame(maxWidth: .infinity).padding()
                }
            }
            .padding(.horizontal, 14)
            .padding(.bottom, 100)
        }
        .background(SkyBackground())
        .foregroundStyle(Color.ink)
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
    }

    private func load() async {
        async let c = coolSongs()
        do {
            apple = try await ITunes.artistSongs(artist.id)
            error = nil
        } catch {
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
        cool = await c
    }

    /// cool にある曲は web と同じ並びでサーバーに聞く。/api/artists がまだないサーバーでは、切り抜かれた曲の一覧から拾う
    private func coolSongs() async -> API.ArtistSongs? {
        if let r = try? await API.artist(artist.id) { return r }
        guard let list = try? await API.clippedSongs() else { return nil }
        let mine = list.filter { $0.song.artistId == artist.id }.sorted { $0.total > $1.total || ($0.total == $1.total && $0.score > $1.score) }
        return API.ArtistSongs(artist: nil, songs: mine, others: [])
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

struct ExploreView: View {
    @State private var query = ""
    @State private var popular = false
    @State private var kind: Kind?
    /// 読んだ一覧を、並び順と種類ごとに持っておく。切り替えたら先に出して、裏で読み直す
    @State private var results: [String: API.SongList] = [:]
    /// 続きを読んでいる一覧と、続きを読めなかった一覧
    @State private var loadingMore: String?
    @State private var moreFailed: String?
    @State private var failure: (key: String, error: String)?
    @Environment(\.tabActive) private var tabActive
    /// 種類ごとの数（丸の大きさ）。絞らずに全部の曲から数える
    @State private var all: [SongSummary] = []
    /// 引っぱって読み直したときに新しく入っていた曲。並びの上に出す
    @State private var fresh: Set<String> = []
    /// 引っぱって読み直し終えたら増やす（軽く震わせる）
    @State private var refreshed = 0

    private var key: String { "\(popular)-\(kind?.rawValue ?? "")" }

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("曲を探す").font(AppFont.jp(24)).accessibilityAddTraits(.isHeader)
                        Spacer()
                        AccountButton()
                    }
                    .padding(.top, 4)
                    // YouTube のリンクを貼っても探せる
                    SongSearch(query: $query, placeholder: "曲名・アーティスト名で探す", rich: true)
                    if query.isEmpty {
                        chips
                        list
                    }
                }
                .padding(.horizontal, 14)
                .padding(.bottom, 100)
            }
            .scrollIndicators(.hidden)
            // 下に引っぱって、すべての曲の一覧を読み直す。新しく入った曲は上に出す
            .refreshable { await refresh() }
        }
        .coolHaptic(.impact(weight: .light), trigger: refreshed)
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .navigationDestination(for: Artist.self) { ArtistView(artist: $0) }
        // cool にある曲は曲の詳細（聴く画面）へ。まだ切り抜かれていない曲は、今までどおり切り抜く画面へ
        .navigationDestination(for: RankRoute.self) { r in
            SongDetailView(songId: r.songId, clip: r.start.flatMap { s in r.end.map { (s, $0) } }, video: r.youtubeId)
        }
        .task { await loadAll() }
        .task(id: key) { await load() }
        .onChange(of: tabActive) { _, on in
            guard on else { return }
            Task { await loadAll() }
            Task { await load() }
        }
    }

    private func loadAll() async {
        if let songs = try? await API.clippedSongs() { all = songs }
    }

    private func refresh() async {
        let before = Set((results[key]?.songs ?? []).map(\.id))
        async let a: Void = loadAll()
        await load()
        await a
        if let now = results[key], !before.isEmpty {
            let added = Set(now.songs.map(\.id)).subtracting(before)
            withAnimation(.spring(response: 0.4, dampingFraction: 0.85)) { fresh = added }
        }
        refreshed += 1
    }

    /// 並び：引っぱって新しく入った曲を上に、あとは選んだ順
    private func ordered(_ songs: [SongSummary]) -> [SongSummary] {
        guard !fresh.isEmpty else { return songs }
        return songs.filter { fresh.contains($0.id) } + songs.filter { !fresh.contains($0.id) }
    }

    private func load() async {
        let (k, popular, kind) = (key, popular, kind)
        do {
            // 前に見ていたところまで読む（ほかのタブから戻ったとき、一覧が短くならないように）
            results[k] = try await API.songs(first: results[k]?.read ?? 0, popular: popular, kind: kind)
            if failure?.key == k { failure = nil }
        } catch {
            if !Task.isCancelled { failure = (k, error.localizedDescription) }
        }
    }

    private func loadMore() async {
        let (k, popular, kind) = (key, popular, kind)
        guard loadingMore != k, let list = results[k], list.hasMore else { return }
        loadingMore = k
        moreFailed = nil
        do {
            let next = try await API.moreSongs(list, popular: popular, kind: kind)
            // 待っている間に読み直していたら、そちらを残す
            if results[k]?.read == list.read { results[k] = next }
        } catch {
            moreFailed = k
        }
        if loadingMore == k { loadingMore = nil }
    }

    /// 種類は横に流れる札。数は全曲の切り抜きで、多い順。0 は薄く。押すと絞り、もう一度で戻す
    private var chips: some View {
        var totals: [Kind: Int] = [:]
        for s in all { for (k, n) in s.kinds ?? [:] { if let kk = Kind(rawValue: k) { totals[kk, default: 0] += n } } }
        let kinds = Kind.allCases.sorted { (totals[$0] ?? 0) > (totals[$1] ?? 0) }
        return ScrollView(.horizontal) {
            HStack(spacing: 6) {
                chip("すべて", nil, kind == nil) { kind = nil }
                ForEach(kinds) { k in chip(k.label, totals[k] ?? 0, kind == k) { kind = kind == k ? nil : k } }
            }
        }
        .scrollIndicators(.hidden)
        .scrollClipDisabled()
        .accessibilityElement(children: .contain)
        .accessibilityLabel("種類で絞る")
    }

    private func chip(_ label: String, _ n: Int?, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 4) {
                Text(label).font(AppFont.jp(12))
                if let n { Text("\(n)").font(AppFont.num(11)).foregroundStyle(on ? .white.opacity(0.85) : Color.sub) }
            }
            .foregroundStyle(on ? .white : (n == 0 ? Color.sub : Color.ink))
            .padding(.horizontal, 12).frame(height: 30)
            .background(on ? Color.skyInk : .white.opacity(0.85), in: Capsule())
            .frame(minHeight: 44)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(n.map { "\(label) \($0)" } ?? label)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// すべての曲：見出し・曲の数・新しい順／多い順を1行に
    private var list: some View {
        // 下まで来たときだけ続きを読むよう、行は見えるところまで作る
        LazyVStack(spacing: 0) {
            HStack {
                Text(kind.map { "\($0.label)の曲" } ?? "すべての曲").font(AppFont.jp(15)).lineLimit(1)
                if let n = results[key]?.total { Text("\(n)").font(AppFont.num(13)).foregroundStyle(Color.sub) }
                Spacer(minLength: 8)
                CoolSeg(items: ["新しい順", "多い順"], on: Binding(get: { popular ? 1 : 0 }, set: { popular = $0 == 1 })).fixedSize()
            }
            .padding(.horizontal, 14).padding(.top, 12).padding(.bottom, 4)
            if let found = results[key] {
                if found.songs.isEmpty {
                    Text("まだ切り抜かれた曲がありません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(14)
                } else {
                    ForEach(Array(ordered(found.songs).enumerated()), id: \.element.id) { i, s in
                        if i > 0 { Divider().padding(.leading, 72) }
                        NavigationLink(value: RankRoute(songId: s.song.id, start: nil, end: nil)) { ClippedSongRow(summary: s, on: kind) }
                            .buttonStyle(.plain)
                    }
                    if found.hasMore, moreFailed == key {
                        Button("続きを読み込む") { Task { await loadMore() } }
                            .font(AppFont.jp(13)).foregroundStyle(Color.skyInk)
                            .frame(maxWidth: .infinity, minHeight: 52)
                    } else if found.hasMore {
                        ProgressView().frame(maxWidth: .infinity).frame(height: 52)
                            // 続きを足すと印は作り直され、まだ見えていればもう一度読む
                            .id(found.read)
                            .onAppear { Task { await loadMore() } }
                    }
                }
            } else if let f = failure, f.key == key {
                LoadFailed(message: f.error) { await load() }.frame(maxWidth: .infinity).padding(.vertical, 20)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding()
            }
        }
        .padding(.bottom, 6)
        .background(.white, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
    }
}

/// 切り抜かれた曲の行（高さ 66）。いちばん反応の多い区間の円盤・曲名・アーティストと本数・多い種類の札を2つまで
struct ClippedSongRow: View {
    let summary: SongSummary
    /// 絞っている種類。札を水色の地に白い文字にする
    var on: Kind? = nil

    var body: some View {
        let s = summary
        let kinds = Kind.allCases.compactMap { k in (s.kinds?[k.rawValue]).map { (k, $0) } }.sorted { $0.1 > $1.1 }
        // 絞っている種類は、多い2つに入らなくても先に出す
        let shown = Array((kinds.filter { $0.0 == on } + kinds.filter { $0.0 != on }).prefix(2))
        HStack(spacing: 12) {
            Dial(size: 46, length: s.song.length, start: s.top?.seconds ?? -1, end: s.top?.endSeconds ?? -1, art: s.song.artwork(100))
            VStack(alignment: .leading, spacing: 2) {
                Text(s.song.title).font(AppFont.jp(15)).lineLimit(1)
                Text("\(s.song.artistName)・切り抜き \(s.total)").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                if !shown.isEmpty {
                    HStack(spacing: 4) {
                        ForEach(shown, id: \.0) { k, n in
                            Text("\(k.label) \(n)").font(AppFont.jp(11)).foregroundStyle(k == on ? .white : Color.skyInk)
                                .padding(.horizontal, 8).frame(height: 20)
                                .background(k == on ? Color.skyInk : Color.pale, in: Capsule())
                        }
                    }
                }
            }
            Spacer(minLength: 4)
            Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.sub)
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 12).frame(height: 66)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

struct PostView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""
    @Environment(\.replying) private var replying
    /// 開いたときの「さっき聴いた曲」
    @State private var heard: [HeardSong] = HeardSongs.shared.list
    @State private var recent: [API.MeMoment] = []
    /// お返しに選べる、自分の切り抜き（新しい順）
    @State private var mine: [API.MeMoment] = []
    /// 「友だちに送る」のシートを出している、自分の切り抜き
    @State private var sending: API.MeMoment?
    /// 初めての人への案内を出しているか
    @State private var guided = !Prefs.shared.pickGuided && !Prefs.shared.knowsCut
    @State private var closing = false
    private let mineCount = 12
    /// 文字を打つ前から選べる曲。はじめての人は「最近反応した曲」がないので、これがないと検索欄の下が空になる
    @State private var suggested: (title: String, songs: [Song])?
    private let suggestedCount = 20

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0xFFE89A), .paper], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text(replying ? "お返しに1曲送る" : "どの曲を切り抜く？").font(AppFont.jp(26)).lineLimit(1).minimumScaleFactor(0.8)
                        Spacer()
                        Button {
                            closing = true
                            dismiss()
                        } label: {
                            Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink)
                                .frame(width: 40, height: 40).background(.white, in: Circle())
                        }
                        .accessibilityLabel("閉じる")
                    }
                    SongSearch(query: $query, placeholder: "曲名か YouTube のリンク", guide: guided && !replying ? "好きな曲の名前を入れる" : nil)
                        .zIndex(1)
                    if query.isEmpty {
                        if replying {
                            discs("自分の切り抜きから送る", mine) { m in
                                Button { sending = m } label: { disc(m.song, picked: (m.seconds, m.endSeconds)) }
                            }
                        } else {
                            discs("さっき聴いた曲", heard) { h in
                                NavigationLink(value: h) { disc(h.song, other: (h.start, h.end)) }
                            }
                            discs("最近反応した曲", recent) { m in
                                NavigationLink(value: m.song) { disc(m.song, other: (m.seconds, m.endSeconds)) }
                            }
                        }
                    }
                    if query.isEmpty {
                        if let s = suggested {
                            if !s.songs.isEmpty {
                                Text(s.title).font(AppFont.jp(15)).padding(.leading, 4).accessibilityAddTraits(.isHeader)
                                Card(padding: 8) {
                                    LazyVStack(spacing: 0) {
                                        ForEach(s.songs) { song in
                                            NavigationLink(value: song) { SongRow(song: song) }
                                                .buttonStyle(.plain)
                                        }
                                    }
                                }
                            }
                        } else {
                            ProgressView().frame(maxWidth: .infinity).padding(.top, 24)
                        }
                    }
                }
                .padding(18)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        // 聴いていた動画のまま開くので、動画を選び直さない
        .navigationDestination(for: HeardSong.self) { SongView(songId: $0.id, known: $0.song, video: $0.youtubeId) }
        .sheet(item: $sending) { m in SendSheet(m: m.moment, song: m.song) }
        .onChange(of: query) { endGuide() }
        // 曲を選ぶと、切り抜く画面に隠れてここに来る。選ばずに閉じたときは、次も出す
        .onDisappear { if !closing { endGuide() } }
        .task {
            Track.send(.post_open)
            guard let me = try? await API.me() else { return }
            mine = Array(me.mine.prefix(mineCount))
            var seen = Set(heard.map(\.id))
            recent = Array((me.reacted + me.mine).filter { seen.insert($0.song.id).inserted }.prefix(8))
        }
        .task {
            guard suggested == nil else { return }
            await loadSuggested()
        }
    }

    private func endGuide() {
        guard guided, !replying else { return }
        guided = false
        Prefs.shared.pickGuided = true
    }

    /// Apple のランキングが読めないときは、cool でよく切り抜かれている曲を出す
    private func loadSuggested() async {
        var next: (title: String, songs: [Song]) = ("いま人気の曲", (try? await ITunes.mostPlayed()) ?? [])
        if next.songs.isEmpty {
            next = ("よく切り抜かれている曲", ((try? await API.clippedSongs()) ?? []).map(\.song))
        }
        // 画面を離れて取り消されたときは、空のまま決めてしまわず、次に開いたときに読み直す
        guard !Task.isCancelled else { return }
        suggested = (next.title, Array(next.songs.prefix(suggestedCount)))
    }

    /// 横に並べる曲の円盤。中身がなければ見出しも出さない
    @ViewBuilder private func discs<T: Identifiable, Row: View>(_ title: String, _ items: [T], @ViewBuilder row: @escaping (T) -> Row) -> some View {
        if !items.isEmpty {
            Text(title).font(AppFont.jp(15)).padding(.leading, 4).accessibilityAddTraits(.isHeader)
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: 14) {
                    ForEach(items) { row($0).buttonStyle(.plain) }
                }
                .padding(.horizontal, 4)
            }
            .scrollIndicators(.hidden)
        }
    }

    private func disc(_ song: Song, picked: (Double, Double) = (-1, -1), other: (Double, Double)? = nil) -> some View {
        VStack(spacing: 6) {
            Dial(size: 84, length: song.length, start: picked.0, end: picked.1, art: song.artwork(300), others: other.map { [$0] } ?? [])
            Text(song.title).font(AppFont.jp(12)).lineLimit(1).frame(maxWidth: 100)
        }
        .foregroundStyle(Color.ink)
    }
}
