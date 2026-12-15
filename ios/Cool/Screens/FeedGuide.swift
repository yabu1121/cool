import SwiftUI

/// フィードを初めて開いたとき：見かたのスライド（4枚。横になぞるか「次へ」、最後は「はじめる」）
struct FeedGuide: View {
    var art: URL?
    var done: () -> Void
    @State private var page = 0
    @Environment(\.accessibilityReduceMotion) private var still
    private let pages: [(String, String)] = [
        ("上になぞって、次の切り抜きへ", "みんなが切り抜いた曲の「いいところ」が、1つずつ流れます"),
        ("音の大きさは、横のボタンで", "音を出して流れます。iPhone の横のボタンで大きさを変えられます"),
        ("気に入ったら、札で反応", "カッケー！・シミル〜・アガる！・トリハダ。押すと切り抜いた人に届きます"),
        ("この曲で、あなたも切り抜く", "同じ曲で、好きなところを「ここから」「ここまで」で切り抜けます"),
    ]

    var body: some View {
        VStack(spacing: 0) {
            TabView(selection: $page) {
                ForEach(pages.indices, id: \.self) { i in
                    VStack(spacing: 18) {
                        art(i).frame(height: 230).accessibilityHidden(true)
                        VStack(spacing: 6) {
                            Text(pages[i].0).font(AppFont.jp(20))
                            Text(pages[i].1).font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                        }
                        .padding(.horizontal, 28)
                    }
                    .tag(i)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            HStack(spacing: 6) {
                ForEach(pages.indices, id: \.self) { i in
                    Capsule().fill(i == page ? Color.ink : Color.ink.opacity(0.2)).frame(width: i == page ? 20 : 7, height: 7)
                }
            }
            .padding(.bottom, 16)
            .accessibilityElement()
            .accessibilityLabel("\(page + 1)枚目（全\(pages.count)枚）")
            Button { if page < 3 { withAnimation { page += 1 } } else { done() } } label: {
                Text(page < 3 ? "次へ" : "はじめる").font(AppFont.jp(16)).foregroundStyle(page < 3 ? Color.ink : .white)
                    .frame(maxWidth: .infinity).frame(height: 52)
                    .background(page < 3 ? Color.sun : Color.ink, in: Capsule())
            }
            .buttonStyle(.plain)
            .padding(.horizontal, 22)
        }
        .padding(.top, 26).padding(.bottom, 8)
        .foregroundStyle(Color.ink)
        .overlay(alignment: .topTrailing) {
            if page < 3 {
                Button("とばす", action: done).font(AppFont.jp(13)).foregroundStyle(Color.sub)
                    .frame(minHeight: 44).padding(.top, 6).padding(.trailing, 22)
            }
        }
    }

    @ViewBuilder private func art(_ i: Int) -> some View {
        switch i {
        case 0: SwipeArt(art: art, still: still)
        case 1: VolumeArt(still: still)
        case 2: ReactArt()
        default: CutArt(art: art)
        }
    }
}

/// 1枚目：小さな画面の中でカードが上へ送られる
private struct SwipeArt: View {
    let art: URL?
    var still = false
    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 26, style: .continuous).fill(Color.sky.opacity(0.35))
                .frame(width: 150, height: 220)
            VStack(spacing: 8) {
                card(0.35)
                card(1)
            }
            .frame(width: 124, height: 200)
            .clipped()
            Image(systemName: "hand.point.up.left.fill").font(.system(size: 34)).foregroundStyle(Color.ink)
                .offset(x: 58, y: 40)
                .symbolEffect(.bounce.up, options: .repeating, isActive: !still)
            Image(systemName: "arrow.up").font(.system(size: 18, weight: .heavy)).foregroundStyle(Color.skyInk)
                .offset(x: 58, y: -10)
        }
    }
    private func card(_ o: Double) -> some View {
        VStack(spacing: 6) {
            RoundedRectangle(cornerRadius: 8).fill(Color.ink).frame(height: 58)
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
        .padding(18)
        .background(Color.sky.opacity(0.25), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
    private func chip(_ r: Reaction, _ n: Int, on: Bool = false) -> some View {
        HStack(spacing: 8) {
            Image(systemName: r.symbol).font(.system(size: 15, weight: .bold))
            Text(r.label).font(AppFont.jp(13)).lineLimit(1).fixedSize()
            Spacer(minLength: 2)
            Text("\(n)").font(AppFont.num(16)).fixedSize()
        }
        .foregroundStyle(on ? r.fg : Color.ink)
        .padding(.horizontal, 12).frame(width: 156, height: 48)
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

/// 4枚目：いつもの円盤に黄色い区間、「ここから」「ここまで」
private struct CutArt: View {
    let art: URL?
    var body: some View {
        HStack(spacing: 18) {
            Dial(size: 140, length: 259, start: 33, end: 64, art: art, playing: true, now: 46)
            VStack(spacing: 10) {
                pill("ここから", Color.ink, .white)
                pill("ここまで", Color.sun, Color.ink)
            }
        }
        .padding(20)
        .background(Color.sky.opacity(0.25), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
    private func pill(_ t: String, _ bg: Color, _ fg: Color) -> some View {
        Label(t, systemImage: "scissors").font(AppFont.jp(14)).foregroundStyle(fg)
            .padding(.horizontal, 14).frame(height: 40).background(bg, in: Capsule())
    }
}

/// 2枚目：iPhone の横の音量ボタンと、音量の目盛り
private struct VolumeArt: View {
    var still = false
    var body: some View {
        HStack(spacing: 22) {
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 22, style: .continuous).stroke(Color.ink, lineWidth: 3)
                    .frame(width: 96, height: 180)
                VStack(spacing: 8) {
                    Capsule().fill(Color.sun).frame(width: 6, height: 30)
                    Capsule().fill(Color.sun).frame(width: 6, height: 30)
                }
                .offset(x: -5, y: -20)
            }
            VStack(alignment: .leading, spacing: 12) {
                Image(systemName: "speaker.wave.3.fill").font(.system(size: 30, weight: .semibold))
                    .symbolEffect(.variableColor.iterative, options: .repeating, isActive: !still)
                HStack(spacing: 4) {
                    ForEach(0..<8) { i in
                        Capsule().fill(i < 5 ? Color.ink : Color.ink.opacity(0.18)).frame(width: 8, height: 10 + CGFloat(i) * 3)
                    }
                }
                .frame(height: 34, alignment: .bottom)
            }
        }
        .padding(22)
        .background(Color.sky.opacity(0.25), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
    }
}
