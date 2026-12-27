import SwiftUI

/// いつもの音楽アプリで開くアイコンの並び。cool から離れる操作なので、どの画面でも後ろのほうに置く
struct MusicApps: View {
    let song: Song
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(spacing: 8) {
            Text("いつものアプリで開く").font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            HStack(alignment: .top, spacing: 14) {
                ForEach(musicApps(song), id: \.name) { app in
                    Button { openURL(app.url) } label: {
                        VStack(spacing: 4) {
                            Image(app.icon).resizable().scaledToFit().frame(width: 24, height: 24)
                                .foregroundStyle(app.color)
                                .frame(width: 44, height: 44)
                                .background(.white, in: Circle())
                            Text(app.name).font(AppFont.jp(12))
                        }
                        .frame(minWidth: 88)
                        .contentShape(Rectangle())
                    }
                }
            }
            .buttonStyle(.plain)
        }
    }
}
