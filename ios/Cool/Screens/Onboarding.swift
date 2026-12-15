import SwiftUI
import UserNotifications

/// 初めて開いたときの案内（3枚）。ページ送りは標準の TabView、見た目と動きは独自。
/// 「動きを減らす」設定のときは動かさず、最後の形だけ出す
struct Onboarding: View {
    var done: () -> Void
    @State private var page = 0

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                Button("スキップ") { done() }.font(AppFont.jp(14)).foregroundStyle(Color.ink.opacity(0.7))
                    .frame(minHeight: 44)
            }
            .padding(.horizontal, 20).padding(.top, 8)
            TabView(selection: $page) {
                OnbPage(title: "曲のカッケーところを\n切り抜いて、送り合う", text: "ギターソロ、声、イントロ。\n1〜60秒の区間を、くり返し聴けます。", next: { go(1) }) { RecordIntro() }.tag(0)
                OnbPage(title: "聴きながら、2回タップ", text: "いいところで「ここから」\n終わったら「ここまで」\n種類を選ぶと投稿されます", next: { go(2) }) { TapDemo() }.tag(1)
                NotifyPage(done: done).tag(2)
            }
            .tabViewStyle(.page(indexDisplayMode: .always))
            .indexViewStyle(.page(backgroundDisplayMode: .always))
        }
        .background(ZStack { SkyBackground(); Clouds() })
        .foregroundStyle(Color.ink)
    }

    private func go(_ p: Int) { withAnimation { page = p } }
}

/// 雲がゆっくり流れる
private struct Clouds: View {
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        TimelineView(.animation(paused: still)) { tl in
            let t = still ? 0 : tl.date.timeIntervalSinceReferenceDate
            GeometryReader { g in
                ForEach(0..<3) { i in
                    let speed = [9.0, 14.0, 11.0][i]
                    let x = (t * speed + Double(i) * 170).truncatingRemainder(dividingBy: g.size.width + 220) - 160
                    Capsule().fill(.white.opacity(0.55)).frame(width: [120, 90, 150][i], height: [34, 26, 40][i])
                        .blur(radius: 6)
                        .position(x: x, y: [120, 260, 560][i])
                }
            }
        }
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// 1枚の形：絵・見出し・説明・ボタンが少しずつ浮かび上がる
private struct OnbPage<Art: View>: View {
    let title: String
    let text: String
    var next: () -> Void
    @ViewBuilder var art: Art
    @State private var shown = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        VStack(spacing: 22) {
            Spacer(minLength: 0)
            art.accessibilityHidden(true)
            VStack(spacing: 10) {
                Text(title).font(AppFont.jp(24)).multilineTextAlignment(.center)
                    .rise(shown, delay: 0.7)
                    .accessibilityAddTraits(.isHeader)
                Text(text).font(AppFont.jp(15, bold: false)).foregroundStyle(Color.sub).multilineTextAlignment(.center).lineSpacing(4)
                    .rise(shown, delay: 0.9)
            }
            .padding(.horizontal, 28)
            Spacer(minLength: 0)
            Button(action: next) { Text("次へ").frame(maxWidth: .infinity) }
                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                .padding(.horizontal, 24).padding(.bottom, 64)
                .opacity(shown ? 1 : 0)
                .animation(still ? nil : .easeOut(duration: 0.4).delay(1.1), value: shown)
        }
        .task {
            if still { shown = true; return }
            try? await Task.sleep(for: .seconds(0.3))
            shown = true
        }
    }
}

private extension View {
    /// 下から少し浮かび上がる。動きを減らす設定では、すぐに出す
    func rise(_ shown: Bool, delay: Double) -> some View {
        modifier(Rise(shown: shown, delay: delay))
    }
}

private struct Rise: ViewModifier {
    let shown: Bool
    let delay: Double
    @Environment(\.accessibilityReduceMotion) private var still

    func body(content: Content) -> some View {
        content
            .opacity(shown ? 1 : 0)
            .offset(y: shown || still ? 0 : 14)
            .animation(still ? nil : .easeOut(duration: 0.5).delay(delay), value: shown)
    }
}

