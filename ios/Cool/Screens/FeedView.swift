import SwiftUI

struct FeedView: View {
    /// フィードのタブが見えているか。見えていないときはプレーヤーを止める
    var onScreen = true
    @State private var top = false
    /// 新着と今週の人気を、読んだ分だけ持っておく（切り替えたときに先に出して、裏で読み直す）
    @State private var lists: [Bool: [FeedMoment]] = [:]
    /// フィードのプレーヤーは1つだけ。切り抜きが変わっても作り直さず、次の動画を読み込む
    @StateObject private var player = PlayerController(publishesTime: false, startsMuted: !Prefs.shared.soundOnStart)
    /// 今の1枚の区間を流し終えた回数。設定の回数に届いたら次へ
    @State private var plays = 0
    @ObservedObject private var blocked = Stores.blocked
    @ObservedObject private var prefs = Prefs.shared
    @Environment(\.navigate) private var navigate
    @State private var error: String?
    @State private var active: String?
    /// 曲のページへ進んでいる間は、フィードの音を止める
    @State private var path = NavigationPath()

    private var list: [FeedMoment]? { lists[top].map { visible($0) { $0.authorKey } } }

    /// 1枚ぶん。同じ切り抜きが周ごとに出るので、周の番号と組にして区別する
    private struct Item: Identifiable {
        let round: Int
        let m: FeedMoment
        var id: String { "\(round)-\(m.id)" }
    }

    private var looped: Bool { (list?.count ?? 0) > 1 }

    /// 最後に近づいたら、同じ並びをもう一周ぶん後ろに足す（最初へ巻き戻さず、下へ流れ続ける）
    private var shown: [Item] {
        guard let list else { return [] }
        guard looped else { return list.map { Item(round: 0, m: $0) } }
        let at = active.flatMap { a in index(of: a) } ?? 0
        let rounds = (at + 2) / list.count + 1
        return (0..<rounds).flatMap { r in list.map { Item(round: r, m: $0) } }
    }

    private func index(of id: String) -> Int? {
        guard let list, !list.isEmpty else { return nil }
        let parts = id.split(separator: "-", maxSplits: 1)
        guard parts.count == 2, let r = Int(parts[0]), let mid = Int(parts[1]), let i = list.firstIndex(where: { $0.id == mid }) else { return nil }
        return r * list.count + i
    }

    var body: some View {
        NavigationStack(path: $path) {
            ZStack(alignment: .top) {
                SkyBackground()
                if let list {
                    if list.isEmpty {
                        VStack(spacing: 14) {
                            LogoDisc(size: 100, arc: false, spin: true)
                            Text("まだ切り抜きがありません").font(AppFont.jp(15)).foregroundStyle(Color.sub)
                            Button("切り抜く") { navigate(.post) }
                                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                        }
                        .frame(maxHeight: .infinity)
                    } else {
                        let items = shown
                        ScrollView(.vertical) {
                            LazyVStack(spacing: 0) {
                                ForEach(Array(items.enumerated()), id: \.element.id) { i, item in
                                    let on = active == item.id
                                    FeedSlide(
                                        m: item.m,
                                        player: on ? player : nil,
                                        playing: on && player.playing,
                                        // 開発中は音を出さないので、押しても音は出さず一時停止にする
                                        muted: on && player.muted && !PlayerController.silent,
                                        hasPrev: i > 0,
                                        hasNext: looped,
                                        onPrev: { go(i - 1, items) },
                                        onNext: { go(i + 1, items) }
                                    )
                                    .containerRelativeFrame(.vertical)
                                    .id(item.id)
                                }
                            }
                            .scrollTargetLayout()
                        }
                        .scrollTargetBehavior(.paging)
                        .scrollPosition(id: $active)
                        .scrollIndicators(.hidden)
                        .ignoresSafeArea(edges: .bottom)
                    }
                } else if let error {
                    Text(error).font(AppFont.jp(14)).foregroundStyle(.red).frame(maxHeight: .infinity)
                } else {
                    ProgressView().frame(maxHeight: .infinity)
                }
                header
            }
            .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            .settingsDestinations()
        }
        .task(id: top) { await load() }
        .onAppear { player.setHidden(!onScreen || !path.isEmpty) }
        .onChange(of: onScreen) { _, v in player.setHidden(!v || !path.isEmpty) }
        .onChange(of: path.isEmpty) { _, atRoot in player.setHidden(!onScreen || !atRoot) }
        // 区間を流し終えたら次の切り抜きへ。設定で切っているときと、1件しかないときはその区間をくり返す
        .onChange(of: player.loopEnds) {
            guard let m = current else { return }
            Track.send(.feed_complete, momentId: m.id, detail: top ? "top" : "new")
            plays += 1
            if prefs.autoNext, looped, plays >= prefs.repeatCount { advance() }
        }
        // 流せない動画は飛ばす
        .onChange(of: player.failed) { _, failed in if failed, looped { advance() } }
        .coolHaptic(trigger: active)
        .onChange(of: active) { _, id in
            plays = 0
            if let id, let i = index(of: id), let list, !list.isEmpty {
                Track.send(.feed_view, momentId: list[i % list.count].id, detail: top ? "top" : "new")
            }
        }
    }

