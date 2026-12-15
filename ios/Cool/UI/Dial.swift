import SwiftUI

/// 曲を1周としたレコード。輪に切り抜きの区間（黄色）と、ほかの切り抜き（薄い青）を出す。
/// onSeek を渡すと輪を押した位置から流し、editable のときは区間の端をなぞって直せる
struct Dial: View {
    var size: CGFloat
    var length: Double
    var start: Double
    var end: Double
    var art: URL?
    var playing = false
    var now: Double? = nil
    var others: [(Double, Double)] = []
    var editable = false
    /// なぞって選べる範囲。外は濃いグレーで塞ぎ、なぞっても境目で止める（反対側へ抜けない）
    var seekable: ClosedRange<Double>? = nil
    var onSeek: ((Double) -> Void)? = nil
    var onRange: (((Double, Double)) -> Void)? = nil
    /// 真ん中（ジャケット）を押したとき
    var onTapCenter: (() -> Void)? = nil

    /// 回り方は時刻から決める（8秒で1周）。止めるとその角度で止まり、流すとそこから回り出す
    @State private var spinBase = 0.0
    @State private var spinStart: Date?
    @State private var drag: Part?
    @State private var lastSeek: Double?

    private enum Part { case start, end, seek }

    /// web と同じく、100 の箱の中で半径 44 の輪
    private var unit: CGFloat { size / 100 }
    private var total: Double { max(1, length) }
    private let maxRange = 60.0

    var body: some View {
        ZStack {
            Circle().stroke(Color.ring, lineWidth: 7 * unit).frame(width: 88 * unit, height: 88 * unit)
            if let seekable {
                ForEach([(0, seekable.lowerBound), (seekable.upperBound, total)].filter { $0.1 > $0.0 }, id: \.0) { a, b in
                    Arc(from: a / total, to: b / total).stroke(Color.blocked, style: StrokeStyle(lineWidth: 7 * unit, lineCap: .butt))
                }
            }
            ForEach(Array(others.enumerated()), id: \.offset) { _, o in
                if o.1 > o.0 {
                    Arc(from: o.0 / total, to: o.1 / total).stroke(Color.othersArc, style: StrokeStyle(lineWidth: 7 * unit, lineCap: .round))
                }
            }
            if end > start, start >= 0 {
                Arc(from: start / total, to: end / total).stroke(Color.ink, style: StrokeStyle(lineWidth: 11 * unit, lineCap: .round))
                Arc(from: start / total, to: end / total).stroke(Color.sun, style: StrokeStyle(lineWidth: 7 * unit, lineCap: .round))
            }
            record
            Circle().fill(Color.paper).frame(width: 9 * unit, height: 9 * unit)
            if editable, end > start {
                knob(start)
                knob(end)
            }
            if let now {
                Circle().fill(.white).overlay(Circle().stroke(Color.ink, lineWidth: 2 * unit))
                    .frame(width: 7.2 * unit, height: 7.2 * unit)
                    .offset(y: -44 * unit)
                    .rotationEffect(.degrees(min(max(0, now), total) / total * 360))
            }
        }
        .frame(width: size, height: size)
        .overlay {
            // なぞるのは輪のところだけ。真ん中から始めた指はスクロールに使う
            if onSeek != nil || onRange != nil {
                Color.clear
                    .frame(width: size, height: size)
                    .contentShape(Ring(inner: 0.56, outer: 1.0), eoFill: true)
                    .gesture(gesture)
            }
        }
        .onAppear(perform: spin)
        .onChange(of: playing) { spin() }
        .accessibilityElement()
        .accessibilityLabel(end > start ? "\(clock(start)) から \(clock(end))" : "曲")
        .accessibilityValue(now.map { clock($0) } ?? "")
    }

    private var record: some View {
        ZStack {
            Circle().fill(Color.ink)
            AsyncImage(url: art) { img in
                img.resizable().scaledToFill()
            } placeholder: {
                Color.ink
            }
            .clipShape(Circle())
        }
        .frame(width: 70 * unit, height: 70 * unit)
        .modifier(Spin(base: spinBase, start: spinStart))
        .contentShape(Circle())
        .onTapGesture { onTapCenter?() }
        .allowsHitTesting(onTapCenter != nil)
    }

    private func knob(_ t: Double) -> some View {
        Circle().fill(Color.ink).overlay(Circle().stroke(.white, lineWidth: 2 * unit))
            .frame(width: 10.4 * unit, height: 10.4 * unit)
            .offset(y: -44 * unit)
            .rotationEffect(.degrees(t / total * 360))
    }

    // MARK: なぞる

