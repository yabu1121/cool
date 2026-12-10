import SwiftUI

struct SongSearch: View {
    @Binding var query: String
    @State private var results: [Song] = []
    @State private var searching = false

    var body: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.sub)
                TextField("曲名・アーティスト名", text: $query)
                    .font(AppFont.jp(16, bold: false))
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.search)
                if !query.isEmpty {
                    Button { query = "" } label: { Image(systemName: "xmark.circle.fill").foregroundStyle(Color.sub) }
                }
            }
            .padding(.horizontal, 16).padding(.vertical, 13)
            .background(.white, in: Capsule())

            if searching { ProgressView().padding() }
            if !results.isEmpty {
                Card(padding: 8) {
                    VStack(spacing: 0) {
                        ForEach(results) { s in
                            NavigationLink(value: s) { SongRow(song: s) }
                                .buttonStyle(.plain)
                        }
                    }
                }
            }
        }
        .task(id: query) {
            let q = query.trimmingCharacters(in: .whitespaces)
            guard !q.isEmpty else { results = []; return }
            try? await Task.sleep(for: .milliseconds(300))
            guard !Task.isCancelled else { return }
            searching = true
            results = (try? await ITunes.search(q)) ?? []
            searching = false
        }
    }
}

struct SongRow: View {
    let song: Song
    var trailing: String? = nil

    var body: some View {
        HStack(spacing: 12) {
            AsyncImage(url: song.artwork(100)) { $0.resizable().scaledToFill() } placeholder: { Color.pale }
                .frame(width: 48, height: 48)
                .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 2) {
                Text(song.title).font(AppFont.jp(15)).lineLimit(1)
                Text(song.artistName).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer()
            if let trailing { Text(trailing).font(AppFont.num(14)).foregroundStyle(Color.sub) }
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 10).padding(.vertical, 8)
        .contentShape(Rectangle())
    }
}

struct ExploreView: View {
    @State private var query = ""
    @State private var songs: [SongSummary] = []

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    Text("曲を探す").font(AppFont.jp(28))
                    SongSearch(query: $query)
                    if query.isEmpty && !songs.isEmpty {
                        Card(padding: 8) {
                            VStack(alignment: .leading, spacing: 0) {
                                Text("切り抜かれた曲").font(AppFont.jp(15)).padding(10)
                                ForEach(songs) { s in
                                    NavigationLink(value: s.song) { SongRow(song: s.song, trailing: "\(s.total)") }
                                        .buttonStyle(.plain)
                                }
                            }
                        }
                    }
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
        .task { songs = (try? await API.clippedSongs()) ?? [] }
    }
}

struct PostView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(hex: 0xFFE89A), .paper], startPoint: .top, endPoint: .bottom).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    HStack {
                        Text("切り抜く").font(AppFont.jp(28))
                        Spacer()
                        Button { dismiss() } label: {
                            Image(systemName: "xmark").font(.system(size: 15, weight: .bold)).foregroundStyle(Color.ink)
                                .frame(width: 40, height: 40).background(.white, in: Circle())
                        }
                        .accessibilityLabel("閉じる")
                    }
                    HStack(spacing: 6) {
                        step(1, "曲を選ぶ", on: true)
                        step(2, "流しながら2回タップ", on: false)
                        step(3, "種類を選ぶ", on: false)
                    }
                    SongSearch(query: $query)
                }
                .padding(18)
            }
        }
        .navigationDestination(for: Song.self) { SongView(songId: $0.id, known: $0) }
    }

    private func step(_ n: Int, _ label: String, on: Bool) -> some View {
        HStack(spacing: 5) {
            Text("\(n)").font(AppFont.num(11)).foregroundStyle(on ? .white : Color.ink)
                .frame(width: 18, height: 18).background(on ? Color.ink : .white, in: Circle())
            Text(label).font(AppFont.jp(11))
        }
        .padding(.horizontal, 8).padding(.vertical, 5)
        .background(.white.opacity(on ? 1 : 0.7), in: Capsule())
    }
}
