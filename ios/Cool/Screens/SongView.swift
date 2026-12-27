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
    /// 動画を変えるシート
    @State private var videoSheet = false
    /// 開いたときの選ぶ画面から、全部の一覧へ進んだか
    @State private var showAll = false
    @State private var broken = false
    /// 開いたあとに動画を選び直したか。選び直したら、渡された区間ではなく頭から流す
    @State private var repicked = false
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
    /// ほかのタブや画面へ移ったとき流れていたか。戻ったら流し直す
    @State private var resumeOnReturn = false
    /// 動画を選び直したあとに、頭から流す区間（別の動画の切り抜きを一覧で押したとき）
    @State private var repickedClip: (Double, Double)?
    /// 「取り消して直す」を送っている間
    @State private var undoing = false
    @State private var typed = ""
    @State private var note = ""
    @State private var clipsSheet = false
    /// くり返している区間（リンクやランキングから開いたとき・区間を決めたとき）
    @State private var loop: (Double, Double)?
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.navigate) private var navigate
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var tokens = Stores.tokens
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.tabActive) private var tabActive
    /// 下のメニューを隠す（曲のページは下のパネルが画面の下まで来るため）
    @State private var chromeKey = UUID()

    private let lead = 1.0
    private let maxRange = 60.0
    /// 終わりを直したら、終わりの何秒前から流して確かめるか
    private let endPreview = 3.0

    // 一画面に収める：上に戻る・曲名・切り抜き・…、真ん中に動画と円盤、下のパネルに段と時間のバーと操作
    var body: some View {
        VStack(spacing: 8) {
            header
            if let detail, current(detail) == nil {
                // 開いたとき：どの動画で切り抜くかを選んでもらう
                ScrollView { picker(detail).padding(.horizontal, 14).padding(.bottom, 20) }
                    .scrollBounceBehavior(.basedOnSize)
            } else if detail == nil && known == nil && early == nil {
                Spacer()
                if let error { LoadFailed(message: error) { await load() } } else { ProgressView() }
                Spacer()
            } else {
                // 動画と円盤をひとかたまりにして、上のボタンと下のパネルのあいだの縦の真ん中へ
                Spacer(minLength: 0)
                VStack(spacing: 14) {
                    videoArea
                    // 投稿したあとは、送るボタンに場所をゆずる
                    if posted == nil { stage }
                }
                Spacer(minLength: 0)
                panel
            }
        }
        .background(SkyBackground())
        .ignoresSafeArea(edges: .bottom)
        .foregroundStyle(Color.ink)
        .toolbar(.hidden, for: .navigationBar)
        // バーを隠しても、左端からのスワイプで戻れるように
        .background(SwipeBackEnabler().frame(width: 0, height: 0))
        .sheet(isPresented: $videoSheet) {
            if let detail {
                VideoSheet(videos: detail.videos ?? [], current: current(detail), onPick: pick, onPaste: {
                    // シートが閉じてから聞く（閉じる途中に出すと出ないため）
                    videoSheet = false
                    DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { pasting = true }
                })
                    .presentationDetents([.medium, .large])
                    .presentationBackground(Color.paper)
            }
        }
        .navigationDestination(isPresented: $showAll) {
            AllVideosList(videos: detail?.videos ?? [], current: nil, onPick: pick, onPaste: {
                // 戻り終えてから聞く（戻る途中に出すと出ないため）
                showAll = false
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { pasting = true }
            })
        }
        .alert("ほかの動画のリンクを貼る", isPresented: $pasting) {
            TextField("https://youtu.be/...", text: $pasteURL)
                .textInputAutocapitalization(.never).keyboardType(.URL)
            Button("この動画で切り抜く") { paste(detail?.song.id ?? songId) }
            Button("やめる", role: .cancel) { pasteURL = "" }
        } message: {
            Text("YouTube の動画のリンクを貼ってください。")
        }
        .sheet(isPresented: $clipsSheet) {
            if let detail {
                SongClipsSheet(detail: detail, video: current(detail), onPlay: { m in
                    clipsSheet = false
                    play(m, detail)
                }, onDelete: { m in try await remove(m) })
                .presentationDetents([.medium, .large])
                .presentationBackground(Color.paper)
            }
        }
        .task {
            if picked == nil { picked = video }
            if loop == nil, !repicked { loop = clip }
            // 共有された区間（リンクやランキング）から開いたかも残す
            Track.send(.song_open, songId: songId, detail: clip != nil || startAt != nil ? "link" : "")
            await load()
        }
        .onAppear {
            NavChrome.shared.hide(chromeKey, tabActive)
            resume()
        }
        .onDisappear {
            NavChrome.shared.hide(chromeKey, false)
            // 上に別の画面を出したとき（フィードで見る・ログインなど）は止める
            pause()
        }
        .onChange(of: tabActive) { _, on in
            NavChrome.shared.hide(chromeKey, on)
            // ほかのタブへ移ったら止め、戻ったら流し直す（見えないタブで鳴り続けないように）
            if on { resume() } else { pause() }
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
        if broken { return nil }
        if let picked { return picked }
        return clip != nil ? known?.youtubeId : nil
    }

    private var song: Song? { detail?.song ?? known }

    // MARK: 上

    private var header: some View {
        HStack(spacing: 10) {
            circleButton("chevron.left", "戻る") { dismiss() }
            VStack(alignment: .leading, spacing: 0) {
                Text(song?.title ?? "").font(AppFont.jp(16)).lineLimit(1)
                Text(song?.artistName ?? "").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer(minLength: 4)
            if let detail {
                Button { clipsSheet = true } label: {
                    HStack(spacing: 5) {
                        Image(systemName: "list.bullet").font(.system(size: 12, weight: .bold))
                        Text("切り抜き").font(AppFont.jp(12))
                        Text("\(clips(detail).count)").font(AppFont.num(13))
                    }
                    .padding(.horizontal, 12).frame(height: 36)
                    .background(.white.opacity(0.9), in: Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("この曲の切り抜き \(clips(detail).count)件")
            }
            Menu {
                if (detail?.videos?.count ?? 0) > 0 {
                    Button { videoSheet = true } label: { Label("動画を変える", systemImage: "play.rectangle") }
                }
                if let url = song?.storeUrl.flatMap(URL.init(string:)) {
                    Button { openURL(url) } label: { Label("Apple Music で聴く", systemImage: "music.note") }
                }
                ShareLink(item: API.base.appending(path: "songs/\(songId)")) { Label("曲を送る", systemImage: "square.and.arrow.up") }
            } label: {
                Image(systemName: "ellipsis").font(.system(size: 15, weight: .bold))
                    .frame(width: 36, height: 36).background(.white.opacity(0.9), in: Circle())
            }
            .accessibilityLabel("その他")
        }
        .padding(.horizontal, 14)
        .padding(.top, 4)
    }

    private func circleButton(_ icon: String, _ label: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: icon).font(.system(size: 15, weight: .bold))
                .frame(width: 36, height: 36).background(.white.opacity(0.9), in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    /// この曲（動画が決まっていればこの動画）の切り抜き
    private func clips(_ detail: SongDetail) -> [Moment] {
        let all = visible(detail.moments) { blockKey($0.authorKey, $0.id) }
        guard let c = current(detail), (detail.videos?.count ?? 0) > 1 else { return all }
        return all.filter { ($0.youtubeId ?? detail.song.youtubeId) == c }
    }

    // MARK: 真ん中

    /// 動画は高さ 204 で固定（YouTube の埋め込みの最小 200 を割らない）
    @ViewBuilder private var videoArea: some View {
        Group {
            if let vid = detail.map(current) ?? early {
                YouTubePlayer(videoId: vid, start: repicked ? repickedClip?.0 ?? 0 : clip?.0 ?? startAt ?? 0, loop: repicked ? repickedClip : clip, controller: player)
                    .id(vid)
            } else {
                AsyncImage(url: known?.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                    .overlay(Color.black.opacity(0.35))
            }
        }
        .frame(height: 204)
        .frame(maxWidth: .infinity)
        .background(Color.ink)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .padding(.horizontal, 14)
    }

    /// 区間（決めた・投稿した・くり返している）
    private var shownClip: (Double, Double)? { draft ?? posted.map { ($0.seconds, $0.endSeconds) } ?? loop }

    /// 円盤を左、右に時刻・秒数・再生を縦に積む
    private var stage: some View {
        let shown = shownClip ?? marking
        let ceil = markCeil(length)
        return HStack(spacing: 22) {
            // 位置の印は毎フレーム補間して進める
            SmoothTime(clock: player.clock) { now in
                Dial(
                    size: step == 3 ? 128 : 148, length: length, start: shown?.0 ?? -1, end: shown?.1 ?? -1, art: song?.artwork(600),
                    playing: player.playing, now: now, others: detail.map { others($0, video: current($0) ?? "") } ?? [],
                    editable: draft != nil,
                    seekable: markFloor.flatMap { f in ceil.map { c in (f + 1)...max(f + 1, c - 1) } },
                    onSeek: step <= 2 ? { seek($0, length: length) } : nil,
                    onRange: { setDraft($0) },
                    onTapCenter: { player.toggle() }
                )
            }
            VStack(alignment: .leading, spacing: 0) {
                timeText(shown)
                HStack(spacing: 10) {
                    if step != 4 { skipButton("gobackward.5", "5秒戻る", -5) }
                    Button { player.toggle() } label: {
                        Image(systemName: player.playing ? "pause.fill" : "play.fill").font(.system(size: 16, weight: .bold)).foregroundStyle(.white)
                            .frame(width: 48, height: 48).background(Color.ink, in: Circle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(player.playing ? "一時停止" : "再生")
                    if step != 4 { skipButton("goforward.5", "5秒進む", 5) }
                }
                .padding(.top, 12)
            }
            .frame(width: 152, alignment: .leading)
        }
    }

    private func skipButton(_ symbol: String, _ label: String, _ delta: Double) -> some View {
        Button { seek(player.time + delta, length: length) } label: {
            Image(systemName: symbol).font(.system(size: 17, weight: .semibold))
                .frame(width: 40, height: 40)
                .background(.white.opacity(0.8), in: Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(label)
    }

    /// 時刻（大きく）と、その下に秒数（または曲の長さ）
    @ViewBuilder private func timeText(_ r: (Double, Double)?) -> some View {
        if let r {
            Text("\(clock(r.0)) – \(clock(r.1))").font(AppFont.num(24)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
            Text("\(Int(r.1 - r.0))秒").font(AppFont.num(14, bold: false)).foregroundStyle(Color.sub).padding(.top, 2)
        } else {
            Text(clock(player.time)).font(AppFont.num(34)).monospacedDigit()
            Text("/ \(clock(length))").font(AppFont.num(14, bold: false)).foregroundStyle(Color.sub).padding(.top, 2)
        }
    }

    // MARK: 下のパネル（段と時間のバーはいつも出す）

    private var panel: some View {
        VStack(spacing: 10) {
            Capsule().fill(Color.ring).frame(width: 36, height: 5)
            if detail != nil {
                switch step {
                case 2: markingPanel
                case 3: if let d = draft { draftingPanel(d) }
                case 4:
                    if let m = posted {
                        // 画面の低い iPhone では、パネルの中だけをなぞって送れるように
                        ViewThatFits(in: .vertical) {
                            postedPanel(m)
                            ScrollView { postedPanel(m) }.scrollIndicators(.hidden)
                        }
                    }
                default: listeningPanel
                }
                if let formError { Text(formError).font(AppFont.jp(12)).foregroundStyle(.red) }
            } else if let error {
                LoadFailed(message: error) { await load() }.padding(.vertical, 12)
            } else {
                ProgressView().padding(.vertical, 40)
            }
        }
        .padding(.horizontal, 18).padding(.top, 6).padding(.bottom, 28)
        .frame(maxWidth: .infinity)
        .background(.white.shadow(.drop(color: .black.opacity(0.08), radius: 16, y: -4)), in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous))
    }

    private func steps(_ n: Int) -> some View {
        HStack(spacing: 6) {
            ForEach(Array(["ここから", "ここまで", "種類"].enumerated()), id: \.offset) { i, label in
                let k = i + 1
                Text("\(k) \(label)").font(AppFont.jp(11))
                    .foregroundStyle(n == k ? Color.ink : n > k ? .white : Color.sub)
                    .padding(.horizontal, 9).padding(.vertical, 4)
                    .background(n == k ? Color.sun : n > k ? Color.ink : Color.pale, in: Capsule())
            }
            Spacer(minLength: 0)
            // 区間をくり返しているとき（リンクやランキングから開いた・切り抜きを選んだ）
            if n == 1, loop != nil {
                Button("続きも聴く") { setLoop(nil) }.font(AppFont.jp(12)).foregroundStyle(Color.skyInk)
            }
        }
        .accessibilityElement(children: .contain)
    }

    // 位置は 0.25 秒ごとに届くので、そのあいだは毎フレーム補間してつまみを動かす
    private func scrubber(editable: Bool = false) -> some View {
        SmoothTime(clock: player.clock) { now in scrubberBar(now, editable: editable) }
    }

    private func scrubberBar(_ now: Double, editable: Bool) -> some View {
        Scrubber(
            duration: length, now: now, marks: detail.map { others($0, video: current($0) ?? "") } ?? [],
            range: marking ?? shownClip, editable: editable,
            floor: markFloor, ceil: markCeil(length),
            onSeek: { seek($0, length: length) },
            onRange: { setDraft($0) },
            onCommit: { part, r in
                // 直した側がすぐ聴けるように流す（終わりなら終わりの少し前から、それ以外は始まりから）
                player.playFrom(part == .end ? max(r.0, r.1 - endPreview) : r.0)
            }
        )
    }

    private var listeningPanel: some View {
        VStack(spacing: 10) {
            steps(1)
            scrubber()
            Button {
                if !player.playing { player.toggle() } else { tap() }
            } label: {
                Label(player.playing ? "ここから" : "再生して始める", systemImage: player.playing ? "scissors" : "play.fill")
                    .font(AppFont.jp(17)).frame(maxWidth: .infinity, minHeight: 52)
            }
            .buttonStyle(BigButton(fill: .ink, text: .white))
            HStack(spacing: 6) {
                Image(systemName: "clock").font(.system(size: 13, weight: .semibold)).foregroundStyle(Color.sub)
                TextField("時間で選ぶ（2:14）", text: $typed)
                    .font(AppFont.num(15)).keyboardType(.numbersAndPunctuation)
                    .submitLabel(.done).onSubmit { markTyped(length) }
                    .accessibilityLabel("時間で選ぶ")
                if !typed.trimmingCharacters(in: .whitespaces).isEmpty {
                    Button("決める") { markTyped(length) }.font(AppFont.jp(13)).foregroundStyle(Color.skyInk)
                }
            }
            .padding(.horizontal, 16).frame(height: 40)
            .background(Color.pale, in: Capsule())
        }
    }

    private var markingPanel: some View {
        VStack(spacing: 10) {
            steps(2)
            scrubber()
            Button { tap() } label: {
                Label("ここまで", systemImage: "scissors").font(AppFont.jp(17)).frame(maxWidth: .infinity, minHeight: 52)
            }
            .buttonStyle(BigButton(fill: .sun, text: .ink))
            Button("始まりからやり直す") { cancelMark() }.font(AppFont.jp(13)).foregroundStyle(Color.sub).frame(height: 40)
        }
    }

    private func draftingPanel(_ d: (Double, Double)) -> some View {
        let len = d.1 - d.0
        let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
        return VStack(spacing: 10) {
            steps(3)
            scrubber(editable: true)
            HStack(spacing: 8) {
                // それ以上動かせない向きのボタンは押せなくする
                NudgePill(name: "始まり", value: d.0, canDown: d.0 > 0 && len < maxRange, canUp: len > 1) { nudge(start: true, $0, length) }
                NudgePill(name: "終わり", value: d.1, canDown: len > 1, canUp: d.1 < length && len < maxRange) { nudge(start: false, $0, length) }
            }
            VStack(alignment: .leading, spacing: 6) {
                kindGrid([.guitar, .bass, .drums, .riff], cols: 4, disabled: posting || !agreed)
                kindGrid([.vocal, .lyrics, .intro], cols: 3, disabled: posting || !agreed)
            }
            // 規約に同意するまでは種類を押せない。同意したあとは出さない
            if !agreed { ConsentToggle().frame(maxWidth: .infinity, alignment: .leading) }
            HStack {
                Text("種類を押すと投稿").font(AppFont.jp(12)).foregroundStyle(Color.sub)
                Spacer()
                Button("やめる") { cancelMark() }.font(AppFont.jp(13)).foregroundStyle(Color.sub)
            }
        }
    }

    private func kindGrid(_ kinds: [Kind], cols: Int, disabled: Bool) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: cols), spacing: 6) {
            ForEach(kinds) { k in
                Button { if let s = detail?.song, let v = detail.flatMap(current) { post(s, k, video: v) } } label: {
                    Text(k.label).font(AppFont.jp(13)).lineLimit(1).minimumScaleFactor(0.8).frame(maxWidth: .infinity, minHeight: 40)
                }
                .buttonStyle(BigButton(fill: .pale, text: .ink))
                .disabled(disabled)
                .opacity(disabled ? 0.45 : 1)
            }
        }
    }

    private func postedPanel(_ m: Moment) -> some View {
        VStack(spacing: 10) {
            HStack(spacing: 10) {
                Image(systemName: "checkmark").font(.system(size: 14, weight: .heavy))
                    .frame(width: 32, height: 32).background(Color.sun, in: Circle())
                VStack(alignment: .leading, spacing: 1) {
                    Text("投稿しました").font(AppFont.jp(17))
                    Text("\(m.kind.label)・\(clock(m.seconds))–\(clock(m.endSeconds)) がフィードに出ます").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                }
                Spacer()
            }
            .accessibilityElement(children: .combine)
            if let song {
                VStack(alignment: .leading, spacing: 8) {
                    Text("友だちに送る").font(AppFont.jp(17)).accessibilityAddTraits(.isHeader)
                    SendPanel(id: m.id, song: song, start: m.seconds, end: m.endSeconds, kind: m.kind, tight: true)
                }
                .padding(12)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
            }
            if m.body.isEmpty {
                HStack(spacing: 8) {
                    TextField("一言（なくてもいい）", text: $note).font(AppFont.jp(15, bold: false))
                        .padding(.horizontal, 16).frame(height: 42).background(Color.pale, in: Capsule())
                        .onChange(of: note) { _, v in if v.count > 200 { note = String(v.prefix(200)) } }
                    Button("足す") { saveNote(m) }.font(AppFont.jp(14)).foregroundStyle(Color.skyInk).padding(.horizontal, 6)
                        .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            } else {
                Text(m.body).font(AppFont.jp(15)).frame(maxWidth: .infinity, alignment: .leading).lineLimit(2)
            }
            Button { navigate(.post) } label: {
                Label("別の曲を切り抜く", systemImage: "scissors").font(AppFont.jp(16)).frame(maxWidth: .infinity, minHeight: 50)
            }
            .buttonStyle(BigButton(fill: .sun, text: .ink))
            HStack(spacing: 8) {
                Button {
                    posted = nil
                    draft = nil
                    setLoop(nil)
                } label: { Text("この曲でもう1つ").font(AppFont.jp(14)).frame(maxWidth: .infinity, minHeight: 44) }
                Button { navigate(.feed) } label: { Text("フィードで見る").font(AppFont.jp(14)).frame(maxWidth: .infinity, minHeight: 44) }
            }
            .buttonStyle(BigButton(fill: .pale, text: .ink))
            if auth.user == nil {
                HStack(spacing: 8) {
                    Text("ログインすると、別の端末でも自分の切り抜きが見られます").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    Spacer(minLength: 0)
                    Button { navigate(.account) } label: { Text("ログイン").font(AppFont.jp(13)).padding(.horizontal, 14).frame(height: 34) }
                        .buttonStyle(BigButton(fill: .white, text: .ink))
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            Button("取り消して直す") { undoPost(m) }.font(AppFont.jp(13)).foregroundStyle(Color.sub).disabled(undoing)
        }
    }

    private func current(_ detail: SongDetail) -> String? {
        if broken { return nil }
        if let picked { return picked }
        let videos = detail.videos ?? []
        if clip != nil || videos.count <= 1 { return detail.song.youtubeId ?? videos.first?.youtubeId }
        return nil
    }

    private func currentVideo(_ detail: SongDetail) -> Video? {
        guard let id = current(detail) else { return nil }
        return detail.videos?.first { $0.youtubeId == id }
    }

    private func pause() {
        guard !resumeOnReturn else { return }
        resumeOnReturn = player.playing
        player.hold()
    }

    private func resume() {
        guard resumeOnReturn else { return }
        resumeOnReturn = false
        player.release()
    }

    /// 一覧で押した切り抜きを流す。別の動画の切り抜きなら、その動画に替えてから流す
    private func play(_ m: Moment, _ detail: SongDetail) {
        guard posted == nil, draft == nil, holdFrom == nil else { return }
        let range = (m.seconds, m.endSeconds)
        let id = m.youtubeId ?? detail.song.youtubeId
        if id != current(detail) {
            guard let v = detail.videos?.first(where: { $0.youtubeId == id }) else { return }
            pick(v)
            repickedClip = range
            loop = range
            return
        }
        setLoop(range)
        player.playFrom(m.seconds)
    }

    private func pick(_ v: Video) {
        // 今と同じ動画なら閉じるだけ（作り直されないので、区間のくり返しが残ってしまう）
        // 流せなかった動画（broken）を選び直したときは、下で読み直す
        if let detail, current(detail) == v.youtubeId {
            videoSheet = false
            showAll = false
            return
        }
        // 前の動画の位置と流れている状態を引き継がない（読み込む間に「ここから」を押すと前の位置になるため）
        player.playing = false
        player.time = 0
        player.clock.jump(0)
        if detail?.videos?.contains(v) != true { detail?.videos = (detail?.videos ?? []) + [v] }
        picked = v.youtubeId
        repicked = true
        repickedClip = nil
        loop = nil
        videoSheet = false
        showAll = false
        broken = false
        player.failed = false
        draft = nil
        posted = nil
        holdFrom = nil
    }

    /// 開いたとき：動画が2本以上なら、まず選んでもらう（数本＋もっと見る＋リンクを貼る）
    @ViewBuilder private func picker(_ detail: SongDetail) -> some View {
        let videos = sortVideos(detail.videos ?? [], popular: false)
        VStack(alignment: .leading, spacing: 12) {
            Text("どの動画で切り抜く？").font(AppFont.jp(19)).accessibilityAddTraits(.isHeader)
            Text(videos.isEmpty ? "この曲の動画が見つかりませんでした。YouTube のリンクを貼ってください。" : "区間の秒は動画ごとに決まります。あとから変えられます。")
                .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            ForEach(videos.prefix(5)) { v in
                Button { pick(v) } label: { VideoRow(video: v, big: true) }.buttonStyle(.plain)
            }
            if videos.count > 5 {
                Button { showAll = true } label: { MoreRow(count: videos.count, fill: Color.pale) }.buttonStyle(.plain)
            }
            Button { pasting = true } label: {
                Label("ほかの動画のリンクを貼る", systemImage: "link").font(AppFont.jp(13)).foregroundStyle(Color.skyInk).frame(minHeight: 36)
            }
            if let pasteError { Text(pasteError).font(AppFont.jp(12)).foregroundStyle(.red) }
        }
        .padding(18)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private func paste(_ songId: String) {
        pasteError = nil
        Task {
            do {
                pick(try await API.addVideo(songId, url: pasteURL))
                pasteURL = ""
            } catch {
                // 動画が出ているときは選ぶ画面がないので、下の欄に出す
                if let d = detail, current(d) != nil { formError = error.localizedDescription } else { pasteError = error.localizedDescription }
                pasteURL = ""
            }
        }
    }

    private var step: Int { posted != nil ? 4 : draft != nil ? 3 : holdFrom != nil ? 2 : 1 }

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
        return visible(detail.moments) { blockKey($0.authorKey, $0.id) }
            .filter { ($0.youtubeId ?? detail.song.youtubeId) == video }
            .map { ($0.seconds, $0.endSeconds) }
    }

    private func setDraft(_ r: (Double, Double)) {
        draft = r
        loop = r
        player.setRange(r.0, r.1)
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

    private func tap() {
        let t = player.time
        if let h = holdFrom {
            finish(h, t)
        } else {
            // 長さの分からない動画は曲の長さまでしか切り抜けない。その先で始めると、区間が最後の1秒につぶれる
            guard t < length - 1 else {
                formError = "この動画は \(clock(length)) より先を切り抜けません"
                return
            }
            formError = nil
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
        guard !undoing else { return }
        undoing = true
        Task {
            defer { undoing = false }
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
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// 始まり・終わりを1秒ずつ動かす（横長の丸）
struct NudgePill: View {
    let name: String
    let value: Double
    let canDown: Bool
    let canUp: Bool
    let onStep: (Double) -> Void

    var body: some View {
        HStack(spacing: 4) {
            Text(name).font(AppFont.jp(11)).foregroundStyle(Color.sub)
            Spacer(minLength: 0)
            step("minus", -1, canDown)
            Text(clock(value)).font(AppFont.num(16)).foregroundStyle(Color.ink).frame(minWidth: 38)
            step("plus", 1, canUp)
        }
        .padding(.leading, 12).padding(.trailing, 6).frame(height: 42)
        .background(Color.pale, in: Capsule())
        .accessibilityElement(children: .contain)
        .accessibilityLabel(name)
    }

    private func step(_ icon: String, _ delta: Double, _ enabled: Bool) -> some View {
        Button { onStep(delta) } label: {
            Image(systemName: icon).font(.system(size: 11, weight: .bold)).foregroundStyle(Color.ink)
                .frame(width: 30, height: 30).background(.white, in: Circle())
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
        .opacity(enabled ? 1 : 0.35)
        .accessibilityLabel("\(name) \(delta < 0 ? "−" : "+")1秒")
    }
}

/// 大きなボタン（独自）。押すと少し縮む
struct BigButton: ButtonStyle {
    var fill: Color
    var text: Color
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .foregroundStyle(text)
            .background(fill, in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}
