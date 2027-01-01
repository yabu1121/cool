import AuthenticationServices
import SwiftUI

/// 設定まわりの画面。どのタブの NavigationStack からも積める（settingsDestinations）
enum AppScreen: Hashable {
    case settings, account, deleteAccount, play, notify, blocked, contact, release, licenses

    @MainActor @ViewBuilder var view: some View {
        switch self {
        case .settings: SettingsView()
        case .account: AccountView()
        case .deleteAccount: DeleteAccountView()
        case .play: PlaySettingsView()
        case .notify: NotifySettingsView()
        case .blocked: BlockedView()
        case .contact: ContactView()
        case .release: ReleaseNotesView()
        case .licenses: LicensesView()
        }
    }
}

// MARK: 設定のトップ

struct SettingsView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var prefs = Prefs.shared
    @ObservedObject private var push = PushStore.shared

    var body: some View {
        CoolList(title: "設定") {
            if let u = auth.user {
                Section {
                    NavigationLink(value: AppScreen.account) {
                        HStack(spacing: 14) {
                            UserAvatar()
                            VStack(alignment: .leading, spacing: 2) {
                                Text(u.name).font(AppFont.jp(17)).lineLimit(1)
                                Text("\(auth.providerName) でログイン中").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                            }
                        }
                        .padding(.vertical, 2)
                    }
                }
                if let d = auth.deletion {
                    Section { DeletionNotice(purgeAt: d.purgeAt) }
                }
            } else {
                Section { LoginForm().padding(.vertical, 6) }
            }
            Section {
                SettingsRow(screen: .notify, value: push.allowed ? "オン" : "オフ") {
                    IconLabel(title: "通知", symbol: "bell.badge.fill", color: Color(hex: 0xF59E3D))
                }
                SettingsRow(screen: .play, value: prefs.autoNext ? "自動送り" : "くり返し") {
                    IconLabel(title: "再生", symbol: "play.rectangle.fill", color: .ink)
                }
                SettingsRow(screen: .blocked, value: "\(blocked.people.count)人") {
                    IconLabel(title: "見えなくした人", symbol: "eye.slash.fill", color: Color(hex: 0x8A94A3))
                }
            }
            Section {
                Button { prefs.guiding = true } label: {
                    IconLabel(title: "使い方", symbol: "questionmark.circle.fill", color: .skyDeep)
                }
                .foregroundStyle(Color.ink)
                SettingsRow(screen: .contact) {
                    IconLabel(title: "問い合わせ", symbol: "envelope.fill", color: .skyInk)
                }
                LinkRow(title: "App Store で評価する", symbol: "star.fill", color: Color(hex: 0xF59E3D), url: ReviewPrompt.writeURL)
            } header: { SectionTitle("サポート") }
            Section {
                SettingsRow(screen: .release, value: Release.current) {
                    IconLabel(title: "新しくなったこと", symbol: "sparkles", color: .sun, fg: .ink)
                }
                LinkRow(title: "利用規約", symbol: "doc.text.fill", color: Color(hex: 0x8A94A3), url: API.base.appending(path: "terms"))
                LinkRow(title: "プライバシーポリシー", symbol: "hand.raised.fill", color: Color(hex: 0x5C8FD6), url: API.base.appending(path: "privacy"))
                SettingsRow(screen: .licenses) {
                    IconLabel(title: "ライセンスとほかの規約", symbol: "checkmark.seal.fill", color: Color(hex: 0x8A94A3))
                }
            } header: { SectionTitle("モルソについて") }
        }
    }
}

/// 外のページ（規約など）を開く行
private struct LinkRow: View {
    let title: String
    let symbol: String
    let color: Color
    let url: URL

