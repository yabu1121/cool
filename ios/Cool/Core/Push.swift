import SwiftUI
import UIKit
import UserNotifications

/// 通知の許可と、プッシュを受け取る端末の登録。送る側（APNs）はサーバーが受け持つ
@MainActor
final class PushStore: ObservableObject {
    static let shared = PushStore()

    /// iPhone の設定での通知の許可
    @Published private(set) var status: UNAuthorizationStatus = .notDetermined

    /// 何を知らせるか。サーバーへ端末と一緒に送り、送る前にサーバーが見る
    @Published var reaction: Bool { didSet { save("reaction", reaction) } }
    @Published var ranking: Bool { didSet { save("ranking", ranking) } }
    @Published var admin: Bool { didSet { save("admin", admin) } }
    /// 夜（23:00〜8:00）は送らず、朝にまとめる
    @Published var quiet: Bool { didSet { save("quiet", quiet) } }

    /// APNs からもらった端末のトークン（16進）
    private(set) var token: String?

    var allowed: Bool { status == .authorized || status == .provisional || status == .ephemeral }

    private init() {
        let d = Shared.defaults
        reaction = d.string(forKey: "cool:push:reaction") != "off"
        ranking = d.string(forKey: "cool:push:ranking") != "off"
        admin = d.string(forKey: "cool:push:admin") != "off"
        quiet = d.string(forKey: "cool:push:quiet") != "off"
    }

    private func save(_ key: String, _ on: Bool) {
        Shared.defaults.set(on ? "on" : "off", forKey: "cool:push:\(key)")
        sync()
    }

    /// 許可を読み直し、許可されていれば APNs に登録する（起動したときと、iPhone の設定から戻ったとき）
    func refresh() async {
        status = await UNUserNotificationCenter.current().notificationSettings().authorizationStatus
        if allowed { UIApplication.shared.registerForRemoteNotifications() }
    }

    /// 許可を聞く。聞くのは本人が「知らせてもらう」「通知を許可」を押したときだけ
    func request() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
        await refresh()
    }

    /// 一度断られたあとは、アプリからはもう聞けないので iPhone の設定を開く
    func openSystemSettings() {
        if let url = URL(string: UIApplication.openNotificationSettingsURLString) { UIApplication.shared.open(url) }
    }

    func didRegister(_ deviceToken: Data) {
        token = deviceToken.map { String(format: "%02x", $0) }.joined()
        sync()
    }

    /// サーバーに端末と知らせることを送る。許可がないときは登録を消してもらう
    /// 裏で送り直す。待たないので、サーバーが遅くても 404（/api/push/* がまだない）でも、画面は止まらない
    func sync() {
        Task { await register() }
    }

    /// 失敗（404 を含む）は黙って捨てる。通知がなくてもアプリはそのまま使え、次に起動したときに送り直す
    func register() async {
        guard let token else { return }
        if allowed {
            try? await API.registerPush(token: token, environment: Self.environment, prefs: [
                "reaction": reaction, "ranking": ranking, "admin": admin, "quiet": quiet,
            ])
        } else {
            try? await API.unregisterPush(token: token)
        }
    }

    /// 開発中のビルドは APNs の sandbox に届く
    private static var environment: String {
        #if DEBUG
        "sandbox"
        #else
        "production"
        #endif
    }
}

/// APNs のトークンと、届いた通知を受ける
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in PushStore.shared.didRegister(deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        // シミュレーターや capability がないときはここに来る。通知なしでそのまま使える
    }

    /// アプリを開いている間に届いた通知も、上に出す
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }
}

// MARK: 通知の設定

struct NotifySettingsView: View {
    @ObservedObject private var push = PushStore.shared
    @Environment(\.scenePhase) private var phase

    var body: some View {
        CoolList(title: "通知") {
            Section {
                Toggle(isOn: Binding(get: { push.allowed }, set: { _ in allowTapped() })) {
                    IconLabel(title: "通知を許可", symbol: "bell.badge.fill", color: Color(hex: 0xF59E3D))
                }
            } footer: {
                Foot(push.status == .notDetermined ? "オンにすると、iPhone が許可を聞きます。" : "切り替えは iPhone の設定で行います。")
            }
            Section {
                Toggle(isOn: $push.reaction) { IconLabel(title: "リアクション", symbol: "drop.fill", color: .skyDeep, sub: "1時間に1回まとめて") }
                Toggle(isOn: $push.ranking) { IconLabel(title: "ランキングに入った", symbol: "chart.bar.fill", color: .skyInk, sub: "今週・今月の10位以内") }
                Toggle(isOn: $push.admin) { IconLabel(title: "運営から", symbol: "megaphone.fill", color: .ink, sub: "新しい機能やメンテナンス") }
            } header: { SectionTitle("知らせること") }
            .disabled(!push.allowed)
            Section {
                Toggle(isOn: $push.quiet) { IconLabel(title: "夜は送らない", symbol: "moon.fill", color: Color(hex: 0x6E5BB8), sub: "23:00〜8:00。朝にまとめて届けます") }
            }
            .disabled(!push.allowed)
        }
        .task { await push.refresh() }
        // iPhone の設定から戻ったら読み直す
        .onChange(of: phase) { _, p in if p == .active { Task { await push.refresh() } } }
    }

    private func allowTapped() {
        if push.status == .notDetermined { Task { await push.request() } } else { push.openSystemSettings() }
    }
}
