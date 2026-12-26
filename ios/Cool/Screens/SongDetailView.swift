import SwiftUI

/// 曲の詳細（聴く画面）：動画 → 区間の中の進み → 円盤と数 → この曲の切り抜き（反応の多い順）→ 下に「この曲で切り抜く」。
/// 開いたら、渡された区間（切り抜きから来たとき）か、いちばん反応の多い切り抜きの区間から流す
struct SongDetailView: View {
    let songId: String
    /// 切り抜きから来たときの区間と動画
    var clip: (Double, Double)? = nil
    var video: String? = nil
    /// 友だちなどから届いたリンクで開いた。聴き終わったら「お返しに1曲送る」を出す
    var arrived = false

    @State private var detail: SongDetail?
    @State private var error: String?
    /// 流している切り抜き
    @State private var playing: Moment?
    /// 切り抜きから来たときは、その区間を一覧にない仮の切り抜きとして流す（一覧から押すまで）
    @State private var start: (Double, Double)?
    @State private var cutting = false
    /// 届いた切り抜きを聴き終わった
    @State private var heard = false
    @StateObject private var player = PlayerController()
    @ObservedObject private var blocked = Stores.blocked
    @Environment(\.dismiss) private var dismiss
    @Environment(\.navigate) private var navigate
    @Environment(\.openURL) private var openURL
    @Environment(\.tabActive) private var tabActive
    @Environment(\.accessibilityReduceMotion) private var still
    /// 下のメニューを隠す（下に「この曲で切り抜く」を固定するため）
    @State private var chromeKey = UUID()

    private var song: Song? { detail?.song }

    /// 反応の多い順（同じなら区間の前から）
    private var moments: [Moment] {
        visible(detail?.moments ?? []) { blockKey($0.authorKey, $0.id) }
            .sorted { total($0) != total($1) ? total($0) > total($1) : $0.seconds < $1.seconds }
    }

    private func total(_ m: Moment) -> Int { (m.reactions ?? [:]).values.reduce(0, +) }

    /// いま流している区間と動画
    private var range: (Double, Double)? { playing.map { ($0.seconds, $0.endSeconds) } ?? start }
    private var currentVideo: String? { playing.map { $0.youtubeId ?? song?.youtubeId } ?? video ?? song?.youtubeId }

    var body: some View {
        VStack(spacing: 0) {
            header
            if let detail {
                ScrollView {
                    VStack(spacing: 14) {
                        videoArea
                        if let range {
                            FeedProgress(ticker: player.clock, start: range.0, end: range.1, onSeek: { player.seek($0) }, onUnmute: {})
                                .padding(.horizontal, 14)
                        }
                        stage(detail)
                        if heard { afterHeard(detail) }
                        list
                    }
                    .padding(.top, 8)
                    .padding(.bottom, 110)
                }
                .scrollIndicators(.hidden)
            } else if let error {
                Spacer()
                LoadFailed(message: error) { await load() }
                Spacer()
            } else {
                Spacer()
                ProgressView()
                Spacer()
            }
        }
        .overlay(alignment: .bottom) { if detail != nil { bottomButton } }
        .background(SkyBackground())
        .ignoresSafeArea(edges: .bottom)
        .foregroundStyle(Color.ink)
        .toolbar(.hidden, for: .navigationBar)
        .background(SwipeBackEnabler().frame(width: 0, height: 0))
        .navigationDestination(isPresented: $cutting) {
            // 切り抜く画面。動画が2本以上なら、今までどおり先に動画を選ぶ
            SongView(songId: songId, known: song)
        }
        .task { await load() }
        .onChange(of: player.loopEnds) {
            guard arrived, !heard else { return }
            withAnimation(still ? nil : .easeOut(duration: 0.25)) { heard = true }
        }
        .onAppear {
            NavChrome.shared.hide(chromeKey, tabActive)
            player.release()
        }
        .onDisappear {
            NavChrome.shared.hide(chromeKey, false)
            player.hold()
        }
        .onChange(of: tabActive) { _, on in
            NavChrome.shared.hide(chromeKey, on)
            if !on { player.hold() }
        }
    }

