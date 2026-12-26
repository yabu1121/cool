import SwiftUI

/// フィードの「…」：曲のページを見る／報告する／この投稿者の切り抜きを出さない
struct FeedMoreSheet: View {
    let m: FeedMoment
    var onSong: () -> Void
    @Environment(\.dismiss) private var dismiss
    @ObservedObject private var reported = Stores.reported
    @ObservedObject private var own = Stores.own
    @State private var asking: Ask?
    /// 報告を送った結果（送れた・送れなかった）
    @State private var notice: String?
    @State private var sending = false

    private enum Ask: Identifiable {
        case report, block
        var id: Self { self }
    }

    private var mine: Bool { own.contains(m.id) }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(spacing: 12) {
                AsyncImage(url: m.song.artwork(100)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                    .frame(width: 44, height: 44).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text("\(m.song.title) \(clock(m.seconds)) – \(clock(m.endSeconds))").font(AppFont.jp(15)).lineLimit(1)
                    Text("\(m.song.artistName)・\(m.kind.label)").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                }
            }
            .accessibilityElement(children: .combine)
            VStack(spacing: 0) {
                row("曲のページを見る", nil, "music.note") {
                    dismiss()
                    onSong()
                }
                if !mine, !reported.contains(String(m.id)) {
                    Divider().padding(.leading, 44)
                    row("報告する", "嫌がらせ・関係ない動画など", "flag") { asking = .report }
                }
                if !mine {
                    Divider().padding(.leading, 44)
                    row(m.authorKey == nil ? "この切り抜きを出さない" : "この投稿者の切り抜きを出さない", "相手には知らされません。設定から戻せます", "eye.slash", red: true) { asking = .block }
                }
            }
            .background(.white, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .padding(.horizontal, 18).padding(.top, 22)
        .foregroundStyle(Color.ink)
        .frame(maxHeight: .infinity, alignment: .top)
        .confirmationDialog(asking == .report ? "報告する理由" : (m.authorKey == nil ? "この切り抜きを出さない？" : "この投稿者の切り抜きを出さない？"), isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), titleVisibility: .visible) {
            if asking == .report {
                ForEach(Stores.reportReasons, id: \.self) { r in
                    Button(r) { report(r) }
                }
            } else {
                Button("出さない", role: .destructive) {
                    Stores.blocked.block(blockKey(m.authorKey, m.id), clip: "\(m.song.title) \(clock(m.seconds)) – \(clock(m.endSeconds))")
                    dismiss()
                }
            }
            Button("やめる", role: .cancel) {}
        } message: {
            if asking == .block { Text("相手には知らされません。設定の「見えなくした人」から戻せます。") }
        }
        .alert(notice ?? "", isPresented: Binding(get: { notice != nil }, set: { if !$0 { notice = nil } })) {
            Button("閉じる", role: .cancel) {}
        }
    }

    private func row(_ label: String, _ sub: String?, _ icon: String, red: Bool = false, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: icon).font(.system(size: 15, weight: .semibold)).frame(width: 20)
                VStack(alignment: .leading, spacing: 1) {
                    Text(label).font(AppFont.jp(15))
                    if let sub { Text(sub).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub) }
                }
                Spacer()
            }
            .foregroundStyle(red ? Color.red : Color.ink)
            .padding(.horizontal, 14).frame(minHeight: 48).padding(.vertical, sub == nil ? 0 : 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    /// 送れたときだけ「報告済み」にする。送れなかったら、もう一度押せるように残して知らせる
    private func report(_ reason: String) {
        guard !sending else { return }
        sending = true
        Task {
            defer { sending = false }
            do {
                try await API.report(m.id, reason: reason)
                reported.set(String(m.id), true)
                notice = "報告しました。運営が確認して対応します"
            } catch {
                notice = "報告を送れませんでした。\(error.localizedDescription)"
            }
        }
    }
}
