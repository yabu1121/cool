import SwiftUI
import UIKit

enum WFont {
    static func num(_ size: CGFloat) -> Font { .custom("Quicksand-Bold", size: size) }
    static func jp(_ size: CGFloat) -> Font { .custom("ZenMaruGothic-Bold", size: size) }
}

extension Color {
    static let skyInk = Color(hex: 0x3F6A86)
}

struct SkyBackground: View {
    var body: some View {
        LinearGradient(colors: [Color(hex: 0x7CC6EE), Color(hex: 0xA9D9F3), Color(hex: 0xDDF0FA)], startPoint: .top, endPoint: .bottom)
    }
}

struct Cloud: View {
    var width: CGFloat
    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Capsule().fill(.white).frame(width: width, height: width * 0.34)
            Circle().fill(.white).frame(width: width * 0.4).offset(x: width * 0.2, y: -width * 0.18)
            Circle().fill(.white).frame(width: width * 0.3).offset(x: width * 0.48, y: -width * 0.12)
        }
        .opacity(0.9)
        .frame(width: width, height: width * 0.52, alignment: .bottomLeading)
    }
}

struct WaveMark: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 54, sy = r.height / 12
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var path = Path()
        path.move(to: p(2, 8))
        path.addCurve(to: p(16, 8), control1: p(7, 2), control2: p(11, 2))
        path.addCurve(to: p(30, 8), control1: p(21, 14), control2: p(25, 14))
        path.addCurve(to: p(44, 8), control1: p(35, 2), control2: p(39, 2))
        path.addCurve(to: p(52, 10), control1: p(49, 14), control2: p(51, 12))
        return path
    }
}

struct Heading: View {
    let text: String
    var size: CGFloat = 12
    var body: some View {
        HStack(spacing: 6) {
            WaveMark().stroke(.white, style: StrokeStyle(lineWidth: 2.2, lineCap: .round)).frame(width: 26, height: 7)
            Text(text).font(WFont.jp(size)).foregroundStyle(Color.ink)
        }
    }
}

struct Vinyl: View {
    let clip: Clip
    var size: CGFloat
    var shadow = true

    var body: some View {
        let ring = max(2, size * 0.045)
        ZStack {
            Circle().fill(Color(hex: 0x1F252D))
            ForEach([0.95, 0.9, 0.85], id: \.self) { k in
                Circle().stroke(.white.opacity(0.08), lineWidth: 0.8).frame(width: size * k, height: size * k)
            }
            Group {
                if let art = clip.art {
                    Image(uiImage: art).resizable().scaledToFill()
                } else {
                    Color.ink
                }
            }
            .frame(width: size * 0.78, height: size * 0.78)
            .clipShape(Circle())
            Circle().fill(Color(hex: 0xF7F8F9)).frame(width: max(3, size * 0.05))
            Circle()
                .trim(from: max(0, clip.start / clip.length), to: min(1, clip.end / clip.length))
                .stroke(Color.sun, style: StrokeStyle(lineWidth: ring * 1.25, lineCap: .round))
                .rotationEffect(.degrees(-90))
                .padding(ring / 2 + 1)
        }
        .frame(width: size, height: size)
        .shadow(color: Color.ink.opacity(shadow ? 0.25 : 0), radius: size * 0.05, y: size * 0.03)
    }
}

struct ReactionChips: View {
    let clip: Clip
    var body: some View {
        HStack(spacing: 5) {
            ForEach(WidgetReactions.kinds, id: \.id) { r in
                let on = WidgetReactions.mine(clip.id, r.id)
                Button(intent: ReactIntent(momentId: clip.id, kind: r.id)) {
                    HStack(spacing: 2) {
                        Image(systemName: r.symbol).font(.system(size: 9, weight: .bold))
                        Text("\(clip.reactions[r.id] ?? 0)").font(WFont.num(11))
                    }
                    .foregroundStyle(on ? Color.ink : Color.sub)
                    .padding(.horizontal, 8).padding(.vertical, 4)
                    .background(on ? Color.sun : .white.opacity(0.75), in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("\(r.name) \(clip.reactions[r.id] ?? 0)")
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
    }
}

struct ClipSmall: View {
    let clip: Clip
    var label: String

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            ZStack(alignment: .topLeading) {
                Cloud(width: w * 0.27).position(x: w * 0.2, y: h * 0.17)
                Vinyl(clip: clip, size: w * 0.8).position(x: w * 0.74, y: h * 0.18)
                VStack(alignment: .leading, spacing: 1) {
                    Spacer(minLength: 0)
                    Text(label).font(WFont.jp(9)).foregroundStyle(Color.skyInk)
                    Text(clip.range).font(WFont.num(22)).minimumScaleFactor(0.7).lineLimit(1)
                    Text(clip.title).font(WFont.jp(12)).lineLimit(1)
                    Text(clip.artist).font(WFont.jp(9)).foregroundStyle(Color.skyInk).lineLimit(1)
                }
                .foregroundStyle(Color.ink)
                .padding(14)
                .frame(width: w, height: h, alignment: .bottomLeading)
            }
        }
    }
}

struct ClipMedium: View {
    let clip: Clip
    var label: String
    var reactions = true

    var body: some View {
        GeometryReader { g in
            let w = g.size.width, h = g.size.height
            ZStack(alignment: .topLeading) {
                Vinyl(clip: clip, size: h * 1.2).position(x: h * 0.2, y: h * 0.42)
                VStack(alignment: .leading, spacing: 2) {
                    Text(label).font(WFont.jp(10)).foregroundStyle(Color.skyInk).lineLimit(1)
                    Text(clip.range).font(WFont.num(28)).minimumScaleFactor(0.7).lineLimit(1)
                    Text(clip.title).font(WFont.jp(15)).lineLimit(1)
                    Text(clip.artist).font(WFont.jp(11)).foregroundStyle(Color.skyInk).lineLimit(1)
                    if reactions { ReactionChips(clip: clip).padding(.top, 6) }
                }
                .foregroundStyle(Color.ink)
                .frame(width: w - h * 0.95 - 14, alignment: .leading)
                .frame(maxHeight: .infinity)
                .offset(x: h * 0.95)
            }
            .frame(width: w, height: h)
        }
    }
}
