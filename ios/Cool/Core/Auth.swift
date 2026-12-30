import AuthenticationServices
import CryptoKit
import Foundation
import Security
import UIKit
import WidgetKit

enum Keychain {
    /// ログインをしまう名前。つなぎ先が morceau.y4bu.net に変わっても、前の版でログインした人がそのまま使えるように cool のまま変えない。
    /// ウィジェットの CoolAPI.sessionToken と同じ名前にする
    private static var service: String {
        #if DEBUG
        return "net.y4bu.cool.session.\(API.base.host() ?? "cool")"
        #else
        return "net.y4bu.cool.session.cool.y4bu.net"
        #endif
    }

    private static let group = "group.net.y4bu.cool"

    private static func query(shared: Bool) -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service]
        if shared { q[kSecAttrAccessGroup as String] = group }
        return q
    }

    static func read() -> String? {
        for shared in [true, false] {
            var q = query(shared: shared)
            q[kSecReturnData as String] = true
            var out: AnyObject?
            if SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data {
                return String(data: d, encoding: .utf8)
            }
        }
        return nil
    }

    static func write(_ value: String?) {
        SecItemDelete(query(shared: true) as CFDictionary)
        SecItemDelete(query(shared: false) as CFDictionary)
        guard let value else { return }
        for shared in [true, false] {
            var add = query(shared: shared)
            add[kSecValueData as String] = Data(value.utf8)
            add[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            if SecItemAdd(add as CFDictionary, nil) == errSecSuccess { return }
        }
    }
}

struct AuthUser: Decodable, Equatable {
    let name: String
    let email: String
    let image: String?
}

@MainActor
final class AuthStore: NSObject, ObservableObject, ASWebAuthenticationPresentationContextProviding {
    static let shared = AuthStore()

    @Published private(set) var user: AuthUser?
    @Published private(set) var deletion: API.Deletion?
    @Published private(set) var busy = false
    @Published var error: String?
    /// サーバーが審査用のメールでのログインを開けているか。開けているときだけ入口を出す
    @Published private(set) var reviewOpen = false

    var token: String? { Keychain.read() }

    /// この端末でログインした方法（google・apple・email）。設定とアカウントの画面に出す
    var provider: String {
        get { Shared.defaults.string(forKey: "cool:loginProvider") ?? "google" }
        set { Shared.defaults.set(newValue, forKey: "cool:loginProvider") }
    }

    var providerName: String {
        switch provider {
        case "apple": "Apple"
        case "email": "メール"
        default: "Google"
        }
    }

    /// 審査用のメールでのログインが開いているかを読む。読めなければ閉じたままにする
    func loadReviewConfig() async {
        let open = (try? await API.authConfig())?.review ?? false
        if reviewOpen != open { reviewOpen = open }
    }

    /// 審査用のメールとパスワードでログインする。通ったら true（入力の画面を閉じる）
    func signInWithEmail(email: String, password: String) async -> Bool {
        busy = true
        error = nil
        defer { busy = false }
        do {
            let token = try await API.reviewLogin(email: email, password: password)
            await didSignIn(token, provider: "email")
            return true
        } catch {
            self.error = (error as? APIError)?.message ?? "ログインできませんでした"
            return false
        }
    }

    /// ログインできたあとにそろえること（Google・Apple・メールで同じ）
    private func didSignIn(_ token: String, provider: String) async {
        Keychain.write(token)
        self.provider = provider
        try? await API.claim()
        // 読めないと、ログインできたのに画面が何も変わらない。1回だけ読み直し、だめなら知らせる
        var loaded = await refresh()
        if !loaded { loaded = await refresh() }
        if !loaded { error = "ログインしましたが、アカウントを読み込めませんでした。通信を確かめて、アプリを開き直してください" }
        // プッシュの端末を、ログインしたアカウントに結び直す
        PushStore.shared.sync()
        WidgetCenter.shared.reloadAllTimelines()
    }

    /// Apple でサインインに渡す使い捨ての値。返ってきた ID トークンに入り、サーバーが同じかを確かめる
    private var appleNonce: String?

    func prepareApple(_ request: ASAuthorizationAppleIDRequest) {
        let nonce = Self.randomURLSafe()
        appleNonce = nonce
        request.requestedScopes = [.fullName, .email]
        request.nonce = nonce
        error = nil
    }

    func finishApple(_ result: Result<ASAuthorization, Error>) async {
        switch result {
        case .failure(let err):
            if (err as? ASAuthorizationError)?.code != .canceled { error = "ログインできませんでした" }
        case .success(let a):
            guard let cred = a.credential as? ASAuthorizationAppleIDCredential,
                  let data = cred.identityToken, let idToken = String(data: data, encoding: .utf8),
                  let nonce = appleNonce else {
                error = "ログインできませんでした"
                return
            }
            // 名前とメールは、初めてサインインしたときだけ Apple から届く
            var user: [String: Any]? = nil
            if let n = cred.fullName, n.givenName != nil || n.familyName != nil {
                user = ["name": ["firstName": n.givenName ?? "", "lastName": n.familyName ?? ""]]
            }
            if let email = cred.email { user = (user ?? [:]).merging(["email": email]) { $1 } }
            busy = true
            defer { busy = false }
            do {
                let token = try await API.signInWithApple(idToken: idToken, nonce: nonce, user: user)
                await didSignIn(token, provider: "apple")
            } catch {
                self.error = "ログインできませんでした"
            }
        }
    }

