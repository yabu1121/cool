import SwiftUI

/// 初めての人への、フィードの案内。上になぞって次の曲 → 2曲目でリアクション → 下の✂で好きな曲を切り抜く。
/// できた操作の案内は出さない。無視してなぞっても、ふつうに使える
struct FeedTour {
    enum Step {
        case swipe
        case react
        case cut
    }

    /// この枚数目で「いいと思ったら押す」を出す
    private static let reactAt = 2
    /// 自分でめくらず流したままの人には、めくり方をもう1曲ぶん出しておく
    private static let reactIdleAt = 3

    /// 自分で次の曲へ進んだか（流し終わって自動で進んだ分は入れない）
    private(set) var moved = false
    private(set) var ended = false
    /// リアクションを押した直後。✂へ誘う前に、数が増えるのを見せる
    private(set) var reacted = false
    private var inviting = false
    private var clips: Set<Int> = []

    var step: Step? {
        if ended { return nil }
        if inviting { return .cut }
        if reacted { return nil }
        if clips.count >= (moved ? Self.reactAt : Self.reactIdleAt) { return .react }
        return moved ? nil : .swipe
    }

    /// 1枚を見せたとき。リアクションも✂も、案内は1枚だけ。canCut は、前に切り抜いた人なら false
    mutating func show(_ momentId: Int, first: Bool, byHand: Bool, canCut: Bool) {
        if !first {
            if step == .cut {
                ended = true
                return
            }
            if step == .react || reacted {
                invite(canCut)
                return
            }
            if byHand { moved = true }
        }
        clips.insert(momentId)
    }

    mutating func react() {
        reacted = true
    }

    /// 下の✂へ誘う。前に切り抜いた人は、誘わずに終わる
    mutating func invite(_ canCut: Bool) {
        guard !ended else { return }
        inviting = canCut
        ended = !canCut
    }

    mutating func end() {
        ended = true
    }
}

/// 「上になぞって次の曲」。リアクションと操作の場所に出す。押しても次へ進む
struct SwipeStep: View {
    var onNext: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        Button(action: onNext) {
            VStack(spacing: 6) {
                Image(systemName: "arrow.up").font(.system(size: 20, weight: .bold))
                Image(systemName: "hand.point.up.left").font(.system(size: 40, weight: .medium))
                    .symbolEffect(.bounce.up, options: .repeating, isActive: !still)
                Text("上になぞって次の曲").font(AppFont.jp(18))
            }
            // 画面の低い iPhone でも、下の「切り抜く」に文字が隠れないよう上に寄せる
            .padding(.top, 4)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color.ink)
        .accessibilityLabel("次の曲へ")
    }
}

/// 下のメニューの✂へ誘う。リアクションと操作の場所に出す。押しても曲を選ぶ画面へ進む
struct CutStep: View {
    var onCut: () -> Void
    @Environment(\.accessibilityReduceMotion) private var still

    var body: some View {
        Button(action: onCut) {
            VStack(spacing: 14) {
                Text("好きな曲を切り抜いてみる").font(AppFont.jp(18))
                Image(systemName: "arrow.down").font(.system(size: 26, weight: .bold))
                    .symbolEffect(.bounce.down, options: .repeating, isActive: !still)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color.ink)
    }
}

/// 案内の一言。濃い札で出す
struct TourLabel: View {
    let text: String

    var body: some View {
        Text(text).font(AppFont.jp(14)).foregroundStyle(.white).lineLimit(1).fixedSize()
            .padding(.horizontal, 14).frame(height: 28)
            .background(Color.ink, in: Capsule())
    }
}

extension View {
    /// 押してほしいところを、濃い線で囲む
    func tourRing(_ on: Bool, radius: CGFloat? = nil) -> some View {
        overlay {
            if on {
                RoundedRectangle(cornerRadius: radius ?? 100, style: .continuous)
                    .stroke(Color.ink, lineWidth: 2.5)
                    .padding(-5)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
    }
}
