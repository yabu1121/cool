import SwiftUI
import WidgetKit

struct CollectionView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var agreements = Stores.agreements
    @ObservedObject private var tokens = Stores.tokens
    @State private var me: API.MeResponse?
    @State private var error: String?
    @State private var tab = 0
    @State private var selected: Shelf?
    @State private var listen: SongRoute?
    private let now = Date.now

    /// 1つの月の、1曲ぶんの切り抜き
    struct Shelf: Identifiable {
        let id: String
        let song: Song
        var moments: [API.MeMoment]
    }

    private struct Month: Identifiable {
        let id: String
        let label: String
        var shelves: [Shelf]
    }

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("コレクション").font(AppFont.jp(28))
                    account
                    if let me { summary(me) }
                    HStack(spacing: 2) {
                        seg("反応した", 0)
                        seg("切り抜いた", 1)
                    }
                    .padding(4)
                    .background(.white.opacity(0.85), in: Capsule())
                    shelves
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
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
        .onChange(of: auth.user) { Task { await load() } }
    }

    private func load() async {
        await auth.refresh()
        do {
            me = try await API.me()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    // MARK: アカウント

    @ViewBuilder private var account: some View {
        Card {
            if let u = auth.user {
                HStack(spacing: 12) {
                    AsyncImage(url: u.image.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                        .frame(width: 40, height: 40).clipShape(Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text(u.name).font(AppFont.jp(15)).lineLimit(1)
                        Text(u.email).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                    }
                    Spacer()
                    Button("ログアウト") { Task { await auth.signOut() } }
                        .buttonStyle(PillButtonStyle())
                }
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    Text("ログインすると、別の端末でもコレクションが見られます").font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
                    ConsentToggle()
                    let agreed = agreements.contains(Stores.terms) && agreements.contains(Stores.privacy)
                    Button { auth.signIn() } label: {
                        Label("Google でログイン", systemImage: "person.crop.circle").frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                    .disabled(auth.busy || !agreed)
                    .opacity(auth.busy || !agreed ? 0.5 : 1)
                    if let e = auth.error { Text(e).font(AppFont.jp(12)).foregroundStyle(.red) }
                }
            }
        }
    }

    // MARK: 今月のまとめ

    private func monthKey(_ d: Date) -> String {
        let c = Calendar.current.dateComponents([.year, .month], from: d)
        return "\(c.year ?? 0)-\(c.month ?? 0)"
    }

    private func when(_ m: API.MeMoment) -> Date? { parseDate(m.at ?? m.createdAt ?? "") }

    @ViewBuilder private func summary(_ me: API.MeResponse) -> some View {
        let key = monthKey(now)
        let reacted = me.reacted.filter { when($0).map(monthKey) == key }
        let mine = me.mine.filter { parseDate($0.createdAt ?? "").map(monthKey) == key }
        let topKind = Dictionary(grouping: reacted.compactMap(\.kind), by: { $0 }).max { $0.value.count < $1.value.count }?.key
        let rx = Dictionary(grouping: reacted.flatMap { $0.kinds ?? [] }, by: { $0 }).mapValues(\.count)
        let rxTotal = rx.values.reduce(0, +)
        Card {
            VStack(alignment: .leading, spacing: 12) {
                Text("\(Calendar.current.component(.month, from: now))月").font(AppFont.jp(15))
                HStack(alignment: .bottom) {
                    stat("\(reacted.count)", "反応した", num: true)
                    stat("\(mine.count)", "切り抜いた", num: true)
                    stat(topKind?.label ?? "—", "多かった種類", num: false)
                }
                if rxTotal > 0 {
                    GeometryReader { geo in
                        HStack(spacing: 0) {
                            ForEach(Reaction.allCases) { r in
                                r.bg.frame(width: geo.size.width * CGFloat(rx[r] ?? 0) / CGFloat(rxTotal))
                            }
                        }
                    }
                    .frame(height: 10)
                    .clipShape(Capsule())
                    .accessibilityElement()
                    .accessibilityLabel(Reaction.allCases.map { "\($0.label) \(rx[$0] ?? 0)" }.joined(separator: "、"))
                }
                if tab == 1, !me.mine.isEmpty {
                    let used = Kind.allCases.filter { k in me.mine.contains { $0.kind == k } }
                    Text("種類：\(used.map(\.label).joined(separator: "・"))").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                }
            }
        }
    }

    private func stat(_ value: String, _ label: String, num: Bool) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(value).font(num ? AppFont.num(32) : AppFont.jp(17)).lineLimit(1).minimumScaleFactor(0.7)
            Text(label).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub)
        }
        .foregroundStyle(Color.ink)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    // MARK: 棚

    private func seg(_ t: String, _ i: Int) -> some View {
        Button { tab = i } label: {
            Text(t).font(AppFont.jp(13))
                .foregroundStyle(tab == i ? .white : Color.ink)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(tab == i ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(tab == i ? .isSelected : [])
    }

    private var months: [Month] {
        let list = (tab == 0 ? me?.reacted : me?.mine) ?? []
        var out: [Month] = []
        for m in list {
            let d = when(m) ?? now
            let key = monthKey(d)
            if out.last?.id != key, !out.contains(where: { $0.id == key }) {
                out.append(Month(id: key, label: "\(Calendar.current.component(.month, from: d))月", shelves: []))
            }
            guard let mi = out.firstIndex(where: { $0.id == key }) else { continue }
            if let si = out[mi].shelves.firstIndex(where: { $0.song.id == m.song.id }) {
                out[mi].shelves[si].moments.append(m)
            } else {
                out[mi].shelves.append(Shelf(id: "\(key):\(m.song.id)", song: m.song, moments: [m]))
            }
        }
        return out
    }

    @ViewBuilder private var shelves: some View {
        if let error {
            Text(error).font(AppFont.jp(13)).foregroundStyle(.red)
        } else if me == nil {
            ProgressView().frame(maxWidth: .infinity).padding(.top, 30)
        } else if months.isEmpty {
            VStack(spacing: 10) {
                LogoDisc(size: 90, arc: tab == 0, spin: true)
                Text(tab == 0 ? "リアクションした切り抜きがここに並びます" : "切り抜いた曲がここに並びます")
                    .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            }
            .frame(maxWidth: .infinity).padding(.top, 30)
        } else {
            ForEach(months) { mo in
                VStack(alignment: .leading, spacing: 10) {
                    Text(mo.label).font(AppFont.num(20)).padding(.horizontal, 4)
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                        ForEach(mo.shelves) { s in jacket(s) }
                    }
                }
            }
        }
    }

    private func jacket(_ s: Shelf) -> some View {
        Button { selected = s } label: {
            AsyncImage(url: s.song.artwork(600)) { $0.resizable().scaledToFill() } placeholder: {
                Color.ring.overlay(Text(s.song.title).font(AppFont.jp(11)).foregroundStyle(Color.sub).padding(6))
            }
            .aspectRatio(1, contentMode: .fill)
            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay(alignment: .topTrailing) {
                Text("\(s.moments.count)").font(AppFont.num(12))
                    .foregroundStyle(Color.ink)
                    .frame(minWidth: 24, minHeight: 24)
                    .background(s.moments.count >= 3 ? Color.sun : .white, in: Circle())
                    .padding(6)
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel("\(s.song.title) \(s.moments.count)件")
    }

    // MARK: 選んだ曲

    private func detail(_ s: Shelf) -> some View {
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
