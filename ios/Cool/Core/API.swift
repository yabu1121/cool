import Foundation

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

enum API {
    static let base: URL = {
        #if DEBUG
        return URL(string: "http://localhost:5179")!
        #else
        return URL(string: "https://morceau.y4bu.net")!
        #endif
    }()

    static var deviceId: String {
        let key = "cool:device"
        if let id = Shared.defaults.string(forKey: key) { return id }
        let id = UUID().uuidString.lowercased()
        Shared.defaults.set(id, forKey: key)
        return id
    }

    private static let decoder = JSONDecoder()

    private static func send<T: Decodable>(_ path: String, method: String = "GET", body: [String: Any]? = nil) async throws -> T {
        var req = URLRequest(url: URL(string: path, relativeTo: base)!)
        req.httpMethod = method
        if let token = Keychain.read() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, res) = try await URLSession.shared.data(for: req)
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(status) else {
            let message = (try? JSONSerialization.jsonObject(with: data) as? [String: Any])?["error"] as? String
            throw APIError(message: message ?? "通信に失敗しました")
        }
        return try decoder.decode(T.self, from: data)
    }

    struct FeedResponse: Decodable { let moments: [FeedMoment] }
    struct SongsResponse: Decodable {
        let songs: [SongSummary]
        /// 絞った中の、全部の曲の数
        var total: Int?
    }
    struct ReactResponse: Decodable { let reactions: ReactionCounts }
    struct MarkResponse: Decodable { let moment: Moment; let editToken: String }
    struct OK: Decodable { let ok: Bool }

    struct FeedPage: Decodable {
        let moments: [FeedMoment]
        /// 続きを読む位置。もうなければ nil
        let next: String?
    }

    /// 新着。before を渡すと、それより古い切り抜きを返す
    static func feed(before: String? = nil) async throws -> FeedPage {
        var c = URLComponents()
        c.path = "/api/moments"
        if let before { c.queryItems = [URLQueryItem(name: "before", value: before)] }
        return try await send(c.string!)
    }

    static func weeklyTop() async throws -> [FeedMoment] {
        let r: FeedResponse = try await send("/api/ranking?period=week&type=moments")
        return r.moments
    }

    struct MomentResponse: Decodable { let moment: Moment; let song: Song }

    static func moment(_ id: Int) async throws -> MomentResponse {
        try await send("/api/moments/\(id)")
    }

    struct MeMoment: Decodable, Identifiable {
        let id: Int
        let seconds: Double
        let endSeconds: Double
        let song: Song
        var songId: String?
        var youtubeId: String?
        var kind: Kind?
        var body: String?
        var authorKey: String?
        var createdAt: String?
        /// 自分が付けたリアクション（反応したものだけ）
        var kinds: [Reaction]?
        /// 反応した時（反応したものだけ）
        var at: String?

        var moment: Moment {
            Moment(id: id, songId: songId ?? song.id, seconds: seconds, endSeconds: endSeconds, youtubeId: youtubeId, kind: kind ?? .vocal, body: body ?? "", likes: 0, authorKey: authorKey, createdAt: createdAt ?? "")
        }
    }

    struct Deletion: Decodable, Equatable { let purgeAt: String }

    struct MeResponse: Decodable {
        let user: AuthUser?
        let deletion: Deletion?
        var reacted: [MeMoment]
        var mine: [MeMoment]
    }

    // MARK: 自分の棚（ログインしている人だけ。していなければ 401）

    /// 名前を付けた棚。曲は並べた順
    struct Shelf: Decodable, Identifiable, Equatable {
        let id: String
        var name: String
        var songs: [Song]
        static func == (a: Shelf, b: Shelf) -> Bool { a.id == b.id && a.name == b.name && a.songs.map(\.id) == b.songs.map(\.id) }
    }
    private struct ShelvesResponse: Decodable { let shelves: [Shelf] }
    private struct ShelfResponse: Decodable { let shelf: Shelf }

    /// 1人で作れる棚の数と、1つの棚に置ける曲の数、名前の長さ
    static let shelvesMax = 20
    static let shelfSongsMax = 100
    static let shelfNameMax = 20

    static func shelves() async throws -> [Shelf] {
        let r: ShelvesResponse = try await send("/api/shelves")
        return r.shelves
    }

    static func createShelf(_ name: String) async throws -> Shelf {
        let r: ShelfResponse = try await send("/api/shelves", method: "POST", body: ["name": name])
        return r.shelf
    }

    static func renameShelf(_ id: String, _ name: String) async throws -> Shelf {
        let r: ShelfResponse = try await send("/api/shelves/\(id)", method: "PATCH", body: ["name": name])
        return r.shelf
    }

    static func deleteShelf(_ id: String) async throws {
        let _: OK = try await send("/api/shelves/\(id)", method: "DELETE")
    }

    /// 棚の中身と並びを丸ごと置き換える（足す・並べ替える・外すを1つで）
    static func setShelfSongs(_ id: String, _ songIds: [String]) async throws -> Shelf {
        let r: ShelfResponse = try await send("/api/shelves/\(id)/songs", method: "PUT", body: ["songIds": songIds])
        return r.shelf
    }

    /// /api/me が一度に返すリアクションの数の上限（サーバーの limit と同じ）
    static let reactedMax = 600

    static func me() async throws -> MeResponse {
        var c = URLComponents()
        c.path = "/api/me"
        c.queryItems = [URLQueryItem(name: "deviceId", value: deviceId)]
        return try await send(c.string!)
    }

    private struct Exchanged: Decodable { let token: String }

    static func exchange(_ code: String, verifier: String) async throws -> String {
        let r: Exchanged = try await send("/api/app/exchange", method: "POST", body: ["code": code, "verifier": verifier])
        return r.token
    }

    struct AuthConfig: Decodable { let review: Bool? }

    /// サーバーが開けているログインの口。review は審査用のメールでのログイン
    static func authConfig() async throws -> AuthConfig {
        try await send("/api/auth-config")
    }

    /// 審査用のメールとパスワードでログインし、セッションの値をもらう
    static func reviewLogin(email: String, password: String) async throws -> String {
        let r: Exchanged = try await send("/api/app/review-login", method: "POST", body: ["email": email, "password": password])
        return r.token
    }

    /// Apple でサインイン。サーバー（better-auth）は ID トークンを確かめ、セッションの値を set-auth-token ヘッダーで返す
    static func signInWithApple(idToken: String, nonce: String, user: [String: Any]?) async throws -> String {
        var token: [String: Any] = ["token": idToken, "nonce": nonce]
        if let user { token["user"] = user }
        var req = URLRequest(url: base.appending(path: "api/auth/sign-in/social"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["provider": "apple", "idToken": token])
        let (_, res) = try await URLSession.shared.data(for: req)
        guard let http = res as? HTTPURLResponse, (200..<300).contains(http.statusCode),
              let session = http.value(forHTTPHeaderField: "set-auth-token"), !session.isEmpty else {
            throw APIError(message: "ログインできませんでした")
        }
        return session
    }

    static func claim() async throws {
        let _: OK = try await send("/api/me/claim", method: "POST", body: ["deviceId": deviceId])
    }

    private struct DeleteResponse: Decodable { let purgeAt: String }

    static func deleteAccount(reasons: [String], note: String) async throws -> String {
        let r: DeleteResponse = try await send("/api/me/delete", method: "POST", body: ["confirm": true, "reasons": reasons, "note": note])
        return r.purgeAt
    }

    static func cancelDelete() async throws {
        let _: OK = try await send("/api/me/delete/cancel", method: "POST", body: [:])
    }

    /// プッシュを受け取る端末を登録する。prefs は知らせること（reaction・ranking・admin・quiet）
    static func registerPush(token: String, environment: String, prefs: [String: Bool]) async throws {
        let _: OK = try await send("/api/push/register", method: "POST", body: ["deviceId": deviceId, "token": token, "environment": environment, "prefs": prefs])
    }

    static func unregisterPush(token: String?) async throws {
        var body: [String: Any] = ["deviceId": deviceId]
        if let token { body["token"] = token }
        let _: OK = try await send("/api/push/unregister", method: "POST", body: body)
    }

    static func signOut() async {
        struct Out: Decodable {}
        let _: Out? = try? await send("/api/auth/sign-out", method: "POST", body: [:])
    }

    struct RankedMoment: Decodable, Identifiable {
        let id: Int
        let seconds: Double
        let endSeconds: Double
        var youtubeId: String?
        let kind: Kind
        let likes: Int
        let periodLikes: Int?
        var authorKey: String?
        let song: Song
    }

    struct RankedSong: Decodable, Identifiable {
        let song: Song
        let posts: Int
        let likes: Int
        let score: Int
        let sample: Moment?
        var id: String { song.id }
    }

    /// hasMore は続きを読めるサーバーだけが返す。返さなければ続きはないとみなす
    private struct MomentRanking: Decodable { let moments: [RankedMoment]; let hasMore: Bool? }
    private struct SongRanking: Decodable { let songs: [RankedSong]; let hasMore: Bool? }

    /// ランキングの1回に読む数と、読み足せる上限
    static let rankingPage = 30
    static let rankingMax = 100

    private static func rankingPath(_ period: String, _ type: String, _ kind: Kind?, offset: Int) -> String {
        var c = URLComponents()
        c.path = "/api/ranking"
        c.queryItems = [URLQueryItem(name: "period", value: period), URLQueryItem(name: "type", value: type),
                        URLQueryItem(name: "offset", value: String(offset)),
                        URLQueryItem(name: "limit", value: String(min(rankingPage, rankingMax - offset)))]
        if let kind { c.queryItems?.append(URLQueryItem(name: "kind", value: kind.rawValue)) }
        return c.string!
    }

    static func rankMoments(_ period: String, _ kind: Kind?, offset: Int = 0) async throws -> (list: [RankedMoment], hasMore: Bool) {
        let r: MomentRanking = try await send(rankingPath(period, "moments", kind, offset: offset))
        return (r.moments, r.hasMore ?? false)
    }

    static func rankSongs(_ period: String, _ kind: Kind?, offset: Int = 0) async throws -> (list: [RankedSong], hasMore: Bool) {
        let r: SongRanking = try await send(rankingPath(period, "songs", kind, offset: offset))
        return (r.songs, r.hasMore ?? false)
    }

    /// 切り抜かれた曲の一覧。read はサーバーから読んだ数で、重なって届いた曲は外すので songs の数とは違うことがある
    struct SongList {
        var songs: [SongSummary] = []
        var total = 0
        var read = 0
        var hasMore: Bool { read < total }
    }

    /// list の続きを1ページ読んで足す
    static func moreSongs(_ list: SongList, popular: Bool, kind: Kind?) async throws -> SongList {
        var c = URLComponents()
        c.path = "/api/songs"
        c.queryItems = [URLQueryItem(name: "sort", value: popular ? "popular" : "new")]
        if let kind { c.queryItems?.append(URLQueryItem(name: "kind", value: kind.rawValue)) }
        if list.read > 0 { c.queryItems?.append(URLQueryItem(name: "offset", value: String(list.read))) }
        let r: SongsResponse = try await send(c.string!)
        // 読んでいる間に順番が変わると、同じ曲がまた届く
        let have = Set(list.songs.map(\.id))
        let songs = list.songs + r.songs.filter { !have.contains($0.id) }
        let read = list.read + r.songs.count
        return SongList(songs: songs, total: r.songs.isEmpty ? read : r.total ?? read, read: read)
    }

    /// 少なくとも count 曲ぶんを、頭から読む
    static func songs(first count: Int, popular: Bool, kind: Kind?) async throws -> SongList {
        var list = try await moreSongs(SongList(), popular: popular, kind: kind)
        while list.hasMore, list.read < count { list = try await moreSongs(list, popular: popular, kind: kind) }
        return list
    }

    /// 切り抜かれた全部の曲（切り抜きの多い順）
    static func clippedSongs() async throws -> [SongSummary] {
        try await songs(first: .max, popular: true, kind: nil).songs
    }

    private struct FoundSongs: Decodable { let songs: [Song] }

    /// アーティストの cool にある曲。songs は切り抜きのある曲（切り抜きの多い順）、others はまだ切り抜きのない曲
    struct ArtistSongs: Decodable {
        let artist: Artist?
        let songs: [SongSummary]
        let others: [Song]
    }

    static func artist(_ id: String) async throws -> ArtistSongs {
        try await send("/api/artists/\(id)")
    }

    /// 曲を探す。Apple に直接聞き、断られたらサーバーに聞き直す
    static func search(_ term: String) async throws -> [Song] {
        do {
            return try await ITunes.search(term)
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            var c = URLComponents()
            c.path = "/api/search"
            c.queryItems = [URLQueryItem(name: "q", value: term)]
            let r: FoundSongs = try await send(c.string!)
            return r.songs
        }
    }

    static func resolve(_ url: String) async throws -> Resolved {
        var r: Resolved = try await send("/api/resolve", method: "POST", body: ["url": url])
        if r.candidates.isEmpty, !r.query.isEmpty {
            r.candidates = await ITunes.searchListed(r.listed ?? [])
        }
        if r.candidates.isEmpty, !r.query.isEmpty {
            r.candidates = Array(((try? await ITunes.search(r.query)) ?? []).prefix(8))
        }
        return r
    }

    static func saveSong(_ song: Song) async throws {
        let _: OK = try await send("/api/songs", method: "POST", body: ["song": song.json])
    }

    /// 同じ曲の別の版を開くと、サーバーは本の曲の ID を `{ redirect }` で返す
    private enum SongResponse: Decodable {
        case detail(SongDetail)
        case redirect(String)

        private struct Redirect: Decodable { let redirect: String }

        init(from decoder: Decoder) throws {
            if let r = try? Redirect(from: decoder) { self = .redirect(r.redirect) } else { self = .detail(try SongDetail(from: decoder)) }
        }
    }

    static func song(_ id: String, known: Song? = nil, hops: Int = 0) async throws -> SongDetail {
        let r: SongResponse
        do {
            r = try await send("/api/songs/\(id)")
        } catch let e as APIError where e.message.contains("取れませんでした") {
            let found: Song? = if let known, known.id == id { known } else { try? await ITunes.lookup(id) }
            if let song = found {
                let _: OK = try await send("/api/songs", method: "POST", body: ["song": song.json])
            }
            r = try await send("/api/songs/\(id)")
        }
        switch r {
        case .detail(let d): return d
        case .redirect(let main) where hops < 2 && main != id: return try await song(main, hops: hops + 1)
        case .redirect: throw APIError(message: "曲を開けませんでした")
        }
    }

    static func react(_ momentId: Int, _ reaction: Reaction, on: Bool) async throws -> ReactionCounts {
        let r: ReactResponse = try await send("/api/moments/\(momentId)/reactions", method: on ? "POST" : "DELETE", body: ["deviceId": deviceId, "kind": reaction.rawValue])
        return r.reactions
    }

    static func mark(_ songId: String, start: Double, end: Double, kind: Kind, youtubeId: String?) async throws -> MarkResponse {
        var body: [String: Any] = [
            "seconds": Int(start), "endSeconds": Int(end.rounded(.up)), "kind": kind.rawValue, "deviceId": deviceId,
        ]
        if let youtubeId { body["youtubeId"] = youtubeId }
        return try await send("/api/songs/\(songId)/moments", method: "POST", body: body)
    }

    private struct Edited: Decodable { let moment: Moment }

    static func edit(_ momentId: Int, token: String, body: String) async throws -> Moment {
        let r: Edited = try await send("/api/moments/\(momentId)", method: "PATCH", body: ["token": token, "body": body])
        return r.moment
    }

    static func contact(body: String, replyTo: String) async throws {
        let _: OK = try await send("/api/contact", method: "POST", body: ["body": body, "replyTo": replyTo])
    }

    /// 使われ方の記録を送る。失敗しても何もしない（使う人の操作を止めない）
    nonisolated static func sendEvents(_ events: [[String: Any]]) async {
        var req = URLRequest(url: base.appending(path: "api/events"))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        // 作った本人の分をサーバーで外すために付ける。記録にはアカウントを残さない
        if let token = Keychain.read() {
            req.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["deviceId": deviceId, "events": events])
        _ = try? await URLSession.shared.data(for: req)
    }

    static func report(_ momentId: Int, reason: String) async throws {
        let _: OK = try await send("/api/moments/\(momentId)/report", method: "POST", body: ["reason": reason])
    }

    static func remove(_ momentId: Int, token: String?) async throws {
        let _: OK = try await send("/api/moments/\(momentId)", method: "DELETE", body: token.map { ["token": $0] } ?? [:])
    }

    private struct PastedVideo: Decodable { let video: Video }

    static func addVideo(_ songId: String, url: String) async throws -> Video {
        let r: PastedVideo = try await send("/api/songs/\(songId)/youtube", method: "PUT", body: ["url": url])
        return r.video
    }
}