    // MARK: 上

    private var header: some View {
        HStack(spacing: 10) {
            Button { dismiss() } label: {
                Image(systemName: "chevron.left").font(.system(size: 15, weight: .bold))
                    .frame(width: 36, height: 36).background(.white.opacity(0.9), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("戻る")
            VStack(alignment: .leading, spacing: 0) {
                Text(song?.title ?? "").font(AppFont.jp(16)).lineLimit(1)
                Text(song?.artistName ?? "").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer(minLength: 4)
            Menu {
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
        .padding(.bottom, 4)
    }

    // MARK: 真ん中

    /// 動画は高さ 204。上には何も重ねない。動画が替わったら作り直す
    @ViewBuilder private var videoArea: some View {
        Group {
            if let vid = currentVideo, let range {
                YouTubePlayer(videoId: vid, start: range.0, loop: range, controller: player)
                    .id(vid)
            } else {
                AsyncImage(url: song?.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                    .overlay(Color.black.opacity(0.35))
                    .overlay(Text(detail.map { $0.moments.isEmpty } == true ? "まだ切り抜かれていません" : "この曲の動画はまだありません")
                        .font(AppFont.jp(13)).foregroundStyle(.white))
            }
        }
        .frame(height: 204)
        .frame(maxWidth: .infinity)
        .background(Color.ink)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .padding(.horizontal, 14)
    }

    /// いつもの円盤と、右に切り抜きの本数と反応の数
    private func stage(_ detail: SongDetail) -> some View {
        let list = moments
        let reactions = list.reduce(0) { $0 + total($1) }
        return HStack(spacing: 22) {
            SmoothTime(clock: player.clock) { now in
                Dial(size: 132, length: detail.song.length, start: range?.0 ?? -1, end: range?.1 ?? -1, art: detail.song.artwork(600),
                     playing: player.playing, now: now, others: list.map { ($0.seconds, $0.endSeconds) },
                     onTapCenter: { player.toggle() })
            }
            VStack(alignment: .leading, spacing: 8) {
                stat("scissors", "切り抜き", "\(list.count)本")
                stat("bolt.fill", "反応", "\(reactions)")
                if let range {
                    Text("\(clock(range.0)) – \(clock(range.1))").font(AppFont.num(15)).monospacedDigit().foregroundStyle(Color.sub)
                }
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 22)
    }

    private func stat(_ icon: String, _ label: String, _ value: String) -> some View {
        HStack(spacing: 6) {
            Image(systemName: icon).font(.system(size: 12, weight: .bold)).frame(width: 18)
            Text(label).font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            Text(value).font(AppFont.num(20))
        }
        .accessibilityElement(children: .combine)
    }

    // MARK: 聴き終わったあと

    /// cool の中で続きを聴くのを先に、ほかのアプリはその下に小さく出す
    private func afterHeard(_ detail: SongDetail) -> some View {
        VStack(spacing: 10) {
            Button { playWhole(detail) } label: {
                Label("この曲を最初から聴く", systemImage: "play.fill").font(AppFont.jp(15))
                    .frame(maxWidth: .infinity).frame(height: 48)
                    .background(.white, in: Capsule())
            }
            .buttonStyle(.plain)
            VStack(spacing: 8) {
                Text("いつものアプリで開く").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                HStack(alignment: .top, spacing: 14) {
                    ForEach(musicApps(detail.song), id: \.name) { app in
                        Button { openURL(app.url) } label: {
                            VStack(spacing: 4) {
                                Image(app.icon).resizable().scaledToFit().frame(width: 24, height: 24)
                                    .foregroundStyle(app.color)
                                    .frame(width: 44, height: 44)
                                    .background(.white, in: Circle())
                                Text(app.name).font(AppFont.jp(12))
                            }
                            .frame(minWidth: 88)
                            .contentShape(Rectangle())
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 20)
        .transition(.opacity)
    }

    private func playWhole(_ detail: SongDetail) {
        let before = currentVideo
        playing = nil
        let end = detail.videos?.first { $0.youtubeId == currentVideo }?.seconds ?? detail.song.length
        start = (0, end)
        // 違う動画に替わるときは、作り直したプレーヤーが頭から流す（.id）
        if before == currentVideo {
            player.setLoop(0, end)
            player.release()
        }
    }

    // MARK: この曲の切り抜き

    private var list: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("この曲の切り抜き").font(AppFont.jp(15)).padding(.leading, 4).accessibilityAddTraits(.isHeader)
            if moments.isEmpty {
                Text("まだ切り抜かれていません").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub).padding(.leading, 4)
            }
            VStack(spacing: 0) {
                ForEach(Array(moments.enumerated()), id: \.element.id) { i, m in
                    if i > 0 { Divider().padding(.leading, 14) }
                    row(m)
                }
            }
            .background(.white, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
            .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
        }
        .padding(.horizontal, 14)
    }

    private func row(_ m: Moment) -> some View {
        let on = isPlaying(m)
        let mine = Stores.own.contains(m.id) || (detail?.ownIds ?? []).contains(m.id)
        return VStack(alignment: .leading, spacing: 8) {
            Button { play(m) } label: {
                HStack(alignment: .top, spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text("\(clock(m.seconds)) – \(clock(m.endSeconds))").font(AppFont.num(16)).monospacedDigit()
                            Text(m.kind.label).font(AppFont.jp(11))
                                .padding(.horizontal, 8).padding(.vertical, 2).background(Color.pale, in: Capsule())
                            Text("\(Int(m.endSeconds - m.seconds))秒").font(AppFont.num(12, bold: false)).foregroundStyle(Color.sub)
                        }
                        if !m.body.isEmpty {
                            Text(m.body).font(AppFont.jp(14)).multilineTextAlignment(.leading)
                        }
                    }
                    Spacer(minLength: 6)
                    Image(systemName: "waveform")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(on ? Color.ink : Color.sub.opacity(0.5))
                        .symbolEffect(.variableColor.iterative, options: .repeating, isActive: on && player.playing && !still)
                        .accessibilityHidden(true)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("\(clock(m.seconds)) から \(clock(m.endSeconds))、\(m.kind.label)\(m.body.isEmpty ? "" : "、\(m.body)")")
            .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
            .accessibilityHint("この区間を流す")
            ReactionBar(momentId: m.id, counts: m.reactions)
        }
        .padding(.horizontal, 14).padding(.vertical, 12)
        .background(on ? Color.sun.opacity(0.16) : .clear)
    }

    private func isPlaying(_ m: Moment) -> Bool {
        if let playing { return playing.id == m.id }
        guard let start else { return false }
        return m.seconds == start.0 && m.endSeconds == start.1 && (m.youtubeId ?? song?.youtubeId) == (video ?? song?.youtubeId)
    }

    // MARK: 下

    /// 聴き終わる前は「この曲で切り抜く」、届いた切り抜きを聴き終わったら「お返しに1曲送る」
    private var bottomButton: some View {
        Button {
            if heard { navigate(.post) } else { cutting = true }
        } label: {
            Label(heard ? "お返しに1曲送る" : "この曲で切り抜く", systemImage: heard ? "paperplane.fill" : "scissors").font(AppFont.jp(16))
                .frame(maxWidth: .infinity).frame(height: 54)
                .background(Color.sun, in: Capsule())
                .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
        }
        .buttonStyle(.plain)
        .padding(.horizontal, 20)
        .padding(.bottom, 30)
    }

    // MARK: 動き

    /// 押した切り抜きを流す。同じ動画なら区間だけ替え、違う動画なら作り直す（.id）
    private func play(_ m: Moment) {
        let same = (m.youtubeId ?? song?.youtubeId) == currentVideo
        playing = m
        if same {
            player.setLoop(m.seconds, m.endSeconds)
            player.release()
        }
    }

    private func load() async {
        do {
            let d = try await API.song(songId)
            detail = d
            error = nil
            guard playing == nil, start == nil else { return }
            if let clip {
                start = clip
            } else if let top = moments.first {
                playing = top
            }
        } catch {
            self.error = error.localizedDescription
        }
    }
}
