import SwiftUI
import WidgetKit

struct SongView: View {
    let songId: String
    var clip: (Double, Double)? = nil
    var known: Song? = nil
    var video: String? = nil
    /// 区間なしで、ここから流す（リンクに時間が付いていたとき）
    var startAt: Double? = nil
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
    @State private var typed = ""
    @State private var note = ""
    @State private var kindFilter: Kind?
    /// くり返している区間（リンクやランキングから開いたとき・区間を決めたとき）
    @State private var loop: (Double, Double)?
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.navigate) private var navigate
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var tokens = Stores.tokens

    private let lead = 1.0
    private let maxRange = 60.0
    /// 終わりを直したら、終わりの何秒前から流して確かめるか
    private let endPreview = 3.0

    var body: some View {
        ZStack {
            SkyBackground()
            // 曲名・ジャケット・動画は手元にあれば先に出し、ほかの切り抜きや動画の一覧はあとから埋める
            if detail != nil || known != nil || early != nil {
                ScrollView {
                    VStack(spacing: 16) {
                        if let vid = detail.map(current) ?? early {
                            if let detail, (detail.videos?.count ?? 0) > 1 {
                                HStack {
                                    Text(currentVideo(detail)?.title ?? detail.song.title)
                                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                                    Spacer()
                                    Button("動画を変える") { choosing = true }
                                        .buttonStyle(PillButtonStyle(fill: .white))
                                        .font(AppFont.jp(12))
                                }
                            }
                            videoBox(vid)
                            if let l = loop, draft == nil, posted == nil {
                                Card(padding: 14) {
                                    HStack {
                                        Text("\(clock(l.0))–\(clock(l.1)) をくり返し中").font(AppFont.num(15))
                                        Spacer()
                                        Button("続きも聴く") { setLoop(nil) }
                                            .buttonStyle(PillButtonStyle())
                                            .font(AppFont.jp(13))
                                    }
                                }
                            }
                            if let detail {
                                cutter(detail.song, length: currentVideo(detail)?.seconds ?? detail.song.length, video: vid, others: others(detail, video: vid))
                            } else {
                                waitingDial
                            }
                        } else if let detail {
                            picker(detail)
                        } else {
                            Card(padding: 8) {
                                VideoBox {
                                    AsyncImage(url: known?.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                                        .overlay(Color.black.opacity(0.35))
                                        .clipped()
                                }
                            }
                            waitingDial
                        }
                        if let detail {
                            info(detail)
                        } else if let known {
                            Card { SongRow(song: known) }
                        }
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
            if loop == nil, !repicked { loop = clip }
            // 共有された区間（リンクやランキング）から開いたかも残す
            Track.send(.song_open, songId: songId, detail: clip != nil || startAt != nil ? "link" : "")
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

    /// 曲の中身を読む前に流し始められる動画（開くときに動画を渡されたか、区間つきで開いて曲の動画がわかっているとき）
    private var early: String? {
        if choosing || broken { return nil }
        if let picked { return picked }
        return clip != nil ? known?.youtubeId : nil
    }

    /// 読み込み中のレコード。ジャケットと区間は手元の分で先に出す
    private var waitingDial: some View {
        Card {
            VStack(spacing: 16) {
                Dial(
                    size: 230, length: known?.length ?? 300, start: loop?.0 ?? -1, end: loop?.1 ?? -1, art: known?.artwork(600),
                    playing: player.playing, now: player.time
                )
                if let error {
                    Text(error).font(AppFont.jp(13)).foregroundStyle(.red)
                } else {
                    ProgressView()
                }
            }
            .frame(maxWidth: .infinity)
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
        loop = nil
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
                YouTubePlayer(videoId: vid, start: repicked ? 0 : clip?.0 ?? startAt ?? 0, loop: repicked ? nil : clip, controller: player)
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

    private var hint: String {
        switch step {
        case 1: player.playing ? "いいところが来たら「ここから」を押す" : "レコードかバーを押すと、その位置から流れます"
        case 2: "終わったら「ここまで」を押す"
        case 3: "バーの端をなぞるか ± で合わせて、種類を選ぶ"
        default: "共有するか、フィードで見る"
        }
    }

    // 「ここから」を押したあとは、始まりより前と、始まりから60秒（最長）より先へは動かせない
    private var markFloor: Double? { holdFrom.map { max(0, $0 - lead) } }
    private func markCeil(_ length: Double) -> Double? { markFloor.map { min(length, $0 + maxRange) } }
    /// 「ここから」から今までの区間。レコードに黄色で出す
    private var marking: (Double, Double)? {
        guard let h = holdFrom, let f = markFloor else { return nil }
        return (f, max(h, player.time))
    }

    /// この動画のほかの切り抜きの区間。区間を作っている間は出さない（自分の区間が見づらくなるため）
    private func others(_ detail: SongDetail, video: String) -> [(Double, Double)] {
        guard step == 1 else { return [] }
        return visible(detail.moments) { $0.authorKey }
            .filter { ($0.youtubeId ?? detail.song.youtubeId) == video }
            .map { ($0.seconds, $0.endSeconds) }
    }

    private func setDraft(_ r: (Double, Double)) {
        draft = r
        loop = r
        player.setRange(r.0, r.1)
    }

    @ViewBuilder private func cutter(_ song: Song, length: Double, video: String, others: [(Double, Double)]) -> some View {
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
                let clip = draft ?? posted.map { ($0.seconds, $0.endSeconds) } ?? loop
                let shown = clip ?? marking
                let ceil = markCeil(length)
                Dial(
                    size: 230, length: length, start: shown?.0 ?? -1, end: shown?.1 ?? -1, art: song.artwork(600),
                    playing: player.playing, now: player.time, others: others, editable: draft != nil,
                    seekable: markFloor.flatMap { f in ceil.map { c in (f + 1)...max(f + 1, c - 1) } },
                    onSeek: { seek($0, length: length) },
                    onRange: { setDraft($0) },
                    onTapCenter: { player.toggle() }
                )
                Text(hint).font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).multilineTextAlignment(.center)
                HStack(spacing: 12) {
                    Button { player.toggle() } label: {
                        Image(systemName: player.playing ? "pause.fill" : "play.fill").foregroundStyle(.white)
                            .frame(width: 40, height: 40).background(Color.ink, in: Circle())
                    }
                    .accessibilityLabel(player.playing ? "一時停止" : "再生")
                    VStack(alignment: .leading, spacing: 0) {
                        Text(timeLabel(length, clip: clip)).font(AppFont.num(26)).foregroundStyle(Color.ink)
                        if let clip {
                            Text("\(Int(clip.1 - clip.0))秒").font(AppFont.num(12, bold: false)).foregroundStyle(Color.sub)
                        }
                    }
                }
                Scrubber(
                    duration: length, now: player.time, marks: others, range: marking ?? clip, editable: draft != nil,
                    floor: markFloor, ceil: ceil,
                    onSeek: { seek($0, length: length) },
                    onRange: { setDraft($0) },
                    onCommit: { part, r in
                        // 直した側がすぐ聴けるように流す（終わりなら終わりの少し前から、それ以外は始まりから）
                        player.playFrom(part == .end ? max(r.0, r.1 - endPreview) : r.0)
                    }
                )

                if step <= 2 { tapControls(length) }
                if let d = draft, posted == nil { adjust(d, song: song, length: length, video: video) }
                if let m = posted { postedView(m, song: song) }
                if let formError { Text(formError).font(AppFont.jp(13)).foregroundStyle(.red) }
            }
            .frame(maxWidth: .infinity)
        }
    }

    @ViewBuilder private func tapControls(_ length: Double) -> some View {
        Button {
            if !player.playing && holdFrom == nil { player.toggle() } else { tap() }
        } label: {
            Text(step == 2 ? "ここまで" : player.playing ? "ここから" : "再生して始める").frame(maxWidth: .infinity)
        }
        .buttonStyle(PillButtonStyle(fill: step == 2 ? .sun : .ink, text: step == 2 ? .ink : .white))
        if holdFrom != nil {
            Button("始まりからやり直す") { cancelMark() }
                .font(AppFont.jp(13)).foregroundStyle(Color.sub)
        }
        HStack(spacing: 8) {
            Text("時間で選ぶ").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            TextField("2:14", text: $typed)
                .keyboardType(.numbersAndPunctuation)
                .submitLabel(.done)
                .onSubmit { markTyped(length) }
                .font(AppFont.num(16))
                .padding(.horizontal, 12).padding(.vertical, 8)
                .frame(width: 92)
                .background(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Color.ring, lineWidth: 1.5))
                .accessibilityLabel("時間")
            Button("決める") { markTyped(length) }
                .buttonStyle(PillButtonStyle())
                .font(AppFont.jp(13))
                .disabled(typed.trimmingCharacters(in: .whitespaces).isEmpty)
        }
    }

    @ViewBuilder private func adjust(_ d: (Double, Double), song: Song, length: Double, video: String) -> some View {
        let len = d.1 - d.0
        VStack(spacing: 14) {
            HStack(spacing: 10) {
                // それ以上動かせない向きのボタンは押せなくする
                NudgeGroup(name: "始まり", value: d.0, canDown: d.0 > 0 && len < maxRange, canUp: len > 1) { nudge(start: true, $0, length) }
                NudgeGroup(name: "終わり", value: d.1, canDown: len > 1, canUp: d.1 < length && len < maxRange) { nudge(start: false, $0, length) }
            }
            Text("種類を選ぶと投稿されます").font(AppFont.jp(15))
            ConsentToggle()
            let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
            FlowKinds(disabled: posting || !agreed) { post(song, $0, video: video) }
            Button("やめる") { cancelMark() }
                .font(AppFont.jp(13)).foregroundStyle(Color.sub)
        }
    }

    @ViewBuilder private func postedView(_ m: Moment, song: Song) -> some View {
        VStack(spacing: 14) {
            HStack(spacing: 12) {
                Image(systemName: "checkmark").font(.system(size: 16, weight: .heavy)).foregroundStyle(Color.ink)
                    .frame(width: 36, height: 36).background(Color.sun, in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("投稿しました").font(AppFont.jp(17))
                    Text("\(m.kind.label)・\(clock(m.seconds))–\(clock(m.endSeconds)) がフィードに出ます")
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                }
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
            if m.body.isEmpty {
                HStack(spacing: 8) {
                    TextField("一言（なくてもいい）", text: $note)
                        .font(AppFont.jp(15, bold: false))
                        .padding(.horizontal, 14).padding(.vertical, 10)
                        .background(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Color.ring, lineWidth: 1.5))
                        .onChange(of: note) { _, v in if v.count > 200 { note = String(v.prefix(200)) } }
                    Button("足す") { saveNote(m) }
                        .buttonStyle(PillButtonStyle())
                        .font(AppFont.jp(13))
                        .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            } else {
                Text(m.body).font(AppFont.jp(15)).frame(maxWidth: .infinity, alignment: .leading)
            }
            HStack(spacing: 8) {
                ShareLink(item: API.base.appending(path: "c/\(m.id)"), message: Text(shareText(title: song.title, artist: song.artistName, start: m.seconds, end: m.endSeconds, kind: m.kind))) {
                    Label("共有する", systemImage: "square.and.arrow.up").lineLimit(1).frame(maxWidth: .infinity)
                }
                .simultaneousGesture(TapGesture().onEnded { Track.send(.share, momentId: m.id, detail: "native") })
                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                Button { navigate(.feed) } label: {
                    Label("フィードで見る", systemImage: "dot.radiowaves.left.and.right").lineLimit(1).minimumScaleFactor(0.85).frame(maxWidth: .infinity)
                }
                .buttonStyle(PillButtonStyle())
            }
            Button("取り消して直す") { undoPost(m) }
                .font(AppFont.jp(13)).foregroundStyle(Color.sub)
            if auth.user == nil {
                HStack(spacing: 8) {
                    Text("ログインすると、別の端末でも自分の切り抜きが見られます")
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    Spacer(minLength: 0)
                    Button("ログインする") { navigate(.account) }
                        .buttonStyle(PillButtonStyle(fill: .white))
                        .font(AppFont.jp(12))
                }
                .padding(.horizontal, 14).padding(.vertical, 10)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
            HStack {
                Button("この曲でもう1つ切り抜く") { posted = nil; draft = nil; setLoop(nil) }
                Spacer()
                Button("ほかの曲を切り抜く") { navigate(.post) }
            }
            .font(AppFont.jp(13)).foregroundStyle(Color.skyInk)
        }
    }

    @ViewBuilder private func info(_ detail: SongDetail) -> some View {
        Card {
            VStack(alignment: .leading, spacing: 12) {
                SongRow(song: detail.song)
                let current = current(detail)
                let all = visible(detail.moments) { $0.authorKey }.sorted { $0.seconds < $1.seconds }
                let forVideo = current.map { c in all.filter { ($0.youtubeId ?? detail.song.youtubeId) == c } } ?? all
                let list = kindFilter.map { k in forVideo.filter { $0.kind == k } } ?? forVideo
                HStack {
                    Text("\(current != nil && (detail.videos?.count ?? 0) > 1 ? "この動画の切り抜き" : "この曲の切り抜き") \(forVideo.count)").font(AppFont.jp(15))
                    Spacer()
                    Menu {
                        Button("すべて") { kindFilter = nil }
                        ForEach(Kind.allCases) { k in Button(k.label) { kindFilter = k } }
                    } label: {
                        HStack(spacing: 4) {
                            Text(kindFilter?.label ?? "すべて").font(AppFont.jp(12))
                            Image(systemName: "chevron.down").font(.system(size: 9, weight: .bold))
                        }
                        .foregroundStyle(Color.ink)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Color.pale, in: Capsule())
                    }
                    .accessibilityLabel("種類で絞る")
                }
                if list.isEmpty {
                    Text("まだ切り抜かれていません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                }
                ForEach(list) { m in
                    let mine = Stores.token(m.id) != nil || (detail.ownIds ?? []).contains(m.id)
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(alignment: .top) {
                            Button {
                                setLoop((m.seconds, m.endSeconds))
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
                        HStack(spacing: 10) {
                            Text(timeAgo(m.createdAt))
                            if mine { Text("自分の切り抜き") }
                        }
                        .font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
                        ReactionBar(momentId: m.id, counts: m.reactions, disabled: mine)
                    }
                    .padding(.vertical, 6)
                }
            }
        }
    }

    private func clampRange(_ start: Double, _ end: Double, _ length: Double) -> (Double, Double) {
        let s = max(0, min(start.rounded(.down), length - 1))
        let e = max(s + 1, min(end.rounded(.up), length, s + maxRange))
        return (s, e)
    }

    /// くり返す区間を変える。nil なら続きも流す
    private func setLoop(_ r: (Double, Double)?) {
        loop = r
        if let r { player.setLoop(r.0, r.1) } else { player.setLoop(nil, nil) }
    }

    private func seek(_ t: Double, length: Double) {
        var to = t
        if let f = markFloor, let c = markCeil(length) { to = min(c - 1, max(t, f + 1)) }
        player.playFrom(to)
    }

    private func pickRange(_ r: (Double, Double)) {
        Track.send(.clip_mark, songId: detail?.song.id ?? songId)
        draft = r
        posted = nil
        formError = nil
        setLoop(r)
    }

    private func nudge(start: Bool, _ delta: Double, _ length: Double) {
        guard let d = draft else { return }
        let next = start ? clampRange(min(d.0 + delta, d.1 - 1), d.1, length) : clampRange(d.0, max(d.1 + delta, d.0 + 1), length)
        draft = next
        loop = next
        player.setRange(next.0, next.1)
        // 直した側がすぐ聴けるように流す（始まりなら頭から、終わりなら終わりの少し前から）
        player.playFrom(start ? next.0 : max(next.0, next.1 - endPreview))
    }

    private func timeLabel(_ length: Double, clip: (Double, Double)?) -> String {
        if let c = clip { return "\(clock(c.0)) – \(clock(c.1))" }
        if let h = holdFrom { return "\(clock(max(0, h - lead))) → \(clock(player.time))" }
        return "\(clock(player.time)) / \(clock(length))"
    }

    private func tap() {
        let t = player.time
        if let h = holdFrom {
            finish(h, t)
        } else {
            loop = nil
            player.setRange(nil, nil)
            holdFrom = t
        }
    }

    private func cancelMark() {
        holdFrom = nil
        draft = nil
        setLoop(nil)
    }

    private func finish(_ h: Double, _ t: Double) {
        holdFrom = nil
        let start = h - lead
        let end = t - h < 2 ? start + 10 : t
        pickRange(clampRange(start, end, length))
    }

    private var length: Double {
        guard let detail else { return 300 }
        return currentVideo(detail)?.seconds ?? detail.song.length
    }

    private func markTyped(_ length: Double) {
        guard let at = parseClock(typed), at < length else {
            formError = "2:14 のように打ってください"
            return
        }
        typed = ""
        pickRange(clampRange(at, at + 10, length))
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
                Track.send(.clip_post, momentId: r.moment.id, songId: song.id, detail: kind.rawValue)
                draft = nil
                note = ""
                detail?.moments.insert(r.moment, at: 0)
                WidgetCenter.shared.reloadAllTimelines()
            } catch {
                formError = error.localizedDescription
            }
            posting = false
        }
    }

    private func saveNote(_ m: Moment) {
        guard let token = Stores.token(m.id) else { return }
        Task {
            do {
                let saved = try await API.edit(m.id, token: token, body: note)
                posted?.body = saved.body
                if let i = detail?.moments.firstIndex(where: { $0.id == m.id }) { detail?.moments[i].body = saved.body }
                note = ""
            } catch {
                formError = error.localizedDescription
            }
        }
    }

    /// 種類を押し間違えたとき：投稿を消して、同じ区間の直しに戻る
    private func undoPost(_ m: Moment) {
        Task {
            do {
                try await remove(m)
                draft = (m.seconds, m.endSeconds)
                setLoop((m.seconds, m.endSeconds))
            } catch {
                formError = error.localizedDescription
            }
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

    // 種類は「楽器」と「歌と曲」の2行に分けて、行ごとに同じ幅で並べる
    private let rows: [(String, [Kind], Int)] = [("楽器", [.guitar, .bass, .drums, .riff], 2), ("歌と曲", [.vocal, .lyrics, .intro], 3)]

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(rows, id: \.0) { label, kinds, cols in
                VStack(alignment: .leading, spacing: 6) {
                    Text(label).font(AppFont.jp(11)).foregroundStyle(Color.sub)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: cols), spacing: 8) {
                        ForEach(kinds) { k in
                            Button { onPick(k) } label: {
                                Text(k.label).font(AppFont.jp(13)).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity)
                            }
                            .buttonStyle(PillButtonStyle())
                            .disabled(disabled)
                            .opacity(disabled ? 0.45 : 1)
                        }
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityLabel(label)
                }
            }
        }
    }
}

struct NudgeGroup: View {
    let name: String
    let value: Double
    let canDown: Bool
    let canUp: Bool
    let onStep: (Double) -> Void

    var body: some View {
        VStack(spacing: 6) {
            Text(name).font(AppFont.jp(11)).foregroundStyle(Color.sub)
            HStack(spacing: 6) {
                step("minus", -1, canDown)
                Text(clock(value)).font(AppFont.num(17)).foregroundStyle(Color.ink).frame(minWidth: 44)
                step("plus", 1, canUp)
            }
        }
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity)
        .background(Color.pale, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(name)
    }

    private func step(_ icon: String, _ delta: Double, _ enabled: Bool) -> some View {
        Button { onStep(delta) } label: {
            Image(systemName: icon).font(.system(size: 13, weight: .bold)).foregroundStyle(Color.ink)
                .frame(width: 32, height: 32).background(.white, in: Circle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
        .accessibilityLabel("\(name) \(delta < 0 ? "−" : "+")1秒")
    }
}
