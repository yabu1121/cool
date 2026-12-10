import SwiftUI

struct Dial: View {
    var size: CGFloat
    var length: Double
    var start: Double
    var end: Double
    var art: URL?
    var playing = false
    var now: Double? = nil

    @State private var angle = 0.0

    var body: some View {
        let ring = size * 0.075
        ZStack {
            Circle().stroke(Color.ring, lineWidth: ring)
            if end > start {
                Circle()
                    .trim(from: max(0, start / length), to: min(1, end / length))
                    .stroke(Color.sun, style: StrokeStyle(lineWidth: ring * 1.25, lineCap: .round))
                    .rotationEffect(.degrees(-90))
            }
            if let now {
                Circle().fill(Color.ink).frame(width: ring * 0.9)
                    .offset(y: -size / 2)
                    .rotationEffect(.degrees(now / length * 360))
            }
            ZStack {
                Circle().fill(Color.ink)
                AsyncImage(url: art) { img in
                    img.resizable().scaledToFill()
                } placeholder: {
                    Color.ink
                }
                .clipShape(Circle())
                Circle().fill(Color.paper).frame(width: size * 0.09)
            }
            .padding(ring * 1.6)
            .rotationEffect(.degrees(angle))
        }
        .frame(width: size, height: size)
        .onAppear(perform: spin)
        .onChange(of: playing) { spin() }
        .accessibilityLabel("\(clock(start)) から \(clock(end))")
    }

    private func spin() {
        if playing {
            withAnimation(.linear(duration: 8).repeatForever(autoreverses: false)) { angle += 360 }
        } else {
            withAnimation(.easeOut(duration: 0.4)) { angle = angle.truncatingRemainder(dividingBy: 360) }
        }
    }
}
