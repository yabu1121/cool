import SwiftUI

struct ConsentToggle: View {
    var privacyOnly = false
    @ObservedObject private var agreements = Stores.agreements

    private var keys: [String] { privacyOnly ? [Stores.privacy] : [Stores.terms, Stores.privacy] }

    static func agreed(privacyOnly: Bool = false) -> Bool {
        let keys = privacyOnly ? [Stores.privacy] : [Stores.terms, Stores.privacy]
        return keys.allSatisfy { Stores.agreements.contains($0) }
    }

    var body: some View {
        let on = keys.allSatisfy { agreements.contains($0) }
        Button {
            for k in keys { agreements.set(k, !on) }
        } label: {
            HStack(spacing: 8) {
                Image(systemName: on ? "checkmark.square.fill" : "square")
                    .font(.system(size: 18))
                    .foregroundStyle(on ? Color.ink : Color.sub)
                Text(privacyOnly ? "プライバシーポリシーに同意する" : "利用規約とプライバシーポリシーに同意する")
                    .font(AppFont.jp(13, bold: false))
                    .foregroundStyle(Color.sub)
            }
            .padding(.vertical, 6)
            .contentShape(Rectangle())
        }
        .buttonStyle(.borderless)
        .accessibilityAddTraits(on ? .isSelected : [])
        HStack(spacing: 14) {
            Link("利用規約", destination: API.base.appending(path: "terms"))
            Link("プライバシーポリシー", destination: API.base.appending(path: "privacy"))
        }
        .font(AppFont.jp(12, bold: false))
        .foregroundStyle(Color.skyInk)
        // 一覧（List）の中では、付けないと行のどこを押してもリンクが開き、同意のチェックが付かない
        .buttonStyle(.borderless)
    }
}