/// 1枚目：レコードが回りながら落ちてきて、黄色い弧が描かれ、ロゴの波が出る
private struct RecordIntro: View {
    @State private var landed = false
    @State private var arc = 0.0
    @State private var spin = 0.0
    @Environment(\.accessibilityReduceMotion) private var still
    private let size: CGFloat = 160

    var body: some View {
        VStack(spacing: 16) {
            ZStack {
                Circle().stroke(Color.ring, lineWidth: size * 0.12).padding(size * 0.06)
                Circle().trim(from: 0, to: arc)
                    .stroke(Color.sun, style: StrokeStyle(lineWidth: size * 0.14, lineCap: .round))
                    .rotationEffect(.degrees(-90)).padding(size * 0.06)
                Circle().fill(Color.ink).frame(width: size * 0.56)
                    .overlay(
                        Circle().trim(from: 0, to: 0.17)
                            .stroke(.white.opacity(0.45), style: StrokeStyle(lineWidth: size * 0.05, lineCap: .round))
                            .rotationEffect(.degrees(-90)).padding(size * 0.06)
                    )
                    .rotationEffect(.degrees(spin))
                Circle().fill(Color.paper).frame(width: size * 0.12)
            }
            .frame(width: size, height: size)
            .scaleEffect(landed ? 1 : 0.4)
            .rotationEffect(.degrees(landed ? 0 : -140))
            .offset(y: landed ? 0 : -80)
            .opacity(landed ? 1 : 0)
            Logo(size: 30)
                .opacity(arc > 0.1 ? 1 : 0)
                .offset(y: arc > 0.1 || still ? 0 : 10)
                .animation(still ? nil : .easeOut(duration: 0.4), value: arc > 0.1)
        }
        .task {
            if still {
                landed = true
                arc = 0.18
                return
            }
            try? await Task.sleep(for: .seconds(0.2))
            withAnimation(.spring(response: 0.7, dampingFraction: 0.62)) { landed = true }
            withAnimation(.easeInOut(duration: 0.6).delay(0.5)) { arc = 0.18 }
            withAnimation(.linear(duration: 4).repeatForever(autoreverses: false).delay(0.3)) { spin = 360 }
        }
    }
}

/// 2枚目：曲が流れ、「ここから」「ここまで」を押すと黄色い区間ができ、種類が付く（4.6秒でくり返す）
private struct TapDemo: View {
    @Environment(\.accessibilityReduceMotion) private var still
    private let length = 259.0
    private let loop = 4.6

    var body: some View {
        TimelineView(.animation(paused: still)) { tl in
            // 動きを減らす設定では、種類まで付いた最後の形で止める
            let p = still ? loop - 0.01 : tl.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: loop)
            let now = 18 + min(p, 3.4) / 3.4 * 78
            let started = now >= 33
            let ended = now >= 85
            let start = started ? 32.0 : -1
            let end = ended ? 84.0 : (started ? now : -1)
            VStack(spacing: 18) {
                Dial(size: 200, length: length, start: start, end: end, art: nil, playing: !still, now: now)
                HStack(spacing: 8) {
                    chip("ここから", on: started, since: p - 15.0 / 78 * 3.4)
                    chip("ここまで", on: ended, since: p - 67.0 / 78 * 3.4)
                    chip("歌詞が刺さる", on: p > 3.8, since: p - 3.8, fill: .sun)
                }
                .frame(height: 34)
                tapButton(p: p, started: started, ended: ended)
            }
            .coolHaptic(.impact(weight: .light), trigger: started)
            .coolHaptic(.impact(weight: .light), trigger: ended)
        }
    }

    private func chip(_ t: String, on: Bool, since: Double, fill: Color = .white) -> some View {
        let k = max(0, min(1, since / 0.25))
        return Text(t).font(AppFont.jp(13))
            .padding(.horizontal, 12).padding(.vertical, 7)
            .background(fill, in: Capsule())
            .scaleEffect(on ? 0.85 + 0.15 * k + (k < 1 ? 0.12 * sin(k * .pi) : 0) : 0.6)
            .opacity(on ? 1 : 0)
    }

    /// 押しているボタン。押した瞬間に波紋が広がる
    private func tapButton(p: Double, started: Bool, ended: Bool) -> some View {
        let taps = [15.0 / 78 * 3.4, 67.0 / 78 * 3.4]
        let since = taps.map { p - $0 }.filter { $0 >= 0 }.min() ?? 9
        let ripple = max(0, min(1, since / 0.5))
        let label = ended ? "種類を選ぶ" : started ? "ここまで" : "ここから"
        return Text(label).font(AppFont.jp(15))
            .foregroundStyle(started && !ended ? Color.ink : .white)
            .frame(width: 180, height: 46)
            .background(started && !ended ? Color.sun : Color.ink, in: Capsule())
            .scaleEffect(since < 0.15 ? 0.94 : 1)
            .overlay(
                Capsule().stroke(Color.sun, lineWidth: 3)
                    .scaleEffect(1 + ripple * 0.35)
                    .opacity(since < 0.5 ? 1 - ripple : 0)
            )
    }
}

