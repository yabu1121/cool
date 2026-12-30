import SwiftUI

/// アプリのアイコンと同じ円盤
struct LogoDisc: View {
    var size: CGFloat
    var arc: Bool
    var spin = false
    @State private var angle = 0.0
    @Environment(\.accessibilityReduceMotion) private var still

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
            guard spin, !still else { return }
            withAnimation(.linear(duration: 9).repeatForever(autoreverses: false)) { angle = 360 }
        }
    }
}

/// フィードの左上のロゴ。空の背景に置く色。画像は brand/make-logo.mjs で書き出した morceau-logo-small-on-sky.svg
struct Logo: View {
    var width: CGFloat = 92

    var body: some View {
        Image("logo-on-sky")
            .resizable()
            .scaledToFit()
            .frame(maxWidth: width)
            .accessibilityLabel("モルソ")
    }
}