    var body: some View {
        Link(destination: url) {
            HStack {
                IconLabel(title: title, symbol: symbol, color: color)
                Spacer()
                Image(systemName: "arrow.up.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.sub)
                    .accessibilityHidden(true)
            }
        }
        .foregroundStyle(Color.ink)
    }
}

// MARK: アカウント

struct AccountView: View {
    @ObservedObject private var auth = AuthStore.shared
    @State private var me: API.MeResponse?
    @State private var askSignOut = false

    var body: some View {
        CoolList(title: "アカウント") {
            if let u = auth.user {
                Section {
                    HStack(spacing: 14) {
                        UserAvatar(size: 56)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(u.name).font(AppFont.jp(18)).lineLimit(1)
                            Text(u.email).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                        }
                    }
                    .padding(.vertical, 2)
                    .accessibilityElement(children: .combine)
                }
                Section {
                    HStack { Text("ログイン方法"); Spacer(); ValueText(auth.providerName) }
                    Button { askSignOut = true } label: { Text("ログアウト").foregroundStyle(Color.skyInk) }
                }
                Section {
                    HStack { Text("切り抜いた"); Spacer(); ValueText(me.map { "\($0.mine.count)件" } ?? "—") }
                    HStack { Text("反応した"); Spacer(); ValueText(me.map { "\($0.reacted.count)件" } ?? "—") }
                } header: { SectionTitle("このアカウントのもの") }
                if let d = auth.deletion {
                    Section { DeletionNotice(purgeAt: d.purgeAt) }
                } else {
                    Section {
                        NavigationLink(value: AppScreen.deleteAccount) {
                            Text("アカウントを削除").foregroundStyle(Color.danger)
                        }
                    } footer: { Foot("理由を聞いたあと、確かめてから受け付けます。3日後にすべて消え、それまでは同じアカウントでログインして「削除を取り消す」を押せば取り消せます。") }
                }
            } else {
                Section { LoginForm().padding(.vertical, 6) }
            }
        }
        .confirmationDialog("ログアウトしますか？", isPresented: $askSignOut, titleVisibility: .visible) {
            Button("ログアウト", role: .destructive) { Task { await auth.signOut() } }
            Button("やめる", role: .cancel) {}
        } message: {
            Text("付けたリアクションと切り抜きは消えません。ログインし直すと、また見られます。")
        }
        .task(id: auth.user?.email) {
            guard auth.user != nil else { return }
            me = try? await API.me()
        }
    }
}

/// 削除を申し込んだあと、消える日まで出す
struct DeletionNotice: View {
    let purgeAt: String
    @ObservedObject private var auth = AuthStore.shared
    @State private var busy = false
    @State private var failed: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(whenText(purgeAt))に削除されます").font(AppFont.jp(15))
                Text("取り消すと、切り抜きもまた見えるようになります").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            }
            Button("削除を取り消す") {
                busy = true
                Task {
                    failed = await auth.cancelDeletion()
                    busy = false
                }
            }
            .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
            .disabled(busy)
        }
        .padding(.vertical, 4)
        .alert("取り消せませんでした", isPresented: Binding(get: { failed != nil }, set: { if !$0 { failed = nil } })) {
            Button("閉じる", role: .cancel) {}
        } message: {
            Text(failed ?? "")
        }
    }
}

/// 同意して Google でログインする
struct LoginForm: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var agreements = Stores.agreements

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("ログインすると、別の端末でもコレクションが見られます").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            ConsentToggle()
            let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
            SignInWithAppleButton(.signIn) { auth.prepareApple($0) } onCompletion: { r in Task { await auth.finishApple(r) } }
                .signInWithAppleButtonStyle(.black)
                .frame(height: 48)
                .clipShape(Capsule())
                .disabled(auth.busy || !agreed)
                .opacity(auth.busy || !agreed ? 0.5 : 1)
            Button { auth.signIn() } label: {
                Label("Google でログイン", systemImage: "person.crop.circle").frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(fill: .pale, text: .ink))
            .disabled(auth.busy || !agreed)
            .opacity(auth.busy || !agreed ? 0.5 : 1)
            // 審査用。サーバーが開けているときだけ出す
            if auth.reviewOpen {
                Button { emailOpen = true } label: {
                    Text("メールでログイン").font(AppFont.jp(13)).foregroundStyle(Color.skyInk).frame(maxWidth: .infinity)
                }
                .buttonStyle(.plain)
                .padding(.top, 2)
                .disabled(auth.busy || !agreed)
                .opacity(auth.busy || !agreed ? 0.5 : 1)
            }
            if let e = auth.error, !emailOpen { Text(e).font(AppFont.jp(12)).foregroundStyle(.red) }
        }
        .task { await auth.loadReviewConfig() }
        .sheet(isPresented: $emailOpen) { EmailLoginSheet() }
    }

    @State private var emailOpen = false
}