enum ITunes {
    private struct Track: Decodable {
        let kind: String?
        let trackId: Int?
        let trackName: String?
        let artistId: Int?
        let artistName: String?
        let collectionName: String?
        let artworkUrl100: String?
        let trackViewUrl: String?
        let trackTimeMillis: Int?

        var song: Song? {
            guard kind == "song", let trackId, let trackName, let artistId, let artistName else { return nil }
            return Song(
                id: String(trackId), title: trackName, artistId: String(artistId), artistName: artistName,
                albumName: collectionName, artworkUrl: artworkUrl100?.replacingOccurrences(of: "100x100bb", with: "300x300bb"),
                storeUrl: trackViewUrl, durationMs: trackTimeMillis, youtubeId: nil
            )
        }
    }

    private struct Results: Decodable { let results: [Track] }

    private static func get(_ path: String, _ query: [String: String]) async throws -> [Song] {
        var c = URLComponents(string: "https://itunes.apple.com/\(path)")!
        c.queryItems = (["country": "JP", "lang": "ja_jp"].merging(query) { $1 }).map { URLQueryItem(name: $0.key, value: $0.value) }
        let (data, res) = try await URLSession.shared.data(from: c.url!)
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw APIError(message: "曲を探せませんでした") }
        return try JSONDecoder().decode(Results.self, from: data).results.compactMap(\.song)
    }

    static func search(_ term: String) async throws -> [Song] {
        try await get("search", ["term": term, "entity": "song", "limit": "20"])
    }

    /// 1本の動画に並んだ曲を1曲ずつ探し、並び順に返す。曲名が同じものだけを残し、動画のアーティストの曲を先に選ぶ
    static func searchListed(_ listed: [ListedSong]) async -> [Song] {
        let picked = await withTaskGroup(of: (Int, Song?).self) { group in
            for (i, item) in listed.enumerated() {
                group.addTask {
                    let found = (try? await search(item.query)) ?? []
                    let same = found.filter { titleKey($0.title) == titleKey(item.title) }
                    let own = same.filter { titleKey($0.artistName) == titleKey(item.artist) }
                    return (i, oneEach(own.isEmpty ? same : own).first)
                }
            }
            var songs: [(Int, Song?)] = []
            for await song in group {
                songs.append(song)
            }
            return songs.sorted { $0.0 < $1.0 }.compactMap(\.1)
        }
        var seen = Set<String>()
        return picked.filter { seen.insert($0.id).inserted }
    }

    /// アーティストを探す
    static func artists(_ term: String) async throws -> [Artist] {
        var c = URLComponents(string: "https://itunes.apple.com/search")!
        c.queryItems = ["country": "JP", "lang": "ja_jp", "term": term, "entity": "musicArtist", "limit": "5"].map { URLQueryItem(name: $0.key, value: $0.value) }
        let (data, res) = try await URLSession.shared.data(from: c.url!)
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw APIError(message: "アーティストを探せませんでした") }
        struct R: Decodable { let artistId: Int?; let artistName: String? }
        struct Rs: Decodable { let results: [R] }
        return try JSONDecoder().decode(Rs.self, from: data).results.compactMap { r in
            r.artistId.flatMap { id in r.artistName.map { Artist(id: String(id), name: $0) } }
        }
    }

    /// そのアーティストの曲（Apple の並び、最大 50）
    static func artistSongs(_ id: String) async throws -> [Song] {
        try await get("lookup", ["id": id, "entity": "song", "limit": "50"])
    }

    static func lookup(_ id: String) async throws -> Song? {
        try await get("lookup", ["id": id]).first
    }

    /// Apple Music の日本でよく聴かれている曲。同じアーティストは1曲だけ。
    /// ランキングには曲の長さがないので、番号でまとめて引き直す
    static func mostPlayed() async throws -> [Song] {
        struct Item: Decodable { let id: String }
        struct Feed: Decodable { let results: [Item] }
        struct Chart: Decodable { let feed: Feed }
        let url = URL(string: "https://rss.marketingtools.apple.com/api/v2/jp/music/most-played/50/songs.json")!
        let (data, res) = try await URLSession.shared.data(from: url)
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw APIError(message: "人気の曲を読めませんでした") }
        let ids = try JSONDecoder().decode(Chart.self, from: data).feed.results.map(\.id)
        guard !ids.isEmpty else { return [] }
        let found = Dictionary(try await get("lookup", ["id": ids.joined(separator: ",")]).map { ($0.id, $0) }) { a, _ in a }
        var artists = Set<String>()
        return ids.compactMap { found[$0] }.filter { artists.insert($0.artistId).inserted }
    }
}

extension Song {
    var json: [String: Any] {
        var d: [String: Any] = ["id": id, "title": title, "artistId": artistId, "artistName": artistName]
        if let albumName { d["albumName"] = albumName }
        if let artworkUrl { d["artworkUrl"] = artworkUrl }
        if let storeUrl { d["storeUrl"] = storeUrl }
        if let durationMs { d["durationMs"] = durationMs }
        return d
    }
}
