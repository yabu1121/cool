import Foundation

enum Shared {
    static let group = "group.net.y4bu.cool"

    static let defaults: UserDefaults = {
        guard let shared = UserDefaults(suiteName: group) else { return .standard }
        if !shared.bool(forKey: "cool:migrated") {
            for key in ["cool:device", "cool:rx", "cool:agreed", "cool:tokens"] {
                if shared.object(forKey: key) == nil, let v = UserDefaults.standard.object(forKey: key) {
                    shared.set(v, forKey: key)
                }
            }
            shared.set(true, forKey: "cool:migrated")
        }
        return shared
    }()
}
