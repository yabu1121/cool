import SwiftUI
import WidgetKit

struct SongView: View {
    let songId: String
    var clip: (Double, Double)? = nil
    var known: Song? = nil
    var video: String? = nil
    @State private var detail: SongDetail?
    @State private var picked: String?
    @State private var choosing = false
    @State private var broken = false
    /// 開いたあとに動画を選び直したか。選び直したら、渡された区間ではなく頭から流す
    @State private var repicked = false
    @State private var popular = false
    @State private var pasteURL = ""
    @State private var pasting = false
    @State private var pasteError: String?
    @State private var error: String?
    @StateObject private var player = PlayerController()

    @State private var holdFrom: Double?
    @State private var draft: (Double, Double)?
    @State private var posting = false
    @State private var posted: Moment?
    @State private var formError: String?
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var tokens = Stores.tokens

    private let lead = 1.0
    private let maxRange = 60.0

    var body: some View {
        ZStack {
            SkyBackground()
            if let detail {
                ScrollView {
                    VStack(spacing: 16) {
                        if let current = current(detail) {
                            if (detail.videos?.count ?? 0) > 1 {
                                HStack {
                                    Text(currentVideo(detail)?.title ?? detail.song.title)
                                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                                    Spacer()
                                    Button("動画を変える") { choosing = true }
                                        .buttonStyle(PillButtonStyle(fill: .white))
                                        .font(AppFont.jp(12))
                                }
                            }
                            videoBox(current)
                            cutter(detail.song, length: currentVideo(detail)?.seconds ?? detail.song.length, video: current)
                        } else {
                            picker(detail)
                        }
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
        .task {
            if picked == nil { picked = video }
            await load()
        }
        .onChange(of: player.failed) { _, failed in
            // 埋め込みが禁止されているなどで流せないときは、動画を選び直してもらう
            if failed { broken = true }
        }
        .onChange(of: player.time) { _, t in
            if let h = holdFrom, t - h >= maxRange - lead { finish(h, t) }
        }
    }

    private func current(_ detail: SongDetail) -> String? {
        if choosing || broken { return nil }
        if let picked { return picked }
        let videos = detail.videos ?? []
        if clip != nil || videos.count <= 1 { return detail.song.youtubeId ?? videos.first?.youtubeId }
        return nil
    }

    private func currentVideo(_ detail: SongDetail) -> Video? {
        guard let id = current(detail) else { return nil }
        return detail.videos?.first { $0.youtubeId == id }
    }

    private func pick(_ v: Video) {
        if detail?.videos?.contains(v) != true { detail?.videos = (detail?.videos ?? []) + [v] }
        picked = v.youtubeId
        repicked = true
        choosing = false
        broken = false
        player.failed = false
        draft = nil
        posted = nil
        holdFrom = nil
    }

    @ViewBuilder private func videoBox(_ vid: String) -> some View {
        Card(padding: 8) {
            VideoBox {
                YouTubePlayer(videoId: vid, start: repicked ? 0 : clip?.0 ?? 0, loop: repicked ? nil : clip, controller: player)
                    .id(vid)
            }
        }
    }

    @ViewBuilder private func picker(_ detail: SongDetail) -> some View {
        let videos = (detail.videos ?? []).sorted {
            popular ? ($0.views ?? -1) > ($1.views ?? -1) : ($0.order, -($0.views ?? -1)) < ($1.order, -($1.views ?? -1))
        }
        Card {
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text("切り抜く動画を選ぶ").font(AppFont.jp(16))
                    Spacer()
                    if videos.count > 1 {
                        HStack(spacing: 2) {
                            seg("本家順", !popular) { popular = false }
                            seg("人気順", popular) { popular = true }
                        }
                        .padding(3).background(Color.pale, in: Capsule())
                    }
                }
                ForEach(videos) { v in
                    Button { pick(v) } label: {
                        HStack(alignment: .top, spacing: 10) {
                            AsyncImage(url: v.thumbnail) { $0.resizable().scaledToFill() } placeholder: { Color.pale }
                                .frame(width: 112, height: 63).clipShape(RoundedRectangle(cornerRadius: 10))
                            VStack(alignment: .leading, spacing: 4) {
                                Text(v.title).font(AppFont.jp(13)).lineLimit(2).multilineTextAlignment(.leading)
                                Text([v.channel, v.seconds.map { clock($0) }].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ・ "))
                                    .font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                            }
                            Spacer(minLength: 0)
                        }
                        .foregroundStyle(Color.ink)
                    }
                    .buttonStyle(.plain)
                }
                if videos.isEmpty || pasting {
                    Text(videos.isEmpty ? "この曲の動画が見つかりませんでした。YouTube のリンクを貼ってください。" : "ほかの YouTube の動画のリンクを貼ってください。")
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    TextField("https://youtu.be/...", text: $pasteURL)
                        .textInputAutocapitalization(.never).keyboardType(.URL)
                        .font(AppFont.jp(14, bold: false))
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 14).stroke(Color.ring, lineWidth: 1.5))
                    if let pasteError { Text(pasteError).font(AppFont.jp(12)).foregroundStyle(.red) }
                    Button("この動画で切り抜く") { paste(detail.song.id) }
                        .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                        .disabled(pasteURL.isEmpty)
                } else {
                    Button("ほかの動画のリンクを貼る") { pasting = true }
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                }
            }
        }
    }

    private func seg(_ label: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label).font(AppFont.jp(12))
                .foregroundStyle(on ? .white : Color.ink)
                .padding(.horizontal, 12).padding(.vertical, 6)
                .background(on ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    private func paste(_ songId: String) {
        pasteError = nil
        Task {
            do {
                pick(try await API.addVideo(songId, url: pasteURL))
                pasteURL = ""
                pasting = false
            } catch {
                pasteError = error.localizedDescription
            }
        }
    }

    private var step: Int { posted != nil ? 4 : draft != nil ? 3 : holdFrom != nil ? 2 : 1 }

    @ViewBuilder private func cutter(_ song: Song, length: Double, video: String) -> some View {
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
                Dial(size: 220, length: length, start: clip?.0 ?? 0, end: clip?.1 ?? 0, art: song.artwork(600), playing: player.playing, now: player.time)
                    .onTapGesture { player.toggle() }
                HStack(spacing: 12) {
                    Button { player.toggle() } label: {
                        Image(systemName: player.playing ? "pause.fill" : "play.fill").foregroundStyle(.white)
                            .frame(width: 40, height: 40).background(Color.ink, in: Circle())
                    }
                    .accessibilityLabel(player.playing ? "一時停止" : "再生")
                    Text(timeLabel(length)).font(AppFont.num(26)).foregroundStyle(Color.ink)
                }
                Slider(value: Binding(get: { player.time }, set: { player.seek($0) }), in: 0...length)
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
                        nudge("終 +1秒") { draft = (d.0, min(length, d.0 + maxRange, d.1 + 1)) }
                    }
                    Text("種類を選ぶと投稿されます").font(AppFont.jp(15))
                    ConsentToggle()
                    let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
                    FlowKinds(disabled: posting || !agreed) { post(song, $0, video: video) }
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
                let current = current(detail)
                let all = visible(detail.moments) { $0.authorKey }
                let list = current.map { c in all.filter { ($0.youtubeId ?? detail.song.youtubeId) == c } } ?? all
                Text("\(current != nil && (detail.videos?.count ?? 0) > 1 ? "この動画の切り抜き" : "この曲の切り抜き") \(list.count)").font(AppFont.jp(15))
                if list.isEmpty {
                    Text("まだ切り抜かれていません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                }
                ForEach(list) { m in
                    let mine = Stores.token(m.id) != nil || (detail.ownIds ?? []).contains(m.id)
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top) {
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
                            MomentMenu(moment: m, song: detail.song, mine: mine, onDelete: mine ? { try await remove(m) } : nil)
                        }
                        if !m.body.isEmpty { Text(m.body).font(AppFont.jp(14)) }
                        ReactionBar(momentId: m.id, counts: m.reactions, disabled: mine)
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

    private func timeLabel(_ length: Double) -> String {
        if let d = draft { return "\(clock(d.0)) – \(clock(d.1))" }
        if let h = holdFrom { return "\(clock(max(0, h - lead))) → \(clock(player.time))" }
        return "\(clock(player.time)) / \(clock(length))"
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

    private func post(_ song: Song, _ kind: Kind, video: String) {
        guard let d = draft else { return }
        posting = true
        formError = nil
        Task {
            do {
                let r = try await API.mark(song.id, start: d.0, end: d.1, kind: kind, youtubeId: video)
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

    private func remove(_ m: Moment) async throws {
        try await API.remove(m.id, token: Stores.token(m.id))
        Stores.forgetToken(m.id)
        if posted?.id == m.id { posted = nil }
        detail?.moments.removeAll { $0.id == m.id }
        WidgetCenter.shared.reloadAllTimelines()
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