/// 審査用のメールとパスワードでログインする
struct EmailLoginSheet: View {
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.dismiss) private var dismiss
    @State private var email = ""
    @State private var password = ""
    @FocusState private var focus: Field?

    private enum Field { case email, password }

    var body: some View {
        let ok = !email.trimmingCharacters(in: .whitespaces).isEmpty && !password.isEmpty && !auth.busy
        CoolList(title: "メールでログイン") {
            Section {
                TextField("メールアドレス", text: $email)
                    .textContentType(.username)
                    .keyboardType(.emailAddress)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.next)
                    .focused($focus, equals: .email)
                    .onSubmit { focus = .password }
                SecureField("パスワード", text: $password)
                    .textContentType(.password)
                    .submitLabel(.go)
                    .focused($focus, equals: .password)
                    .onSubmit { if ok { submit() } }
            } footer: { Foot("App Store の審査のためのアカウントです。ふだんは Apple か Google でログインしてください。") }
            Section {
                VStack(alignment: .leading, spacing: 12) {
                    if let e = auth.error { Text(e).font(AppFont.jp(12)).foregroundStyle(.red) }
                    Button { submit() } label: { Text(auth.busy ? "ログインしています…" : "ログイン").frame(maxWidth: .infinity) }
                        .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                        .disabled(!ok)
                        .opacity(ok ? 1 : 0.5)
                }
                .padding(.vertical, 6)
            }
        }
        .font(AppFont.jp(15, bold: false))
        .onAppear {
            auth.error = nil
            focus = .email
        }
        .presentationDetents([.medium, .large])
    }

    private func submit() {
        Task { if await auth.signInWithEmail(email: email, password: password) { dismiss() } }
    }
}

// MARK: 再生

struct PlaySettingsView: View {
    @ObservedObject private var prefs = Prefs.shared

    var body: some View {
        CoolList(title: "再生") {
            Section {
                Toggle(isOn: $prefs.autoNext) {
                    IconLabel(title: "自動送り", symbol: "forward.end.fill", color: .ink, sub: prefs.autoNext ? "流し終えたら次の切り抜きへ" : "同じ切り抜きをくり返します")
                }
                HStack {
                    IconLabel(title: "くり返し", symbol: "repeat", color: .skyDeep, sub: "次へ進むまで")
                    Spacer()
                    CoolSeg(items: ["1回", "2回", "3回"], on: Binding(get: { prefs.repeatCount - 1 }, set: { prefs.repeatCount = $0 + 1 }))
                }
                .disabled(!prefs.autoNext)
                .opacity(prefs.autoNext ? 1 : 0.45)
                .accessibilityElement(children: .contain)
                .accessibilityLabel("くり返し")
            } header: { SectionTitle("フィード") }
            Section {
                Toggle(isOn: $prefs.soundOnStart) {
                    IconLabel(title: "音を出して始める", symbol: "speaker.wave.2.fill", color: .skyInk)
                }
                Toggle(isOn: $prefs.haptics) {
                    IconLabel(title: "触ったときの振動", symbol: "iphone.radiowaves.left.and.right", color: Color(hex: 0x8A94A3))
                }
            } header: { SectionTitle("音と手ざわり") } footer: { Foot("音を切ると、消した状態で始めます。動画を押すと音が出ます。") }
        }
        .coolHaptic(trigger: prefs.repeatCount)
    }
}

