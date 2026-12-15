import SwiftUI
import WidgetKit

/// コレクション：レコード棚。棚（クレート）をめくって、押した盤の切り抜きを見る
struct CollectionView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var tokens = Stores.tokens
    @Environment(\.tabActive) private var tabActive
    @Environment(\.navigate) private var navigate
    @Environment(\.accessibilityReduceMotion) private var still

    @State private var me: API.MeResponse?
    @State private var error: String?
    /// 0 反応した 1 切り抜いた
    @State private var tab = 0
    /// 棚の真ん中の盤
    @State private var focus: String?
    @State private var selected: Rec?
    @State private var listen: SongRoute?
    @State private var width: CGFloat = 400
    private let now = Date.now

    /// 1つの月の、1曲ぶんの盤
    struct Rec: Identifiable, Equatable {
        let id: String
        let song: Song
        var moments: [API.MeMoment]
        let month: Int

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
                    deck.padding(.top, 6)
                    if let error {
                        Text(error).font(AppFont.jp(13)).foregroundStyle(.red).padding(.top, 30)
                    } else if me == nil {
                        ProgressView().frame(maxWidth: .infinity).padding(.top, 40)
                    } else if recs.isEmpty {
                        crateBar.padding(.top, 14)
                        emptyCrate
                    } else {
                        crate
                        caption
                    }
                }
                .padding(.bottom, 110)
            }
            .scrollIndicators(.hidden)
        }
        .background { WarmBackground() }
        .foregroundStyle(Color.ink)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .navigationDestination(item: $listen) { r in
            SongView(songId: r.songId, clip: r.start.map { ($0, r.end ?? $0 + 10) }, video: r.video)
        }
        .sheet(item: $selected) { s in
            detail(s)
                .presentationDetents([.medium])
                .presentationBackground(Color.paper)
                .presentationDragIndicator(.visible)
        }
        .task { await load() }
        .onChange(of: tabActive) { _, on in if on { Task { await load() } } }
        .onChange(of: auth.user) { Task { await load() } }
        .onChange(of: auth.deletion) { Task { await load() } }
        .onChange(of: tab) { focus = recs.first?.id }
    }

    /// 前に読んだ分は出したまま読み直す。ログインの状態も同じ1回の読み込みでそろえる
    private func load() async {
        do {
            let r = try await API.me()
            auth.apply(r)
            me = r
            error = nil
            if focus == nil || !recs.contains(where: { $0.id == focus }) { focus = recs.first?.id }
        } catch {
            if !Task.isCancelled, me == nil { self.error = error.localizedDescription }
        }
    }

    // MARK: 上

    private var header: some View {
        HStack(alignment: .center) {
            Text("コレクション").font(AppFont.jp(26)).accessibilityAddTraits(.isHeader)
            Spacer()
            AccountButton()
        }
        .padding(.leading, 16).padding(.trailing, 10).padding(.top, 4)
    }

    /// ログインしていなければログインを、削除を申し込んでいれば取り消しを、いちばん上に出す
    @ViewBuilder private var account: some View {
        if auth.user == nil {
            Card { LoginForm() }.padding(.horizontal, 14).padding(.bottom, 10)
        } else if let d = auth.deletion {
            Card { DeletionNotice(purgeAt: d.purgeAt) }.padding(.horizontal, 14).padding(.bottom, 10)
        }
    }

    /// 画面の幅に合わせてプレーヤーを縮める（試作は 412 の幅で作った）
    private var k: CGFloat { min(1, (width - 28) / 384) }

    // MARK: プレーヤー（ターンテーブル）。左に盤、右にトーンアーム、右上に今月の反応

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
                    // 何も乗っていないとき：cool のロゴの円盤がゆっくり回る
                    LogoDisc(size: 176 * k, arc: true, spin: !still).accessibilityHidden(true)
                }
                .frame(width: 226 * k, height: 236 * k)
                TonearmStand(down: false)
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

    private var focused: Rec? { recs.first { $0.id == focus } }

    private var crateBar: some View {
        HStack {
            CoolSeg(items: ["反応した", "切り抜いた"], on: $tab)
            Spacer()
            Text("\(recs.count)枚").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
        }
        .padding(.horizontal, 16)
    }

    private var crate: some View {
        let list = recs
        return VStack(spacing: 10) {
            crateBar
            ScrollView(.horizontal) {
                LazyHStack(spacing: -34) {
                    ForEach(Array(list.enumerated()), id: \.element.id) { i, r in
                        if i == 0 || list[i - 1].month != r.month {
                            MonthDivider(month: r.month).padding(.leading, i == 0 ? 0 : 34).padding(.trailing, 40).padding(.top, 12)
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
            Vinyl(song: r.song, start: top.seconds, end: top.endSeconds, size: 146)
                .offset(x: focus == r.id ? 30 : 14)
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
        .onTapGesture { selected = r }
        .accessibilityElement()
        .accessibilityLabel("\(r.song.title)、\(r.song.artistName)、\(tab == 0 ? "反応" : "切り抜き") \(r.moments.count)")
        .accessibilityAddTraits(.isButton)
    }

    private var caption: some View {
        VStack(spacing: 2) {
            if let r = focused {
                Text(r.song.title).font(AppFont.jp(24)).lineLimit(1)
                Text("\(r.song.artistName)・\(tab == 0 ? "反応" : "切り抜き") \(r.moments.count)")
                    .font(AppFont.jp(14, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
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

    // MARK: 選んだ盤

    private func detail(_ s: Rec) -> some View {
        let first = s.moments[0]
        let mine = Stores.token(first.id) != nil || (tab == 1 && auth.user != nil)
        return VStack(spacing: 14) {
            Dial(
                size: 170, length: s.song.length, start: first.seconds, end: first.endSeconds, art: s.song.artwork(600),
                others: s.moments.dropFirst().map { ($0.seconds, $0.endSeconds) }
            )
            VStack(spacing: 2) {
                Text(s.song.title).font(AppFont.jp(17)).lineLimit(1)
                Text("\(s.song.artistName)・\(s.moments.count)件").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            }
            if let body = first.body, !body.isEmpty {
                Text("「\(body)」").font(AppFont.jp(15))
            }
            HStack(spacing: 8) {
                Button {
                    selected = nil
                    listen = SongRoute(songId: s.song.id, video: first.youtubeId, start: first.seconds, end: first.endSeconds)
                } label: {
                    Text("\(clock(first.seconds)) から聴く")
                }
                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                Button("閉じる") { selected = nil }
                    .buttonStyle(PillButtonStyle())
                if mine {
                    MomentMenu(moment: first.moment, song: s.song, mine: true) { try await remove(first) }
                }
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity)
    }

    private func remove(_ m: API.MeMoment) async throws {
        try await API.remove(m.id, token: Stores.token(m.id))
        Stores.forgetToken(m.id)
        selected = nil
        me?.reacted.removeAll { $0.id == m.id }
        me?.mine.removeAll { $0.id == m.id }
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
