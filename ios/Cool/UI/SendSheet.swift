import SwiftUI

/// 「友だちに送る」のシート
struct SendSheet: View {
    let id: Int
    let song: Song
    let start: Double
    let end: Double
    let kind: Kind
    @Environment(\.dismiss) private var dismiss

    init(m: FeedMoment) {
        self.init(id: m.id, song: m.song, start: m.seconds, end: m.endSeconds, kind: m.kind)
    }

    init(m: Moment, song: Song) {
        self.init(id: m.id, song: song, start: m.seconds, end: m.endSeconds, kind: m.kind)
    }

    private init(id: Int, song: Song, start: Double, end: Double, kind: Kind) {
        self.id = id
        self.song = song
        self.start = start
        self.end = end
        self.kind = kind
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            Text("友だちに送る").font(AppFont.jp(20)).accessibilityAddTraits(.isHeader)
            SendPanel(id: id, song: song, start: start, end: end, kind: kind, onOpen: { dismiss() })
        }
        .foregroundStyle(Color.ink)
        .padding(.horizontal, 18).padding(.top, 28)
        .frame(maxHeight: .infinity, alignment: .top)
        .presentationDetents([.height(370)])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color.paper)
    }
}

/// 送る中身：届く文 → LINE → リンクをコピー・X・ほかのアプリ。「友だちに送る」のシートで使う
struct SendPanel: View {
    let id: Int
    let song: Song
    let start: Double
    let end: Double
    let kind: Kind
    /// ほかのアプリへ移ったとき
    var onOpen: () -> Void = {}
    @Environment(\.openURL) private var openURL
    @State private var copied = false

    private var url: URL { API.base.appending(path: "c/\(id)") }
    private var message: String { friendText(title: song.title, start: start) }

    var body: some View {
        VStack(alignment: .leading, spacing: 18) {
            preview
            Button(action: line) {
                HStack(spacing: 8) {
                    Image("brand-line").resizable().renderingMode(.template).scaledToFit().frame(width: 24, height: 24)
                    Text("LINE で送る").font(AppFont.jp(17))
                }
                .foregroundStyle(.white)
                .frame(maxWidth: .infinity).frame(height: 56)
                .background(Color(hex: 0x06C755), in: Capsule())
            }
            .buttonStyle(.plain)
            HStack(alignment: .top) {
                Button(action: copy) {
                    circle(copied ? "コピーした" : "リンクをコピー", fill: .white) {
                        Image(systemName: copied ? "checkmark" : "link").font(.system(size: 18, weight: .semibold))
                    }
                }
                .buttonStyle(.plain)
                Button(action: x) {
                    circle("X", fill: .black) {
                        Image("brand-x").resizable().renderingMode(.template).scaledToFit().foregroundStyle(.white).frame(width: 20, height: 20)
                    }
                }
                .buttonStyle(.plain)
                .accessibilityLabel("X で送る")
                ShareLink(item: url, message: Text(message)) {
                    circle("ほかのアプリ", fill: .white) {
                        Image(systemName: "square.and.arrow.up").font(.system(size: 18, weight: .semibold))
                    }
                }
                .buttonStyle(.plain)
                .simultaneousGesture(TapGesture().onEnded { Track.send(.share, momentId: id, detail: "native") })
            }
        }
        .foregroundStyle(Color.ink)
        .coolHaptic(trigger: copied)
    }

    /// 友だちに届く文を、送る前に見せる
    private var preview: some View {
        HStack(spacing: 12) {
            AsyncImage(url: song.artwork(200)) { $0.resizable().scaledToFill() } placeholder: { Color.pale }
                .frame(width: 60, height: 60)
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(message).font(AppFont.jp(15)).lineLimit(2)
                Text(song.artistName).font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private func circle<Icon: View>(_ label: String, fill: Color, @ViewBuilder icon: () -> Icon) -> some View {
        VStack(spacing: 6) {
            icon().frame(width: 50, height: 50).background(fill, in: Circle())
            Text(label).font(AppFont.jp(12))
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
    }

    private func line() {
        Track.send(.share, momentId: id, detail: "line")
        guard let u = lineShareURL(id: id, title: song.title, start: start) else { return }
        openURL(u)
        onOpen()
    }

    private func x() {
        Track.send(.share, momentId: id, detail: "x")
        open("https://x.com/intent/post", [
            "text": shareText(title: song.title, artist: song.artistName, start: start, end: end, kind: kind),
            "url": url.absoluteString,
        ])
    }

    private func copy() {
        Track.send(.share, momentId: id, detail: "copy")
        UIPasteboard.general.string = "\(message)\n\(url.absoluteString)"
        copied = true
    }

    private func open(_ base: String, _ query: KeyValuePairs<String, String>) {
        guard let u = shareURL(base, query) else { return }
        openURL(u)
        onOpen()
    }
}

/// LINE が入っていれば、送る相手を選ぶ画面が LINE で開く。
/// 送るリンクは LINE の中のブラウザではなく外で開かせる（中のブラウザからは cool のアプリへ移れない）
func lineShareURL(id: Int, title: String, start: Double) -> URL? {
    let link = API.base.appending(path: "c/\(id)").absoluteString
    return shareURL("https://line.me/R/share", ["text": "\(friendText(title: title, start: start))\n\(link)?openExternalBrowser=1"])
}

private func shareURL(_ base: String, _ query: KeyValuePairs<String, String>) -> URL? {
    guard var c = URLComponents(string: base) else { return nil }
    c.queryItems = query.map { URLQueryItem(name: $0.key, value: $0.value) }
    // URLComponents は「+」をそのまま残し、受け取る側で空白になる
    c.percentEncodedQuery = c.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    return c.url
}
