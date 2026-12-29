import Foundation

/// 使われ方の記録。どこで帰っているかを見るためだけに使い、サーバーでは端末 ID のハッシュで数える（web の track.ts と同じ名前と形）
@MainActor
enum Track {
    enum Name: String {
        case visit, feed_view, feed_complete, post_open, song_open, clip_mark, clip_post, share, share_open, guide
    }

    private static let flushAfter: Duration = .seconds(10)
    private static let batch = 40
    private static var queue: [[String: Any]] = []
    private static var timer: Task<Void, Never>?

    static func send(_ name: Name, momentId: Int? = nil, songId: String? = nil, detail: String? = nil) {
        // シミュレーターは開発の確認なので数えない
        #if targetEnvironment(simulator)
        return
        #else
        var e: [String: Any] = ["name": name.rawValue]
        if let momentId { e["momentId"] = momentId }
        if let songId { e["songId"] = songId }
        if let detail { e["detail"] = detail }
        queue.append(e)
        if queue.count >= batch {
            flush()
        } else if timer == nil {
            timer = Task {
                try? await Task.sleep(for: flushAfter)
                guard !Task.isCancelled else { return }
                flush()
            }
        }
        #endif
    }

    /// たまった分を送る。アプリが裏に回るときにも呼ぶ
    static func flush() {
        timer?.cancel()
        timer = nil
        guard !queue.isEmpty else { return }
        let events = Array(queue.prefix(batch))
        queue.removeFirst(events.count)
        Task.detached { await API.sendEvents(events) }
        if !queue.isEmpty { flush() }
    }
}
