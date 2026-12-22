import SwiftUI

/// 切り抜きの「…」メニュー。送る・通報・見えなくする・削除
struct MomentMenu: View {
    let moment: Moment
    let song: Song
    var mine = false
    var onDelete: (() async throws -> Void)? = nil

    @ObservedObject private var reported = Stores.reported
    @Environment(\.openURL) private var openURL
    @State private var asking: Ask?
    @State private var copied = false
    @State private var failed: String?
    @State private var tagged = ""
    /// 報告を送れたとき
    @State private var sent = false
    @State private var sending = false

    private enum Ask: Identifiable {
        case report, block, delete
        var id: Self { self }
    }

    private var url: URL { API.base.appending(path: "c/\(moment.id)") }
    private var plain: String { "\(song.title) / \(song.artistName) の \(clock(moment.seconds))" }
    private var shareMessage: String {
        tagged.isEmpty ? shareText(title: song.title, artist: song.artistName, start: moment.seconds, end: moment.endSeconds, kind: moment.kind) : tagged
    }

    var body: some View {
        Menu {
            Section {
                Button {
                    Track.send(.share, momentId: moment.id, detail: "x")
                    open("https://x.com/intent/post", ["text": shareMessage, "url": url.absoluteString])
                } label: {
                    Label("X で送る", systemImage: "paperplane")
                }
                Button {
                    Track.send(.share, momentId: moment.id, detail: "line")
                    open("https://social-plugins.line.me/lineit/share", ["url": url.absoluteString, "text": plain])
                } label: {
                    Label("LINE で送る", systemImage: "bubble.left")
                }
                Button {
                    Track.send(.share, momentId: moment.id, detail: "copy")
                    UIPasteboard.general.string = "\(plain)\n\(url.absoluteString)"
                    copied = true
                } label: {
                    Label(copied ? "コピーした" : "リンクをコピー", systemImage: copied ? "checkmark" : "link")
                }
                ShareLink(item: url, message: Text(shareMessage)) {
                    Label("その他", systemImage: "square.and.arrow.up")
                }
                .simultaneousGesture(TapGesture().onEnded { Track.send(.share, momentId: moment.id, detail: "native") })
            }
            Section {
                if mine, onDelete != nil {
                    Button(role: .destructive) { asking = .delete } label: { Label("削除", systemImage: "trash") }
                }
                if !mine, !reported.contains(String(moment.id)) {
                    Button { asking = .report } label: { Label("通報", systemImage: "exclamationmark.bubble") }
                }
                if !mine {
                    Button { asking = .block } label: { Label("見えなくする", systemImage: "eye.slash") }
                }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 16, weight: .bold))
                .foregroundStyle(Color.ink)
                .frame(width: 40, height: 40)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("その他")
        .onAppear { if tagged.isEmpty { tagged = shareText(title: song.title, artist: song.artistName, start: moment.seconds, end: moment.endSeconds, kind: moment.kind) } }
        .confirmationDialog(title, isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), titleVisibility: .visible) {
            switch asking {
            case .report:
                ForEach(Stores.reportReasons, id: \.self) { r in
                    Button(r) { report(r) }
                }
            case .block:
                Button("見えなくする", role: .destructive) {
                    Stores.blocked.block(blockKey(moment.authorKey, moment.id), clip: "\(song.title) \(clock(moment.seconds)) – \(clock(moment.endSeconds))")
                }
            case .delete:
                Button("削除する", role: .destructive) { remove() }
            case nil:
                EmptyView()
            }
            Button("やめる", role: .cancel) {}
        }
        .alert("報告しました。運営が確認して対応します", isPresented: $sent) {
            Button("閉じる", role: .cancel) {}
        }
        .alert("できませんでした", isPresented: Binding(get: { failed != nil }, set: { if !$0 { failed = nil } })) {
            Button("閉じる", role: .cancel) {}
        } message: {
            Text(failed ?? "")
        }
    }

    private var title: String {
        switch asking {
        case .report: "通報する理由"
        case .block: moment.authorKey == nil ? "この切り抜きを見えなくする？" : "この人の切り抜きを全部見えなくする？"
        case .delete: "この切り抜きを削除する？元に戻せません。"
        case nil: ""
        }
    }

    private func open(_ base: String, _ query: [String: String]) {
        var c = URLComponents(string: base)!
        c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }.sorted { $0.name > $1.name }
        if let u = c.url { openURL(u) }
    }

    /// 送れたときだけ「報告済み」にする。送れなかったら、もう一度押せるように残して知らせる
    private func report(_ reason: String) {
        guard !sending else { return }
        sending = true
        Task {
            defer { sending = false }
            do {
                try await API.report(moment.id, reason: reason)
                reported.set(String(moment.id), true)
                sent = true
            } catch {
                failed = "報告を送れませんでした。\(error.localizedDescription)"
            }
        }
    }

    private func remove() {
        Task {
            do { try await onDelete?() } catch { failed = error.localizedDescription }
        }
    }
}
