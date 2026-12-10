import AppIntents
import WidgetKit

struct ReactIntent: AppIntent {
    static let title: LocalizedStringResource = "切り抜きに反応する"
    static let isDiscoverable = false

    @Parameter(title: "切り抜き") var momentId: Int
    @Parameter(title: "種類") var kind: String

    init() {}

    init(momentId: Int, kind: String) {
        self.momentId = momentId
        self.kind = kind
    }

    func perform() async throws -> some IntentResult {
        let on = !WidgetReactions.mine(momentId, kind)
        if await CoolAPI.react(momentId, kind, on: on) {
            WidgetReactions.set(momentId, kind, on)
        }
        WidgetCenter.shared.reloadAllTimelines()
        return .result()
    }
}
