import SwiftUI

/// 曲の再生位置のバー。押したまま左右になぞれ、動画を送るのは離したときだけ。
/// 区間を直すとき（editable）は、区間のまわりだけを拡大し、両端のつまみと真ん中をなぞって直せる
struct Scrubber: View {
    var duration: Double
    var now: Double
    var marks: [(Double, Double)] = []
    var range: (Double, Double)?
    var editable = false
    /// ここより前は選べない（「ここから」を押したあとの始まり）
    var floor: Double? = nil
    /// ここより後は選べない（「ここから」から最長60秒の先）
    var ceil: Double? = nil
    var onSeek: (Double) -> Void
    var onRange: ((Double, Double)) -> Void = { _ in }
    /// つまみを離したとき。start / end / move と、そのときの区間
    var onCommit: ((Part, (Double, Double)) -> Void)? = nil

    enum Part { case start, end, move }
    private struct View2 { var from: Double; var to: Double }

    private let maxRange = 60.0
    private let zoomPadMin = 8.0
    /// 区間の端が拡大の範囲の端にこれより近づいたら、範囲を作り直す
    private let zoomEdge = 2.0

    @State private var zoomView: View2?
    @State private var drag: (part: Part, from: Double, origin: (Double, Double))?
    @State private var scrubbing: Double?
    @State private var pushing: Bool? // true: 前に、false: 後に入ろうとしている

    private var zoomed: Bool { editable && range != nil }

    private func zoomAround(_ r: (Double, Double)) -> View2 {
        let pad = max(zoomPadMin, (r.1 - r.0) * 0.6)
        return View2(from: max(0, r.0 - pad), to: min(duration, r.1 + pad))
    }

    private var view: View2 {
        if zoomed, let range { return zoomView ?? zoomAround(range) }
        return View2(from: 0, to: duration)
    }

    private var lo: Double { floor.map { $0.rounded(.down) + 1 } ?? 0 }
    private var hi: Double { ceil.map { min(duration, $0.rounded(.down) - 1) } ?? duration }

