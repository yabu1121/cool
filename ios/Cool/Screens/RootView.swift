import SwiftUI

enum Tab: Hashable { case feed, explore, ranking, collection }

struct RootView: View {
    @Environment(\.scenePhase) private var scenePhase
    @State private var tab: Tab = .feed
    /// 一度開いたタブ。作ったまま残し、見えているものだけ出す（戻るたびに作り直して読み直さないように）
    @State private var visited: Set<Tab> = [.feed]
    @State private var posting = false
    /// 届いた切り抜きの「お返しに1曲送る」から切り抜く画面を開いている
    @State private var replying = false
    @State private var opened: OpenedClip?
    @State private var openedSong: OpenedSong?
    /// 友だちなどから届いた切り抜き。フィードの中で見せる
    @State private var arrived: ArrivedClip?
    /// 届いた切り抜きを読んでいる間
    @State private var arriving = false
    @State private var receiving: Task<Void, Never>?
    /// 増やすとフィードを読み直す（投稿したあと「フィードで見る」で、いま投稿した切り抜きを先頭に出す）
    @State private var feedVersion = 0
    @State private var postPath = NavigationPath()
    @State private var collectionPath = NavigationPath()
    @ObservedObject private var prefs = Prefs.shared
    @ObservedObject private var chrome = NavChrome.shared
    @State private var keyboard = false
    /// 更新して初めて開いたとき、一度だけ出す
    @State private var release: Release?

    var body: some View {
        ZStack(alignment: .bottom) {
            ZStack {
                page(.feed) {
                    // 上に別の画面を出している間は、フィードの音を止める
                    FeedView(onScreen: tab == .feed && !posting && opened == nil && openedSong == nil && !guideOpen,
                             arrived: arrived, arriving: arriving).id(feedVersion)
                }
                page(.explore) { NavigationStack { ExploreView().settingsDestinations() } }
                page(.ranking) { NavigationStack { RankingView().settingsDestinations() } }
                page(.collection) { NavigationStack(path: $collectionPath) { CollectionView().settingsDestinations() } }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .belowWindowButtons()

            // 文字を打つ間はキーボードの上に持ち上げず、隠す
            if !chrome.hidden && !keyboard {
                BottomNav(tab: $tab, ringed: prefs.invitesCut && tab == .feed) { go(.post) }
                    .padding(.horizontal, 12)
                    .padding(.bottom, 4)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .accessibilityHidden(guideOpen)
        .overlay {
            if guideOpen {
                Guide { closeGuide() }.transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.2), value: guideOpen)
        .sheet(item: $release) { ReleaseSheet(release: $0) }
        .onAppear(perform: showRelease)
        .fullScreenCover(isPresented: $posting) {
            NavigationStack(path: $postPath) { PostView() }
                .belowWindowButtons()
                .environment(\.replying, replying)
                .environment(\.navigate, go)
        }
        .sheet(item: $opened) { o in
            NavigationStack {
                SongView(songId: o.songId, clip: (o.start, o.end), video: o.youtubeId)
                    .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            }
            .environment(\.navigate, go)
        }
        .sheet(item: $openedSong) { o in
            NavigationStack {
                Group {
                    if o.arrived { SongDetailView(songId: o.id) } else { SongView(songId: o.id) }
                }
                .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            }
            .environment(\.navigate, go)
        }
        .onOpenURL { url in
            switch SharedLink(url) {
            case .clip(let id): receiveClip(id); return
            case .song(let id): openedSong = OpenedSong(id: id, arrived: true); return
            case nil: break
            }
            guard url.scheme == "cool" else { return }
            if url.host() == "post" { go(.post); return }
            if url.host() == "me" { tab = .collection; return }
            if url.host() == "ranking" { tab = .ranking; return }
            if url.host() == "songs", url.lastPathComponent.allSatisfy(\.isNumber) { openedSong = OpenedSong(id: url.lastPathComponent); return }
            guard url.host() == "c", let id = Int(url.lastPathComponent) else { return }
            openClip(id)
        }
        .environment(\.navigate, go)
        // ログインの状態と、付けたリアクションの印をサーバーにそろえる
        .task { await AuthStore.shared.refresh() }
        .task {
            Track.send(.visit, detail: "app")
            ReviewPrompt.opened()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active {
                ReviewPrompt.opened()
                Task { await AuthStore.shared.refreshOnReturn() }
            } else {
                Track.flush()
            }
        }
        .onChange(of: tab) { _, t in visited.insert(t) }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillShowNotification)) { _ in keyboard = true }
        .onReceive(NotificationCenter.default.publisher(for: UIResponder.keyboardWillHideNotification)) { _ in keyboard = false }
    }

    @ViewBuilder private func page<V: View>(_ t: Tab, @ViewBuilder _ content: () -> V) -> some View {
        if visited.contains(t) || tab == t {
            let on = tab == t
            content()
                .opacity(on ? 1 : 0)
                .allowsHitTesting(on)
                .accessibilityHidden(!on)
                .environment(\.tabActive, on)
        }
    }

    /// 切り抜きを、上に重ねて開く（ウィジェットから）
    private func openClip(_ id: Int) {
        Task {
            guard let r = try? await API.moment(id) else { return }
            Track.send(.share_open, momentId: r.moment.id, songId: r.song.id)
            opened = OpenedClip(id: id, songId: r.song.id, start: r.moment.seconds, end: r.moment.endSeconds, youtubeId: r.moment.youtubeId)
        }
    }

    /// 友だちなどから届いた切り抜きを、フィードの中で開く。消された切り抜きなら、いつものフィードを出す
    private func receiveClip(_ id: Int) {
        opened = nil
        openedSong = nil
        posting = false
        tab = .feed
        arriving = true
        receiving?.cancel()
        receiving = Task {
            let r = try? await API.moment(id)
            // 読んでいる間に別のリンクが届いたら、あとの1つに任せる
            guard !Task.isCancelled else { return }
            if let r {
                Track.send(.share_open, momentId: r.moment.id, songId: r.song.id)
                arrived = ArrivedClip(m: FeedMoment(r.moment, song: r.song))
            }
            arriving = false
        }
    }

    private var guideOpen: Bool { prefs.guiding }

    private func closeGuide() {
        prefs.guiding = false
        // 自分でガイドを読んだ人には、フィードの案内を続けて出さない
        prefs.onboarded = true
    }

    /// 前から使っている人が更新して初めて開いたとき
    private func showRelease() {
        // 初めての人には、入れた版の「新しくなりました」は出さない
        guard prefs.onboarded else {
            prefs.releaseSeen = Release.current
            return
        }
        guard prefs.releaseSeen != Release.current, let r = Release.latest else { return }
        prefs.releaseSeen = Release.current
        release = r
    }

    /// フィードで✂へ誘われて開いたら、フィードの案内はそこで終わり
    private func endInvite() {
        guard prefs.invitesCut else { return }
        prefs.tour.end()
        prefs.onboarded = true
    }

    /// 画面の奥からほかのタブや切り抜く画面へ移る
    private func go(_ route: AppRoute) {
        opened = nil
        openedSong = nil
        switch route {
        case .feed:
            posting = false
            tab = .feed
            // 投稿したばかりの切り抜きが先頭に来るように、届いた切り抜きは外す
            arrived = nil
            feedVersion += 1
        case .account:
            posting = false
            tab = .collection
            collectionPath = NavigationPath([AppScreen.settings])
        case .post, .reply:
            replying = route == .reply
            endInvite()
            // 切り抜く画面の奥にいるときは、曲を選ぶところまで戻す
            postPath = NavigationPath()
            posting = true
        }
    }
}

enum AppRoute { case feed, post, reply, account }

/// 下のメニューを隠している画面（曲のページは下のパネルが画面の下まで来る）。見えているタブの画面だけが隠す
@MainActor
final class NavChrome: ObservableObject {
    static let shared = NavChrome()
    @Published private(set) var hidden = false
    private var keys: Set<UUID> = []

