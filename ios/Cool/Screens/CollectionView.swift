import SwiftUI
import UniformTypeIdentifiers
import WidgetKit

/// コレクション：レコード棚。棚（クレート）をめくって、押した盤をプレーヤーに乗せて聴く
struct CollectionView: View {
    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.tabActive) private var tabActive
    @Environment(\.navigate) private var navigate
    @Environment(\.accessibilityReduceMotion) private var still
    @Namespace private var ns
    @StateObject private var player = PlayerController(publishesTime: false)

    @State private var me: API.MeResponse?
    @State private var error: String?
    /// 0 反応した 1 切り抜いた
    @State private var tab = 0
    /// 棚の真ん中の盤
    @State private var focus: String?
    /// プレーヤーに乗っている盤
    @State private var onDeck: Rec?
    @State private var armDown = false
    @State private var showTracks = false
    /// 乗せた盤の、いま流している切り抜き（収録曲の何番目か）
    @State private var track = 0
    /// 盤を押して止めた
    @State private var paused = false
    @State private var spinBase = 0.0
    @State private var spinStart: Date?
    @State private var putting: Task<Void, Never>?
    @State private var deleting: API.MeMoment?
    @State private var deleteError: String?
    @State private var width: CGFloat = 400
    /// 見せ方。false プレーヤー（ターンテーブルと棚）、true 棚に並べる
    @State private var wall = false
    /// 棚に並べたジャケットが立ち上がったか
    @State private var risen = false
    /// 自分の棚。ログインしていなければ nil（棚の見せ方には、作る代わりにログインの案内を出す）
    @State private var shelves: [API.Shelf]?
    /// 持ち上げているジャケット。from は自分の棚の id（月の棚からなら nil）
    @State private var dragging: Dragging?
    /// 指が乗っている自分の棚（棚板を光らせる）
    @State private var target: String?
    /// 持ち上げたとき・置いたときに増やす（軽く震わせる）
    @State private var lifted = 0
    @State private var dropped = 0
    @State private var naming: Naming?
    @State private var nameText = ""
    @State private var removingShelf: API.Shelf?
    @State private var shelfError: String?

    struct Dragging: Equatable {
        let song: Song
        let from: String?
    }

    enum Naming: Identifiable {
        case new
        case rename(API.Shelf)
        var id: String { if case .rename(let s) = self { return s.id } else { return "new" } }
    }
    private let now = Date.now

    /// 1つの月の、1曲ぶんの盤
    struct Rec: Identifiable, Equatable {
        let id: String
        let song: Song
        var moments: [API.MeMoment]
        let month: Int
        /// 自分の棚の盤なら、その棚
        var shelfId: String? = nil
        var shelfName: String? = nil

        /// 仕切り札で区切るまとまり（月か、自分の棚）
        var group: String { shelfId.map { "shelf:\($0)" } ?? "month:\(month)" }

        /// 盤の黄色い弧に出す区間。いちばんリアクションを押した切り抜き（同じなら前の区間）
        var top: API.MeMoment {
            moments.dropFirst().reduce(moments[0]) { ($1.kinds?.count ?? 0) > ($0.kinds?.count ?? 0) ? $1 : $0 }
        }

        static func == (a: Rec, b: Rec) -> Bool { a.id == b.id && a.moments.map(\.id) == b.moments.map(\.id) }
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            ScrollView {
                VStack(spacing: 0) {
                    account
                    if wall {
                        if me != nil, error == nil, !recs.isEmpty {
                            shelfWall.transition(.opacity)
                        } else {
                            crateBar.padding(.top, 14)
                            if me != nil { emptyCrate }
                        }
                    } else {
                    deck.padding(.top, 6)
                    if showTracks, let r = onDeck {
                        tracks(r).transition(still ? .opacity : .move(edge: .bottom).combined(with: .opacity))
                    } else if let error {
                        LoadFailed(message: error) { await load() }.padding(.top, 30)
                    } else if me == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    } else if crateList.isEmpty {
                        crateBar.padding(.top, 14)
                        emptyCrate
                    } else {
                        crate
                        caption
                    }
                    }
                }
                .padding(.bottom, 110)
            }
            // 見せ方を替えたら、いちばん上から
            .id(wall)
            .scrollIndicators(.hidden)
        }
        .background { WarmBackground() }
        .foregroundStyle(Color.ink)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .navigationDestination(for: RankRoute.self) { r in
            SongDetailView(songId: r.songId, clip: r.start.flatMap { s in r.end.map { (s, $0) } }, video: r.youtubeId)
        }
        .coolHaptic(.impact(weight: .light), trigger: lifted)
        .coolHaptic(.impact(weight: .medium), trigger: dropped)
        .alert(naming.map { if case .rename = $0 { return "棚の名前を変える" } else { return "棚を作る" } } ?? "", isPresented: Binding(get: { naming != nil }, set: { if !$0 { naming = nil } })) {
            TextField("例：ドライブ用", text: $nameText)
            Button(naming.map { if case .rename = $0 { return "変える" } else { return "作る" } } ?? "") { saveName() }
            Button("やめる", role: .cancel) { naming = nil }
        } message: {
            Text("\(API.shelfNameMax)文字まで")
        }
        .confirmationDialog(removingShelf.map { "「\($0.name)」の棚を消しますか？" } ?? "", isPresented: Binding(get: { removingShelf != nil }, set: { if !$0 { removingShelf = nil } }), titleVisibility: .visible) {
            Button("棚を消す", role: .destructive) { if let s = removingShelf { Task { await deleteShelf(s) } } }
            Button("やめる", role: .cancel) {}
        } message: {
            Text("中のジャケットは、月の棚に残ります。")
        }
        .alert("切り抜きを削除できませんでした", isPresented: Binding(get: { deleteError != nil }, set: { if !$0 { deleteError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(deleteError ?? "")
        }
        .alert("棚を保存できませんでした", isPresented: Binding(get: { shelfError != nil }, set: { if !$0 { shelfError = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(shelfError ?? "")
        }
        .confirmationDialog("この切り抜きを削除しますか？", isPresented: Binding(get: { deleting != nil }, set: { if !$0 { deleting = nil } }), titleVisibility: .visible) {
            Button("削除", role: .destructive) { if let m = deleting { Task { await remove(m) } } }
            Button("やめる", role: .cancel) {}
        }
        .task { await load() }
        .onChange(of: tabActive) { _, on in
            if on { Task { await load() } } else { stop() }
        }
        .onDisappear { stop() }
        .onChange(of: auth.user) { Task { await load() } }
        .onChange(of: auth.deletion) { Task { await load() } }
        .onChange(of: tab) { focus = (recs.first ?? crateList.first)?.id }
        .onChange(of: spinning) { _, on in
            if on {
                spinStart = .now
            } else if let s = spinStart {
                spinBase += Date.now.timeIntervalSince(s) * Self.degreesPerSecond
                spinStart = nil
            }
        }
        // 1つの区間を流し終えたら、次の収録曲へ
        .onChange(of: player.loopEnds) {
            guard let r = onDeck, r.moments.count > 1 else { return }
            play(r, (track + 1) % r.moments.count)
        }
    }

    /// 前に読んだ分は出したまま読み直す。ログインの状態も同じ1回の読み込みでそろえる
    private func load() async {
        do {
            let r = try await auth.loadMe()
            me = r
            error = nil
            await loadShelves(signedIn: r.user != nil)
            if focus == nil || !crateList.contains(where: { $0.id == focus }) { focus = (recs.first ?? crateList.first)?.id }
        } catch {
            if !Task.isCancelled, me == nil { self.error = error.localizedDescription }
        }
    }

    /// 画面の幅に合わせてプレーヤーを縮める（試作は 412 の幅で作った）
    private var k: CGFloat { min(1, (width - 28) / 384) }

    // MARK: 上

    private var header: some View {
        HStack(alignment: .center) {
            Text("コレクション").font(AppFont.jp(26)).accessibilityAddTraits(.isHeader)
            Spacer()
            modeSwitch
            AccountButton()
        }
        .padding(.leading, 16).padding(.trailing, 10).padding(.top, 4)
    }

    /// 見せ方：プレーヤーで聴く／棚に並べる
    private var modeSwitch: some View {
        HStack(spacing: 2) {
            ForEach([(false, "opticaldisc", "プレーヤー"), (true, "square.grid.3x3.fill", "棚")], id: \.0) { w, icon, label in
                Button { show(wall: w) } label: {
                    Image(systemName: icon).font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(wall == w ? .white : Color.ink)
                        .frame(width: 38, height: 30)
                        .background(wall == w ? Color.ink : .clear, in: Capsule())
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(label)
                .accessibilityAddTraits(wall == w ? .isSelected : [])
            }
        }
        .padding(3)
        .background(.white.opacity(0.85), in: Capsule())
        .padding(.trailing, 4)
        .coolHaptic(.selection, trigger: wall)
    }

    /// ログインしていなければログインを、削除を申し込んでいれば取り消しを、いちばん上に出す
    @ViewBuilder private var account: some View {
        if auth.user == nil {
            Card { LoginForm() }.padding(.horizontal, 14).padding(.bottom, 10)
        } else if let d = auth.deletion {
            Card { DeletionNotice(purgeAt: d.purgeAt) }.padding(.horizontal, 14).padding(.bottom, 10)
        }
    }

    // MARK: プレーヤー（ターンテーブル）。左に盤、右にトーンアーム、右上に今月の反応

    private static let degreesPerSecond = 200.0
    private var spinning: Bool { onDeck != nil && armDown && !paused && !still && !player.failed }

    private func angle(_ date: Date) -> Double {
        spinBase + (spinStart.map { date.timeIntervalSince($0) } ?? 0) * Self.degreesPerSecond
    }

    private var deck: some View {
        ZStack(alignment: .topLeading) {
            RoundedRectangle(cornerRadius: 30, style: .continuous)
                .fill(LinearGradient(colors: [Color(hex: 0x323B47), Color(hex: 0x232A33)], startPoint: .top, endPoint: .bottom))
                .shadow(color: .black.opacity(0.25), radius: 14, y: 8)
            HStack(spacing: 0) {
                ZStack {
                    // プラッター
                    Circle().fill(Color(hex: 0x1A2028)).frame(width: 206 * k, height: 206 * k)
                    Circle().stroke(Color.white.opacity(0.06), lineWidth: 1).frame(width: 196 * k, height: 196 * k)
                    if let r = onDeck {
                        TimelineView(.animation(paused: !spinning)) { ctx in
                            Vinyl(song: r.song, start: r.top.seconds, end: r.top.endSeconds, size: 192 * k)
                                .rotationEffect(.degrees(angle(ctx.date)))
                        }
                        .matchedGeometryEffect(id: "disc\(r.id)", in: ns)
                        .onTapGesture { togglePause() }
                        .accessibilityElement()
                        .accessibilityLabel("\(r.song.title) を再生中")
                        .accessibilityValue(paused ? "止めています" : "流しています")
                        .accessibilityAddTraits(.isButton)
                        .accessibilityHint("押すと止める・流す")
                        Circle().fill(Color(hex: 0x9AA5AF)).frame(width: 10, height: 10).allowsHitTesting(false)
                    } else {
                        // 何も乗っていないとき：アイコンの円盤がゆっくり回る
                        LogoDisc(size: 176 * k, arc: true, spin: !still).accessibilityHidden(true)
                    }
                }
                .frame(width: 226 * k, height: 236 * k)
                TonearmStand(down: armDown)
                    .scaleEffect(k, anchor: .topLeading)
                    .frame(width: 70 * k, height: 220 * k, alignment: .topLeading)
                    .padding(.top, 34 * k)
                    .frame(maxHeight: .infinity, alignment: .top)
                Spacer(minLength: 0)
            }
            .padding(.leading, 8)
            monthStats
                .frame(maxWidth: .infinity, alignment: .topTrailing)
                .padding(16)
        }
        .frame(height: 236 * k)
        .padding(.horizontal, 14)
    }

    private func monthKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month], from: d)
        return "\(c.year ?? 0)-\(c.month ?? 0)"
    }

    private func when(_ m: API.MeMoment) -> Date? { parseDate(m.at ?? m.createdAt ?? "") }

    /// 今月の反応の数と、4つのリアクションの内訳
    private var monthStats: some View {
        let key = monthKey(now)
        let reacted = (me?.reacted ?? []).filter { when($0).map(monthKey) == key }
        let rx = Dictionary(grouping: reacted.flatMap { $0.kinds ?? [] }, by: { $0 }).mapValues(\.count)
        let month = Calendar.current.component(.month, from: now)
        return VStack(alignment: .trailing, spacing: 6) {
            VStack(alignment: .trailing, spacing: 0) {
                Text("\(month)月").font(AppFont.jp(10)).foregroundStyle(.white.opacity(0.6))
                Text("\(reacted.count)").font(AppFont.num(24)).foregroundStyle(.white)
                Text("反応した").font(AppFont.jp(10)).foregroundStyle(.white.opacity(0.6))
            }
            .padding(.bottom, 4)
            ForEach(Reaction.allCases) { r in
                HStack(spacing: 4) {
                    Image(systemName: r.symbol).font(.system(size: 10, weight: .bold))
                    Text("\(rx[r] ?? 0)").font(AppFont.num(12))
                }
                .foregroundStyle(r.bg)
            }
        }
        .accessibilityElement()
        .accessibilityLabel("\(month)月 \(reacted.count)件に反応。" + Reaction.allCases.map { "\($0.label) \(rx[$0] ?? 0)" }.joined(separator: "、"))
    }

    // MARK: 棚（クレート）。横になぞると、ジャケットが傾きながらめくれる

    /// 新しい月から順に、月ごと・曲ごとに1枚の盤にまとめる
    private var recs: [Rec] {
        let list = (tab == 0 ? me?.reacted : me?.mine) ?? []
        var out: [Rec] = []
        for m in list {
            let d = when(m) ?? now
            let id = "\(monthKey(d)):\(m.song.id)"
            if let i = out.firstIndex(where: { $0.id == id }) {
                out[i].moments.append(m)
            } else {
                out.append(Rec(id: id, song: m.song, moments: [m], month: Calendar.current.component(.month, from: d)))
            }
        }
        // 収録曲は曲の頭から順に（A1 がいちばん前の区間）
        return out.map { r in var r = r; r.moments.sort { $0.seconds < $1.seconds }; return r }
    }

    private var focused: Rec? { crateList.first { $0.id == focus } }

    /// この曲の自分の切り抜きと反応（反応したもの・切り抜いたものの両方から。区間の頭から順に）
    private func moments(of song: Song) -> [API.MeMoment] {
        var seen = Set<Int>()
        return ((me?.reacted ?? []) + (me?.mine ?? []))
            .filter { $0.song.id == song.id && seen.insert($0.id).inserted }
            .sorted { $0.seconds < $1.seconds }
    }

    /// 自分の棚の盤。切り抜きも反応もなくなった曲は出さない
    private var shelfRecs: [Rec] {
        (shelves ?? []).flatMap { sh in
            sh.songs.compactMap { s -> Rec? in
                let ms = moments(of: s)
                guard !ms.isEmpty else { return nil }
                return Rec(id: "shelf:\(sh.id):\(s.id)", song: s, moments: ms, month: 0, shelfId: sh.id, shelfName: sh.name)
            }
        }
    }

    /// 棚（クレート）に並べる順：自分の棚（棚の名前の札で区切る）→ 新しい月から
    private var crateList: [Rec] { shelfRecs + recs }

    private var crateBar: some View {
        HStack {
            CoolSeg(items: ["反応した", "切り抜いた"], on: $tab)
            Spacer()
            Text("\(crateList.count)枚").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
        }
        .padding(.horizontal, 16)
    }

    private var crate: some View {
        let list = crateList
        return VStack(spacing: 10) {
            crateBar
            ScrollView(.horizontal) {
                LazyHStack(spacing: -34) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { i, r in
                        if i == 0 || list[i - 1].group != r.group {
                            Group {
                                if let name = r.shelfName { NameDivider(name: name) } else { MonthDivider(month: r.month) }
                            }
                            .padding(.leading, i == 0 ? 0 : 34).padding(.trailing, 40).padding(.top, 12)
                        }
                        sleeve(r)
                            .scrollTransition(.interactive, axis: .horizontal) { content, phase in
                                content
                                    .rotation3DEffect(.degrees(still ? 0 : phase.value * -48), axis: (0, 1, 0), perspective: 0.5)
                                    .scaleEffect(still ? 1 : 1 - abs(phase.value) * 0.16)
                                    .opacity(1 - abs(phase.value) * 0.25)
                            }
                    }
                }
                .scrollTargetLayout()
            }
            .contentMargins(.horizontal, max(16, (width - 186) / 2), for: .scrollContent)
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition(id: $focus)
            .scrollIndicators(.hidden)
            .frame(height: 190)
            .coolHaptic(.selection, trigger: focus)
        }
        .padding(.top, 14)
    }

    /// ジャケット（スリーブ）。うしろから盤がのぞき、真ん中の1枚は大きく引き出す
    private func sleeve(_ r: Rec) -> some View {
        let top = r.top
        return ZStack(alignment: .leading) {
            if onDeck?.id != r.id {
                Vinyl(song: r.song, start: top.seconds, end: top.endSeconds, size: 146)
                    .matchedGeometryEffect(id: "disc\(r.id)", in: ns)
                    .offset(x: focus == r.id ? 30 : 14)
            }
            AsyncImage(url: r.song.artwork(600)) { $0.resizable().scaledToFill() } placeholder: {
                Color.ink.overlay(Text(r.song.title).font(AppFont.jp(12)).foregroundStyle(.white.opacity(0.7)).padding(8))
            }
            .frame(width: 156, height: 156)
            .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(.white.opacity(0.5), lineWidth: 1))
            .shadow(color: .black.opacity(0.22), radius: 8, x: 2, y: 6)
            .overlay(alignment: .topTrailing) {
                if tab == 1 { MyCutTab().offset(x: -12, y: -20) }
            }
        }
        .frame(width: 186, height: 160, alignment: .leading)
        .padding(.top, 12)
        .zIndex(focus == r.id ? 1 : 0)
        .contentShape(Rectangle())
        .onTapGesture { put(r) }
        .accessibilityElement()
        .accessibilityLabel("\(r.song.title)、\(r.song.artistName)、\(tab == 0 ? "反応" : "切り抜き") \(r.moments.count)")
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("プレーヤーに乗せる")
        .accessibilityAction(named: "プレーヤーに乗せる") { put(r) }
    }

    private var caption: some View {
        VStack(spacing: 2) {
            if let r = focused {
                Text(r.song.title).font(AppFont.jp(24)).lineLimit(1)
                Text("\(r.song.artistName)・\(r.shelfName ?? (tab == 0 ? "反応" : "切り抜き")) \(r.moments.count)")
                    .font(AppFont.jp(14, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                Label("押してプレーヤーに乗せる", systemImage: "hand.tap")
                    .font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).padding(.top, 4)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, 16)
        .frame(height: 84)
        .animation(still ? nil : .easeOut(duration: 0.2), value: focus)
    }

    private var emptyCrate: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                ForEach(0..<3, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: 6)
                        .strokeBorder(Color.ink.opacity(0.25), style: StrokeStyle(lineWidth: 1.5, dash: [5, 5]))
                        .frame(width: 96, height: 96)
                }
            }
            .accessibilityHidden(true)
            .padding(.top, 22)
            Text("まだ棚は空っぽです").font(AppFont.jp(15))
            Text("フィードで札を押すと、その曲のレコードが届きます")
                .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).multilineTextAlignment(.center)
            Button { navigate(.feed) } label: {
                Label("フィードへ", systemImage: "dot.radiowaves.left.and.right").font(AppFont.jp(14))
                    .padding(.horizontal, 18).frame(height: 42).background(Color.sun, in: Capsule())
            }
            .buttonStyle(.plain)
            .padding(.top, 4)
        }
        .padding(.horizontal, 16)
        .frame(maxWidth: .infinity)
    }

    // MARK: 乗せたあと：曲名と「棚に戻す」、YouTube の埋め込み、この盤の収録曲＝この曲の切り抜き

    private func clipRoute(_ r: Rec) -> RankRoute {
        let m = r.moments[min(track, r.moments.count - 1)]
        return RankRoute(songId: r.song.id, start: m.seconds, end: m.endSeconds, youtubeId: vid(r, track))
    }

    private func vid(_ r: Rec, _ i: Int) -> String? {
        guard r.moments.indices.contains(i) else { return nil }
        return r.moments[i].youtubeId ?? r.song.youtubeId
    }

    private func tracks(_ r: Rec) -> some View {
        let videoWidth = width - 32
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center) {
                // 曲のページは、いま流している収録曲の動画と区間で開く（動画を選ぶ画面を出さず、区間の頭から流す）
                NavigationLink(value: clipRoute(r)) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(r.song.title).font(AppFont.jp(26)).lineLimit(1)
                        Text(r.song.artistName).font(AppFont.jp(14, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityHint("曲のページを開く")
                Spacer(minLength: 8)
                Button { back() } label: {
                    Label("棚に戻す", systemImage: "arrow.uturn.down").font(AppFont.jp(12))
                        .padding(.horizontal, 12).frame(height: 32).background(.white.opacity(0.85), in: Capsule())
                        .frame(minHeight: 44)
                }
                .buttonStyle(.plain)
            }
            // 音は YouTube の埋め込みから流す。決まりで隠せないので、収録曲の上に 200×200 以上で出す
            Group {
                if player.failed {
                    // 埋め込みの上には何も重ねない（YouTube の決まり）。流せないときは、プレーヤーを外して入れ替える
                    Text("この動画は流せません").font(AppFont.jp(13)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.ink)
                } else if let v = vid(r, track) {
                    let m = r.moments[track]
                    // 盤ごとに作り直す。同じ曲の別の月の盤は動画が同じなので、動画だけで見分けると前の盤の区間のまま流れる
                    YouTubePlayer(videoId: v, start: m.seconds, loop: (m.seconds, m.endSeconds), controller: player)
                        .id("\(r.id)/\(v)")
                } else {
                    Text("この切り抜きには動画がありません").font(AppFont.jp(13)).foregroundStyle(.white)
                        .frame(maxWidth: .infinity, maxHeight: .infinity).background(Color.ink)
                }
            }
            .frame(width: videoWidth, height: max(200, videoWidth * 9 / 16))
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            VStack(alignment: .leading, spacing: 6) {
                Text("収録曲").font(AppFont.jp(13)).foregroundStyle(Color.sub).padding(.leading, 4)
                VStack(spacing: 0) {
                    ForEach(Array(r.moments.enumerated()), id: \.element.id) { i, m in
                        if i > 0 { Divider().padding(.leading, 52) }
                        trackRow(r, i, m)
                    }
                }
                .background(.white, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            }
        }
        .padding(.horizontal, 16).padding(.top, 16)
    }

    /// A1・A2…と、6曲ごとに B 面へ
    private func side(_ i: Int) -> String {
        let letters = Array("ABCDEFGH")
        return "\(letters[min(i / 6, letters.count - 1)])\(i % 6 + 1)"
    }

    private func trackRow(_ r: Rec, _ i: Int, _ m: API.MeMoment) -> some View {
        let on = i == track
        // 「切り抜いた」を見ているときも、自分の棚の盤には反応しただけの切り抜きが入っている
        let mine = me?.mine.contains { $0.id == m.id } == true || Stores.token(m.id) != nil
        return Button { play(r, i) } label: {
            HStack(spacing: 10) {
                Text(side(i)).font(AppFont.num(12)).foregroundStyle(on ? Color.ink : Color.sub).frame(width: 30)
                Text("\(clock(m.seconds)) – \(clock(m.endSeconds))").font(AppFont.num(15)).lineLimit(1)
                if let kind = m.kind {
                    Text(kind.label).font(AppFont.jp(11)).lineLimit(1)
                        .padding(.horizontal, 8).frame(height: 20).background(Color.pale, in: Capsule())
                }
                Spacer(minLength: 4)
                if on {
                    Image(systemName: "waveform").font(.system(size: 14, weight: .bold)).foregroundStyle(Color.skyInk)
                        .symbolEffect(.variableColor.iterative, options: .repeating, isActive: !still && !paused)
                }
                ForEach(m.kinds ?? []) { rx in
                    Image(systemName: rx.symbol).font(.system(size: 11, weight: .bold)).foregroundStyle(rx.fg)
                        .frame(width: 26, height: 26).background(rx.bg, in: Circle())
                }
            }
            .padding(.horizontal, 12).frame(height: 50)
            .background(on ? Color.sun.opacity(0.18) : .clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .contextMenu {
            if mine {
                Button(role: .destructive) { deleting = m } label: { Label("削除", systemImage: "trash") }
            }
        }
        .accessibilityElement()
        .accessibilityLabel(momentLabel(m, at: i))
        .accessibilityValue(on ? "流しています" : "")
        .accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
        .accessibilityHint("この区間を流す")
    }

    // 読み上げの文。1つの式にすると型チェックが終わらないので分けて組み立てる
    private func momentLabel(_ m: API.MeMoment, at i: Int) -> String {
        var text = "\(side(i))、\(clock(m.seconds))から\(clock(m.endSeconds))、\(m.kind?.label ?? "")"
        let kinds: [String] = (m.kinds ?? []).map(\.label)
        if !kinds.isEmpty {
            text += "、" + kinds.joined(separator: "・")
        }
        return text
    }

    // MARK: 棚に並べる：月ごとに木の棚板、1段4枚。押すとプレーヤーに切り替わって乗る

    private var shelfWall: some View {
        // 新しい月から順に、続いている同じ月を1つの棚にまとめる
        var months: [(month: Int, recs: [Rec])] = []
        for r in recs {
            if months.last?.month == r.month { months[months.count - 1].recs.append(r) } else { months.append((r.month, [r])) }
        }
        let mine = shelfRecs
        var order = mine.count
        let rows: [(month: Int, count: Int, rows: [[(Int, Rec)]])] = months.map { m in
            let numbered = m.recs.map { r -> (Int, Rec) in defer { order += 1 }; return (order, r) }
            return (m.month, m.recs.count, stride(from: 0, to: numbered.count, by: 4).map { Array(numbered[$0..<min($0 + 4, numbered.count)]) })
        }
        let total = order
        // 左右の余白32と、すき間8が4つ（ジャケットの間に3つ、右はしの Spacer の前に1つ）。少なく数えると、狭い iPhone ではみ出す
        let item = min(92, (width - 32 - 32) / 4)
        return VStack(spacing: 14) {
            crateBar
            myShelves(mine, total: total, size: item)
            ForEach(Array(rows.enumerated()), id: \.offset) { _, m in
                VStack(alignment: .leading, spacing: 0) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(m.month)月").font(AppFont.jp(15))
                        Text("\(m.count)枚").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
                    }
                    .padding(.leading, 4).padding(.bottom, 8)
                    .accessibilityElement(children: .combine)
                    .accessibilityAddTraits(.isHeader)
                    ForEach(Array(m.rows.enumerated()), id: \.offset) { _, row in
                        HStack(alignment: .bottom, spacing: 8) {
                            ForEach(row, id: \.1.id) { i, r in
                                shelfItem(r, i, total: total, size: item)
                                    .onDrag { lift(r.song, from: nil) } preview: { liftPreview(r.song, size: item) }
                                    .accessibilityActions { putActions(r.song) }
                            }
                            Spacer(minLength: 0)
                        }
                        // 棚板
                        ShelfPlank().padding(.bottom, 10)
                    }
                }
                .padding(.horizontal, 16)
            }
        }
        .padding(.top, 14)
        // 自分の棚の外で指を離したとき：並べ替えの途中なら、その並びを保存して終える
        .onDrop(of: [.text], isTargeted: nil) { _ in
            if let from = dragging?.from { Task { await save(from) } }
            dragging = nil
            target = nil
            return false
        }
        .onAppear { rise() }
        .onDisappear { risen = false }
    }

    /// ジャケットのうしろから盤の頭がのぞく。少しずつ傾け、数はジャケットの下に
    private func shelfItem(_ r: Rec, _ i: Int, total: Int, size: CGFloat) -> some View {
        let top = r.top
        let tilt = Double((i * 7 + r.month * 3) % 5) - 2
        return VStack(spacing: 4) {
            ZStack(alignment: .top) {
                Vinyl(song: r.song, start: top.seconds, end: top.endSeconds, size: size * 0.92).offset(y: -size * 0.13)
                AsyncImage(url: r.song.artwork(300)) { $0.resizable().scaledToFill() } placeholder: {
                    Color.ink.overlay(Text(r.song.title).font(AppFont.jp(9)).foregroundStyle(.white.opacity(0.7)).lineLimit(3).padding(5))
                }
                    .frame(width: size * 0.97, height: size * 0.97)
                    .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                    .shadow(color: .black.opacity(0.2), radius: 4, x: 1, y: 3)
                    .overlay(alignment: .topTrailing) {
                        if tab == 1 { MyCutTab().scaleEffect(0.8, anchor: .bottomTrailing).offset(x: -4, y: -20) }
                    }
                    .offset(y: size * 0.1)
            }
            .frame(width: size, height: size * 1.15)
            Text(r.moments.count > 1 ? "×\(r.moments.count)" : " ").font(AppFont.num(10))
                .padding(.horizontal, 6).frame(height: 15)
                .background(r.moments.count >= 3 ? Color.sun : (r.moments.count > 1 ? .white : .clear), in: Capsule())
        }
        .rotationEffect(.degrees(still ? 0 : tilt))
        // 下の段から順に、ばねで立ち上がる
        .offset(y: risen || still ? 0 : 40)
        .opacity(risen || still ? 1 : 0)
        .animation(still ? nil : .spring(response: 0.5, dampingFraction: 0.75).delay(Double(total - 1 - i) * 0.04), value: risen)
        .contentShape(Rectangle())
        .onTapGesture { pick(r) }
        .accessibilityElement()
        .accessibilityLabel("\(r.song.title)、\(r.song.artistName)、\(tab == 0 ? "反応" : "切り抜き") \(r.moments.count)")
        .accessibilityAddTraits(.isButton)
        .accessibilityHint("プレーヤーに乗せる")
    }

    // MARK: 自分の棚：名前を付けた棚。ジャケットを長押しで持ち上げ、ドラッグで置く・並べ替える

    @ViewBuilder private func myShelves(_ mine: [Rec], total: Int, size: CGFloat) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline) {
                Text("自分の棚").font(AppFont.jp(17)).accessibilityAddTraits(.isHeader)
                Spacer()
                if let shelves, shelves.count < API.shelvesMax {
                    Button {
                        nameText = ""
                        naming = .new
                    } label: {
                        Label("棚を作る", systemImage: "plus").font(AppFont.jp(13))
                            .padding(.horizontal, 14).frame(height: 34).background(Color.sun, in: Capsule())
                            .frame(minHeight: 44)
                    }
                    .buttonStyle(.plain)
                }
            }
            if let shelves {
                if shelves.isEmpty {
                    Text("「＋ 棚を作る」で名前を付けた棚（たとえば「ドライブ用」）を足して、下の月の棚からジャケットを長押しで持ち上げて置けます")
                        .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                }
                ForEach(shelves) { sh in
                    let items = mine.filter { $0.shelfId == sh.id }
                    let start = mine.firstIndex { $0.shelfId == sh.id } ?? 0
                    myShelf(sh, items: items, start: start, total: total, size: size)
                }
            } else if auth.user == nil {
                // 自分の棚はログインしている人だけ。ログインは上のカードから
                Label("ログインすると、ジャケットを並べて自分の棚を作れます", systemImage: "person.crop.circle")
                    .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            }
            Rectangle().fill(Color.ink.opacity(0.12)).frame(height: 1).padding(.top, 4).accessibilityHidden(true)
        }
        .padding(.horizontal, 16)
    }

    private func myShelf(_ sh: API.Shelf, items: [Rec], start: Int, total: Int, size: CGFloat) -> some View {
        let lit = target == sh.id
        let rows = stride(from: 0, to: max(1, items.count), by: 4).map { Array(items[min($0, items.count)..<min($0 + 4, items.count)]) }
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .center, spacing: 6) {
                Text(sh.name).font(AppFont.jp(15)).lineLimit(1)
                Text("\(items.count)枚").font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
                Spacer()
                Menu {
                    Button { nameText = sh.name; naming = .rename(sh) } label: { Label("名前を変える", systemImage: "pencil") }
                    Button(role: .destructive) { removingShelf = sh } label: { Label("棚を消す", systemImage: "trash") }
                } label: {
                    Image(systemName: "ellipsis").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink)
                        .frame(width: 44, height: 32)
                }
                .accessibilityLabel("\(sh.name)の棚のメニュー")
            }
            .padding(.leading, 4)
            .accessibilityElement(children: .contain)
            ForEach(Array(rows.enumerated()), id: \.offset) { ri, row in
                HStack(alignment: .bottom, spacing: 8) {
                    ForEach(Array(row.enumerated()), id: \.element.id) { ci, r in
                        shelfItem(r, start + ri * 4 + ci, total: total, size: size)
                            .onDrag { lift(r.song, from: sh.id) } preview: { liftPreview(r.song, size: size) }
                            .onDrop(of: [.text], delegate: ItemDrop(over: r.song.id, shelf: sh.id, enter: reorder, drop: dropOn))
                            .contextMenu {
                                Button(role: .destructive) { Task { await take(r.song, from: sh.id) } } label: { Label("この棚から外す", systemImage: "minus.circle") }
                            }
                            .accessibilityActions {
                                Button("この棚から外す") { Task { await take(r.song, from: sh.id) } }
                                putActions(r.song, except: sh.id)
                            }
                    }
                    // 置ける場所：空の棚と、4枚に満たない最後の段の右
                    if row.count < 4, ri == rows.count - 1 {
                        EmptySlot(size: size, lit: lit)
                    }
                    Spacer(minLength: 0)
                }
                .padding(.top, 8)
                ShelfPlank(lit: lit).padding(.bottom, 6)
            }
        }
        .contentShape(Rectangle())
        .onDrop(of: [.text], isTargeted: Binding(get: { target == sh.id }, set: { on in
            if on { target = sh.id } else if target == sh.id { target = nil }
        })) { _ in
            dropOn(sh.id, at: nil)
            return true
        }
        .animation(still ? nil : .spring(response: 0.35, dampingFraction: 0.8), value: lit)
    }

    /// 長押しで持ち上げたとき
    private func lift(_ song: Song, from: String?) -> NSItemProvider {
        dragging = Dragging(song: song, from: from)
        lifted += 1
        return NSItemProvider(object: song.id as NSString)
    }

    /// 持ち上げたジャケット：少し大きく、影を落とす
    private func liftPreview(_ song: Song, size: CGFloat) -> some View {
        AsyncImage(url: song.artwork(300)) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
            .frame(width: size * 1.1, height: size * 1.1)
            .clipShape(RoundedRectangle(cornerRadius: 5, style: .continuous))
            .shadow(color: .black.opacity(0.35), radius: 12, y: 8)
    }

    /// 読み上げでは、ドラッグの代わりに「〇〇に置く」
    @ViewBuilder private func putActions(_ song: Song, except: String? = nil) -> some View {
        ForEach((shelves ?? []).filter { $0.id != except }) { sh in
            Button("「\(sh.name)」に置く") { dragging = Dragging(song: song, from: except); dropOn(sh.id, at: nil) }
        }
    }

    /// 同じ棚の中で、ほかのジャケットの上へ来たら、その場所へ動かす（指を離す前から並びが変わる）
    private func reorder(_ shelfId: String, over songId: String) {
        guard let d = dragging, d.from == shelfId, d.song.id != songId,
              let i = shelves?.firstIndex(where: { $0.id == shelfId }),
              let from = shelves?[i].songs.firstIndex(where: { $0.id == d.song.id }),
              let to = shelves?[i].songs.firstIndex(where: { $0.id == songId }) else { return }
        withAnimation(still ? nil : .spring(response: 0.3, dampingFraction: 0.8)) {
            shelves?[i].songs.move(fromOffsets: IndexSet(integer: from), toOffset: to > from ? to + 1 : to)
        }
    }

    /// 指を離したところへ置く。月の棚からはコピー、ほかの自分の棚からは移す、同じ棚なら並びを保存
    private func dropOn(_ shelfId: String, at songId: String?) {
        guard let d = dragging, var list = shelves, let i = list.firstIndex(where: { $0.id == shelfId }) else { return }
        dragging = nil
        target = nil
        var changed: Set<String> = []
        if d.from == shelfId {
            changed.insert(shelfId)
        } else if !list[i].songs.contains(where: { $0.id == d.song.id }) {
            guard list[i].songs.count < API.shelfSongsMax else { shelfError = "1つの棚に置けるのは\(API.shelfSongsMax)枚までです"; return }
            let at = songId.flatMap { id in list[i].songs.firstIndex { $0.id == id } } ?? list[i].songs.count
            list[i].songs.insert(d.song, at: at)
            changed.insert(shelfId)
            if let from = d.from, let j = list.firstIndex(where: { $0.id == from }) {
                list[j].songs.removeAll { $0.id == d.song.id }
                changed.insert(from)
            }
        } else if let from = d.from, let j = list.firstIndex(where: { $0.id == from }) {
            // もう置いてある棚へ移したときは、元の棚から外すだけ
            list[j].songs.removeAll { $0.id == d.song.id }
            changed.insert(from)
        }
        withAnimation(still ? nil : .spring(response: 0.4, dampingFraction: 0.75)) { shelves = list }
        dropped += 1
        Task { for id in changed { await save(id) } }
    }

    private func take(_ song: Song, from shelfId: String) async {
        guard let i = shelves?.firstIndex(where: { $0.id == shelfId }) else { return }
        withAnimation(still ? nil : .spring(response: 0.4, dampingFraction: 0.8)) { shelves?[i].songs.removeAll { $0.id == song.id } }
        await save(shelfId)
    }

    /// 棚の中身と並びをサーバーへ。だめなら読み直して元に戻す
    private func save(_ shelfId: String) async {
        guard let sh = shelves?.first(where: { $0.id == shelfId }) else { return }
        do {
            _ = try await API.setShelfSongs(shelfId, sh.songs.map(\.id))
        } catch {
            shelfError = error.localizedDescription
            await loadShelves(signedIn: auth.user != nil)
        }
    }

    private func loadShelves(signedIn: Bool) async {
        guard signedIn else { shelves = nil; return }
        if let list = try? await API.shelves() { shelves = list }
    }

    private func saveName() {
        let name = String(nameText.trimmingCharacters(in: .whitespacesAndNewlines).prefix(API.shelfNameMax))
        let mode = naming
        naming = nil
        guard !name.isEmpty, let mode else { return }
        Task {
            do {
                switch mode {
                case .new:
                    let sh = try await API.createShelf(name)
                    withAnimation(still ? nil : .spring(response: 0.45, dampingFraction: 0.8)) { shelves = (shelves ?? []) + [sh] }
                case .rename(let old):
                    _ = try await API.renameShelf(old.id, name)
                    if let i = shelves?.firstIndex(where: { $0.id == old.id }) { shelves?[i].name = name }
                }
            } catch {
                shelfError = error.localizedDescription
            }
        }
    }

    private func deleteShelf(_ sh: API.Shelf) async {
        do {
            try await API.deleteShelf(sh.id)
            if onDeck?.shelfId == sh.id { back() }
            withAnimation(still ? nil : .spring(response: 0.4, dampingFraction: 0.85)) { shelves?.removeAll { $0.id == sh.id } }
        } catch {
            shelfError = error.localizedDescription
        }
    }

    private func rise() {
        risen = false
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(30))
            risen = true
        }
    }

    private func show(wall w: Bool) {
        guard w != wall else { return }
        if w { stop() }
        if still { wall = w } else { withAnimation(.spring(response: 0.5, dampingFraction: 0.85)) { wall = w } }
    }

    /// 棚で押した盤：プレーヤーに切り替えて、棚の真ん中に出してから乗せる
    private func pick(_ r: Rec) {
        if onDeck?.id == r.id {
            show(wall: false)
            if paused { togglePause() }
            return
        }
        let swap = onDeck != nil
        show(wall: false)
        if swap { back() }
        focus = r.id
        putting = Task { @MainActor in
            try? await Task.sleep(for: .seconds(swap ? 0.9 : 0.35))
            guard !Task.isCancelled else { return }
            put(r)
        }
    }

    // MARK: 動き

    /// 盤を抜き出してプレーヤーへ → アームが降りる → 回る → 切り抜きが流れる
    private func put(_ r: Rec) {
        guard onDeck == nil else { return }
        putting?.cancel()
        track = 0
        paused = false
        player.failed = false
        focus = r.id
        if still {
            onDeck = r; armDown = true; showTracks = true
            return
        }
        withAnimation(.spring(response: 0.55, dampingFraction: 0.82)) { onDeck = r }
        putting = Task { @MainActor in
            try? await Task.sleep(for: .seconds(0.45))
            guard !Task.isCancelled else { return }
            withAnimation(.easeInOut(duration: 0.5)) { armDown = true }
            try? await Task.sleep(for: .seconds(0.1))
            guard !Task.isCancelled else { return }
            withAnimation(.easeOut(duration: 0.35)) { showTracks = true }
        }
    }

    /// アームが上がって、盤が棚に戻る
    private func back() {
        putting?.cancel()
        if still {
            armDown = false; showTracks = false; onDeck = nil
            spinBase = 0; spinStart = nil
            return
        }
        withAnimation(.easeInOut(duration: 0.3)) { armDown = false; showTracks = false }
        putting = Task { @MainActor in
            try? await Task.sleep(for: .seconds(0.25))
            guard !Task.isCancelled else { return }
            withAnimation(.spring(response: 0.5, dampingFraction: 0.85)) { onDeck = nil }
            spinBase = 0
            spinStart = nil
        }
    }

    /// 収録曲の i 番目へ。同じ動画なら区間だけ替え、違う動画なら埋め込みを作り直す
    private func play(_ r: Rec, _ i: Int) {
        guard r.moments.indices.contains(i) else { return }
        let same = vid(r, track) == vid(r, i)
        track = i
        paused = false
        if player.failed {
            // 流せずにプレーヤーを外していたら、選んだ収録曲で作り直す
            player.failed = false
        } else if same {
            player.setLoop(r.moments[i].seconds, r.moments[i].endSeconds)
            player.release()
        }
    }

    private func togglePause() {
        paused.toggle()
        if paused { player.hold() } else { player.release() }
    }

    /// ほかのタブや画面へ移るときは止める。戻ったら盤を押すと流れる
    private func stop() {
        guard onDeck != nil, !paused else { return }
        paused = true
        player.hold()
    }

    private func remove(_ m: API.MeMoment) async {
        do {
            try await API.remove(m.id, token: Stores.token(m.id))
        } catch {
            // 画面ぜんぶの error に入れると、収録曲の間は見えず、盤を戻すと棚が消える
            deleteError = error.localizedDescription
            return
        }
        Stores.forgetToken(m.id)
        deleting = nil
        me?.reacted.removeAll { $0.id == m.id }
        me?.mine.removeAll { $0.id == m.id }
        if let r = onDeck {
            let left = r.moments.filter { $0.id != m.id }
            if left.isEmpty {
                back()
            } else {
                onDeck = Rec(id: r.id, song: r.song, moments: left, month: r.month)
                track = min(track, left.count - 1)
            }
        }
        WidgetCenter.shared.reloadAllTimelines()
    }
}

/// 背景：空の色に、下へいくほど棚の木目のような暖かい色
private struct WarmBackground: View {
    var body: some View {
        LinearGradient(colors: [.sky, .skyPale, Color(hex: 0xF4EDE3)], startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea()
    }
}

/// 自分の棚のジャケットの上で、持ち上げたジャケットを受ける
private struct ItemDrop: DropDelegate {
    let over: String
    let shelf: String
    let enter: (String, String) -> Void
    let drop: (String, String?) -> Void

    func dropEntered(info: DropInfo) { enter(shelf, over) }
    func dropUpdated(info: DropInfo) -> DropProposal? { DropProposal(operation: .move) }
    func performDrop(info: DropInfo) -> Bool {
        drop(shelf, over)
        return true
    }
}
