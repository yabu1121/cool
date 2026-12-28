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

/// 自分が押したリアクションの印（"切り抜きのid:種類"）。正しいのはサーバーの記録で、これは押した状態をすぐ出すための写し
@MainActor
final class ReactionMarks: ObservableObject {
    @Published private(set) var items: Set<String>
    /// 印を変えるたびに増やす。読んでいる間に変わったら、その古い返事では上書きしない
    private(set) var revision = 0
    /// サーバーに送っている途中の数
    private var sending = 0
    private static let key = "cool:rx"

    init() {
        items = Self.stored
    }

    /// 端末に置いてある印。ウィジェットも同じ場所に書く
    private static var stored: Set<String> {
        Set(Shared.defaults.stringArray(forKey: key) ?? [])
    }

    var isSending: Bool { sending > 0 }

    func contains(_ v: String) -> Bool {
        items.contains(v)
    }

    /// アプリを離れている間に、ウィジェットで付けた・外した分を読む
    func reload() {
        let new = Self.stored
        guard new != items else { return }
        revision += 1
        items = new
    }

    func set(_ v: String, _ on: Bool) {
        // 手元の古い印で上書きして、ウィジェットで付けた分を消さないように、置いてある印に足し引きする
        var new = Self.stored
        if on { new.insert(v) } else { new.remove(v) }
        save(new)
    }

    func clear() {
        save([])
    }

    func beginSending() {
        sending += 1
    }

    func endSending() {
        sending -= 1
        revision += 1
    }

    /// サーバーの記録に印をそろえる。complete でないとき（多くて全部は届いていないとき）は、足すだけにする
    func match(_ server: Set<String>, complete: Bool, since: Int) {
        guard sending == 0, revision == since else { return }
        let new = complete ? server : items.union(server)
        if new != items { save(new) }
    }

    private func save(_ new: Set<String>) {
        revision += 1
        items = new
        Shared.defaults.set(Array(new), forKey: Self.key)
    }
}

@MainActor
enum Stores {
    static let reactions = ReactionMarks()
    static let agreements = LocalSet("cool:agreed")
    static let tokens = LocalSet("cool:tokens")
    static let blocked = BlockList()
    static let own = OwnClips()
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

/// ログインした人の切り抜き。別の端末や web で投稿した分は、この端末に鍵（token）がないのでサーバーに聞いて覚える
@MainActor
final class OwnClips: ObservableObject {
    @Published private(set) var ids: Set<Int> = []

    /// この端末で投稿したか、ログインしているアカウントで投稿したもの
    func contains(_ momentId: Int) -> Bool {
        ids.contains(momentId) || Stores.token(momentId) != nil
    }

    func set(_ clips: [API.MeMoment]) {
        let new = Set(clips.map(\.id))
        if ids != new { ids = new }
        // 自分を見えなくしていたら戻す（前は、別の端末で投稿した自分の切り抜きに「出さない」が出ていた）
        Stores.blocked.restore(keys: Set(clips.map { blockKey($0.authorKey, $0.id) }))
    }

    func clear() {
        if !ids.isEmpty { ids = [] }
    }
}

/// 見えなくした人1人分。名前のない投稿なので、どの切り抜きから見えなくしたかを一緒に覚えて見分ける
struct BlockedPerson: Codable, Identifiable, Hashable {
    /// 隠すのに使う印（blockKey）
    let key: String
    /// 「曲名 0:43 – 1:15」。前の版で見えなくした人は分からないので nil
    var clip: String?

    var id: String { key }
    /// 投稿した人が分からず、その切り抜き1つだけを隠したか
    var clipOnly: Bool { key.hasPrefix("clip:") }
}

/// 見えなくした人の一覧。この端末に覚える
@MainActor
final class BlockList: ObservableObject {
    @Published private(set) var people: [BlockedPerson]
    /// 隠す印をまとめたもの
    private(set) var items: Set<String>
    private static let listKey = "cool:blocked-people"
    /// 前の版が印だけを覚えていた場所
    private static let oldKey = "cool:blocked"

    init() {
        var list: [BlockedPerson] = []
        if let data = Shared.defaults.data(forKey: Self.listKey), let saved = try? JSONDecoder().decode([BlockedPerson].self, from: data) {
            list = saved
        } else {
            list = (Shared.defaults.stringArray(forKey: Self.oldKey) ?? []).sorted().map { BlockedPerson(key: $0, clip: nil) }
        }
        people = list
        items = Set(list.map(\.key))
    }

    func block(_ key: String, clip: String) {
        // 新しく見えなくした人を上に出す
        save([BlockedPerson(key: key, clip: clip)] + people.filter { $0.key != key })
    }

    func restore(_ person: BlockedPerson) {
        save(people.filter { $0.id != person.id })
    }

    func restore(keys: Set<String>) {
        guard !items.isDisjoint(with: keys) else { return }
        save(people.filter { !keys.contains($0.key) })
    }

    func clear() { save([]) }

    private func save(_ list: [BlockedPerson]) {
        items = Set(list.map(\.key))
        people = list
        if let data = try? JSONEncoder().encode(list) { Shared.defaults.set(data, forKey: Self.listKey) }
        Shared.defaults.removeObject(forKey: Self.oldKey)
    }
}

/// 出さないにするときの印。投稿した人が分かる切り抜きは人（authorKey）で、分からない古い切り抜きはその1つだけを隠す
func blockKey(_ authorKey: String?, _ momentId: Int) -> String {
    authorKey ?? "clip:\(momentId)"
}

/// 見えなくした人の切り抜きを除く
@MainActor
func visible<T>(_ list: [T], author: (T) -> String?) -> [T] {
    let blocked = Stores.blocked.items
    if blocked.isEmpty { return list }
    return list.filter { author($0).map { !blocked.contains($0) } ?? true }
}
