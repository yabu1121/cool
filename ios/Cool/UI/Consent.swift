import SwiftUI

struct ConsentToggle: View {
    var privacyOnly = false
    @ObservedObject private var agreements = Stores.agreements

    private var keys: [String] { privacyOnly ? [Stores.privacy] : [Stores.terms, Stores.privacy] }

    static func agreed(privacyOnly: Bool = false) -> Bool {
        let keys = privacyOnly ? [Stores.privacy] : [Stores.terms, Stores.privacy]
        return keys.allSatisfy { Stores.agreements.contains($0) }
    }

    private var sentence: String { privacyOnly ? "プライバシーポリシーに同意する" : "利用規約とプライバシーポリシーに同意する" }

    /// 1行に収める。規約とポリシーの名前を押すとその文を開き、ほかのところを押すとチェックが付く
    var body: some View {
        let on = keys.allSatisfy { agreements.contains($0) }
        HStack(spacing: 0) {
            Button { toggle(on) } label: {
                Image(systemName: on ? "checkmark.square.fill" : "square")
                    .font(.system(size: 18))
                    .foregroundStyle(on ? Color.ink : Color.sub)
                    .padding(.trailing, 8)
                    .frame(minHeight: 34)
                    .contentShape(Rectangle().inset(by: -6))
            }
            .accessibilityLabel(sentence)
            .accessibilityAddTraits(on ? .isSelected : [])
            if !privacyOnly {
                page("利用規約", "terms")
                words("と", on)
            }
            page("プライバシーポリシー", "privacy")
            words("に同意する", on)
        }
        .font(AppFont.jp(13, bold: false))
        .lineLimit(1)
        .minimumScaleFactor(0.8)
        // 一覧（List）の中では、付けないと行のどこを押してもリンクが開き、同意のチェックが付かない
        .buttonStyle(.borderless)
    }

    private func toggle(_ on: Bool) {
        for k in keys { agreements.set(k, !on) }
    }

    private func page(_ name: String, _ path: String) -> some View {
        Link(destination: API.base.appending(path: path)) {
            Text(name).underline().foregroundStyle(Color.skyInk)
                .frame(minHeight: 34)
                .contentShape(Rectangle())
        }
    }

    private func words(_ text: String, _ on: Bool) -> some View {
        Button { toggle(on) } label: {
            Text(text).foregroundStyle(Color.sub)
                .frame(minHeight: 34)
                .contentShape(Rectangle())
        }
        .accessibilityHidden(true)
    }
}
