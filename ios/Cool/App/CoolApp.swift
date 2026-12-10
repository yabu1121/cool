import CoreText
import SwiftUI
import WidgetKit

@main
struct CoolApp: App {
    init() {
        for url in Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [] {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
        #if DEBUG
        if let token = ProcessInfo.processInfo.environment["COOL_DEBUG_TOKEN"] { Keychain.write(token) }
        #endif
        _ = API.base
        WidgetCenter.shared.reloadAllTimelines()
    }

    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}
