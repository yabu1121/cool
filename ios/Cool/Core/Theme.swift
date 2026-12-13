import SwiftUI

extension Color {
    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }

    static let sky = Color(hex: 0x7CC6EE)
    static let skyPale = Color(hex: 0xBFE3F6)
    static let skyDeep = Color(hex: 0x64AFDD)
    static let skyInk = Color(hex: 0x3F86B5)
    static let ring = Color(hex: 0xE0EFF8)
    static let ink = Color(hex: 0x2A323D)
    static let sub = Color(hex: 0x5B6675)
    static let paper = Color(hex: 0xF7F8F9)
    static let pale = Color(hex: 0xEEF4F8)
    static let sun = Color(hex: 0xFFD84D)
    static let danger = Color(hex: 0xB3261E)
}

enum AppFont {
    static func jp(_ size: CGFloat, bold: Bool = true) -> Font {
        .custom(bold ? "ZenMaruGothic-Bold" : "ZenMaruGothic-Medium", size: size)
    }

    static func num(_ size: CGFloat, bold: Bool = true) -> Font {
        .custom(bold ? "Quicksand-Bold" : "Quicksand-Medium", size: size)
    }
}

struct SkyBackground: View {
    var body: some View {
        LinearGradient(colors: [.sky, .skyPale, .paper], startPoint: .top, endPoint: .bottom)
            .ignoresSafeArea()
    }
}

struct Card<Content: View>: View {
    var padding: CGFloat = 18
    @ViewBuilder var content: Content

    var body: some View {
        content
            .padding(padding)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }
}

struct PillButtonStyle: ButtonStyle {
    var fill: Color = .pale
    var text: Color = .ink

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(AppFont.jp(15))
            .foregroundStyle(text)
            .padding(.horizontal, 18)
            .padding(.vertical, 11)
            .background(fill, in: Capsule())
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

func clock(_ seconds: Double) -> String {
    let s = max(0, Int(seconds))
    return "\(s / 60):\(String(format: "%02d", s % 60))"
}