/// 3枚目：ベルが揺れ、通知が上から2つ降りてくる。「知らせてもらう」を押したときだけ iPhone の許可の画面を出す
private struct NotifyPage: View {
    var done: () -> Void
    @State private var shown = 0
    @State private var asking = false
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        VStack(spacing: 22) {
            VStack(spacing: 8) {
                banner("「向日葵」0:32–1:24 に シミル〜 が付きました", visible: shown >= 1)
                banner("「向日葵」0:32–1:24 が今週の 2位 に入りました", visible: shown >= 2)
            }
            .padding(.horizontal, 20)
            .frame(height: 140, alignment: .top)
            .accessibilityHidden(true)
            Spacer(minLength: 0)
            bell
            VStack(spacing: 10) {
                Text("反応が付いたら、知らせる？").font(AppFont.jp(24)).accessibilityAddTraits(.isHeader)
                Text("リアクションが付いたとき\nランキングに入ったとき\n運営からのお知らせを届けます").font(AppFont.jp(15, bold: false))
                    .foregroundStyle(Color.sub).multilineTextAlignment(.center).lineSpacing(4)
            }
            Spacer(minLength: 0)
            VStack(spacing: 10) {
                Button { ask() } label: { Text("知らせてもらう").frame(maxWidth: .infinity) }
                    .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                    .disabled(asking)
                Button("今はいい") { done() }.font(AppFont.jp(14)).foregroundStyle(Color.sub).frame(minHeight: 44)
                Text("あとから設定で変えられます").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
            }
            .padding(.horizontal, 24).padding(.bottom, 64)
        }
        .task {
            if still { shown = 2; return }
            try? await Task.sleep(for: .seconds(0.3))
            withAnimation(.spring(response: 0.5, dampingFraction: 0.75).delay(0.5)) { shown = 1 }
            withAnimation(.spring(response: 0.5, dampingFraction: 0.75).delay(1.3)) { shown = 2 }
        }
    }

    @ViewBuilder private var bell: some View {
        let icon = Image(systemName: "bell.badge.fill").font(.system(size: 52, weight: .bold)).foregroundStyle(.white)
        Group {
            if still { icon } else { icon.symbolEffect(.wiggle, options: .repeat(.periodic(delay: 1.2))) }
        }
        .frame(width: 116, height: 116)
        .background(Color(hex: 0xF59E3D), in: RoundedRectangle(cornerRadius: 30, style: .continuous))
        .accessibilityHidden(true)
    }

    private func ask() {
        asking = true
        Task {
            _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge])
            done()
        }
    }

    private func banner(_ text: String, visible: Bool) -> some View {
        HStack(spacing: 10) {
            LogoDisc(size: 30, arc: true)
                .padding(3).background(Color.sky, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                HStack {
                    Text("cool").font(AppFont.num(13))
                    Spacer()
                    Text("いま").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
                }
                Text(text).font(AppFont.jp(13, bold: false)).lineLimit(2)
            }
        }
        .padding(12)
        .background(.white.opacity(0.92), in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .shadow(color: .black.opacity(0.08), radius: 10, y: 4)
        .offset(y: visible ? 0 : -160)
        .opacity(visible ? 1 : 0)
    }
}
