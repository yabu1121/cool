import SwiftUI
import WidgetKit

struct SongView: View {
    let songId: String
    var clip: (Double, Double)? = nil
    /// 開いた切り抜きの動画。なければ曲の動画で流す
    var video: String? = nil
    var known: Song? = nil
    @State private var detail: SongDetail?
    @State private var error: String?
    @StateObject private var player = PlayerController()

    @State private var holdFrom: Double?
    @State private var draft: (Double, Double)?
    @State private var posting = false
    @State private var posted: Moment?
    @State private var formError: String?
    @ObservedObject private var agreements = Stores.agreements

    private let lead = 1.0
    private let maxRange = 60.0

    var body: some View {
        ZStack {
            SkyBackground()
            if let detail {
                ScrollView {
                    VStack(spacing: 16) {
                        video(detail.song)
                        cutter(detail.song)
                        info(detail)
                    }
                    .padding(14)
                    .padding(.bottom, 100)
                }
            } else if let error {
                Text(error).font(AppFont.jp(14)).foregroundStyle(.red)
            } else {
                ProgressView()
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let url = detail?.song.storeUrl.flatMap(URL.init(string:)) {
                ToolbarItem(placement: .topBarTrailing) {
                    Link("Apple Music で聴く", destination: url).font(AppFont.jp(12))
                }
            }
        }
        .task { await load() }
        .onChange(of: player.time) { _, t in
            if let h = holdFrom, t - h >= maxRange - lead { finish(h, t) }
        }
    }

    @ViewBuilder private func video(_ song: Song) -> some View {
        Card(padding: 8) {
            VideoBox {
                if let vid = video ?? song.youtubeId {
                    YouTubePlayer(videoId: vid, start: clip?.0 ?? 0, loop: clip, controller: player)
                } else {
                    Text("この曲の動画はまだありません").font(AppFont.jp(13)).foregroundStyle(Color.skyPale)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
        }
    }

    private var step: Int { posted != nil ? 4 : draft != nil ? 3 : holdFrom != nil ? 2 : 1 }

    @ViewBuilder private func cutter(_ song: Song) -> some View {
        Card {
            VStack(spacing: 16) {
                HStack(spacing: 6) {
                    ForEach(Array(["ここから", "ここまで", "種類"].enumerated()), id: \.offset) { i, label in
                        let n = i + 1
                        Text("\(n) \(label)").font(AppFont.jp(12))
                            .foregroundStyle(step == n ? Color.ink : step > n ? .white : Color.sub)
                            .padding(.horizontal, 10).padding(.vertical, 5)
                            .background(step == n ? Color.sun : step > n ? Color.ink : Color.pale, in: Capsule())
                    }
                }
                let clip = draft ?? posted.map { ($0.seconds, $0.endSeconds) }
                Dial(size: 220, length: song.length, start: clip?.0 ?? 0, end: clip?.1 ?? 0, art: song.artwork(600), playing: player.playing, now: player.time)
                    .onTapGesture { player.toggle() }
                HStack(spacing: 12) {
                    Button { player.toggle() } label: {
                        Image(systemName: player.playing ? "pause.fill" : "play.fill").foregroundStyle(.white)
                            .frame(width: 40, height: 40).background(Color.ink, in: Circle())
                    }
                    .accessibilityLabel(player.playing ? "一時停止" : "再生")
                    Text(timeLabel(song)).font(AppFont.num(26)).foregroundStyle(Color.ink)
                }
                Slider(value: Binding(get: { player.time }, set: { player.seek($0) }), in: 0...song.length)
                    .tint(.skyDeep)

                if posted == nil && draft == nil {
                    Button { tap() } label: {
                        Text(holdFrom != nil ? "ここまで" : player.playing ? "ここから" : "再生するとタップできます")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PillButtonStyle(fill: holdFrom != nil ? .sun : .ink, text: holdFrom != nil ? .ink : .white))
                    .disabled(!player.playing && holdFrom == nil)
                }

                if let d = draft, posted == nil {
                    HStack(spacing: 6) {
                        nudge("始 −1秒") { draft = (max(0, d.0 - 1), d.1) }
                        nudge("始 +1秒") { draft = (min(d.1 - 1, d.0 + 1), d.1) }
                        nudge("終 −1秒") { draft = (d.0, max(d.0 + 1, d.1 - 1)) }
                        nudge("終 +1秒") { draft = (d.0, min(song.length, d.0 + maxRange, d.1 + 1)) }
                    }
                    Text("種類を選ぶと投稿されます").font(AppFont.jp(15))
                    ConsentToggle()
                    let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
                    FlowKinds(disabled: posting || !agreed) { post(song, $0) }
                    Button("やめる") { draft = nil; player.setLoop(nil, nil) }
                        .font(AppFont.jp(13)).foregroundStyle(Color.sub)
                }

                if let m = posted {
                    VStack(spacing: 12) {
                        Text("\(m.kind.label) \(clock(m.seconds))–\(clock(m.endSeconds))").font(AppFont.jp(16))
                        ShareLink(item: API.base.appending(path: "c/\(m.id)"), message: Text(shareText(title: song.title, artist: song.artistName, start: m.seconds, end: m.endSeconds, kind: m.kind))) {
                            Text("この切り抜きを送る").frame(maxWidth: .infinity)
                        }
                        .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                        Button("この曲でもう1つ切り抜く") { posted = nil; draft = nil; player.setLoop(nil, nil) }
                            .font(AppFont.jp(13)).foregroundStyle(Color.skyInk)
                    }
                }
                if let formError { Text(formError).font(AppFont.jp(13)).foregroundStyle(.red) }
            }
            .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private func info(_ detail: SongDetail) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                SongRow(song: detail.song)
                Text("この曲の切り抜き \(detail.moments.count)").font(AppFont.jp(15))
                if detail.moments.isEmpty {
                    Text("まだ切り抜かれていません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                }
                ForEach(detail.moments) { m in
                    VStack(alignment: .leading, spacing: 8) {
                        Button {
                            player.setLoop(m.seconds, m.endSeconds)
                        } label: {
                            HStack {
                                Text("\(clock(m.seconds))–\(clock(m.endSeconds))").font(AppFont.num(16))
                                Text(m.kind.label).font(AppFont.jp(11)).padding(.horizontal, 8).padding(.vertical, 3).background(Color.pale, in: Capsule())
                                Spacer()
                                Image(systemName: "play.circle.fill").foregroundStyle(Color.skyDeep)
                            }
                        }
                        .buttonStyle(.plain)
                        .foregroundStyle(Color.ink)
                        if !m.body.isEmpty { Text(m.body).font(AppFont.jp(14)) }
                        ReactionBar(momentId: m.id, counts: m.reactions)
                    }
                    .padding(.vertical, 6)
                }
            }
        }
    }

    private func nudge(_ label: String, _ action: @escaping () -> Void) -> some View {
        Button(label) {
            action()
            if let d = draft { player.setLoop(d.0, d.1) }
        }
        .buttonStyle(PillButtonStyle())
        .font(AppFont.jp(12))
    }

    private func timeLabel(_ song: Song) -> String {
        if let d = draft { return "\(clock(d.0)) – \(clock(d.1))" }
        if let h = holdFrom { return "\(clock(max(0, h - lead))) → \(clock(player.time))" }
        return "\(clock(player.time)) / \(clock(song.length))"
    }

    private func tap() {
        let t = player.time
        if let h = holdFrom { finish(h, t) } else { holdFrom = t }
    }

    private func finish(_ h: Double, _ t: Double) {
        holdFrom = nil
        let start = max(0, h - lead)
        var end = t
        if end - start < 2 { end = start + 10 }
        end = min(end, start + maxRange)
        draft = (start.rounded(.down), end.rounded(.up))
        player.setLoop(draft!.0, draft!.1)
    }

    private func post(_ song: Song, _ kind: Kind) {
        guard let d = draft else { return }
        posting = true
        formError = nil
        Task {
            do {
                let r = try await API.mark(song.id, start: d.0, end: d.1, kind: kind, video: video ?? song.youtubeId)
                Stores.tokens.set("\(r.moment.id):\(r.editToken)", true)
                posted = r.moment
                draft = nil
                detail?.moments.insert(r.moment, at: 0)
                WidgetCenter.shared.reloadAllTimelines()
            } catch {
                formError = error.localizedDescription
            }
            posting = false
        }
    }

    private func load() async {
        do {
            detail = try await API.song(songId, known: known)
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct FlowKinds: View {
    var disabled: Bool
    var onPick: (Kind) -> Void

    var body: some View {
        let rows: [[Kind]] = [[.guitar, .bass, .drums], [.lyrics, .vocal, .intro], [.riff]]
        VStack(spacing: 8) {
            ForEach(rows.indices, id: \.self) { i in
                HStack(spacing: 8) {
                    ForEach(rows[i]) { k in
                        Button(k.label) { onPick(k) }
                            .buttonStyle(PillButtonStyle())
                            .disabled(disabled)
                            .opacity(disabled ? 0.45 : 1)
                    }
                }
            }
        }
    }
}
