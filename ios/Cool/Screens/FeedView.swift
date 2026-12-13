import SwiftUI

struct FeedView: View {
    @State private var top = false
    @State private var loaded: [FeedMoment]?
    @ObservedObject private var blocked = Stores.blocked

    private var list: [FeedMoment]? { loaded.map { visible($0) { $0.authorKey } } }
    @State private var error: String?
    @State private var active: Int?

    var body: some View {
        NavigationStack {
            ZStack(alignment: .top) {
                SkyBackground()
                if let list {
                    if list.isEmpty {
                        VStack(spacing: 10) {
                            LogoDisc(size: 100, arc: false, spin: true)
                            Text("まだ切り抜きがありません").font(AppFont.jp(15)).foregroundStyle(Color.sub)
                        }
                        .frame(maxHeight: .infinity)
                    } else {
                        ScrollView(.vertical) {
                            LazyVStack(spacing: 0) {
                                ForEach(list) { m in
                                    FeedSlide(m: m, active: active == m.id)
                                        .containerRelativeFrame(.vertical)
                                        .id(m.id)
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
        }
        .task(id: top) { await load() }
    }

    private var header: some View {
        HStack {
            Logo(size: 22, waveColor: .white)
            Spacer()
            HStack(spacing: 2) {
                seg("新着", !top) { top = false }
                seg("今週の人気", top) { top = true }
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
    }

    private func load() async {
        loaded = nil
        error = nil
        do {
            let l = top ? try await API.weeklyTop() : try await API.feed()
            loaded = l
            active = l.first?.id
        } catch {
            self.error = error.localizedDescription
        }
    }
}

struct FeedSlide: View {
    let m: FeedMoment
    let active: Bool
    @StateObject private var player = PlayerController()

    var body: some View {
        VStack(spacing: 14) {
            Spacer(minLength: 56)
            VideoBox {
                if active, let vid = m.youtubeId ?? m.song.youtubeId {
                    YouTubePlayer(videoId: vid, start: m.seconds, loop: (m.seconds, m.endSeconds), controller: player)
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
                        Dial(size: 110, length: m.song.length, start: m.seconds, end: m.endSeconds, art: m.song.artwork(), playing: active && player.playing)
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
                }
            }
            Spacer(minLength: 96)
        }
        .padding(.horizontal, 14)
    }
}
