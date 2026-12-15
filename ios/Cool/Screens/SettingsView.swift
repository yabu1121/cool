import SwiftUI

/// コレクションの奥に積む画面
enum AppScreen: Hashable { case settings, deleteAccount }

/// アカウント・設定・問い合わせ・cool について
struct SettingsView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var prefs = Prefs.shared
    @State private var body_ = ""
    @State private var replyTo = ""
    @State private var sending = false
    @State private var sent = false
    @State private var error: String?

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("その他").font(AppFont.jp(28))
                    Card { AccountSection() }
                    Card {
                        Toggle(isOn: $prefs.autoNext) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("フィードの自動送り").font(AppFont.jp(15))
                                Text(prefs.autoNext ? "流し終えたら次の切り抜きへ進みます" : "同じ切り抜きをくり返します")
                                    .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                            }
                        }
                        .tint(.skyDeep)
                    }
                    Card {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("見えなくした人").font(AppFont.jp(15))
                                Text(blocked.items.isEmpty ? "いません" : "\(blocked.items.count)人の切り抜きを見えなくしています")
                                    .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                            }
                            Spacer()
                            Button("全部戻す") { blocked.clear() }
                                .buttonStyle(PillButtonStyle())
                                .font(AppFont.jp(13))
                                .disabled(blocked.items.isEmpty)
                                .opacity(blocked.items.isEmpty ? 0.45 : 1)
                        }
                    }
                    Card { contact }
                    Card { about }
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }

    @ViewBuilder private var contact: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("問い合わせ").font(AppFont.jp(15))
            if sent {
                Text("送りました").font(AppFont.jp(15))
            } else {
                Text("不具合や投稿についての連絡はこちら。").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                Text("内容").font(AppFont.jp(12))
                TextEditor(text: $body_)
                    .font(AppFont.jp(14, bold: false))
                    .frame(minHeight: 110)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.ring, lineWidth: 1.5))
                    .onChange(of: body_) { _, v in if v.count > 1000 { body_ = String(v.prefix(1000)) } }
                    .accessibilityLabel("内容")
                Text("返事がほしいときの連絡先（なくてもいい）").font(AppFont.jp(12))
                TextField("メールアドレスや X の ID", text: $replyTo)
                    .font(AppFont.jp(14, bold: false))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .padding(12)
                    .background(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.ring, lineWidth: 1.5))
                    .onChange(of: replyTo) { _, v in if v.count > 100 { replyTo = String(v.prefix(100)) } }
                if let error { Text(error).font(AppFont.jp(12)).foregroundStyle(.red) }
                ConsentToggle(privacyOnly: true)
                let ok = agreements.contains(Stores.privacy) && !body_.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !sending
                Button(sending ? "送っています…" : "送る") { send() }
                    .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                    .disabled(!ok)
                    .opacity(ok ? 1 : 0.5)
            }
        }
    }

    private var about: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("cool について").font(AppFont.jp(15))
            VStack(alignment: .leading, spacing: 4) {
                ForEach(["再生は YouTube の埋め込み", "曲の情報とジャケット画像は Apple から", "歌詞は載せていません", "ログインなしでも使えます"], id: \.self) {
                    Text("・\($0)")
                }
            }
            .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            HStack(spacing: 14) {
                Link("利用規約", destination: API.base.appending(path: "terms"))
                Link("プライバシーポリシー", destination: API.base.appending(path: "privacy"))
                Link("YouTube 利用規約", destination: URL(string: "https://www.youtube.com/t/terms")!)
            }
            .font(AppFont.jp(12))
            .foregroundStyle(Color.skyInk)
            .padding(.top, 6)
        }
    }

    private func send() {
        sending = true
        error = nil
        Task {
            do {
                try await API.contact(body: body_, replyTo: replyTo)
                sent = true
            } catch {
                self.error = error.localizedDescription
            }
            sending = false
        }
    }
}

/// ログイン・ログアウト・アカウントの削除と、削除の取り消し
struct AccountSection: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var agreements = Stores.agreements

    var body: some View {
        if let u = auth.user {
            VStack(alignment: .leading, spacing: 14) {
                Text("アカウント").font(AppFont.jp(15))
                HStack(spacing: 12) {
                    AsyncImage(url: u.image.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                        .frame(width: 40, height: 40).clipShape(Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text(u.name).font(AppFont.jp(15)).lineLimit(1)
                        Text(u.email).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                    }
                    Spacer()
                    if auth.deletion == nil {
                        Button("ログアウト") { Task { await auth.signOut() } }
                            .buttonStyle(PillButtonStyle())
                    }
                }
                if let d = auth.deletion {
                    DeletionNotice(purgeAt: d.purgeAt, showSignOut: true)
                } else {
                    NavigationLink(value: AppScreen.deleteAccount) {
                        Text("アカウントを削除").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    }
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 10) {
                Text("アカウント").font(AppFont.jp(15))
                LoginForm()
            }
        }
    }
}

/// 削除を申し込んだあと、消える日まで出す
struct DeletionNotice: View {
    let purgeAt: String
    var showSignOut = false
    @ObservedObject private var auth = AuthStore.shared

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(whenText(purgeAt))に削除されます").font(AppFont.jp(15))
                Text("取り消すと、切り抜きもまた見えるようになります").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            }
            HStack(spacing: 14) {
                Button("削除を取り消す") { Task { await auth.cancelDeletion() } }
                    .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                if showSignOut {
                    Button("ログアウト") { Task { await auth.signOut() } }
                        .font(AppFont.jp(13)).foregroundStyle(Color.sub)
                }
            }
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
            Button { auth.signIn() } label: {
                Label("Google でログイン", systemImage: "person.crop.circle").frame(maxWidth: .infinity)
            }
            .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
            .disabled(auth.busy || !agreed)
            .opacity(auth.busy || !agreed ? 0.5 : 1)
            if let e = auth.error { Text(e).font(AppFont.jp(12)).foregroundStyle(.red) }
        }
    }
}

/// ログインしていればアイコン、していなければ「ログイン」。押すと「その他」のアカウントへ
struct AccountButton: View {
    var label = "ログイン"
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.navigate) private var navigate

    var body: some View {
        Button { navigate(.account) } label: {
            if let u = auth.user {
                AsyncImage(url: u.image.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: {
                    Text(String(u.name.prefix(1))).font(AppFont.num(14)).foregroundStyle(.white).frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.ink)
                }
                .frame(width: 36, height: 36).clipShape(Circle())
                .overlay(Circle().stroke(.white, lineWidth: 2))
            } else {
                Text(label).font(AppFont.jp(12)).foregroundStyle(Color.ink)
                    .padding(.horizontal, 12).padding(.vertical, 8)
                    .background(.white, in: Capsule())
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(auth.user.map { "\($0.name)（アカウント）" } ?? label)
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
                HStack { Text("見えなくしている人"); Spacer(); ValueText("\(blocked.items.count)人") }
                Button { ask = true } label: { Text("全部戻す").foregroundStyle(blocked.items.isEmpty ? Color.sub : Color.skyInk) }
                    .disabled(blocked.items.isEmpty)
            } footer: { Foot("切り抜きの「…」から見えなくした人です。戻すと、その人の切り抜きがまたフィードに出ます。") }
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
                    Text("cool \(release.version)").font(AppFont.num(13, bold: false)).foregroundStyle(Color.sub)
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
            } header: { SectionTitle("cool について") }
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
