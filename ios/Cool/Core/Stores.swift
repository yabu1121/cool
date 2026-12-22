import Foundation

@MainActor
final class LocalSet: ObservableObject {
    @Published private(set) var items: Set<String>
    private let key: String

    init(_ key: String) {
        self.key = key
        items = Set(Shared.defaults.stringArray(forKey: key) ?? [])
    }

    func contains(_ v: String) -> Bool { items.contains(v) }

    func clear() {
        items = []
        Shared.defaults.set([String](), forKey: key)
    }

    func set(_ v: String, _ on: Bool) {
        if on { items.insert(v) } else { items.remove(v) }
        Shared.defaults.set(Array(items), forKey: key)
    }
}

@MainActor
enum Stores {
    static let reactions = LocalSet("cool:rx")
    static let agreements = LocalSet("cool:agreed")
    static let tokens = LocalSet("cool:tokens")
    static let blocked = LocalSet("cool:blocked")
    static let reported = LocalSet("cool:reported")

    /// 投稿したときに受け取った、その切り抜きを直す・消すための鍵（"id:token" の形で持っている）
    static func token(_ momentId: Int) -> String? {
        let prefix = "\(momentId):"
        return tokens.items.first { $0.hasPrefix(prefix) }.map { String($0.dropFirst(prefix.count)) }
    }

    static func forgetToken(_ momentId: Int) {
        let prefix = "\(momentId):"
        for t in tokens.items where t.hasPrefix(prefix) { tokens.set(t, false) }
    }

    static let reportReasons = ["関係ない内容", "悪口・嫌がらせ", "歌詞の書き写し", "宣伝・スパム", "その他"]

    static let terms = "terms-2026-12-10c"
    static let privacy = "privacy-2026-12-10d"
}

/// 出さないにするときの印。投稿した人が分かる切り抜きは人（authorKey）で、分からない古い切り抜きはその1つだけを隠す
func blockKey(_ authorKey: String?, _ momentId: Int) -> String {
    authorKey ?? "clip:\(momentId)"
}

/// 見えなくした人（authorKey）の切り抜きを除く
@MainActor
func visible<T>(_ list: [T], author: (T) -> String?) -> [T] {
    let blocked = Stores.blocked.items
    if blocked.isEmpty { return list }
    return list.filter { author($0).map { !blocked.contains($0) } ?? true }
}
