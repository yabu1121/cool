import SwiftUI

/// レコード盤：黒い盤と溝、いちばん反応した区間の黄色い弧、真ん中に大きめのジャケット（盤の 0.56）
struct Vinyl: View {
    let song: Song
    let start: Double
    let end: Double
    let size: CGFloat

    var body: some View {
        let length = max(1, song.length)
        let from = min(max(0, start / length), 0.96)
        ZStack {
            Circle().fill(Color(hex: 0x15191F))
            ForEach(0..<6) { i in
                Circle().stroke(Color.white.opacity(0.05), lineWidth: 1).frame(width: size * (0.94 - CGFloat(i) * 0.045))
            }
            Circle().trim(from: from, to: min(1, max(from + 0.04, end / length)))
                .stroke(Color.sun, style: StrokeStyle(lineWidth: size * 0.035, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .frame(width: size * 0.88)
            AsyncImage(url: song.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                .frame(width: size * 0.56, height: size * 0.56).clipShape(Circle())
            Circle().fill(Color.paper).frame(width: size * 0.05)
            Circle().fill(AngularGradient(colors: [.clear, .white.opacity(0.10), .clear, .clear, .white.opacity(0.07), .clear], center: .center))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// トーンアーム：カウンターウェイト・支点・パイプ・曲がったヘッドシェル・カートリッジと針
struct Tonearm: View {
    private let metal = LinearGradient(colors: [Color(hex: 0xE4E9ED), Color(hex: 0x9AA5AF), Color(hex: 0xD4DAE0)], startPoint: .leading, endPoint: .trailing)

    var body: some View {
        ZStack(alignment: .top) {
            // カウンターウェイト（支点のうしろ）
            RoundedRectangle(cornerRadius: 4)
                .fill(LinearGradient(colors: [Color(hex: 0x5A6472), Color(hex: 0x3A434F), Color(hex: 0x5A6472)], startPoint: .leading, endPoint: .trailing))
                .frame(width: 22, height: 20)
                .overlay(VStack(spacing: 3) { ForEach(0..<3) { _ in Rectangle().fill(.white.opacity(0.12)).frame(height: 1) } }.padding(.horizontal, 2))
                .offset(y: -30)
            // パイプ
            Capsule().fill(metal).frame(width: 6, height: 136)
                .shadow(color: .black.opacity(0.35), radius: 2, x: 2, y: 2)
            // 支点の輪
            Circle().fill(Color(hex: 0x2A323D)).frame(width: 18, height: 18)
                .overlay(Circle().stroke(metal, lineWidth: 3))
                .offset(y: -9)
            // ヘッドシェル（少し内側へ曲がる）とカートリッジ
            VStack(spacing: 0) {
                Capsule().fill(metal).frame(width: 6, height: 24)
                ZStack(alignment: .bottom) {
                    RoundedRectangle(cornerRadius: 3).fill(metal).frame(width: 18, height: 26)
                    RoundedRectangle(cornerRadius: 2).fill(Color(hex: 0x1A2028)).frame(width: 12, height: 12).offset(y: 4)
                    Rectangle().fill(Color.sun).frame(width: 2, height: 6).offset(y: 10)
                    // 指かけ
                    Capsule().fill(metal).frame(width: 12, height: 3).offset(x: 12, y: -16).rotationEffect(.degrees(-20))
                }
            }
            .rotationEffect(.degrees(-22), anchor: .top)
            .offset(y: 132)
        }
        .frame(width: 40, height: 190, alignment: .top)
        .accessibilityHidden(true)
    }
}

/// トーンアームの一式：台座・アームの置き台・アーム。down で盤の上に降りる
struct TonearmStand: View {
    var down: Bool

    var body: some View {
        ZStack(alignment: .top) {
            // 台座
            Circle()
                .fill(RadialGradient(colors: [Color(hex: 0x56606D), Color(hex: 0x2E3640)], center: .center, startRadius: 2, endRadius: 26))
                .frame(width: 50, height: 50)
                .overlay(Circle().stroke(Color.white.opacity(0.12), lineWidth: 1))
                .offset(y: 8)
            // アームの置き台
            Capsule().fill(Color(hex: 0x4A5462)).frame(width: 10, height: 26).offset(x: 14, y: 150)
            Tonearm()
                .rotationEffect(.degrees(down ? 26 : 2), anchor: UnitPoint(x: 0.5, y: 0.17))
                .offset(y: 2)
        }
        .frame(width: 70, height: 220, alignment: .top)
        .accessibilityHidden(true)
    }
}

/// 月の仕切り札（クレートのインデックス）。縦書きで、数字は横のまま1つに、その下に「月」
struct MonthDivider: View {
    let month: Int
    var height: CGFloat = 150

    var body: some View {
        RoundedRectangle(cornerRadius: 6, style: .continuous)
            .fill(Color.sun)
            .frame(width: 28, height: height)
            .overlay(
                VStack(spacing: 1) {
                    Text("\(month)").font(AppFont.num(13))
                    Text("月").font(AppFont.jp(12))
                }
                .foregroundStyle(Color.ink)
            )
            .accessibilityElement()
            .accessibilityLabel("\(month)月")
    }
}

/// 自分の盤の印。ジャケットの上の縁からはみ出す黄色い付箋（絵にはかからない）
struct MyCutTab: View {
    var body: some View {
        Text("MY CUT").font(AppFont.num(10)).foregroundStyle(Color.ink)
            .padding(.horizontal, 7).frame(height: 20)
            .background(Color.sun, in: UnevenRoundedRectangle(topLeadingRadius: 5, topTrailingRadius: 5))
            .accessibilityHidden(true)
    }
}

/// 自分の棚の仕切り札。月の札と同じ黄色で、棚の名前を縦に1字ずつ（長い名前は7字で「…」）
struct NameDivider: View {
    let name: String
    var height: CGFloat = 150

    var body: some View {
        let chars = Array(name)
        let shown = chars.count > 7 ? Array(chars.prefix(6)) + ["…"] : chars
        RoundedRectangle(cornerRadius: 6, style: .continuous)
            .fill(Color.sun)
            .frame(width: 28, height: height)
            .overlay(
                VStack(spacing: 0) {
                    ForEach(Array(shown.enumerated()), id: \.offset) { _, c in
                        Text(String(c)).font(AppFont.jp(12)).lineLimit(1).minimumScaleFactor(0.6)
                    }
                }
                .frame(width: 24)
                .foregroundStyle(Color.ink)
            )
            .accessibilityElement()
            .accessibilityLabel("自分の棚 \(name)")
    }
}

/// 棚板。置ける先として指が乗っているときは黄色く光る
struct ShelfPlank: View {
    var lit = false

    var body: some View {
        RoundedRectangle(cornerRadius: 4)
            .fill(LinearGradient(colors: lit ? [Color.sun, Color(hex: 0xE0B43A)] : [Color(hex: 0xC99A6B), Color(hex: 0xA97C52)], startPoint: .top, endPoint: .bottom))
            .frame(height: 12)
            .shadow(color: lit ? Color.sun.opacity(0.6) : .black.opacity(0.15), radius: lit ? 8 : 3, y: 3)
            .accessibilityHidden(true)
    }
}

/// 空の棚に置く場所の目印（点線の枠）
struct EmptySlot: View {
    let size: CGFloat
    var lit = false

    var body: some View {
        RoundedRectangle(cornerRadius: 4, style: .continuous)
            .strokeBorder(lit ? Color.ink.opacity(0.6) : Color.ink.opacity(0.25), style: StrokeStyle(lineWidth: 1.5, dash: [5, 5]))
            .frame(width: size * 0.97, height: size * 0.97)
            .overlay(Image(systemName: "plus").font(.system(size: 16, weight: .bold)).foregroundStyle(Color.ink.opacity(lit ? 0.6 : 0.3)))
            .padding(.bottom, 19)
            .accessibilityHidden(true)
    }
}
