import SwiftUI

/// 使い方ガイド。暗くした画面の上に、画面いっぱいに近いカードを重ねて出す。横になぞるか、下の「次へ」「戻る」で動く。
/// 初めて開いたときは、最後に通知の1枚を足す
struct Guide: View {
    var art: URL?
    let first: Bool
    var done: () -> Void
    @State private var page = 0
    @State private var asking = false
    @Environment(\.accessibilityReduceMotion) private var still

    private var pages: [(title: String, text: String)] {
        let all = [
            ("上になぞって次の曲", "曲のいいところだけ、\n次々に聴ける"),
            ("友だちに送れる", "開くと、送ったところから\nすぐ流れる"),
            ("いいと思ったら押す", "切り抜いた人に届く"),
            ("自分でも切り抜ける", "好きなところで\n2回押すだけ"),
        ]
        return first ? all + [("反応が付いたら、知らせる？", "あとから設定で変えられる")] : all
    }

    private var last: Bool { page == pages.count - 1 }
    private var askingNotify: Bool { first && last }

    var body: some View {
        ZStack {
            Color.ink.opacity(0.55).ignoresSafeArea()
            card
                .padding(.horizontal, 12).padding(.top, 48).padding(.bottom, 8)
        }
        .foregroundStyle(Color.ink)
        .accessibilityAddTraits(.isModal)
    }

    private var card: some View {
        VStack(spacing: 0) {
            HStack {
                Spacer()
                if !last || askingNotify {
                    Button(askingNotify ? "今はいい" : "とばす", action: done).font(AppFont.jp(16)).frame(minHeight: 44)
                }
            }
            .frame(height: 44)
            .padding(.horizontal, 20).padding(.top, 6)
            TabView(selection: $page) {
                ForEach(pages.indices, id: \.self) { i in
                    VStack(spacing: 20) {
                        art(i)
                            .padding(16)
                            .frame(maxWidth: .infinity, maxHeight: 340)
                            .background(Color.sky.opacity(0.27), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
                            .accessibilityHidden(true)
                        VStack(spacing: 6) {
                            Text(pages[i].title).font(AppFont.jp(21)).accessibilityAddTraits(.isHeader)
                            Text(pages[i].text).font(AppFont.jp(18, bold: false)).multilineTextAlignment(.center).lineSpacing(3)
                        }
                        // 説明の行数が違っても、絵の位置が動かないように
                        .frame(height: 96, alignment: .top)
                    }
                    .padding(.horizontal, 18)
                    .tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            HStack(spacing: 6) {
                ForEach(pages.indices, id: \.self) { i in
                    Capsule().fill(i == page ? Color.ink : Color.ink.opacity(0.2)).frame(width: i == page ? 20 : 7, height: 7)
                }
            }
            .padding(.vertical, 14)
            .accessibilityElement()
            .accessibilityLabel("\(page + 1)枚目（全\(pages.count)枚）")
            buttons
        }
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: 28, style: .continuous))
        .shadow(color: .black.opacity(0.25), radius: 20, y: 10)
    }

    private var buttons: some View {
        HStack(spacing: 10) {
            if page > 0 {
                Button { go(page - 1) } label: {
                    Label("戻る", systemImage: "chevron.left").font(AppFont.jp(18))
                        .frame(width: 120, height: 60)
                }
                .buttonStyle(BigButton(fill: .pale, text: .ink))
            }
            Button(action: next) {
                Text(askingNotify ? "知らせてもらう" : last ? "はじめる" : "次へ").font(AppFont.jp(18))
                    .frame(maxWidth: .infinity).frame(height: 60)
            }
            .buttonStyle(BigButton(fill: last ? .ink : .sun, text: last ? .white : .ink))
            .disabled(asking)
        }
        .padding(.horizontal, 18).padding(.bottom, 20)
    }

    private func go(_ p: Int) {
        withAnimation(still ? nil : .default) { page = p }
    }

    /// 最後の1枚で閉じる。通知の1枚では、押したときだけ iPhone の許可の画面を出す
    private func next() {
        guard last else {
            go(page + 1)
            return
        }
        guard askingNotify else {
            done()
            return
        }
        asking = true
        Task {
            await PushStore.shared.request()
            done()
        }
    }

    @ViewBuilder private func art(_ i: Int) -> some View {
        switch i {
        case 0: SwipeArt(art: art, still: still)
        case 1: SendArt(art: art)
        case 2: ReactArt()
        case 3: CutArt(art: art)
        default: NotifyArt()
        }
    }
}

/// 2枚目：友だちに届く文と、LINE で送るボタン
private struct SendArt: View {
    let art: URL?
    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                AsyncImage(url: art) { $0.resizable().scaledToFill() } placeholder: {
                    Color.sky.overlay(Image(systemName: "music.note").font(.system(size: 22, weight: .bold)).foregroundStyle(.white))
                }
                .frame(width: 52, height: 52)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                VStack(alignment: .leading, spacing: 2) {
                    Text("ここ聴いて！").font(AppFont.jp(16))
                    Text("アーティスト名").font(AppFont.jp(14, bold: false))
                }
                Spacer(minLength: 0)
            }
            .padding(10)
            .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            HStack(spacing: 8) {
                Image("brand-line").resizable().renderingMode(.template).scaledToFit().frame(width: 24, height: 24)
                Text("LINE で送る").font(AppFont.jp(18))
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity).frame(height: 60)
            .background(Color(hex: 0x06C755), in: Capsule())
        }
    }
}

