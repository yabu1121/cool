import SwiftUI

/// 初めての人への、フィードの案内。上になぞって次の曲 → 3曲目でリアクション。
/// できた操作の案内は出さない。無視してなぞっても、ふつうに使える
struct FeedTour {
    enum Step {
        case swipe
        case react
    }

    /// この枚数目で「いいと思ったら押す」を出す
    private static let reactAt = 3

    /// 自分で次の曲へ進んだか（流し終わって自動で進んだ分は入れない）
    private(set) var moved = false
    private(set) var ended = false
    private var clips: Set<Int> = []

    var step: Step? {
        if ended { return nil }
        if clips.count >= Self.reactAt { return .react }
        return moved ? nil : .swipe
    }

    /// 1枚を見せたとき。リアクションの案内は1枚だけなので、押さずに進んだら終わる
    mutating func show(_ momentId: Int, first: Bool, byHand: Bool) {
        if step == .react, !first {
            ended = true
            return
        }
        if !first, byHand { moved = true }
        clips.insert(momentId)
    }

    mutating func react() {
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
