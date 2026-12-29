import SwiftUI

/// 友だちなどから届いた切り抜き。同じリンクをもう一度開いても届いたとわかるよう、開くたびに別のものにする
struct ArrivedClip: Identifiable {
    let id = UUID()
    let m: FeedMoment
}

/// フィードの「この曲で切り抜く」。聴いていたところの続きから切り抜けるように、位置も渡す
private struct CutRoute: Hashable {
    let m: FeedMoment
    let at: Double
}

/// 届いた切り抜きを、聴いている・聴き終わってお返しをすすめている・反応を付けに戻った
enum ArrivedStep {
    case listening
    case heard
    case reacting
}

struct FeedView: View {
    /// フィードのタブが見えているか。見えていないときはプレーヤーを止める
    var onScreen = true
    /// 届いた切り抜き。新着の、いま見ている1枚のすぐ前に入れて見せる
    var arrived: ArrivedClip? = nil
    /// 届いた切り抜きを読んでいる間。先にほかの切り抜きを流さない
    var arriving = false
    @State private var top = false
    /// 新着と今週の人気を、読んだ分だけ持っておく（切り替えたときに先に出して、裏で読み直す）
    @State private var lists: [Bool: [FeedMoment]] = [:]
    /// 新着の続きを読む位置。全部読んだら nil
    @State private var older: String?
    /// 続きを読めなかった回数
    @State private var olderFails = 0
    /// 最後の1枚で次へ進もうとした。続きが届いたら進む
    @State private var wantsNext = false
    private let olderAhead = 10
    private let olderTries = 3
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
    /// 「…」のシートを出している切り抜き
    @State private var more: FeedMoment?
    /// 「友だちに送る」のシートを出している切り抜き
    @State private var sending: FeedMoment?
    /// 流し終わって自動で進んだ先。案内では、自分で進んだときと見分ける
    @State private var autoTo: String?
    /// 一言の全文を開いている切り抜き
    @State private var reading: FeedMoment?
    /// 引っぱって読み直し終えたら増やす（軽く震わせる）
    @State private var refreshed = 0
    /// いちばん上の1枚を下に引っぱっている量と、読み直している間
    @State private var pull: CGFloat = 0
    @State private var reloading = false
    private let pullToRefresh: CGFloat = 80
    /// 流せずに続けて飛ばした数。全部流せないときに、飛ばし続けないようにする
    @State private var skips = 0
    /// 今の1枚の位置（周も含めた番号）と、そのときの並びの数。出さないにした人の切り抜きが消えたとき、同じ位置へ戻すのに使う
    @State private var lastAt: (index: Int, count: Int)?

    /// 新着に入れた、届いた切り抜き
    @State private var guest: Guest?

    /// 届いた切り抜きと、入れた場所。before の1枚の前に置き、見ていた続きへ戻れるようにする（nil なら先頭）
    private struct Guest {
        let m: FeedMoment
        let before: Int?
        /// 札と縁を付ける1枚（Item.id）。周をまたいで同じ切り抜きが出ても、付けるのは1枚だけ
        let itemId: String
        var step = ArrivedStep.listening
        /// 「最初から聴く」を押した。区間ではなく曲の全部を流す
        var whole = false
    }

    private var list: [FeedMoment]? {
        var all = lists[top]
        if !top, let guest {
            // 新着を読み終わる前でも、届いた1枚だけ先に出す
            var rest = (all ?? []).filter { $0.id != guest.m.id }
            let at = rest.firstIndex { $0.id == guest.before } ?? 0
            rest.insert(guest.m, at: at)
            all = rest
        }
        return all.map { visible($0) { blockKey($0.authorKey, $0.id) } }
    }

    /// 1枚ぶん。同じ切り抜きが周ごとに出るので、周の番号と組にして区別する
    private struct Item: Identifiable {
        let round: Int
        let m: FeedMoment
        var id: String { "\(round)-\(m.id)" }
    }

    /// 動画のない切り抜きを待ち直すきっかけ。同じ切り抜きがもう一度届いたときも、数え直す
    private struct Waiting: Equatable {
        let active: String?
        let arrived: UUID?
    }

    /// 切り抜きのシートを出している間は、次へ進めない
    private var sheetOpen: Bool { more != nil || sending != nil || reading != nil }

    private var looped: Bool { (list?.count ?? 0) > 1 }

    /// 新着に、まだ読んでいない続きがあるか。読めないことが続いたら、ないものとして先頭へ戻る
    private var hasOlder: Bool { !top && older != nil && olderFails < olderTries }

