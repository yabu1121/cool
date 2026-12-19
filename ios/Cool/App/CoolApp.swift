import CoreText
import SwiftUI
import WidgetKit

@main
struct CoolApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var delegate

    init() {
        // 端末の ID が作られる前に読んで、前から使っている人かを見分ける
        _ = Prefs.shared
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
                // 許可されていれば、起動するたびに APNs へ登録し直す（トークンが変わることがある）
                .task { await PushStore.shared.refresh() }
        }
    }
}
