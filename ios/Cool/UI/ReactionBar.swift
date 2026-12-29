import StoreKit
import SwiftUI
import WidgetKit

struct ReactionBar: View {
    let momentId: Int
    /// 2×2 の横長の札（アイコン・名前・数）で並べる。フィードで使う
    var tiles = false
    @State var counts: ReactionCounts
    @Environment(\.requestReview) private var requestReview
    @ObservedObject private var mine = Stores.reactions
    @State private var bounce: Reaction?
    /// 押すたびに増やす。続けて押したとき、先に押した分の古い数で上書きしないように
    @State private var taps = 0
    /// ここで押して変えた印。これと違う印になったら、別のところで押した分
    @State private var settled: Set<Reaction>?
    private let latest: ReactionCounts

    init(momentId: Int, counts: ReactionCounts?, tiles: Bool = false) {
        self.momentId = momentId
        self.tiles = tiles
        latest = counts ?? [:]
        _counts = State(initialValue: counts ?? [:])
    }

    var body: some View {
        Group {
            if tiles {
                LazyVGrid(columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)], spacing: 8) {
                    ForEach(Reaction.allCases) { r in button(r) }
                }
            } else {
                HStack(spacing: 8) {
                    ForEach(Reaction.allCases) { r in button(r) }
                }
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: bounce)
        // 読み直して新しい数が来たら合わせる
        .onChange(of: latest) { _, v in counts = v }
        // 別の端末・ウィジェット・ほかの画面で押して印が変わったら、数も読み直す
        .onChange(of: marked) { _, now in
            if now != settled { Task { await reread() } }
            settled = now
        }
    }

    /// 自分が押しているもの
    private var marked: Set<Reaction> {
        Set(Reaction.allCases.filter { mine.contains(key($0)) })
    }

    private func key(_ r: Reaction) -> String {
        "\(momentId):\(r.rawValue)"
    }

    private func mark(_ r: Reaction, _ on: Bool) {
        mine.set(key(r), on)
        settled = marked
    }

    /// 送っている途中なら、終わってから数を読む。その間にここで押したら、押したほうの数を使う
    private func reread() async {
        let tap = taps
        for _ in 0..<50 where mine.isSending {
            try? await Task.sleep(for: .milliseconds(100))
        }
        guard let new = try? await API.moment(momentId).moment.reactions, tap == taps else { return }
        counts = new
    }

    private func button(_ r: Reaction) -> some View {
        let on = mine.contains(key(r))
        return Button {
            toggle(r, on: !on)
        } label: {
            Group {
                if tiles {
                    HStack(spacing: 8) {
                        Image(systemName: r.symbol).font(.system(size: 14, weight: .bold)).frame(width: 18)
                        Text(r.label).font(AppFont.jp(13)).lineLimit(1).minimumScaleFactor(0.8)
                        Spacer(minLength: 4)
                        Text("\(counts[r.rawValue] ?? 0)").font(AppFont.num(15)).monospacedDigit()
                    }
                    .foregroundStyle(on ? r.fg : Color.ink)
                    .padding(.horizontal, 14).frame(height: 40)
                    .background(on ? r.bg : .white.opacity(0.85), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                } else {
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
                }
            }
            .scaleEffect(bounce == r ? (tiles ? 1.06 : 1.12) : 1)
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(r.label) \(counts[r.rawValue] ?? 0)")
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private func toggle(_ r: Reaction, on: Bool) {
        taps += 1
        let tap = taps
        mark(r, on)
        counts[r.rawValue, default: 0] += on ? 1 : -1
        withAnimation(.spring(response: 0.25, dampingFraction: 0.5)) { bounce = on ? r : nil }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { withAnimation { bounce = nil } }
        mine.beginSending()
        Task {
            defer { mine.endSending() }
            do {
                let new = try await API.react(momentId, r, on: on)
                if tap == taps { counts = new }
                WidgetCenter.shared.reloadAllTimelines()
                if on, ReviewPrompt.reacted() {
                    // ボタンの動きが終わってから出す
                    try? await Task.sleep(for: .seconds(1))
                    requestReview()
                }
            } catch {
                mark(r, !on)
                // 押した分だけ戻す（その間に押したほかのリアクションは残す）
                counts[r.rawValue, default: 0] += on ? -1 : 1
            }
        }
    }
}
