import AppIntents
import SwiftUI
import WidgetKit

struct OpenCutIntent: AppIntent {
    static let title: LocalizedStringResource = "切り抜く"
    static let openAppWhenRun = true

    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "cool://post")!))
    }
}

struct CutControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "net.y4bu.cool.cut") {
            ControlWidgetButton(action: OpenCutIntent()) {
                Label("切り抜く", systemImage: "scissors")
            }
        }
        .displayName("切り抜く")
        .description("cool の「曲を探す」をすぐ開く")
    }
}
