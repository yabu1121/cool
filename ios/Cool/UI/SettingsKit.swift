import SwiftUI

// 設定まわりの部品。見た目は cool の独自（空の背景・丸ゴシック・白いカード）、骨組みは iOS の List

/// 一覧（List）を cool の見た目にする：空の背景・丸ゴシック・見出しは大きく
struct CoolList<Content: View, Trailing: View>: View {
    let title: String
    @ViewBuilder var trailing: Trailing
    @ViewBuilder var content: Content

    var body: some View {
        List {
            Section {} header: {
                HStack {
                    Text(title).font(AppFont.jp(26)).foregroundStyle(Color.ink)
                        .accessibilityAddTraits(.isHeader)
                    Spacer()
                    trailing
                }
                .textCase(nil)
                .padding(.top, -8)
            }
            content
        }
        .listSectionSpacing(14)
        // 下のメニューに隠れないように
        .contentMargins(.bottom, 90, for: .scrollContent)
        .scrollContentBackground(.hidden)
        .background(SkyBackground())
        .font(AppFont.jp(15, bold: false))
        .foregroundStyle(Color.ink)
        .tint(.skyDeep)
        .navigationBarTitleDisplayMode(.inline)
    }
}

extension CoolList where Trailing == EmptyView {
    init(title: String, @ViewBuilder content: () -> Content) {
        self.init(title: title, trailing: { EmptyView() }, content: content)
    }
}

struct SectionTitle: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View { Text(text).font(AppFont.jp(12)).foregroundStyle(Color.sub).textCase(nil) }
}

struct Foot: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View { Text(text).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub) }
}

/// 色の四角に白い SF Symbol（iPhone の設定アプリと同じ形）
struct IconLabel: View {
    let title: String
    let symbol: String
    let color: Color
    var fg: Color = .white
    var sub: String? = nil

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 1) {
                Text(title).font(AppFont.jp(15, bold: false))
                if let sub { Text(sub).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub) }
            }
        } icon: {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .bold))
                .foregroundStyle(fg)
                .frame(width: 28, height: 28)
                .background(color, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
                .accessibilityHidden(true)
        }
    }
}

struct ValueText: View {
    let text: String
    init(_ t: String) { text = t }
    var body: some View { Text(text).font(AppFont.jp(14, bold: false)).foregroundStyle(Color.sub) }
}

/// 行の右に値か件数を出す NavigationLink
struct SettingsRow<L: View>: View {
    let screen: AppScreen
    var value: String? = nil
    var badge: Int? = nil
    @ViewBuilder var label: L

    var body: some View {
        NavigationLink(value: screen) {
            HStack {
                label
                Spacer()
                if let badge, badge > 0 {
                    Text("\(badge)").font(AppFont.num(12)).foregroundStyle(.white)
                        .frame(minWidth: 20, minHeight: 20).background(.red, in: Capsule())
                        .accessibilityLabel("未読\(badge)件")
                }
                if let value { ValueText(value) }
            }
        }
    }
}

/// 切り替え（独自）。黒い丸の段
struct CoolSeg: View {
    let items: [String]
    @Binding var on: Int

    var body: some View {
        HStack(spacing: 2) {
            ForEach(items.indices, id: \.self) { i in
                Button { on = i } label: {
                    Text(items[i]).font(AppFont.jp(13))
                        .foregroundStyle(on == i ? .white : Color.ink)
                        .padding(.horizontal, 14).padding(.vertical, 6)
                        .background(on == i ? Color.ink : .clear, in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on == i ? .isSelected : [])
            }
        }
        .padding(3)
        .background(Color.pale, in: Capsule())
    }
}

/// ログインしている人の顔。画像がなければ名前の1文字目、ログインしていなければ人の形
struct UserAvatar: View {
    var size: CGFloat = 52
    @ObservedObject private var auth = AuthStore.shared

    var body: some View {
        Group {
            if let u = auth.user {
                AsyncImage(url: u.image.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: {
                    Text(String(u.name.prefix(1))).font(AppFont.jp(size * 0.42)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.ink)
                }
            } else {
                Image(systemName: "person.fill").font(.system(size: size * 0.46, weight: .semibold)).foregroundStyle(Color.ink)
                    .frame(maxWidth: .infinity, maxHeight: .infinity).background(.white)
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }
}

/// どのタブでも右上に置く、設定の入口。お知らせに未読があると赤い点
struct AccountButton: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var news = NewsStore.shared

    var body: some View {
        NavigationLink(value: AppScreen.settings) {
            UserAvatar(size: 34)
                .overlay(Circle().stroke(.white, lineWidth: 2))
                .overlay(alignment: .topTrailing) {
                    if news.unread > 0 {
                        Circle().fill(.red).frame(width: 11, height: 11)
                            .overlay(Circle().stroke(.white, lineWidth: 2))
                            .offset(x: 2, y: -2)
                    }
                }
                .frame(minWidth: 44, minHeight: 44)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(news.unread > 0 ? "設定（お知らせ\(news.unread)件）" : "設定")
    }
}

/// お知らせの未読の数。お知らせはサーバーができてから読む
@MainActor
final class NewsStore: ObservableObject {
    static let shared = NewsStore()
    @Published var unread = 0
}

extension View {
    /// 触ったときの小さな振動。設定で切れる
    func coolHaptic<T: Equatable>(_ feedback: SensoryFeedback = .selection, trigger: T) -> some View {
        modifier(CoolHaptic(feedback: feedback, trigger: trigger))
    }

    /// 設定まわりの画面へ進めるようにする（各タブの NavigationStack に付ける）
    func settingsDestinations() -> some View {
        navigationDestination(for: AppScreen.self) { $0.view }
    }
}

private struct CoolHaptic<T: Equatable>: ViewModifier {
    let feedback: SensoryFeedback
    let trigger: T
    @ObservedObject private var prefs = Prefs.shared

    func body(content: Content) -> some View {
        content.sensoryFeedback(feedback, trigger: trigger) { _, _ in prefs.haptics }
    }
}

/// 読み込めなかったときの理由と、「もう一度」
struct LoadFailed: View {
    let message: String
    let retry: () async -> Void
    @State private var busy = false

    var body: some View {
        VStack(spacing: 12) {
            Text(message).font(AppFont.jp(14)).foregroundStyle(.red).multilineTextAlignment(.center)
            Button(busy ? "読み込んでいます…" : "もう一度") {
                busy = true
                Task {
                    await retry()
                    busy = false
                }
            }
            .buttonStyle(PillButtonStyle(fill: .pale, text: .ink))
            .disabled(busy)
        }
        .padding(.horizontal, 20)
    }
}
