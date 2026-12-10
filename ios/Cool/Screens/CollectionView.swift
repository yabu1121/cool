import SwiftUI

struct CollectionView: View {
    @ObservedObject private var auth = AuthStore.shared
    @ObservedObject private var agreements = Stores.agreements
    @State private var me: API.MeResponse?
    @State private var tab = 0
    @State private var deleting = false

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text("コレクション").font(AppFont.jp(28))
                    account
                    HStack(spacing: 2) {
                        seg("反応した", 0)
                        seg("切り抜いた", 1)
                    }
                    .padding(4)
                    .background(.white.opacity(0.85), in: Capsule())
                    shelf
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id) }
        .navigationDestination(isPresented: $deleting) { DeleteAccountView() }
        .task { await load() }
        .onChange(of: auth.user) { Task { await load() } }
    }

    private func load() async {
        await auth.refresh()
        me = try? await API.me()
    }

    @ViewBuilder private var account: some View {
        Card {
            if let u = auth.user {
                VStack(alignment: .leading, spacing: 14) {
                    HStack(spacing: 12) {
                        AsyncImage(url: u.image.flatMap(URL.init(string:))) { $0.resizable().scaledToFill() } placeholder: { Color.ink }
                            .frame(width: 40, height: 40).clipShape(Circle())
                        VStack(alignment: .leading, spacing: 2) {
                            Text(u.name).font(AppFont.jp(15)).lineLimit(1)
                            Text(u.email).font(AppFont.jp(11, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
                        }
                        Spacer()
                        if auth.deletion == nil {
                            Button("ログアウト") { Task { await auth.signOut() } }
                                .buttonStyle(PillButtonStyle())
                        }
                    }
                    if let d = auth.deletion {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(whenText(d.purgeAt))に削除されます").font(AppFont.jp(15))
                            Text("取り消すと、切り抜きもまた見えるようになります").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                        }
                        HStack(spacing: 14) {
                            Button("削除を取り消す") { Task { await auth.cancelDeletion(); await load() } }
                                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                            Button("ログアウト") { Task { await auth.signOut() } }
                                .font(AppFont.jp(13)).foregroundStyle(Color.sub)
                        }
                    } else {
                        Button("アカウントを削除") { deleting = true }
                            .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
                    }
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

    private func seg(_ t: String, _ i: Int) -> some View {
        Button { tab = i } label: {
            Text(t).font(AppFont.jp(13))
                .foregroundStyle(tab == i ? .white : Color.ink)
                .padding(.horizontal, 16).padding(.vertical, 8)
                .background(tab == i ? Color.ink : .clear, in: Capsule())
        }
        .buttonStyle(.plain)
    }

    @ViewBuilder private var shelf: some View {
        let list = (tab == 0 ? me?.reacted : me?.mine) ?? []
        var seen = Set<String>()
        let songs = list.compactMap { m -> Song? in seen.insert(m.song.id).inserted ? m.song : nil }
        if songs.isEmpty {
            VStack(spacing: 10) {
                LogoDisc(size: 90, arc: tab == 0, spin: true)
                Text(tab == 0 ? "リアクションした切り抜きがここに並びます" : "切り抜いた曲がここに並びます")
                    .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            }
            .frame(maxWidth: .infinity).padding(.top, 30)
        } else {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 10), count: 3), spacing: 10) {
                ForEach(songs) { s in
                    NavigationLink(value: s) {
                        AsyncImage(url: s.artwork(300)) { $0.resizable().scaledToFill() } placeholder: { Color.ring }
                            .aspectRatio(1, contentMode: .fill)
                            .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                    }
                    .accessibilityLabel(s.title)
                }
            }
        }
    }
}
