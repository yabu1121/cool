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
    let body: String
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

    var label: String {
        switch kind {
        case "official": "本家"
        case "live": "ライブ"
        case "cover": "カバー"
        default: "その他"
        }
    }

    var order: Int { ["official": 0, "live": 1, "cover": 2][kind] ?? 3 }

    var viewsText: String? {
        guard let views else { return nil }
        if views >= 100_000_000 { return String(format: "%.1f億回", Double(views) / 100_000_000).replacingOccurrences(of: ".0億", with: "億") }
        if views >= 10_000 { return "\(views / 10_000)万回" }
        return "\(views)回"
    }

    var thumbnail: URL? { URL(string: "https://i.ytimg.com/vi/\(youtubeId)/mqdefault.jpg") }
}

struct SongDetail: Codable {
    var song: Song
    var videos: [Video]?
    var moments: [Moment]
    var ownIds: [Int]?
}

struct SongSummary: Codable, Identifiable {
    let song: Song
    let total: Int
    let score: Int
    var id: String { song.id }
}