    /// 続きを読むきっかけ。残りが少なくなったら入り、読み終えるか読めないたびに変わる
    private var olderKey: String? {
        guard hasOlder, let older, let list else { return nil }
        let at = active.flatMap { index(of: $0) } ?? 0
        return list.count - at <= olderAhead ? "\(older)-\(olderFails)" : nil
    }

    /// 最後に近づいたら、同じ並びをもう一周ぶん後ろに足す（最初へ巻き戻さず、下へ流れ続ける）。
    /// 続きが残っている間は足さない（あとから続きが入ると、2周目の位置がずれるため）
    private var shown: [Item] {
        guard let list else { return [] }
        guard looped, !hasOlder else { return list.map { Item(round: 0, m: $0) } }
        let at = active.flatMap { a in index(of: a) } ?? 0
        let rounds = (at + 2) / list.count + 1
        return (0..<rounds).flatMap { r in list.map { Item(round: r, m: $0) } }
    }

    /// 曲名から開く曲のページ。この切り抜きの動画と区間をそのまま渡し、区間の頭から流す（動画を選ぶ画面を出さない）
    private func clip(_ m: FeedMoment) -> RankRoute {
        RankRoute(songId: m.song.id, start: m.seconds, end: m.endSeconds, youtubeId: m.youtubeId ?? m.song.youtubeId)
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
                    if list.isEmpty, hasOlder {
                        ProgressView().frame(maxHeight: .infinity)
                    } else if list.isEmpty {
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
                                        // 設定で音を切って始めたときだけ、進みの行に音を出すボタンを出す（開発中は音を出さない）
                                        muted: on && player.muted && !PlayerController.silent,
                                        rank: top ? (list.firstIndex { $0.id == item.m.id }).map { $0 + 1 } : nil,
                                        arrived: step(of: item),
                                        whole: guest?.whole == true && item.id == guest?.itemId,
                                        onSong: { path.append(clip(item.m)) },
                                        onCut: { path.append(CutRoute(m: item.m, at: on ? player.clock.at(Date()) : item.m.seconds)) },
                                        onSend: { sending = item.m },
                                        onNote: { reading = item.m },
                                        onMore: { more = item.m },
                                        onReply: { navigate(.reply) },
                                        onWhole: { guest?.whole = true },
                                        onReact: { withAnimation(.easeOut(duration: 0.25)) { guest?.step = .reacting } },
                                        onNext: looped ? { go(i + 1, items) } : nil,
                                        tour: on ? tourStep : nil,
                                        onTourNext: { go(i + 1, items) },
                                        onTourReact: endTour,
                                        onTourCut: { navigate(.post) }
                                    )
                                    // 読み上げでは、上になぞる代わりに操作で前後へ
                                    .accessibilityAction(named: "次の切り抜き") { go(i + 1, items) }
                                    .accessibilityAction(named: "前の切り抜き") { go(i - 1, items) }
                                    .containerRelativeFrame(.vertical)
                                    .id(item.id)
                                }
                            }
                            .scrollTargetLayout()
                        }
                        .scrollTargetBehavior(.paging)
                        .scrollPosition(id: $active)
                        // いちばん上の1枚で下に引っぱると、新着（か今週の人気）を読み直して先頭へ。
                        // ページ送りのスクロールでは .refreshable の印が出ないので、引っぱった量を見て自分で出す
                        .onScrollGeometryChange(for: CGFloat.self) { g in -(g.contentOffset.y + g.contentInsets.top) } action: { _, v in
                            pull = max(0, v)
                        }
                        .onScrollPhaseChange { old, new in
                            if old == .interacting, new != .interacting, pull >= pullToRefresh, !reloading {
                                Task {
                                    reloading = true
                                    await refresh()
                                    reloading = false
                                }
                            }
                        }
                        .scrollIndicators(.hidden)
                        .ignoresSafeArea(edges: .bottom)
                        // 作り直すと見ていた位置を失うので、隠すだけにする
                        .opacity(arriving ? 0 : 1)
                        .overlay {
                            if arriving { ProgressView() }
                        }
                    }
                } else if let error {
                    Text(error).font(AppFont.jp(14)).foregroundStyle(.red).frame(maxHeight: .infinity)
                } else {
                    ProgressView().frame(maxHeight: .infinity)
                }
                header
                pullMark
            }
            .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            .navigationDestination(for: CutRoute.self) { r in
                SongView(songId: r.m.song.id, known: r.m.song, video: r.m.youtubeId ?? r.m.song.youtubeId, startAt: r.at)
            }
            .navigationDestination(for: RankRoute.self) { r in
                SongDetailView(songId: r.songId, clip: r.start.flatMap { s in r.end.map { (s, $0) } }, video: r.youtubeId)
            }
            .settingsDestinations()
            .sheet(item: $more) { m in
                FeedMoreSheet(m: m) { path.append(clip(m)) }
                    .presentationDetents([.height(300)])
                    .presentationBackground(Color.paper)
            }
            .sheet(item: $reading) { m in
                ScrollView {
                    VStack(alignment: .leading, spacing: 14) {
                        Text("一言").font(AppFont.jp(20))
                        Text(m.body).font(AppFont.jp(17)).lineSpacing(6).textSelection(.enabled)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    .padding(.top, 30)
                }
                .foregroundStyle(Color.ink)
                .presentationDetents([.medium, .large])
                .presentationDragIndicator(.visible)
                .presentationBackground(Color.paper)
            }
            .sheet(item: $sending) { m in
                SendSheet(m: m)
            }
        }
        .task(id: top) { await load() }
        .task(id: olderKey) { await loadOlder() }
        .onChange(of: tourStep == .cut, initial: true) { _, on in prefs.invitesCut = on }
        .onChange(of: arrived?.id, initial: true) { receive() }
        .onAppear { player.setHidden(!playable) }
        .onChange(of: playable) { _, on in player.setHidden(!on) }
        // シートを出している間も流しておく（送る前に聴き直せるように）
        // 区間を流し終えたら次の切り抜きへ。設定で切っているときと、1件しかないときはその区間をくり返す
        .onChange(of: player.loopEnds) {
            skips = 0
            guard let m = current else { return }
            Track.send(.feed_complete, momentId: m.id, detail: top ? "top" : "new")
            plays += 1
            // 届いた切り抜きは、聴き終わっても次へ送らずにお返しをすすめる
            if isGuest {
                finishGuest()
                return
            }
            // シートを出している間は次へ進まない（シートの切り抜きと、後ろで流れる動画がずれないように）
            if prefs.autoNext, looped, !sheetOpen, plays >= prefs.repeatCount { advance() }
        }
        // 流せない動画は飛ばす
        .onChange(of: player.failed) { _, failed in
            // 1周ぶん続けて流せなかったら、飛ばすのをやめる（全部流せないときに回り続けないように）
            guard failed, !isGuest, looped, skips < (list?.count ?? 0) else { return }
            skips += 1
            advance()
        }
        // 切り抜く入口の「さっき聴いた曲」に残す
        .task(id: onScreen && path.isEmpty ? active : nil) {
            guard onScreen, path.isEmpty, let m = current else { return }
            try? await Task.sleep(for: HeardSongs.after)
            guard !Task.isCancelled else { return }
            HeardSongs.shared.add(m)
        }
        // 動画のない切り抜きは流れ終わりの知らせが来ないので、区間の長さだけ待って次へ
        .task(id: Waiting(active: active, arrived: arrived?.id)) {
            guard let m = current, m.youtubeId ?? m.song.youtubeId == nil, looped || isGuest else { return }
            try? await Task.sleep(for: .seconds(max(3, m.endSeconds - m.seconds)))
            guard !Task.isCancelled, onScreen, path.isEmpty, !sheetOpen, current?.id == m.id else { return }
            if isGuest {
                finishGuest()
            } else if prefs.autoNext {
                advance()
            }
        }
        // 出さないにした人の切り抜きが今の1枚だったら、並びから消えて行き場がなくなる。同じ位置の1枚へ移す
        .onChange(of: blocked.people) {
            guard let a = active, index(of: a) == nil, let l = list, !l.isEmpty, let at = lastAt else { return }
            let round = at.index / max(1, at.count)
            let i = min(at.index % max(1, at.count), l.count - 1)
            active = Item(round: round, m: l[i]).id
        }
        .coolHaptic(trigger: active)
        .coolHaptic(.impact(weight: .light), trigger: refreshed)
        .onChange(of: active) { old, id in
            plays = 0
            wantsNext = false
            showTour(from: old, to: id)
            if let id, let i = index(of: id), let n = list?.count { lastAt = (i, n) }
            if let id, let i = index(of: id), let list, !list.isEmpty {
                Track.send(.feed_view, momentId: list[i % list.count].id, detail: top ? "top" : "new")
            }
        }
    }

    private var current: FeedMoment? {
        guard let active, let i = index(of: active), let list, !list.isEmpty else { return nil }
        return list[i % list.count]
    }

    /// フィードがいちばん上に見えていて、流してよいか
    private var playable: Bool { onScreen && !arriving && path.isEmpty }

    /// 今の1枚が、届いた切り抜きか
    private var isGuest: Bool { !top && guest != nil && active == guest?.itemId }

    private func step(of item: Item) -> ArrivedStep? {
        guard !top, let guest, item.id == guest.itemId else { return nil }
        return guest.step
    }

    /// 届いた切り抜きを新着に入れて、その1枚へ移る
    private func receive() {
        guard let arrived else { return }
        path = NavigationPath()
        more = nil
        sending = nil
        reading = nil
        // 見ていた1枚の前に入れる。届いたのが見ていた1枚と同じなら、その次の1枚の前
        var before: Int?
        var round = 0
        if !top, let active, let i = index(of: active), let list, let now = current {
            round = i / list.count
            if isGuest {
                // 前に届いた切り抜きと入れ替わるので、その場所を引き継ぐ
                before = guest?.before
            } else {
                before = now.id == arrived.m.id ? list[(i + 1) % list.count].id : now.id
            }
        }
        let id = Item(round: round, m: arrived.m).id
        guest = Guest(m: arrived.m, before: before, itemId: id)
        top = false
        plays = 0
        // 見ていた1枚がもう一度届いたら、区間の頭から流し直す
        if active == id { player.playFrom(arrived.m.seconds) }
        active = id
    }

    private func finishGuest() {
        guard guest?.step == .listening else { return }
        withAnimation(.easeOut(duration: 0.25)) { guest?.step = .heard }
    }

    private func advance() {
        guard let active, let i = index(of: active) else { return }
        autoTo = go(i + 1, shown)
    }

    /// 初めての人に、今の1枚で出す案内。届いた切り抜きは、聴き終わるとお返しと次の入口が出るので、そこには出さない
    private var tourStep: FeedTour.Step? {
        guard !prefs.onboarded, !prefs.guiding, !isGuest else { return nil }
        return prefs.tour.step == .swipe && !looped ? nil : prefs.tour.step
    }

    private func showTour(from old: String?, to id: String?) {
        guard !prefs.onboarded, id != nil, let m = current else { return }
        let before = prefs.tour.moved
        prefs.tour.show(m.id, first: old == nil || isGuest, byHand: id != autoTo, canCut: !prefs.knowsCut)
        autoTo = nil
        if !before, prefs.tour.moved { Track.send(.guide, detail: "swipe") }
        if prefs.tour.ended { prefs.onboarded = true }
    }

    private func endTour() {
        guard tourStep == .react else { return }
        Track.send(.guide, detail: "react")
        guard !prefs.knowsCut else {
            prefs.tour.end()
            prefs.onboarded = true
            return
        }
        prefs.tour.react()
        Task {
            // 数が増えるのを見せてから、✂の案内に替える
            try? await Task.sleep(for: .seconds(1.2))
            withAnimation(.easeOut(duration: 0.25)) { prefs.tour.invite(true) }
        }
    }

    @discardableResult private func go(_ i: Int, _ items: [Item]) -> String? {
        guard i >= 0 else { return nil }
        if i >= items.count, hasOlder {
            wantsNext = true
            return nil
        }
        // 足した周の分は shown を作り直したときに出るので、まだなければ次の周の先頭の id を作って送る
        let id = i < items.count ? items[i].id : list.map { l in Item(round: i / l.count, m: l[i % l.count]).id }
        guard let id else { return nil }
        withAnimation(.easeInOut(duration: 0.35)) { active = id }
        return id
    }

    /// 上の段のすぐ下に出す、読み直しの印。引っぱるほど濃く、離して読み直す間は回る
    @ViewBuilder private var pullMark: some View {
        if reloading {
            ProgressView().tint(Color.ink).padding(.top, 62)
        } else if pull > 8 {
            Image(systemName: "arrow.down")
                .font(.system(size: 15, weight: .bold))
                .foregroundStyle(Color.ink)
                .rotationEffect(.degrees(pull >= pullToRefresh ? 180 : 0))
                .animation(.spring(response: 0.25, dampingFraction: 0.8), value: pull >= pullToRefresh)
                .opacity(min(1, pull / pullToRefresh))
                .padding(.top, 62)
                .accessibilityHidden(true)
        }
    }

    private var header: some View {
        HStack(spacing: 0) {
            // 狭い端末では、切り替えを折り返さずにロゴのほうを縮める
            Logo()
            Spacer(minLength: 8)
            CoolSeg(items: ["新着", "今週の人気"], on: Binding(get: { top ? 1 : 0 }, set: { pick($0 == 1) }))
                .fixedSize()
                .layoutPriority(1)
            Spacer(minLength: 8)
            AccountButton()
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
    }

    /// 新着と今週の人気を切り替える。前に読んだ並びがあれば、その先頭から先に出す
    private func pick(_ t: Bool) {
        guard t != top else { return }
        top = t
        active = list?.first.map { Item(round: 0, m: $0).id }
    }

    /// 読み直して、新しい並びの先頭の1枚から見せる
    private func refresh() async {
        Task { await AuthStore.shared.refreshOnReturn() }
        olderFails = 0
        await load()
        // 引っぱって読み直したら、届いた切り抜きは外して新着の先頭から見せる
        if !top { guest = nil }
        if let first = list?.first { active = Item(round: 0, m: first).id }
        refreshed += 1
    }

    private func load() async {
        let t = top
        error = nil
        do {
            if t {
                let l = try await API.weeklyTop()
                guard t == top else { return }
                lists[t] = l
            } else {
                let r = try await API.feed()
                guard t == top else { return }
                merge(r)
            }
            // 読み直して並びが変わっても、見ている切り抜きが残っていればそのまま
            if active.flatMap({ index(of: $0) }) == nil { active = list?.first.map { Item(round: 0, m: $0).id } }
        } catch {
            // 切り替えて読み込みが取り消されたときは出さない
            if !Task.isCancelled, t == top, lists[t] == nil { self.error = error.localizedDescription }
        }
    }

    /// 読み直した新着の頭を入れる。前に読んだ続きは、そのまま後ろに付け直す
    private func merge(_ r: API.FeedPage) {
        let old = lists[false] ?? []
        let have = Set(r.moments.map(\.id))
        // 頭の最後の1枚が前の並びになければ、あいだが抜けているかもしれないので、続きは読み直す
        guard r.next != nil, let last = r.moments.last, let at = old.firstIndex(where: { $0.id == last.id }), at + 1 < old.count else {
            lists[false] = r.moments
            older = r.next
            // 1周だけの並びに戻るので、2周目以降にいたら1周目の同じ1枚へ
            if hasOlder, let m = current, let active, !active.hasPrefix("0-") { self.active = Item(round: 0, m: m).id }
            return
        }
        lists[false] = r.moments + old[(at + 1)...].filter { !have.contains($0.id) }
    }

    /// 新着の続きを読んで、後ろに足す
    private func loadOlder() async {
        guard olderKey != nil, let from = older else { return }
        if olderFails > 0 { try? await Task.sleep(for: .seconds(2 * olderFails)) }
        guard !Task.isCancelled else { return }
        do {
            let r = try await API.feed(before: from)
            guard !Task.isCancelled, from == older else { return }
            let have = Set((lists[false] ?? []).map(\.id))
            lists[false, default: []] += r.moments.filter { !have.contains($0.id) }
            older = r.next
            olderFails = 0
        } catch {
            guard !Task.isCancelled else { return }
            olderFails += 1
        }
        if wantsNext, !top { advance() }
    }
}

