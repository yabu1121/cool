import SwiftUI

private func kindTag(_ kind: Kind) -> String? {
    switch kind {
    case .guitar: "ギターソロ"
    case .bass: "ベース"
    case .drums: "ドラム"
    case .riff: "ギターリフ"
    case .vocal: "歌声"
    case .lyrics: "歌詞"
    case .intro: nil
    }
}

func shareTags(artist: String, kind: Kind) -> String {
    let artistTag = String(artist.unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) || $0 == "_" })
    return ["cool_music", "おすすめ曲", artistTag, kindTag(kind)]
        .compactMap { $0 }
        .filter { !$0.isEmpty }
        .map { "#\($0)" }
        .joined(separator: " ")
}

private let shareLines: [(String, String)] = [
    ("がおすすめ！", "みんなの「カッケー区間」も教えて！"),
    ("ここ聴いて！", "あなたの「カッケー区間」も教えて！"),
    ("が好きすぎる", "みんなの推し区間はどこ？"),
    ("を何回も聴いてる", "あなたの好きな区間も教えて！"),
]

func shareText(title: String, artist: String, start: Double, end: Double, kind: Kind) -> String {
    let (lead, ask) = shareLines.randomElement()!
    return "「\(title)」\(artist)\n\(clock(start))〜\(clock(end)) \(lead)\n\n\(ask)\n\(shareTags(artist: artist, kind: kind))"
}

/// 友だちに直接送る文。人に見せる投稿ではないので、ハッシュタグは付けない
func friendText(title: String, start: Double) -> String {
    "ここ聴いて！「\(title)」\(clock(start))"
}

/// 音楽アプリで開くリンク。曲のリンクを持っているのは Apple Music だけなので、ほかは曲名での検索を開く
func musicApps(_ song: Song) -> [(name: String, icon: String, color: Color, url: URL)] {
    var spotify = URL(string: "https://open.spotify.com/search")!
    spotify.append(path: "\(song.title) \(song.artistName)".replacingOccurrences(of: "/", with: " "))
    var youtube = URLComponents(string: "https://music.youtube.com/search")!
    youtube.queryItems = [URLQueryItem(name: "q", value: "\(song.title) \(song.artistName)")]
    return [
        ("Apple Music", "brand-applemusic", Color(red: 0.98, green: 0.14, blue: 0.24), song.storeUrl.flatMap(URL.init(string:))),
        ("Spotify", "brand-spotify", Color(red: 0.12, green: 0.84, blue: 0.38), spotify),
        ("YouTube Music", "brand-youtubemusic", Color(red: 1, green: 0, blue: 0), youtube.url),
    ].compactMap { app in app.3.map { (app.0, app.1, app.2, $0) } }
}

/// 共有されたリンクの行き先。ブラウザから渡されるもの（https://morceau.y4bu.net/… と、前のドメインの https://cool.y4bu.net/…）と、
/// Safari の上の「開く」から渡されるもの（cool://…?from=link）がある
enum SharedLink: Equatable {
    case clip(Int)
    case song(String)

    private static let hosts: Set<String> = ["morceau.y4bu.net", "cool.y4bu.net"]

    init?(_ url: URL) {
        let parts: [String]
        switch url.scheme {
        case "https" where Self.hosts.contains(url.host() ?? ""):
            parts = url.pathComponents.filter { $0 != "/" }
        case "cool" where url.query()?.contains("from=link") == true:
            parts = [url.host() ?? ""] + url.pathComponents.filter { $0 != "/" }
        default:
            return nil
        }
        guard parts.count == 2 else { return nil }
        if parts[0] == "c", let id = Int(parts[1]) {
            self = .clip(id)
        } else if parts[0] == "songs", !parts[1].isEmpty, parts[1].allSatisfy(\.isNumber) {
            self = .song(parts[1])
        } else {
            return nil
        }
    }
}