    func hide(_ key: UUID, _ on: Bool) {
        if on { keys.insert(key) } else { keys.remove(key) }
        let next = !keys.isEmpty
        if next != hidden { withAnimation(.easeOut(duration: 0.2)) { hidden = next } }
    }
}

private struct NavigateKey: EnvironmentKey {
    static let defaultValue: (AppRoute) -> Void = { _ in }
}

private struct ReplyingKey: EnvironmentKey {
    static let defaultValue = false
}

private struct TabActiveKey: EnvironmentKey {
    static let defaultValue = true
}

extension EnvironmentValues {
    var navigate: (AppRoute) -> Void {
        get { self[NavigateKey.self] }
        set { self[NavigateKey.self] = newValue }
    }

    /// お返しの途中か。切り抜いたあとに、送るボタンをいちばん大きく出す
    var replying: Bool {
        get { self[ReplyingKey.self] }
        set { self[ReplyingKey.self] = newValue }
    }

    /// そのタブが見えているか。見えるようになったら、前に読んだ一覧を出したまま裏で読み直す
    var tabActive: Bool {
        get { self[TabActiveKey.self] }
        set { self[TabActiveKey.self] = newValue }
    }
}

struct OpenedSong: Identifiable {
    let id: String
    /// 共有されたリンクから開いた
    var arrived = false
}

struct OpenedClip: Identifiable {
    let id: Int
    let songId: String
    let start: Double
    let end: Double
    let youtubeId: String?
}

/// 下のメニュー（独自）。高さ56、真ん中の「切り抜く」は62の丸。アイコンは SF Symbols
struct BottomNav: View {
    @Binding var tab: Tab
    /// ✂を囲んで、押すところを示す
    var ringed = false
    var onCut: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            item(.feed, "フィード", "dot.radiowaves.left.and.right")
            item(.explore, "曲を探す", "magnifyingglass")
            Button(action: onCut) {
                VStack(spacing: 1) {
                    Image(systemName: "scissors").font(.system(size: 18, weight: .bold))
                    Text("切り抜く").font(AppFont.jp(10))
                }
                .foregroundStyle(Color.ink)
                .frame(width: 62, height: 62)
                .background(Color.sun, in: Circle())
                .shadow(color: .black.opacity(0.1), radius: 6, y: 3)
                .tourRing(ringed)
            }
            .buttonStyle(.plain)
            .offset(y: -14)
            .frame(maxWidth: .infinity)
            .accessibilityLabel("切り抜く")
            item(.ranking, "ランキング", "chart.bar")
            item(.collection, "コレクション", "square.grid.2x2")
        }
        .frame(height: 56)
        .background(.white.opacity(0.95), in: Capsule())
        .shadow(color: .black.opacity(0.07), radius: 10, y: 2)
        .coolHaptic(trigger: tab)
    }

    private func item(_ t: Tab, _ label: String, _ icon: String) -> some View {
        Button { tab = t } label: {
            VStack(spacing: 3) {
                Image(systemName: icon).font(.system(size: 17, weight: .semibold))
                Text(label).font(AppFont.jp(10))
            }
            .foregroundStyle(tab == t ? Color.skyInk : Color.sub)
            .frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(tab == t ? .isSelected : [])
    }
}

struct PlaceholderView: View {
    let title: String
    var body: some View {
        ZStack {
            SkyBackground()
            VStack(spacing: 12) {
                LogoDisc(size: 90, arc: true, spin: true)
                Text(title).font(AppFont.jp(22))
            }
        }
    }
}