/// 1枚：動画 → 進みの行 → 円盤と区間・曲 → 一言 → リアクション → 友だちに送る・この曲で切り抜く・その他。
/// かたまりを、上の段と下のメニューのあいだの縦の真ん中に置く。背の高い iPhone では余った高さで円盤を大きくする
struct FeedSlide: View {
    let m: FeedMoment
    /// 今の1枚にだけ渡す、フィードで1つだけのプレーヤー
    let player: PlayerController?
    let playing: Bool
    /// 音を消して流しているとき（設定で「音を出して始める」を切ったとき）
    var muted = false
    /// 今週の人気の順位
    var rank: Int? = nil
    /// 届いた切り抜きのときだけ。黄色い縁と札を付け、聴き終わったらお返しをすすめる
    var arrived: ArrivedStep? = nil
    /// 区間ではなく、曲の全部を流す
    var whole = false
    /// 曲名を押したとき（この切り抜きの動画と区間で曲のページを開く）
    var onSong: () -> Void = {}
    /// 「この曲で切り抜く」
    var onCut: () -> Void = {}
    /// 「友だちに送る」
    var onSend: () -> Void = {}
    /// 一言の「続き」
    var onNote: () -> Void = {}
    var onMore: () -> Void = {}
    /// 「お返しに1曲送る」
    var onReply: () -> Void = {}
    /// 「最初から聴く」
    var onWhole: () -> Void = {}
    /// 「反応する」。リアクションの出る形に戻す
    var onReact: () -> Void = {}
    /// 「次の切り抜きへ」。次がなければ nil
    var onNext: (() -> Void)?
    @Environment(\.openURL) private var openURL
    /// 初めての人への案内
    var tour: FeedTour.Step? = nil
    var onTourNext: () -> Void = {}
    /// 案内の途中でリアクションを押したとき
    var onTourReact: () -> Void = {}
    /// ✂の案内を押したとき
    var onTourCut: () -> Void = {}
    @State private var shownHeight: CGFloat = 0
    @State private var fullHeight: CGFloat = 0