// MARK: 見えなくした人

struct BlockedView: View {
    @ObservedObject private var blocked = Stores.blocked
    @State private var ask = false

    var body: some View {
        CoolList(title: "見えなくした人") {
            Section {
                HStack { Text("見えなくしている人"); Spacer(); ValueText("\(blocked.people.count)人") }
                Button { ask = true } label: { Text("全部戻す").foregroundStyle(blocked.people.isEmpty ? Color.sub : Color.skyInk) }
                    .disabled(blocked.people.isEmpty)
            } footer: { Foot("切り抜きの「…」から見えなくした人です。戻すと、その人の切り抜きがまたフィードに出ます。") }
            if !blocked.people.isEmpty {
                Section {
                    ForEach(blocked.people) { p in
                        HStack(spacing: 12) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(p.clip ?? "前に見えなくした人").font(AppFont.jp(14)).lineLimit(2)
                                if p.clip != nil { Text(p.clipOnly ? "この切り抜きだけ" : "を投稿した人").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub) }
                            }
                            Spacer(minLength: 8)
                            Button("戻す") { blocked.restore(p) }
                                .font(AppFont.jp(14)).foregroundStyle(Color.skyInk)
                                .buttonStyle(.borderless)
                                .accessibilityLabel("\(p.clip ?? "前に見えなくした人")を戻す")
                        }
                    }
                }
            }
        }
        .confirmationDialog("全部戻しますか？", isPresented: $ask, titleVisibility: .visible) {
            Button("全部戻す") { blocked.clear() }
            Button("やめる", role: .cancel) {}
        }
    }
}

// MARK: 問い合わせ

struct ContactView: View {
    @ObservedObject private var agreements = Stores.agreements
    @State private var text = ""
    @State private var replyTo = ""
    @State private var sending = false
    @State private var sent = false
    @State private var error: String?

    var body: some View {
        CoolList(title: "問い合わせ") {
            if sent {
                Section { Text("送りました。ありがとうございます").font(AppFont.jp(15)) }
            } else {
                Section {
                    TextEditor(text: $text)
                        .font(AppFont.jp(14, bold: false))
                        .frame(minHeight: 130)
                        .onChange(of: text) { _, v in if v.count > 1000 { text = String(v.prefix(1000)) } }
                        .accessibilityLabel("内容")
                } header: { SectionTitle("内容") } footer: { Foot("不具合や投稿についての連絡はこちら。") }
                Section {
                    TextField("メールアドレスや X の ID", text: $replyTo)
                        .font(AppFont.jp(14, bold: false))
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .onChange(of: replyTo) { _, v in if v.count > 100 { replyTo = String(v.prefix(100)) } }
                } header: { SectionTitle("返事がほしいときの連絡先（なくてもいい）") }
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        ConsentToggle(privacyOnly: true)
                        if let error { Text(error).font(AppFont.jp(12)).foregroundStyle(.red) }
                        let ok = agreements.contains(Stores.privacy) && !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !sending
                        Button { send() } label: { Text(sending ? "送っています…" : "送る").frame(maxWidth: .infinity) }
                            .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                            .disabled(!ok)
                            .opacity(ok ? 1 : 0.5)
                    }
                    .padding(.vertical, 6)
                }
            }
        }
    }

    private func send() {
        sending = true
        error = nil
        Task {
            do {
                try await API.contact(body: text, replyTo: replyTo)
                sent = true
            } catch {
                self.error = error.localizedDescription
            }
            sending = false
        }
    }
}

// MARK: 新しくなったこと

