import StoreKit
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
    /// 一度でも流れたか。流れ出すまでは「今のとこ！」ではなく「再生して始める」にする
    @State private var started = false
    /// 「今のとこ！」で選ぶ長さ。直した長さを次も使う
    @State private var len = 15.0
    /// 種類は最初から「声」にしておき、変えたい人だけが選び直す
    @State private var kind = Kind.vocal
    @State private var marks = 0
    /// 前に同意した人には出さない。ここで同意した人には、押したとたんに消えないよう出したままにする
    @State private var askConsent = !ConsentToggle.agreed()
    @State private var note = ""
    /// 一言の欄を開いているか（書いている間は、評価のお願いを出さない）
    @FocusState private var noting: Bool
    @State private var clipsSheet = false
    /// 初めて切り抜く人への案内の途中か（前に切り抜いた人には出さない）
    @State private var touring = !Prefs.shared.cutGuided && Stores.tokens.items.isEmpty
    /// 選んだあと、長さか場所を直したか
    @State private var adjusted = false
    @ObservedObject private var push = PushStore.shared
    /// お返しで「ほかの送り方」を開いている切り抜き
    @State private var sending: Moment?
    @Environment(\.replying) private var replying
    /// くり返している区間（リンクやランキングから開いたとき・区間を決めたとき）
    @State private var loop: (Double, Double)?
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.navigate) private var navigate
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var tokens = Stores.tokens
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.requestReview) private var requestReview
    @Environment(\.tabActive) private var tabActive
    /// 下のメニューを隠す（曲のページは下のパネルが画面の下まで来るため）
    @State private var chromeKey = UUID()

    private let lengthStep = 5.0
    private let kinds: [Kind] = [.vocal, .lyrics, .guitar, .bass, .drums, .intro, .riff]
    /// 画面の低い iPhone（SE など）では、円盤とボタンを小さくして1画面に収める
    private let compact = UIScreen.main.bounds.height < 760
    /// 終わりだけを直したら、終わりの何秒前から流して確かめるか
    private let endPreview = 3.0

    // 一画面に収める：上に戻る・曲名・切り抜き・…、真ん中に動画と円盤、下のパネルに空の帯と操作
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
                VStack(spacing: compact ? 8 : 14) {
                    videoArea
                    // 曲のどこへでも飛べるバー。選んだあとは場所が決まっているので出さない
                    if detail != nil, draft == nil, posted == nil {
                        FeedProgress(ticker: player.clock, start: 0, end: length.rounded(.down), label: "曲全体の再生位置", onSeek: { seek($0) })
                            .padding(.horizontal, 14)
                    }
                    if posted == nil || !compact { stage }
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
        .sheet(item: $sending) { m in
            if let song { SendSheet(m: m, song: song) }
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
            // 流れ出すまでも、渡された位置を見せておく
            if let startAt, !started, !repicked {
                player.time = startAt
                player.clock.jump(startAt)
            }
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
        .onChange(of: player.playing) { _, on in
            if on { started = true }
        }
        .coolHaptic(.impact(weight: .light), trigger: marks)
    }

    /// 曲の中身を読む前に流し始められる動画（開くときに動画を渡されたか、区間つきで開いて曲の動画がわかっているとき）
    private var early: String? {
        if broken { return nil }
        if let picked { return picked }
        return clip != nil ? known?.youtubeId : nil
    }

    private var song: Song? { detail?.song ?? known }

    private enum TourStep {
        case mark
        case length
        case post
    }

    /// 初めて切り抜く人への案内：今のとこ！ → 長さを直せる → 切り抜いてフィードに出す
    private var tour: TourStep? {
        guard touring, posted == nil else { return nil }
        if draft == nil { return started ? .mark : nil }
        return adjusted || termsAgreed ? .post : .length
    }

    private var termsAgreed: Bool { agreements.contains(Stores.terms) && agreements.contains(Stores.privacy) }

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

    /// 初めて切り抜く人が区間を選んだあと。同意の欄が増えるので、「切り抜く」まで1画面に収まるように上を詰める
    private var tight: Bool { askConsent && draft != nil }

    private var dialSize: CGFloat {
        if compact { return 96 }
        return tight ? 108 : 148
    }

    /// 円盤を左、右に時刻・秒数・再生を縦に積む
    @ViewBuilder private var stage: some View {
        if compact, tight {
            // 画面の低い iPhone では円盤まで入らない。区間は下の帯で直せるので、時刻と再生だけにする
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 0) { timeText(shownClip) }
                Spacer(minLength: 0)
                playButtons
            }
            .padding(.horizontal, 24)
        } else {
            dialStage
        }
    }

    private var playButtons: some View {
        HStack(spacing: 10) {
            if posted == nil { skipButton("gobackward.5", draft == nil ? "5秒戻る" : "5秒前にずらす", -5) }
            Button { player.toggle() } label: {
                Image(systemName: player.playing ? "pause.fill" : "play.fill").font(.system(size: 16, weight: .bold)).foregroundStyle(.white)
                    .frame(width: 48, height: 48).background(Color.ink, in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel(player.playing ? "一時停止" : "再生")
            if posted == nil { skipButton("goforward.5", draft == nil ? "5秒進む" : "5秒後ろにずらす", 5) }
        }
    }

    private var dialStage: some View {
        HStack(spacing: 22) {
            // 位置の印は毎フレーム補間して進める
            SmoothTime(clock: player.clock) { now in
                Dial(
                    size: dialSize, length: length, start: shownClip?.0 ?? -1, end: shownClip?.1 ?? -1, art: song?.artwork(600),
                    playing: player.playing, now: now, others: others,
                    editable: draft != nil,
                    onSeek: posted == nil ? { t in
                        if let d = draft { commit(ClipRange.place(t, d.1 - d.0, in: length)) } else { seek(t) }
                    } : nil,
                    onRange: { setDraft($0) },
                    onEndSet: { if let d = draft { playNearEnd(d) } },
                    onTapCenter: { player.toggle() }
                )
            }
            VStack(alignment: .leading, spacing: 0) {
                timeText(shownClip)
                playButtons.padding(.top, compact || tight ? 4 : 12)
            }
            .frame(width: 152, alignment: .leading)
        }
    }

    /// 5秒ボタン。聴いているときは再生位置を、選んだあとは区間を長さはそのまま動かす
    private func skipButton(_ symbol: String, _ label: String, _ delta: Double) -> some View {
        Button {
            if let d = draft { commit(ClipRange.place(d.0 + delta, d.1 - d.0, in: length)) } else { seek(player.time + delta) }
        } label: {
            Image(systemName: symbol).font(.system(size: 17, weight: .semibold))
                .frame(width: 40, height: 40)
                .background(.white.opacity(0.8), in: Circle())
                .contentShape(Circle().inset(by: -2))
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
            Text(clock(player.time)).font(AppFont.num(compact ? 26 : 34)).monospacedDigit()
            Text("/ \(clock(length))").font(AppFont.num(14, bold: false)).foregroundStyle(Color.sub).padding(.top, 2)
        }
    }

    // MARK: 下のパネル

    private var panel: some View {
        VStack(spacing: compact ? 7 : 10) {
            if !compact { Capsule().fill(Color.ring).frame(width: 36, height: 5) }
            if detail != nil {
                if let m = posted {
                    fitting { postedPanel(m) }
                } else if let d = draft {
                    fitting { pickedPanel(d) }
                } else {
                    listeningPanel
                }
                if let formError { Text(formError).font(AppFont.jp(12)).foregroundStyle(.red) }
            } else if let error {
                LoadFailed(message: error) { await load() }.padding(.vertical, 12)
            } else {
                ProgressView().padding(.vertical, 40)
            }
        }
        .padding(.horizontal, 18).padding(.top, compact ? 10 : 6).padding(.bottom, compact ? 12 : 28)
        .frame(maxWidth: .infinity)
        .background(.white.shadow(.drop(color: .black.opacity(0.08), radius: 16, y: -4)), in: UnevenRoundedRectangle(topLeadingRadius: 28, topTrailingRadius: 28, style: .continuous))
    }

    /// 画面の低い iPhone では、パネルの中だけをなぞって送れるように
    private func fitting(@ViewBuilder _ content: () -> some View) -> some View {
        let view = content()
        return ViewThatFits(in: .vertical) {
            view
            // 案内の枠はボタンの外側に描くので、その分だけ広げて切れないようにする
            ScrollView { view.padding(8) }.scrollIndicators(.hidden).padding(-8)
        }
    }

    // 位置は 0.25 秒ごとに届くので、そのあいだは毎フレーム補間して動かす
    private var strip: some View {
        SmoothTime(clock: player.clock) { now in
            SkyStrip(
                duration: length, now: now, clips: detail.map(clips) ?? [], range: draft, len: len,
                onSeek: { seek($0) }, onRange: { setDraft($0, sendRange: false) }, onCommit: { commit($0) }
            )
        }
    }

    private var listeningPanel: some View {
        VStack(spacing: compact ? 7 : 10) {
            strip
            // 区間をくり返しているとき（リンクやランキングから開いた・切り抜きを選んだ）
            if let loop {
                HStack {
                    Text("\(clock(loop.0))–\(clock(loop.1)) をくり返し中").font(AppFont.jp(13, bold: false))
                    Spacer()
                    Button { setLoop(nil) } label: { Text("続きも聴く").font(AppFont.jp(12)).padding(.horizontal, 14).frame(height: 32) }
                        .buttonStyle(BigButton(fill: .white, text: .ink))
                }
                .padding(.leading, 14).padding(.trailing, 5).padding(.vertical, 5)
                .background(Color.pale, in: Capsule())
            }
            Button {
                if started { tapNow() } else { player.toggle() }
            } label: {
                Text(started ? "今のとこ！" : "再生して始める").font(AppFont.jp(20)).frame(maxWidth: .infinity, minHeight: bigHeight)
            }
            .buttonStyle(BigButton(fill: .ink, text: .white))
            .tourRing(tour == .mark)
            if tour == .mark {
                Text("聴きながら、いいところで押してみる").font(AppFont.jp(16)).lineLimit(1).minimumScaleFactor(0.8).padding(.top, 2)
            } else {
                Text("いいところで押すと、そこから\(Int(len))秒が選ばれます")
                    .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).lineLimit(1).minimumScaleFactor(0.8)
            }
        }
    }

    private var bigHeight: CGFloat {
        if compact { return tight ? 48 : 54 }
        return 62
    }

    private func pickedPanel(_ d: (Double, Double)) -> some View {
        let agreed = termsAgreed
        return VStack(spacing: compact ? (tight ? 5 : 7) : 10) {
            strip
            lengthRow(d).tourRing(tour == .length)
            HStack(spacing: 10) {
                Text("種類").font(AppFont.jp(16)).accessibilityHidden(true)
                Menu {
                    Picker("種類", selection: $kind) {
                        ForEach(kinds) { k in
                            Text(k.label).tag(k)
                        }
                    }
                } label: {
                    HStack(spacing: 10) {
                        Text(kind.label).font(AppFont.jp(16)).lineLimit(1).fixedSize()
                        Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold))
                    }
                    .foregroundStyle(Color.ink)
                    .padding(.horizontal, 18).frame(minHeight: compact ? 40 : 44)
                    .background(Color.pale, in: Capsule())
                }
                .fixedSize()
                .accessibilityLabel("種類")
                .accessibilityValue(kind.label)
                Spacer(minLength: 0)
                if tour == .length {
                    TourLabel(text: "長さを直せる")
                    Spacer(minLength: 0)
                }
                Button("聴き直す") { listenOn() }.font(AppFont.jp(14)).foregroundStyle(Color.sub).frame(minHeight: 40)
            }
            // 規約に同意するまでは切り抜けない。同意したあとも、ボタンの位置が動かないように出しておく
            if askConsent { ConsentToggle() }
            Button { if let s = detail?.song, let v = detail.flatMap(current) { post(s, kind, video: v) } } label: {
                Label(tour == .post ? "切り抜いてフィードに出す" : "切り抜く", systemImage: "scissors").font(AppFont.jp(20)).frame(maxWidth: .infinity, minHeight: bigHeight)
            }
            .buttonStyle(BigButton(fill: .sun, text: .ink))
            .disabled(posting || !agreed)
            .opacity(posting || !agreed ? 0.45 : 1)
            .tourRing(tour == .post)
        }
    }

    /// 長さを5秒ずつ変える。始まりは動かず、終わりだけが動く
    private func lengthRow(_ d: (Double, Double)) -> some View {
        let size = d.1 - d.0
        return HStack(spacing: 10) {
            lengthButton("−5秒", "5秒短くする", fill: .pale, text: .ink, off: size <= ClipRange.minLength) { stretch(-lengthStep) }
            Text("\(Int(size))秒").font(AppFont.jp(21)).monospacedDigit().frame(minWidth: 70)
                .accessibilityLabel("長さ \(Int(size))秒")
            lengthButton("+5秒", "5秒長くする", fill: .skyInk, text: .white, off: size >= ClipRange.maxLength || d.1 >= length.rounded(.down)) { stretch(lengthStep) }
        }
    }

    /// 同意の欄が出ている間（初めての切り抜き）は低くして、「切り抜く」まで1画面に収める
    private var lengthHeight: CGFloat { compact || askConsent ? 44 : 54 }

    private func lengthButton(_ title: String, _ label: String, fill: Color, text: Color, off: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(AppFont.jp(18)).frame(maxWidth: .infinity, minHeight: lengthHeight)
        }
        .buttonStyle(BigButton(fill: fill, text: text))
        .disabled(off)
        .opacity(off ? 0.35 : 1)
        .accessibilityLabel(label)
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
            if replying {
                Button { sendLine(m) } label: {
                    HStack(spacing: 8) {
                        Image("brand-line").resizable().renderingMode(.template).scaledToFit().frame(width: 24, height: 24)
                        Text("LINE でお返しする").font(AppFont.jp(20))
                    }
                    .frame(maxWidth: .infinity, minHeight: bigHeight)
                }
                .buttonStyle(BigButton(fill: Color(hex: 0x06C755), text: .white))
                HStack(spacing: 8) {
                    Button { sending = m } label: { Text("ほかの送り方").font(AppFont.jp(15)).frame(maxWidth: .infinity, minHeight: 48) }
                    Button { navigate(.feed) } label: { Text("フィードで見る").font(AppFont.jp(15)).frame(maxWidth: .infinity, minHeight: 48) }
                }
                .buttonStyle(BigButton(fill: .ring, text: .ink))
            } else {
                Button { navigate(.feed) } label: {
                    Label("フィードで見る", systemImage: "dot.radiowaves.left.and.right").font(AppFont.jp(20)).frame(maxWidth: .infinity, minHeight: bigHeight)
                }
                .buttonStyle(BigButton(fill: .sun, text: .ink))
                HStack(spacing: 8) {
                    Button { navigate(.post) } label: { Text("別の曲を切り抜く").font(AppFont.jp(15)).frame(maxWidth: .infinity, minHeight: 48) }
                    Button { sendLine(m) } label: {
                        HStack(spacing: 6) {
                            Image("brand-line").resizable().renderingMode(.template).scaledToFit().frame(width: 18, height: 18)
                            Text("LINE で送る").font(AppFont.jp(15))
                        }
                        .frame(maxWidth: .infinity, minHeight: 48)
                    }
                }
                .buttonStyle(BigButton(fill: .ring, text: .ink))
            }
            if m.body.isEmpty {
                HStack(spacing: 8) {
                    TextField("一言（なくてもいい）", text: $note).font(AppFont.jp(15, bold: false))
                        .focused($noting)
                        .padding(.horizontal, 16).frame(height: 42).background(Color.pale, in: Capsule())
                        .onChange(of: note) { _, v in if v.count > 200 { note = String(v.prefix(200)) } }
                    Button("足す") { saveNote(m) }.font(AppFont.jp(14)).foregroundStyle(Color.skyInk).padding(.horizontal, 6)
                        .disabled(note.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            } else {
                Text(m.body).font(AppFont.jp(15)).frame(maxWidth: .infinity, alignment: .leading).lineLimit(2)
            }
            if push.status == .notDetermined {
                // 反応が届くのは切り抜いたあとなので、通知の許可はここで聞く。答えたら、次からはログインの案内を出す
                HStack(spacing: 8) {
                    Text("反応が付いたら、通知で知らせます").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    Spacer(minLength: 0)
                    Button { Task { await push.request() } } label: { Text("知らせてもらう").font(AppFont.jp(13)).padding(.horizontal, 14).frame(height: 34) }
                        .buttonStyle(BigButton(fill: .white, text: .ink))
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            } else if auth.user == nil {
                HStack(spacing: 8) {
                    Text("ログインすると、別の端末でも自分の切り抜きが見られます").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    Spacer(minLength: 0)
                    Button { navigate(.account) } label: { Text("ログイン").font(AppFont.jp(13)).padding(.horizontal, 14).frame(height: 34) }
                        .buttonStyle(BigButton(fill: .white, text: .ink))
                }
                .padding(.horizontal, 12).padding(.vertical, 8)
                .background(Color.paper, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
            }
            HStack {
                Button("取り消して直す") { undoPost(m) }.disabled(undoing)
                Spacer()
                Button("この曲でもう1つ") { clipAgain() }
            }
            .font(AppFont.jp(13)).foregroundStyle(Color.sub).padding(.horizontal, 4)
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
        guard posted == nil, draft == nil else { return }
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
        // 前の動画の位置と流れている状態を引き継がない（読み込む間に「今のとこ！」を押すと前の位置になるため）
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
        started = false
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

    /// この動画のほかの切り抜きの区間。選んだあとは出さない（自分の区間が見づらくなるため）
    private var others: [(Double, Double)] {
        guard let detail, draft == nil, posted == nil else { return [] }
        return clips(detail).map { ($0.seconds, $0.endSeconds) }
    }

    /// 区間を動かしている間。sendRange を切ると、くり返す区間は指を離したときにだけ変える
    private func setDraft(_ r: (Double, Double), sendRange: Bool = true) {
        draft = r
        len = r.1 - r.0
        guard sendRange else { return }
        loop = r
        player.setRange(r.0, r.1)
    }

    /// 区間が決まったとき。直したところをすぐ聴けるように流す（終わりだけを直したら終わりの少し前から、それ以外は頭から）
    private func commit(_ r: (Double, Double), fromStart: Bool = false) {
        if !fromStart { adjusted = true }
        let onlyEnd = !fromStart && loop.map { $0.0 == r.0 && $0.1 != r.1 } ?? false
        setDraft(r)
        if onlyEnd { playNearEnd(r) } else { player.playFrom(r.0) }
    }

    /// 終わりの少し前から流す（くり返しで頭へ戻るところまで聴けるように）
    private func playNearEnd(_ r: (Double, Double)) {
        player.playFrom(max(r.0, r.1 - endPreview))
    }

    /// くり返す区間を変える。nil なら続きも流す
    private func setLoop(_ r: (Double, Double)?) {
        loop = r
        if let r { player.setLoop(r.0, r.1) } else { player.setLoop(nil, nil) }
    }

    private func seek(_ t: Double) {
        let to = min(length, max(0, t))
        // くり返している区間の外へ動かしたら、くり返しをやめて曲を通しで流す
        if let l = loop, to < l.0 || to >= l.1 { setLoop(nil) }
        player.playFrom(to)
    }

    /// 「今のとこ！」：押したところから len 秒を選んで、くり返し流す
    private func tapNow() {
        let t = player.time
        // 長さの分からない動画は曲の長さまでしか切り抜けない。その先では、聴いたところと違う区間になってしまう
        guard t <= length + 1 else {
            formError = "この動画は \(clock(length)) より先を切り抜けません"
            return
        }
        Track.send(.clip_mark, songId: detail?.song.id ?? songId)
        if touring { Track.send(.guide, detail: "mark") }
        adjusted = false
        marks += 1
        formError = nil
        let range = ClipRange.from(t, len, in: length)
        // 流れているなら止めずにそのまま続ける。押したところが始まりなので、戻す必要がない
        if player.playing { setDraft(range) } else { commit(range, fromStart: true) }
    }

    /// 始まりは動かさず、終わりだけを伸び縮みさせる
    private func stretch(_ delta: Double) {
        guard let d = draft else { return }
        adjusted = true
        let r = ClipRange.resize(d, to: max(ClipRange.minLength, d.1 - d.0 + delta), in: length)
        setDraft(r)
        playNearEnd(r)
    }

    /// 選ぶのをやめて、選んでいたところの続きから聴く
    private func listenOn() {
        guard let d = draft else { return }
        draft = nil
        formError = nil
        setLoop(nil)
        player.playFrom(d.1)
    }

    private func clipAgain() {
        posted = nil
        draft = nil
        kind = .vocal
        setLoop(nil)
    }

    private func sendLine(_ m: Moment) {
        guard let song else { return }
        Track.send(.share, momentId: m.id, detail: "line")
        if let url = lineShareURL(id: m.id, title: song.title, start: m.seconds) { openURL(url) }
    }

    private var length: Double {
        guard let detail else { return 300 }
        return currentVideo(detail)?.seconds ?? detail.song.length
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
                if touring {
                    Prefs.shared.cutGuided = true
                    touring = false
                    Track.send(.guide, detail: "post")
                }
                draft = nil
                note = ""
                detail?.moments.insert(r.moment, at: 0)
                WidgetCenter.shared.reloadAllTimelines()
                askReview(after: r.moment)
            } catch {
                formError = error.localizedDescription
            }
            posting = false
        }
    }

    /// 投稿できたと分かってから、評価をお願いする。すぐに一言を書き始めた人、取り消した人、ほかの画面を開いた人の邪魔はしない
    private func askReview(after m: Moment) {
        Task {
            try? await Task.sleep(for: .seconds(1.5))
            guard posted?.id == m.id, !noting, note.isEmpty, !undoing, sending == nil,
                  UIApplication.shared.applicationState == .active,
                  ReviewPrompt.posted() else { return }
            requestReview()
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

    /// 種類や場所を間違えたとき：投稿を消して、同じ区間の直しに戻る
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