/// 5枚目：届く通知の見本
private struct NotifyArt: View {
    var body: some View {
        VStack(spacing: 10) {
            Image(systemName: "bell.badge.fill").font(.system(size: 40, weight: .bold)).foregroundStyle(.white)
                .frame(width: 84, height: 84)
                .background(Color(hex: 0xF59E3D), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                .padding(.bottom, 6)
            banner("あなたの切り抜きに シミル〜 が付きました")
            banner("あなたの切り抜きが今週の 2位 に入りました")
        }
    }
    private func banner(_ text: String) -> some View {
        HStack(spacing: 10) {
            LogoDisc(size: 26, arc: true)
                .padding(3).background(Color.sky, in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            Text(text).font(AppFont.jp(13)).lineLimit(2)
            Spacer(minLength: 0)
        }
        .padding(10)
        .background(.white, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    }
}

/// 1枚目：カードが上へ送られる
private struct SwipeArt: View {
    let art: URL?
    var still = false
    var body: some View {
        ZStack {
            VStack(spacing: 8) {
                card(0.35)
                card(1)
            }
            .frame(width: 150)
            Image(systemName: "hand.point.up.left.fill").font(.system(size: 44)).foregroundStyle(Color.ink)
                .offset(x: 108, y: 40)
                .symbolEffect(.bounce.up, options: .repeating, isActive: !still)
            Image(systemName: "arrow.up").font(.system(size: 24, weight: .heavy)).foregroundStyle(Color.skyInk)
                .offset(x: 108, y: -16)
        }
    }
    private func card(_ o: Double) -> some View {
        VStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 8).fill(Color.ink).frame(height: 70)
            HStack(spacing: 6) {
                Dial(size: 40, length: 259, start: 33, end: 64, art: art)
                VStack(alignment: .leading, spacing: 4) {
                    Capsule().fill(Color.ink.opacity(0.6)).frame(width: 50, height: 6)
                    Capsule().fill(Color.ink.opacity(0.3)).frame(width: 34, height: 6)
                }
                Spacer(minLength: 0)
            }
        }
        .padding(8)
        .background(.white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .opacity(o)
    }
}

/// 3枚目：札が4つ、カッケー！が光って +1
private struct ReactArt: View {
    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) { chip(.cool, 13, on: true); chip(.shimiru, 5) }
            HStack(spacing: 10) { chip(.agaru, 8); chip(.toriha, 3) }
        }
    }
    private func chip(_ r: Reaction, _ n: Int, on: Bool = false) -> some View {
        HStack(spacing: 8) {
            Image(systemName: r.symbol).font(.system(size: 15, weight: .bold))
            Text(r.label).font(AppFont.jp(13)).lineLimit(1).fixedSize()
            Spacer(minLength: 2)
            Text("\(n)").font(AppFont.num(16)).fixedSize()
        }
        .foregroundStyle(on ? r.fg : Color.ink)
        .padding(.horizontal, 12).frame(maxWidth: .infinity).frame(height: 58)
        .background(on ? r.bg : .white, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(alignment: .topTrailing) {
            if on {
                Text("+1").font(AppFont.num(13)).padding(.horizontal, 7).padding(.vertical, 2)
                    .background(.white, in: Capsule()).shadow(color: .black.opacity(0.1), radius: 3, y: 1)
                    .offset(x: 6, y: -10)
            }
        }
    }
}

/// 4枚目：いつもの円盤に黄色い区間、「今のとこ！」「切り抜く」
private struct CutArt: View {
    let art: URL?
    var body: some View {
        HStack(spacing: 18) {
            Dial(size: 130, length: 259, start: 33, end: 64, art: art, playing: true, now: 46)
            VStack(spacing: 10) {
                pill("今のとこ！", nil, Color.ink, .white)
                pill("切り抜く", "scissors", Color.sun, Color.ink)
            }
        }
    }
    private func pill(_ t: String, _ icon: String?, _ bg: Color, _ fg: Color) -> some View {
        HStack(spacing: 6) {
            if let icon { Image(systemName: icon) }
            Text(t)
        }
        .font(AppFont.jp(14)).foregroundStyle(fg)
        .padding(.horizontal, 14).frame(height: 40).background(bg, in: Capsule())
    }
}
