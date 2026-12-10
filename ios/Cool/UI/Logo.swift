import SwiftUI

struct Wave: Shape {
    func path(in r: CGRect) -> Path {
        let sx = r.width / 54, sy = r.height / 12
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: r.minX + x * sx, y: r.minY + y * sy) }
        var path = Path()
        path.move(to: p(2, 8))
        var x: CGFloat = 2
        for i in 0..<3 {
            let up = i % 2 == 0
            path.addCurve(to: p(x + 14, 8), control1: p(x + 5, up ? 2 : 14), control2: p(x + 9, up ? 2 : 14))
            x += 14
        }
        path.addCurve(to: p(52, 10), control1: p(49, 14), control2: p(51, 12))
        return path
    }
}

struct LogoDisc: View {
    var size: CGFloat
    var arc: Bool
    var spin = false
    @State private var angle = 0.0

    var body: some View {
        ZStack {
            Circle().stroke(arc ? Color.ring : .ink, lineWidth: size * 0.12).padding(size * 0.06)
            if arc {
                Circle().trim(from: 0, to: 0.18)
                    .stroke(Color.sun, style: StrokeStyle(lineWidth: size * 0.14, lineCap: .round))
                    .rotationEffect(.degrees(-90)).padding(size * 0.06)
            }
            Circle().fill(Color.ink).frame(width: size * 0.56)
                .overlay(
                    Circle().trim(from: 0, to: 0.17)
                        .stroke(.white.opacity(0.45), style: StrokeStyle(lineWidth: size * 0.05, lineCap: .round))
                        .rotationEffect(.degrees(-90)).padding(size * 0.06)
                )
                .rotationEffect(.degrees(angle))
            Circle().fill(Color.paper).frame(width: size * 0.12)
        }
        .frame(width: size, height: size)
        .onAppear {
            guard spin else { return }
            withAnimation(.linear(duration: 9).repeatForever(autoreverses: false)) { angle = 360 }
        }
    }
}

struct Logo: View {
    var size: CGFloat = 24
    var waveColor: Color = .skyDeep

    var body: some View {
        VStack(spacing: 2) {
            Wave().stroke(waveColor, style: StrokeStyle(lineWidth: size * 0.12, lineCap: .round))
                .frame(width: size * 2.1, height: size * 0.46)
            HStack(alignment: .center, spacing: size * 0.04) {
                letter("c")
                LogoDisc(size: size * 0.62, arc: false)
                LogoDisc(size: size * 0.62, arc: true, spin: true)
                letter("l")
            }
        }
        .accessibilityElement()
        .accessibilityLabel("cool")
    }

    private func letter(_ ch: String) -> some View {
        Text(ch)
            .font(AppFont.num(size))
            .foregroundStyle(Color.ink)
            .alignmentGuide(VerticalAlignment.center) { d in d[.firstTextBaseline] - size * 0.26 }
    }
}
