import SwiftUI
import WidgetKit

@main
struct CoolWidgetBundle: WidgetBundle {
    var body: some Widget {
        TopClipWidget()
        RankingWidget()
        RandomClipWidget()
        MyJacketsWidget()
        MyReactionsWidget()
        CutControl()
    }
}