    /// ログインの状態を読み直す。読めなかったら false（今の状態のまま）
    @discardableResult
    func refresh() async -> Bool {
        refreshing += 1
        defer { refreshing -= 1 }
        guard token != nil else {
            user = nil
            deletion = nil
            Stores.own.clear()
            // ログインなしで付けたリアクションの印も、サーバーの記録にそろえる
            _ = try? await loadMe()
            return true
        }
        guard (try? await loadMe()) != nil else { return false }
        if user != nil { error = nil }
        return true
    }

    /// 読み直している途中の数
    private var refreshing = 0

    /// アプリに戻ったときと、フィードを引っぱったときに読み直す。
    /// ウィジェットや別の端末で付けたリアクションの印と、起動したときに読めなかったログインの状態をそろえる
    func refreshOnReturn() async {
        Stores.reactions.reload()
        guard !busy, refreshing == 0 else { return }
        await refresh()
    }

    /// /api/me を読み、ログインの状態と手元の印をそろえる（コレクションもここから読む）
    func loadMe() async throws -> API.MeResponse {
        let asked = token
        let revision = Stores.reactions.revision
        let me = try await API.me()
        // 読んでいる間にログイン・ログアウトしたら、前の人の返事なので使わない
        if token == asked { apply(me, marksSince: revision) }
        return me
    }

    private func apply(_ me: API.MeResponse, marksSince revision: Int) {
        Stores.own.set(me.mine)
        // 別の端末で付けた分は足し、サーバーにない分は外す。残っていると、外せないうえに二重に数えられる
        let marks = me.reacted.flatMap { m in (m.kinds ?? []).map { "\(m.id):\($0.rawValue)" } }
        Stores.reactions.match(Set(marks), complete: marks.count < API.reactedMax, since: revision)
        guard token != nil else { user = nil; deletion = nil; return }
        if user != me.user { user = me.user }
        if deletion != me.deletion { deletion = me.deletion }
    }

    func signIn() {
        let state = Self.randomURLSafe()
        let verifier = Self.randomURLSafe()
        let challenge = Self.base64url(Data(SHA256.hash(data: Data(verifier.utf8))))
        var c = URLComponents(url: API.base.appending(path: "app/login"), resolvingAgainstBaseURL: false)!
        c.queryItems = [URLQueryItem(name: "state", value: state), URLQueryItem(name: "challenge", value: challenge)]
        busy = true
        error = nil
        let session = ASWebAuthenticationSession(url: c.url!, callback: .customScheme("cool")) { [weak self] url, err in
            Task { @MainActor in await self?.finish(url: url, err: err, state: state, verifier: verifier) }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = true
        // 終わるまで持っておく（途中で消えると知らせが来ず、ログインのボタンが押せないままになる）
        webSession = session
        if !session.start() {
            webSession = nil
            busy = false
            error = "ログインの画面を開けませんでした"
        }
    }

    private var webSession: ASWebAuthenticationSession?

    private static func base64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func randomURLSafe() -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        _ = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        return base64url(Data(bytes))
    }

    private func finish(url: URL?, err: Error?, state: String, verifier: String) async {
        defer {
            busy = false
            webSession = nil
        }
        if let err = err as? ASWebAuthenticationSessionError, err.code == .canceledLogin { return }
        guard let url, let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems,
              q.first(where: { $0.name == "state" })?.value == state,
              let code = q.first(where: { $0.name == "code" })?.value else {
            error = "ログインできませんでした"
            return
        }
        do {
            let token = try await API.exchange(code, verifier: verifier)
            await didSignIn(token, provider: "google")
        } catch {
            self.error = "ログインできませんでした"
        }
    }

    func requestDeletion(reasons: [String], note: String) async throws -> String {
        let purgeAt = try await API.deleteAccount(reasons: reasons, note: note)
        Keychain.write(nil)
        forgetAccount()
        // ログインなしで登録し直し、消すアカウントとプッシュの端末を切り離す
        PushStore.shared.sync()
        WidgetCenter.shared.reloadAllTimelines()
        return purgeAt
    }

    /// 削除を取り消す。取り消せなかったときは理由を返す
    func cancelDeletion() async -> String? {
        do {
            try await API.cancelDelete()
        } catch {
            return error.localizedDescription
        }
        await refresh()
        return nil
    }

    /// ログアウトしたあと、アカウントのものを端末に残さない。
    /// リアクションはアカウントに付いているので、押した印が残っていると、外せないうえに二重に付いてしまう
    private func forgetAccount() {
        user = nil
        deletion = nil
        Stores.own.clear()
        Stores.reactions.clear()
    }

    func signOut() async {
        await API.signOut()
        Keychain.write(nil)
        forgetAccount()
        // ログインなしで登録し直し、ログアウトしたアカウントの通知がこの端末に届かないようにする
        PushStore.shared.sync()
        WidgetCenter.shared.reloadAllTimelines()
    }

    nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        MainActor.assumeIsolated {
            UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first ?? ASPresentationAnchor()
        }
    }
}
