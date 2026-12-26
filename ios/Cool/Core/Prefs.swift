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

    /// 初めて開いたときの案内を見終えたか
    @Published var onboarded: Bool {
        didSet { Shared.defaults.set(onboarded, forKey: "cool:onboarded") }
    }

    /// フィードの見かた（4枚）を見終えたか
    @Published var feedGuided: Bool {
        didSet { Shared.defaults.set(feedGuided, forKey: "cool:feedGuided") }
    }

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
        // フィードの見かたも、前から使っている人には出さない
        if d.object(forKey: "cool:feedGuided") == nil { d.set(d.string(forKey: "cool:device") != nil, forKey: "cool:feedGuided") }
        feedGuided = d.bool(forKey: "cool:feedGuided")
    }
}

/// 新しくなったこと。新しい版を上に足す
struct Release: Identifiable {
    let version: String
    let month: String
    let items: [String]
    var id: String { version }

    static let all: [Release] = [
        Release(version: "0.1", month: "2026年12月", items: [
            "切り抜く区間を、レコードとバーをなぞって合わせられるようになりました",
            "フィードで流し終えたら、次の切り抜きへ進みます",
            "切り抜く動画を、候補から選べるようになりました",
            "切り抜きの「…」から、送る・通報・見えなくする・削除ができます",
            "コレクションを月ごとに並べ、今月のまとめを出します",
            "設定を1つにまとめ、どのタブでも右上から開けるようにしました",
        ]),
    ]

    /// 入っているアプリの版
    static var current: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.1" }

    /// 入っている版で新しくなったこと。書くことがない版では nil（前の版の中身を出さない）
    static var latest: Release? { all.first { $0.version == current } }
}