    private func locate(_ p: CGPoint) -> (t: Double, dist: Double) {
        let dx = (p.x - size / 2) / unit
        let dy = (p.y - size / 2) / unit
        var a = atan2(dx, -dy)
        if a < 0 { a += .pi * 2 }
        return ((a / (.pi * 2) * total).rounded(), hypot(dx, dy))
    }

    private func near(_ t: Double, _ target: Double) -> Bool {
        let d = abs(t - target) / total
        return min(d, 1 - d) < 0.035
    }

    /// 選べる範囲の外に出たら、直前の位置に近い方の境目で止める（ぐるっと回して反対側へ抜けないように）
    private func keepIn(_ t: Double) -> Double {
        guard let r = seekable, !r.contains(t) else { return t }
        let prev = lastSeek ?? t
        func around(_ a: Double, _ b: Double) -> Double {
            let d = abs(a - b).truncatingRemainder(dividingBy: total)
            return min(d, total - d)
        }
        return around(prev, r.lowerBound) <= around(prev, r.upperBound) ? r.lowerBound : r.upperBound
    }

    private func apply(_ part: Part, _ t: Double) {
        switch part {
        case .seek:
            let to = keepIn(min(total, max(0, t)))
            lastSeek = to
            onSeek?(to)
        case .start:
            let s = min(max(0, t), end - 1)
            onRange?((max(s, end - maxRange), end))
        case .end:
            let e = max(min(total, t), start + 1)
            onRange?((start, min(e, start + maxRange)))
        }
    }

    private var gesture: some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { v in
                let (t, dist) = locate(v.location)
                if drag == nil {
                    var part: Part?
                    if editable, onRange != nil, start >= 0, end > start, dist > 30 {
                        if near(t, end) { part = .end } else if near(t, start) { part = .start }
                    }
                    if part == nil, onSeek != nil, dist > 28, dist < 56 { part = .seek }
                    if part == .seek { lastSeek = seekable.map { min($0.upperBound, max($0.lowerBound, now ?? 0)) } }
                    drag = part
                }
                if let part = drag { apply(part, t) }
            }
            .onEnded { _ in
                if drag == .start { onSeek?(start) }
                drag = nil
                lastSeek = nil
            }
    }

    private func spin() {
        if playing {
            if spinStart == nil { spinStart = Date() }
        } else if let s = spinStart {
            spinBase = Spin.angle(base: spinBase, start: s, at: Date())
            spinStart = nil
        }
    }
}

/// 円盤を時刻で回す。毎フレーム描き直すので、位置の印と同じく滑らかに回り、止めた角度で止まる
private struct Spin: ViewModifier {
    let base: Double
    let start: Date?
    static let degreesPerSecond = 45.0

    static func angle(base: Double, start: Date, at date: Date) -> Double {
        (base + date.timeIntervalSince(start) * degreesPerSecond).truncatingRemainder(dividingBy: 360)
    }

    func body(content: Content) -> some View {
        TimelineView(.animation(paused: start == nil)) { ctx in
            content.rotationEffect(.degrees(start.map { Spin.angle(base: base, start: $0, at: ctx.date) } ?? base))
        }
    }
}

/// 内と外の直径（箱の幅に対する割合）で切った輪。なぞる場所に使う
struct Ring: Shape {
    var inner: CGFloat
    var outer: CGFloat

    func path(in rect: CGRect) -> Path {
        var p = Path()
        let c = CGPoint(x: rect.midX, y: rect.midY)
        p.addEllipse(in: CGRect(x: c.x - rect.width * outer / 2, y: c.y - rect.width * outer / 2, width: rect.width * outer, height: rect.width * outer))
        p.addEllipse(in: CGRect(x: c.x - rect.width * inner / 2, y: c.y - rect.width * inner / 2, width: rect.width * inner, height: rect.width * inner))
        return p
    }
}

/// 輪の一部。0〜1 で、12時から時計回り
struct Arc: Shape {
    var from: Double
    var to: Double

    func path(in rect: CGRect) -> Path {
        var p = Path()
        let r = rect.width * 0.44
        let c = CGPoint(x: rect.midX, y: rect.midY)
        let a = max(0, from), b = min(to, a + 0.999)
        guard b > a else { return p }
        p.addArc(center: c, radius: r, startAngle: .degrees(a * 360 - 90), endAngle: .degrees(b * 360 - 90), clockwise: false)
        return p
    }
}

extension Color {
    static let blocked = Color(hex: 0x9AA5AF)
    static let blockedStrong = Color(hex: 0x78838E)
    static let othersArc = Color(hex: 0x8CC4E6)
}
