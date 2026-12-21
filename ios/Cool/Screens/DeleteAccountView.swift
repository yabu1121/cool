import SwiftUI

func whenText(_ iso: String) -> String {
    let f = ISO8601DateFormatter()
    f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    guard let date = f.date(from: iso) ?? ISO8601DateFormatter().date(from: iso) else { return "3日後" }
    let c = Calendar.current.dateComponents([.month, .day, .hour], from: date)
    return "\(c.month ?? 0)月\(c.day ?? 0)日 \(c.hour ?? 0)時ごろ"
}

private let reasons: [(id: String, label: String)] = [
    ("unused", "使わなくなった"),
    ("confusing", "使い方が分かりにくい"),
    ("missing", "欲しい機能がない"),
    ("bugs", "不具合が多い"),
    ("privacy", "プライバシーが気になる"),
    ("other_service", "ほかのサービスを使う"),
    ("recreate", "アカウントを作り直したい"),
    ("other", "その他"),
]

struct DeleteAccountView: View {
    private enum Step { case form, confirm, deleting, done }

    @ObservedObject private var auth = AuthStore.shared
    @Environment(\.dismiss) private var dismiss
    @State private var step = Step.form
    @State private var picked: [String] = []
    @State private var note = ""
    @State private var checked = false
    @State private var purgeAt: String?
    @State private var error: String?

    var body: some View {
        ZStack {
            SkyBackground()
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    Text(step == .done ? "削除を受け付けました" : "アカウントの削除").font(AppFont.jp(26))
                    Card { content }
                }
                .padding(18)
                .padding(.bottom, 100)
            }
        }
        .navigationBarBackButtonHidden(step == .deleting || step == .done)
    }

    @ViewBuilder private var content: some View {
        switch step {
        case .form: form
        case .confirm, .deleting: confirm
        case .done: done
        }
    }

    private var who: some View {
        Text("\(auth.user?.name ?? "")（\(auth.user?.email ?? "")）のアカウントを削除します。")
            .font(AppFont.jp(14, bold: false))
    }

    private var form: some View {
        VStack(alignment: .leading, spacing: 14) {
            who
            Text("消えるもの").font(AppFont.jp(15))
            VStack(alignment: .leading, spacing: 6) {
                ForEach(["アカウントとログインの記録", "このアカウントで付けたリアクション", "このアカウントの切り抜き（ほかの人が付けたリアクションも一緒に消えます）", "コレクション（反応した曲・切り抜いた曲）"], id: \.self) { t in
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text("・")
                        Text(t)
                    }
                    .font(AppFont.jp(14, bold: false))
                }
            }
            Text("申し込むとすぐにログアウトし、切り抜きは見えなくなります。3日後にすべて消え、元に戻せません。3日のうちに同じアカウントでログインして「削除を取り消す」を押せば、取り消せます。")
                .font(AppFont.jp(12, bold: false)).foregroundStyle(Color.sub)
            Text("消す理由（いくつでも、なくてもいい）").font(AppFont.jp(15)).padding(.top, 4)
            VStack(alignment: .leading, spacing: 10) {
                ForEach(reasons, id: \.id) { r in
                    CheckRow(label: r.label, on: picked.contains(r.id)) {
                        if picked.contains(r.id) { picked.removeAll { $0 == r.id } } else { picked.append(r.id) }
                    }
                }
            }
            if picked.contains("other") {
                VStack(alignment: .leading, spacing: 6) {
                    Text("その他の理由").font(AppFont.jp(13))
                    TextField("", text: $note, axis: .vertical)
                        .lineLimit(3...6)
                        .font(AppFont.jp(14, bold: false))
                        .padding(12)
                        .background(RoundedRectangle(cornerRadius: 14).stroke(Color.ring, lineWidth: 1.5))
                        .onChange(of: note) { if note.count > 500 { note = String(note.prefix(500)) } }
                }
            }
            CheckRow(label: "上の内容を確認しました", on: checked) { checked.toggle() }
                .padding(.top, 4)
            HStack {
                Button("やめる") { dismiss() }
                    .font(AppFont.jp(13)).foregroundStyle(Color.sub)
                Spacer()
                Button("次へ") { step = .confirm }
                    .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
                    .disabled(!checked)
                    .opacity(checked ? 1 : 0.5)
            }
        }
    }

    private var confirm: some View {
        VStack(alignment: .leading, spacing: 14) {
            who
            Text("本当に削除しますか？").font(AppFont.jp(16))
            Text("3日後に、アカウントと切り抜き・リアクション・コレクションがすべて消えます。それまでは、同じアカウントでログインして「削除を取り消す」を押せば取り消せます。")
                .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            if let error { Text(error).font(AppFont.jp(12)).foregroundStyle(.red) }
            HStack {
                Button("戻る") { step = .form }
                    .font(AppFont.jp(13)).foregroundStyle(Color.sub)
                    .disabled(step == .deleting)
                Spacer()
                Button(step == .deleting ? "受け付けています…" : "削除する") { Task { await submit() } }
                    .buttonStyle(PillButtonStyle(fill: .danger, text: .white))
                    .disabled(step == .deleting)
            }
        }
    }

    private var done: some View {
        VStack(alignment: .leading, spacing: 12) {
            (Text(purgeAt.map(whenText) ?? "3日後").bold() + Text("に、アカウントと切り抜き・リアクション・コレクションがすべて消えます。"))
                .font(AppFont.jp(15, bold: false))
            Text("それまでに同じアカウントでログインして「削除を取り消す」を押すと、取り消せます。")
                .font(AppFont.jp(13, bold: false)).foregroundStyle(Color.sub)
            Button("閉じる") { dismiss() }
                .buttonStyle(PillButtonStyle(fill: .ink, text: .white))
        }
    }

    private func submit() async {
        step = .deleting
        error = nil
        do {
            purgeAt = try await auth.requestDeletion(reasons: picked, note: picked.contains("other") ? note : "")
            step = .done
        } catch {
            self.error = error.localizedDescription
            step = .confirm
        }
    }
}

private struct CheckRow: View {
    let label: String
    let on: Bool
    let toggle: () -> Void

    var body: some View {
        Button(action: toggle) {
            HStack(spacing: 8) {
                Image(systemName: on ? "checkmark.square.fill" : "square")
                    .font(.system(size: 18))
                    .foregroundStyle(on ? Color.ink : Color.sub)
                Text(label).font(AppFont.jp(14, bold: false)).foregroundStyle(Color.ink)
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}