    private var current: FeedMoment? {
        guard let active, let i = index(of: active), let list, !list.isEmpty else { return nil }
        return list[i % list.count]
    }

    private func advance() {
        guard let active, let i = index(of: active) else { return }
        go(i + 1, shown)
    }

    private func go(_ i: Int, _ items: [Item]) {
        guard i >= 0 else { return }
        // 足した周の分は shown を作り直したときに出るので、まだなければ次の周の先頭の id を作って送る
        let id = i < items.count ? items[i].id : list.map { l in Item(round: i / l.count, m: l[i % l.count]).id }
        guard let id else { return }
        withAnimation(.easeInOut(duration: 0.35)) { active = id }
    }

    private var header: some View {
        HStack {
            Logo(size: 22, waveColor: .white)
            Spacer()
            HStack(spacing: 2) {
                seg("新着", !top) { pick(false) }
                seg("今週の人気", top) { pick(true) }
            }
            .padding(4)
            .background(.white.opacity(0.85), in: Capsule())
            AccountButton()
        }
        .padding(.horizontal, 18)
        .padding(.top, 4)
    }

    private func seg(_ t: String, _ on: Bool, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(t).font(AppFont.jp(13))
                .foregroundStyle(on ? .white : Color.ink)
                .padding(.horizontal, 14).padding(.vertical, 7)
                .background(on ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    /// 新着と今週の人気を切り替える。前に読んだ並びがあれば、その先頭から先に出す
    private func pick(_ t: Bool) {
        guard t != top else { return }
        top = t
        active = lists[t]?.first.map { Item(round: 0, m: $0).id }
    }

    private func load() async {
        let t = top
        error = nil
        do {
            let l = t ? try await API.weeklyTop() : try await API.feed()
            guard t == top else { return }
            lists[t] = l
            // 読み直して並びが変わっても、見ている切り抜きが残っていればそのまま
            if active.flatMap({ index(of: $0) }) == nil { active = l.first.map { Item(round: 0, m: $0).id } }
        } catch {
            // 切り替えて読み込みが取り消されたときは出さない
            if !Task.isCancelled, t == top, lists[t] == nil { self.error = error.localizedDescription }
        }
    }
}

struct FeedSlide: View {
    let m: FeedMoment
    /// 今の1枚にだけ渡す、フィードで1つだけのプレーヤー
    let player: PlayerController?
    let playing: Bool
    /// 音を消して流しているとき。押すと音が出る
    var muted = false
    var hasPrev = false
    var hasNext = false
    var onPrev: () -> Void = {}
    var onNext: () -> Void = {}

    var body: some View {
        VStack(spacing: 14) {
            Spacer(minLength: 56)
            VideoBox {
                if m.youtubeId ?? m.song.youtubeId == nil {
                    Text("この曲の動画はまだありません").font(AppFont.jp(13)).foregroundStyle(Color.skyPale)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if let player, let vid = m.youtubeId ?? m.song.youtubeId {
                    SharedPlayer(controller: player, videoId: vid, start: m.seconds, end: m.endSeconds)
                        .overlay {
                            // 動画を押すと一時停止と再生を切り替える。音を消しているときは、まず音を出す
                            Color.clear.contentShape(Rectangle()).onTapGesture { if muted { player.unmute() } else { player.toggle() } }
                                .accessibilityElement()
                                .accessibilityLabel(muted ? "音を出す" : playing ? "一時停止" : "再生")
                                .accessibilityAddTraits(.isButton)
                        }
                        .overlay(alignment: .bottom) {
                            if muted {
                                Label("タップで音を出す", systemImage: "speaker.slash.fill")
                                    .font(AppFont.jp(12)).foregroundStyle(Color.ink)
                                    .padding(.horizontal, 12).padding(.vertical, 7)
                                    .background(.white, in: Capsule())
                                    .padding(.bottom, 12)
                                    .allowsHitTesting(false)
                                    .accessibilityHidden(true)
                            }
                        }
                } else {
                    AsyncImage(url: m.song.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                        .overlay(Color.black.opacity(0.35))
                        .overlay(
                            Label("\(clock(m.seconds)) から", systemImage: "play.fill")
                                .font(AppFont.num(16)).foregroundStyle(.white)
                        )
                        .clipped()
                }
            }
            Card {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 16) {
                        Dial(size: 110, length: m.song.length, start: m.seconds, end: m.endSeconds, art: m.song.artwork(), playing: playing)
                        VStack(alignment: .leading, spacing: 8) {
                            HStack(spacing: 6) {
                                Text(clock(m.seconds))
                                Wave().stroke(Color.skyDeep, style: StrokeStyle(lineWidth: 2.4, lineCap: .round)).frame(width: 22, height: 6)
                                Text(clock(m.endSeconds))
                            }
                            .font(AppFont.num(26))
                            Text(m.kind.label).font(AppFont.jp(12))
                                .padding(.horizontal, 10).padding(.vertical, 4)
                                .background(Color.pale, in: Capsule())
                            NavigationLink(value: m.song) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(m.song.title).font(AppFont.jp(17)).lineLimit(1)
                                    Text(m.song.artistName).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                                }
                            }
                            .buttonStyle(.plain)
                        }
                        .foregroundStyle(Color.ink)
                    }
                    Text(m.body.isEmpty ? "一言なし" : m.body)
                        .font(AppFont.jp(16))
                        .foregroundStyle(m.body.isEmpty ? Color.sub : Color.ink)
                        .lineLimit(2)
                    ReactionBar(momentId: m.id, counts: m.reactions)
                    HStack {
                        NavigationLink(value: m.song) {
                            Text("この曲で切り抜く")
                        }
                        .buttonStyle(PillButtonStyle(fill: .sun))
                        Spacer()
                        MomentMenu(moment: m.moment, song: m.song)
                    }
                    HStack(spacing: 10) {
                        if hasPrev {
                            Button(action: onPrev) {
                                Image(systemName: "chevron.up").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink)
                                    .frame(width: 44, height: 44).background(Color.pale, in: Circle())
                            }
                            .accessibilityLabel("前の切り抜き")
                        }
                        Spacer()
                        if hasNext {
                            Button(action: onNext) {
                                HStack(spacing: 6) {
                                    Text("次の切り抜き")
                                    Image(systemName: "chevron.down").font(.system(size: 13, weight: .bold))
                                }
                            }
                            .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                        }
                    }
                }
            }
            Spacer(minLength: 96)
        }
        .padding(.horizontal, 14)
    }
}
