import Foundation

/// フィードで聴いた曲と、そのとき流れていた動画と区間
struct HeardSong: Identifiable, Hashable {
    let song: Song
    let youtubeId: String?
    let start: Double
    let end: Double

    var id: String { song.id }
}

/// さっき聴いた曲（新しい順）。切り抜く入口で、曲を探さずに選べるように出す。アプリを終了するまで覚えておく
@MainActor
final class HeardSongs: ObservableObject {
    static let shared = HeardSongs()
    /// この時間とどまった曲だけを残す（めくって通り過ぎた曲は残さない）
    static let after = Duration.seconds(2)
    private static let max = 8

    @Published private(set) var list: [HeardSong] = []

    func add(_ m: FeedMoment) {
        let heard = HeardSong(song: m.song, youtubeId: m.youtubeId ?? m.song.youtubeId, start: m.seconds, end: m.endSeconds)
        list = Array(([heard] + list.filter { $0.id != heard.id }).prefix(Self.max))
    }
}
