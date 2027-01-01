import Foundation

/// 端末に覚える設定
@MainActor
final class Prefs: ObservableObject {
    static let shared = Prefs()

    /// 区間を流し終えたら次の切り抜きへ進むか（切ると、同じ区間をくり返す）。決めていなければ進む
    @Published var autoNext: Bool {
        didSet { Shared.defaults.set(autoNext ? "on" : "off", forKey: "cool:autoNext") }
    }

    /// 次へ進むまでに、同じ区間を何回流すか（1〜3）
    @Published var repeatCount: Int {
        didSet { Shared.defaults.set(repeatCount, forKey: "cool:repeatCount") }
    }

    /// フィードを音を出して始めるか。切ると音を消して始め、動画を押すと音が出る
    @Published var soundOnStart: Bool {
        didSet { Shared.defaults.set(soundOnStart ? "on" : "off", forKey: "cool:soundOnStart") }
    }

    /// 触ったときに小さく振動させるか
    @Published var haptics: Bool {
        didSet { Shared.defaults.set(haptics ? "on" : "off", forKey: "cool:haptics") }
    }

    /// 初めての人への、フィードの案内が終わったか
    @Published var onboarded: Bool {
        didSet { Shared.defaults.set(onboarded, forKey: "cool:onboarded") }
    }

    /// フィードの案内の途中。フィードを作り直しても続きから出せるよう、ここに置く（アプリを閉じるまで）
    @Published var tour = FeedTour()

    /// フィードで下の✂へ誘っている間。メニューの✂を囲む
    @Published var invitesCut = false

    /// 前に切り抜いたことがあるか、切り抜く画面の案内が終わったか。どちらでもなければ✂へ誘う
    var knowsCut: Bool { cutGuided || !Stores.tokens.items.isEmpty }

    /// 曲を選ぶ画面の案内が終わったか。文字を入れるか曲を選ぶと、もう出さない
    var pickGuided: Bool {
        get { Shared.defaults.bool(forKey: "cool:pickGuided") }
        set { Shared.defaults.set(newValue, forKey: "cool:pickGuided") }
    }

    /// 切り抜く画面の案内が終わったか
    var cutGuided: Bool {
        get { Shared.defaults.bool(forKey: "cool:cutGuided") }
        set { Shared.defaults.set(newValue, forKey: "cool:cutGuided") }
    }

    /// 使い方ガイドを開いているか（設定の「使い方」）
    @Published var guiding = false

    /// 「新しくなりました」のシートを出した版
    var releaseSeen: String? {
        get { Shared.defaults.string(forKey: "cool:releaseSeen") }
        set { Shared.defaults.set(newValue, forKey: "cool:releaseSeen") }
    }

    private init() {
        let d = Shared.defaults
        autoNext = d.string(forKey: "cool:autoNext") != "off"
        repeatCount = min(3, max(1, d.integer(forKey: "cool:repeatCount")))
        soundOnStart = d.string(forKey: "cool:soundOnStart") != "off"
        haptics = d.string(forKey: "cool:haptics") != "off"
        // 初めて読むときだけ決める：この版より前から使っている人（端末の ID がもうある）には案内を出さず、「新しくなりました」を出す
        if d.object(forKey: "cool:onboarded") == nil { d.set(d.string(forKey: "cool:device") != nil, forKey: "cool:onboarded") }
        onboarded = d.bool(forKey: "cool:onboarded")
    }
}

/// 新しくなったこと。新しい版を上に足す。更新した人に出すシートには、上の3つだけが並ぶ
struct Release: Identifiable {
    let version: String
    let month: String
    let items: [String]
    var id: String { version }

    static let all: [Release] = [
        Release(version: "1.1.1", month: "2027年1月", items: [
            "設定から、App Store の評価を書けるようになりました",
        ]),
        Release(version: "1.1.0", month: "2026年12月", items: [
            "アプリの名前が、cool から「モルソ（morceau）」に変わりました。これまでの切り抜きやコレクションは、そのまま使えます",
            "送るリンクが morceau.y4bu.net に変わりました。前に送ったリンクも、そのまま開けます",
            "切り抜く場所を探しやすくなりました。曲のどこへでも飛べるバーが付き、フィードのはさみからは、聴いていた続きで始まります",
            "フィードと曲の一覧で、古い切り抜きや曲も最後まで見られるようになりました",
            "切り抜きの長さを変えると、終わりの少し前から聴けるようになりました",
            "届いた切り抜きが、フィードの先頭でそのまま聴けるようになりました",
            "さっき聴いた曲から、すぐ切り抜けるようになりました",
            "届いた曲へのお返しを、そのままLINEで送れるようになりました",
            "コレクションで、流せない動画のあとに別の曲を選んでも流れるようにしました",
        ]),
        Release(version: "1.0.3", month: "2026年12月", items: [
            "切り抜きが2タップでできるようになりました。いいところで「今のとこ！」を押すと、そこから15秒が選ばれます",
            "長さは「−5秒」「+5秒」で、すぐ変えられます",
            "みんなが切り抜いたところが、雲で見えるようになりました",
        ]),
        Release(version: "1.0.2", month: "2026年12月", items: [
            "好きなところを、LINEですぐ友だちに送れるようになりました",
            "届いた曲を聴き終わったら、お返しに1曲送れます",
            "切り抜く曲を探すとき、いま人気の曲から選べます",
            "複数の曲が入った動画のリンクから、全部の曲を選べるようになりました",
            "長い一言も、最後まで読めるようになりました",
            "使い方ガイドを新しくしました。設定からいつでも見直せます",
        ]),
        Release(version: "1.0", month: "2026年12月", items: [
            "曲の好きなところを切り抜いて、一言を添えて残せます",
            "フィードで、みんなの切り抜きを続けて聴けます",
            "気に入った切り抜きに、リアクションを付けられます",
            "切り抜いた曲がレコード棚に並び、自分の棚も作れます",
            "よく切り抜かれている曲を、ランキングで見られます",
        ]),
    ]

    /// 入っているアプリの版
    static var current: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.1" }

    /// 入っている版で新しくなったこと。書くことがない版では nil（前の版の中身を出さない）
    static var latest: Release? { all.first { $0.version == current } }
}
