import SwiftUI

struct Song: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let artistId: String
    let artistName: String
    let albumName: String?
    let artworkUrl: String?
    let storeUrl: String?
    let durationMs: Int?
    var youtubeId: String?

    var length: Double { durationMs.map { Double($0) / 1000 } ?? 300 }

    func artwork(_ size: Int = 300) -> URL? {
        guard let artworkUrl else { return nil }
        return URL(string: artworkUrl.replacingOccurrences(of: "300x300bb", with: "\(size)x\(size)bb"))
    }
}

enum Reaction: String, Codable, CaseIterable, Identifiable {
    case cool, shimiru, agaru, toriha

    var id: String { rawValue }

    var label: String {
        switch self {
        case .cool: "カッケー！"
        case .shimiru: "シミル〜"
        case .agaru: "アガる！"
        case .toriha: "トリハダ"
        }
    }

    var symbol: String {
        switch self {
        case .cool: "bolt.fill"
        case .shimiru: "drop.fill"
        case .agaru: "arrow.up"
        case .toriha: "sparkles"
        }
    }

    var bg: Color {
        switch self {
        case .cool: .sun
        case .shimiru: Color(hex: 0xBFE3F6)
        case .agaru: Color(hex: 0xFFD3C2)
        case .toriha: Color(hex: 0xE3DAF5)
        }
    }

    var fg: Color {
        switch self {
        case .cool: .ink
        case .shimiru: Color(hex: 0x1B6E9E)
        case .agaru: Color(hex: 0xB2441E)
        case .toriha: Color(hex: 0x5B3F99)
        }
    }
}

typealias ReactionCounts = [String: Int]

enum Kind: String, Codable, CaseIterable, Identifiable {
    case guitar, bass, drums, lyrics, vocal, intro, riff

    var id: String { rawValue }

    var label: String {
        switch self {
        case .guitar: "ギターソロ"
        case .bass: "ベース"
        case .drums: "ドラム"
        case .lyrics: "歌詞が刺さる"
        case .vocal: "声"
        case .intro: "イントロ"
        case .riff: "リフ"
        }
    }
}

struct Moment: Codable, Identifiable, Hashable {
    let id: Int
    let songId: String
    let seconds: Double
    let endSeconds: Double
    var youtubeId: String?
    let kind: Kind
    var body: String
    let likes: Int
    let authorKey: String?
    let createdAt: String
    var reactions: ReactionCounts?
}

struct FeedMoment: Codable, Identifiable, Hashable {
    let id: Int
    let songId: String
    let seconds: Double
    let endSeconds: Double
    var youtubeId: String?
    let kind: Kind
    let body: String
    let likes: Int
    let authorKey: String?
    let createdAt: String
    var reactions: ReactionCounts?
    let song: Song

    var moment: Moment {
        Moment(id: id, songId: songId, seconds: seconds, endSeconds: endSeconds, youtubeId: youtubeId, kind: kind, body: body, likes: likes, authorKey: authorKey, createdAt: createdAt, reactions: reactions)
    }
}

struct Video: Codable, Identifiable, Hashable {
    let youtubeId: String
    let title: String
    let channel: String
    let seconds: Double?
    let views: Int?
    let kind: String
    var id: String { youtubeId }

    var order: Int { ["official": 0, "live": 1, "cover": 2][kind] ?? 3 }

    var thumbnail: URL? { URL(string: "https://i.ytimg.com/vi/\(youtubeId)/mqdefault.jpg") }
}

struct SongDetail: Codable {
    var song: Song
    var videos: [Video]?
    var moments: [Moment]
    var ownIds: [Int]?
}

struct SongSummary: Codable, Identifiable {
    struct Mark: Codable { let seconds: Double; let endSeconds: Double }

    let song: Song
    let total: Int
    let score: Int
    var kinds: [String: Int]? = nil
    var top: Moment? = nil
    var marks: [Mark]? = nil
    var id: String { song.id }
}

/// Apple のアーティスト
struct Artist: Codable, Hashable, Identifiable {
    let id: String
    let name: String
}

/// YouTube のリンクから調べた動画と、曲の候補
struct Resolved: Decodable {
    struct VideoInfo: Decodable { let title: String; let channel: String }
    let youtubeId: String
    let start: Double?
    let video: VideoInfo
    let query: String
    /// 1本の動画に並んだ曲。1曲だけの動画では空
    let listed: [ListedSong]?
    var candidates: [Song]
}

/// 1本の動画に並んだ曲の、曲名と検索語
struct ListedSong: Decodable {
    let title: String
    let artist: String
    let query: String
}

/// 「2:14」「2：14」「134」を秒にする。読めなければ nil
func parseClock(_ v: String) -> Double? {
    // 日本語の入力で打った全角の数字（２：１４）も読む
    let t = (v.applyingTransform(.fullwidthToHalfwidth, reverse: false) ?? v).trimmingCharacters(in: .whitespaces)
    let parts = t.split(whereSeparator: { $0 == ":" || $0 == "：" })
    if parts.count == 2, parts[0].count <= 2, parts[1].count <= 2, let m = Int(parts[0]), let s = Int(parts[1]), s < 60 { return Double(m * 60 + s) }
    if parts.count == 1, t.count <= 4, let s = Int(t) { return Double(s) }
    return nil
}

private let isoFull: ISO8601DateFormatter = {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return f
}()

private let isoPlain = ISO8601DateFormatter()

func parseDate(_ iso: String) -> Date? { isoFull.date(from: iso) ?? isoPlain.date(from: iso) }

/// 「たった今」「3分前」「2時間前」「4日前」
func timeAgo(_ iso: String, now: Date = .now) -> String {
    guard let d = parseDate(iso) else { return "" }
    let sec = max(0, Int(now.timeIntervalSince(d)))
    if sec < 60 { return "たった今" }
    if sec < 3600 { return "\(sec / 60)分前" }
    if sec < 86400 { return "\(sec / 3600)時間前" }
    return "\(sec / 86400)日前"
}
