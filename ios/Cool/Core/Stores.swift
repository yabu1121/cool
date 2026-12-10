import Foundation

@MainActor
final class LocalSet: ObservableObject {
    @Published private(set) var items: Set<String>
    private let key: String

    init(_ key: String) {
        self.key = key
        items = Set(UserDefaults.standard.stringArray(forKey: key) ?? [])
    }

    func contains(_ v: String) -> Bool { items.contains(v) }

    func set(_ v: String, _ on: Bool) {
        if on { items.insert(v) } else { items.remove(v) }
        UserDefaults.standard.set(Array(items), forKey: key)
    }
}

@MainActor
enum Stores {
    static let reactions = LocalSet("cool:rx")
    static let agreements = LocalSet("cool:agreed")
    static let tokens = LocalSet("cool:tokens")

    static let terms = "terms-2026-12-10b"
    static let privacy = "privacy-2026-12-10b"
}
