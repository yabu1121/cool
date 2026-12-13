import SwiftUI
import WidgetKit

struct ReactionBar: View {
    let momentId: Int
    var disabled = false
    @State var counts: ReactionCounts
    @ObservedObject private var mine = Stores.reactions
    @State private var bounce: Reaction?

    init(momentId: Int, counts: ReactionCounts?, disabled: Bool = false) {
        self.momentId = momentId
        self.disabled = disabled
        _counts = State(initialValue: counts ?? [:])
    }

    var body: some View {
        HStack(spacing: 8) {
            ForEach(Reaction.allCases) { r in
                let key = "\(momentId):\(r.rawValue)"
                let on = mine.contains(key)
                Button {
                    toggle(r, key: key, on: !on)
                } label: {
                    VStack(spacing: 3) {
                        HStack(spacing: 4) {
                            Image(systemName: r.symbol).font(.system(size: 14, weight: .bold))
                            Text("\(counts[r.rawValue] ?? 0)").font(AppFont.num(16))
                        }
                        Text(r.label).font(AppFont.jp(11))
                    }
                    .foregroundStyle(on ? r.fg : Color.sub)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 9)
                    .background(on ? r.bg : Color.pale, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .scaleEffect(bounce == r ? 1.12 : 1)
                }
                .buttonStyle(.plain)
                .disabled(disabled)
                .opacity(disabled ? 0.55 : 1)
                .accessibilityHint(disabled ? "自分の切り抜きです" : "")
                .accessibilityLabel("\(r.label) \(counts[r.rawValue] ?? 0)")
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: bounce)
    }

    private func toggle(_ r: Reaction, key: String, on: Bool) {
        let before = counts
        mine.set(key, on)
        counts[r.rawValue, default: 0] += on ? 1 : -1
        withAnimation(.spring(response: 0.25, dampingFraction: 0.5)) { bounce = on ? r : nil }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { withAnimation { bounce = nil } }
        Task {
            do {
                counts = try await API.react(momentId, r, on: on)
                WidgetCenter.shared.reloadAllTimelines()
            } catch {
                mine.set(key, !on)
                counts = before
            }
        }
    }
}
