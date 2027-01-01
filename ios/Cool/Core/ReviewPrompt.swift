import Foundation

/// App Store の評価のお願いを出す時機。切り抜きを投稿できた直後か、別の日にも来た人がリアクションを付けた直後に出す
/// 実際に画面が出るかは iOS が決める（1年に3回まで）
@MainActor
enum ReviewPrompt {
    /// 何回リアクションを付けたら出すか
    private static let neededReactions = 2
    /// リアクションでは、入れた日にいきなり頼まないよう、別の日にも開いていること
    private static let neededDays = 2

    /// 自分から評価を書きに行くときに開く、App Store の画面
    static let writeURL = URL(string: "https://apps.apple.com/jp/app/id6846746829?action=write-review")!

    private static let countKey = "cool:review:count"
    private static let daysKey = "cool:review:days"
    private static let askedKey = "cool:review:asked"

    /// アプリを開いたら呼ぶ。開いた日を数える
    static func opened(now: Date = .now, in d: UserDefaults = Shared.defaults) {
        let today = Calendar.current.startOfDay(for: now).timeIntervalSince1970
        var days = d.array(forKey: daysKey) as? [Double] ?? []
        guard days.count < neededDays, !days.contains(today) else { return }
        days.append(today)
        d.set(days, forKey: daysKey)
    }

    /// リアクションが届いたら呼ぶ。評価を頼む時機なら true
    static func reacted(in d: UserDefaults = Shared.defaults) -> Bool {
        let count = d.integer(forKey: countKey) + 1
        d.set(count, forKey: countKey)
        let days = d.array(forKey: daysKey) as? [Double] ?? []
        guard count >= neededReactions, days.count >= neededDays else { return false }
        return ask(in: d)
    }

    /// 切り抜きを投稿できたら呼ぶ。1曲切り抜けた人には、入れた日でも頼む
    static func posted(in d: UserDefaults = Shared.defaults) -> Bool {
        ask(in: d)
    }

    /// 頼むのは同じ版で1回だけ
    private static func ask(in d: UserDefaults) -> Bool {
        guard d.string(forKey: askedKey) != Release.current else { return false }
        d.set(Release.current, forKey: askedKey)
        return true
    }
}
