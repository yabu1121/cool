import Foundation

/// App Store の評価のお願いを出す時機。気に入った切り抜きにリアクションを付けた直後に出す
/// 実際に画面が出るかは iOS が決める（1年に3回まで）
@MainActor
enum ReviewPrompt {
    /// 何回リアクションを付けたら出すか
    private static let neededReactions = 5
    /// 入れた日にいきなり頼まないよう、別の日にも使っていること
    private static let neededDays = 2

    private static let countKey = "cool:review:count"
    private static let daysKey = "cool:review:days"
    private static let askedKey = "cool:review:asked"

    /// リアクションが届いたら呼ぶ。評価を頼む時機なら true（同じ版では1回だけ）
    static func reacted(now: Date = .now) -> Bool {
        let d = Shared.defaults
        guard d.string(forKey: askedKey) != Release.current else { return false }

        let count = d.integer(forKey: countKey) + 1
        d.set(count, forKey: countKey)

        let today = Calendar.current.startOfDay(for: now).timeIntervalSince1970
        var days = d.array(forKey: daysKey) as? [Double] ?? []
        if days.count < neededDays, !days.contains(today) {
            days.append(today)
            d.set(days, forKey: daysKey)
        }

        guard count >= neededReactions, days.count >= neededDays else { return false }
        d.set(Release.current, forKey: askedKey)
        return true
    }
}
