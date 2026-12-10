import SwiftUI

enum Tab: Hashable { case feed, explore, ranking, collection }

struct RootView: View {
    @State private var tab: Tab = .feed
    @State private var posting = false
    @State private var opened: OpenedClip?
    @State private var openedSong: OpenedSong?

    var body: some View {
        ZStack(alignment: .bottom) {
            Group {
                switch tab {
                case .feed: FeedView()
                case .explore: NavigationStack { ExploreView() }
                case .ranking: NavigationStack { RankingView() }
                case .collection: NavigationStack { CollectionView() }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)

            BottomNav(tab: $tab) { posting = true }
                .padding(.horizontal, 14)
                .padding(.bottom, 6)
        }
        .fullScreenCover(isPresented: $posting) {
            NavigationStack { PostView() }
        }
        .sheet(item: $opened) { o in
            NavigationStack {
                SongView(songId: o.songId, clip: (o.start, o.end), video: o.youtubeId)
                    .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            }
        }
        .sheet(item: $openedSong) { o in
            NavigationStack {
                SongView(songId: o.id)
                    .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
            }
        }
        .onOpenURL { url in
            guard url.scheme == "cool" else { return }
            if url.host() == "post" { posting = true; return }
            if url.host() == "me" { tab = .collection; return }
            if url.host() == "ranking" { tab = .ranking; return }
            if url.host() == "songs", url.lastPathComponent.allSatisfy(\.isNumber) { openedSong = OpenedSong(id: url.lastPathComponent); return }
            guard url.host() == "c", let id = Int(url.lastPathComponent) else { return }
            Task {
                if let r = try? await API.moment(id) {
                    opened = OpenedClip(id: id, songId: r.song.id, start: r.moment.seconds, end: r.moment.endSeconds, youtubeId: r.moment.youtubeId)
                }
            }
        }
    }
}

struct OpenedSong: Identifiable {
    let id: String
}

struct OpenedClip: Identifiable {
    let id: Int
    let songId: String
    let start: Double
    let end: Double
    let youtubeId: String?
}

struct BottomNav: View {
    @Binding var tab: Tab
    var onCut: () -> Void

    var body: some View {
        HStack(spacing: 0) {
            item(.feed, "フィード", "dot.radiowaves.left.and.right")
            item(.explore, "曲を探す", "magnifyingglass")
            Button(action: onCut) {
                Text("切り抜く")
                    .font(AppFont.jp(15))
                    .foregroundStyle(Color.ink)
                    .frame(width: 78, height: 78)
                    .background(Color.sun, in: Circle())
                    .overlay(Circle().strokeBorder(Color.ink, style: StrokeStyle(lineWidth: 1.5, dash: [3, 4])).padding(6))
                    .shadow(color: .black.opacity(0.08), radius: 8, y: 3)
            }
            .buttonStyle(.plain)
            .offset(y: -16)
            .frame(maxWidth: .infinity)
            item(.ranking, "ランキング", "chart.bar")
            item(.collection, "コレクション", "square.grid.2x2")
        }
        .frame(height: 64)
        .background(.white, in: Capsule())
        .shadow(color: .black.opacity(0.06), radius: 10, y: 2)
    }

    private func item(_ t: Tab, _ label: String, _ icon: String) -> some View {
        Button { tab = t } label: {
            VStack(spacing: 4) {
                Image(systemName: icon).font(.system(size: 18, weight: .semibold))
                Text(label).font(AppFont.jp(10))
            }
            .foregroundStyle(tab == t ? Color.skyInk : Color.sub)
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(.plain)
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