    /// 上の段と下のメニューの分
    private let top: CGFloat = 60
    private let bottom: CGFloat = 96
    /// 縁のぶん狭いので、届いた切り抜きの円盤は小さくする
    private let arrivedDial: CGFloat = 116
    /// これより低い1枚は、画面の低い iPhone（SE など）として詰める
    private let lowScreen: CGFloat = 700

    /// 流す範囲
    private var range: (start: Double, end: Double) {
        whole ? (0, m.song.length) : (m.seconds, m.endSeconds)
    }

    var body: some View {
        GeometryReader { g in
            // 円盤のほかの高さ（動画 204・進み 26・一言2行・リアクション 88・ボタン 44・あいだ）を引いた残りで、円盤を 156〜180 にする
            let dial = min(180, max(132, g.size.height - top - bottom - 496))
            VStack(spacing: arrived == nil ? 14 : 9) {
                Spacer(minLength: top)
                video
                FeedProgress(ticker: player?.clock, start: range.start, end: range.end, rank: rank, muted: muted,
                             onSeek: { player?.seek($0) }, onUnmute: { player?.unmute() })
                if let arrived {
                    arrivedCard(arrived, low: g.size.height < lowScreen)
                    if arrived == .heard, let onNext { nextButton(onNext) }
                } else {
                    stage(dial)
                    under
                }
                // 縁が、下のメニューの真ん中の丸に触れないように空ける
                Spacer(minLength: arrived == nil ? bottom : bottom + 16)
            }
            .padding(.horizontal, 14)
            .frame(width: g.size.width, height: g.size.height)
        }
    }

