import Foundation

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
