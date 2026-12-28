import SwiftUI

/// 始まりと長さから、曲の中に収まる区間を作る。はしに当たったら長さはそのままで、始まりのほうをずらす
enum ClipRange {
    static let maxLength = 60.0
    /// ボタンで短くできるのはここまで。曲の終わりぎわで押したときも、この長さは取る
    static let minLength = 5.0

    static func place(_ start: Double, _ len: Double, in duration: Double) -> (Double, Double) {
        let total = max(1, duration.rounded(.down))
        let size = min(maxLength, total, max(1, len.rounded()))
        let from = min(total - size, max(0, start.rounded()))
        return (from, from + size)
    }

    /// 「今のとこ！」で選ぶ区間。押したところを始まりにし、曲の終わりに当たったら長さのほうを短くする
    static func from(_ now: Double, _ len: Double, in duration: Double) -> (Double, Double) {
        let total = max(1, duration.rounded(.down))
        // 頭が欠けないよう、秒の途中で押したらその秒の始まりから
        let start = max(0, min(now.rounded(.down), total - minLength))
        return resize((start, start), to: len, in: duration)
    }

    /// 始まりは動かさず、長さだけを変える
    static func resize(_ range: (Double, Double), to len: Double, in duration: Double) -> (Double, Double) {
        let size = max(1, min(maxLength, duration.rounded(.down) - range.0, len.rounded()))
        return (range.0, range.0 + size)
    }
}

/// 空の帯。円盤の外の輪をまっすぐ伸ばした線の上に、みんなが切り抜いたところを雲で浮かべる。
/// 真ん中の枠は動かさず、空のほうを横に動かして場所を合わせる（web の SkyStrip と同じ動き）
struct SkyStrip: View {
    var duration: Double
    var now: Double
    /// みんなの切り抜き。近いものをまとめて1つの雲にする
    var clips: [Moment]
    /// 選んだ区間。まだ選んでいない（聴いている）ときは nil
    var range: (Double, Double)?
    /// 聴いているときに黄色く見せる長さ（「今のとこ！」で選ばれる秒数）
    var len: Double
    /// 聴いているとき：この位置から流す
    var onSeek: (Double) -> Void
    /// 選んだあと：動かしている間、呼び続ける
    var onRange: ((Double, Double)) -> Void
    /// 選んだあと：指を離して区間が決まったとき
    var onCommit: ((Double, Double)) -> Void

    private enum Part { case seek, move, end }

    private struct Hold {
        let part: Part
        /// 触ったときの始まり（聴いているときは再生位置）と長さ
        let origin: Double
        let len: Double
        var start: Double
        var moved = false
    }

    private struct Cloud {
        let start: Double
        var people: Set<String>
        var height: CGFloat { min(52, 26 + CGFloat(people.count) * 5) }
    }

    /// 選んだ区間は、長さが何秒でもいつもこの幅で見せる（短い区間ほど細かく合わせられる）
    private static let window: CGFloat = 156
    private static let height: CGFloat = 94
    private static let lineY: CGFloat = 59
    private static let cloudGap = 5.0
    private static let cloudCenter = 7.5
    private static let snap = 1.2
    /// これより動かなければ、なぞったのではなく押したと見る
    private static let tapSlop: CGFloat = 4

    @State private var hold: Hold?

    /// 触っている間は、目盛りの細かさを変えない（つまみが指から離れないように）
    private var scale: CGFloat {
        Self.window / CGFloat(hold?.len ?? range.map { $0.1 - $0.0 } ?? len)
    }

    private var head: Double {
        if let hold, hold.part == .seek { return hold.start }
        return min(duration, now)
    }

    /// 真ん中の枠に見せる区間
    private var shown: (Double, Double) {
        guard let range else { return (head, min(duration, head + len)) }
        let from = hold?.part == .move ? hold!.start : range.0
        return (from, from + range.1 - range.0)
    }

    var body: some View {
        GeometryReader { geo in
            Canvas { ctx, size in draw(ctx, size) }
                .contentShape(Rectangle())
                .gesture(drag(width: geo.size.width))
        }
        .frame(height: Self.height)
        .background(LinearGradient(colors: [.sky, Color(hex: 0xD9EEF9)], startPoint: .top, endPoint: .bottom))
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement()
        .accessibilityLabel(range == nil ? "再生位置" : "切り抜く場所")
        .accessibilityValue(range.map { "\(clock($0.0)) から \(clock($0.1))" } ?? clock(now))
        .accessibilityAdjustableAction { dir in
            let d = dir == .increment ? 1.0 : -1.0
            if let range {
                onCommit(ClipRange.place(range.0 + d, range.1 - range.0, in: duration))
            } else {
                onSeek(min(duration, max(0, now.rounded(.down) + d * 5)))
            }
        }
    }

    // MARK: 雲

    /// 始まりが近い切り抜きを1つの雲にまとめ、人数を数える（同じ人が何本切り抜いても1人）
    private var clouds: [Cloud] {
        var out: [Cloud] = []
        for m in clips.sorted(by: { $0.seconds < $1.seconds }) {
            let who = m.authorKey ?? "clip:\(m.id)"
            if let last = out.last, m.seconds - last.start <= Self.cloudGap {
                out[out.count - 1].people.insert(who)
            } else {
                out.append(Cloud(start: m.seconds, people: [who]))
            }
        }
        return out
    }