    /// 円盤の下：一言 → リアクション → 友だちに送る
    @ViewBuilder private var under: some View {
        note
        if tour == .swipe {
            // リアクション（88）と操作（44）の場所にちょうど収める
            SwipeStep(onNext: onTourNext).frame(height: 146)
        } else {
            VStack(spacing: arrived == nil ? 14 : 9) {
                ReactionBar(momentId: m.id, counts: m.reactions, tiles: true)
                    .simultaneousGesture(TapGesture().onEnded { onTourReact() })
                    .tourRing(tour == .react, radius: 19)
                    .overlay(alignment: .topTrailing) {
                        if tour == .react { TourLabel(text: "いいと思ったら押す").offset(x: -10, y: -24).allowsHitTesting(false) }
                    }
                actions
            }
            // 場所と押した数を残すため、✂へ誘う間は隠すだけにして、その上に出す
            .opacity(tour == .cut ? 0 : 1)
            .allowsHitTesting(tour != .cut)
            .accessibilityHidden(tour == .cut)
            .overlay {
                if tour == .cut { CutStep(onCut: onTourCut) }
            }
        }
    }

    private func arrivedCard(_ step: ArrivedStep, low: Bool) -> some View {
        VStack(spacing: 9) {
            stage(arrivedDial)
            if step == .heard { reply(low: low) } else { under }
        }
        .padding(10)
        .background(.white.opacity(0.35), in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).stroke(Color.sun, lineWidth: 3))
    }

    /// 聴き終わったあと：お返し → 最初から聴く・反応する → いつもの音楽アプリ。
    /// 画面の低い iPhone では、「次の切り抜きへ」が下のメニューに隠れないように音楽アプリを出さない（曲のページにある）
    private func reply(low: Bool) -> some View {
        VStack(spacing: 8) {
            Button(action: onReply) {
                Label("お返しに1曲送る", systemImage: "paperplane.fill").font(AppFont.jp(18))
                    .frame(maxWidth: .infinity).frame(height: 54)
                    .background(Color.sun, in: Capsule())
            }
            HStack(spacing: 8) {
                replyOption("最初から聴く", "play.fill", onWhole)
                replyOption("反応する", "bolt.fill", onReact)
            }
            if !low { apps }
        }
        .buttonStyle(.plain)
        .foregroundStyle(Color.ink)
    }

    private var apps: some View {
        HStack(spacing: 0) {
            Text("いつものアプリで開く").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            Spacer()
            ForEach(musicApps(m.song), id: \.name) { app in
                Button { openURL(app.url) } label: {
                    Image(app.icon).resizable().scaledToFit().frame(width: 22, height: 22)
                        .foregroundStyle(app.color)
                        .frame(width: 36, height: 36)
                        .background(.white, in: Circle())
                        .frame(width: 46, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel(app.name)
            }
        }
        .padding(.leading, 8)
    }

    private func replyOption(_ label: String, _ icon: String, _ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(label, systemImage: icon).font(AppFont.jp(14))
                .frame(maxWidth: .infinity).frame(height: 44)
                .background(.white, in: Capsule())
        }
    }

    /// なぞって進めると知らない人のための、次の1枚への入口
    private func nextButton(_ action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                Text("次の切り抜きへ").font(AppFont.jp(13))
                Image(systemName: "chevron.down").font(.system(size: 12, weight: .bold))
            }
            .foregroundStyle(Color.sub)
            // 見た目の高さは変えずに、押せる範囲だけ広げる
            .padding(.horizontal, 24)
            .contentShape(Rectangle().inset(by: -10))
        }
        .buttonStyle(.plain)
    }

    // 埋め込みの上には何も重ねない（YouTube の見え方と操作をそのままにする）
    private var video: some View {
        Group {
            if m.youtubeId ?? m.song.youtubeId == nil {
                Text("この曲の動画はまだありません").font(AppFont.jp(13)).foregroundStyle(Color.skyPale)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let player, let vid = m.youtubeId ?? m.song.youtubeId {
                SharedPlayer(controller: player, videoId: vid, start: range.start, end: range.end)
            } else {
                AsyncImage(url: m.song.artwork(600)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                    .overlay(Color.black.opacity(0.35))
            }
        }
        .frame(height: 204)
        .frame(maxWidth: .infinity)
        .background(Color.ink)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }

    /// 円盤（ジャケット入り）と、右に区間・種類・秒・曲名（押すと曲のページ）
    private func stage(_ size: CGFloat) -> some View {
        HStack(spacing: 18) {
            Dial(size: size, length: m.song.length, start: m.seconds, end: m.endSeconds, art: m.song.artwork(600), playing: playing)
            VStack(alignment: .leading, spacing: 0) {
                if arrived != nil {
                    Text("届いた切り抜き").font(AppFont.jp(12))
                        .padding(.horizontal, 10).padding(.vertical, 4)
                        .background(Color.sun, in: Capsule())
                        .padding(.bottom, 6)
                }
                Text("\(clock(m.seconds)) – \(clock(m.endSeconds))").font(AppFont.num(24)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
                HStack(spacing: 6) {
                    Text(m.kind.label).font(AppFont.jp(12))
                        .padding(.horizontal, 10).padding(.vertical, 3)
                        .background(.white.opacity(0.8), in: Capsule())
                    Text("\(Int(m.endSeconds - m.seconds))秒").font(AppFont.num(13, bold: false)).foregroundStyle(Color.sub)
                }
                .padding(.top, 6)
                Button(action: onSong) {
                    HStack(spacing: 4) {
                        VStack(alignment: .leading, spacing: 1) {
                            Text(m.song.title).font(AppFont.jp(17)).lineLimit(1)
                            Text(m.song.artistName).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                        }
                        Image(systemName: "chevron.right").font(.system(size: 12, weight: .bold)).foregroundStyle(Color.sub)
                    }
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .padding(.top, 10)
                .accessibilityElement(children: .combine)
                .accessibilityHint("曲のページへ")
            }
            .frame(width: 164, alignment: .leading)
        }
        .foregroundStyle(Color.ink)
    }

    /// 一言。2行に収まらないときだけ「続き」を出し、押すと全文を開く
    private var note: some View {
        Button(action: onNote) {
            HStack(alignment: .top, spacing: 8) {
                Image(systemName: "quote.opening").font(.system(size: 13, weight: .bold)).foregroundStyle(Color.skyDeep)
                    .accessibilityHidden(true)
                noteText.lineLimit(2)
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { shownHeight = $0 }
                    .background(alignment: .top) {
                        noteText.fixedSize(horizontal: false, vertical: true).hidden().accessibilityHidden(true)
                            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { fullHeight = $0 }
                    }
                Spacer(minLength: 0)
                if noteCut {
                    Text("続き").font(AppFont.jp(13)).foregroundStyle(Color.skyDeep).frame(maxHeight: .infinity, alignment: .bottom)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .allowsHitTesting(noteCut)
        .padding(.horizontal, 6)
    }

    private var noteText: some View {
        Text(m.body.isEmpty ? "一言なし" : m.body).font(AppFont.jp(15))
            .foregroundStyle(m.body.isEmpty ? Color.sub : Color.ink)
            .multilineTextAlignment(.leading)
    }

    private var noteCut: Bool {
        fullHeight > shownHeight + 1
    }

    private var actions: some View {
        HStack(spacing: 10) {
            Button(action: onSend) {
                Label("友だちに送る", systemImage: "paperplane.fill").font(AppFont.jp(15))
                    .padding(.horizontal, 18).frame(height: 44)
                    .background(Color.sun, in: Capsule())
            }
            .buttonStyle(.plain)
            Spacer()
            Button(action: onCut) {
                Image(systemName: "scissors").font(.system(size: 16, weight: .semibold))
                    .frame(width: 44, height: 44).background(.white.opacity(0.85), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("この曲で切り抜く")
            Button(action: onMore) {
                Image(systemName: "ellipsis").font(.system(size: 16, weight: .bold))
                    .frame(width: 44, height: 44).background(.white.opacity(0.85), in: Circle())
            }
            .buttonStyle(.plain)
            .accessibilityLabel("その他")
        }
        .foregroundStyle(Color.ink)
    }
}

/// 動画のすぐ下の行：順位（今週の人気）と、切り抜きの区間の中での進み。触る・なぞると区間の中で位置を変える
struct FeedProgress: View {
    /// 今の1枚だけ渡す。ほかの1枚は始まりのまま
    let ticker: PlayerClock?
    let start: Double
    let end: Double
    var rank: Int?
    var muted = false
    var label = "切り抜きの再生位置"
    var onSeek: (Double) -> Void
    var onUnmute: () -> Void = {}

    var body: some View {
        if let ticker { Row(ticker: ticker, owner: self) } else { content(start) }
    }

    /// 位置は 0.25 秒ごとに届くので、そのあいだは毎フレーム補間してつまみを動かす。なぞっている間は指の位置
    private struct Row: View {
        @ObservedObject var ticker: PlayerClock
        let owner: FeedProgress
        @State private var drag: Double?
        var body: some View {
            TimelineView(.animation(paused: !ticker.running || drag != nil)) { ctx in
                owner.content(drag ?? ticker.at(ctx.date), drag: $drag)
            }
        }
    }

    fileprivate func content(_ now: Double, drag: Binding<Double?>? = nil) -> some View {
        let span = max(1, end - start)
        let at = min(end, max(start, now))
        let p = (at - start) / span
        return HStack(spacing: 8) {
            if let rank {
                HStack(spacing: 4) {
                    Image(systemName: "crown.fill").font(.system(size: 11, weight: .bold))
                    Text("今週 \(rank)位").font(AppFont.jp(12))
                }
                .padding(.horizontal, 10).frame(height: 26)
                .background(Color.sun, in: Capsule())
                .accessibilityElement(children: .combine)
            }
            if muted {
                // 設定で音を切って始めたとき。押すと音が出る
                Button(action: onUnmute) {
                    Image(systemName: "speaker.slash.fill").font(.system(size: 11, weight: .bold))
                        .frame(width: 26, height: 26).background(.white.opacity(0.85), in: Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("音を出す")
            }
            Text(clock(start)).font(AppFont.num(12, bold: false)).foregroundStyle(Color.sub).monospacedDigit()
            GeometryReader { g in
                ZStack(alignment: .leading) {
                    Capsule().fill(.white.opacity(0.7)).frame(height: 6)
                    Capsule().fill(Color.sun).frame(width: max(6, g.size.width * p), height: 6)
                    Circle().fill(Color.ink).overlay(Circle().stroke(.white, lineWidth: 2)).frame(width: 16, height: 16)
                        .offset(x: g.size.width * p - 8)
                }
                .frame(maxHeight: .infinity)
                .contentShape(Rectangle())
                .gesture(
                    DragGesture(minimumDistance: 0)
                        .onChanged { v in
                            let q = min(1, max(0, v.location.x / max(1, g.size.width)))
                            // 終わりちょうどまで動かすと、流し終えたとみなして次へ進むので、1秒手前で止める
                            let t = min(end - 1, start + q * span)
                            // つまみは指にすぐ合わせ、動画は1秒ずつ送る
                            drag?.wrappedValue = t
                            if t.rounded() != (now.rounded()) { onSeek(t.rounded()) }
                        }
                        .onEnded { _ in
                            if let t = drag?.wrappedValue { onSeek(t) }
                            drag?.wrappedValue = nil
                        }
                )
            }
            .accessibilityElement()
            .accessibilityLabel(label)
            .accessibilityValue("\(clock(at))（\(clock(start)) から \(clock(end))）")
            .accessibilityAdjustableAction { dir in
                switch dir {
                case .increment: onSeek(min(end - 1, at + 5))
                case .decrement: onSeek(max(start, at - 5))
                @unknown default: break
                }
            }
            Text(clock(end)).font(AppFont.num(12, bold: false)).foregroundStyle(Color.sub).monospacedDigit()
                .accessibilityHidden(true)
        }
        .frame(height: 26)
        .padding(.horizontal, 4)
    }
}