struct ReleaseNotesView: View {
    var body: some View {
        CoolList(title: "新しくなったこと") {
            ForEach(Release.all) { r in
                Section {
                    ForEach(r.items, id: \.self) { t in
                        Label { Text(t).font(AppFont.jp(14, bold: false)) } icon: {
                            Image(systemName: "sparkle").foregroundStyle(Color.skyDeep).accessibilityHidden(true)
                        }
                    }
                } header: {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(r.version).font(AppFont.num(20)).foregroundStyle(Color.ink)
                        SectionTitle(r.month)
                        Spacer()
                        if r.version == Release.current {
                            Text("いまの版").font(AppFont.jp(11)).foregroundStyle(Color.ink)
                                .padding(.horizontal, 8).padding(.vertical, 2).background(Color.sun, in: Capsule())
                        }
                    }
                    .textCase(nil)
                }
            }
        }
    }
}

/// アプリを更新して初めて開いたとき、一度だけ下から出す
struct ReleaseSheet: View {
    let release: Release
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                Image(systemName: "sparkles").font(.system(size: 20, weight: .bold)).foregroundStyle(Color.ink)
                    .frame(width: 44, height: 44).background(Color.sun, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 0) {
                    Text("新しくなりました").font(AppFont.jp(21))
                    Text("モルソ \(release.version)").font(AppFont.num(13, bold: false)).foregroundStyle(Color.sub)
                }
            }
            VStack(alignment: .leading, spacing: 10) {
                ForEach(release.items.prefix(3), id: \.self) { t in
                    Label { Text(t).font(AppFont.jp(14, bold: false)) } icon: {
                        Image(systemName: "checkmark.circle.fill").foregroundStyle(Color.skyDeep).accessibilityHidden(true)
                    }
                }
            }
            .foregroundStyle(Color.ink)
            Spacer(minLength: 0)
            Button { dismiss() } label: { Text("続ける").frame(maxWidth: .infinity) }
                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
            // 前から使っている人だけが見るシートなので、ここから評価も書けるようにする
            Link(destination: ReviewPrompt.writeURL) {
                Label("App Store で評価する", systemImage: "star")
                    .font(AppFont.jp(13))
                    .frame(maxWidth: .infinity, minHeight: 32)
            }
            .foregroundStyle(Color.skyInk)
        }
        .padding(24)
        .presentationDetents([.medium])
        .presentationBackground(Color.paper)
        .presentationDragIndicator(.visible)
    }
}

// MARK: ライセンスとほかの規約

struct LicensesView: View {
    var body: some View {
        CoolList(title: "ライセンスとほかの規約") {
            Section {
                ForEach(["再生は YouTube の埋め込み", "曲の情報とジャケット画像は Apple から", "歌詞は載せていません", "ログインなしでも使えます"], id: \.self) {
                    Text($0).font(AppFont.jp(14, bold: false))
                }
            } header: { SectionTitle("モルソについて") }
            Section {
                Link("YouTube 利用規約", destination: URL(string: "https://www.youtube.com/t/terms")!)
                Link("Google プライバシーポリシー", destination: URL(string: "https://policies.google.com/privacy")!)
            } header: { SectionTitle("ほかの規約") }
            .foregroundStyle(Color.skyInk)
            Section {
                font("Zen Maru Gothic", file: "OFL-ZenMaruGothic")
                font("Quicksand", file: "OFL-Quicksand")
            } header: { SectionTitle("文字（SIL Open Font License 1.1）") }
        }
    }

    @ViewBuilder private func font(_ name: String, file: String) -> some View {
        if let url = Bundle.main.url(forResource: file, withExtension: "txt"), let text = try? String(contentsOf: url, encoding: .utf8) {
            NavigationLink(name) {
                ScrollView {
                    Text(text).font(.system(size: 12, design: .monospaced)).padding(18).frame(maxWidth: .infinity, alignment: .leading)
                }
                .background(Color.paper)
                .navigationTitle(name)
                .navigationBarTitleDisplayMode(.inline)
            }
        } else {
            Text(name)
        }
    }
}