    /// web の雲と同じ形（140×72 の箱）
    private static let cloudShape: Path = {
        var p = Path()
        p.move(to: CGPoint(x: 28, y: 48))
        p.addCurve(to: CGPoint(x: 69, y: 41), control1: CGPoint(x: 32, y: 31), control2: CGPoint(x: 59, y: 27))
        p.addCurve(to: CGPoint(x: 105, y: 48), control1: CGPoint(x: 77, y: 27), control2: CGPoint(x: 104, y: 31))
        p.addCurve(to: CGPoint(x: 127, y: 67), control1: CGPoint(x: 119, y: 48), control2: CGPoint(x: 127, y: 58))
        p.addLine(to: CGPoint(x: 10, y: 67))
        p.addCurve(to: CGPoint(x: 28, y: 48), control1: CGPoint(x: 10, y: 57), control2: CGPoint(x: 16, y: 48))
        p.closeSubpath()
        return p
    }()

    // MARK: 描く

    private func draw(_ ctx: GraphicsContext, _ size: CGSize) {
        let (from, to) = shown
        let left = (size.width - Self.window) / 2
        let scale = scale
        let y = Self.lineY
        let x = { (t: Double) -> CGFloat in left + CGFloat(t - from) * scale }

        for c in clouds {
            let k = c.height / 50
            let cx = x(c.start + Self.cloudCenter)
            guard cx > -c.height * 2, cx < size.width + c.height * 2 else { continue }
            let inside = c.start + Self.cloudCenter * 2 > from && c.start < to
            let shape = Self.cloudShape.applying(CGAffineTransform(translationX: cx - 68.5 * k, y: y - 6 - 67 * k).scaledBy(x: k, y: k))
            ctx.fill(shape, with: .color(.white.opacity(inside ? 1 : 0.7)))
            ctx.draw(Text("\(c.people.count)人").font(AppFont.jp(13)).foregroundStyle(Color.ink), at: CGPoint(x: cx, y: y - 18))
        }

        // 線は、円盤の外の輪を伸ばしたもの。色と印も円盤にそろえる
        func line(_ a: CGFloat, _ b: CGFloat, _ width: CGFloat, _ color: Color) {
            var p = Path()
            p.move(to: CGPoint(x: a, y: y))
            p.addLine(to: CGPoint(x: max(a + 0.01, b), y: y))
            ctx.stroke(p, with: .color(color), style: StrokeStyle(lineWidth: width, lineCap: .round))
        }
        func dot(_ cx: CGFloat, _ r: CGFloat, _ fill: Color, _ edge: Color) {
            let p = Path(ellipseIn: CGRect(x: cx - r, y: y - r, width: r * 2, height: r * 2))
            ctx.fill(p, with: .color(fill))
            ctx.stroke(p, with: .color(edge), lineWidth: 3)
        }
        let right = x(to)
        line(max(-20, x(0)), min(size.width + 20, x(duration)), 10, .white.opacity(0.72))
        line(left, right, 16, .ink)
        line(left, right, 10, .sun)

        let seconds = Double(Self.window / scale)
        let step = seconds <= 20 ? 5.0 : seconds <= 40 ? 10 : 20
        let first = max(0, ((from - Double(left + 20) / Double(scale)) / step).rounded(.up) * step)
        let last = min(duration, from + Double(size.width - left + 20) / Double(scale))
        for t in stride(from: first, through: max(first, last), by: step) where t <= last {
            ctx.draw(Text(clock(t)).font(AppFont.num(13)).foregroundStyle(Color.ink), at: CGPoint(x: x(t), y: Self.height - 14))
        }

        if range != nil { dot(right, 10, .ink, .white) }
        dot(min(right, max(left, x(head))), 7, .white, .ink)
    }

    // MARK: なぞる

    private func drag(width: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 0)
            .onChanged { g in
                let h = hold ?? grab(g.startLocation.x, width: width)
                let dx = g.translation.width
                var next = h
                if !h.moved, abs(dx) <= Self.tapSlop {
                    hold = next
                    return
                }
                next.moved = true
                let shift = Double(dx / (Self.window / CGFloat(h.len)))
                switch h.part {
                case .end:
                    if let range { onRange(ClipRange.resize(range, to: h.len + shift, in: duration)) }
                case .move:
                    next.start = min(max(0, duration.rounded(.down) - h.len), max(0, h.origin - shift))
                    onRange(ClipRange.place(next.start, h.len, in: duration))
                case .seek:
                    next.start = min(duration, max(0, h.origin - shift))
                }
                hold = next
            }
            .onEnded { g in
                guard let h = hold else { return }
                let clouds = clouds
                if !h.moved {
                    if h.part != .end { tap(g.location.x, width: width, clouds) }
                } else {
                    switch h.part {
                    case .seek: onSeek(h.start.rounded())
                    case .end: if let range { onCommit(range) }
                    case .move:
                        // 雲の始まりの近くで離したら、そこにぴったり合わせる
                        let near = clouds.first { abs($0.start - h.start) < Self.snap }
                        onCommit(ClipRange.place(near?.start ?? h.start, h.len, in: duration))
                    }
                }
                hold = nil
            }
    }

    /// 触ったところから、何を動かすかを決める。右はしの丸の近くなら長さ
    private func grab(_ px: CGFloat, width: CGFloat) -> Hold {
        guard let range else { return Hold(part: .seek, origin: head, len: len, start: head) }
        let right = (width + Self.window) / 2
        return Hold(part: abs(px - right) <= 22 ? .end : .move, origin: range.0, len: range.1 - range.0, start: range.0)
    }

    private func tap(_ px: CGFloat, width: CGFloat, _ clouds: [Cloud]) {
        let from = shown.0
        let left = (width - Self.window) / 2
        guard let hit = clouds.first(where: { abs(left + CGFloat($0.start + Self.cloudCenter - from) * scale - px) < $0.height }) else { return }
        if let range { onCommit(ClipRange.place(hit.start, range.1 - range.0, in: duration)) } else { onSeek(hit.start) }
    }
}
