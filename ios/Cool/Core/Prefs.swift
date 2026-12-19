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