    var body: some View {
        VStack(spacing: 4) {
            GeometryReader { geo in
                let w = geo.size.width
                let v = view
                let span = max(1, v.to - v.from)
                let x = { (s: Double) -> CGFloat in CGFloat(min(1, max(0, (s - v.from) / span))) * w }
                let secAt = { (px: CGFloat) -> Double in (v.from + Double(min(1, max(0, px / max(1, w)))) * span).rounded() }
                ZStack(alignment: .topLeading) {
                    Capsule().fill(Color.pale).frame(width: w, height: 8).offset(y: 18)
                    if zoomed {
                        ForEach(Array(stride(from: Int(v.from.rounded(.up)), through: Int(v.to), by: 1)).filter { $0 % 5 == 0 }, id: \.self) { s in
                            Rectangle().fill(Color.sub).frame(width: 1, height: s % 10 == 0 ? 8 : 5).offset(x: x(Double(s)), y: 30)
                        }
                    }
                    ForEach(Array(marks.enumerated()), id: \.offset) { _, m in
                        if m.1 >= v.from && m.0 <= v.to {
                            Capsule().fill(Color.othersArc).frame(width: max(3, x(m.1) - x(m.0)), height: 8).offset(x: x(m.0), y: 18)
                        }
                    }
                    if let f = floor, f > v.from {
                        Capsule().fill(pushing == true ? Color.blockedStrong : Color.blocked).frame(width: x(f), height: 12).offset(y: 16)
                    }
                    if let c = ceil, c < v.to {
                        Capsule().fill(pushing == false ? Color.blockedStrong : Color.blocked).frame(width: w - x(c), height: 12).offset(x: x(c), y: 16)
                    }
                    if let r = range {
                        rangeView(r, x: x, secAt: secAt)
                    }
                    let shownNow = scrubbing ?? now
                    if shownNow >= v.from && shownNow <= v.to {
                        RoundedRectangle(cornerRadius: 2).fill(Color.ink).frame(width: 3, height: 36).offset(x: x(shownNow) - 1.5, y: 4)
                    }
                    if let s = scrubbing {
                        bubble(s).fixedSize().position(x: min(max(x(s), 60), w - 60), y: pushing != nil ? 54 : -12)
                    }
                }
                .frame(width: w, height: 44)
                .contentShape(Rectangle())
                .coordinateSpace(name: "scrub")
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { g in
                            let raw = secAt(g.location.x)
                            scrubbing = min(hi, max(lo, raw))
                            pushing = floor != nil && raw < lo ? true : ceil != nil && raw > hi ? false : nil
                        }
                        .onEnded { _ in
                            if let s = scrubbing { onSeek(s) }
                            scrubbing = nil
                            pushing = nil
                        }
                )
            }
            .frame(height: 44)
            .accessibilityElement()
            .accessibilityLabel("再生位置")
            .accessibilityValue(clock(now))
            .accessibilityAdjustableAction { dir in
                let step = zoomed ? 1.0 : 5.0
                onSeek(dir == .increment ? min(duration, now.rounded(.down) + step) : max(0, now.rounded(.down) - step))
            }
            HStack {
                Text(clock(view.from))
                Spacer()
                if zoomed { Text("拡大中・なぞって合わせる") }
                Spacer()
                Text(clock(view.to))
            }
            .font(AppFont.num(11, bold: false)).foregroundStyle(Color.sub)
        }
        .onAppear(perform: rezoom)
        .onChange(of: range?.0) { rezoom() }
        .onChange(of: range?.1) { rezoom() }
        .onChange(of: editable) { rezoom() }
    }

    /// 拡大の範囲は区間を決めたときに決めて、そのまま保つ（つまみや ± で目盛りが変わり、つまみが指から離れないように）。
    /// 区間が範囲の端に近づいたときだけ作り直す。つまみを動かしている間は作り直さない
    private func rezoom() {
        guard zoomed, let range else { zoomView = nil; return }
        guard drag == nil else { return }
        if let v = zoomView,
           !(range.0 < v.from || range.1 > v.to || (v.from > 0 && range.0 < v.from + zoomEdge) || (v.to < duration && range.1 > v.to - zoomEdge)) {
            return
        }
        zoomView = zoomAround(range)
    }

    @ViewBuilder private func rangeView(_ r: (Double, Double), x: @escaping (Double) -> CGFloat, secAt: @escaping (CGFloat) -> Double) -> some View {
        let left = x(r.0), width = max(8, x(r.1) - x(r.0))
        ZStack {
            Capsule().fill(Color.sun.opacity(0.75))
            Capsule().strokeBorder(Color.ink, lineWidth: 2.5)
        }
        .frame(width: width, height: 28)
        .offset(x: left, y: 8)
        .allowsHitTesting(editable)
        .gesture(handleDrag(.move, secAt: secAt), including: editable ? .all : .subviews)
        if editable {
            handle().offset(x: left - 11, y: 0).gesture(handleDrag(.start, secAt: secAt))
                .accessibilityLabel("始まりをずらす")
            handle().offset(x: left + width - 11, y: 0).gesture(handleDrag(.end, secAt: secAt))
                .accessibilityLabel("終わりをずらす")
        }
    }

    private func handle() -> some View {
        ZStack {
            Color.clear
            RoundedRectangle(cornerRadius: 3).fill(zoomed ? Color.skyDeep : Color.ink).frame(width: 6, height: 28)
        }
        .frame(width: 22, height: 44)
        .contentShape(Rectangle())
    }

    private func handleDrag(_ part: Part, secAt: @escaping (CGFloat) -> Double) -> some Gesture {
        DragGesture(minimumDistance: 0, coordinateSpace: .named("scrub"))
            .onChanged { g in
                guard let range else { return }
                if drag == nil { drag = (part, secAt(g.startLocation.x), range) }
                guard let d = drag else { return }
                let t = secAt(g.location.x)
                let (start, end) = d.origin
                switch d.part {
                case .start:
                    let s = min(max(0, t), end - 1)
                    onRange((max(s, end - maxRange), end))
                case .end:
                    let e = max(min(duration, t), start + 1)
                    onRange((start, min(e, start + maxRange)))
                case .move:
                    let shift = max(-start, min(duration - end, t - d.from))
                    onRange((start + shift, end + shift))
                }
            }
            .onEnded { _ in
                let part = drag?.part
                drag = nil
                rezoom()
                guard let part, let range else { return }
                if let onCommit { onCommit(part, range) } else if part != .end { onSeek(range.0) }
            }
    }

    private func bubble(_ s: Double) -> some View {
        Text(pushing == true ? "\(clock(s - 1)) より前は選べません" : pushing == false ? "\(clock(hi + 1)) より後は選べません（最長60秒）" : clock(s))
            .font(AppFont.num(13))
            .foregroundStyle(.white)
            .padding(.horizontal, 10).padding(.vertical, 4)
            .background(pushing != nil ? Color.sub : Color.ink, in: Capsule())
    }
}
